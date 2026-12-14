import { route } from '../core/http.js';
import { all, iterate } from '../core/db.js';
import { validation } from '../core/errors.js';
import { isDate } from '../core/dates.js';
import { isInt } from '../core/util.js';
import { convert } from '../core/money.js';
import { listLive } from '../store/store.js';
import { defineEntity } from '../domain/registry.js';
import { assertOpenDate } from '../domain/periods.js';
import { Missing, RateTable } from '../domain/rates.js';
import { crud } from './crud.js';
import { hctx } from './households.js';
import { accountCurrencies } from './reports.js';

defineEntity({
  type: 'settlement',
  syncable: true,
  noUpdate: true,
  fields: ['from', 'to', 'amount', 'date'],
  serverFields: ['createdBy'],
  normalize(ctx, o, before) {
    const members = new Set(all<{ user_id: string }>('SELECT user_id FROM members WHERE hid = ?', ctx.hid).map((m) => m.user_id));
    if (typeof o.from !== 'string' || !members.has(o.from)) validation('from must be a member');
    if (typeof o.to !== 'string' || !members.has(o.to)) validation('to must be a member');
    if (o.from === o.to) validation('from must differ from to');
    if (!isInt(o.amount) || o.amount <= 0) validation('amount must be positive integer');
    if (!isDate(o.date)) validation('date invalid');
    return { from: o.from, to: o.to, amount: o.amount, date: o.date, createdBy: before?.createdBy ?? ctx.userId };
  },
  validate(ctx, o) {
    assertOpenDate(ctx, o.date);
  },
  checkDelete(ctx, o) {
    assertOpenDate(ctx, o.date);
  },
});

route('GET', '/api/households/:hid/settle/payments', (req) => {
  const ctx = hctx(req);
  return listLive(ctx.hid, 'settlement')
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (a.s.date < b.s.date ? -1 : a.s.date > b.s.date ? 1 : a.i - b.i))
    .map((x) => x.s);
});
crud('/api/households/:hid/settle/payments', 'settlement', { noPatch: true });

route('GET', '/api/households/:hid/settle', (req) => {
  const ctx = hctx(req);
  const members = all<{ user_id: string }>('SELECT user_id FROM members WHERE hid = ? ORDER BY ord', ctx.hid).map((m) => m.user_id);
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const cur = accountCurrencies(ctx.hid);
  const missing = new Missing();
  for (const r of iterate<{ data: string }>("SELECT data FROM txs WHERE hid = ? AND deleted = 0 AND type = 'expense' AND json_extract(data, '$.shared') IS NOT NULL", ctx.hid)) {
    const t = JSON.parse(r.data);
    if (!t.shared) continue;
    const c = cur.get(t.accountId) ?? ctx.h.base;
    const rate = rates.get(c, t.date);
    if (rate === null) {
      missing.add(c, t.date);
      continue;
    }
    const total = convert(t.amount, rate);
    const shares = t.shared.parts.map((p: any) => convert(p.share, rate));
    const diff = total - shares.reduce((a: number, b: number) => a + b, 0);
    if (diff !== 0 && shares.length) {
      let mi = 0;
      shares.forEach((s: number, i: number) => {
        if (s > shares[mi]) mi = i;
      });
      shares[mi] += diff;
    }
    add(paid, t.shared.paidBy, total);
    t.shared.parts.forEach((p: any, i: number) => add(owed, p.userId, shares[i]));
  }
  missing.throwIf();
  for (const s of listLive(ctx.hid, 'settlement')) {
    add(paid, s.from, s.amount);
    add(owed, s.to, s.amount);
  }
  const balances = members.map((u) => {
    const p = paid.get(u) ?? 0;
    const o = owed.get(u) ?? 0;
    return { userId: u, paid: p, owed: o, net: p - o };
  });
  const net = new Map<string, number>();
  for (const u of new Set([...members, ...paid.keys(), ...owed.keys()])) net.set(u, (paid.get(u) ?? 0) - (owed.get(u) ?? 0));
  const transfers: any[] = [];
  for (let guard = 0; guard < 10000; guard++) {
    const entries = [...net].filter(([, v]) => v !== 0);
    if (!entries.length) break;
    const debtors = entries.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
    const creditors = entries.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    if (!debtors.length || !creditors.length) break;
    const [d, dv] = debtors[0];
    const [c, cv] = creditors[0];
    const amt = Math.min(-dv, cv);
    transfers.push({ from: d, to: c, amount: amt });
    net.set(d, dv + amt);
    net.set(c, cv - amt);
  }
  return { baseCurrency: ctx.h.base, balances, transfers };
});

// FORECAST.md — projected balance of an account.
import { route } from '../core/http.js';
import { all } from '../core/db.js';
import { validation } from '../core/errors.js';
import { addDays, dateToDays, isDate } from '../core/dates.js';
import { listLive } from '../store/store.js';
import { getVisible } from '../domain/ops.js';
import { accountBalance, tradeEffect } from '../domain/core.js';
import { isClosedDate, isReconciledOn } from '../domain/periods.js';
import { hctx } from './households.js';
import { occurrences } from './recurring.js';
import { loanSchedule } from './loans.js';

interface Ev { date: string; src: number; source: string; id: string; amount: number }

route('GET', '/api/households/:hid/accounts/:id/forecast', (req) => {
  const ctx = hctx(req);
  const D1 = req.query.get('from');
  const D2 = req.query.get('to');
  if (!isDate(D1) || !isDate(D2)) validation('from and to must be dates');
  if (D1 > D2) validation('from must be <= to');
  if (dateToDays(D2) - dateToDays(D1) + 1 > 366) validation('at most 366 days');
  const acc = getVisible(ctx, 'account', req.params.id);
  const opening = accountBalance(ctx.hid, acc, addDays(D1, -1));
  const evs: Ev[] = [];
  // 1. transactions (creation order), then trades
  for (const t of all<{ id: string; date: string; type: string; account_id: string; to_account_id: string | null; amount: number; to_amount: number | null }>(
    `SELECT id, date, type, account_id, to_account_id, amount, to_amount FROM txs WHERE hid = ? AND deleted = 0
     AND (account_id = ? OR to_account_id = ?) AND date >= ? AND date <= ? ORDER BY ord`,
    ctx.hid, acc.id, acc.id, D1, D2,
  )) {
    let a = 0;
    if (t.account_id === acc.id) a += t.type === 'income' ? t.amount : -t.amount;
    if (t.type === 'transfer' && t.to_account_id === acc.id) a += t.to_amount ?? 0;
    evs.push({ date: t.date, src: 1, source: 'transaction', id: t.id, amount: a });
  }
  for (const t of listLive(ctx.hid, 'trade')) {
    if (t.accountId !== acc.id || t.date < D1 || t.date > D2) continue;
    evs.push({ date: t.date, src: 2, source: 'transaction', id: t.id, amount: tradeEffect(t) });
  }
  // 2. recurring occurrences not yet created
  for (const r of listLive(ctx.hid, 'recurring')) {
    const tpl = r.template;
    const isFrom = tpl.accountId === acc.id;
    const isTo = tpl.type === 'transfer' && tpl.toAccountId === acc.id;
    if (!isFrom && !isTo) continue;
    const done = new Set(all<{ date: string }>('SELECT date FROM rec_done WHERE hid = ? AND rule_id = ?', ctx.hid, r.id).map((x) => x.date));
    for (const d of occurrences(r, D2)) {
      if (d < D1 || done.has(d)) continue;
      if (isClosedDate(ctx, d) || isReconciledOn(ctx, tpl.accountId, d) || (tpl.toAccountId && isReconciledOn(ctx, tpl.toAccountId, d))) continue;
      let a = 0;
      if (isFrom) a += tpl.type === 'income' ? tpl.amount : -tpl.amount;
      if (isTo) a += tpl.toAmount ?? tpl.amount;
      evs.push({ date: d, src: 3, source: 'recurring', id: r.id, amount: a });
    }
  }
  // 3. loan schedule rows
  for (const l of listLive(ctx.hid, 'loan')) {
    if (l.accountId !== acc.id) continue;
    for (const row of loanSchedule(l).rows) {
      if (row.date < D1 || row.date > D2) continue;
      evs.push({ date: row.date, src: 4, source: 'loan', id: l.id, amount: -(row.payment + row.extra) });
    }
  }
  // 4. bills pending/approved
  for (const b of listLive(ctx.hid, 'bill')) {
    if (b.accountId !== acc.id || (b.status !== 'pending' && b.status !== 'approved')) continue;
    const d = b.dueDate < D1 ? D1 : b.dueDate;
    if (d > D2) continue;
    evs.push({ date: d, src: 5, source: 'bill', id: b.id, amount: -b.amount });
  }
  // stable sort: date, then source group (insertion order within)
  const sorted = evs.map((e, i) => ({ e, i })).sort((a, b) => (a.e.date < b.e.date ? -1 : a.e.date > b.e.date ? 1 : a.e.src - b.e.src || a.i - b.i));
  const points: any[] = [];
  let bal = opening;
  let min = { date: D1, balance: opening };
  let firstNegative: string | null = opening < 0 ? D1 : null;
  for (const { e } of sorted) {
    let p = points[points.length - 1];
    if (!p || p.date !== e.date) {
      p = { date: e.date, balance: bal, events: [] };
      points.push(p);
    }
    bal += e.amount;
    p.balance = bal;
    p.events.push({ source: e.source, id: e.id, amount: e.amount });
  }
  for (const p of points) {
    if (p.balance < min.balance) min = { date: p.date, balance: p.balance };
    if (firstNegative === null && p.balance < 0) firstNegative = p.date;
  }
  return { accountId: acc.id, currency: acc.currency, opening, closing: bal, min, firstNegative, points };
});

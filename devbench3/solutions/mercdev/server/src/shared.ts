import { Ctx, defineKind, listEnt, requireWrite, createEnt, mustEnt, deleteEnt, out } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { fail, v, isObj, isStr, isInt, isDate, parseDec, reqDate } from './util.js';
import { sharedHooks, RateBook, guardClosedDate } from './ledger.js';

function memberRoles(ctx: Ctx): Map<string, string> {
  return new Map(ctx.db.all<{ user_id: string; role: string }>('SELECT user_id, role FROM members WHERE hid=?', ctx.hh.id).map((m) => [m.user_id, m.role]));
}

sharedHooks.validate = (ctx, t) => {
  const s = t.shared;
  if (!isObj(s)) v('shared must be an object');
  const roles = memberRoles(ctx);
  if (!isStr(s.paidBy) || !roles.has(s.paidBy) || roles.get(s.paidBy) === 'viewer') v('paidBy must be a non-viewer member');
  if (!['equal', 'exact', 'percent', 'weights'].includes(s.mode)) v('shared.mode invalid');
  if (!Array.isArray(s.parts) || s.parts.length < 1 || s.parts.length > 10) v('shared.parts must have 1..10 items');
  const seen = new Set<string>();
  const parts = s.parts.map((p: any) => {
    if (!isObj(p) || !isStr(p.userId) || !roles.has(p.userId) || seen.has(p.userId)) v('invalid shared part');
    seen.add(p.userId);
    if (s.mode === 'equal') {
      if (p.value !== undefined && p.value !== null) v('equal parts have no value');
      return { userId: p.userId };
    }
    if (s.mode === 'exact' || s.mode === 'weights') {
      if (!isInt(p.value) || p.value < (s.mode === 'exact' ? 0 : 1)) v('invalid part value');
      return { userId: p.userId, value: p.value };
    }
    if (typeof p.value !== 'number' || !Number.isFinite(p.value) || p.value <= 0 || parseDec(String(p.value), 2) === null) v('invalid percent');
    return { userId: p.userId, value: p.value };
  });
  if (s.mode === 'exact' && parts.reduce((a: number, p: any) => a + p.value, 0) !== t.amount) v('exact parts must sum to amount');
  if (s.mode === 'percent' && parts.reduce((a: number, p: any) => a + Number(parseDec(String(p.value), 2)), 0) !== 10000) v('percents must sum to 100');
  return { paidBy: s.paidBy, mode: s.mode, parts };
};

export function computeShares(amount: number, s: any): number[] {
  const k = s.parts.length;
  if (s.mode === 'equal') {
    const base = Math.floor(amount / k);
    const rem = amount - base * k;
    return s.parts.map((_: any, i: number) => base + (i < rem ? 1 : 0));
  }
  if (s.mode === 'exact') return s.parts.map((p: any) => p.value);
  const weights: bigint[] = s.parts.map((p: any) => (s.mode === 'percent' ? parseDec(String(p.value), 2)! : BigInt(p.value)));
  const total = weights.reduce((a, b) => a + b, 0n);
  const A = BigInt(amount);
  const floors = weights.map((w) => (A * w) / total);
  const fracs = weights.map((w) => (A * w) % total);
  let rem = A - floors.reduce((a, b) => a + b, 0n);
  const order = weights.map((_, i) => i).sort((a, b) => (fracs[b] > fracs[a] ? 1 : fracs[b] < fracs[a] ? -1 : a - b));
  const res = floors.map(Number);
  for (const i of order) {
    if (rem <= 0n) break;
    res[i]++;
    rem--;
  }
  return res;
}

sharedHooks.out = (_ctx, t) => {
  const shares = computeShares(t.amount, t.shared);
  return { ...t.shared, parts: t.shared.parts.map((p: any, i: number) => ({ ...p, share: shares[i] })) };
};

// ---------------- settlements ----------------
defineKind({
  name: 'settlement',
  plural: 'settlements',
  fields: ['from', 'to', 'amount', 'date'],
  noUpdate: true,
  create(ctx, inp) {
    if (!isObj(inp)) v('body must be an object');
    const roles = memberRoles(ctx);
    if (!isStr(inp.from) || !isStr(inp.to) || inp.from === inp.to) v('from and to must be different members');
    if (!isInt(inp.amount) || inp.amount <= 0) v('amount must be positive');
    const date = reqDate(inp, 'date');
    if (!roles.has(inp.from) || !roles.has(inp.to)) v('from and to must be members');
    return { from: inp.from, to: inp.to, amount: inp.amount, date, createdBy: ctx.uid };
  },
  update: () => v('settlements are immutable'),
  guard(ctx, before, after) {
    guardClosedDate(ctx, before?.date, after?.date);
  },
});
const settlementsSorted = (ctx: Ctx) => listEnt(ctx, 'settlement').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
route('GET', H + '/settle/payments', (r) => {
  const ctx = hctx(r);
  return settlementsSorted(ctx).map((s) => out(ctx, 'settlement', s));
});
route('POST', H + '/settle/payments', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  return reply(201, createEnt(ctx, 'settlement', r.body));
});
route('DELETE', H + '/settle/payments/:id', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  deleteEnt(ctx, 'settlement', mustEnt(ctx, 'settlement', r.params.id));
  return reply(204);
});

route('GET', H + '/settle', (r) => {
  const ctx = hctx(r);
  const all: Ctx = { ...ctx, accounts: null };
  const rb = new RateBook(all);
  const members = ctx.db.all<{ user_id: string }>('SELECT user_id FROM members WHERE hid=? ORDER BY ord', ctx.hh.id).map((m) => m.user_id);
  const paid = new Map<string, number>(), owed = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, x: number) => m.set(k, (m.get(k) ?? 0) + x);
  const cur = new Map(listEnt(all, 'account').map((a) => [a.id, a.currency]));
  for (const row of ctx.db.all<{ data: string }>(`SELECT data FROM ent WHERE hid=? AND kind='transaction' AND deleted=0 AND instr(data, '"shared":{')>0`, ctx.hh.id)) {
    const t = JSON.parse(row.data);
    if (!t.shared) continue;
    const c = cur.get(t.accountId)!;
    const shares = computeShares(t.amount, t.shared);
    const total = rb.conv(t.amount, c, t.date);
    const conv = shares.map((s) => rb.conv(s, c, t.date));
    const diff = total - conv.reduce((a, b) => a + b, 0);
    let best = 0;
    conv.forEach((x, i) => {
      if (x > conv[best]) best = i;
    });
    conv[best] += diff;
    add(paid, t.shared.paidBy, total);
    t.shared.parts.forEach((p: any, i: number) => add(owed, p.userId, conv[i]));
  }
  for (const s of listEnt(all, 'settlement')) {
    add(paid, s.from, s.amount);
    add(owed, s.to, s.amount);
  }
  rb.check();
  const balances = members.map((u) => ({ userId: u, paid: paid.get(u) ?? 0, owed: owed.get(u) ?? 0, net: (paid.get(u) ?? 0) - (owed.get(u) ?? 0) }));
  const net = new Map(balances.map((b) => [b.userId, b.net]));
  const transfers: any[] = [];
  for (let guard = 0; guard < 1000; guard++) {
    const entries = [...net.entries()].filter(([, x]) => x !== 0);
    if (entries.length < 2) break;
    const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    const debtor = entries.reduce((m, e) => (e[1] < m[1] || (e[1] === m[1] && cmp(e[0], m[0]) < 0) ? e : m));
    const creditor = entries.reduce((m, e) => (e[1] > m[1] || (e[1] === m[1] && cmp(e[0], m[0]) < 0) ? e : m));
    if (debtor[1] >= 0 || creditor[1] <= 0) break;
    const amt = Math.min(-debtor[1], creditor[1]);
    transfers.push({ from: debtor[0], to: creditor[0], amount: amt });
    net.set(debtor[0], debtor[1] + amt);
    net.set(creditor[0], creditor[1] - amt);
  }
  return { baseCurrency: ctx.hh.base, balances, transfers };
});

export { fail, isDate };

import { Ctx, defineKind, getEnt, listEnt, mustEnt, requireOwner, requireWrite, writeEnt, out, today, createEnt, getRow, nowIso } from './core.js';
import { route, H, hctx } from './http.js';
import { ApiError, fail, v, isObj, isStr, isInt, isDate, isMonth, reqStr, reqDate, Q, lastDay, monthAdd, daysInMonth, dateToDays, addDays, irr } from './util.js';
import { RateBook, balanceOf, uniqueName, billHooks, txEffects, occurrences, isClosedDate, isReconciledTx } from './ledger.js';
import { restCrud } from './api.js';
import { holdings, priceMissing, tradeEffect } from './invest.js';
import { monthRange } from './reports.js';
import { schedule } from './loans.js';

// ---------------- performance ----------------
route('GET', H + '/accounts/:id/performance', (r) => {
  const ctx = hctx(r);
  const a = mustEnt(ctx, 'account', r.params.id);
  const months = monthRange(r.query.from, r.query.to);
  const missing: { symbol: string; date: string }[] = [];
  const V = (d: string) => balanceOf(ctx, a, d) + holdings(ctx, a.id, d, missing).positions.reduce((s, p) => s + (p.marketValue ?? 0), 0);
  const first = lastDay(monthAdd(months[0], -1));
  const flowsAll = ctx.db.all<any>(
    `SELECT date, CASE WHEN to_account_id=? THEN to_amount ELSE -amount END f, ord FROM tx WHERE hid=? AND type='transfer' AND (account_id=? OR to_account_id=?) AND date>? AND date<=? ORDER BY date, ord`,
    a.id, ctx.hh.id, a.id, a.id, first, lastDay(months[months.length - 1]),
  );
  const rows: any[] = [];
  let twr: Q | null = new Q(1);
  let bmv = V(first);
  const firstBmv = bmv;
  let emv = bmv;
  for (const m of months) {
    emv = V(lastDay(m));
    const N = daysInMonth(+m.slice(0, 4), +m.slice(5, 7));
    const fl = flowsAll.filter((f) => f.date.slice(0, 7) === m);
    const CF = fl.reduce((s, f) => s + f.f, 0);
    let W = new Q(0);
    for (const f of fl) W = W.add(new Q(BigInt(f.f) * BigInt(N - +f.date.slice(8, 10)), BigInt(N)));
    const den = W.add(bmv);
    let R: Q | null = null;
    if (den.cmp(0) > 0) R = new Q(emv - bmv - CF).div(den);
    rows.push({ month: m, bmv, emv, flows: CF, return: R ? R.toFixed(6) : null });
    twr = twr && R ? twr.mul(R.add(1)) : null;
    bmv = emv;
  }
  priceMissing(missing);
  const cf = [{ t: dateToDays(first), a: -firstBmv }, ...flowsAll.map((f) => ({ t: dateToDays(f.date), a: -f.f })), { t: dateToDays(lastDay(months[months.length - 1])), a: emv }];
  return { accountId: a.id, currency: a.currency, months: rows, twr: twr ? twr.sub(1).toFixed(6) : null, irr: irr(cf) };
});

// ---------------- vendors ----------------
export function ibanValid(s: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const re = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of re) {
    const n = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const dgt of n) rem = (rem * 10 + Number(dgt)) % 97;
  }
  return rem === 1;
}
function validVendor(ctx: Ctx, d: any, selfId: string | null): any {
  if (!isObj(d)) v('body must be an object');
  const name = reqStr(d, 'name', 1, 50);
  if (!isStr(d.country) || !/^[A-Z]{2}$/.test(d.country)) v('country invalid');
  let iban = d.iban ?? null;
  if (iban !== null) {
    if (!isStr(iban)) v('iban invalid');
    iban = iban.replace(/\s+/g, '').toUpperCase();
    if (!ibanValid(iban)) v('iban invalid');
  }
  let defaultCategoryId = d.defaultCategoryId ?? null;
  if (defaultCategoryId !== null) {
    const c = getEnt(ctx, 'category', defaultCategoryId);
    if (!c) fail('NOT_FOUND', 'category not found');
    if (c.kind !== 'expense') v('category must be expense');
    defaultCategoryId = c.id;
  }
  uniqueName(ctx, 'vendor', name, selfId);
  return { name, country: d.country, iban, defaultCategoryId };
}
defineKind({
  name: 'vendor',
  plural: 'vendors',
  fields: ['name', 'country', 'iban', 'defaultCategoryId'],
  create: (ctx, inp) => validVendor(ctx, inp, null),
  update: (ctx, cur, p) => ({ ...cur, ...validVendor(ctx, { ...cur, ...p }, cur.id) }),
  remove(ctx, cur) {
    if (listEnt(ctx, 'bill', true).some((b) => b.vendorId === cur.id)) fail('IN_USE', 'vendor has bills');
  },
});
const byName = (a: any, b: any) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0);
restCrud('vendor', '/vendors', { list: (ctx) => listEnt(ctx, 'vendor').sort(byName) });

// ---------------- bills ----------------
const BILL_USER = ['vendorId', 'accountId', 'entityId', 'number', 'issueDate', 'dueDate', 'amount', 'categoryId'];
function validBill(ctx: Ctx, d: any, selfId: string | null): any {
  if (!isObj(d)) v('body must be an object');
  if (!isStr(d.vendorId) || !isStr(d.accountId)) v('vendorId and accountId required');
  const number = reqStr(d, 'number', 1, 50, false);
  const issueDate = reqDate(d, 'issueDate');
  const dueDate = reqDate(d, 'dueDate');
  if (dueDate < issueDate) v('dueDate before issueDate');
  if (!isInt(d.amount) || d.amount <= 0) v('amount must be positive');
  if (d.categoryId !== undefined && d.categoryId !== null && !isStr(d.categoryId)) v('categoryId invalid');
  const vendor = mustEnt(ctx, 'vendor', d.vendorId);
  const acc = mustEnt(ctx, 'account', d.accountId);
  let entityId = d.entityId ?? null;
  if (entityId !== null) entityId = mustEnt(ctx, 'entity', entityId).id;
  const catId = d.categoryId ?? vendor.defaultCategoryId;
  if (!catId) v('categoryId required');
  const cat = mustEnt(ctx, 'category', catId);
  if (cat.kind !== 'expense') v('category must be expense');
  if (listEnt(ctx, 'bill', true).some((b) => b.id !== selfId && b.vendorId === vendor.id && b.number === number)) fail('DUPLICATE', 'bill number already used for vendor');
  return { vendorId: vendor.id, accountId: acc.id, entityId, number, issueDate, dueDate, amount: d.amount, categoryId: cat.id };
}
defineKind({
  name: 'bill',
  plural: 'bills',
  fields: BILL_USER,
  create(ctx, inp) {
    return { ...validBill(ctx, inp, null), status: 'draft', requiredApprovals: 0, approvals: [], submittedBy: null, createdBy: ctx.uid, transactionId: null, rejectReason: null };
  },
  update(ctx, cur, p) {
    if (cur.status !== 'draft') fail('BILL_LOCKED', 'bill is locked');
    const u: any = {};
    for (const f of BILL_USER) u[f] = f in p ? p[f] : cur[f];
    return { ...cur, ...validBill(ctx, u, cur.id) };
  },
  remove(_ctx, cur) {
    if (!['draft', 'rejected', 'canceled'].includes(cur.status)) fail('BILL_LOCKED', 'bill cannot be deleted in this status');
  },
});
billHooks.paidTx = (ctx, txId) => !!ctx.db.get(`SELECT 1 FROM ent WHERE hid=? AND kind='bill' AND deleted=0 AND instr(data, ?)>0 AND instr(data, '"status":"paid"')>0`, ctx.hh.id, txId);

restCrud('bill', '/bills', {
  list(ctx, r) {
    const st = r.query.status;
    const overdue = r.query.overdue === 'true';
    const t = today(ctx);
    return listEnt(ctx, 'bill')
      .filter((b) => (!st || b.status === st) && (!overdue || ((b.status === 'pending' || b.status === 'approved') && b.dueDate < t)))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  },
});

function policy(ctx: Ctx): { rules: { minAmount: number; approvals: number }[] } {
  const p = ctx.db.get<{ policy: string | null }>('SELECT policy FROM households WHERE id=?', ctx.hh.id)!.policy;
  return p ? JSON.parse(p) : { rules: [] };
}
route('GET', H + '/approval-policy', (r) => policy(hctx(r)));
route('PUT', H + '/approval-policy', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const rules = r.body?.rules;
  if (!Array.isArray(rules)) v('rules required');
  const seen = new Set<number>();
  const list = rules.map((x: any) => {
    if (!isObj(x) || !isInt(x.minAmount) || x.minAmount < 0 || !isInt(x.approvals) || x.approvals < 1 || x.approvals > 5 || seen.has(x.minAmount)) v('invalid rule');
    seen.add(x.minAmount);
    return { minAmount: x.minAmount, approvals: x.approvals };
  });
  list.sort((a: any, b: any) => a.minAmount - b.minAmount);
  ctx.db.run('UPDATE households SET policy=? WHERE id=?', JSON.stringify({ rules: list }), ctx.hh.id);
  return { rules: list };
});

function billAction(name: string, fn: (ctx: Ctx, b: any, body: any) => any): void {
  route('POST', H + `/bills/:id/${name}`, (r) => {
    const ctx = hctx(r);
    requireWrite(ctx);
    const b = mustEnt(ctx, 'bill', r.params.id);
    const next = fn(ctx, { ...b }, r.body ?? {});
    delete next.version;
    return out(ctx, 'bill', writeEnt(ctx, 'bill', b.id, next));
  });
}
const need = (b: any, ...st: string[]) => {
  if (!st.includes(b.status)) fail('INVALID_STATE', `bill is ${b.status}`);
};
billAction('submit', (ctx, b) => {
  need(b, 'draft');
  const rb = new RateBook(ctx);
  const acc = getRow(ctx, 'account', b.accountId)!.data;
  const base = rb.conv(b.amount, acc.currency, b.issueDate);
  rb.check();
  const rule = policy(ctx).rules.filter((x) => x.minAmount <= base).pop();
  const req = rule ? rule.approvals : 0;
  return { ...b, status: req === 0 ? 'approved' : 'pending', submittedBy: ctx.uid, requiredApprovals: req };
});
const selfCheck = (ctx: Ctx, b: any) => {
  if (b.createdBy === ctx.uid || b.submittedBy === ctx.uid) fail('SELF_APPROVAL', 'cannot approve own bill');
};
billAction('approve', (ctx, b) => {
  need(b, 'pending');
  selfCheck(ctx, b);
  if (b.approvals.some((a: any) => a.userId === ctx.uid)) fail('ALREADY_APPROVED', 'already approved');
  const approvals = [...b.approvals, { userId: ctx.uid, at: nowIso(ctx.app) }];
  return { ...b, approvals, status: approvals.length >= b.requiredApprovals ? 'approved' : 'pending' };
});
billAction('reject', (ctx, b, body) => {
  need(b, 'pending');
  const reason = body.reason;
  if (!isStr(reason) || reason.length < 1 || reason.length > 200) v('reason must be 1..200 characters');
  selfCheck(ctx, b);
  return { ...b, status: 'rejected', rejectReason: reason };
});
billAction('cancel', (_ctx, b) => {
  need(b, 'draft', 'pending', 'approved');
  return { ...b, status: 'canceled' };
});
billAction('pay', (ctx, b, body) => {
  need(b, 'approved');
  if (!isDate(body.date)) v('date invalid');
  const vendor = getRow(ctx, 'vendor', b.vendorId)!.data;
  const t = createEnt(ctx, 'transaction', { type: 'expense', date: body.date, accountId: b.accountId, amount: b.amount, splits: [{ categoryId: b.categoryId, amount: b.amount }], payee: vendor.name, note: `Bill ${b.number}` });
  return { ...b, status: 'paid', transactionId: t.id };
});

// ---------------- forecast ----------------
route('GET', H + '/accounts/:id/forecast', (r) => {
  const ctx = hctx(r);
  const a = mustEnt(ctx, 'account', r.params.id);
  const { from: D1, to: D2 } = r.query;
  if (!isDate(D1) || !isDate(D2) || D1 > D2 || dateToDays(D2) - dateToDays(D1) + 1 > 366) v('from/to invalid');
  const opening = balanceOf(ctx, a, addDays(D1, -1));
  const days = new Map<string, { src: number; ord: number; sub: number; ev: any }[]>();
  const push = (d: string, src: number, ord: number, sub: number, ev: any) => {
    let l = days.get(d);
    if (!l) days.set(d, (l = []));
    l.push({ src, ord, sub, ev });
  };
  for (const t of ctx.db.all<any>('SELECT id, ord FROM tx WHERE hid=? AND (account_id=? OR to_account_id=?) AND date>=? AND date<=?', ctx.hh.id, a.id, a.id, D1, D2)) {
    const d = getRow(ctx, 'transaction', t.id)!.data;
    const amt = txEffects(d).filter(([x]) => x === a.id).reduce((s, [, y]) => s + y, 0);
    push(d.date, 1, t.ord, 0, { source: 'transaction', id: d.id, amount: amt });
  }
  for (const row of ctx.db.all<any>(`SELECT data, ord FROM ent WHERE hid=? AND kind='trade' AND deleted=0 AND instr(data, ?)>0`, ctx.hh.id, a.id)) {
    const t = JSON.parse(row.data);
    if (t.accountId === a.id && t.date >= D1 && t.date <= D2) push(t.date, 1, 1e15 + row.ord, 0, { source: 'transaction', id: t.id, amount: tradeEffect(t) });
  }
  for (const row of ctx.db.all<any>(`SELECT data, ord FROM ent WHERE hid=? AND kind='recurring' AND deleted=0 ORDER BY ord`, ctx.hh.id)) {
    const rr = JSON.parse(row.data);
    const tp = rr.template;
    let amt = 0;
    if (tp.accountId === a.id) amt = tp.type === 'income' ? tp.amount : -tp.amount;
    else if (tp.toAccountId === a.id) amt = tp.toAmount ?? tp.amount;
    else continue;
    for (const d of occurrences(rr, D2, D1)) {
      if (ctx.db.get('SELECT 1 FROM recdone WHERE hid=? AND rule_id=? AND date=?', ctx.hh.id, rr.id, d)) continue;
      if (isClosedDate(ctx, d) || isReconciledTx(ctx, { date: d, accountId: tp.accountId, toAccountId: tp.toAccountId })) continue;
      push(d, 2, row.ord, 0, { source: 'recurring', id: rr.id, amount: amt });
    }
  }
  for (const row of ctx.db.all<any>(`SELECT data, ord FROM ent WHERE hid=? AND kind='loan' AND deleted=0 ORDER BY ord`, ctx.hh.id)) {
    const l = JSON.parse(row.data);
    if (l.accountId !== a.id) continue;
    for (const x of schedule(l).rows) if (x.date >= D1 && x.date <= D2) push(x.date, 3, row.ord, x.n, { source: 'loan', id: l.id, amount: -(x.payment + x.extra) });
  }
  for (const row of ctx.db.all<any>(`SELECT data, ord FROM ent WHERE hid=? AND kind='bill' AND deleted=0 ORDER BY ord`, ctx.hh.id)) {
    const b = JSON.parse(row.data);
    if (b.accountId !== a.id || (b.status !== 'pending' && b.status !== 'approved') || b.dueDate > D2) continue;
    push(b.dueDate < D1 ? D1 : b.dueDate, 4, row.ord, 0, { source: 'bill', id: b.id, amount: -b.amount });
  }
  let bal = opening;
  let min = { date: D1, balance: opening };
  let firstNegative: string | null = opening < 0 ? D1 : null;
  const points = [...days.keys()].sort().map((d) => {
    const evs = days.get(d)!.sort((x, y) => x.src - y.src || x.ord - y.ord || x.sub - y.sub).map((e) => e.ev);
    bal += evs.reduce((s, e) => s + e.amount, 0);
    if (bal < min.balance) min = { date: d, balance: bal };
    if (bal < 0 && !firstNegative) firstNegative = d;
    return { date: d, balance: bal, events: evs };
  });
  return { accountId: a.id, currency: a.currency, opening, closing: bal, min, firstNegative, points };
});

export { ApiError, isMonth };

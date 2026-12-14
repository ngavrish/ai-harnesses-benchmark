/** FORECAST.md — projected account balance from transactions, trades, recurring rules, loans and bills. */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { invalid } from '../lib/errors.js';
import { addDays, dateToDays, reqDate, type Obj } from '../lib/validate.js';
import { isClosedDate, type Ctx } from '../context.js';
import { listEnt } from '../store.js';
import { getVisible } from '../crud.js';
import { accountBalance } from '../entities/account.js';
import { isOccurrenceDone, occurrences } from '../entities/recurring.js';
import { isReconciledTx } from '../entities/transaction.js';
import { loanSchedule } from './loans.js';

interface Ev {
  date: string;
  /** source rank 1..4, then order key within the source */
  rank: number;
  k1: number;
  k2: number;
  source: string;
  id: string;
  amount: number;
}

export function forecast(ctx: Ctx, acc: Obj, d1: string, d2: string): Obj {
  const hid = ctx.hid;
  const opening = accountBalance(hid, acc, addDays(d1, -1));
  const evs: Ev[] = [];
  // 1. transactions, then trades of the same day
  const txs = db().all<{ id: string; date: string; ord: number; type: string; acc: string; acc2: string | null; amount: number; amount2: number | null }>(
    'SELECT id, date, ord, type, acc, acc2, amount, amount2 FROM txi WHERE hid = ? AND (acc = ? OR acc2 = ?) AND date >= ? AND date <= ?',
    hid, acc.id, acc.id, d1, d2,
  );
  for (const t of txs) {
    const amount = t.acc === acc.id ? (t.type === 'income' ? t.amount : -t.amount) : (t.amount2 as number);
    evs.push({ date: t.date, rank: 1, k1: 0, k2: t.ord, source: 'transaction', id: t.id, amount });
  }
  const trades = db().all<{ id: string; date: string; ord: number; delta: number }>(
    'SELECT id, date, ord, delta FROM trade_idx WHERE hid = ? AND acc = ? AND date >= ? AND date <= ?',
    hid, acc.id, d1, d2,
  );
  for (const t of trades) evs.push({ date: t.date, rank: 1, k1: 1, k2: t.ord, source: 'transaction', id: t.id, amount: t.delta });
  // 2. recurring occurrences not yet created
  listEnt(hid, 'recurring').forEach((rule, idx) => {
    const t = rule.template;
    let amount: number;
    if (t.accountId === acc.id) amount = t.type === 'income' ? t.amount : -t.amount;
    else if (t.toAccountId === acc.id) amount = t.toAmount ?? t.amount;
    else return;
    for (const d of occurrences(rule, d2, d1)) {
      if (isOccurrenceDone(hid, rule.id, d)) continue;
      if (isClosedDate(ctx, d)) continue;
      if (isReconciledTx(ctx, { ...t, toAccountId: t.toAccountId ?? null, date: d })) continue;
      evs.push({ date: d, rank: 2, k1: idx, k2: 0, source: 'recurring', id: rule.id, amount });
    }
  });
  // 3. loan schedule rows
  listEnt(hid, 'loan').forEach((loan, idx) => {
    if (loan.accountId !== acc.id) return;
    for (const row of loanSchedule(loan).rows) {
      if (row.date < d1 || row.date > d2) continue;
      evs.push({ date: row.date, rank: 3, k1: idx, k2: row.n, source: 'loan', id: loan.id, amount: -(row.payment + row.extra) });
    }
  });
  // 4. bills (PAYABLES.md) pending/approved
  listEnt(hid, 'bill').forEach((bill, idx) => {
    if (bill.accountId !== acc.id || (bill.status !== 'pending' && bill.status !== 'approved')) return;
    if (typeof bill.dueDate !== 'string' || bill.dueDate > d2) return;
    const date = bill.dueDate < d1 ? d1 : bill.dueDate;
    evs.push({ date, rank: 4, k1: idx, k2: 0, source: 'bill', id: bill.id, amount: -bill.amount });
  });
  evs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.rank - b.rank || a.k1 - b.k1 || a.k2 - b.k2));
  const points: Obj[] = [];
  let bal = opening;
  for (const e of evs) {
    let p = points[points.length - 1];
    if (!p || p.date !== e.date) points.push((p = { date: e.date, balance: 0, events: [] }));
    bal += e.amount;
    p.balance = bal;
    p.events.push({ source: e.source, id: e.id, amount: e.amount });
  }
  let min = { date: d1, balance: opening };
  let firstNegative: string | null = opening < 0 ? d1 : null;
  for (const p of points) {
    if (p.balance < min.balance) min = { date: p.date, balance: p.balance };
    if (firstNegative === null && p.balance < 0) firstNegative = p.date;
  }
  return { accountId: acc.id, currency: acc.currency, opening, closing: bal, min, firstNegative, points };
}

export function register(): void {
  route('GET', '/api/households/:hid/accounts/:id/forecast', (r) => {
    const d1 = reqDate(r.query.get('from'), 'from');
    const d2 = reqDate(r.query.get('to'), 'to');
    if (d1 > d2) invalid('from must be <= to');
    if (dateToDays(d2) - dateToDays(d1) + 1 > 366) invalid('at most 366 days');
    const acc = getVisible(r.ctx, 'account', r.params.id);
    return ok(forecast(r.ctx, acc, d1, d2));
  });
}

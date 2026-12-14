/** FORECAST.md — projected account balance from transactions, trades, recurring, loans, bills. */
import type { App } from '../../app.js';
import { q } from '../../db.js';
import { notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { accountBalance } from '../../core/balance.js';
import { addDays, isDate, lastDayOfMonth, toDays } from '../../core/dates.js';
import { occurrences } from '../../core/recurring-run.js';
import { getEntity, getVisible, listEntities } from '../../core/store.js';
import type { Loan } from '../loans/index.js';
import { scheduleOf } from '../loans/index.js';

interface Ev {
  source: 'transaction' | 'recurring' | 'loan' | 'bill';
  id: string;
  amount: number;
}

const SRC_ORDER = { transaction: 0, recurring: 1, loan: 2, bill: 3 } as const;

export function registerForecast(r: Router, _app: App): void {
  r.get('/api/households/:hid/accounts/:id/forecast', (ctx: Ctx) => {
    const { from: D1, to: D2 } = ctx.query;
    if (!isDate(D1) || !isDate(D2)) throw validation('from and to must be YYYY-MM-DD');
    if (D1 > D2) throw validation('from must be <= to');
    if (toDays(D2) - toDays(D1) + 1 > 366) throw validation('at most 366 days');
    const c = ctx.rc();
    const acc = getVisible(c, 'account', ctx.params.id);
    if (!acc) throw notFound('account not found');
    const opening = accountBalance(c, acc, addDays(D1, -1));
    // per date: list of [sourceOrder, seqWithinSource, event]
    const byDate = new Map<string, Array<{ s: number; k: number; ev: Ev }>>();
    let k = 0;
    const push = (date: string, ev: Ev) => {
      const l = byDate.get(date) ?? [];
      l.push({ s: SRC_ORDER[ev.source], k: k++, ev });
      byDate.set(date, l);
    };
    // 1. transactions, then trades of the same day
    const txns = q(
      c.db,
      `SELECT id, k_date, k_acc, k_acc2, k_kind, k_amount, k_amount2 FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0
       AND (k_acc = ? OR k_acc2 = ?) AND k_date >= ? AND k_date <= ? ORDER BY ord`,
    ).all(c.hid, acc.id, acc.id, D1, D2) as Array<{ id: string; k_date: string; k_acc: string; k_acc2: string | null; k_kind: string; k_amount: number; k_amount2: number | null }>;
    for (const t of txns) {
      const amount = t.k_acc === acc.id ? (t.k_kind === 'income' ? t.k_amount : -t.k_amount) : (t.k_amount2 ?? 0);
      push(t.k_date, { source: 'transaction', id: t.id, amount });
    }
    const trades = q(
      c.db,
      `SELECT id, k_date, k_amount FROM ent WHERE hid = ? AND type = 'trade' AND deleted = 0 AND k_acc = ? AND k_date >= ? AND k_date <= ? ORDER BY ord`,
    ).all(c.hid, acc.id, D1, D2) as Array<{ id: string; k_date: string; k_amount: number }>;
    for (const t of trades) push(t.k_date, { source: 'transaction', id: t.id, amount: t.k_amount });
    // 2. recurring
    const closedEnd = c.hh.closed_through ? lastDayOfMonth(c.hh.closed_through) : null;
    const reconciledOf = (id: unknown): string | null => {
      if (typeof id !== 'string') return null;
      const a = getEntity(c.db, c.hid, 'account', id);
      return a?.reconciledThrough ?? null;
    };
    for (const rule of listEntities(c.db, c.hid, 'recurring')) {
      const t = rule.template ?? {};
      const out = t.accountId === acc.id;
      const inn = t.toAccountId === acc.id;
      if (!out && !inn) continue;
      const amount = out ? (t.type === 'income' ? t.amount : -t.amount) : (t.toAmount ?? t.amount);
      const done = new Set(
        (q(c.db, 'SELECT date FROM recurring_done WHERE hid = ? AND rule_id = ?').all(c.hid, rule.id) as Array<{ date: string }>).map((x) => x.date),
      );
      const rec1 = reconciledOf(t.accountId);
      const rec2 = reconciledOf(t.toAccountId);
      for (const d of occurrences(rule, D2)) {
        if (d < D1 || done.has(d)) continue;
        if (closedEnd && d <= closedEnd) continue;
        if ((rec1 && d <= rec1) || (rec2 && d <= rec2)) continue;
        push(d, { source: 'recurring', id: rule.id, amount });
      }
    }
    // 3. loans
    for (const l of listEntities(c.db, c.hid, 'loan') as Loan[]) {
      if (l.accountId !== acc.id) continue;
      const s = scheduleOf(l);
      for (const row of s.rows) {
        if (row.date < D1 || row.date > D2) continue;
        push(row.date, { source: 'loan', id: l.id, amount: -(row.payment + row.extra) });
      }
    }
    // 4. bills
    for (const b of listEntities(c.db, c.hid, 'bill')) {
      if (b.accountId !== acc.id || (b.status !== 'pending' && b.status !== 'approved')) continue;
      if (typeof b.dueDate !== 'string' || typeof b.amount !== 'number') continue;
      const d = b.dueDate < D1 ? D1 : b.dueDate;
      if (d > D2) continue;
      push(d, { source: 'bill', id: b.id, amount: -b.amount });
    }
    const dates = [...byDate.keys()].sort();
    let bal = opening;
    let min = { date: D1, balance: opening };
    let firstNegative: string | null = opening < 0 ? D1 : null;
    const points = dates.map((date) => {
      const evs = byDate.get(date)!.sort((a, b) => a.s - b.s || a.k - b.k).map((x) => x.ev);
      for (const e of evs) bal += e.amount;
      if (bal < min.balance) min = { date, balance: bal };
      if (firstNegative === null && bal < 0) firstNegative = date;
      return { date, balance: bal, events: evs };
    });
    return { accountId: acc.id, currency: acc.currency, opening, closing: bal, min, firstNegative, points };
  });
}

/** PERFORMANCE.md — account Modified Dietz monthly returns, TWR, investor IRR. */
import type { App } from '../../app.js';
import { q } from '../../db.js';
import { notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { accountBalance } from '../../core/balance.js';
import { addMonths, isMonth, lastDayOfMonth, monthDiff, monthRange } from '../../core/dates.js';
import { getVisible } from '../../core/store.js';
import { performanceReport } from '../../lib/irr.js';
import { positionsValues } from '../invest/index.js';

export function registerPerformance(r: Router, _app: App): void {
  r.get('/api/households/:hid/accounts/:id/performance', (ctx: Ctx) => {
    const { from, to } = ctx.query;
    if (!isMonth(from) || !isMonth(to)) throw validation('from and to must be YYYY-MM');
    if (from > to) throw validation('from must be <= to');
    if (monthDiff(from, to) + 1 > 120) throw validation('at most 120 months');
    const c = ctx.rc();
    const acc = getVisible(c, 'account', ctx.params.id);
    if (!acc) throw notFound('account not found');
    const months = monthRange(from, to);
    const start = lastDayOfMonth(addMonths(from, -1));
    const ends = months.map(lastDayOfMonth);
    const dates = [start, ...ends];
    const pv = positionsValues(c, [acc.id], dates);
    const V = (d: string) => accountBalance(c, acc, d) + (pv.get(`${acc.id}|${d}`) ?? 0);
    const values = dates.map(V);
    const rows = q(
      c.db,
      `SELECT k_date, k_acc, k_acc2, k_amount, k_amount2 FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_kind = 'transfer'
       AND (k_acc = ? OR k_acc2 = ?) AND k_date > ? AND k_date <= ? ORDER BY k_date, ord`,
    ).all(c.hid, acc.id, acc.id, start, ends[ends.length - 1]) as Array<{
      k_date: string;
      k_acc: string;
      k_acc2: string;
      k_amount: number;
      k_amount2: number;
    }>;
    const flowsByMonth = new Map<string, Array<{ date: string; amount: number }>>();
    for (const t of rows) {
      const m = t.k_date.slice(0, 7);
      const amount = t.k_acc2 === acc.id ? t.k_amount2 : -t.k_amount;
      const l = flowsByMonth.get(m) ?? [];
      l.push({ date: t.k_date, amount });
      flowsByMonth.set(m, l);
    }
    const body = performanceReport(
      months.map((m, i) => ({ month: m, bmv: values[i], emv: values[i + 1], flows: flowsByMonth.get(m) ?? [] })),
    );
    return { accountId: acc.id, currency: acc.currency, months: body.months, twr: body.twr, irr: body.irr };
  });
}

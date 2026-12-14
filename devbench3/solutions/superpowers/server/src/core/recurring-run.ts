import type { App } from '../app.js';
import { q, writeTx } from '../db.js';
import { ApiError, validation } from '../errors.js';
import type { Ctx } from '../http/context.js';
import type { Router } from '../http/router.js';
import { addDays, addMonthsClamped, isDate } from './dates.js';
import type { WriteCtx } from './registry.js';
import type { RecurringRule } from './entities/recurring.js';
import { createEntity, listEntities, toRest } from './store.js';
import { requireObj } from './validate.js';

/** Error codes that make batch paths skip an item and treat it as processed. */
export const SKIP_AS_DONE = new Set(['PERIOD_CLOSED', 'RECONCILED']);

export function occurrences(rule: Pick<RecurringRule, 'startDate' | 'frequency' | 'interval' | 'endDate'>, until: string): string[] {
  const end = rule.endDate && rule.endDate < until ? rule.endDate : until;
  const out: string[] = [];
  const day = Number(rule.startDate.slice(8, 10));
  for (let k = 0; k < 200000; k++) {
    const d =
      rule.frequency === 'daily'
        ? addDays(rule.startDate, k * rule.interval)
        : rule.frequency === 'weekly'
          ? addDays(rule.startDate, 7 * k * rule.interval)
          : addMonthsClamped(rule.startDate, k * rule.interval, day);
    if (d > end) break;
    out.push(d);
  }
  return out;
}

/** Creates all due occurrences ≤ until not yet generated (idempotent via recurring_done). Must run inside writeTx. */
export function runRecurring(c: WriteCtx, until: string): any[] {
  const rules = listEntities(c.db, c.hid, 'recurring') as RecurringRule[];
  const due: Array<{ date: string; idx: number; rule: RecurringRule }> = [];
  rules.forEach((rule, idx) => {
    const done = new Set(
      (q(c.db, 'SELECT date FROM recurring_done WHERE hid = ? AND rule_id = ?').all(c.hid, rule.id) as Array<{ date: string }>).map((r) => r.date),
    );
    for (const d of occurrences(rule, until)) if (!done.has(d)) due.push({ date: d, idx, rule });
  });
  due.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.idx - b.idx));
  const created: any[] = [];
  const mark = (ruleId: string, date: string) =>
    q(c.db, 'INSERT OR IGNORE INTO recurring_done(hid, rule_id, date) VALUES (?,?,?)').run(c.hid, ruleId, date);
  for (const { date, rule } of due) {
    try {
      const t = writeTx(c.db, () => {
        const obj = createEntity(c, 'transaction', { ...rule.template, date, recurringId: rule.id }, { trusted: true });
        mark(rule.id, date);
        return obj;
      });
      created.push(t);
    } catch (e) {
      if (e instanceof ApiError) {
        if (SKIP_AS_DONE.has(e.code)) mark(rule.id, date);
        continue;
      }
      throw e;
    }
  }
  return created;
}

export function registerRecurringRoutes(r: Router, _app: App): void {
  r.post(
    '/api/households/:hid/recurring/run',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      if (!isDate(b.until)) throw validation('until must be YYYY-MM-DD');
      const created = ctx.write((c) => runRecurring(c, b.until), 'recurring');
      const c = ctx.rc();
      return { created: created.map((t) => toRest(c, 'transaction', t)) };
    },
    { minRole: 'editor' },
  );
}

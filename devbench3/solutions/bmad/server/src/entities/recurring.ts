import { db } from '../db.js';
import { invalid } from '../lib/errors.js';
import { addDays, addMonthsClamp, dateToDays, isInt, isObj, parseYmd, reqDate, type Obj } from '../lib/validate.js';
import { accountVisible, isClosedDate, type Ctx } from '../context.js';
import { countEnt, defineEntity, listEnt } from '../store.js';
import { checkLimit } from '../plan.js';
import { runGuards } from '../hooks.js';
import { isReconciledTx, normalizeTxFormat, txRefs } from './transaction.js';
import { createEnt } from '../crud.js';

const TEMPLATE_FIELDS = ['type', 'accountId', 'amount', 'splits', 'toAccountId', 'toAmount', 'payee', 'note', 'tags', 'shared'];

export function templateOf(t: Obj): Obj {
  const out: Obj = {
    type: t.type,
    accountId: t.accountId,
    amount: t.amount,
    splits: t.splits,
    toAccountId: t.toAccountId,
    toAmount: t.toAmount,
    payee: t.payee,
    note: t.note,
  };
  if (t.tags && t.tags.length) out.tags = t.tags;
  if (t.shared) out.shared = t.shared;
  return out;
}

export const recurringDef = defineEntity({
  type: 'recurring',
  plural: 'recurring',
  snapshot: true,
  undoable: true,
  normalize(_ctx, input) {
    if (!isObj(input.template)) invalid('template must be an object');
    const startDate = reqDate(input.startDate, 'startDate');
    const tin: Obj = {};
    for (const f of TEMPLATE_FIELDS) if (input.template[f] !== undefined) tin[f] = input.template[f];
    const tx = normalizeTxFormat({ ...tin, date: startDate }, null);
    const frequency = input.frequency;
    if (frequency !== 'daily' && frequency !== 'weekly' && frequency !== 'monthly') invalid('frequency must be daily, weekly or monthly');
    const interval = input.interval === undefined ? 1 : input.interval;
    if (!isInt(interval) || interval < 1 || interval > 365) invalid('interval must be 1..365');
    let endDate: string | null = null;
    if (input.endDate !== undefined && input.endDate !== null) {
      endDate = reqDate(input.endDate, 'endDate');
      if (endDate < startDate) invalid('endDate must be >= startDate');
    }
    return { template: templateOf(tx), startDate, frequency, interval, endDate };
  },
  refs(ctx, next) {
    const t = { ...next.template, date: next.startDate, tags: next.template.tags ?? [], shared: next.template.shared ?? null };
    txRefs(ctx, t, false, null);
    next.template.toAmount = t.toAmount;
  },
  guard(ctx, prev, next) {
    runGuards(ctx, 'recurring', prev, next);
  },
  conflicts(ctx, prev) {
    if (!prev) checkLimit(ctx, 'recurring', countEnt(ctx.hid, 'recurring'));
  },
  remapIds(data, map) {
    const t = data.template ?? {};
    const template = {
      ...t,
      accountId: map(t.accountId),
      toAccountId: t.toAccountId ? map(t.toAccountId) : null,
      splits: (t.splits ?? []).map((s: Obj) => ({ ...s, categoryId: map(s.categoryId) })),
    };
    return { ...data, template };
  },
  visible(ctx, data) {
    return accountVisible(ctx, data.template.accountId) && (!data.template.toAccountId || accountVisible(ctx, data.template.toAccountId));
  },
});

/** occurrence dates of rule up to `until` inclusive (from optional `from`) */
export function occurrences(rule: Obj, until: string, from?: string): string[] {
  const out: string[] = [];
  const start = rule.startDate as string;
  const end = rule.endDate && rule.endDate < until ? rule.endDate : until;
  if (start > end) return out;
  const iv = rule.interval as number;
  if (rule.frequency === 'monthly') {
    const anchor = parseYmd(start)[2];
    for (let k = 0; ; k++) {
      const d = addMonthsClamp(start, k * iv, anchor);
      if (d > end) break;
      if (!from || d >= from) out.push(d);
    }
  } else {
    const step = rule.frequency === 'weekly' ? 7 * iv : iv;
    let k0 = 0;
    if (from && from > start) k0 = Math.max(0, Math.floor((dateToDays(from) - dateToDays(start)) / step));
    for (let k = k0; ; k++) {
      const d = addDays(start, k * step);
      if (d > end) break;
      if (!from || d >= from) out.push(d);
    }
  }
  return out;
}

export function isOccurrenceDone(hid: string, ruleId: string, date: string): boolean {
  return !!db().get('SELECT 1 FROM rec_done WHERE hid = ? AND rule_id = ? AND date = ?', hid, ruleId, date);
}

/** SPEC §6 run until U. Returns created transactions ordered by date then rule order. */
export function runRecurring(ctx: Ctx, until: string): Obj[] {
  const rules = listEnt(ctx.hid, 'recurring');
  const due: { date: string; idx: number; rule: Obj }[] = [];
  rules.forEach((rule, idx) => {
    const lastDone = db().get<{ d: string | null }>('SELECT MAX(date) AS d FROM rec_done WHERE hid = ? AND rule_id = ?', ctx.hid, rule.id)?.d ?? null;
    for (const d of occurrences(rule, until)) {
      if (lastDone && d <= lastDone && isOccurrenceDone(ctx.hid, rule.id, d)) continue;
      if (isOccurrenceDone(ctx.hid, rule.id, d)) continue;
      due.push({ date: d, idx, rule });
    }
  });
  due.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.idx - b.idx));
  const created: Obj[] = [];
  for (const o of due) {
    db().run('INSERT OR IGNORE INTO rec_done (hid, rule_id, date) VALUES (?, ?, ?)', ctx.hid, o.rule.id, o.date);
    const input = { ...o.rule.template, date: o.date };
    if (isClosedDate(ctx, o.date)) continue;
    if (isReconciledTx(ctx, { ...input, toAccountId: input.toAccountId ?? null })) continue;
    try {
      const t = db().savepoint(() => createEnt(ctx, 'transaction', input, { server: { recurringId: o.rule.id } }));
      created.push(t);
    } catch {
      // invalid occurrence (e.g. reference removed) — skipped but marked processed
    }
  }
  return created;
}

export function recurringCount(hid: string): number {
  return countEnt(hid, 'recurring');
}

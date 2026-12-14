import { fail, invalid, notFound } from '../lib/errors.js';
import { isInt, isValidMonth, lastDayOfMonth, type Obj } from '../lib/validate.js';
import { isClosedDate } from '../context.js';
import { defineEntity, loadEnt } from '../store.js';
import { runGuards } from '../hooks.js';

export const budgetDef = defineEntity({
  type: 'budget',
  plural: 'budgets',
  immutable: ['month', 'categoryId'],
  snapshot: true,
  undoable: true,
  idCheck(id: string, data: Obj) {
    if (id !== `${data.month}:${data.categoryId}`) invalid('budget id must be <month>:<categoryId>');
  },
  normalize(_ctx, input) {
    if (!isValidMonth(input.month)) invalid('month must be YYYY-MM');
    if (typeof input.categoryId !== 'string' || !input.categoryId) invalid('categoryId required');
    if (!isInt(input.limit) || input.limit <= 0) invalid('limit must be a positive integer');
    const rollover = input.rollover === undefined ? false : input.rollover;
    if (typeof rollover !== 'boolean') invalid('rollover must be boolean');
    return { month: input.month, categoryId: input.categoryId, limit: input.limit, rollover };
  },
  refs(ctx, next) {
    const c = loadEnt(ctx.hid, 'category', next.categoryId);
    if (c && c.kind !== 'expense') invalid('budget category must be expense');
    if (!c) notFound('category not found');
  },
  guard(ctx, prev, next) {
    if ((prev && isClosedDate(ctx, lastDayOfMonth(prev.month))) || (next && isClosedDate(ctx, lastDayOfMonth(next.month)))) fail('PERIOD_CLOSED', 'period closed');
    runGuards(ctx, 'budget', prev, next);
  },
  remapIds(data, map) {
    return { ...data, categoryId: map(data.categoryId) };
  },
  sort(a, b) {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  },
});

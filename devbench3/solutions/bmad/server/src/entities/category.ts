import { db } from '../db.js';
import { fail, invalid } from '../lib/errors.js';
import { reqName } from '../lib/validate.js';
import { isClosedDate, lastDayOf } from '../context-helpers.js';
import { defineEntity, listEnt, writeEnt } from '../store.js';
import { checkInUse, runGuards } from '../hooks.js';
import { nameKey } from './account.js';

export const categoryDef = defineEntity({
  type: 'category',
  plural: 'categories',
  immutable: ['kind'],
  snapshot: true,
  undoable: true,
  normalize(_ctx, input) {
    const name = reqName(input.name);
    if (input.kind !== 'income' && input.kind !== 'expense') invalid('kind must be income or expense');
    return { name, kind: input.kind };
  },
  guard(ctx, prev, next) {
    if (prev && !next) {
      for (const b of listEnt(ctx.hid, 'budget')) {
        if (b.categoryId === prev.id && isClosedDate(ctx, lastDayOf(b.month))) fail('PERIOD_CLOSED', 'category has budgets in closed period');
      }
    }
    runGuards(ctx, 'category', prev, next);
  },
  conflicts(ctx, prev, next) {
    const key = nameKey(next.name);
    for (const c of listEnt(ctx.hid, 'category')) {
      if (c.id !== prev?.id && c.kind === next.kind && nameKey(c.name) === key) fail('DUPLICATE_NAME', 'category name taken');
    }
  },
  canDelete(ctx, prev) {
    if (db().get('SELECT 1 FROM tsplit WHERE hid = ? AND cat = ? LIMIT 1', ctx.hid, prev.id)) fail('IN_USE', 'category has transactions');
    for (const r of listEnt(ctx.hid, 'recurring')) {
      if ((r.template.splits ?? []).some((s: { categoryId: string }) => s.categoryId === prev.id)) fail('IN_USE', 'category used by recurring rule');
    }
    checkInUse(ctx, 'category', prev.id, prev);
  },
  afterWrite(ctx, prev, next) {
    if (prev && !next) {
      for (const b of listEnt(ctx.hid, 'budget')) if (b.categoryId === prev.id) writeEnt(ctx, 'budget', b.id, null);
    }
  },
});

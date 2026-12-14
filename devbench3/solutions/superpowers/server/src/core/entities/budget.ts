import { notFound, validation } from '../../errors.js';
import { isMonth } from '../dates.js';
import { registerEntity, type EntityDef } from '../registry.js';
import { getVisible } from '../store.js';
import { reqBool, reqIdStr, reqInt } from '../validate.js';

export interface Budget {
  id: string;
  month: string;
  categoryId: string;
  limit: number;
  rollover: boolean;
  version: number;
}

export const budgetDef: EntityDef<Budget> = {
  type: 'budget',
  syncable: true,
  mergeFields: ['limit', 'rollover'],
  immutable: ['month', 'categoryId'],
  idFrom(d) {
    return typeof d.month === 'string' && typeof d.categoryId === 'string' ? `${d.month}:${d.categoryId}` : null;
  },
  normalizeCreate(c, d) {
    if (!isMonth(d.month)) throw validation('month must be YYYY-MM');
    const categoryId = reqIdStr(d.categoryId, 'categoryId');
    const limit = reqInt(d.limit, 'limit', 1);
    const rollover = d.rollover === undefined ? false : reqBool(d.rollover, 'rollover');
    const cat = getVisible(c, 'category', categoryId);
    if (!cat) throw notFound('category not found');
    if (cat.kind !== 'expense') throw validation('budget category must be expense');
    return { month: d.month, categoryId, limit, rollover } as Budget;
  },
  normalizeUpdate(_c, cur, p) {
    return {
      month: cur.month,
      categoryId: cur.categoryId,
      limit: 'limit' in p ? reqInt(p.limit, 'limit', 1) : cur.limit,
      rollover: 'rollover' in p ? reqBool(p.rollover, 'rollover') : cur.rollover,
    } as Budget;
  },
  keys(b) {
    return { k_date: `${b.month}-01`, k_acc: b.categoryId };
  },
};

registerEntity(budgetDef);

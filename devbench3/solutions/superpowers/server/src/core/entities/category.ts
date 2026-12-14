import { q } from '../../db.js';
import { ApiError, validation } from '../../errors.js';
import { registerEntity, type EntityDef } from '../registry.js';
import { deleteEntity, listEntities } from '../store.js';
import { reqName } from '../validate.js';

export interface Category {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  version: number;
}

function kindOf(v: unknown): 'income' | 'expense' {
  if (v !== 'income' && v !== 'expense') throw validation('kind must be income or expense');
  return v;
}

export const categoryDef: EntityDef<Category> = {
  type: 'category',
  syncable: true,
  mergeFields: ['name', 'kind'],
  immutable: ['kind'],
  normalizeCreate(_c, d) {
    const name = reqName(d.name, 'name');
    return { name, kind: kindOf(d.kind) } as Category;
  },
  normalizeUpdate(_c, cur, p) {
    return { name: 'name' in p ? reqName(p.name, 'name') : cur.name, kind: cur.kind } as Category;
  },
  checkUnique(c, obj, selfId) {
    const n = obj.name.trim().toLowerCase();
    for (const x of listEntities(c.db, c.hid, 'category')) {
      if (x.id !== selfId && x.kind === obj.kind && String(x.name).trim().toLowerCase() === n)
        throw new ApiError('DUPLICATE_NAME', 'category name taken');
    }
  },
  checkDelete(c, cur) {
    const needle = `"categoryId":${JSON.stringify(cur.id)}`;
    const t = q(c.db, `SELECT 1 AS x FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND instr(data, ?) > 0 LIMIT 1`).get(
      c.hid,
      needle,
    );
    if (t) throw new ApiError('IN_USE', 'category has transactions');
    for (const r of listEntities(c.db, c.hid, 'recurring')) {
      if ((r.template?.splits ?? []).some((s: any) => s.categoryId === cur.id)) throw new ApiError('IN_USE', 'category used by recurring rule');
    }
  },
  onDelete(c, cur) {
    const rows = q(c.db, `SELECT id FROM ent WHERE hid = ? AND type = 'budget' AND deleted = 0 AND id LIKE ? ORDER BY ord`).all(
      c.hid,
      `%:${cur.id}`,
    ) as Array<{ id: string }>;
    for (const r of rows) deleteEntity(c, 'budget', r.id);
  },
};

registerEntity(categoryDef);

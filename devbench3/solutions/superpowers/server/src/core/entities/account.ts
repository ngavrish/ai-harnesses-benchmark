import { q } from '../../db.js';
import { ApiError, validation } from '../../errors.js';
import { accountBalance } from '../balance.js';
import { registerEntity, type EntityDef } from '../registry.js';
import { listEntities } from '../store.js';
import { isCurrency, reqInt, reqName } from '../validate.js';

export interface Account {
  id: string;
  name: string;
  currency: string;
  openingBalance: number;
  reconciledThrough: string | null;
  entityId: string | null;
  version: number;
}

function entityIdOf(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length === 0) throw validation('entityId must be a string or null');
  return v;
}

export const accountDef: EntityDef<Account> = {
  type: 'account',
  syncable: true,
  mergeFields: ['name', 'currency', 'openingBalance', 'entityId'],
  immutable: ['currency'],
  serverFields: ['balance', 'reconciledThrough'],
  normalizeCreate(_c, d) {
    const name = reqName(d.name, 'name');
    if (!isCurrency(d.currency)) throw validation('currency must match ^[A-Z]{3}$');
    const openingBalance = d.openingBalance === undefined ? 0 : reqInt(d.openingBalance, 'openingBalance');
    return {
      name,
      currency: d.currency,
      openingBalance,
      reconciledThrough: (d.reconciledThrough as string | null | undefined) ?? null,
      entityId: entityIdOf(d.entityId),
    } as Account;
  },
  normalizeUpdate(_c, cur, p) {
    delete p.balance;
    return {
      name: 'name' in p ? reqName(p.name, 'name') : cur.name,
      currency: cur.currency,
      openingBalance: 'openingBalance' in p ? reqInt(p.openingBalance, 'openingBalance') : cur.openingBalance,
      reconciledThrough: 'reconciledThrough' in p ? (p.reconciledThrough as string | null) : cur.reconciledThrough ?? null,
      entityId: 'entityId' in p ? entityIdOf(p.entityId) : cur.entityId ?? null,
    } as Account;
  },
  checkUnique(c, obj, selfId) {
    const n = obj.name.trim().toLowerCase();
    for (const a of listEntities(c.db, c.hid, 'account')) {
      if (a.id !== selfId && String(a.name).trim().toLowerCase() === n) throw new ApiError('DUPLICATE_NAME', 'account name taken');
    }
  },
  checkDelete(c, cur) {
    const t = q(
      c.db,
      `SELECT 1 AS x FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND (k_acc = ? OR k_acc2 = ?) LIMIT 1`,
    ).get(c.hid, cur.id, cur.id);
    if (t) throw new ApiError('IN_USE', 'account has transactions');
    for (const r of listEntities(c.db, c.hid, 'recurring')) {
      if (r.template?.accountId === cur.id || r.template?.toAccountId === cur.id) throw new ApiError('IN_USE', 'account used by recurring rule');
    }
  },
  toRest(c, obj) {
    return { ...obj, balance: accountBalance(c, obj, null) };
  },
};

registerEntity(accountDef);

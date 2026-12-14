import { db, registerSchema } from '../db.js';
import { fail, invalid, notFound } from '../lib/errors.js';
import { isInt, reqCurrency, reqName, type Obj } from '../lib/validate.js';
import { accountVisible, type Ctx } from '../context.js';
import { defineEntity, listEnt, loadEnt, countEnt } from '../store.js';
import { checkInUse, extraBalance, runGuards } from '../hooks.js';
import { checkLimit } from '../plan.js';

registerSchema(`CREATE TABLE IF NOT EXISTS accbal (hid TEXT NOT NULL, acc TEXT NOT NULL, delta INTEGER NOT NULL, PRIMARY KEY (hid, acc));`);

export function addBalanceDelta(hid: string, acc: string, delta: number): void {
  if (!delta) return;
  db().run(
    'INSERT INTO accbal (hid, acc, delta) VALUES (?, ?, ?) ON CONFLICT(hid, acc) DO UPDATE SET delta = delta + excluded.delta',
    hid, acc, delta,
  );
}

/** transaction-based balance delta (all time) */
export function txDelta(hid: string, acc: string): number {
  return db().get<{ delta: number }>('SELECT delta FROM accbal WHERE hid = ? AND acc = ?', hid, acc)?.delta ?? 0;
}

export function txDeltaAsOf(hid: string, acc: string, asOf: string): number {
  const d = db();
  const a = d.get<{ s: number | null }>(
    `SELECT SUM(CASE type WHEN 'income' THEN amount ELSE -amount END) AS s FROM txi WHERE hid = ? AND acc = ? AND date <= ?`,
    hid, acc, asOf,
  )!.s ?? 0;
  const b = d.get<{ s: number | null }>('SELECT SUM(amount2) AS s FROM txi WHERE hid = ? AND acc2 = ? AND date <= ?', hid, acc, asOf)!.s ?? 0;
  return a + b;
}

export function accountBalance(hid: string, account: Obj, asOf?: string | null): number {
  const base = account.openingBalance as number;
  if (asOf) return base + txDeltaAsOf(hid, account.id, asOf) + extraBalance(hid, account.id, asOf);
  return base + txDelta(hid, account.id) + extraBalance(hid, account.id, null);
}

export function requireAccount(ctx: Ctx, id: unknown): Obj {
  if (typeof id !== 'string') invalid('accountId must be a string');
  const a = loadEnt(ctx.hid, 'account', id);
  if (!a || !accountVisible(ctx, id)) notFound('account not found');
  return a;
}

export function nameKey(s: string): string {
  return s.trim().toLowerCase();
}

function addToAccess(ctx: Ctx, accId: string): void {
  if (!ctx.member || ctx.access === null) return;
  ctx.access.add(accId);
  db().run('UPDATE members SET accounts = ? WHERE hid = ? AND user_id = ?', JSON.stringify([...ctx.access].sort()), ctx.hid, ctx.member.user_id);
}

function removeFromAllAccess(hid: string, accId: string): void {
  const rows = db().all<{ user_id: string; accounts: string }>('SELECT user_id, accounts FROM members WHERE hid = ?', hid);
  for (const r of rows) {
    const v = JSON.parse(r.accounts);
    if (Array.isArray(v) && v.includes(accId)) {
      db().run('UPDATE members SET accounts = ? WHERE hid = ? AND user_id = ?', JSON.stringify(v.filter((x: string) => x !== accId)), hid, r.user_id);
    }
  }
}

export const accountDef = defineEntity({
  type: 'account',
  plural: 'accounts',
  serverFields: ['balance', 'reconciledThrough'],
  immutable: ['currency'],
  snapshot: true,
  undoable: true,
  normalize(_ctx, input, prev) {
    const name = reqName(input.name);
    const currency = reqCurrency(input.currency);
    const ob = input.openingBalance === undefined ? 0 : input.openingBalance;
    if (!isInt(ob)) invalid('openingBalance must be an integer');
    let entityId: string | null = null;
    if (input.entityId !== undefined && input.entityId !== null) {
      if (typeof input.entityId !== 'string') invalid('entityId must be a string or null');
      entityId = input.entityId;
    }
    return { name, currency, openingBalance: ob, entityId, reconciledThrough: prev?.reconciledThrough ?? null };
  },
  refs(ctx, next) {
    if (next.entityId !== null && !loadEnt(ctx.hid, 'entity', next.entityId)) notFound('entity not found');
  },
  guard(ctx, prev, next) {
    if (prev && next && prev.openingBalance !== next.openingBalance) {
      if (ctx.hh.closed_through) fail('PERIOD_CLOSED', 'period closed');
      if (prev.reconciledThrough) fail('RECONCILED', 'account reconciled');
    }
    runGuards(ctx, 'account', prev, next);
  },
  conflicts(ctx, prev, next) {
    const key = nameKey(next.name);
    if (!prev || nameKey(prev.name) !== key) {
      for (const a of listEnt(ctx.hid, 'account')) {
        if (a.id !== prev?.id && nameKey(a.name) === key) fail('DUPLICATE_NAME', 'account name taken');
      }
    }
    if (!prev) checkLimit(ctx, 'accounts', countEnt(ctx.hid, 'account'));
  },
  canDelete(ctx, prev) {
    const d = db();
    if (d.get('SELECT 1 FROM txi WHERE hid = ? AND (acc = ? OR acc2 = ?) LIMIT 1', ctx.hid, prev.id, prev.id)) fail('IN_USE', 'account has transactions');
    for (const r of listEnt(ctx.hid, 'recurring')) {
      if (r.template.accountId === prev.id || r.template.toAccountId === prev.id) fail('IN_USE', 'account used by recurring rule');
    }
    checkInUse(ctx, 'account', prev.id, prev);
  },
  present(ctx, data) {
    return { ...data, balance: accountBalance(ctx.hid, data) };
  },
  visible(ctx, data) {
    return accountVisible(ctx, data.id);
  },
  writable(ctx, data) {
    // normalized data (create / update target) carries no id: the stored account was checked already
    return data.id === undefined || accountVisible(ctx, data.id);
  },
  remapIds(data, map) {
    return { ...data, entityId: data.entityId ? map(data.entityId) : null };
  },
  afterWrite(ctx, prev, next) {
    if (!prev && next) addToAccess(ctx, next.id);
    if (prev && !next) removeFromAllAccess(ctx.hid, prev.id);
  },
});

/**
 * ACCESS.md (+ DOCUMENTS.md §4) — per-member access lists for accounts and legal entities.
 * Visibility itself is enforced by the core (ctx.access / ctx.entAccess, EntityDef.visible).
 */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { invalid, notFound } from '../lib/errors.js';
import { isObj, type Obj } from '../lib/validate.js';
import { requireOwner, type Ctx, type Member } from '../context.js';
import { loadEnt, writeEnt } from '../store.js';

type AccessList = 'all' | string[];

function parseList(v: unknown, name: string): AccessList {
  if (v === 'all') return 'all';
  if (!Array.isArray(v)) invalid(`${name} must be "all" or an array of ids`);
  const seen = new Set<string>();
  for (const id of v) {
    if (typeof id !== 'string' || !id) invalid(`${name} must contain ids`);
    if (seen.has(id)) invalid(`duplicate id in ${name}`);
    seen.add(id);
  }
  return [...seen].sort();
}

function checkExists(ctx: Ctx, list: AccessList, type: string, name: string): void {
  if (list === 'all') return;
  for (const id of list) if (!loadEnt(ctx.hid, type, id)) invalid(`unknown id in ${name}: ${id}`);
}

/** Write the `access` change-log record (no audit) so the member's clients resync (ACCESS.md §1). */
export function recordAccess(ctx: Ctx, userId: string): void {
  const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', ctx.hid, userId);
  if (!m) return;
  const data = accessView(m);
  writeEnt(ctx, 'access', userId, data, { noAudit: true, forceVersion: true });
}

export function accessView(m: Member): Obj {
  return {
    userId: m.user_id,
    accounts: m.role === 'owner' ? 'all' : JSON.parse(m.accounts),
    entities: m.role === 'owner' ? 'all' : JSON.parse(m.entities),
  };
}

export function setAccess(ctx: Ctx, userId: string, body: unknown): Obj {
  requireOwner(ctx);
  if (!isObj(body)) invalid('body must be an object');
  if (!('accounts' in body)) invalid('accounts required');
  const accounts = parseList(body.accounts, 'accounts');
  const entities = body.entities === undefined ? undefined : parseList(body.entities, 'entities');
  const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', ctx.hid, userId);
  if (!m) notFound('member not found');
  if (m.role === 'owner') invalid('owner always has access to everything');
  checkExists(ctx, accounts, 'account', 'accounts');
  if (entities !== undefined) checkExists(ctx, entities, 'entity', 'entities');
  const nextEntities = entities === undefined ? m.entities : JSON.stringify(entities);
  const nextAccounts = JSON.stringify(accounts);
  if (nextAccounts !== m.accounts || nextEntities !== m.entities) {
    db().run('UPDATE members SET accounts = ?, entities = ? WHERE hid = ? AND user_id = ?', nextAccounts, nextEntities, ctx.hid, userId);
    recordAccess(ctx, userId);
  }
  return accessView({ ...m, accounts: JSON.stringify(accounts), entities: nextEntities });
}

export function register(): void {
  route('PUT', '/api/households/:hid/members/:userId/access', (r) => ok(setAccess(r.ctx, r.params.userId, r.body)));
}

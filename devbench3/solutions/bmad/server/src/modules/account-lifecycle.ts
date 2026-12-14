/**
 * ACCOUNT.md — ownership transfer, leaving, user data export, user deletion, household backup/restore.
 * Backup/restore is generic over the entity registry (EntityDef.backup / remapIds) plus non-entity
 * backup parts (src/hooks.ts addBackupPart); this module registers the `rates` part.
 */
import { db } from '../db.js';
import { route, ok, noContent } from '../http.js';
import { ApiError, fail, forbidden, invalid, notFound } from '../lib/errors.js';
import { isObj, isValidDate, reqCurrency, reqName, uuid, type Obj } from '../lib/validate.js';
import { formatRate, rateMicro } from '../lib/money.js';
import { checkPassword, type User } from '../auth.js';
import { isValidTimezone } from '../clock.js';
import { memberCtx, reloadHousehold, type Ctx, type Household, type Member } from '../context.js';
import { allEntityDefs, entExists, entityDef, listEnt, writeEnt, type EntityDef } from '../store.js';
import { listVisible, present } from '../crud.js';
import { addBackupPart, getBackupParts } from '../hooks.js';
import { closeUserConnections } from '../live.js';
import { createHousehold, householdView, removeMember, setMemberRole } from '../routes/households.js';
import { recordAccess } from './access.js';
import { cancelSubscriptionNow } from './billing.js';
import { deleteUserConversations, exportConversations } from './assistant.js';

export const BACKUP_FORMAT = 'fb-backup/1';
const REQUIRED_KEYS = ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'rules', 'rates', 'settlements'];

/* ------------------------------------------------------------------ ownership / leave */

function getMember(hid: string, userId: string): Member | undefined {
  return db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', hid, userId);
}

export function transferOwnership(ctx: Ctx, body: unknown): Obj {
  if (ctx.role !== 'owner') forbidden('owner only');
  if (!isObj(body) || typeof body.userId !== 'string' || !body.userId) invalid('userId required');
  const self = ctx.member!.user_id;
  if (body.userId === self) invalid('already the owner');
  const target = getMember(ctx.hid, body.userId);
  if (!target) notFound('member not found');
  const wasRestricted = target.accounts !== '"all"' || target.entities !== '"all"';
  setMemberRole(ctx, target.user_id, 'owner');
  setMemberRole(ctx, self, 'editor');
  if (wasRestricted) recordAccess(ctx, target.user_id);
  reloadHousehold(ctx);
  return householdView(ctx.hh, 'editor');
}

export function leave(ctx: Ctx): void {
  if (ctx.role === 'owner') fail('OWNER_MUST_TRANSFER', 'owner must transfer ownership first');
  removeMember(ctx, ctx.member!.user_id, true);
}

/* ------------------------------------------------------------------ export */

function restList(ctx: Ctx, type: string): Obj[] {
  const def = entityDef(type);
  if (!def) return [];
  return listVisible(ctx, type).map((d) => present(ctx, def, d));
}

function exportHousehold(user: User, h: Household & { role: string }): Obj {
  const ctx = memberCtx(h.id, user);
  const txs = listVisible(ctx, 'transaction').reverse();
  txs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return {
    id: h.id,
    name: h.name,
    role: h.role,
    baseCurrency: h.base_currency,
    timezone: h.timezone,
    accounts: restList(ctx, 'account'),
    categories: restList(ctx, 'category'),
    transactions: txs.map((t) => present(ctx, entityDef('transaction')!, t)),
    budgets: restList(ctx, 'budget'),
    recurring: restList(ctx, 'recurring'),
    rules: restList(ctx, 'rule'),
    settlements: restList(ctx, 'settlement'),
    conversations: exportConversations(h.id, user.id),
  };
}

export function exportUser(user: User): Obj {
  const rows = db().all<Household & { role: string }>(
    `SELECT h.*, m.role AS role FROM members m JOIN households h ON h.id = m.hid
     WHERE m.user_id = ? AND h.deleted = 0 ORDER BY m.rowid`,
    user.id,
  );
  return {
    user: { id: user.id, email: user.email, createdAt: user.created_at },
    households: rows.map((h) => exportHousehold(user, h)),
  };
}

/* ------------------------------------------------------------------ user deletion */

interface DeletionPlan {
  solo: string[];
  others: string[];
}

function planDeletion(userId: string): DeletionPlan {
  const rows = db().all<{ hid: string; role: string; n: number }>(
    `SELECT m.hid AS hid, m.role AS role, (SELECT COUNT(*) FROM members x WHERE x.hid = m.hid) AS n
     FROM members m JOIN households h ON h.id = m.hid WHERE m.user_id = ? AND h.deleted = 0 ORDER BY m.rowid`,
    userId,
  );
  const blocked = rows.filter((r) => r.role === 'owner' && r.n > 1).map((r) => r.hid);
  if (blocked.length) throw new ApiError('OWNER_MUST_TRANSFER', 'transfer ownership first', { households: blocked });
  return { solo: rows.filter((r) => r.n === 1).map((r) => r.hid), others: rows.filter((r) => r.n > 1).map((r) => r.hid) };
}

export async function deleteUser(user: User, body: unknown): Promise<void> {
  if (!isObj(body) || typeof body.password !== 'string') invalid('password required');
  const row = db().get<{ pw: string }>('SELECT pw FROM users WHERE id = ? AND deleted = 0', user.id);
  if (!row || !checkPassword(body.password, row.pw)) throw new ApiError('UNAUTHORIZED', 'invalid password');
  const plan = db().read(() => planDeletion(user.id));
  // PayBill first (outside any transaction); a PayBill failure aborts the deletion with nothing changed
  for (const hid of plan.solo) await cancelSubscriptionNow(hid);
  db().immediate(() => {
    const p = planDeletion(user.id);
    for (const hid of p.solo) db().run('UPDATE households SET deleted = 1 WHERE id = ?', hid);
    for (const hid of p.others) {
      const ctx = memberCtx(hid, user, 'members');
      removeMember(ctx, user.id, false);
    }
    deleteUserConversations(user.id);
    db().run('UPDATE users SET deleted = 1 WHERE id = ?', user.id);
  });
  closeUserConnections(user.id);
}

/* ------------------------------------------------------------------ backup / restore */

function backupDefs(): EntityDef[] {
  return allEntityDefs().filter((d) => d.backup ?? d.sync !== false);
}

function stripVersion(d: Obj): Obj {
  const { version: _v, ...rest } = d;
  return rest;
}

export function makeBackup(ctx: Ctx): Obj {
  const out: Obj = {
    format: BACKUP_FORMAT,
    household: { name: ctx.hh.name, baseCurrency: ctx.hh.base_currency, timezone: ctx.hh.timezone },
  };
  for (const def of backupDefs()) out[def.plural] = listEnt(ctx.hid, def.type).map(stripVersion);
  for (const p of getBackupParts()) out[p.key] = p.export(ctx);
  for (const k of REQUIRED_KEYS) if (out[k] === undefined) out[k] = [];
  return out;
}

function stripForeignShared(s: unknown, members: Set<string>): Obj | null {
  if (!isObj(s)) return null;
  const users = [s.paidBy, ...(Array.isArray(s.parts) ? s.parts.map((p: Obj) => (isObj(p) ? p.userId : null)) : [])];
  return users.every((u) => typeof u === 'string' && members.has(u)) ? s : null;
}

function restoreDef(ctx: Ctx, def: EntityDef, items: Obj[], map: (id: string | null | undefined) => string | null, ids: Map<string, string>, members: Set<string>): void {
  for (const item of items) {
    let data: Obj = def.remapIds ? def.remapIds(item, map) : { ...item };
    if (def.type === 'transaction') data = { ...data, shared: stripForeignShared(data.shared, members) };
    if (def.type === 'recurring' && isObj(data.template) && data.template.shared) {
      const sh = stripForeignShared(data.template.shared, members);
      data = { ...data, template: { ...data.template } };
      if (sh) data.template.shared = sh;
      else delete data.template.shared;
    }
    const { id: _id, version: _v, ...rest } = data;
    const newId = def.idCheck ? (def.type === 'budget' ? `${rest.month}:${rest.categoryId}` : String(item.id)) : ids.get(item.id)!;
    const norm = def.normalize(ctx, { ...rest }, null);
    for (const f of def.serverFields ?? []) {
      if (f !== 'balance' && rest[f] !== undefined) norm[f] = rest[f];
    }
    if (def.type === 'account' && norm.reconciledThrough !== null && !isValidDate(norm.reconciledThrough)) invalid('bad reconciledThrough');
    if (def.idCheck) def.idCheck(newId, norm);
    def.refs?.(ctx, norm, null);
    if (entExists(ctx.hid, def.type, newId)) invalid(`duplicate ${def.type} id in backup`);
    writeEnt(ctx, def.type, newId, norm);
  }
}

export function restoreBackup(user: User, body: unknown): Household {
  if (!isObj(body) || body.format !== BACKUP_FORMAT) invalid('unsupported backup format');
  const hh = body.household;
  if (!isObj(hh)) invalid('household required');
  const name = reqName(hh.name);
  const cur = reqCurrency(hh.baseCurrency, 'baseCurrency');
  const tz = hh.timezone === undefined || hh.timezone === null ? 'UTC' : hh.timezone;
  if (!isValidTimezone(tz)) invalid('unknown timezone');
  const defs = backupDefs();
  const ids = new Map<string, string>();
  const lists = new Map<EntityDef, Obj[]>();
  for (const def of defs) {
    const arr = body[def.plural] ?? [];
    if (!Array.isArray(arr)) invalid(`${def.plural} must be an array`);
    for (const it of arr) {
      if (!isObj(it) || typeof it.id !== 'string' || !it.id) invalid(`${def.plural} items need an id`);
      if (!def.idCheck) {
        if (ids.has(it.id)) invalid('duplicate id in backup');
        ids.set(it.id, uuid());
      }
    }
    lists.set(def, arr as Obj[]);
  }
  // generated transactions may point to rules deleted later: keep them dangling (fresh id)
  for (const t of lists.get(entityDef('transaction')!) ?? []) {
    if (typeof t.recurringId === 'string' && !ids.has(t.recurringId)) ids.set(t.recurringId, uuid());
  }
  const map = (id: string | null | undefined): string | null => {
    if (id === null || id === undefined) return null;
    if (typeof id !== 'string') invalid('bad reference in backup');
    const n = ids.get(id);
    if (!n) invalid(`broken reference ${id} in backup`);
    return n;
  };
  const h = createHousehold(user.id, name, cur, tz);
  const ctx = memberCtx(h.id, user, 'rest');
  ctx.scratch.set('restore', true);
  const members = new Set([user.id]);
  // entity types may reference types registered later (e.g. account.entityId) — retry whole types until stable
  let pending = defs.filter((d) => (lists.get(d) ?? []).length > 0);
  while (pending.length) {
    const failed: EntityDef[] = [];
    let lastErr: unknown = null;
    for (const def of pending) {
      try {
        db().savepoint(() => restoreDef(ctx, def, lists.get(def)!, map, ids, members));
      } catch (e) {
        if (!(e instanceof ApiError) || e.code !== 'NOT_FOUND') {
          if (e instanceof ApiError && e.code === 'VALIDATION') throw e;
          invalid(`invalid backup: ${(e as Error).message}`);
        }
        failed.push(def);
        lastErr = e;
      }
    }
    if (failed.length === pending.length) invalid(`broken reference in backup: ${(lastErr as Error).message}`);
    pending = failed;
  }
  // occurrences already generated by recurring rules are considered processed
  for (const t of listEnt(h.id, 'transaction')) {
    if (t.recurringId) db().run('INSERT OR IGNORE INTO rec_done (hid, rule_id, date) VALUES (?, ?, ?)', h.id, t.recurringId, t.date);
  }
  for (const p of getBackupParts()) {
    if (body[p.key] === undefined) continue;
    try {
      p.import(ctx, body[p.key], map);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VALIDATION') throw e;
      invalid(`invalid backup: ${(e as Error).message}`);
    }
  }
  return db().get<Household>('SELECT * FROM households WHERE id = ?', h.id)!;
}

/** processed recurring occurrences (skipped closed/reconciled dates, deleted generated transactions) */
function registerRecurringDonePart(): void {
  if (getBackupParts().some((p) => p.key === 'recurringDone')) return;
  addBackupPart({
    key: 'recurringDone',
    export(ctx) {
      return db().all(
        `SELECT r.rule_id AS recurringId, r.date AS date FROM rec_done r
         JOIN ent e ON e.hid = r.hid AND e.type = 'recurring' AND e.id = r.rule_id AND e.deleted = 0
         WHERE r.hid = ? ORDER BY e.ord, r.date`,
        ctx.hid,
      );
    },
    import(ctx, data, map) {
      if (!Array.isArray(data)) invalid('recurringDone must be an array');
      for (const d of data) {
        if (!isObj(d) || typeof d.recurringId !== 'string' || !isValidDate(d.date)) invalid('bad recurringDone item');
        db().run('INSERT OR IGNORE INTO rec_done (hid, rule_id, date) VALUES (?, ?, ?)', ctx.hid, map(d.recurringId), d.date);
      }
    },
  });
}

function registerRatesPart(): void {
  if (getBackupParts().some((p) => p.key === 'rates')) return;
  addBackupPart({
    key: 'rates',
    export(ctx) {
      return db().all('SELECT currency, date, rate FROM rates WHERE hid = ? ORDER BY currency, date', ctx.hid);
    },
    import(ctx, data) {
      if (!Array.isArray(data)) invalid('rates must be an array');
      for (const r of data) {
        if (!isObj(r)) invalid('rate must be an object');
        const c = reqCurrency(r.currency);
        if (c === ctx.hh.base_currency) invalid('rate for base currency');
        if (!isValidDate(r.date)) invalid('rate date invalid');
        if (typeof r.rate !== 'string' || !/^\d+(\.\d{1,6})?$/.test(r.rate) || rateMicro(r.rate) <= 0n) invalid('rate invalid');
        db().run(
          'INSERT INTO rates (hid, currency, date, rate) VALUES (?, ?, ?, ?) ON CONFLICT(hid, currency, date) DO UPDATE SET rate = excluded.rate',
          ctx.hid, c, r.date, formatRate(rateMicro(r.rate)),
        );
      }
    },
  });
}

/* ------------------------------------------------------------------ routes */

export function register(): void {
  const H = '/api/households/:hid';
  registerRatesPart();
  registerRecurringDonePart();

  route('POST', `${H}/transfer-ownership`, (r) => {
    const ctx = r.ctx;
    ctx.source = 'members';
    return ok(transferOwnership(ctx, r.body));
  });

  route('POST', `${H}/leave`, (r) => {
    leave(r.ctx);
    return noContent();
  });

  route('GET', '/api/me/export', (r) => ok(exportUser(r.user)));

  route('DELETE', '/api/me', async (r) => {
    await deleteUser(r.user, r.body);
    return noContent();
  }, { async: true });

  route('GET', `${H}/backup`, (r) => {
    if (r.ctx.role !== 'owner') forbidden('owner only');
    return ok(makeBackup(r.ctx));
  });

  route('POST', '/api/households/restore', (r) => {
    const h = restoreBackup(r.user, r.body);
    return ok(householdView(h, 'owner'), 201);
  });
}

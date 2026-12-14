/**
 * ACCOUNT.md — transfer ownership, leave, export, delete user, backup/restore.
 */
import type { App } from '../../app.js';
import { isValidTimezone } from '../../clock.js';
import { hidTables, q, writeTx } from '../../db.js';
import { ApiError, notFound, validation } from '../../errors.js';
import { type Ctx, loadHousehold, loadMember } from '../../http/context.js';
import { created, noContent, type Router } from '../../http/router.js';
import { checkPassword, createHousehold, householdView, removeMember } from '../../core/households.js';
import { recordAudit } from '../../core/mutate.js';
import {
  createTransforms,
  getDef,
  type HouseholdRow,
  type MemberRow,
  type ReadCtx,
  type Role,
  type WriteCtx,
  writeGuards,
} from '../../core/registry.js';
import { listEntities, listVisible, toRest } from '../../core/store.js';
import { isCurrency, isObj, reqName, requireObj } from '../../core/validate.js';
import { txnVisibilitySql } from '../../core/rest.js';
import { cancelSubscriptionNow } from '../billing/paybill.js';
import { recordAccessChange } from '../access/index.js';
import { SKIP_SHARED_CHECK } from '../shared/index.js';
import type { ServerModule } from '../index.js';
import { backupSections } from './backup.js';
import { exportHooks, householdDeleteHooks, userDeleteHooks } from './hooks.js';
import { registerCoreSections } from './sections.js';

const H = '/api/households/:hid';
export const BACKUP_FORMAT = 'fb-backup/1';

function memberAuditState(db: ReadCtx['db'], m: MemberRow) {
  const u = q(db, 'SELECT email FROM users WHERE id = ?').get(m.user_id) as { email: string } | undefined;
  return { userId: m.user_id, email: u?.email ?? null, role: m.role };
}

function userCtx(app: App, hh: HouseholdRow, m: MemberRow): ReadCtx {
  return { app, db: app.db, hid: hh.id, hh, userId: m.user_id, role: m.role, member: m, now: app.clock.now() };
}

/** Writes the backup JSON of a household (owner reader, no restrictions). */
export function makeBackup(c: ReadCtx): Record<string, unknown> {
  const out: Record<string, unknown> = {
    format: BACKUP_FORMAT,
    household: { name: c.hh.name, baseCurrency: c.hh.base_currency, timezone: c.hh.timezone },
  };
  for (const s of backupSections) out[s.name] = s.dump(c);
  return out;
}

/** Restores a backup into a new household owned by userId. All-or-nothing; errors → VALIDATION. */
export function restoreBackup(app: App, userId: string, body: unknown): HouseholdRow {
  if (!isObj(body) || body.format !== BACKUP_FORMAT) throw validation('unsupported backup format');
  const h = body.household;
  if (!isObj(h)) throw validation('household required');
  const name = reqName(h.name, 'household.name');
  if (!isCurrency(h.baseCurrency)) throw validation('household.baseCurrency invalid');
  const tz = h.timezone === undefined || h.timezone === null ? 'UTC' : h.timezone;
  if (!isValidTimezone(tz)) throw validation('household.timezone invalid');
  const data = new Map<string, unknown[]>();
  for (const s of backupSections) {
    const v = body[s.name];
    if (v === undefined || v === null) data.set(s.name, []);
    else if (!Array.isArray(v)) throw validation(`${s.name} must be an array`);
    else data.set(s.name, v);
  }
  return writeTx(app.db, () => {
    const hh0 = createHousehold(app, userId, name, h.baseCurrency, tz);
    const member = loadMember(app, hh0.id, userId)!;
    const c: WriteCtx = { app, db: app.db, hid: hh0.id, hh: hh0, userId, role: 'owner', member, now: app.clock.now(), actor: userId, source: 'rest' };
    // plan limits, period/reconcile guards and create transforms (rules) do not apply to restore
    const guards = writeGuards.splice(0);
    const transforms = createTransforms.splice(0);
    try {
      const idMap = new Map<string, string>();
      for (const s of [...backupSections].sort((a, b) => a.order - b.order)) s.restore(c, data.get(s.name) ?? [], idMap);
    } catch (e) {
      if (e instanceof ApiError && e.code !== 'VALIDATION') throw validation(`invalid backup: ${e.code} ${e.message}`);
      throw e;
    } finally {
      writeGuards.push(...guards);
      createTransforms.push(...transforms);
    }
    return loadHousehold(app, hh0.id)!;
  });
}

/** Deletes every row of a household (sole-member household on DELETE /api/me). Inside writeTx. */
export function deleteHouseholdData(app: App, hid: string): void {
  for (const h of householdDeleteHooks) h(app, hid);
  for (const t of new Set(hidTables)) app.db.prepare(`DELETE FROM ${t} WHERE hid = ?`).run(hid);
  q(app.db, 'DELETE FROM households WHERE id = ?').run(hid);
}

function exportHousehold(app: App, hh: HouseholdRow, m: MemberRow): Record<string, unknown> {
  const c = userCtx(app, hh, m);
  const vis = txnVisibilitySql(c);
  const txRows = app.db
    .prepare(`SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0${vis.sql} ORDER BY k_date DESC, ord DESC`)
    .all(hh.id, ...vis.args) as Array<{ data: string }>;
  const rest = (type: string) => (getDef(type) ? listVisible(c, type).map((o) => toRest(c, type, o)) : []);
  const view: Record<string, unknown> = {
    id: hh.id,
    name: hh.name,
    role: m.role,
    baseCurrency: hh.base_currency,
    timezone: hh.timezone,
    accounts: rest('account'),
    categories: rest('category'),
    transactions: txRows.map((r) => toRest(c, 'transaction', JSON.parse(r.data))),
    budgets: listEntities(app.db, hh.id, 'budget')
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((o) => toRest(c, 'budget', o)),
    recurring: rest('recurring'),
    rules: rest('rule'),
    settlements: listEntities(app.db, hh.id, 'settlement')
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .map((o) => toRest(c, 'settlement', o)),
    conversations: [],
  };
  for (const hk of exportHooks) hk(c, m.user_id, view);
  return view;
}

export const lifecycleModule: ServerModule = {
  name: 'lifecycle',
  init() {
    registerCoreSections();
  },
  register(router: Router, app: App) {
    const db = app.db;

    router.post(
      `${H}/transfer-ownership`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (typeof b.userId !== 'string' || b.userId.length === 0) throw validation('userId required');
        const hh = ctx.write((c) => {
          const target = loadMember(app, c.hid, b.userId);
          if (!target) throw notFound('member not found');
          const me = c.member!;
          if (target.user_id === me.user_id) throw validation('already the owner');
          const wasRestricted = target.accounts !== '"all"' || target.entities !== '"all"';
          q(db, `UPDATE members SET role = 'editor', accounts = '"all"', entities = '"all"' WHERE hid = ? AND user_id = ?`).run(c.hid, me.user_id);
          q(db, `UPDATE members SET role = 'owner', accounts = '"all"', entities = '"all"' WHERE hid = ? AND user_id = ?`).run(c.hid, target.user_id);
          const mc = { ...c, source: 'members' };
          const meAfter = loadMember(app, c.hid, me.user_id)!;
          const tAfter = loadMember(app, c.hid, target.user_id)!;
          recordAudit(mc, 'member', target.user_id, 'update', memberAuditState(db, target), memberAuditState(db, tAfter));
          recordAudit(mc, 'member', me.user_id, 'update', memberAuditState(db, me), memberAuditState(db, meAfter));
          if (wasRestricted) recordAccessChange(c, target, tAfter);
          return loadHousehold(app, c.hid)!;
        });
        return householdView(db, hh, 'editor');
      },
      { minRole: 'owner' },
    );

    router.post(`${H}/leave`, (ctx: Ctx) => {
      ctx.write((c) => {
        if (c.member!.role === 'owner') throw new ApiError('OWNER_MUST_TRANSFER', 'owner must transfer ownership first');
        removeMember(c, c.member!.user_id);
      });
      app.live.closeMember(ctx.hid, ctx.user!.id);
      return noContent();
    });

    router.get('/api/me/export', (ctx: Ctx) => {
      const u = ctx.user!;
      const row = q(db, 'SELECT created_at FROM users WHERE id = ?').get(u.id) as { created_at: string };
      const mems = q(db, 'SELECT * FROM members WHERE user_id = ? ORDER BY ord').all(u.id) as unknown as MemberRow[];
      const households = mems.map((m) => exportHousehold(app, loadHousehold(app, m.hid)!, m));
      return { user: { id: u.id, email: u.email, createdAt: row.created_at }, households };
    });

    router.delete('/api/me', async (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      if (typeof b.password !== 'string') throw new ApiError('UNAUTHORIZED', 'password required');
      const u = ctx.user!;
      if (!checkPassword(b.password, u.pw)) throw new ApiError('UNAUTHORIZED', 'wrong password');
      const plan = () => {
        const mems = q(db, 'SELECT * FROM members WHERE user_id = ? ORDER BY ord').all(u.id) as unknown as MemberRow[];
        const blocked: string[] = [];
        const sole: string[] = [];
        const other: MemberRow[] = [];
        for (const m of mems) {
          const n = (q(db, 'SELECT COUNT(*) AS n FROM members WHERE hid = ?').get(m.hid) as { n: number }).n;
          if (n <= 1) sole.push(m.hid);
          else if (m.role === 'owner') blocked.push(m.hid);
          else other.push(m);
        }
        if (blocked.length) throw new ApiError('OWNER_MUST_TRANSFER', 'transfer ownership first', { households: blocked });
        return { sole, other };
      };
      const first = plan();
      for (const hid of first.sole) {
        try {
          await cancelSubscriptionNow(app, hid);
        } catch (e) {
          console.error('PayBill cancel on user deletion failed', e);
        }
      }
      const done = writeTx(db, () => {
        const p = plan();
        for (const hid of p.sole) deleteHouseholdData(app, hid);
        for (const m of p.other) {
          const hh = loadHousehold(app, m.hid)!;
          const c: WriteCtx = {
            app, db, hid: m.hid, hh, userId: u.id, role: m.role as Role, member: m, now: app.clock.now(), actor: u.id, source: 'members',
          };
          (c as any)[SKIP_SHARED_CHECK] = true;
          removeMember(c, u.id);
        }
        for (const h of userDeleteHooks) h(app, u.id);
        if (!userDeleteHooks.length && q(db, `SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'asst_conv'`).get()) {
          // fallback: the user's assistant conversations (ASSISTANT.md tables) go away with the user
          const convs = `SELECT id FROM asst_conv WHERE user_id = ?`;
          q(db, `DELETE FROM asst_msg WHERE conv_id IN (${convs})`).run(u.id);
          q(db, `DELETE FROM asst_action WHERE conv_id IN (${convs})`).run(u.id);
          q(db, 'DELETE FROM asst_conv WHERE user_id = ?').run(u.id);
        }
        q(db, 'DELETE FROM users WHERE id = ?').run(u.id);
        return p;
      });
      for (const m of done.other) app.live.closeMember(m.hid, u.id);
      app.live.closeUser(u.id);
      return noContent();
    });

    router.get(`${H}/backup`, (ctx: Ctx) => makeBackup(ctx.rc()), { minRole: 'owner' });

    router.post('/api/households/restore', (ctx: Ctx) => {
      const hh = restoreBackup(app, ctx.user!.id, ctx.body);
      return created(householdView(db, hh, 'owner'));
    });
  },
};

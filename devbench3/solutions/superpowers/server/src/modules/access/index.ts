/**
 * ACCESS.md — per-member account access (+ DOCUMENTS.md §4 entity access list storage/validation).
 */
import type { App } from '../../app.js';
import { q } from '../../db.js';
import { ApiError, forbidden, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { recordChange } from '../../core/mutate.js';
import {
  changeListeners,
  changesHooks,
  getDef,
  type MemberRow,
  type ReadCtx,
  registerEntity,
  txnFilterHooks,
  type WriteCtx,
  writeGuards,
} from '../../core/registry.js';
import { getEntity, getRow } from '../../core/store.js';
import { requireObj } from '../../core/validate.js';
import type { ServerModule } from '../index.js';

/** Parsed access list of a member JSON column: null = "all". */
function parseList(json: string | null | undefined): string[] | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as string[]) : null;
  } catch {
    return null;
  }
}

/** Visible account ids for the reader, or null when unrestricted (system, owner, "all"). */
export function restrictedAccounts(c: ReadCtx): Set<string> | null {
  const m = c.member;
  if (!m || m.role === 'owner') return null;
  const l = parseList(m.accounts);
  return l ? new Set(l) : null;
}

/** Visible legal-entity ids for the reader, or null when unrestricted (DOCUMENTS.md §4). */
export function restrictedEntities(c: ReadCtx): Set<string> | null {
  const m = c.member;
  if (!m || m.role === 'owner') return null;
  const l = parseList(m.entities);
  return l ? new Set(l) : null;
}

export function canSeeAccount(c: ReadCtx, accountId: string | null | undefined): boolean {
  const s = restrictedAccounts(c);
  if (!s) return true;
  return typeof accountId === 'string' && s.has(accountId);
}

/** True when the reader may see legal entity `entityId` (DOCUMENTS.md §4). null entityId → visible. */
export function canSeeEntity(c: ReadCtx, entityId: string | null | undefined): boolean {
  if (entityId === null || entityId === undefined) return true;
  const s = restrictedEntities(c);
  return !s || s.has(entityId);
}

export function isRestricted(c: ReadCtx): boolean {
  return restrictedAccounts(c) !== null;
}

/** Throws 403 FORBIDDEN for a member with a restricted account list (ACCESS.md §2: recurring/run, bank/sync). */
export function assertUnrestricted(c: ReadCtx | Ctx): void {
  const rc = 'rc' in c && typeof c.rc === 'function' ? c.rc() : (c as ReadCtx);
  if (isRestricted(rc)) throw forbidden('restricted account access');
}

function txnVisible(c: ReadCtx, t: any): boolean {
  return canSeeAccount(c, t.accountId) || (!!t.toAccountId && canSeeAccount(c, t.toAccountId));
}

function txnAllVisible(c: ReadCtx, t: any): boolean {
  return canSeeAccount(c, t.accountId) && (!t.toAccountId || canSeeAccount(c, t.toAccountId));
}

function ruleVisible(c: ReadCtx, r: any): boolean {
  for (const cond of Array.isArray(r?.conditions) ? r.conditions : []) {
    if (cond && cond.field === 'accountId' && !canSeeAccount(c, cond.value)) return false;
  }
  return true;
}

function sortedList(v: string[] | null): 'all' | string[] {
  return v === null ? 'all' : [...v].sort();
}

export function accessView(m: MemberRow): { userId: string; accounts: 'all' | string[]; entities: 'all' | string[] } {
  return {
    userId: m.user_id,
    accounts: m.role === 'owner' ? 'all' : sortedList(parseList(m.accounts)),
    entities: m.role === 'owner' ? 'all' : sortedList(parseList(m.entities)),
  };
}

/** Records an `access` change row (no audit) for a member — ACCESS.md §1. */
export function recordAccessChange(c: WriteCtx, before: MemberRow | null, after: MemberRow): void {
  const prev = getEntity(c.db, c.hid, 'access', after.user_id);
  recordChange(c, 'access', after.user_id, 'update', prev ?? (before ? accessView(before) : null), accessView(after), { audit: false });
}

function setMemberLists(c: WriteCtx, userId: string, accounts: string[] | null, entities: string[] | null): void {
  q(c.db, 'UPDATE members SET accounts = ?, entities = ? WHERE hid = ? AND user_id = ?').run(
    JSON.stringify(accounts === null ? 'all' : [...accounts].sort()),
    JSON.stringify(entities === null ? 'all' : [...entities].sort()),
    c.hid,
    userId,
  );
}

function parseAccessList(c: WriteCtx, v: unknown, field: string, type: string): string[] | null {
  if (v === 'all') return null;
  if (!Array.isArray(v)) throw validation(`${field} must be "all" or an array of ids`);
  const seen = new Set<string>();
  for (const id of v) {
    if (typeof id !== 'string' || id.length === 0) throw validation(`${field} must contain ids`);
    if (seen.has(id)) throw validation(`duplicate id in ${field}`);
    seen.add(id);
    if (!getEntity(c.db, c.hid, type, id)) throw validation(`unknown ${type} ${id}`);
  }
  return [...seen].sort();
}

const H = '/api/households/:hid';

export const accessModule: ServerModule = {
  name: 'access',
  init() {
    // pseudo-entity for `access` rows in GET H/changes
    registerEntity({
      type: 'access',
      syncable: false,
      undoable: false,
      audited: false,
      mergeFields: [],
      normalizeCreate() {
        throw validation('access is not writable');
      },
      normalizeUpdate() {
        throw validation('access is not writable');
      },
    });
    const acc = getDef('account')!;
    acc.visible = (c, a) => canSeeAccount(c, a.id);
    const txn = getDef('transaction')!;
    txn.visible = (c, t) => txnVisible(c, t);
    const rec = getDef('recurring')!;
    rec.visible = (c, r) => canSeeAccount(c, r.template?.accountId) && (!r.template?.toAccountId || canSeeAccount(c, r.template.toAccountId));

    txnFilterHooks.push((c) => {
      const s = restrictedAccounts(c);
      if (!s) return null;
      const ids = JSON.stringify([...s]);
      return { sql: 'k_acc IN (SELECT value FROM json_each(?)) OR k_acc2 IN (SELECT value FROM json_each(?))', args: [ids, ids] };
    });

    // modify/delete a transaction only if all of its accounts are visible (before and after)
    writeGuards.push((c, type, before, after) => {
      if (!isRestricted(c)) return;
      if (type === 'transaction') {
        if ((before && !txnAllVisible(c, before)) || (after && !txnAllVisible(c, after))) throw notFound('transaction not found');
      } else if (type === 'rule') {
        if ((before && !ruleVisible(c, before)) || (after && !ruleVisible(c, after))) throw notFound('account not found');
      }
    });

    // restricted member creating an account gets it; deleted accounts leave every list
    changeListeners.push((c, ch) => {
      if (ch.type !== 'account') return;
      if (ch.action === 'create' && c.member && c.member.role !== 'owner') {
        const m = q(c.db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(c.hid, c.member.user_id) as MemberRow | undefined;
        const l = m ? parseList(m.accounts) : null;
        if (m && l && !l.includes(ch.id)) {
          setMemberLists(c, m.user_id, [...l, ch.id], parseList(m.entities));
          c.member.accounts = JSON.stringify([...l, ch.id].sort());
        }
      } else if (ch.action === 'delete') {
        const rows = q(c.db, `SELECT * FROM members WHERE hid = ? AND accounts LIKE '[%'`).all(c.hid) as unknown as MemberRow[];
        for (const m of rows) {
          const l = parseList(m.accounts);
          if (l && l.includes(ch.id)) setMemberLists(c, m.user_id, l.filter((x) => x !== ch.id), parseList(m.entities));
        }
      }
    });

    changesHooks.push((c, since) => {
      if (!c.userId || since <= 0) return;
      const r = getRow(c.db, c.hid, 'access', c.userId);
      if (r && r.seq > since) throw new ApiError('RESYNC_REQUIRED', 'access changed; resync from since=0');
    });
  },
  register(router: Router, _app: App) {
    // rule visibility (rule def is registered by the rules module, possibly after our init)
    const rule = getDef('rule');
    if (rule && !rule.visible) rule.visible = (c, r) => ruleVisible(c, r);

    // restricted members may not run recurring (ACCESS.md §2)
    const run = router.routes.find((r) => r.method === 'POST' && r.pattern === `${H}/recurring/run`);
    if (run && !(run.handler as any).__accessWrapped) {
      const orig = run.handler;
      const wrapped = (ctx: Ctx) => {
        assertUnrestricted(ctx);
        return orig(ctx);
      };
      (wrapped as any).__accessWrapped = true;
      run.handler = wrapped;
    }

    router.put(
      `${H}/members/:userId/access`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (!('accounts' in b) && !('entities' in b)) throw validation('accounts required');
        return ctx.write((c) => {
          const m = q(c.db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(c.hid, ctx.params.userId) as MemberRow | undefined;
          if (!m) throw notFound('member not found');
          if (m.role === 'owner') throw validation('owner always has access to everything');
          const accounts = 'accounts' in b ? parseAccessList(c, b.accounts, 'accounts', 'account') : parseList(m.accounts);
          const entities = 'entities' in b && b.entities !== undefined ? parseAccessList(c, b.entities, 'entities', 'entity') : parseList(m.entities);
          setMemberLists(c, m.user_id, accounts, entities);
          const next = q(c.db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(c.hid, m.user_id) as unknown as MemberRow;
          const view = accessView(next);
          const prevView = accessView(m);
          if (JSON.stringify(prevView) !== JSON.stringify(view)) recordAccessChange(c, m, next);
          return view;
        });
      },
      { minRole: 'owner' },
    );
  },
};

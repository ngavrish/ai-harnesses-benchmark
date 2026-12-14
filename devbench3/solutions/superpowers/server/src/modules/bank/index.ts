/** BANKFEED.md: bank links (OpenLedger), POST H/bank/sync with per-household DB lease, dedupe, matching, pending. */
import crypto from 'node:crypto';
import type { App } from '../../app.js';
import { procAlive } from '../../procs.js';
import { hidTables, q, schemaHooks, writeTx } from '../../db.js';
import { isDate } from '../../core/dates.js';
import { parseCents } from '../../core/money.js';
import { changeListeners, type WriteCtx } from '../../core/registry.js';
import { changedFieldsSince, createEntity, deleteEntity, getEntity, getVisible, listEntities, updateEntity } from '../../core/store.js';
import { requireObj } from '../../core/validate.js';
import { ApiError, notFound, STATUS, validation } from '../../errors.js';
import { systemCtx, type Ctx } from '../../http/context.js';
import { noContent, type Router } from '../../http/router.js';
import { assertUnrestricted } from '../access/index.js';
import { closedThroughDate, isClosedDate, isReconciledTxn } from '../periods/index.js';
import { assertLimit } from '../billing/limits.js';
import type { ServerModule } from '../index.js';
import { applyRules, enabledRules } from '../rules/engine.js';
import { BankError, type BankOp, CursorReset, OpenLedger, type TxPage } from './openledger.js';

const H = '/api/households/:hid';
/** renewed after every page (page fetch timeout 15 s); a crashed owner is detected via procAlive at once */
const LEASE_TTL_MS = 45000;
const SKIPPABLE = new Set(['PERIOD_CLOSED', 'RECONCILED', 'VALIDATION', 'NOT_FOUND', 'IN_USE', 'PENDING_TRANSACTIONS']);

interface LinkRow {
  rid: number;
  hid: string;
  account_id: string;
  link_id: string;
  bank_account_id: string;
  cursor: string | null;
  last_sync_at: string | null;
}

interface Counters {
  accountId: string;
  added: number;
  updated: number;
  removed: number;
  matched: number;
}

function linkView(l: LinkRow, full: boolean): Record<string, unknown> {
  const v: Record<string, unknown> = { accountId: l.account_id, linkId: l.link_id, bankAccountId: l.bank_account_id, status: 'linked' };
  if (full) {
    v.lastSyncAt = l.last_sync_at;
    v.cursorSet = l.cursor !== null;
  }
  return v;
}

function getLink(app: App, hid: string, accountId: string): LinkRow | undefined {
  return q(app.db, 'SELECT rowid AS rid, * FROM bank_links WHERE hid = ? AND account_id = ?').get(hid, accountId) as LinkRow | undefined;
}

// ---------- lease ----------
/** token = `${procId}|${uuid}`: the lease is free once expired or once the owning process is dead (kill -9). */
function tryLease(app: App, hid: string, token: string, renewing = false): boolean {
  return writeTx(app.db, () => {
    const name = `bank:${hid}`;
    const now = Date.now();
    const r = q(app.db, 'SELECT owner, until FROM leases WHERE name = ?').get(name) as { owner: string; until: number } | undefined;
    if (renewing && r?.owner !== token) return false; // lost the lease meanwhile
    if (r && r.owner !== token && r.until > now && procAlive(app, r.owner.slice(0, r.owner.lastIndexOf('|')))) return false;
    q(app.db, 'INSERT INTO leases(name, owner, until) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, until = excluded.until').run(
      name,
      token,
      now + LEASE_TTL_MS,
    );
    return true;
  });
}

function releaseLease(app: App, hid: string, token: string): void {
  writeTx(app.db, () => q(app.db, 'DELETE FROM leases WHERE name = ? AND owner = ?').run(`bank:${hid}`, token));
}

// ---------- applying operations ----------
interface OpInfo {
  type: 'income' | 'expense';
  amount: number;
}

function opInfo(op: BankOp): OpInfo | null {
  if (typeof op.amount !== 'string' && typeof op.amount !== 'number') return null;
  const s = String(op.amount).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = parseCents(s);
  if (cents === null || cents === 0) return null;
  return cents > 0 ? { type: 'expense', amount: cents } : { type: 'income', amount: -cents };
}

function validOp(op: unknown): op is BankOp {
  const o = op as BankOp;
  return !!o && typeof o.id === 'string' && o.id.length > 0 && typeof o.date === 'string' && isDate(o.date) && opInfo(o) !== null;
}

function payeeOf(op: BankOp): string {
  return String(op.name ?? '').slice(0, 100);
}

function uncategorized(c: WriteCtx, kind: 'income' | 'expense'): string {
  const hit = listEntities(c.db, c.hid, 'category').find((x) => x.kind === kind && String(x.name).trim().toLowerCase() === 'uncategorized');
  if (hit) return hit.id;
  return createEntity(c, 'category', { name: 'Uncategorized', kind }).id;
}

function txnByBankId(c: WriteCtx, bankId: string): any | null {
  const r = q(c.db, 'SELECT txn_id FROM bank_ops WHERE hid = ? AND bank_id = ?').get(c.hid, bankId) as { txn_id: string } | undefined;
  if (!r) return null;
  const t = getEntity(c.db, c.hid, 'transaction', r.txn_id);
  return t && t.bankId === bankId ? t : null;
}

function remember(c: WriteCtx, bankId: string, t: any): void {
  q(c.db, 'INSERT INTO bank_ops(hid, bank_id, txn_id, bank_version) VALUES (?,?,?,?) ON CONFLICT(hid, bank_id) DO UPDATE SET txn_id = excluded.txn_id, bank_version = excluded.bank_version').run(
    c.hid,
    bankId,
    t.id,
    t.version,
  );
}

function bankVersion(c: WriteCtx, bankId: string): number | null {
  const r = q(c.db, 'SELECT bank_version FROM bank_ops WHERE hid = ? AND bank_id = ?').get(c.hid, bankId) as { bank_version: number } | undefined;
  return r ? r.bank_version : null;
}

function forget(c: WriteCtx, bankId: string): void {
  q(c.db, 'DELETE FROM bank_ops WHERE hid = ? AND bank_id = ?').run(c.hid, bankId);
  // tombstone: a replay of this (removed / replaced pending) op after a cursor reset must not resurrect it
  q(c.db, "INSERT INTO bank_opsig(hid, bank_id, sig) VALUES (?,?,'gone') ON CONFLICT(hid, bank_id) DO UPDATE SET sig = 'gone'").run(c.hid, bankId);
}

/** Signature of the bank-side content of an op; a replay with the same signature is a no-op (BANKFEED §3 idempotency). */
function opSig(op: BankOp, info: OpInfo): string {
  return JSON.stringify([info.type, info.amount, op.date, payeeOf(op), op.pending === true]);
}

function lastSig(c: WriteCtx, bankId: string): string | null {
  const r = q(c.db, 'SELECT sig FROM bank_opsig WHERE hid = ? AND bank_id = ?').get(c.hid, bankId) as { sig: string } | undefined;
  return r ? r.sig : null;
}

function saveSig(c: WriteCtx, op: BankOp, info: OpInfo): void {
  q(c.db, 'INSERT INTO bank_opsig(hid, bank_id, sig) VALUES (?,?,?) ON CONFLICT(hid, bank_id) DO UPDATE SET sig = excluded.sig').run(c.hid, op.id, opSig(op, info));
}

/** Runs one op in a savepoint; skippable domain errors (closed period, reconciled, ...) skip the op. */
function guarded(c: WriteCtx, fn: () => void): void {
  try {
    writeTx(c.db, fn);
  } catch (e) {
    if (e instanceof ApiError && SKIPPABLE.has(e.code)) return;
    throw e;
  }
}

function findMatch(c: WriteCtx, accountId: string, info: OpInfo, date: string): any | null {
  const d0 = new Date(date + 'T00:00:00Z').getTime();
  const lo = new Date(d0 - 3 * 86400000).toISOString().slice(0, 10);
  const hi = new Date(d0 + 3 * 86400000).toISOString().slice(0, 10);
  const rows = q(
    c.db,
    `SELECT ord, data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_acc = ? AND k_kind = ? AND k_amount = ? AND k_date >= ? AND k_date <= ? ORDER BY ord`,
  ).all(c.hid, accountId, info.type, info.amount, lo, hi) as Array<{ ord: number; data: string }>;
  const closed = closedThroughDate(c);
  let best: { t: any; dist: number; ord: number } | null = null;
  for (const r of rows) {
    const t = JSON.parse(r.data);
    if (t.bankId) continue;
    if (closed !== null && t.date <= closed) continue; // cannot be linked (PERIOD_CLOSED); create instead
    const dist = Math.abs(new Date(t.date + 'T00:00:00Z').getTime() - d0);
    if (!best || dist < best.dist || (dist === best.dist && r.ord < best.ord)) best = { t, dist, ord: r.ord };
  }
  return best ? best.t : null;
}

function createFromOp(c: WriteCtx, link: LinkRow, op: BankOp, info: OpInfo, cnt: Counters): void {
  const cat = uncategorized(c, info.type);
  const t = createEntity(
    c,
    'transaction',
    {
      type: info.type,
      date: op.date,
      accountId: link.account_id,
      amount: info.amount,
      splits: [{ categoryId: cat, amount: info.amount }],
      payee: payeeOf(op),
      note: '',
      bankId: op.id,
      pending: op.pending === true,
    },
    { trusted: true },
  );
  remember(c, op.id, t);
  cnt.added++;
}

/** Re-applies rules to a stored transaction state (used when splits were reset to Uncategorized). */
function withRules(c: WriteCtx, t: any): any {
  const rules = enabledRules(c);
  if (!rules.length) return t;
  return applyRules(c, rules, t);
}

function replacePending(c: WriteCtx, op: BankOp, info: OpInfo, old: any, cnt: Counters): void {
  let next: any = { ...old, bankId: op.id, pending: false, amount: info.amount, date: op.date, payee: payeeOf(op) };
  if (old.type !== info.type) next.amount = old.amount; // sign change is not applied
  if (old.splits.length === 1) next.splits = [{ categoryId: old.splits[0].categoryId, amount: next.amount }];
  else {
    next.splits = [{ categoryId: uncategorized(c, old.type), amount: next.amount }];
    next = withRules(c, next);
  }
  const patch: Record<string, unknown> = {};
  for (const f of ['bankId', 'pending', 'amount', 'date', 'payee', 'splits', 'note', 'tags']) patch[f] = next[f];
  const r = updateEntity(c, 'transaction', old.id, patch, { trusted: true });
  forget(c, old.bankId);
  remember(c, op.id, r.obj);
  cnt.updated++;
}

function applyModified(c: WriteCtx, op: BankOp, info: OpInfo, t: any, cnt: Counters): void {
  const bv = bankVersion(c, op.id);
  const userChanged = bv === null ? new Set<string>() : changedFieldsSince(c.db, c.hid, 'transaction', t.id, bv);
  const patch: Record<string, unknown> = {};
  if (!userChanged.has('date') && t.date !== op.date) patch.date = op.date;
  if (!userChanged.has('payee') && t.payee !== payeeOf(op)) patch.payee = payeeOf(op);
  if (!userChanged.has('amount') && !userChanged.has('splits') && t.type === info.type && t.splits.length === 1 && t.amount !== info.amount) {
    patch.amount = info.amount;
    patch.splits = [{ categoryId: t.splits[0].categoryId, amount: info.amount }];
  }
  if (t.pending !== (op.pending === true) && !op.pending) patch.pending = false;
  if (Object.keys(patch).length === 0) return;
  const r = updateEntity(c, 'transaction', t.id, patch, { trusted: true });
  if (r.changed) {
    remember(c, op.id, r.obj);
    cnt.updated++;
  }
}

/** PERIODS.md §1–2: modified/removed for a transaction in the closed range or reconciled are ignored. */
function frozenTxn(c: WriteCtx, t: any): boolean {
  return isClosedDate(c, t.date) || isReconciledTxn(c, t);
}

function applyAdded(c: WriteCtx, link: LinkRow, op: BankOp, cnt: Counters): void {
  const info = opInfo(op)!;
  if (lastSig(c, op.id) === 'gone') return; // op was removed / replaced earlier
  const existing = txnByBankId(c, op.id);
  if (existing) {
    if (frozenTxn(c, existing)) return;
    if (lastSig(c, op.id) === opSig(op, info)) return; // replay of an already applied op
    applyModified(c, op, info, existing, cnt);
    saveSig(c, op, info);
    return;
  }
  if (!op.pending && typeof op.pendingId === 'string' && op.pendingId) {
    const old = txnByBankId(c, op.pendingId);
    if (old) {
      replacePending(c, op, info, old, cnt);
      saveSig(c, op, info);
      return;
    }
  }
  if (!op.pending) {
    const m = findMatch(c, link.account_id, info, op.date);
    if (m) {
      const r = updateEntity(c, 'transaction', m.id, { bankId: op.id }, { trusted: true });
      remember(c, op.id, r.obj);
      saveSig(c, op, info);
      cnt.matched++;
      return;
    }
  }
  createFromOp(c, link, op, info, cnt);
  saveSig(c, op, info);
}

function applyRemoved(c: WriteCtx, id: string, cnt: Counters): void {
  const t = txnByBankId(c, id);
  if (!t) return;
  if (frozenTxn(c, t)) return;
  if (t.pending) {
    deleteEntity(c, 'transaction', t.id);
    forget(c, id);
    cnt.removed++;
    return;
  }
  if ((t.tags ?? []).includes('bank-removed')) return;
  const r = updateEntity(c, 'transaction', t.id, { tags: [...(t.tags ?? []), 'bank-removed'] }, { trusted: true });
  if (r.changed) {
    remember(c, id, r.obj);
    cnt.removed++;
  }
}

/** Applies one page and saves the cursor in the same transaction. */
function applyPage(app: App, link: LinkRow, page: TxPage, cnt: Counters): void {
  writeTx(app.db, () => {
    const c = systemCtx(app, link.hid, 'bank');
    const mine = (op: unknown): op is BankOp => validOp(op) && (op as BankOp).accountId === link.bank_account_id;
    for (const op of page.added) if (mine(op)) guarded(c, () => applyAdded(c, link, op, cnt));
    for (const op of page.modified) if (mine(op)) guarded(c, () => applyAdded(c, link, op, cnt));
    for (const r of page.removed) if (r && typeof r.id === 'string') guarded(c, () => applyRemoved(c, r.id, cnt));
    q(app.db, 'UPDATE bank_links SET cursor = ?, last_sync_at = ? WHERE hid = ? AND account_id = ?').run(
      typeof page.nextCursor === 'string' ? page.nextCursor : null,
      app.clock.now().toISOString(),
      link.hid,
      link.account_id,
    );
  });
}

async function syncLink(app: App, ol: OpenLedger, link: LinkRow, renew: () => boolean): Promise<Counters> {
  const cnt: Counters = { accountId: link.account_id, added: 0, updated: 0, removed: 0, matched: 0 };
  let cursor = link.cursor;
  let resets = 0;
  for (let pages = 0; pages < 100000; pages++) {
    let page: TxPage;
    try {
      page = await ol.transactions(link.link_id, cursor, 100);
    } catch (e) {
      if (e instanceof CursorReset && resets++ < 5) {
        cursor = null;
        continue;
      }
      if (e instanceof CursorReset) throw new BankError('cursor reset loop', 502);
      throw e;
    }
    const cur = getLink(app, link.hid, link.account_id);
    if (!cur || cur.link_id !== link.link_id) break; // unlinked meanwhile
    applyPage(app, link, page, cnt);
    if (!renew()) throw new ApiError('BUSY', 'bank sync lease lost');
    cursor = typeof page.nextCursor === 'string' ? page.nextCursor : null;
    if (!page.hasMore) break;
  }
  return cnt;
}

export async function bankSync(app: App, hid: string): Promise<{ accounts: Counters[] }> {
  const token = `${app.procId}|${crypto.randomUUID()}`;
  const deadline = Date.now() + 60000;
  while (!tryLease(app, hid, token)) {
    if (Date.now() > deadline) throw new ApiError('BUSY', 'bank sync already running');
    await new Promise((r) => setTimeout(r, 50));
  }
  try {
    const links = q(app.db, 'SELECT rowid AS rid, * FROM bank_links WHERE hid = ? ORDER BY rowid').all(hid) as unknown as LinkRow[];
    const ol = OpenLedger.fromApp(app);
    const out: Counters[] = [];
    for (const l of links) out.push(await syncLink(app, ol, l, () => tryLease(app, hid, token, true)));
    return { accounts: out };
  } finally {
    releaseLease(app, hid, token);
  }
}

export const bankModule: ServerModule = {
  name: 'bank',
  init() {
    schemaHooks.push(
      `CREATE TABLE IF NOT EXISTS bank_links(hid TEXT NOT NULL, account_id TEXT NOT NULL, link_id TEXT NOT NULL, bank_account_id TEXT NOT NULL,
         cursor TEXT, last_sync_at TEXT, PRIMARY KEY(hid, account_id))`,
      `CREATE INDEX IF NOT EXISTS bank_links_hbacc ON bank_links(hid, bank_account_id)`,
      `CREATE TABLE IF NOT EXISTS bank_ops(hid TEXT NOT NULL, bank_id TEXT NOT NULL, txn_id TEXT NOT NULL, bank_version INTEGER NOT NULL,
         PRIMARY KEY(hid, bank_id)) WITHOUT ROWID`,
      `CREATE TABLE IF NOT EXISTS bank_opsig(hid TEXT NOT NULL, bank_id TEXT NOT NULL, sig TEXT NOT NULL, PRIMARY KEY(hid, bank_id)) WITHOUT ROWID`,
    );
    hidTables.push('bank_links', 'bank_ops', 'bank_opsig');
    STATUS.ALREADY_LINKED = 409;
    STATUS.BANK_ERROR = 400;
    changeListeners.push((c, ch) => {
      if (ch.type === 'account' && ch.action === 'delete') q(c.db, 'DELETE FROM bank_links WHERE hid = ? AND account_id = ?').run(c.hid, ch.id);
    });
  },
  register(r: Router, app: App) {
    r.post(
      `${H}/accounts/:id/bank-link`,
      async (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (typeof b.publicToken !== 'string' || b.publicToken === '') throw validation('publicToken required');
        if (typeof b.bankAccountId !== 'string' || b.bankAccountId === '') throw validation('bankAccountId required');
        const accountId = ctx.params.id;
        const precheck = (c: WriteCtx | ReturnType<Ctx['rc']>) => {
          const acc = getVisible(c, 'account', accountId);
          if (!acc) throw notFound('account not found');
          if (getLink(app, c.hid, accountId)) throw new ApiError('ALREADY_LINKED', 'account already linked');
          if (q(app.db, 'SELECT 1 FROM bank_links WHERE hid = ? AND bank_account_id = ?').get(c.hid, b.bankAccountId)) throw new ApiError('ALREADY_LINKED', 'bank account already linked');
          const n = (q(app.db, 'SELECT count(*) AS n FROM bank_links WHERE hid = ?').get(c.hid) as { n: number }).n;
          assertLimit(c, 'bankLinks', n);
          return acc;
        };
        precheck(ctx.rc());
        const ex = await OpenLedger.fromApp(app).exchange(b.publicToken);
        const bacc = ex.accounts.find((a) => a && a.id === b.bankAccountId);
        if (!bacc) throw validation('bank account not found in link');
        const link = ctx.write((c) => {
          const acc = precheck(c);
          if (bacc.currency !== acc.currency) throw validation('currency mismatch');
          q(c.db, 'INSERT INTO bank_links(hid, account_id, link_id, bank_account_id) VALUES (?,?,?,?)').run(c.hid, accountId, ex.linkId, b.bankAccountId);
          return getLink(app, c.hid, accountId)!;
        });
        return linkView(link, false);
      },
      { minRole: 'editor' },
    );
    r.get(`${H}/accounts/:id/bank-link`, (ctx: Ctx) => {
      const c = ctx.rc();
      if (!getVisible(c, 'account', ctx.params.id)) throw notFound('account not found');
      const l = getLink(app, c.hid, ctx.params.id);
      if (!l) throw notFound('bank link not found');
      return linkView(l, true);
    });
    r.delete(
      `${H}/accounts/:id/bank-link`,
      (ctx: Ctx) => {
        ctx.write((c) => {
          if (!getVisible(c, 'account', ctx.params.id)) throw notFound('account not found');
          const res = q(c.db, 'DELETE FROM bank_links WHERE hid = ? AND account_id = ?').run(c.hid, ctx.params.id);
          if (!res.changes) throw notFound('bank link not found');
        });
        return noContent();
      },
      { minRole: 'editor' },
    );
    r.post(
      `${H}/bank/sync`,
      async (ctx: Ctx) => {
        assertUnrestricted(ctx);
        return bankSync(app, ctx.hid);
      },
      { minRole: 'editor' },
    );
  },
};

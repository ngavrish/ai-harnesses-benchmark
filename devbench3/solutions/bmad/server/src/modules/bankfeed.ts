/**
 * Bank feed via OpenLedger (docs/BANKFEED.md): account links, page-wise sync with atomic cursor
 * persistence, op bookkeeping for idempotent re-processing, and a SQLite sync lease per household.
 */
import crypto from 'node:crypto';
import { db, registerSchema } from '../db.js';
import { now, nowIso } from '../clock.js';
import { env } from '../app.js';
import { route, ok, noContent } from '../http.js';
import { ApiError, fail, invalid, notFound } from '../lib/errors.js';
import { isObj, isValidDate, type Obj } from '../lib/validate.js';
import { closedThroughDate, isClosedDate, requireFullAccess, requireWriter, systemCtx, type Ctx } from '../context.js';
import { listEnt, loadEnt, onWrite, writeEnt, fieldsChangedSince, type WriteResult } from '../store.js';
import { createEnt, removeEnt } from '../crud.js';
import { applyRulesToInput } from '../hooks.js';
import { checkLimit } from '../plan.js';
import { nameKey, requireAccount } from '../entities/account.js';
import { isReconciledTx, transactionDef } from '../entities/transaction.js';
import {
  CursorReset,
  OpenLedgerError,
  exchangeToken,
  fetchTransactions,
  type BankOp,
  type ExchangeResult,
  type OpenLedgerConfig,
  type TransactionsPage,
} from '../lib/openledger.js';

registerSchema(`CREATE TABLE IF NOT EXISTS bank_links (hid TEXT NOT NULL, account_id TEXT NOT NULL, link_id TEXT NOT NULL,
  bank_account_id TEXT NOT NULL, cursor TEXT NULL, last_sync_at TEXT NULL, created_seq INTEGER NOT NULL,
  PRIMARY KEY (hid, account_id), UNIQUE (hid, bank_account_id));`);
registerSchema(`CREATE TABLE IF NOT EXISTS bank_ops (hid TEXT NOT NULL, op_id TEXT NOT NULL, account_id TEXT NOT NULL, tx_id TEXT NOT NULL,
  state TEXT NOT NULL, hash TEXT NOT NULL, bank_ver INTEGER NOT NULL, PRIMARY KEY (hid, op_id));`);
/** candidates for matching bank ops with manual transactions */
registerSchema('CREATE INDEX IF NOT EXISTS txi_bank_match ON txi(hid, acc, amount, date) WHERE bank_id IS NULL;');
registerSchema('CREATE TABLE IF NOT EXISTS bank_lease (hid TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);');

const PAGE_SIZE = 100;
const LEASE_MS = 60000;
const LEASE_WAIT_MS = 10000;
const LEASE_POLL_MS = 100;
const MAX_RESETS = 3;
const AMOUNT_RE = /^-?\d+(\.\d{1,2})?$/;

interface LinkRow {
  hid: string;
  account_id: string;
  link_id: string;
  bank_account_id: string;
  cursor: string | null;
  last_sync_at: string | null;
  created_seq: number;
}

interface OpRow {
  op_id: string;
  account_id: string;
  tx_id: string;
  state: 'active' | 'replaced' | 'removed';
  hash: string;
  bank_ver: number;
}

interface Counts {
  accountId: string;
  added: number;
  updated: number;
  removed: number;
  matched: number;
}

interface ParsedOp {
  id: string;
  type: 'expense' | 'income';
  amount: number;
  date: string;
  payee: string;
  pending: boolean;
  pendingId: string | null;
  hash: string;
}

function olConfig(): OpenLedgerConfig {
  const base = env('OPENLEDGER_URL');
  if (!base) fail('BANK_ERROR', 'OpenLedger is not configured', {}, 502);
  return { base, key: env('OPENLEDGER_KEY') ?? '' };
}

function getLink(hid: string, accountId: string): LinkRow | undefined {
  return db().get<LinkRow>('SELECT * FROM bank_links WHERE hid = ? AND account_id = ?', hid, accountId);
}

function linkView(l: LinkRow): Obj {
  return { accountId: l.account_id, linkId: l.link_id, bankAccountId: l.bank_account_id, status: 'linked', lastSyncAt: l.last_sync_at, cursorSet: l.cursor !== null };
}

/** ALREADY_LINKED / PLAN_LIMIT checks (inside a read or write transaction) */
function checkLinkable(ctx: Ctx, accountId: string, bankAccountId: string): void {
  if (getLink(ctx.hid, accountId)) fail('ALREADY_LINKED', 'account is already linked');
  if (db().get('SELECT 1 FROM bank_links WHERE hid = ? AND bank_account_id = ?', ctx.hid, bankAccountId)) {
    fail('ALREADY_LINKED', 'bank account is linked to another account');
  }
  const count = db().get<{ c: number }>('SELECT COUNT(*) AS c FROM bank_links WHERE hid = ?', ctx.hid)!.c;
  checkLimit(ctx, 'bankLinks', count);
}

function bankFailure(e: unknown, exchange: boolean): never {
  if (e instanceof ApiError) throw e;
  if (exchange && e instanceof OpenLedgerError && e.status >= 400 && e.status < 500) fail('BANK_ERROR', 'OpenLedger rejected the token', { bankStatus: e.status });
  const msg = e instanceof Error ? e.message : 'OpenLedger request failed';
  fail('BANK_ERROR', msg, {}, 502);
}

// ---------- apply ----------

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}

function nextDay(date: string): string {
  return shiftDate(date, 1);
}

function parseOp(op: BankOp): ParsedOp | null {
  if (typeof op.amount !== 'string' || !AMOUNT_RE.test(op.amount)) return null;
  const neg = op.amount.startsWith('-');
  const [ip, fp = ''] = (neg ? op.amount.slice(1) : op.amount).split('.');
  const cents = Number(ip) * 100 + Number((fp + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents) || cents === 0) return null;
  if (!isValidDate(op.date)) return null;
  const payee = (typeof op.name === 'string' ? op.name : '').slice(0, 100);
  const pending = op.pending === true;
  const signed = neg ? -cents : cents;
  return {
    id: op.id,
    type: signed > 0 ? 'expense' : 'income',
    amount: cents,
    date: op.date,
    payee,
    pending,
    pendingId: typeof op.pendingId === 'string' && op.pendingId ? op.pendingId : null,
    hash: JSON.stringify({ amount: signed, date: op.date, name: payee, pending }),
  };
}

class PageApplier {
  private uncat = new Map<string, string>();
  constructor(
    private ctx: Ctx,
    private accountId: string,
    private counts: Counts,
  ) {}

  private opRow(opId: string): OpRow | undefined {
    return db().get<OpRow>('SELECT * FROM bank_ops WHERE hid = ? AND op_id = ? AND account_id = ?', this.ctx.hid, opId, this.accountId);
  }

  private saveOp(opId: string, txId: string, state: OpRow['state'], hash: string, bankVer: number): void {
    db().run(
      `INSERT INTO bank_ops (hid, op_id, account_id, tx_id, state, hash, bank_ver) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(hid, op_id) DO UPDATE SET account_id = excluded.account_id, tx_id = excluded.tx_id, state = excluded.state,
       hash = excluded.hash, bank_ver = excluded.bank_ver`,
      this.ctx.hid, opId, this.accountId, txId, state, hash, bankVer,
    );
  }

  private uncategorized(kind: string): string {
    const cached = this.uncat.get(kind);
    if (cached) return cached;
    let cat = listEnt(this.ctx.hid, 'category').find((c) => c.kind === kind && nameKey(c.name) === 'uncategorized');
    if (!cat) cat = createEnt(this.ctx, 'category', { name: 'Uncategorized', kind });
    this.uncat.set(kind, cat.id);
    return cat.id;
  }

  /** write a transaction on behalf of the bank (server fields bankId/pending taken from `merged`) */
  private bankWrite(id: string, prev: Obj, merged: Obj): WriteResult | null {
    const { id: _i, version: _v, ...rest } = merged;
    const data = transactionDef.normalize(this.ctx, rest, null);
    transactionDef.refs?.(this.ctx, data, prev);
    transactionDef.guard?.(this.ctx, prev, data);
    return writeEnt(this.ctx, 'transaction', id, data);
  }

  /** first candidate that writes successfully (rules output may be invalid ⇒ fall back to the plain one) */
  private firstWrite(id: string, prev: Obj, candidates: Obj[]): WriteResult | null {
    let err: unknown = null;
    for (const c of candidates) {
      try {
        return db().savepoint(() => this.bankWrite(id, prev, c));
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        err = e;
      }
    }
    throw err;
  }

  /** run one op in a savepoint; ApiError ⇒ op skipped */
  private guarded(fn: () => void): void {
    try {
      db().savepoint(fn);
    } catch (e) {
      // the savepoint rolled back: a category created inside it no longer exists
      this.uncat.clear();
      if (!(e instanceof ApiError)) throw e;
    }
  }

  upsert(raw: BankOp): void {
    const op = parseOp(raw);
    if (!op) return;
    this.guarded(() => this.upsertOp(op));
  }

  remove(opId: string): void {
    this.guarded(() => this.removeOp(opId));
  }

  private upsertOp(op: ParsedOp): void {
    const ctx = this.ctx;
    const row = this.opRow(op.id);
    if (row) {
      if (row.state !== 'active') return;
      const tx = loadEnt(ctx.hid, 'transaction', row.tx_id);
      if (!tx || row.hash === op.hash) return;
      this.bankUpdate(row, tx, op);
      return;
    }
    if (op.pendingId) {
      const prow = this.opRow(op.pendingId);
      if (prow && prow.state === 'active') {
        const ptx = loadEnt(ctx.hid, 'transaction', prow.tx_id);
        if (!op.pending && ptx && ptx.pending && ptx.type === op.type) {
          this.replacePending(prow, ptx, op);
          return;
        }
      }
    }
    if (isClosedDate(ctx, op.date)) return;
    if (!op.pending && this.match(op)) return;
    if (isReconciledTx(ctx, { type: op.type, date: op.date, accountId: this.accountId, toAccountId: null })) return;
    const tx = createEnt(
      ctx,
      'transaction',
      { type: op.type, date: op.date, accountId: this.accountId, amount: op.amount, splits: [{ categoryId: this.uncategorized(op.type), amount: op.amount }], payee: op.payee, note: '' },
      { server: { bankId: op.id, pending: op.pending } },
    );
    this.saveOp(op.id, tx.id, 'active', op.hash, tx.version);
    this.counts.added++;
  }

  private replacePending(prow: OpRow, ptx: Obj, op: ParsedOp): void {
    const base: Obj = { ...ptx, bankId: op.id, pending: false, amount: op.amount, date: op.date, payee: op.payee };
    let r: WriteResult | null;
    if (ptx.splits.length === 1) {
      r = this.bankWrite(prow.tx_id, ptx, { ...base, splits: [{ categoryId: ptx.splits[0].categoryId, amount: op.amount }] });
    } else {
      const plain: Obj = { ...base, splits: [{ categoryId: this.uncategorized(op.type), amount: op.amount }] };
      const ruled = applyRulesToInput(this.ctx, { ...plain });
      r = ruled ? this.firstWrite(prow.tx_id, ptx, [{ ...ruled, type: ptx.type, accountId: this.accountId, bankId: op.id, pending: false }, plain]) : this.bankWrite(prow.tx_id, ptx, plain);
    }
    const ver = r?.next?.version ?? ptx.version;
    db().run("UPDATE bank_ops SET state = 'replaced' WHERE hid = ? AND op_id = ?", this.ctx.hid, prow.op_id);
    this.saveOp(op.id, prow.tx_id, 'active', op.hash, ver);
    this.counts.updated++;
  }

  private match(op: ParsedOp): boolean {
    const ctx = this.ctx;
    const closed = closedThroughDate(ctx);
    const lo = shiftDate(op.date, -3);
    const from = closed && closed >= lo ? nextDay(closed) : lo;
    // usually no candidates: plain range scan on the partial index, ordering done here
    const rows = db().all<{ id: string; date: string; ord: number }>(
      'SELECT id, date, ord FROM txi WHERE hid = ? AND acc = ? AND amount = ? AND bank_id IS NULL AND date >= ? AND date <= ? AND type = ?',
      ctx.hid, this.accountId, op.amount, from, shiftDate(op.date, 3), op.type,
    );
    if (rows.length === 0) return false;
    const dist = (d: string) => Math.abs(Date.parse(d) - Date.parse(op.date));
    rows.sort((a, b) => dist(a.date) - dist(b.date) || a.ord - b.ord);
    const cand = rows[0];
    if (!cand) return false;
    const tx = loadEnt(ctx.hid, 'transaction', cand.id);
    if (!tx) return false;
    const r = this.bankWrite(cand.id, tx, { ...tx, bankId: op.id });
    this.saveOp(op.id, cand.id, 'active', op.hash, r?.next?.version ?? tx.version);
    this.counts.matched++;
    return true;
  }

  private bankUpdate(row: OpRow, tx: Obj, op: ParsedOp): void {
    const ctx = this.ctx;
    if (isClosedDate(ctx, tx.date) || isClosedDate(ctx, op.date)) return;
    const changed = fieldsChangedSince(ctx.hid, 'transaction', row.tx_id, row.bank_ver);
    const merged: Obj = { ...tx, pending: op.pending };
    if (!changed.has('date')) merged.date = op.date;
    if (!changed.has('payee')) merged.payee = op.payee;
    if (tx.splits.length === 1 && tx.type === op.type && !changed.has('amount') && !changed.has('splits')) {
      merged.amount = op.amount;
      merged.splits = [{ ...tx.splits[0], amount: op.amount }];
    }
    const r = this.bankWrite(row.tx_id, tx, merged);
    this.saveOp(op.id, row.tx_id, 'active', op.hash, r?.next?.version ?? row.bank_ver);
    if (r) this.counts.updated++;
  }

  private removeOp(opId: string): void {
    const ctx = this.ctx;
    const row = this.opRow(opId);
    if (!row || row.state !== 'active') return;
    const tx = loadEnt(ctx.hid, 'transaction', row.tx_id);
    if (!tx || isClosedDate(ctx, tx.date)) return;
    if (tx.pending) {
      removeEnt(ctx, transactionDef, row.tx_id, tx);
      db().run("UPDATE bank_ops SET state = 'removed' WHERE hid = ? AND op_id = ?", ctx.hid, opId);
      this.counts.removed++;
      return;
    }
    if ((tx.tags as string[]).includes('bank-removed')) return;
    const r = this.bankWrite(row.tx_id, tx, { ...tx, tags: [...tx.tags, 'bank-removed'] });
    db().run("UPDATE bank_ops SET state = 'removed', bank_ver = ? WHERE hid = ? AND op_id = ?", r?.next?.version ?? row.bank_ver, ctx.hid, opId);
    this.counts.removed++;
  }
}

// ---------- lease ----------

function tryLease(hid: string, owner: string): boolean {
  return db().immediate(() => {
    const row = db().get<{ owner: string; expires: number }>('SELECT owner, expires FROM bank_lease WHERE hid = ?', hid);
    const t = now();
    if (row && row.owner !== owner && row.expires > t) return false;
    db().run(
      'INSERT INTO bank_lease (hid, owner, expires) VALUES (?, ?, ?) ON CONFLICT(hid) DO UPDATE SET owner = excluded.owner, expires = excluded.expires',
      hid, owner, t + LEASE_MS,
    );
    return true;
  });
}

async function acquireLease(hid: string, owner: string): Promise<void> {
  const deadline = now() + LEASE_WAIT_MS;
  while (!tryLease(hid, owner)) {
    if (now() >= deadline) fail('BUSY', 'bank sync already in progress');
    await new Promise((resolve) => setTimeout(resolve, LEASE_POLL_MS));
  }
}

function releaseLease(hid: string, owner: string): void {
  try {
    db().immediate(() => db().run('DELETE FROM bank_lease WHERE hid = ? AND owner = ?', hid, owner));
  } catch {}
}

/** inside a write tx: lease still ours (renewed)? */
function renewLease(hid: string, owner: string): boolean {
  const row = db().get<{ owner: string }>('SELECT owner FROM bank_lease WHERE hid = ?', hid);
  if (!row || row.owner !== owner) return false;
  db().run('UPDATE bank_lease SET expires = ? WHERE hid = ?', now() + LEASE_MS, hid);
  return true;
}

// ---------- sync ----------

function applyPage(hid: string, owner: string, link: LinkRow, storedCursor: string | null, page: TransactionsPage, counts: Counts): boolean {
  return db().immediate(() => {
    // lease expired and taken over by another sync: stop and report instead of a silent partial success
    if (!renewLease(hid, owner)) fail('BUSY', 'bank sync lease lost to another sync');
    const cur = getLink(hid, link.account_id);
    if (!cur || cur.link_id !== link.link_id || cur.cursor !== storedCursor) return false;
    const ctx = systemCtx(hid, 'bank');
    const ap = new PageApplier(ctx, link.account_id, counts);
    // added, then modified; an op repeated within the page is applied once with its latest state
    const ops = new Map<string, BankOp>();
    for (const op of [...page.added, ...page.modified]) if (op.accountId === link.bank_account_id) ops.set(op.id, op);
    for (const op of ops.values()) ap.upsert(op);
    for (const r of page.removed) ap.remove(r.id);
    db().run(
      'UPDATE bank_links SET cursor = ?, last_sync_at = ? WHERE hid = ? AND account_id = ?',
      page.nextCursor ?? storedCursor, nowIso(), hid, link.account_id,
    );
    return true;
  });
}

async function syncLink(cfg: OpenLedgerConfig, hid: string, owner: string, link: LinkRow, counts: Counts): Promise<void> {
  let stored = link.cursor;
  let fetchCursor = link.cursor;
  let resets = 0;
  while (true) {
    let page: TransactionsPage;
    try {
      page = await fetchTransactions(cfg, link.link_id, fetchCursor, PAGE_SIZE);
    } catch (e) {
      if (e instanceof CursorReset) {
        resets++;
        if (resets > MAX_RESETS) fail('BANK_ERROR', 'OpenLedger keeps resetting the cursor', {}, 502);
        fetchCursor = null;
        continue;
      }
      bankFailure(e, false);
    }
    if (!applyPage(hid, owner, link, stored, page, counts)) return;
    stored = page.nextCursor ?? stored;
    fetchCursor = stored;
    if (!page.hasMore) return;
  }
}

export function register(): void {
  const H = '/api/households/:hid';

  route('POST', `${H}/accounts/:id/bank-link`, async (r) => {
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    if (typeof b.publicToken !== 'string' || !b.publicToken) invalid('publicToken required');
    if (typeof b.bankAccountId !== 'string' || !b.bankAccountId) invalid('bankAccountId required');
    const publicToken = b.publicToken;
    const bankAccountId = b.bankAccountId;
    const ctx = r.ctx;
    requireWriter(ctx);
    const accountId = r.params.id;
    const account = db().read(() => {
      const a = requireAccount(ctx, accountId);
      checkLinkable(ctx, accountId, bankAccountId);
      return a;
    });
    const cfg = olConfig();
    let ex: ExchangeResult;
    try {
      ex = await exchangeToken(cfg, publicToken);
    } catch (e) {
      bankFailure(e, true);
    }
    const ba = ex.accounts.find((a) => a.id === bankAccountId);
    if (!ba) invalid('bankAccountId not found in the bank link');
    if (ba.currency !== account.currency) invalid('bank account currency does not match account currency');
    const row = db().immediate(() => {
      requireAccount(ctx, accountId);
      checkLinkable(ctx, accountId, bankAccountId);
      const seq = db().get<{ s: number }>('SELECT COALESCE(MAX(created_seq), 0) + 1 AS s FROM bank_links WHERE hid = ?', ctx.hid)!.s;
      db().run(
        'INSERT INTO bank_links (hid, account_id, link_id, bank_account_id, cursor, last_sync_at, created_seq) VALUES (?, ?, ?, ?, NULL, NULL, ?)',
        ctx.hid, accountId, ex.linkId, bankAccountId, seq,
      );
      return getLink(ctx.hid, accountId)!;
    });
    return ok({ accountId: row.account_id, linkId: row.link_id, bankAccountId: row.bank_account_id, status: 'linked' });
  }, { async: true });

  route('GET', `${H}/accounts/:id/bank-link`, (r) => {
    requireAccount(r.ctx, r.params.id);
    const l = getLink(r.ctx.hid, r.params.id);
    if (!l) notFound('account is not linked');
    return ok(linkView(l));
  });

  route('DELETE', `${H}/accounts/:id/bank-link`, (r) => {
    requireWriter(r.ctx);
    requireAccount(r.ctx, r.params.id);
    const res = db().run('DELETE FROM bank_links WHERE hid = ? AND account_id = ?', r.ctx.hid, r.params.id);
    if (Number(res.changes) === 0) notFound('account is not linked');
    return noContent();
  });

  route('POST', `${H}/bank/sync`, async (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    requireFullAccess(ctx);
    const hid = ctx.hid;
    const owner = crypto.randomUUID();
    await acquireLease(hid, owner);
    try {
      const links = db().read(() => db().all<LinkRow>('SELECT * FROM bank_links WHERE hid = ? ORDER BY created_seq', hid));
      const out: Counts[] = [];
      if (links.length === 0) return ok({ accounts: out });
      const cfg = olConfig();
      for (const link of links) {
        const counts: Counts = { accountId: link.account_id, added: 0, updated: 0, removed: 0, matched: 0 };
        out.push(counts);
        await syncLink(cfg, hid, owner, link, counts);
      }
      return ok({ accounts: out });
    } finally {
      releaseLease(hid, owner);
    }
  }, { async: true });

  onWrite((ctx, type, id, prev, next) => {
    if (type !== 'account' || !prev || next) return;
    db().run('DELETE FROM bank_links WHERE hid = ? AND account_id = ?', ctx.hid, id);
    db().run('DELETE FROM bank_ops WHERE hid = ? AND account_id = ?', ctx.hid, id);
  });
}

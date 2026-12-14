import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';

export type Db = DatabaseSync;

/** Extra schema SQL registered by modules (run idempotently by migrate()). Use CREATE ... IF NOT EXISTS. */
export const schemaHooks: string[] = [];
/**
 * One-off data migrations registered by modules; run by migrate() after CORE_SCHEMA and all schemaHooks, inside the
 * same write transaction, in registration order. Each must be idempotent and guard itself with a `meta` key.
 */
export const dataMigrations: Array<(db: Db) => void> = [];
/** Tables that carry a `hid` column (household-scoped). Modules push their own; used when deleting a household. */
export const hidTables: string[] = ['members', 'rates', 'ent', 'history', 'audit', 'sync_ops', 'undone', 'recurring_done', 'acc_month'];

const CORE_SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pw TEXT NOT NULL,
  token_gen INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS households(id TEXT PRIMARY KEY, name TEXT NOT NULL, base_currency TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC', auto_recurring INTEGER NOT NULL DEFAULT 0, closed_through TEXT,
  seq INTEGER NOT NULL DEFAULT 0, billing_rev INTEGER NOT NULL DEFAULT 0, audit_n INTEGER NOT NULL DEFAULT 0,
  audit_hash TEXT NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
  last_auto_run TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, user_id TEXT NOT NULL,
  role TEXT NOT NULL, accounts TEXT NOT NULL DEFAULT '"all"', entities TEXT NOT NULL DEFAULT '"all"', UNIQUE(hid, user_id));
CREATE INDEX IF NOT EXISTS members_user ON members(user_id);
CREATE TABLE IF NOT EXISTS rates(hid TEXT NOT NULL, currency TEXT NOT NULL, date TEXT NOT NULL, rate INTEGER NOT NULL,
  PRIMARY KEY(hid, currency, date)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS ent(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, type TEXT NOT NULL, id TEXT NOT NULL,
  data TEXT, version INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL DEFAULT 0,
  k_date TEXT, k_acc TEXT, k_acc2 TEXT, k_amount INTEGER, k_amount2 INTEGER, k_kind TEXT, k_text TEXT,
  UNIQUE(hid, type, id));
CREATE INDEX IF NOT EXISTS ent_seq ON ent(hid, seq);
-- listing order (k_date DESC, ord DESC) + covering columns for search/filters; also serves plain per-type scans.
-- (Same definition as the search module's index, so whichever runs first creates it.) Replaces the narrower ent_date:
-- every extra random-order index costs a page write per imported row at 500 k transactions.
CREATE INDEX IF NOT EXISTS ent_txn_search ON ent(hid, type, deleted, k_date, ord, k_kind, k_amount, k_acc, k_acc2, k_text);
DROP INDEX IF EXISTS ent_date;
-- (no per-account date index: account balances / cashflow / networth read acc_month; per-account date ranges use
-- ent_txn_search, which carries k_acc/k_kind/k_amount. One random-order index less per imported row.)
DROP INDEX IF EXISTS ent_acc;
-- only transfers have k_acc2: keep non-transfers out of the index
CREATE INDEX IF NOT EXISTS ent_acc2n ON ent(hid, type, k_acc2, k_date, k_amount2) WHERE deleted = 0 AND k_acc2 IS NOT NULL;
DROP INDEX IF EXISTS ent_acc2;
-- per account and month: net transaction movement (income +amount, expense/transfer-out -amount on k_acc,
-- transfer-in +amount2 on k_acc2), maintained by recordChange. Account balances read this instead of summing
-- every transaction of the account (500 k transactions).
CREATE TABLE IF NOT EXISTS acc_month(hid TEXT NOT NULL, acc TEXT NOT NULL, month TEXT NOT NULL, s INTEGER NOT NULL,
  inc INTEGER NOT NULL DEFAULT 0, exp INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(hid, acc, month)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS history(hid TEXT NOT NULL, seq INTEGER NOT NULL, type TEXT NOT NULL, id TEXT NOT NULL,
  version INTEGER NOT NULL, deleted INTEGER NOT NULL, action TEXT NOT NULL, data TEXT, UNIQUE(hid, seq));
CREATE INDEX IF NOT EXISTS history_ent ON history(hid, type, id, seq);
CREATE TABLE IF NOT EXISTS audit(hid TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL, source TEXT NOT NULL,
  entity TEXT NOT NULL, eid TEXT NOT NULL, action TEXT NOT NULL, before TEXT, after TEXT, prev_hash TEXT NOT NULL, hash TEXT NOT NULL,
  UNIQUE(hid, n));
CREATE TABLE IF NOT EXISTS sync_ops(hid TEXT NOT NULL, client_id TEXT NOT NULL, op_id TEXT NOT NULL, result TEXT NOT NULL,
  UNIQUE(hid, client_id, op_id));
CREATE TABLE IF NOT EXISTS undone(hid TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY(hid, seq)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS recurring_done(hid TEXT NOT NULL, rule_id TEXT NOT NULL, date TEXT NOT NULL,
  PRIMARY KEY(hid, rule_id, date)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS idem(scope TEXT NOT NULL, key TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL,
  body_hash TEXT NOT NULL, status INTEGER, body TEXT, headers TEXT, created_at INTEGER NOT NULL, owner TEXT,
  PRIMARY KEY(scope, key)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS rl(id INTEGER PRIMARY KEY, key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS rl_key ON rl(key, at);
CREATE TABLE IF NOT EXISTS leases(name TEXT PRIMARY KEY, owner TEXT NOT NULL, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS procs(id TEXT PRIMARY KEY, heartbeat INTEGER NOT NULL);
`;

const stmtCache = new WeakMap<DatabaseSync, Map<string, StatementSync>>();
const depth = new WeakMap<DatabaseSync, number>();

/** Prepared-statement cache. Use `q(db, sql).get/all/run(...)` everywhere. */
export function q(db: Db, sql: string): StatementSync {
  let m = stmtCache.get(db);
  if (!m) {
    m = new Map();
    stmtCache.set(db, m);
  }
  let s = m.get(sql);
  if (!s) {
    s = db.prepare(sql);
    m.set(sql, s);
  }
  return s;
}

export function openDb(dir: string): Db {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'budget.db'));
  db.exec('PRAGMA busy_timeout = 10000');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA foreign_keys = OFF');
  // RSS budget (docs/SERVER.md: < 300 MB at 500 k transactions): the SQLite page cache lives in the process heap, so
  // keep it small and let the OS page cache hold the rest of the file; bulk writes are ordered to stay cache-friendly.
  db.exec('PRAGMA cache_size = -16000');
  db.exec('PRAGMA soft_heap_limit = 50000000');
  migrate(db);
  return db;
}

export function migrate(db: Db): void {
  writeTx(db, () => {
    db.exec(CORE_SCHEMA);
    for (const sql of schemaHooks) db.exec(sql);
    if (metaGet(db, 'acc_month') !== '2') {
      // data dirs created before acc_month (or its inc/exp columns) existed: build it once from the transactions
      addColumnIfMissing(db, 'acc_month', 'inc', 'INTEGER NOT NULL DEFAULT 0');
      addColumnIfMissing(db, 'acc_month', 'exp', 'INTEGER NOT NULL DEFAULT 0');
      db.exec(`DELETE FROM acc_month;
        INSERT INTO acc_month(hid, acc, month, s, inc, exp)
          SELECT hid, acc, month, SUM(s), SUM(inc), SUM(exp) FROM (
            SELECT hid, k_acc AS acc, substr(k_date, 1, 7) AS month,
                CASE k_kind WHEN 'income' THEN COALESCE(k_amount, 0) ELSE -COALESCE(k_amount, 0) END AS s,
                CASE k_kind WHEN 'income' THEN COALESCE(k_amount, 0) ELSE 0 END AS inc,
                CASE k_kind WHEN 'expense' THEN COALESCE(k_amount, 0) ELSE 0 END AS exp
              FROM ent WHERE type = 'transaction' AND deleted = 0 AND k_acc IS NOT NULL AND k_date IS NOT NULL
            UNION ALL
            SELECT hid, k_acc2, substr(k_date, 1, 7), COALESCE(k_amount2, 0), 0, 0
              FROM ent WHERE type = 'transaction' AND deleted = 0 AND k_acc2 IS NOT NULL AND k_date IS NOT NULL
          ) GROUP BY hid, acc, month;`);
      metaSet(db, 'acc_month', '2');
    }
    for (const m of dataMigrations) m(db);
  });
}

/** Adds a column if it does not exist (for module schema evolution). Call inside migrate hooks or once at init. */
export function addColumnIfMissing(db: Db, table: string, column: string, decl: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
}

function isBusy(e: unknown): boolean {
  const err = e as { errcode?: number; message?: string };
  return err?.errcode === 5 || err?.errcode === 6 || /database is locked|SQLITE_BUSY/i.test(String(err?.message));
}

/**
 * Runs fn inside BEGIN IMMEDIATE ... COMMIT (rollback on throw). fn must be synchronous (no await).
 * Nested calls become SAVEPOINTs (inner throw rolls back only the inner part if caught by the caller).
 */
export function writeTx<T>(db: Db, fn: () => T): T {
  const d = depth.get(db) ?? 0;
  if (d > 0) {
    const sp = `sp${d}`;
    q(db, `SAVEPOINT ${sp}`).run();
    depth.set(db, d + 1);
    try {
      const r = fn();
      q(db, `RELEASE ${sp}`).run();
      return r;
    } catch (e) {
      q(db, `ROLLBACK TO ${sp}`).run();
      q(db, `RELEASE ${sp}`).run();
      throw e;
    } finally {
      depth.set(db, d);
    }
  }
  for (let attempt = 0; ; attempt++) {
    try {
      db.exec('BEGIN IMMEDIATE');
      break;
    } catch (e) {
      if (!isBusy(e) || attempt >= 20) throw e;
    }
  }
  depth.set(db, 1);
  try {
    const r = fn();
    if (r && typeof (r as { then?: unknown }).then === 'function') throw new Error('writeTx callback must be synchronous');
    db.exec('COMMIT');
    return r;
  } catch (e) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw e;
  } finally {
    depth.set(db, 0);
  }
}

/** Consistent multi-statement read. Inside a write tx just runs fn. */
export function readTx<T>(db: Db, fn: () => T): T {
  if ((depth.get(db) ?? 0) > 0) return fn();
  db.exec('BEGIN');
  depth.set(db, 1);
  try {
    return fn();
  } finally {
    depth.set(db, 0);
    try {
      db.exec('COMMIT');
    } catch {}
  }
}

export function inTx(db: Db): boolean {
  return (depth.get(db) ?? 0) > 0;
}

export function metaGet(db: Db, k: string): string | undefined {
  const r = q(db, 'SELECT v FROM meta WHERE k = ?').get(k) as { v: string } | undefined;
  return r?.v;
}

export function metaSet(db: Db, k: string, v: string | null): void {
  if (v === null) q(db, 'DELETE FROM meta WHERE k = ?').run(k);
  else q(db, 'INSERT INTO meta(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, v);
}

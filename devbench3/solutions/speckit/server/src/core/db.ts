import type { DatabaseSync as DB, StatementSync } from 'node:sqlite';
import { createRequire } from 'node:module';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
type DatabaseSync = DB;
import fs from 'node:fs';
import path from 'node:path';

export let db: DatabaseSync;
const stmts = new Map<string, StatementSync>();
const extraSchema: string[] = [];

const migrations: Array<{ name: string; fn: () => void }> = [];

/** Data migration run once per DATA_DIR at startup (after schema creation, inside the same write transaction).
 * Must be idempotent by itself as well; recorded in meta as `migration:<name>`. */
export function registerMigration(name: string, fn: () => void): void {
  migrations.push({ name, fn });
}

function runMigrations(): void {
  for (const m of migrations) {
    const k = `migration:${m.name}`;
    if (get('SELECT 1 FROM meta WHERE k = ?', k)) continue;
    m.fn();
    run('INSERT INTO meta (k, v) VALUES (?, ?)', k, '1');
  }
}

export function registerSchema(sql: string): void {
  extraSchema.push(sql);
  if (db) db.exec(sql);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, pw TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY, name TEXT, base TEXT, tz TEXT, auto_recurring INTEGER DEFAULT 0, closed_through TEXT,
  seq INTEGER DEFAULT 0, audit_n INTEGER DEFAULT 0, audit_hash TEXT, created_at TEXT, last_auto_run TEXT,
  ord INTEGER
);
CREATE TABLE IF NOT EXISTS members (hid TEXT, user_id TEXT, role TEXT, ord INTEGER, accounts TEXT DEFAULT '"all"', entities TEXT DEFAULT '"all"', PRIMARY KEY (hid, user_id));
CREATE INDEX IF NOT EXISTS members_user ON members(user_id, ord);
CREATE TABLE IF NOT EXISTS ents (hid TEXT, type TEXT, id TEXT, ord INTEGER, seq INTEGER, version INTEGER, deleted INTEGER, data TEXT, PRIMARY KEY (hid, type, id));
CREATE INDEX IF NOT EXISTS ents_seq ON ents(hid, seq);
CREATE INDEX IF NOT EXISTS ents_type ON ents(hid, type, deleted, ord);
CREATE TABLE IF NOT EXISTS txs (
  hid TEXT, id TEXT, ord INTEGER, seq INTEGER, version INTEGER, deleted INTEGER,
  date TEXT, type TEXT, account_id TEXT, to_account_id TEXT, amount INTEGER, to_amount INTEGER,
  payee TEXT, note TEXT, cats TEXT, tags TEXT, pending INTEGER, bank_id TEXT, recurring_id TEXT, data TEXT,
  PRIMARY KEY (hid, id)
);
CREATE INDEX IF NOT EXISTS txs_seq ON txs(hid, seq);
CREATE INDEX IF NOT EXISTS txs_datec ON txs(hid, deleted, date, ord, type, pending, account_id, amount, cats);
CREATE INDEX IF NOT EXISTS txs_accc ON txs(hid, account_id, deleted, date, type, amount, payee);
CREATE INDEX IF NOT EXISTS txs_toacc ON txs(hid, to_account_id, deleted, date);
CREATE INDEX IF NOT EXISTS txs_bank ON txs(hid, bank_id);
CREATE TABLE IF NOT EXISTS audit (
  hid TEXT, n INTEGER, seq INTEGER, at TEXT, actor TEXT, source TEXT, entity TEXT, id TEXT, action TEXT,
  before TEXT, after TEXT, prev_hash TEXT, hash TEXT, PRIMARY KEY (hid, n)
);
CREATE INDEX IF NOT EXISTS audit_seq ON audit(hid, seq);
CREATE INDEX IF NOT EXISTS audit_ent ON audit(hid, entity, id, seq);
CREATE TABLE IF NOT EXISTS undone (hid TEXT, seq INTEGER, PRIMARY KEY (hid, seq));
CREATE TABLE IF NOT EXISTS rates (hid TEXT, currency TEXT, date TEXT, micro INTEGER, PRIMARY KEY (hid, currency, date));
CREATE TABLE IF NOT EXISTS prices (hid TEXT, symbol TEXT, date TEXT, price INTEGER, PRIMARY KEY (hid, symbol, date));
CREATE TABLE IF NOT EXISTS rec_done (hid TEXT, rule_id TEXT, date TEXT, PRIMARY KEY (hid, rule_id, date));
CREATE TABLE IF NOT EXISTS sync_ops (hid TEXT, client_id TEXT, op_id TEXT, result TEXT, PRIMARY KEY (hid, client_id, op_id));
CREATE TABLE IF NOT EXISTS idem (user_id TEXT, k TEXT, method TEXT, path TEXT, body_hash TEXT, state TEXT, status INTEGER, headers TEXT, body TEXT, created INTEGER, PRIMARY KEY (user_id, k));
CREATE TABLE IF NOT EXISTS rate_hits (user_id TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS rate_hits_u ON rate_hits(user_id, ts);
CREATE TABLE IF NOT EXISTS login_fail (email TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS login_fail_e ON login_fail(email, ts);
CREATE TABLE IF NOT EXISTS bus (id INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT, kind TEXT, data TEXT, created INTEGER);
`;

export function openDb(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(path.join(dir, 'budget.db'));
  db.exec('PRAGMA busy_timeout = 30000');
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA synchronous = NORMAL');
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('PRAGMA cache_size = -48000');
  db.exec('PRAGMA wal_autocheckpoint = 8000');
  db.exec('PRAGMA temp_store = MEMORY');
  writeTx(() => {
    db.exec(SCHEMA);
    for (const s of extraSchema) db.exec(s);
    runMigrations();
  });
}

export function closeDb(): void {
  stmts.clear();
  try {
    db?.close();
  } catch {}
}

export function q(sql: string): StatementSync {
  let s = stmts.get(sql);
  if (!s) {
    s = db.prepare(sql);
    stmts.set(sql, s);
  }
  return s;
}

export function get<T = any>(sql: string, ...params: any[]): T | undefined {
  return q(sql).get(...params) as T | undefined;
}
export function all<T = any>(sql: string, ...params: any[]): T[] {
  return q(sql).all(...params) as T[];
}
export function run(sql: string, ...params: any[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
  return q(sql).run(...params);
}
export function iterate<T = any>(sql: string, ...params: any[]): IterableIterator<T> {
  return (q(sql) as any).iterate(...params) as IterableIterator<T>;
}

let depth = 0;
type Hook = () => void;
let afterCommit: Hook[] = [];
let beforeCommit: Hook[] = [];

export function inTx(): boolean {
  return depth > 0;
}

export function onBeforeCommit(h: Hook): void {
  if (depth === 0) h();
  else beforeCommit.push(h);
}
export function onAfterCommit(h: Hook): void {
  if (depth === 0) h();
  else afterCommit.push(h);
}

function begin(mode: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      db.exec(mode);
      return;
    } catch (e: any) {
      if (attempt < 50 && /busy|locked/i.test(String(e?.message))) continue;
      throw e;
    }
  }
}

/** Run fn inside a write transaction (BEGIN IMMEDIATE). Nested calls join the outer transaction. */
export function writeTx<T>(fn: () => T): T {
  if (depth > 0) {
    depth++;
    try {
      return fn();
    } finally {
      depth--;
    }
  }
  begin('BEGIN IMMEDIATE');
  depth = 1;
  for (const st of txStates) st.reset();
  let ok = false;
  try {
    const r = fn();
    for (let i = 0; i < beforeCommit.length; i++) beforeCommit[i]();
    db.exec('COMMIT');
    ok = true;
    return r;
  } finally {
    depth = 0;
    beforeCommit = [];
    for (const st of txStates) st.reset();
    const ac = afterCommit;
    afterCommit = [];
    if (!ok) {
      try {
        db.exec('ROLLBACK');
      } catch {}
    } else {
      for (const h of ac) {
        try {
          h();
        } catch {}
      }
    }
  }
}

/** Savepoint inside a running write transaction: rollback partial work on throw. */
let spCounter = 0;
export function savepoint<T>(fn: () => T): T {
  if (depth === 0) return writeTx(fn);
  const name = `sp${++spCounter}`;
  db.exec(`SAVEPOINT ${name}`);
  const bc = beforeCommit.length;
  const ac = afterCommit.length;
  const snaps = txStates.map((st) => st.snapshot());
  try {
    const r = fn();
    db.exec(`RELEASE ${name}`);
    return r;
  } catch (e) {
    db.exec(`ROLLBACK TO ${name}`);
    db.exec(`RELEASE ${name}`);
    beforeCommit.length = bc;
    afterCommit.length = ac;
    txStates.forEach((st, i) => st.restore(snaps[i]));
    throw e;
  }
}

export function readTx<T>(fn: () => T): T {
  if (depth > 0) return fn();
  begin('BEGIN');
  depth = 1;
  try {
    return fn();
  } finally {
    depth = 0;
    beforeCommit = [];
    afterCommit = [];
    try {
      db.exec('COMMIT');
    } catch {}
  }
}

export function getMeta(k: string): string | undefined {
  return get<{ v: string }>('SELECT v FROM meta WHERE k = ?', k)?.v;
}
export function setMeta(k: string, v: string | null): void {
  if (v === null) run('DELETE FROM meta WHERE k = ?', k);
  else run('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v);
}

interface TxState { snapshot(): any; restore(s: any): void; reset(): void }
const txStates: TxState[] = [];
export function registerTxState(s: TxState): void {
  txStates.push(s);
}
export function _txStates(): TxState[] {
  return txStates;
}

/** release SQLite page-cache memory back to the allocator (only outside transactions) */
export function shrinkMemory(): void {
  if (!db || inTx()) return;
  try {
    db.exec('PRAGMA shrink_memory');
  } catch {
    // ignore
  }
}

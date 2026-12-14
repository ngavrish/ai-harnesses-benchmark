import { DatabaseSync, type StatementSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

type Param = null | number | bigint | string | Uint8Array;

const CORE_SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL, pw TEXT NOT NULL, created_at TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE deleted = 0;
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, base_currency TEXT NOT NULL, timezone TEXT NOT NULL DEFAULT 'UTC',
  auto_recurring INTEGER NOT NULL DEFAULT 0, closed_through TEXT, seq INTEGER NOT NULL DEFAULT 0,
  audit_n INTEGER NOT NULL DEFAULT 0, audit_hash TEXT NOT NULL, created_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0, billing_rev INTEGER NOT NULL DEFAULT 0, member_rev INTEGER NOT NULL DEFAULT 0,
  sched_date TEXT, member_ord INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members (hid TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, ord INTEGER NOT NULL,
  accounts TEXT NOT NULL DEFAULT '"all"', entities TEXT NOT NULL DEFAULT '"all"', PRIMARY KEY (hid, user_id));
CREATE INDEX IF NOT EXISTS members_user ON members(user_id);
CREATE TABLE IF NOT EXISTS ent (hid TEXT NOT NULL, type TEXT NOT NULL, id TEXT NOT NULL, data TEXT, version INTEGER NOT NULL,
  seq INTEGER NOT NULL, deleted INTEGER NOT NULL, ord INTEGER NOT NULL, PRIMARY KEY (hid, type, id));
CREATE INDEX IF NOT EXISTS ent_seq ON ent(hid, seq);
CREATE INDEX IF NOT EXISTS ent_ord ON ent(hid, type, deleted, ord);
CREATE TABLE IF NOT EXISTS hist (hid TEXT NOT NULL, seq INTEGER NOT NULL, type TEXT NOT NULL, id TEXT NOT NULL, data TEXT,
  deleted INTEGER NOT NULL, version INTEGER NOT NULL, changed TEXT NOT NULL, ord INTEGER NOT NULL, PRIMARY KEY (hid, seq));
CREATE INDEX IF NOT EXISTS hist_ent ON hist(hid, type, id, seq);
CREATE TABLE IF NOT EXISTS audit (hid TEXT NOT NULL, n INTEGER NOT NULL, entry TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (hid, n));
CREATE TABLE IF NOT EXISTS undone (hid TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (hid, seq));
CREATE TABLE IF NOT EXISTS txi (hid TEXT NOT NULL, id TEXT NOT NULL, date TEXT NOT NULL, ord INTEGER NOT NULL, type TEXT NOT NULL,
  acc TEXT NOT NULL, acc2 TEXT, amount INTEGER NOT NULL, amount2 INTEGER, pending INTEGER NOT NULL DEFAULT 0,
  payee TEXT NOT NULL, note TEXT NOT NULL, tags TEXT NOT NULL, bank_id TEXT, rec_id TEXT, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS txi_date ON txi(hid, date, ord);
CREATE INDEX IF NOT EXISTS txi_acc ON txi(hid, acc, date, ord);
CREATE INDEX IF NOT EXISTS txi_acc2 ON txi(hid, acc2, date) WHERE acc2 IS NOT NULL;
CREATE INDEX IF NOT EXISTS txi_bank ON txi(hid, bank_id) WHERE bank_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS txi_bank_match ON txi(hid, acc, amount, date) WHERE bank_id IS NULL;
CREATE TABLE IF NOT EXISTS tsplit (hid TEXT NOT NULL, tx TEXT NOT NULL, cat TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL,
  type TEXT NOT NULL, PRIMARY KEY (hid, tx, cat));
CREATE INDEX IF NOT EXISTS tsplit_cat ON tsplit(hid, cat, date);
CREATE TABLE IF NOT EXISTS rates (hid TEXT NOT NULL, currency TEXT NOT NULL, date TEXT NOT NULL, rate TEXT NOT NULL, PRIMARY KEY (hid, currency, date));
CREATE TABLE IF NOT EXISTS sync_ops (hid TEXT NOT NULL, client_id TEXT NOT NULL, op_id TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (hid, client_id, op_id));
CREATE TABLE IF NOT EXISTS idem (user_id TEXT NOT NULL, key TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL,
  state TEXT NOT NULL, status INTEGER, response TEXT, headers TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, key));
CREATE TABLE IF NOT EXISTS rec_done (hid TEXT NOT NULL, rule_id TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (hid, rule_id, date));
CREATE TABLE IF NOT EXISTS kv (hid TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, PRIMARY KEY (hid, k));
`;

export class Db {
  readonly raw: DatabaseSync;
  private cache = new Map<string, StatementSync>();
  depth = 0;
  /** bumps on every transaction boundary / rollback (invalidates per-tx caches) */
  gen = 0;
  private spCounter = 0;
  /** callbacks run after the outermost transaction commits */
  private afterCommit: (() => void)[] = [];

  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA busy_timeout = 60000');
    this.raw.exec('PRAGMA journal_mode = WAL');
    this.raw.exec('PRAGMA synchronous = NORMAL');
    this.raw.exec('PRAGMA cache_size = -16000');
    this.raw.exec('PRAGMA temp_store = MEMORY');
  }

  initSchema(extra: string[] = []): void {
    this.immediate(() => {
      this.raw.exec(CORE_SCHEMA);
      for (const s of extra) this.raw.exec(s);
    });
  }

  stmt(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  get<T = any>(sql: string, ...params: Param[]): T | undefined {
    return this.stmt(sql).get(...params) as T | undefined;
  }

  all<T = any>(sql: string, ...params: Param[]): T[] {
    return this.stmt(sql).all(...params) as T[];
  }

  run(sql: string, ...params: Param[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
    return this.stmt(sql).run(...params);
  }

  /** iterate rows lazily */
  iter<T = any>(sql: string, ...params: Param[]): IterableIterator<T> {
    return (this.stmt(sql) as any).iterate(...params) as IterableIterator<T>;
  }

  get inTx(): boolean {
    return this.depth > 0;
  }

  onCommit(fn: () => void): void {
    if (this.depth === 0) fn();
    else this.afterCommit.push(fn);
  }

  /** Run fn in BEGIN IMMEDIATE (outermost) or a SAVEPOINT (nested). */
  immediate<T>(fn: () => T): T {
    if (this.depth > 0) return this.savepoint(fn);
    this.raw.exec('BEGIN IMMEDIATE');
    this.gen++;
    this.depth = 1;
    let res: T;
    try {
      res = fn();
      if (res instanceof Promise) throw new Error('async function inside transaction');
    } catch (e) {
      this.depth = 0;
      this.gen++;
      this.afterCommit = [];
      try {
        this.raw.exec('ROLLBACK');
      } catch {}
      throw e;
    }
    try {
      this.raw.exec('COMMIT');
    } catch (e) {
      this.depth = 0;
      this.gen++;
      this.afterCommit = [];
      try {
        this.raw.exec('ROLLBACK');
      } catch {}
      throw e;
    }
    this.gen++;
    this.depth = 0;
    const cbs = this.afterCommit;
    this.afterCommit = [];
    for (const cb of cbs) {
      try {
        cb();
      } catch {}
    }
    return res;
  }

  savepoint<T>(fn: () => T): T {
    if (this.depth === 0) return this.immediate(fn);
    const name = `sp${++this.spCounter}`;
    this.raw.exec(`SAVEPOINT ${name}`);
    this.depth++;
    const cbLen = this.afterCommit.length;
    try {
      const r = fn();
      this.depth--;
      this.raw.exec(`RELEASE ${name}`);
      return r;
    } catch (e) {
      this.depth--;
      this.gen++;
      this.afterCommit.length = cbLen;
      this.raw.exec(`ROLLBACK TO ${name}`);
      this.raw.exec(`RELEASE ${name}`);
      throw e;
    }
  }

  /** read-only consistent snapshot (deferred tx) */
  read<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.raw.exec('BEGIN');
    this.gen++; // new snapshot: other processes may have written since the last transaction
    this.depth = 1;
    try {
      return fn();
    } finally {
      this.depth = 0;
      this.gen++;
      try {
        this.raw.exec('COMMIT');
      } catch {}
    }
  }

  close(): void {
    this.raw.close();
  }
}

let current: Db | null = null;
const schemaParts: string[] = [];

export function registerSchema(sql: string): void {
  schemaParts.push(sql);
}

export function openDb(file: string): Db {
  const d = new Db(file);
  d.initSchema(schemaParts);
  current = d;
  return d;
}

export function db(): Db {
  if (!current) throw new Error('db not open');
  return current;
}

export function setDb(d: Db | null): void {
  current = d;
}

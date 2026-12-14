import type { DatabaseSync as DbType, StatementSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

// loaded via require: bundlers used by tests strip the node: prefix of ESM imports
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, pw TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY, name TEXT, base TEXT, tz TEXT DEFAULT 'UTC', created_at TEXT,
  seq INTEGER DEFAULT 0, closed_through TEXT, auto_recurring INTEGER DEFAULT 0,
  audit_n INTEGER DEFAULT 0, audit_hash TEXT, billing_ver INTEGER DEFAULT 0,
  sub TEXT, customer TEXT, ord INTEGER DEFAULT 0, policy TEXT, sched_date TEXT, eff_plan TEXT DEFAULT 'free');
CREATE TABLE IF NOT EXISTS members (hid TEXT, user_id TEXT, role TEXT, ord INTEGER, accounts TEXT DEFAULT '"all"', entities TEXT DEFAULT '"all"', PRIMARY KEY(hid, user_id));
CREATE INDEX IF NOT EXISTS members_user ON members(user_id);
CREATE TABLE IF NOT EXISTS ent (hid TEXT, kind TEXT, id TEXT, data TEXT, version INTEGER, seq INTEGER, deleted INTEGER DEFAULT 0, ord INTEGER, PRIMARY KEY(hid, kind, id));
CREATE INDEX IF NOT EXISTS ent_seq ON ent(hid, seq);
CREATE INDEX IF NOT EXISTS ent_kind ON ent(hid, kind, deleted, ord);
CREATE TABLE IF NOT EXISTS hist (hid TEXT, seq INTEGER, kind TEXT, id TEXT, version INTEGER, data TEXT, source TEXT, PRIMARY KEY(hid, seq));
CREATE INDEX IF NOT EXISTS hist_ent ON hist(hid, kind, id, seq);
CREATE TABLE IF NOT EXISTS tx (
  hid TEXT, id TEXT, ord INTEGER, date TEXT, month TEXT, type TEXT, account_id TEXT, to_account_id TEXT,
  amount INTEGER, to_amount INTEGER, cur TEXT, to_cur TEXT, payee TEXT, note TEXT, pending INTEGER, bank_id TEXT, recurring_id TEXT,
  PRIMARY KEY(hid, id));
CREATE INDEX IF NOT EXISTS tx_date ON tx(hid, date, ord);
CREATE INDEX IF NOT EXISTS tx_acc ON tx(hid, account_id, date);
CREATE INDEX IF NOT EXISTS tx_toacc ON tx(hid, to_account_id, date) WHERE to_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tx_cur ON tx(hid, cur, date, type, month, amount);
CREATE INDEX IF NOT EXISTS tx_bank ON tx(hid, bank_id) WHERE bank_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS txsplit (hid TEXT, tx_id TEXT, i INTEGER, category_id TEXT, amount INTEGER, date TEXT, month TEXT, type TEXT, cur TEXT, account_id TEXT, pending INTEGER DEFAULT 0, PRIMARY KEY(hid, tx_id, i));
CREATE INDEX IF NOT EXISTS txsplit_cur ON txsplit(hid, cur, date, type, month, amount, pending);
CREATE INDEX IF NOT EXISTS txsplit_cat ON txsplit(hid, category_id, month);
CREATE TABLE IF NOT EXISTS txtag (hid TEXT, tx_id TEXT, tag TEXT, PRIMARY KEY(hid, tx_id, tag));
CREATE INDEX IF NOT EXISTS txtag_tag ON txtag(hid, tag);
CREATE TABLE IF NOT EXISTS bal (hid TEXT, account_id TEXT, total INTEGER, PRIMARY KEY(hid, account_id));
CREATE TABLE IF NOT EXISTS audit (hid TEXT, n INTEGER, entry TEXT, PRIMARY KEY(hid, n));
CREATE TABLE IF NOT EXISTS syncops (hid TEXT, client TEXT, op TEXT, result TEXT, PRIMARY KEY(hid, client, op));
CREATE TABLE IF NOT EXISTS undone (hid TEXT, seq INTEGER, PRIMARY KEY(hid, seq));
CREATE TABLE IF NOT EXISTS rates (hid TEXT, cur TEXT, date TEXT, micro TEXT, PRIMARY KEY(hid, cur, date));
CREATE TABLE IF NOT EXISTS prices (hid TEXT, symbol TEXT, date TEXT, price INTEGER, PRIMARY KEY(hid, symbol, date));
CREATE TABLE IF NOT EXISTS recdone (hid TEXT, rule_id TEXT, date TEXT, PRIMARY KEY(hid, rule_id, date));
CREATE TABLE IF NOT EXISTS idem (uid TEXT, k TEXT, fp TEXT, state TEXT, status INTEGER, body TEXT, at INTEGER, PRIMARY KEY(uid, k));
CREATE TABLE IF NOT EXISTS rl (key TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS rl_key ON rl(key, at);
CREATE TABLE IF NOT EXISTS webhook_events (id TEXT PRIMARY KEY, at INTEGER);
CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, hid TEXT, version INTEGER, data TEXT);
CREATE TABLE IF NOT EXISTS convs (id TEXT PRIMARY KEY, hid TEXT, uid TEXT, created_at TEXT, ord INTEGER, busy INTEGER DEFAULT 0, busy_at INTEGER DEFAULT 0, llm TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS msgs (id TEXT PRIMARY KEY, conv TEXT, ord INTEGER, data TEXT);
CREATE TABLE IF NOT EXISTS actions (id TEXT PRIMARY KEY, conv TEXT, msg TEXT, status TEXT, input TEXT, code TEXT, reported INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS usage (hid TEXT, month TEXT, n INTEGER, PRIMARY KEY(hid, month));
CREATE TABLE IF NOT EXISTS banklinks (hid TEXT, account_id TEXT, link_id TEXT, bank_account_id TEXT, cursor TEXT, last_sync TEXT, PRIMARY KEY(hid, account_id));
CREATE TABLE IF NOT EXISTS bankops (hid TEXT, op_id TEXT, PRIMARY KEY(hid, op_id));
CREATE TABLE IF NOT EXISTS hooks (id TEXT PRIMARY KEY, hid TEXT, url TEXT, events TEXT, secret TEXT, active INTEGER, created_at TEXT, ord INTEGER);
CREATE TABLE IF NOT EXISTS deliveries (hook TEXT, event_id TEXT, ord INTEGER, type TEXT, body TEXT, status TEXT, attempts INTEGER DEFAULT 0, budget INTEGER DEFAULT 5, next_at INTEGER DEFAULT 0, lease INTEGER DEFAULT 0, last_status INTEGER, last_error TEXT, PRIMARY KEY(hook, event_id));
CREATE INDEX IF NOT EXISTS deliveries_q ON deliveries(hook, status, ord);
CREATE TABLE IF NOT EXISTS thresholds (hid TEXT, budget_id TEXT, threshold INTEGER, PRIMARY KEY(hid, budget_id, threshold));
CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, hid TEXT, data TEXT, deleted INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS docver (doc TEXT, version INTEGER, size INTEGER, sha TEXT, mime TEXT, content BLOB, created_by TEXT, created_at TEXT, hid TEXT, PRIMARY KEY(doc, version));
CREATE TABLE IF NOT EXISTS books (hid TEXT, entity_id TEXT, framework TEXT, currency TEXT, closed TEXT DEFAULT '[]', PRIMARY KEY(hid, entity_id));
CREATE TABLE IF NOT EXISTS chart (hid TEXT, entity_id TEXT, code TEXT, name TEXT, currency TEXT, PRIMARY KEY(hid, entity_id, code));
CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, hid TEXT, entity_id TEXT, ord INTEGER, date TEXT, data TEXT, reversed INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS entries_e ON entries(hid, entity_id, date);
CREATE TABLE IF NOT EXISTS consults (id TEXT PRIMARY KEY, hid TEXT, ord INTEGER, data TEXT);
CREATE TABLE IF NOT EXISTS bookings (id TEXT PRIMARY KEY, hid TEXT, lawyer TEXT, start INTEGER, end_ INTEGER, status TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n INTEGER);
CREATE TABLE IF NOT EXISTS fixed_assets (id TEXT PRIMARY KEY, hid TEXT, entity_id TEXT, ord INTEGER, data TEXT);
CREATE INDEX IF NOT EXISTS fixed_assets_e ON fixed_assets(hid, entity_id, ord);
CREATE TABLE IF NOT EXISTS dividends (id TEXT PRIMARY KEY, hid TEXT, entity_id TEXT, ord INTEGER, date TEXT, fw TEXT, data TEXT);
CREATE INDEX IF NOT EXISTS dividends_h ON dividends(hid, ord);
CREATE TABLE IF NOT EXISTS leases (id TEXT PRIMARY KEY, hid TEXT, entity_id TEXT, ord INTEGER, data TEXT);
CREATE INDEX IF NOT EXISTS leases_e ON leases(hid, entity_id, ord);
CREATE TABLE IF NOT EXISTS lease_base (hid TEXT, id TEXT, seq INTEGER, data TEXT, PRIMARY KEY(hid, id));
`;

/** Lines without a currency are in the books' currency: `currencyAmount` is the line amount. */
export function withLineCurrency<L extends { debit: number; credit: number; currency?: string; currencyAmount?: number }>(lines: L[], currency: string): L[] {
  return lines.map((l) => (l.currency === undefined ? { ...l, currency, currencyAmount: l.debit || l.credit } : l));
}

export class Db {
  db: DbType;
  private stmts = new Map<string, StatementSync>();
  private depth = 0;
  preCommit: (() => void)[] = [];

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.db = new DatabaseSync(join(dir, 'budget.sqlite'));
    this.db.exec('PRAGMA busy_timeout = 30000');
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec('PRAGMA synchronous = NORMAL');
    this.db.exec('PRAGMA cache_size = -65536');
    this.write(() => {
      this.db.exec(SCHEMA);
      this.migrate();
    });
  }

  /** In-place data migrations; idempotent and leave versions, seq, change log and audit untouched. */
  private migrate(): void {
    // CHANGE.md §6: entities created before `residence` existed get it from their books' framework.
    // History rows are backfilled too, so snapshots and sync field-merge see no change of `residence`.
    for (const t of ['ent', 'hist'])
      this.db.exec(`UPDATE ${t} SET data = json_set(data, '$.residence',
          (SELECT CASE b.framework WHEN 'ru' THEN 'RU' WHEN 'fr' THEN 'FR' END FROM books b WHERE b.hid = ${t}.hid AND b.entity_id = ${t}.id))
        WHERE kind = 'entity' AND data IS NOT NULL AND json_type(data, '$.residence') IS NULL`);
    // CHANGE2.md §7: custom sub-accounts gain an optional currency; existing entry lines are in the books' currency.
    if (!this.all<{ name: string }>('PRAGMA table_info(chart)').some((c) => c.name === 'currency')) this.db.exec('ALTER TABLE chart ADD COLUMN currency TEXT');
    const old = this.all<{ id: string; data: string; currency: string }>(
      `SELECT e.id, e.data, b.currency FROM entries e JOIN books b ON b.hid = e.hid AND b.entity_id = e.entity_id
        WHERE json_type(e.data, '$.lines[0].currencyAmount') IS NULL`);
    for (const r of old) {
      const d = JSON.parse(r.data);
      d.lines = withLineCurrency(d.lines, r.currency);
      this.run('UPDATE entries SET data=? WHERE id=?', JSON.stringify(d), r.id);
    }
    // CHANGE4.md §4: leases (stored in their own table before) become `lease` entities at version 1 without a change:
    // seq 0 keeps them out of the change log until their next change; lease_base keeps their state for snapshots.
    for (const r of this.all<{ hid: string; id: string; data: string }>('SELECT hid, id, data FROM leases ORDER BY ord')) {
      const data = JSON.stringify({ ...JSON.parse(r.data), version: 1 });
      this.run('INSERT INTO ent(hid,kind,id,data,version,seq,deleted,ord) VALUES(?,?,?,?,1,0,0,?)', r.hid, 'lease', r.id, data, this.counter('ord'));
      const seq = this.get<{ seq: number }>('SELECT seq FROM households WHERE id=?', r.hid)?.seq ?? 0;
      this.run('INSERT INTO lease_base(hid,id,seq,data) VALUES(?,?,?,?)', r.hid, r.id, seq, data);
    }
    this.db.exec('DELETE FROM leases');
  }

  st(sql: string): StatementSync {
    let s = this.stmts.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.stmts.set(sql, s);
    }
    return s;
  }
  get<T = any>(sql: string, ...p: any[]): T | undefined {
    return this.st(sql).get(...p) as T | undefined;
  }
  all<T = any>(sql: string, ...p: any[]): T[] {
    return this.st(sql).all(...p) as T[];
  }
  run(sql: string, ...p: any[]): { changes: number | bigint } {
    return this.st(sql).run(...p);
  }

  get inTx(): boolean {
    return this.depth > 0;
  }

  /** Exclusive (cross-process) write transaction. Re-entrant. */
  write<T>(fn: () => T): T {
    if (this.depth > 0) {
      this.depth++;
      try {
        return fn();
      } finally {
        this.depth--;
      }
    }
    this.db.exec('BEGIN IMMEDIATE');
    this.depth = 1;
    try {
      const r = fn();
      for (const h of this.preCommit) h();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw e;
    } finally {
      this.depth = 0;
    }
  }
  read<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN');
    this.depth = 1;
    try {
      return fn();
    } finally {
      this.depth = 0;
      this.db.exec('COMMIT');
    }
  }
  private sp = 0;
  /** Savepoint inside a write transaction: rolls back on throw. */
  savepoint<T>(fn: () => T): T {
    const name = `sp${++this.sp}`;
    this.db.exec(`SAVEPOINT ${name}`);
    try {
      const r = fn();
      this.db.exec(`RELEASE ${name}`);
      return r;
    } catch (e) {
      this.db.exec(`ROLLBACK TO ${name}`);
      this.db.exec(`RELEASE ${name}`);
      throw e;
    }
  }

  metaGet(k: string): string | undefined {
    return this.get<{ v: string }>('SELECT v FROM meta WHERE k=?', k)?.v;
  }
  metaSet(k: string, val: string | null): void {
    if (val === null) this.run('DELETE FROM meta WHERE k=?', k);
    else this.run('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, val);
  }
  counter(k: string): number {
    this.run('INSERT INTO counters(k,n) VALUES(?,1) ON CONFLICT(k) DO UPDATE SET n=n+1', k);
    return this.get<{ n: number }>('SELECT n FROM counters WHERE k=?', k)!.n;
  }
  jwtSecret(): string {
    if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
    return this.write(() => {
      let s = this.metaGet('jwt');
      if (!s) {
        s = randomBytes(32).toString('hex');
        this.metaSet('jwt', s);
      }
      return s;
    });
  }
}

/** Server clock with optional shared test offset. */
export class Clock {
  offset = 0;
  constructor(private db: Db, public enabled: boolean) {
    this.refresh();
  }
  refresh(): void {
    if (!this.enabled) return;
    const v = this.db.metaGet('clock');
    if (!v) this.offset = 0;
    else {
      const c = JSON.parse(v);
      this.offset = c.now - c.setAt;
    }
  }
  now(): number {
    return Date.now() + this.offset;
  }
  set(nowMs: number | null): void {
    this.db.write(() => this.db.metaSet('clock', nowMs === null ? null : JSON.stringify({ now: nowMs, setAt: Date.now() })));
    this.refresh();
  }
}

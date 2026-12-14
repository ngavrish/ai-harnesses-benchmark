import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { now } from './clock.js';

let rl: DatabaseSync | null = null;
let limit = 600;
const WINDOW = 10000;

export function initRateLimit(dataDir: string, max: number): void {
  rl = new DatabaseSync(path.join(dataDir, 'ratelimit.sqlite'));
  rl.exec('PRAGMA busy_timeout = 60000');
  rl.exec('PRAGMA journal_mode = WAL');
  rl.exec('PRAGMA synchronous = OFF');
  rl.exec(`CREATE TABLE IF NOT EXISTS hits (k TEXT NOT NULL, ts INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS hits_k ON hits(k, ts);`);
  limit = max;
}

export function closeRateLimit(): void {
  rl?.close();
  rl = null;
}

let lastCleanup = 0;

function tx<T>(fn: (d: DatabaseSync) => T): T {
  const d = rl!;
  d.exec('BEGIN IMMEDIATE');
  try {
    const r = fn(d);
    d.exec('COMMIT');
    return r;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

/** returns 0 if allowed (and counted), else retryAfter seconds */
export function hit(userId: string): number {
  if (!rl) return 0;
  const t = now();
  return tx((d) => {
    if (t - lastCleanup > 30000) {
      lastCleanup = t;
      d.prepare('DELETE FROM hits WHERE ts < ? OR ts > ?').run(t - 120000, t + 86400000);
    }
    const k = 'u:' + userId;
    const row = d.prepare('SELECT COUNT(*) AS c, MIN(ts) AS m FROM hits WHERE k = ? AND ts > ? AND ts <= ?').get(k, t - WINDOW, t) as { c: number; m: number | null };
    if (row.c >= limit) {
      // find the ts of the entry that must expire to free one slot
      const rows = d.prepare('SELECT ts FROM hits WHERE k = ? AND ts > ? AND ts <= ? ORDER BY ts LIMIT 1 OFFSET ?').get(k, t - WINDOW, t, row.c - limit) as { ts: number } | undefined;
      const oldest = rows?.ts ?? row.m ?? t;
      return Math.max(1, Math.ceil((oldest + WINDOW - t) / 1000));
    }
    d.prepare('INSERT INTO hits (k, ts) VALUES (?, ?)').run(k, t);
    return 0;
  });
}

const LOGIN_WINDOW = 60000;
const LOGIN_MAX = 20;

export function loginBlocked(email: string): number {
  if (!rl) return 0;
  const t = now();
  const row = rl.prepare('SELECT COUNT(*) AS c, MIN(ts) AS m FROM hits WHERE k = ? AND ts > ? AND ts <= ?').get('l:' + email, t - LOGIN_WINDOW, t) as { c: number; m: number | null };
  if (row.c >= LOGIN_MAX) return Math.max(1, Math.ceil(((row.m ?? t) + LOGIN_WINDOW - t) / 1000));
  return 0;
}

export function loginFailed(email: string): void {
  if (!rl) return;
  const t = now();
  tx((d) => d.prepare('INSERT INTO hits (k, ts) VALUES (?, ?)').run('l:' + email, t));
}

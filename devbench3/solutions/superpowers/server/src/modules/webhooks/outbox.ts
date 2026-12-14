import crypto from 'node:crypto';
import type { Db } from '../../db.js';
import { q } from '../../db.js';
import type { WriteCtx } from '../../core/registry.js';

export const WEBHOOK_EVENTS = [
  'transaction.created',
  'transaction.updated',
  'transaction.deleted',
  'account.created',
  'account.updated',
  'account.deleted',
  'budget.threshold',
  'member.added',
  'member.removed',
  'billing.plan_changed',
];

export const WEBHOOKS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS wh_subs(ord INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, hid TEXT NOT NULL, url TEXT NOT NULL,
    events TEXT NOT NULL, secret TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL,
    lease_owner TEXT, lease_until INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS wh_subs_hid ON wh_subs(hid, active)`,
  `CREATE TABLE IF NOT EXISTS wh_events(n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, hid TEXT NOT NULL, type TEXT NOT NULL,
    body TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wh_deliveries(hid TEXT NOT NULL, sub_id TEXT NOT NULL, event_n INTEGER NOT NULL, qpos INTEGER NOT NULL,
    status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 5, next_at INTEGER NOT NULL DEFAULT 0,
    last_status INTEGER, last_error TEXT, PRIMARY KEY(sub_id, event_n))`,
  `CREATE INDEX IF NOT EXISTS wh_deliveries_q ON wh_deliveries(status, sub_id, qpos)`,
  `CREATE TABLE IF NOT EXISTS wh_thresholds(hid TEXT NOT NULL, budget_id TEXT NOT NULL, threshold INTEGER NOT NULL,
    PRIMARY KEY(hid, budget_id, threshold)) WITHOUT ROWID`,
];

export interface SubRow {
  ord: number;
  id: string;
  hid: string;
  url: string;
  events: string;
  secret: string;
  active: number;
  created_at: string;
  lease_owner: string | null;
  lease_until: number;
}

export function activeSubs(db: Db, hid: string): SubRow[] {
  return q(db, 'SELECT * FROM wh_subs WHERE hid = ? AND active = 1 ORDER BY ord').all(hid) as unknown as SubRow[];
}

/**
 * Active subscriptions cached per write context (keyed by its household row object, which lives for one write tx;
 * subscriptions cannot change concurrently inside a BEGIN IMMEDIATE tx). Makes bulk imports cheap.
 */
const subsCache = new WeakMap<object, SubRow[]>();
export function activeSubsCtx(c: WriteCtx): SubRow[] {
  let v = subsCache.get(c.hh);
  if (!v) {
    v = activeSubs(c.db, c.hid);
    subsCache.set(c.hh, v);
  }
  return v;
}

export function subWants(s: SubRow, type: string): boolean {
  const ev = JSON.parse(s.events) as string[];
  return ev.includes('*') || ev.includes(type);
}

/** True if some active subscription of the household wants `type`. */
export function wantsEvent(db: Db, hid: string, type: string): boolean {
  return activeSubs(db, hid).some((s) => subWants(s, type));
}

/**
 * Writes an outgoing webhook event into the outbox (same transaction as the change) for every active subscription
 * that wants it. No-op if none.
 */
export function emitEvent(c: WriteCtx, type: string, data: unknown): void {
  const subs = activeSubsCtx(c).filter((s) => subWants(s, type));
  if (subs.length === 0) return;
  const id = crypto.randomUUID();
  const body = JSON.stringify({ id, type, created: c.now.toISOString(), householdId: c.hid, data });
  const r = q(c.db, 'INSERT INTO wh_events(id, hid, type, body) VALUES (?,?,?,?) RETURNING n').get(id, c.hid, type, body) as { n: number };
  for (const s of subs) {
    const mx = q(c.db, 'SELECT COALESCE(MAX(qpos), 0) AS m FROM wh_deliveries WHERE sub_id = ?').get(s.id) as { m: number };
    q(c.db, "INSERT INTO wh_deliveries(hid, sub_id, event_n, qpos, status, next_at) VALUES (?,?,?,?, 'pending', 0)").run(c.hid, s.id, r.n, mx.m + 1);
  }
}

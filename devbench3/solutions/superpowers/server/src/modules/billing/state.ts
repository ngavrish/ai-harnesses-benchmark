import type { Db } from '../../db.js';
import { q } from '../../db.js';

export type Plan = 'free' | 'plus' | 'family';

/** Per-household billing state (last known PayBill subscription + customer). */
export const BILLING_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS billing(hid TEXT PRIMARY KEY, customer_id TEXT, customer_key TEXT, sub_id TEXT, plan TEXT, status TEXT,
    current_period_end TEXT, cancel_at_period_end INTEGER NOT NULL DEFAULT 0, past_due_since TEXT, version INTEGER,
    eff_plan TEXT NOT NULL DEFAULT 'free')`,
  `CREATE TABLE IF NOT EXISTS billing_events(id TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS billing_subs(sub_id TEXT PRIMARY KEY, hid TEXT NOT NULL, version INTEGER NOT NULL)`,
  // cross-process claim while one process creates the PayBill customer (others wait instead of racing)
  `CREATE TABLE IF NOT EXISTS billing_claims(hid TEXT PRIMARY KEY, owner TEXT NOT NULL, until INTEGER NOT NULL)`,
];

export interface BillingRow {
  hid: string;
  customer_id: string | null;
  customer_key: string | null;
  sub_id: string | null;
  plan: string | null;
  status: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  past_due_since: string | null;
  version: number | null;
  eff_plan: string;
}

export function getBilling(db: Db, hid: string): BillingRow | undefined {
  return q(db, 'SELECT * FROM billing WHERE hid = ?').get(hid) as BillingRow | undefined;
}

const GRACE_MS = 7 * 24 * 3600 * 1000;

function isPlan(p: unknown): p is Plan {
  return p === 'free' || p === 'plus' || p === 'family';
}

/** BILLING.md §2 effective plan from the last known subscription state at instant `now`. */
export function planOf(row: BillingRow | undefined, now: Date): Plan {
  if (!row || !row.sub_id || !row.status) return 'free';
  if (row.status === 'canceled') return 'free';
  const t = now.getTime();
  if (row.cancel_at_period_end && row.current_period_end && Date.parse(row.current_period_end) <= t) return 'free';
  const plan = isPlan(row.plan) ? row.plan : 'free';
  if (row.status === 'active') return plan;
  if (row.status === 'past_due') {
    const since = row.past_due_since ? Date.parse(row.past_due_since) : NaN;
    if (Number.isNaN(since)) return plan;
    return t - since <= GRACE_MS ? plan : 'free';
  }
  return 'free';
}

/** Next instant (ms) after `now` when the effective plan may change by time alone, or null. */
export function nextPlanTransition(row: BillingRow | undefined, now: Date): number | null {
  if (!row || !row.sub_id) return null;
  const t = now.getTime();
  const cands: number[] = [];
  if (row.cancel_at_period_end && row.current_period_end) cands.push(Date.parse(row.current_period_end));
  if (row.status === 'past_due' && row.past_due_since) cands.push(Date.parse(row.past_due_since) + GRACE_MS + 1);
  const fut = cands.filter((x) => !Number.isNaN(x) && x > t);
  return fut.length ? Math.min(...fut) : null;
}

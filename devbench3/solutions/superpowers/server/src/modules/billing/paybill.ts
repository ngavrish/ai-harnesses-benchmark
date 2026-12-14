import crypto from 'node:crypto';
import type { App } from '../../app.js';
import { procAlive } from '../../procs.js';
import { q, writeTx } from '../../db.js';
import { ApiError } from '../../errors.js';
import { recordAudit } from '../../core/mutate.js';
import { systemCtx } from '../../http/context.js';
import { emitEvent } from '../webhooks/outbox.js';
import { getBilling, planOf } from './state.js';

const ATTEMPTS = 3;
const PAUSES = [200, 500];
const TIMEOUT_MS = 10000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface PbSubscription {
  id: string;
  customer?: string;
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: string | null;
  reference: string;
  version: number;
}

export class PayBillError extends Error {
  constructor(
    public status: number,
    public body: unknown,
  ) {
    super(`PayBill ${status}`);
  }
}

/**
 * Calls PayBill. POSTs carry `Idempotency-Key` (same for every retry of one logical operation). Retries network errors
 * and 5xx up to 3 attempts. 4xx → PayBillError. Persistent failure → ApiError('BILLING_UNAVAILABLE', 503).
 */
export async function paybill(app: App, method: 'GET' | 'POST', path: string, body?: unknown, idemKey?: string): Promise<any> {
  const env = app.config.env;
  const base = (env.PAYBILL_URL ?? '').replace(/\/+$/, '');
  if (!base) throw new ApiError('BILLING_UNAVAILABLE', 'PayBill is not configured');
  const key = idemKey ?? crypto.randomUUID();
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(PAUSES[attempt - 1]);
    let res: Response;
    let text: string;
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${env.PAYBILL_KEY ?? ''}`, Accept: 'application/json' };
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json';
        headers['Idempotency-Key'] = key;
      }
      res = await fetch(base + path, {
        method,
        headers,
        body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      text = await res.text();
    } catch {
      continue;
    }
    if (res.status >= 500 || res.status === 409 || res.status === 429) continue; // 409: same Idempotency-Key still in progress
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      if (res.ok) continue;
    }
    if (!res.ok) throw new PayBillError(res.status, json);
    return json;
  }
  throw new ApiError('BILLING_UNAVAILABLE', 'PayBill is unavailable');
}

function isSub(s: any): s is PbSubscription {
  return (
    s && typeof s === 'object' && typeof s.id === 'string' && typeof s.reference === 'string' && typeof s.status === 'string' &&
    typeof s.version === 'number'
  );
}

function subView(s: { id: string; plan: string | null; status: string | null; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean; pastDueSince: string | null; version: number | null }) {
  return {
    id: s.id,
    plan: s.plan,
    status: s.status,
    currentPeriodEnd: s.currentPeriodEnd,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd,
    pastDueSince: s.pastDueSince,
    version: s.version,
  };
}

/** Emits billing.plan_changed + bumps billing_rev if the effective plan differs from the last recorded one. Inside writeTx. */
export function syncEffectivePlan(app: App, hid: string, forceRev = false): void {
  const row = getBilling(app.db, hid);
  const now = app.clock.now();
  const plan = planOf(row, now);
  const prev = row?.eff_plan ?? 'free';
  if (plan !== prev) {
    if (row) q(app.db, 'UPDATE billing SET eff_plan = ? WHERE hid = ?').run(plan, hid);
    else q(app.db, 'INSERT INTO billing(hid, eff_plan) VALUES (?, ?)').run(hid, plan);
    emitEvent(systemCtx(app, hid, 'billing'), 'billing.plan_changed', { from: prev, to: plan });
  }
  if (plan !== prev || forceRev) q(app.db, 'UPDATE households SET billing_rev = billing_rev + 1 WHERE id = ?').run(hid);
}

/**
 * Applies a PayBill subscription state (webhook / refresh / cancel) with version rules. Returns the household id if the
 * state was applied, else null. Must NOT be called inside another writeTx-sensitive context (opens its own tx).
 */
export function applySubscription(app: App, sub: unknown, deleted = false): string | null {
  if (!isSub(sub)) return null;
  return writeTx(app.db, () => {
    const hid = sub.reference;
    const hh = q(app.db, 'SELECT id FROM households WHERE id = ?').get(hid);
    if (!hh) return null;
    const known = q(app.db, 'SELECT version FROM billing_subs WHERE sub_id = ?').get(sub.id) as { version: number } | undefined;
    if (known && sub.version <= known.version) return null;
    q(app.db, 'INSERT INTO billing_subs(sub_id, hid, version) VALUES (?,?,?) ON CONFLICT(sub_id) DO UPDATE SET version = excluded.version').run(
      sub.id, hid, sub.version,
    );
    const row = getBilling(app.db, hid);
    const status = deleted ? 'canceled' : sub.status;
    // a stale event of another (older) subscription must not replace a live current one
    if (row?.sub_id && row.sub_id !== sub.id && row.status !== 'canceled' && status === 'canceled') return null;
    const before =
      row?.sub_id === sub.id
        ? subView({
            id: row.sub_id,
            plan: row.plan,
            status: row.status,
            currentPeriodEnd: row.current_period_end,
            cancelAtPeriodEnd: !!row.cancel_at_period_end,
            pastDueSince: row.past_due_since,
            version: row.version,
          })
        : null;
    const after = subView({
      id: sub.id,
      plan: sub.plan,
      status,
      currentPeriodEnd: sub.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: !!sub.cancelAtPeriodEnd,
      pastDueSince: sub.pastDueSince ?? null,
      version: sub.version,
    });
    if (!row) q(app.db, 'INSERT INTO billing(hid) VALUES (?)').run(hid);
    q(
      app.db,
      `UPDATE billing SET sub_id = ?, plan = ?, status = ?, current_period_end = ?, cancel_at_period_end = ?, past_due_since = ?, version = ?,
         customer_id = COALESCE(customer_id, ?) WHERE hid = ?`,
    ).run(
      sub.id, sub.plan, status, after.currentPeriodEnd, after.cancelAtPeriodEnd ? 1 : 0, after.pastDueSince, sub.version,
      typeof sub.customer === 'string' ? sub.customer : null, hid,
    );
    const c = systemCtx(app, hid, 'billing');
    recordAudit(c, 'subscription', sub.id, deleted ? 'delete' : before ? 'update' : 'create', before, deleted ? null : after);
    syncEffectivePlan(app, hid, true);
    return hid;
  });
}

const CLAIM_MS = 45000;
const customerInflight = new Map<string, Promise<string>>();

function claimAlive(app: App, owner: string, until: number): boolean {
  if (until <= Date.now()) return false;
  return procAlive(app, owner);
}

/**
 * Ensures exactly one PayBill customer per household: concurrent callers in this process share one request; other
 * processes wait on a DB claim; the idempotency key is persisted before calling PayBill and reused by every retry.
 */
export function ensureCustomer(app: App, hid: string, email: string): Promise<string> {
  const cur = customerInflight.get(hid);
  if (cur) return cur;
  const p = ensureCustomerOnce(app, hid, email).finally(() => customerInflight.delete(hid));
  customerInflight.set(hid, p);
  return p;
}

async function ensureCustomerOnce(app: App, hid: string, email: string): Promise<string> {
  const deadline = Date.now() + CLAIM_MS;
  for (;;) {
    type St = { id: string } | { wait: true } | { key: string };
    const st = writeTx(app.db, (): St => {
      const row = getBilling(app.db, hid);
      if (row?.customer_id) return { id: row.customer_id };
      const cl = q(app.db, 'SELECT owner, until FROM billing_claims WHERE hid = ?').get(hid) as { owner: string; until: number } | undefined;
      if (cl && cl.owner !== app.procId && claimAlive(app, cl.owner, cl.until) && Date.now() < deadline) return { wait: true };
      q(app.db, 'INSERT INTO billing_claims(hid, owner, until) VALUES (?,?,?) ON CONFLICT(hid) DO UPDATE SET owner = excluded.owner, until = excluded.until').run(
        hid, app.procId, Date.now() + CLAIM_MS,
      );
      if (row?.customer_key) return { key: row.customer_key };
      const k = `customer-${hid}-${crypto.randomUUID()}`;
      if (row) q(app.db, 'UPDATE billing SET customer_key = ? WHERE hid = ?').run(k, hid);
      else q(app.db, 'INSERT INTO billing(hid, customer_key) VALUES (?, ?)').run(hid, k);
      return { key: k };
    });
    if ('id' in st) return st.id;
    if ('wait' in st) {
      await sleep(50);
      continue;
    }
    try {
      const cust = await paybill(app, 'POST', '/v1/customers', { email, reference: hid }, st.key);
      if (!cust || typeof cust.id !== 'string') throw new ApiError('BILLING_UNAVAILABLE', 'bad PayBill response');
      return writeTx(app.db, () => {
        q(app.db, 'UPDATE billing SET customer_id = ? WHERE hid = ? AND customer_id IS NULL').run(cust.id, hid);
        return getBilling(app.db, hid)!.customer_id!;
      });
    } finally {
      try {
        writeTx(app.db, () => q(app.db, 'DELETE FROM billing_claims WHERE hid = ? AND owner = ?').run(hid, app.procId));
      } catch {}
    }
  }
}

/** Fetches the current subscription from PayBill and applies it (version rules). */
export async function refreshSubscription(app: App, hid: string): Promise<void> {
  const row = getBilling(app.db, hid);
  if (!row?.sub_id) return;
  let sub: unknown;
  try {
    sub = await paybill(app, 'GET', `/v1/subscriptions/${encodeURIComponent(row.sub_id)}`);
  } catch (e) {
    if (e instanceof PayBillError && e.status === 404) return;
    throw e;
  }
  applySubscription(app, sub);
}

/** Cancels the subscription of the household (at period end or now) and applies the result. */
export async function cancelSubscription(app: App, hid: string, atPeriodEnd: boolean): Promise<void> {
  const row = getBilling(app.db, hid);
  if (!row?.sub_id) return;
  const sub = await paybill(app, 'POST', `/v1/subscriptions/${encodeURIComponent(row.sub_id)}/cancel`, { atPeriodEnd }, `cancel-${row.sub_id}-${atPeriodEnd}-${row.version ?? 0}`);
  applySubscription(app, sub);
}

/** Cancels the household's subscription immediately (household/account deletion). No-op without an active subscription. */
export async function cancelSubscriptionNow(app: App, hid: string): Promise<void> {
  const row = getBilling(app.db, hid);
  if (!row?.sub_id || row.status === 'canceled') return;
  await cancelSubscription(app, hid, false);
}

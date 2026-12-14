/** Subscriptions via PayBill (docs/BILLING.md). */
import crypto from 'node:crypto';
import { db, registerSchema } from '../db.js';
import { now } from '../clock.js';
import { env } from '../app.js';
import { route, ok, type Req } from '../http.js';
import { ApiError, invalid, notFound } from '../lib/errors.js';
import { isObj, type Obj } from '../lib/validate.js';
import { loadHousehold, requireOwner, systemCtx, type Ctx } from '../context.js';
import { audit, countEnt } from '../store.js';
import { emitEvent } from '../hooks.js';
import { addBackgroundTask } from '../scheduler.js';
import { recurringCount } from '../entities/recurring.js';
import { LIMITS, assistantUsage, effectivePlan, getSubscription, type Plan, type Subscription } from '../plan.js';
import { newIdemKey, paybill } from '../lib/paybill.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS paybill_events (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS paybill_subs (sub_id TEXT PRIMARY KEY, hid TEXT NOT NULL, version INTEGER NOT NULL);
`);

const H = '/api/households/:hid';
const SIG_TOLERANCE_S = 300;
const EVENT_TYPES = new Set(['subscription.created', 'subscription.updated', 'subscription.deleted']);

function kvGet(hid: string, k: string): string | null {
  return db().get<{ v: string }>('SELECT v FROM kv WHERE hid = ? AND k = ?', hid, k)?.v ?? null;
}

function kvSet(hid: string, k: string, v: string): void {
  db().run('INSERT INTO kv (hid, k, v) VALUES (?, ?, ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v', hid, k, v);
}

function bumpBillingRev(hid: string): void {
  db().run('UPDATE households SET billing_rev = billing_rev + 1 WHERE id = ?', hid);
}

/** GET H/billing body */
export function billingView(ctx: Ctx): Obj {
  const hid = ctx.hid;
  const sub = getSubscription(hid);
  const plan = effectivePlan(hid);
  const lim = LIMITS[plan];
  const pick = (k: string) => lim[k] ?? null;
  return {
    plan,
    status: sub?.status ?? 'none',
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    subscriptionId: sub?.id ?? null,
    usage: {
      members: db().get<{ c: number }>('SELECT COUNT(*) AS c FROM members WHERE hid = ?', hid)!.c,
      accounts: countEnt(hid, 'account'),
      recurring: recurringCount(hid),
      assistantMessages: assistantUsage(hid),
    },
    limits: {
      members: pick('members'),
      accounts: pick('accounts'),
      recurring: pick('recurring'),
      assistantMessages: pick('assistantMessages'),
      importRows: pick('importRows'),
    },
  };
}

/** Emit billing.plan_changed when the effective plan differs from the last notified one (inside a write tx). */
export function syncPlanState(ctx: Ctx): void {
  const to: Plan = effectivePlan(ctx.hid);
  const from = kvGet(ctx.hid, 'billing_plan') ?? 'free';
  if (from === to) return;
  kvSet(ctx.hid, 'billing_plan', to);
  bumpBillingRev(ctx.hid);
  emitEvent(ctx, 'billing.plan_changed', { from, to });
}

function normalizeSub(raw: unknown, deleted: boolean): Subscription | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (typeof raw.version !== 'number' || !Number.isFinite(raw.version)) return null;
  const status = deleted ? 'canceled' : raw.status;
  if (status !== 'active' && status !== 'past_due' && status !== 'canceled') return null;
  return {
    id: raw.id,
    customer: typeof raw.customer === 'string' ? raw.customer : '',
    plan: raw.plan,
    status,
    currentPeriodEnd: typeof raw.currentPeriodEnd === 'string' ? raw.currentPeriodEnd : '',
    cancelAtPeriodEnd: raw.cancelAtPeriodEnd === true,
    pastDueSince: typeof raw.pastDueSince === 'string' ? raw.pastDueSince : null,
    reference: typeof raw.reference === 'string' ? raw.reference : '',
    version: raw.version,
  };
}

/**
 * Apply a PayBill subscription by version rules (inside the caller's write tx).
 * Returns true when the stored subscription changed.
 */
export function applySubscription(ctx: Ctx, raw: unknown, opts: { deleted?: boolean } = {}): boolean {
  const sub = normalizeSub(raw, !!opts.deleted);
  if (!sub) return false;
  const d = db();
  const known = d.get<{ version: number }>('SELECT version FROM paybill_subs WHERE sub_id = ?', sub.id);
  if (known && sub.version <= known.version) return false;
  d.run(
    'INSERT INTO paybill_subs (sub_id, hid, version) VALUES (?, ?, ?) ON CONFLICT(sub_id) DO UPDATE SET version = excluded.version, hid = excluded.hid',
    sub.id, ctx.hid, sub.version,
  );
  const cur = getSubscription(ctx.hid);
  // an old subscription being canceled must not replace a newer live one
  if (!(!cur || cur.id === sub.id || cur.status === 'canceled' || sub.status !== 'canceled')) return false;
  kvSet(ctx.hid, 'subscription', JSON.stringify(sub));
  const same = !!cur && cur.id === sub.id;
  audit(ctx, 'subscription', sub.id, same ? 'update' : 'create', same ? (cur as unknown as Obj) : null, sub as unknown as Obj);
  bumpBillingRev(ctx.hid);
  syncPlanState(ctx);
  return true;
}

function billingCtx(r: Req): Ctx {
  return { ...r.ctx, source: 'billing', scratch: new Map() };
}

function freshBillingCtx(base: Ctx): Ctx {
  const hh = loadHousehold(base.hid);
  if (!hh) notFound('household not found');
  return { ...base, hh, source: 'billing', scratch: new Map() };
}

// ---- webhook signature ----

function verifySignature(header: string | string[] | undefined, raw: Buffer): boolean {
  const secret = env('PAYBILL_WEBHOOK_SECRET');
  if (!secret || typeof header !== 'string') return false;
  let t: string | null = null;
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') sigs.push(v);
  }
  if (!t || !/^\d+$/.test(t) || sigs.length === 0) return false;
  if (Math.abs(now() / 1000 - Number(t)) > SIG_TOLERANCE_S) return false;
  const expected = crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${t}.`, 'utf8'), raw])).digest();
  for (const s of sigs) {
    if (!/^[0-9a-fA-F]+$/.test(s) || s.length !== expected.length * 2) continue;
    if (crypto.timingSafeEqual(Buffer.from(s, 'hex'), expected)) return true;
  }
  return false;
}

// ---- public helpers ----

/** Cancel the household subscription immediately (account deletion). PayBill errors propagate. */
export async function cancelSubscriptionNow(hid: string): Promise<void> {
  const sub = db().read(() => getSubscription(hid));
  if (!sub || sub.status === 'canceled') return;
  const res = await paybill('POST', `/v1/subscriptions/${encodeURIComponent(sub.id)}/cancel`, { atPeriodEnd: false }, newIdemKey());
  db().immediate(() => {
    if (!loadHousehold(hid)) return;
    applySubscription(systemCtx(hid, 'billing'), res);
  });
}

function backgroundPlanCheck(): void {
  const rows = db().all<{ hid: string }>(
    "SELECT k.hid AS hid FROM kv k JOIN households h ON h.id = k.hid WHERE k.k = 'subscription' AND h.deleted = 0",
  );
  for (const { hid } of rows) {
    const from = kvGet(hid, 'billing_plan') ?? 'free';
    if (effectivePlan(hid) === from) continue;
    try {
      db().immediate(() => {
        if (!loadHousehold(hid)) return;
        syncPlanState(systemCtx(hid, 'billing'));
      });
    } catch (e) {
      console.error('billing plan check failed', e);
    }
  }
}

function validUrl(v: unknown): boolean {
  if (typeof v !== 'string' || !/^https?:\/\//i.test(v)) return false;
  try {
    new URL(v);
    return true;
  } catch {
    return false;
  }
}

export function register(): void {
  route('POST', '/api/billing/webhook', (r) => {
    if (!verifySignature(r.headers['paybill-signature'], r.rawBody)) throw new ApiError('BAD_SIGNATURE', 'invalid signature');
    let ev: unknown;
    try {
      ev = JSON.parse(r.rawBody.toString('utf8'));
    } catch {
      invalid('invalid JSON');
    }
    if (!isObj(ev) || typeof ev.id !== 'string' || !ev.id) invalid('event id required');
    const ins = db().run('INSERT OR IGNORE INTO paybill_events (id, at) VALUES (?, ?)', ev.id, now());
    if (Number(ins.changes) === 0) return ok({ ok: true });
    if (typeof ev.type !== 'string' || !EVENT_TYPES.has(ev.type)) return ok({ ok: true });
    const sub = isObj(ev.data) ? ev.data.subscription : undefined;
    if (!isObj(sub) || typeof sub.reference !== 'string') return ok({ ok: true });
    if (!loadHousehold(sub.reference)) return ok({ ok: true });
    applySubscription(systemCtx(sub.reference, 'billing'), sub, { deleted: ev.type === 'subscription.deleted' });
    return ok({ ok: true });
  }, { auth: false, noIdem: true, noRateLimit: true, rawBody: true });

  route('GET', `${H}/billing`, async (r) => {
    if (r.query.get('refresh') === 'true') {
      const sub = db().read(() => getSubscription(r.ctx.hid));
      if (sub) {
        const fresh = await paybill('GET', `/v1/subscriptions/${encodeURIComponent(sub.id)}`, undefined, undefined, { nullOn404: true });
        if (fresh) {
          db().immediate(() => {
            const ctx = freshBillingCtx(billingCtx(r));
            applySubscription(ctx, fresh, { deleted: false });
          });
        }
      }
    }
    return ok(db().read(() => billingView(r.ctx)));
  }, { async: true });

  route('POST', `${H}/billing/checkout`, async (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    if (b.plan !== 'plus' && b.plan !== 'family') invalid('plan must be plus or family');
    if (!validUrl(b.successUrl)) invalid('successUrl must be an http(s) URL');
    if (!validUrl(b.cancelUrl)) invalid('cancelUrl must be an http(s) URL');
    const hid = ctx.hid;
    let customer = db().read(() => kvGet(hid, 'paybill_customer'));
    if (!customer) {
      // deterministic key: concurrent requests / processes get the same PayBill customer
      const c = await paybill<{ id: string }>('POST', '/v1/customers', { email: r.user.email, reference: hid }, `fb-customer-${hid}`);
      if (!c || typeof c.id !== 'string') throw new ApiError('PAYBILL_ERROR', 'invalid customer response', {}, 502);
      customer = db().immediate(() => {
        db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'paybill_customer', ?) ON CONFLICT(hid, k) DO NOTHING", hid, c.id);
        return kvGet(hid, 'paybill_customer')!;
      });
    }
    const co = await paybill<{ url: string }>('POST', '/v1/checkout', {
      customer, plan: b.plan, successUrl: b.successUrl, cancelUrl: b.cancelUrl, reference: hid,
    }, newIdemKey());
    if (!co || typeof co.url !== 'string') throw new ApiError('PAYBILL_ERROR', 'invalid checkout response', {}, 502);
    return ok({ url: co.url });
  }, { async: true });

  route('POST', `${H}/billing/cancel`, async (r) => {
    requireOwner(r.ctx);
    const b = r.body ?? {};
    if (!isObj(b)) invalid('body must be an object');
    if (typeof b.atPeriodEnd !== 'boolean') invalid('atPeriodEnd must be boolean');
    const sub = db().read(() => getSubscription(r.ctx.hid));
    if (!sub) notFound('no subscription');
    const res = await paybill('POST', `/v1/subscriptions/${encodeURIComponent(sub.id)}/cancel`, { atPeriodEnd: b.atPeriodEnd }, newIdemKey());
    db().immediate(() => {
      applySubscription(freshBillingCtx(billingCtx(r)), res);
    });
    return ok(db().read(() => billingView(r.ctx)));
  }, { async: true });

  addBackgroundTask(backgroundPlanCheck);
}

import { createHmac, timingSafeEqual } from 'node:crypto';
import { route, res } from '../core/http.js';
import { get, run, registerSchema, writeTx, readTx } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { now } from '../core/clock.js';
import { isObj, uuid } from '../core/util.js';
import { loadCtx, requireOwner, systemCtx, type Ctx } from '../core/ctx.js';
import { audit, countLive } from '../store/store.js';
import { hooks } from '../domain/registry.js';
import { events } from './hooks.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS subs (hid TEXT PRIMARY KEY, customer_id TEXT, sub_id TEXT, plan TEXT, status TEXT, period_end TEXT, cancel_at_end INTEGER, past_due_since TEXT, version INTEGER, data TEXT);
CREATE TABLE IF NOT EXISTS paybill_events (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS assistant_usage (hid TEXT, month TEXT, count INTEGER, PRIMARY KEY (hid, month));
`);

type Plan = 'free' | 'plus' | 'family';
const INF = Infinity;
export const LIMITS: Record<Plan, Record<string, number>> = {
  free: { members: 2, accounts: 5, recurring: 2, importRows: 500, assistantMessages: 0, rules: 3, bankLinks: 1, webhooks: 5 },
  plus: { members: 5, accounts: INF, recurring: INF, importRows: 10000, assistantMessages: 50, rules: INF, bankLinks: INF, webhooks: 5 },
  family: { members: 10, accounts: INF, recurring: INF, importRows: 10000, assistantMessages: 500, rules: INF, bankLinks: INF, webhooks: 5 },
};

interface SubRow { hid: string; customer_id: string | null; sub_id: string | null; plan: string | null; status: string | null; period_end: string | null; cancel_at_end: number | null; past_due_since: string | null; version: number | null }

export function subOf(hid: string): SubRow | undefined {
  return get<SubRow>('SELECT * FROM subs WHERE hid = ?', hid);
}

export function effectivePlan(hid: string): Plan {
  const s = subOf(hid);
  if (!s || !s.sub_id || !s.status) return 'free';
  const t = now();
  if (s.status === 'canceled') return 'free';
  if (s.cancel_at_end && s.period_end && Date.parse(s.period_end) <= t) return 'free';
  const plan = (s.plan === 'plus' || s.plan === 'family' ? s.plan : 'free') as Plan;
  if (s.status === 'active') return plan;
  if (s.status === 'past_due') {
    if (!s.past_due_since) return plan;
    return t - Date.parse(s.past_due_since) <= 7 * 24 * 3600 * 1000 ? plan : 'free';
  }
  return 'free';
}

export function limitOf(hid: string, name: string): number {
  return LIMITS[effectivePlan(hid)][name] ?? INF;
}

hooks.checkLimit = (ctx: Ctx, name: string, current: number) => {
  const max = limitOf(ctx.hid, name);
  if (current >= max) throw new ApiError('PLAN_LIMIT', `plan limit reached: ${name}`, { limit: name, max });
};

export function monthUtc(): string {
  return new Date(now()).toISOString().slice(0, 7);
}

export function assistantUsage(hid: string): number {
  return get<{ count: number }>('SELECT count FROM assistant_usage WHERE hid = ? AND month = ?', hid, monthUtc())?.count ?? 0;
}

export function checkAssistantAllowed(hid: string): void {
  const plan = effectivePlan(hid);
  if (plan === 'free') throw new ApiError('PLAN_REQUIRED', 'assistant requires a paid plan', { limit: 'assistantMessages' });
  const max = LIMITS[plan].assistantMessages;
  if (assistantUsage(hid) >= max) throw new ApiError('PLAN_LIMIT', 'assistant message limit reached', { limit: 'assistantMessages', max });
}

export function countAssistantMessage(hid: string): void {
  run('INSERT INTO assistant_usage (hid, month, count) VALUES (?, ?, 1) ON CONFLICT(hid, month) DO UPDATE SET count = count + 1', hid, monthUtc());
}

const lim = (v: number) => (v === INF ? null : v);

export function billingJson(hid: string): any {
  const s = subOf(hid);
  const plan = effectivePlan(hid);
  const L = LIMITS[plan];
  return {
    plan,
    status: s?.status ?? 'none',
    currentPeriodEnd: s?.period_end ?? null,
    cancelAtPeriodEnd: !!s?.cancel_at_end,
    subscriptionId: s?.sub_id ?? null,
    usage: {
      members: get<{ c: number }>('SELECT COUNT(*) c FROM members WHERE hid = ?', hid)!.c,
      accounts: countLive(hid, 'account'),
      recurring: countLive(hid, 'recurring'),
      assistantMessages: assistantUsage(hid),
    },
    limits: {
      members: lim(L.members),
      accounts: lim(L.accounts),
      recurring: lim(L.recurring),
      assistantMessages: plan === 'free' ? 0 : lim(L.assistantMessages),
      importRows: lim(L.importRows),
    },
  };
}

// ---------- PayBill client ----------
async function paybill(method: string, path: string, body: unknown, idemKey?: string): Promise<any> {
  const base = (process.env.PAYBILL_URL ?? '').replace(/\/$/, '');
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${process.env.PAYBILL_KEY ?? ''}`,
        'Content-Type': 'application/json',
      };
      if (idemKey) headers['Idempotency-Key'] = idemKey;
      const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10000) });
      if (r.status >= 500) {
        lastErr = new Error(`paybill ${r.status}`);
        await new Promise((res) => setTimeout(res, 100 * (attempt + 1)));
        continue;
      }
      const txt = await r.text();
      const json = txt ? JSON.parse(txt) : null;
      if (r.status >= 400) throw new ApiError('BANK_ERROR', `paybill error ${r.status}`, undefined, 502);
      return json;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      lastErr = e;
      await new Promise((res) => setTimeout(res, 100 * (attempt + 1)));
    }
  }
  throw new ApiError('PAYBILL_UNAVAILABLE', String((lastErr as any)?.message ?? 'paybill unavailable'), undefined, 502);
}

/** apply a subscription object respecting versions; returns true if changed */
export function applySubscription(hid: string, sub: any): boolean {
  if (!isObj(sub)) return false;
  const cur = subOf(hid);
  const version = Number(sub.version ?? 0);
  if (cur && cur.sub_id === sub.id && cur.version !== null && version <= cur.version) return false;
  if (cur && cur.sub_id && cur.sub_id !== sub.id && cur.version !== null && version <= cur.version && cur.status !== 'canceled') return false;
  const ctx = systemCtx(hid, 'billing');
  const beforePlan = effectivePlan(hid);
  const before = cur && cur.sub_id ? subJson(cur) : null;
  run(
    `INSERT INTO subs (hid, customer_id, sub_id, plan, status, period_end, cancel_at_end, past_due_since, version, data) VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(hid) DO UPDATE SET customer_id = COALESCE(excluded.customer_id, subs.customer_id), sub_id = excluded.sub_id, plan = excluded.plan, status = excluded.status,
     period_end = excluded.period_end, cancel_at_end = excluded.cancel_at_end, past_due_since = excluded.past_due_since, version = excluded.version, data = excluded.data`,
    hid, sub.customer ?? null, sub.id ?? null, sub.plan ?? null, sub.status ?? null, sub.currentPeriodEnd ?? null, sub.cancelAtPeriodEnd ? 1 : 0,
    sub.pastDueSince ?? null, version, JSON.stringify(sub),
  );
  const after = subJson(subOf(hid)!);
  audit(ctx, 'subscription', String(sub.id ?? hid), before ? 'update' : 'create', before, after, null);
  run('INSERT INTO bus (hid, kind, data, created) VALUES (?, ?, ?, ?)', hid, 'billing', '', Date.now());
  const afterPlan = effectivePlan(hid);
  if (afterPlan !== beforePlan) events.emit(ctx, 'billing.plan_changed', { from: beforePlan, to: afterPlan });
  return true;
}

function subJson(s: SubRow): any {
  return { id: s.sub_id, plan: s.plan, status: s.status, currentPeriodEnd: s.period_end, cancelAtPeriodEnd: !!s.cancel_at_end, pastDueSince: s.past_due_since, version: s.version };
}

route('GET', '/api/households/:hid/billing', async (req) => {
  const hid = req.params.hid;
  readTx(() => loadCtx(hid, req.userId));
  if (req.query.get('refresh') === 'true') {
    const s = readTx(() => subOf(hid));
    if (s?.sub_id) {
      const sub = await paybill('GET', `/v1/subscriptions/${encodeURIComponent(s.sub_id)}`, undefined);
      writeTx(() => applySubscription(hid, sub));
    }
  }
  return readTx(() => billingJson(hid));
}, { mode: 'async' });

route('POST', '/api/households/:hid/billing/checkout', async (req) => {
  const hid = req.params.hid;
  const b = req.body;
  const owner = readTx(() => {
    const ctx = loadCtx(hid, req.userId);
    requireOwner(ctx);
    return get<{ email: string }>('SELECT email FROM users WHERE id = ?', req.userId)!.email;
  });
  if (!isObj(b)) validation('body required');
  if (b.plan !== 'plus' && b.plan !== 'family') validation('plan must be plus or family');
  if (typeof b.successUrl !== 'string' || typeof b.cancelUrl !== 'string') validation('successUrl and cancelUrl required');
  let customer = readTx(() => subOf(hid)?.customer_id ?? null);
  if (!customer) {
    const c = await paybill('POST', '/v1/customers', { email: owner, reference: hid }, `customer-${hid}`);
    customer = c.id as string;
    writeTx(() => {
      const cur = subOf(hid);
      if (cur?.customer_id) customer = cur.customer_id;
      else if (cur) run('UPDATE subs SET customer_id = ? WHERE hid = ?', customer, hid);
      else run('INSERT INTO subs (hid, customer_id) VALUES (?, ?)', hid, customer);
    });
  }
  const co = await paybill('POST', '/v1/checkout', { customer, plan: b.plan, successUrl: b.successUrl, cancelUrl: b.cancelUrl, reference: hid }, `checkout-${uuid()}`);
  return { url: co.url };
}, { mode: 'async' });

route('POST', '/api/households/:hid/billing/cancel', async (req) => {
  const hid = req.params.hid;
  const s = readTx(() => {
    const ctx = loadCtx(hid, req.userId);
    requireOwner(ctx);
    return subOf(hid);
  });
  const b = req.body;
  if (!isObj(b) || typeof b.atPeriodEnd !== 'boolean') validation('atPeriodEnd must be boolean');
  if (!s?.sub_id) fail('NOT_FOUND', 'no subscription');
  const sub = await paybill('POST', `/v1/subscriptions/${encodeURIComponent(s.sub_id)}/cancel`, { atPeriodEnd: b.atPeriodEnd }, `cancel-${uuid()}`);
  writeTx(() => applySubscription(hid, sub));
  return readTx(() => billingJson(hid));
}, { mode: 'async' });

export async function cancelSubscriptionNow(hid: string): Promise<void> {
  const s = readTx(() => subOf(hid));
  if (!s?.sub_id || s.status === 'canceled') return;
  try {
    await paybill('POST', `/v1/subscriptions/${encodeURIComponent(s.sub_id)}/cancel`, { atPeriodEnd: false }, `cancel-del-${hid}`);
  } catch {}
}

route('POST', '/api/billing/webhook', (req) => {
  const sigHeader = String(req.headers['paybill-signature'] ?? '');
  const secret = process.env.PAYBILL_WEBHOOK_SECRET ?? '';
  const parts = Object.fromEntries(sigHeader.split(',').map((p) => {
    const i = p.indexOf('=');
    return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
  }));
  const t = Number(parts.t);
  const v1 = parts.v1 ?? '';
  if (!parts.t || !Number.isFinite(t) || !/^[0-9a-f]+$/i.test(v1)) fail('BAD_SIGNATURE', 'bad signature');
  if (Math.abs(now() / 1000 - t) > 300) fail('BAD_SIGNATURE', 'timestamp out of tolerance');
  const expected = createHmac('sha256', secret).update(`${parts.t}.`).update(req.rawBody).digest();
  const given = Buffer.from(v1, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) fail('BAD_SIGNATURE', 'bad signature');
  let ev: any;
  try {
    ev = JSON.parse(req.rawBody.toString('utf8'));
  } catch {
    validation('invalid JSON');
  }
  if (!isObj(ev) || typeof ev.id !== 'string') return { ok: true };
  if (get('SELECT 1 FROM paybill_events WHERE id = ?', ev.id)) return { ok: true };
  run('INSERT INTO paybill_events (id) VALUES (?)', ev.id);
  if (!['subscription.created', 'subscription.updated', 'subscription.deleted'].includes(ev.type)) return { ok: true };
  const sub = ev.data?.subscription;
  if (!isObj(sub) || typeof sub.reference !== 'string') return { ok: true };
  const h = get('SELECT id FROM households WHERE id = ?', sub.reference);
  if (!h) return { ok: true };
  const s2 = ev.type === 'subscription.deleted' ? { ...sub, status: 'canceled' } : sub;
  applySubscription(sub.reference, s2);
  return res(200, { ok: true });
}, { auth: false, idempotency: false });

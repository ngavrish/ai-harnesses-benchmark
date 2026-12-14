import { createHmac, timingSafeEqual } from 'node:crypto';
import { App, Ctx, PLAN_LIMITS, effectivePlan, makeCtx, now, requireOwner, countEnt, audit, systemCtx } from './core.js';
import { route, H, hctx, Req } from './http.js';
import { fail, v, isObj, isStr, uuid, ApiError } from './util.js';
import { syncPlan } from './background.js';

/** POST/GET to an external JSON API with retries for 5xx / network errors. */
export async function callJson(url: string, opts: { method: string; headers: Record<string, string>; body?: unknown; idemKey?: string; attempts?: number }): Promise<{ status: number; body: any }> {
  const attempts = opts.attempts ?? 3;
  let last: { status: number; body: any } = { status: 0, body: null };
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        method: opts.method,
        headers: { 'Content-Type': 'application/json', ...opts.headers, ...(opts.idemKey ? { 'Idempotency-Key': opts.idemKey } : {}) },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: AbortSignal.timeout(10000),
      });
      const text = await res.text();
      let body: any = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch {
        body = text;
      }
      last = { status: res.status, body };
      if (res.status < 500) return last;
    } catch {
      last = { status: 0, body: null };
    }
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 100 * (i + 1)));
  }
  return last;
}

const pb = (app: App, path: string, method: string, body?: unknown, idemKey?: string) => {
  if (!app.cfg.paybillUrl) fail('BANK_ERROR', 'PayBill is not configured');
  return callJson(app.cfg.paybillUrl!.replace(/\/$/, '') + path, { method, headers: { Authorization: `Bearer ${app.cfg.paybillKey ?? ''}` }, body, idemKey });
};
const providerError = (): never => {
  throw new ApiError('PROVIDER_ERROR', 'payment provider unavailable', {}, 502);
};

/** Apply subscription state if newer. Must run inside write tx. Returns true when applied. */
export function applySubscription(app: App, sub: any): boolean {
  if (!isObj(sub) || !isStr(sub.id) || !isStr(sub.reference)) return false;
  const hh = app.db.get<any>('SELECT id, sub FROM households WHERE id=?', sub.reference);
  if (!hh) return false;
  const known = app.db.get<{ version: number }>('SELECT version FROM subs WHERE id=?', sub.id);
  const ver = Number(sub.version ?? 0);
  if (known && ver <= known.version) return false;
  app.db.run('INSERT INTO subs(id,hid,version,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version, data=excluded.data', sub.id, hh.id, ver, JSON.stringify(sub));
  const before = hh.sub ? JSON.parse(hh.sub) : null;
  const state = { id: sub.id, customer: sub.customer, plan: sub.plan, status: sub.status, currentPeriodEnd: sub.currentPeriodEnd ?? null, cancelAtPeriodEnd: !!sub.cancelAtPeriodEnd, pastDueSince: sub.pastDueSince ?? null, version: ver };
  app.db.run('UPDATE households SET sub=?, billing_ver=billing_ver+1 WHERE id=?', JSON.stringify(state), hh.id);
  const ctx = makeCtx(app, hh.id, 'system', 'billing');
  audit(ctx, 'subscription', sub.id, before ? 'update' : 'create', before, state);
  syncPlan(app, hh.id);
  return true;
}

export function usageMonth(app: App): string {
  return new Date(now(app)).toISOString().slice(0, 7);
}
export function billingOut(ctx: Ctx): any {
  const h = ctx.db.get<any>('SELECT sub FROM households WHERE id=?', ctx.hh.id);
  const sub = h.sub ? JSON.parse(h.sub) : null;
  const planName = effectivePlan(ctx.app, h);
  const lim = PLAN_LIMITS[planName];
  const members = ctx.db.get<{ c: number }>('SELECT COUNT(*) c FROM members WHERE hid=?', ctx.hh.id)!.c;
  const msgs = ctx.db.get<{ n: number }>('SELECT n FROM usage WHERE hid=? AND month=?', ctx.hh.id, usageMonth(ctx.app))?.n ?? 0;
  return {
    plan: planName,
    status: sub ? sub.status : 'none',
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
    subscriptionId: sub?.id ?? null,
    usage: { members, accounts: countEnt(ctx, 'account'), recurring: countEnt(ctx, 'recurring'), assistantMessages: msgs },
    limits: { members: lim.members, accounts: lim.accounts, recurring: lim.recurring, assistantMessages: planName === 'free' ? 0 : lim.assistantMessages, importRows: lim.importRows },
  };
}

route('GET', H + '/billing', async (r: Req) => {
  const ctx = r.app.db.read(() => hctx(r));
  const sub = ctx.hh.sub ? JSON.parse(ctx.hh.sub) : null;
  if (r.query.refresh === 'true' && sub?.id) {
    const res = await pb(r.app, `/v1/subscriptions/${encodeURIComponent(sub.id)}`, 'GET');
    if (res.status === 200 && isObj(res.body)) r.app.db.write(() => applySubscription(r.app, { reference: ctx.hh.id, ...res.body }));
    else if (res.status >= 500 || res.status === 0) providerError();
  }
  return r.app.db.read(() => billingOut(hctx(r)));
}, { async: true });

route('POST', H + '/billing/checkout', async (r: Req) => {
  const ctx = r.app.db.read(() => hctx(r));
  requireOwner(ctx);
  const b = r.body;
  if (!isObj(b) || (b.plan !== 'plus' && b.plan !== 'family')) v('plan must be plus or family');
  if (!isStr(b.successUrl) || !isStr(b.cancelUrl)) v('successUrl and cancelUrl required');
  let customer = r.app.db.get<{ customer: string | null }>('SELECT customer FROM households WHERE id=?', ctx.hh.id)!.customer;
  if (!customer) {
    const owner = r.app.db.get<{ email: string }>('SELECT email FROM users WHERE id=?', r.uid)!;
    const res = await pb(r.app, '/v1/customers', 'POST', { email: owner.email, reference: ctx.hh.id }, `customer-${ctx.hh.id}`);
    if (res.status !== 200 && res.status !== 201) providerError();
    customer = r.app.db.write(() => {
      const cur = r.app.db.get<{ customer: string | null }>('SELECT customer FROM households WHERE id=?', ctx.hh.id)!.customer;
      if (cur) return cur;
      r.app.db.run('UPDATE households SET customer=? WHERE id=?', res.body.id, ctx.hh.id);
      return res.body.id as string;
    });
  }
  const res = await pb(r.app, '/v1/checkout', 'POST', { customer, plan: b.plan, successUrl: b.successUrl, cancelUrl: b.cancelUrl, reference: ctx.hh.id }, `checkout-${uuid()}`);
  if (res.status !== 200 && res.status !== 201) providerError();
  return { url: res.body.url };
}, { async: true });

route('POST', H + '/billing/cancel', async (r: Req) => {
  const ctx = r.app.db.read(() => hctx(r));
  requireOwner(ctx);
  const b = r.body;
  if (!isObj(b) || typeof b.atPeriodEnd !== 'boolean') v('atPeriodEnd must be boolean');
  const sub = ctx.hh.sub ? JSON.parse(ctx.hh.sub) : null;
  if (!sub) fail('NOT_FOUND', 'no subscription');
  const res = await pb(r.app, `/v1/subscriptions/${encodeURIComponent(sub.id)}/cancel`, 'POST', { atPeriodEnd: b.atPeriodEnd }, `cancel-${sub.id}-${b.atPeriodEnd}-${sub.version}`);
  if (res.status !== 200 || !isObj(res.body)) providerError();
  r.app.db.write(() => applySubscription(r.app, { reference: ctx.hh.id, ...res.body }));
  return r.app.db.read(() => billingOut(hctx(r)));
}, { async: true });

export async function cancelSubscriptionNow(app: App, sub: any): Promise<void> {
  if (!app.cfg.paybillUrl) return;
  await pb(app, `/v1/subscriptions/${encodeURIComponent(sub.id)}/cancel`, 'POST', { atPeriodEnd: false }, `cancel-${sub.id}-now`).catch(() => undefined);
}

route('POST', '/api/billing/webhook', (r: Req) => {
  const secret = r.app.cfg.paybillSecret ?? '';
  const sigH = String(r.headers['paybill-signature'] ?? '');
  const parts = Object.fromEntries(sigH.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  const expected = createHmac('sha256', secret).update(`${parts.t}.${r.raw.toString('utf8')}`).digest('hex');
  const given = Buffer.from(parts.v1 ?? '', 'utf8');
  const ok = parts.t && Number.isFinite(t) && given.length === expected.length && timingSafeEqual(given, Buffer.from(expected)) && Math.abs(now(r.app) / 1000 - t) <= 300;
  if (!ok) fail('BAD_SIGNATURE', 'bad signature');
  let ev: any;
  try {
    ev = JSON.parse(r.raw.toString('utf8'));
  } catch {
    v('invalid JSON');
  }
  if (!isObj(ev) || !isStr(ev.id)) return { received: true };
  if (r.app.db.get('SELECT 1 FROM webhook_events WHERE id=?', ev.id)) return { received: true, duplicate: true };
  r.app.db.run('INSERT INTO webhook_events(id, at) VALUES(?,?)', ev.id, now(r.app));
  if (['subscription.created', 'subscription.updated', 'subscription.deleted'].includes(ev.type)) {
    const sub = ev.data?.subscription;
    if (isObj(sub)) {
      const s = ev.type === 'subscription.deleted' ? { ...sub, status: 'canceled' } : sub;
      applySubscription(r.app, s);
    }
  }
  return { received: true };
}, { auth: false, raw: true, noIdem: true });

export { systemCtx };

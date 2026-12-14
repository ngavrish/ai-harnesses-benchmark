import crypto from 'node:crypto';
import type { App } from '../../app.js';
import { hidTables, q, schemaHooks, writeTx } from '../../db.js';
import { ApiError, STATUS, validation } from '../../errors.js';
import { importRowsHooks, memberAddHooks, workers, writeGuards, type ReadCtx } from '../../core/registry.js';
import { isObj, requireObj } from '../../core/validate.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { acquireLease } from '../../workers/lease.js';
import type { ServerModule } from '../index.js';
import { assertLimit, LIMITS, requirePlan } from './limits.js';
import {
  applySubscription,
  cancelSubscription,
  ensureCustomer,
  paybill,
  PayBillError,
  refreshSubscription,
  syncEffectivePlan,
} from './paybill.js';
import { BILLING_SCHEMA, getBilling, planOf, type Plan } from './state.js';

const SIG_TOLERANCE_S = 300;

function countEnt(c: ReadCtx, type: string): number {
  return (q(c.db, 'SELECT COUNT(*) AS n FROM ent WHERE hid = ? AND type = ? AND deleted = 0').get(c.hid, type) as { n: number }).n;
}

function memberCount(c: ReadCtx): number {
  return (q(c.db, 'SELECT COUNT(*) AS n FROM members WHERE hid = ?').get(c.hid) as { n: number }).n;
}

/** Assistant messages used in the current UTC month (table owned by the assistant module). */
export function assistantUsage(c: ReadCtx): number {
  const month = c.now.toISOString().slice(0, 7);
  const r = q(c.db, 'SELECT n FROM asst_usage WHERE hid = ? AND month = ?').get(c.hid, month) as { n: number } | undefined;
  return r?.n ?? 0;
}

function limitView(plan: Plan, key: string): number | null {
  const v = LIMITS[key][plan];
  return v === 'required' ? 0 : v;
}

export function billingView(c: ReadCtx): Record<string, unknown> {
  const row = getBilling(c.db, c.hid);
  const plan = planOf(row, c.now);
  const hasSub = !!row?.sub_id;
  return {
    plan,
    status: hasSub ? row!.status : 'none',
    currentPeriodEnd: hasSub ? row!.current_period_end : null,
    cancelAtPeriodEnd: hasSub ? !!row!.cancel_at_period_end : false,
    subscriptionId: hasSub ? row!.sub_id : null,
    usage: {
      members: memberCount(c),
      accounts: countEnt(c, 'account'),
      recurring: countEnt(c, 'recurring'),
      assistantMessages: assistantUsage(c),
    },
    limits: {
      members: limitView(plan, 'members'),
      accounts: limitView(plan, 'accounts'),
      recurring: limitView(plan, 'recurring'),
      assistantMessages: limitView(plan, 'assistantMessages'),
      importRows: limitView(plan, 'importRows'),
    },
  };
}

function verifySignature(app: App, header: string | undefined, raw: Buffer): boolean {
  const secret = app.config.env.PAYBILL_WEBHOOK_SECRET ?? '';
  if (!header || !secret) return false;
  let t: string | null = null;
  const v1: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') v1.push(v.toLowerCase());
  }
  if (!t || !/^\d+$/.test(t) || v1.length === 0) return false;
  const nowS = app.clock.now().getTime() / 1000;
  if (Math.abs(nowS - Number(t)) > SIG_TOLERANCE_S) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.`).update(raw).digest();
  return v1.some((h) => {
    if (!/^[0-9a-f]+$/.test(h) || h.length !== expected.length * 2) return false;
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), expected);
  });
}

function ownerEmail(app: App, hid: string): string {
  const r = q(app.db, "SELECT u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.hid = ? AND m.role = 'owner'").get(hid) as
    | { email: string }
    | undefined;
  return r?.email ?? '';
}

function reqUrl(v: unknown, field: string): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 2000) throw validation(`${field} must be a URL`);
  return v;
}

/** Time-based plan transitions (grace expiry, period end) → billing.plan_changed. */
function planWorker(app: App): void {
  if (!acquireLease(app, 'billing-plan', 3000)) return;
  const now = app.clock.now();
  const rows = q(app.db, 'SELECT * FROM billing WHERE sub_id IS NOT NULL').all() as any[];
  for (const r of rows) {
    if (planOf(r, now) === r.eff_plan) continue;
    try {
      writeTx(app.db, () => syncEffectivePlan(app, r.hid));
    } catch (e) {
      console.error('billing plan sync failed', e);
    }
  }
}

export const billingModule: ServerModule = {
  name: 'billing',
  init() {
    schemaHooks.push(...BILLING_SCHEMA);
    hidTables.push('billing', 'billing_subs');
    STATUS.BILLING_UNAVAILABLE = 503;
    writeGuards.push((c, type, before, after) => {
      if (before !== null || after === null) return;
      if (type === 'account') assertLimit(c, 'accounts', countEnt(c, 'account'));
      else if (type === 'recurring') assertLimit(c, 'recurring', countEnt(c, 'recurring'));
      else if (type === 'rule') assertLimit(c, 'rules', countEnt(c, 'rule'));
      else if (type === 'trade') requirePlan(c, ['family']);
    });
    memberAddHooks.push((c) => assertLimit(c, 'members', memberCount(c)));
    importRowsHooks.push((c, rows) => assertLimit(c, 'importRows', 0, rows));
    workers.push({ name: 'billing-plan', intervalMs: 1000, run: planWorker });
  },
  register(r: Router, app: App) {
    const H = '/api/households/:hid';
    r.get(`${H}/billing`, async (ctx: Ctx) => {
      if (ctx.query.refresh === 'true') await refreshSubscription(app, ctx.hid);
      const c = ctx.rc();
      const row = getBilling(c.db, c.hid);
      if (row && planOf(row, c.now) !== row.eff_plan) writeTx(app.db, () => syncEffectivePlan(app, c.hid));
      return billingView(c);
    });

    r.post(
      `${H}/billing/checkout`,
      async (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (b.plan !== 'plus' && b.plan !== 'family') throw validation('plan must be plus or family');
        const successUrl = reqUrl(b.successUrl, 'successUrl');
        const cancelUrl = reqUrl(b.cancelUrl, 'cancelUrl');
        const hid = ctx.hid;
        let out: any;
        try {
          const customer = await ensureCustomer(app, hid, ownerEmail(app, hid));
          out = await paybill(app, 'POST', '/v1/checkout', { customer, plan: b.plan, successUrl, cancelUrl, reference: hid }, `checkout-${crypto.randomUUID()}`);
        } catch (e) {
          if (e instanceof PayBillError) throw new ApiError('BILLING_UNAVAILABLE', `PayBill error ${e.status}`);
          throw e;
        }
        if (!isObj(out) || typeof out.url !== 'string') throw new ApiError('BILLING_UNAVAILABLE', 'bad PayBill response');
        return { url: out.url };
      },
      { minRole: 'owner' },
    );

    r.post(
      `${H}/billing/cancel`,
      async (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        if (typeof b.atPeriodEnd !== 'boolean') throw validation('atPeriodEnd must be a boolean');
        const row = getBilling(app.db, ctx.hid);
        if (!row?.sub_id || row.status === 'canceled') throw new ApiError('NOT_FOUND', 'no subscription');
        try {
          await cancelSubscription(app, ctx.hid, b.atPeriodEnd);
        } catch (e) {
          if (e instanceof PayBillError) {
            if (e.status === 404) throw new ApiError('NOT_FOUND', 'no subscription');
            throw new ApiError('BILLING_UNAVAILABLE', `PayBill error ${e.status}`);
          }
          throw e;
        }
        return billingView(ctx.rc());
      },
      { minRole: 'owner' },
    );

    r.post(
      '/api/billing/webhook',
      (ctx: Ctx) => {
        if (!verifySignature(app, ctx.header('paybill-signature'), ctx.rawBody)) throw new ApiError('BAD_SIGNATURE', 'bad signature');
        let ev: any;
        try {
          ev = JSON.parse(ctx.rawBody.toString('utf8'));
        } catch {
          throw validation('invalid JSON');
        }
        if (!isObj(ev) || typeof ev.id !== 'string') throw validation('invalid event');
        const known = ['subscription.created', 'subscription.updated', 'subscription.deleted'];
        if (!known.includes(ev.type)) return { received: true };
        const seen = writeTx(app.db, () => {
          if (q(app.db, 'SELECT 1 AS x FROM billing_events WHERE id = ?').get(ev.id)) return true;
          q(app.db, 'INSERT INTO billing_events(id, at) VALUES (?, ?)').run(ev.id, Date.now());
          applySubscription(app, ev.data?.subscription, ev.type === 'subscription.deleted');
          return false;
        });
        return { received: true, duplicate: seen };
      },
      { auth: false, rateLimit: false, idempotency: false, household: false, maxBody: 1024 * 1024 },
    );
  },
};

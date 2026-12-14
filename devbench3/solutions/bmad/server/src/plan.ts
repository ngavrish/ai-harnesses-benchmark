import { db, registerSchema } from './db.js';
import { now } from './clock.js';
import { ApiError } from './lib/errors.js';
import type { Ctx } from './context.js';

export type Plan = 'free' | 'plus' | 'family';

export const LIMITS: Record<Plan, Record<string, number | null>> = {
  free: { members: 2, accounts: 5, recurring: 2, importRows: 500, assistantMessages: 0, rules: 3, bankLinks: 1, webhooks: 5 },
  plus: { members: 5, accounts: null, recurring: null, importRows: 10000, assistantMessages: 50, rules: null, bankLinks: null, webhooks: 5 },
  family: { members: 10, accounts: null, recurring: null, importRows: 10000, assistantMessages: 500, rules: null, bankLinks: null, webhooks: 5 },
};

export interface Subscription {
  id: string;
  customer: string;
  plan: Plan;
  status: 'active' | 'past_due' | 'canceled';
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  pastDueSince: string | null;
  reference: string;
  version: number;
}

export function getSubscription(hid: string): Subscription | null {
  const r = db().get<{ v: string }>("SELECT v FROM kv WHERE hid = ? AND k = 'subscription'", hid);
  return r ? (JSON.parse(r.v) as Subscription) : null;
}

export function planFromSub(sub: Subscription | null, at = now()): Plan {
  if (!sub) return 'free';
  if (sub.status === 'canceled') return 'free';
  if (sub.cancelAtPeriodEnd && Date.parse(sub.currentPeriodEnd) <= at) return 'free';
  if (sub.status === 'active') return validPlan(sub.plan);
  if (sub.status === 'past_due') {
    const since = sub.pastDueSince ? Date.parse(sub.pastDueSince) : at;
    return at - since <= 7 * 86400000 ? validPlan(sub.plan) : 'free';
  }
  return 'free';
}

function validPlan(p: string): Plan {
  return p === 'plus' || p === 'family' ? p : 'free';
}

export function effectivePlan(hid: string): Plan {
  return planFromSub(getSubscription(hid));
}

export function limitOf(hid: string, name: string): number | null {
  return LIMITS[effectivePlan(hid)][name] ?? null;
}

/** throws PLAN_LIMIT when creating one more would exceed */
export function checkLimit(ctx: Ctx, name: string, currentCount: number, adding = 1): void {
  const max = limitOf(ctx.hid, name);
  if (max === null) return;
  if (currentCount + adding > max) throw new ApiError('PLAN_LIMIT', `plan limit ${name} reached`, { limit: name, max });
}

export function requirePlan(ctx: Ctx, plans: Plan[], what = 'plan'): void {
  const p = effectivePlan(ctx.hid);
  if (!plans.includes(p)) throw new ApiError('PLAN_REQUIRED', `${what} requires ${plans.join('/')}`, { limit: what });
}

registerSchema('CREATE TABLE IF NOT EXISTS assistant_usage (hid TEXT NOT NULL, month TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (hid, month));');

function utcMonth(): string {
  return new Date(now()).toISOString().slice(0, 7);
}

/** assistant messages used this UTC month */
export function assistantUsage(hid: string): number {
  return db().get<{ count: number }>('SELECT count FROM assistant_usage WHERE hid = ? AND month = ?', hid, utcMonth())?.count ?? 0;
}

/** count one successful assistant message (inside a write transaction) */
export function incAssistantUsage(hid: string): void {
  db().run(
    'INSERT INTO assistant_usage (hid, month, count) VALUES (?, ?, 1) ON CONFLICT(hid, month) DO UPDATE SET count = count + 1',
    hid, utcMonth(),
  );
}

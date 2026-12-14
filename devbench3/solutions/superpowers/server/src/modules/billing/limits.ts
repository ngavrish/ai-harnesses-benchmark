import { ApiError } from '../../errors.js';
import type { ReadCtx } from '../../core/registry.js';
import { getBilling, planOf, type Plan } from './state.js';

/** Plan limits (null = unlimited; 'required' = feature unavailable on that plan → PLAN_REQUIRED). */
export const LIMITS: Record<string, Record<Plan, number | null | 'required'>> = {
  members: { free: 2, plus: 5, family: 10 },
  accounts: { free: 5, plus: null, family: null },
  recurring: { free: 2, plus: null, family: null },
  importRows: { free: 500, plus: 10000, family: 10000 },
  assistantMessages: { free: 'required', plus: 50, family: 500 },
  rules: { free: 3, plus: null, family: null },
  webhooks: { free: 'required', plus: 5, family: 5 },
  bankLinks: { free: 1, plus: null, family: null },
};

/** Effective plan of the context household at c.now (BILLING.md §2). */
export function effectivePlan(c: ReadCtx): Plan {
  return planOf(getBilling(c.db, c.hid), c.now);
}

/** Max for a limit on the current plan (null = unlimited). Throws PLAN_REQUIRED if the feature is unavailable. */
export function limitMax(c: ReadCtx, limit: string): number | null {
  const v = LIMITS[limit]?.[effectivePlan(c)];
  if (v === undefined) return null;
  if (v === 'required') throw new ApiError('PLAN_REQUIRED', `${limit} requires a paid plan`, { limit });
  return v;
}

/**
 * Throws PLAN_LIMIT {limit, max} if creating `adding` more items on top of `currentCount` existing ones exceeds the plan
 * limit (e.g. assertLimit(c, 'bankLinks', linkedNow) before linking one more). PLAN_REQUIRED if unavailable on the plan.
 */
export function assertLimit(c: ReadCtx, limit: string, currentCount: number, adding = 1): void {
  const max = limitMax(c, limit);
  if (max !== null && currentCount + adding > max) throw new ApiError('PLAN_LIMIT', `plan limit ${limit} reached`, { limit, max });
}

/** Throws PLAN_REQUIRED unless the effective plan is one of `plans`. */
export function requirePlan(c: ReadCtx, plans: string[]): void {
  const p = effectivePlan(c);
  if (!plans.includes(p)) throw new ApiError('PLAN_REQUIRED', `requires plan ${plans.join('|')}`, { plan: p });
}

import type { Ctx } from '../core/ctx.js';
import { lastDayOfMonth } from '../core/dates.js';
import { ApiError } from '../core/errors.js';
import { getLive } from '../store/store.js';

export function closedEnd(ctx: Ctx): string | null {
  return ctx.h.closed_through ? lastDayOfMonth(ctx.h.closed_through) : null;
}
export function isClosedDate(ctx: Ctx, date: string | null | undefined): boolean {
  const e = closedEnd(ctx);
  return !!(e && date && date <= e);
}
export function isClosedMonth(ctx: Ctx, month: string): boolean {
  return !!(ctx.h.closed_through && month <= ctx.h.closed_through);
}
export function assertOpenDate(ctx: Ctx, ...dates: Array<string | null | undefined>): void {
  for (const d of dates) if (isClosedDate(ctx, d)) throw new ApiError('PERIOD_CLOSED', 'period is closed');
}
export function reconciledThrough(ctx: Ctx, accountId: string | null | undefined): string | null {
  if (!accountId) return null;
  return getLive(ctx.hid, 'account', accountId)?.reconciledThrough ?? null;
}
export function isReconciledOn(ctx: Ctx, accountId: string | null | undefined, date: string): boolean {
  const r = reconciledThrough(ctx, accountId);
  return !!(r && date <= r);
}
export function txReconciled(ctx: Ctx, tx: any): boolean {
  return isReconciledOn(ctx, tx.accountId, tx.date) || (!!tx.toAccountId && isReconciledOn(ctx, tx.toAccountId, tx.date));
}

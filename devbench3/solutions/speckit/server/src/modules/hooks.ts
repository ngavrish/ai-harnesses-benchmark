import type { Ctx } from '../core/ctx.js';

/** outgoing domain events (implemented by webhooks module) */
export const events = {
  emit: (_ctx: Ctx, _type: string, _data: unknown): void => {},
};

/** networth contributions per month-end date, in base currency (exact numbers) */
export type NetworthExtra = (ctx: Ctx, dates: string[], visibleAccounts: any[]) => Map<string, number> | null;
export const networthExtras: NetworthExtra[] = [];

/** extra sections of GET H/backup and POST /api/households/restore (ACCOUNT.md §4).
 * dump returns JSON-serializable data; on restore, all old entity ids inside the whole backup
 * have already been replaced by new ids (string remap), so restore just inserts. */
export interface BackupPart {
  key: string;
  dump(ctx: Ctx): unknown;
  restore(ctx: Ctx, data: any): void;
}
export const backupParts: BackupPart[] = [];

/** cleanup when a household is deleted entirely (ACCOUNT.md §3) */
export const householdDeleters: Array<(hid: string) => void> = [];

/** Per-account extra value in ACCOUNT currency (e.g. market value of holdings, INVEST.md §5), added to the
 * account balance before conversion. Returns a map keyed `${accountId}|${date}`; missing prices are
 * reported into `mp` (PRICE_MISSING is checked before RATE_MISSING). */
export type AccountValueExtra = (
  ctx: Ctx,
  dates: string[],
  accounts: any[],
  mp: { add(symbol: string, date: string): void },
) => Map<string, number>;
export const accountValueExtras: AccountValueExtra[] = [];

/** networth contributions (base currency) that may need exchange rates (assets, loans; ASSETS.md §4).
 * Missing rates are reported into `missing` (collected together with account rates). */
export type NetworthRateExtra = (
  ctx: Ctx,
  dates: string[],
  rate: (currency: string, date: string) => number | null,
  missing: { add(currency: string, date: string): void },
) => Map<string, number>;
export const networthRateExtras: NetworthRateExtra[] = [];

/** extra "entity is referenced" checks for DELETE H/entities/{id} (documents etc.) → IN_USE when true */
export const entityRefCheckers: Array<(ctx: Ctx, entityId: string) => boolean> = [];

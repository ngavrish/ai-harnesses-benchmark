import { ApiError } from './lib/errors.js';
import type { Ctx } from './context.js';
import type { Obj } from './lib/validate.js';

type InUseFn = (ctx: Ctx, id: string, data: Obj) => boolean;
const inUse = new Map<string, InUseFn[]>();

/** register an IN_USE check for deleting an entity of `type` */
export function addInUse(type: string, fn: InUseFn): void {
  let l = inUse.get(type);
  if (!l) inUse.set(type, (l = []));
  l.push(fn);
}

export function checkInUse(ctx: Ctx, type: string, id: string, data: Obj): void {
  for (const fn of inUse.get(type) ?? []) if (fn(ctx, id, data)) throw new ApiError('IN_USE', `${type} is in use`);
}

type GuardFn = (ctx: Ctx, prev: Obj | null, next: Obj | null) => void;
const guards = new Map<string, GuardFn[]>();

/** extra guard for writes of `type` (PERIOD_CLOSED, RECONCILED, IN_USE of paid bills...) */
export function addGuard(type: string, fn: GuardFn): void {
  let l = guards.get(type);
  if (!l) guards.set(type, (l = []));
  l.push(fn);
}

export function runGuards(ctx: Ctx, type: string, prev: Obj | null, next: Obj | null): void {
  for (const fn of guards.get(type) ?? []) fn(ctx, prev, next);
}

/** extra balance contributions (e.g. trades) for account up to asOf (inclusive) or all time when null */
type BalanceFn = (hid: string, accountId: string, asOf: string | null) => number;
const balanceFns: BalanceFn[] = [];
export function addBalanceContribution(fn: BalanceFn): void {
  balanceFns.push(fn);
}
export function extraBalance(hid: string, accountId: string, asOf: string | null): number {
  let s = 0;
  for (const f of balanceFns) s += f(hid, accountId, asOf);
  return s;
}

/** transaction-creation rule engine hook (RULES.md); returns transformed input */
type RulesFn = (ctx: Ctx, input: Obj) => Obj;
let rulesFn: RulesFn | null = null;
export function setRulesEngine(fn: RulesFn): void {
  rulesFn = fn;
}
export function applyRulesToInput(ctx: Ctx, input: Obj): Obj | null {
  return rulesFn ? rulesFn(ctx, input) : null;
}

/** networth contributions (assets, holdings, loans) per month end in base currency */
type NetworthFn = (ctx: Ctx, dates: string[]) => number[];
const networthFns: NetworthFn[] = [];
export function addNetworthContribution(fn: NetworthFn): void {
  networthFns.push(fn);
}
export function networthExtras(ctx: Ctx, dates: string[]): number[] {
  const out = dates.map(() => 0);
  for (const f of networthFns) {
    const v = f(ctx, dates);
    v.forEach((x, i) => (out[i] += x));
  }
  return out;
}

/** extra value of an account at date (account currency), e.g. market value of holdings; may throw PRICE_MISSING */
type AccountValueFn = (ctx: Ctx, accountId: string, date: string) => number;
const accountValueFns: AccountValueFn[] = [];
export function addAccountValue(fn: AccountValueFn): void {
  accountValueFns.push(fn);
}
export function accountExtraValue(ctx: Ctx, accountId: string, date: string): number {
  let s = 0;
  for (const f of accountValueFns) s += f(ctx, accountId, date);
  return s;
}

/** non-entity domain events (member.added, billing.plan_changed...) for outgoing webhooks */
type EventSink = (ctx: Ctx, type: string, data: Obj) => void;
let eventSink: EventSink | null = null;
export function setEventSink(fn: EventSink): void {
  eventSink = fn;
}
export function emitEvent(ctx: Ctx, type: string, data: Obj): void {
  eventSink?.(ctx, type, data);
}

/** non-entity data in backups (rates, prices, books...). Entities of the registry are handled generically. */
export interface BackupPart {
  key: string;
  export(ctx: Ctx): unknown;
  /** restore into new household (ctx); `map` translates old ids to new ids */
  import(ctx: Ctx, data: unknown, map: (id: string | null | undefined) => string | null): void;
}
const backupParts: BackupPart[] = [];
export function addBackupPart(p: BackupPart): void {
  backupParts.push(p);
}
export function getBackupParts(): BackupPart[] {
  return backupParts;
}

/** custom sync handling of an entity type (CHANGE4 §2: lease) — replaces the generic create/update/delete of POST H/sync */
export interface SyncHandler {
  /** apply one op (viewer/id presence already checked); returns {status, entity, ...} or throws ApiError */
  apply(ctx: Ctx, op: Obj): Obj;
  /** current state (as GET) of the entity visible to ctx, or null — used as `entity` of rejected results */
  current(ctx: Ctx, id: unknown): Obj | null;
}
const syncHandlers = new Map<string, SyncHandler>();
export function setSyncHandler(type: string, h: SyncHandler): void {
  syncHandlers.set(type, h);
}
export function syncHandler(type: unknown): SyncHandler | undefined {
  return typeof type === 'string' ? syncHandlers.get(type) : undefined;
}

/** custom snapshot list (GET H/snapshot): replaces the generic hist-based list under `key` */
export type SnapshotPart = (ctx: Ctx, seq: number) => unknown;
const snapshotParts = new Map<string, SnapshotPart>();
export function addSnapshotPart(key: string, fn: SnapshotPart): void {
  snapshotParts.set(key, fn);
}
export function getSnapshotParts(): Map<string, SnapshotPart> {
  return snapshotParts;
}

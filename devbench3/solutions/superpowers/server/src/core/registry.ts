import type { Db } from '../db.js';
import type { App } from '../app.js';
import type { RateBook } from './rates.js';

export type Role = 'owner' | 'editor' | 'viewer';
export type AuditSource =
  | 'rest' | 'sync' | 'import' | 'recurring' | 'scheduler' | 'assistant' | 'rules' | 'bank' | 'undo' | 'billing' | 'members'
  | (string & {});

export interface HouseholdRow {
  id: string;
  name: string;
  base_currency: string;
  timezone: string;
  auto_recurring: number;
  closed_through: string | null;
  seq: number;
  billing_rev: number;
  audit_n: number;
  audit_hash: string;
  last_auto_run: string | null;
  created_at: string;
}

export interface MemberRow {
  ord: number;
  hid: string;
  user_id: string;
  role: Role;
  /** JSON text: '"all"' or '["id",...]' */
  accounts: string;
  /** JSON text: '"all"' or '["id",...]' */
  entities: string;
}

/** Context for reads. `member` is undefined for system reads (no access restrictions). */
export interface ReadCtx {
  app: App;
  db: Db;
  hid: string;
  hh: HouseholdRow;
  userId: string | null;
  role: Role | null;
  member?: MemberRow;
  now: Date;
}

/** Context for writes (always inside writeTx). actor = userId or 'system'. */
export interface WriteCtx extends ReadCtx {
  actor: string;
  source: AuditSource;
}

export interface EntityKeys {
  k_date?: string | null;
  k_acc?: string | null;
  k_acc2?: string | null;
  k_amount?: number | null;
  k_amount2?: number | null;
  k_kind?: string | null;
  k_text?: string | null;
}

export interface Change {
  seq: number;
  type: string;
  id: string;
  action: 'create' | 'update' | 'delete';
  before: any | null;
  after: any | null;
}

export interface EntityDef<T = any> {
  /** sync / changes entity name, e.g. 'account' */
  type: string;
  /** accepted by POST H/sync */
  syncable: boolean;
  /** fields compared for sync field-merge (each one is a merge unit) */
  mergeFields: string[];
  /**
   * Fields added to existing rows by a data migration (which leaves history untouched). In sync field merge a key
   * absent from an older history row means "not recorded yet", not a server-side change.
   */
  addedFields?: string[];
  /** fields that may not change via update (present & different → VALIDATION) */
  immutable?: string[];
  /** fields silently dropped from client patches/creates (server-owned) */
  serverFields?: string[];
  /** included in GET H/changes (default true) */
  inChanges?: boolean;
  /** POST H/undo allowed (default = syncable) */
  undoable?: boolean;
  /** audited (default true) */
  audited?: boolean;
  /** derive id from data (e.g. budget "<month>:<categoryId>"); when absent id = data.id (UUID) or random UUID */
  idFrom?(data: any): string | null;
  /** validate + build the stored object (without id/version; store adds them). Throws ApiError. */
  normalizeCreate(c: WriteCtx, data: any, id: string): T;
  /** validate + build full new object from current + patch. Throws ApiError. */
  normalizeUpdate(c: WriteCtx, cur: T, patch: any): T;
  /** uniqueness checks (DUPLICATE_NAME); selfId null on create */
  checkUnique?(c: WriteCtx, obj: T, selfId: string | null): void;
  /** IN_USE etc. */
  checkDelete?(c: WriteCtx, cur: T): void;
  onCreate?(c: WriteCtx, obj: T): void;
  onUpdate?(c: WriteCtx, before: T, after: T): void;
  onDelete?(c: WriteCtx, obj: T): void;
  keys?(obj: T): EntityKeys;
  /** ACCESS.md visibility; default visible */
  visible?(c: ReadCtx, obj: T): boolean;
  /** add computed fields for REST/changes output */
  toRest?(c: ReadCtx, obj: T): any;
}

export const registry = new Map<string, EntityDef>();

export function registerEntity(def: EntityDef): void {
  registry.set(def.type, def);
}

export function getDef(type: string): EntityDef | undefined {
  return registry.get(type);
}

/** Run inside the write tx for every entity / rate write: (c, type, before|null, after|null). Throw ApiError to refuse. */
export const writeGuards: Array<(c: WriteCtx, type: string, before: any | null, after: any | null) => void> = [];
/** Applied to the normalized object on create (e.g. rules on transaction create). Return new object. */
export const createTransforms: Array<(c: WriteCtx, type: string, data: any) => any> = [];
/**
 * Applied to the raw (client-stripped) create input BEFORE normalizeCreate (e.g. RULES on transaction create).
 * Return transformed input, or null for no change. If the transformed input fails normalizeCreate with an ApiError,
 * the original input is normalized instead (its error is the answer). Skipped with opts.skipTransforms.
 */
export const createInputTransforms: Array<(c: WriteCtx, type: string, data: any) => any | null> = [];
/** Called after every recorded change (inside the write tx). */
export const changeListeners: Array<(c: WriteCtx, ch: Change) => void> = [];
/** Extra account balance contributions (e.g. trades). asOf null = all time. Return cents in account currency. */
export const balanceHooks: Array<(c: ReadCtx, accountId: string, asOf: string | null) => number> = [];
/**
 * Extra networth contributions in base currency for each month end date (same length array).
 * `book` is the report's RateBook: use book.toBase so RATE_MISSING is reported together with accounts' rates.
 */
export const networthHooks: Array<(c: ReadCtx, monthEnds: string[], book: RateBook) => number[]> = [];
/** Extra account VALUE (not balance) in account currency on asOf, added before conversion in networth (e.g. positions marketValue). */
export const accountValueHooks: Array<(c: ReadCtx, accountId: string, asOf: string) => number> = [];
/** Run at the start of networth with the visible account ids and month ends (e.g. PRICE_MISSING checked before rates). */
export const networthPrechecks: Array<(c: ReadCtx, accountIds: string[], monthEnds: string[]) => void> = [];
/** Mutate the household JSON view (GET H, /api/me, POST households). */
export const householdViewHooks: Array<(db: Db, hh: HouseholdRow, view: Record<string, unknown>) => void> = [];
/** Mutate a member JSON view (GET H/members etc.). */
export const memberViewHooks: Array<(db: Db, m: MemberRow, view: Record<string, unknown>) => void> = [];
/** Background workers started by every process (each must coordinate via DB leases if it must run once). */
export interface Worker {
  name: string;
  intervalMs: number;
  run(app: App): void | Promise<void>;
}
export const workers: Worker[] = [];
/** Called by CSV import with the number of data rows before anything is imported; throw to refuse (PLAN_LIMIT). */
export const importRowsHooks: Array<(c: WriteCtx, rows: number) => void> = [];
/** Called inside the write tx before a member is added (POST H/members); throw to refuse (e.g. PLAN_LIMIT). */
export const memberAddHooks: Array<(c: WriteCtx, userId: string, role: Role) => void> = [];
/** Called inside the write tx after a member was added or removed (e.g. outgoing webhooks). */
export const memberChangedHooks: Array<(c: WriteCtx, action: 'added' | 'removed', userId: string, role: Role) => void> = [];
/** Called inside the write tx before a member is removed (DELETE H/members/:userId); throw to refuse. */
export const memberRemoveHooks: Array<(c: WriteCtx, userId: string) => void> = [];
/** Extra SQL conditions on `ent` rows (alias-free column names) for transaction lists/reports of a reader (ACCESS). */
export const txnFilterHooks: Array<(c: ReadCtx) => { sql: string; args: Array<string | number> } | null> = [];
/** Called before GET H/changes is answered (e.g. 410 RESYNC_REQUIRED); throw ApiError to refuse. */
export const changesHooks: Array<(c: ReadCtx, since: number) => void> = [];
/** Extend GET H/snapshot (add sections, adjust account balances) — snap is the response object being built. */
export const snapshotHooks: Array<(c: ReadCtx, seq: number, snap: Record<string, any>) => void> = [];

/**
 * Custom POST H/sync handling for an entity type (e.g. CHANGE4 lease). apply runs inside the op savepoint after the
 * syncable/role checks and returns the applied entity (REST view) or throws ApiError; current(id) gives the entity of a rejection.
 */
export interface SyncHandler {
  apply(c: WriteCtx, op: { action: string; id?: string; data?: any }): any;
  current(c: ReadCtx, id: unknown): any;
}
export const syncHandlers = new Map<string, SyncHandler>();

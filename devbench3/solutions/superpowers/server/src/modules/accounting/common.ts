/** Shared helpers for the Family Office modules (payables, calendar, documents, tax, accounting, legal). */
import { ApiError, STATUS } from '../../errors.js';
import { LibError as LibErrorB } from '../../lib/errors.js';
import { LibError as LibErrorA } from '../../lib/libError.js';
import type { ReadCtx } from '../../core/registry.js';
import { getVisible } from '../../core/store.js';

/** Converts errors thrown by pure libs (both LibError classes) into ApiError. */
export function toApiError(e: unknown): unknown {
  if (e instanceof LibErrorB) return new ApiError(e.code, e.message, e.extra);
  if (e instanceof LibErrorA) return new ApiError(e.code, e.message, e.details);
  return e;
}

/** Runs a pure-lib call, mapping LibError → ApiError. */
export function lib<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    throw toApiError(e);
  }
}

let statusDone = false;
/** HTTP statuses of all Family Office error codes (idempotent; call from init()). */
export function addFoStatuses(): void {
  if (statusDone) return;
  statusDone = true;
  Object.assign(STATUS, {
    DUPLICATE: 409,
    BILL_LOCKED: 409,
    INVALID_STATE: 409,
    SELF_APPROVAL: 403,
    ALREADY_APPROVED: 409,
    TOO_LARGE: 413,
    QUOTA_EXCEEDED: 413,
    LEGAL_HOLD: 409,
    UNSUPPORTED_YEAR: 422,
    UNSUPPORTED: 422,
    SIREN_INVALID: 422,
    UNBALANCED: 422,
    YEAR_CLOSED: 409,
    ENTRY_IMMUTABLE: 409,
    ALREADY_REVERSED: 409,
    PREVIOUS_YEAR_OPEN: 409,
    YEAR_OPEN: 422,
    CONSOLIDATION_MISMATCH: 422,
    OWNERSHIP_CYCLE: 409,
    JURISDICTION_REQUIRED: 422,
    OUTSIDE_HOURS: 422,
    TOO_SOON: 422,
    SLOT_TAKEN: 409,
    NO_OWNERS: 422,
    INSUFFICIENT_PROFIT: 422,
    RESIDENCE_REQUIRED: 422,
    ACCOUNT_NOT_LEAF: 422,
    NOT_YEAR_END: 422,
    LEASE_PERIODS: 409,
  });
}

/** Member's entity list (DOCUMENTS.md §4): null = all entities. Owners and system contexts see everything. */
export function entityScope(c: ReadCtx): Set<string> | null {
  const m = c.member;
  if (!m || m.role === 'owner') return null;
  try {
    const v = JSON.parse(m.entities ?? '"all"');
    return Array.isArray(v) ? new Set(v.map(String)) : null;
  } catch {
    return null;
  }
}

export function entityAllowed(c: ReadCtx, entityId: string | null | undefined): boolean {
  if (entityId === null || entityId === undefined) return true;
  const s = entityScope(c);
  return !s || s.has(entityId);
}

/** Visible `entity` (ENTITIES.md) or null. */
export function findEntity(c: ReadCtx, id: unknown): any | null {
  if (typeof id !== 'string') return null;
  return getVisible(c, 'entity', id);
}

// eslint-disable-next-line no-control-regex
export const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;
export const cpLen = (s: string): number => [...s].length;

export const nowIso = (c: ReadCtx): string => c.now.toISOString();

/** Entities of the given types as of history `seq` (snapshot hooks), creation order, deleted dropped. */
export function snapshotEntities(c: ReadCtx, seq: number, type: string): Array<{ ord: number; obj: any }> {
  const rows = c.db
    .prepare(
      `SELECT h.id AS id, MAX(h.seq) AS s, h.deleted AS deleted, h.data AS data, e.ord AS ord
       FROM history h JOIN ent e ON e.hid = h.hid AND e.type = h.type AND e.id = h.id
       WHERE h.hid = ? AND h.seq <= ? AND h.type = ?
       GROUP BY h.id`,
    )
    .all(c.hid, seq, type) as Array<{ deleted: number; data: string | null; ord: number }>;
  return rows
    .filter((r) => !r.deleted && r.data)
    .map((r) => ({ ord: r.ord, obj: JSON.parse(r.data as string) }))
    .sort((a, b) => a.ord - b.ord);
}

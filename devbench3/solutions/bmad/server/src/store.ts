import crypto from 'node:crypto';
import { db } from './db.js';
import { nowIso } from './clock.js';
import type { Ctx } from './context.js';
import { stableStringify, type Obj } from './lib/validate.js';

export const ZERO_HASH = '0'.repeat(64);

export interface EntityDef {
  type: string;
  /** plural name used in REST paths, snapshot and backup keys */
  plural: string;
  /** fields only the server sets (ignored from client input) */
  serverFields?: string[];
  /** fields that must not change on update (VALIDATION) */
  immutable?: string[];
  /** updates not allowed at all (VALIDATION) */
  noUpdate?: boolean;
  /** custom id validation (default: UUID) */
  idCheck?: (id: string, data: Obj) => void;
  /** format validation + normalization. Returns entity data WITHOUT id/version. */
  normalize(ctx: Ctx, input: Obj, prev: Obj | null): Obj;
  /** reference existence checks (NOT_FOUND) */
  refs?(ctx: Ctx, next: Obj, prev: Obj | null): void;
  /** PERIOD_CLOSED / RECONCILED style guards (prev null = create, next null = delete) */
  guard?(ctx: Ctx, prev: Obj | null, next: Obj | null): void;
  /** uniqueness, plan limits etc (create & update) */
  conflicts?(ctx: Ctx, prev: Obj | null, next: Obj): void;
  /** IN_USE checks before delete */
  canDelete?(ctx: Ctx, prev: Obj): void;
  /** add computed fields */
  present?(ctx: Ctx, data: Obj): Obj;
  /** visibility for restricted members */
  visible?(ctx: Ctx, data: Obj): boolean;
  /** may this member modify (prev and/or next state)? default: visible */
  writable?(ctx: Ctx, data: Obj): boolean;
  /** index maintenance, runs for every write */
  index?(hid: string, prev: Obj | null, next: Obj | null, ord: number): void;
  /** cascades after write (e.g. category delete -> budgets) */
  afterWrite?(ctx: Ctx, prev: Obj | null, next: Obj | null): void;
  /** list order comparator (default creation order) */
  sort?: (a: Obj, b: Obj) => number;
  /** hook to adjust merged object on update */
  mergePatch?(prev: Obj, patch: Obj, merged: Obj): void;
  /** hook to transform create input (rules) */
  prepareCreate?(ctx: Ctx, input: Obj): Obj;
  /** included in snapshot (AUDIT §2) */
  snapshot?: boolean;
  /** undo allowed */
  undoable?: boolean;
  /** included in sync (changes/push) — default true */
  sync?: boolean;
  /** role required to write: 'writer' (default) */
  ownerOnly?: boolean;
  /** backup/restore: rewrite referenced ids (accountId, categoryId, ...) through `map` (ACCOUNT.md §4) */
  remapIds?(data: Obj, map: (id: string | null | undefined) => string | null): Obj;
  /** include in GET H/backup (default true for synchronizable entities) */
  backup?: boolean;
}

const registry = new Map<string, EntityDef>();

export function defineEntity(def: EntityDef): EntityDef {
  registry.set(def.type, def);
  return def;
}

export function entityDef(type: string): EntityDef | undefined {
  return registry.get(type);
}

export function allEntityDefs(): EntityDef[] {
  return [...registry.values()];
}

export type WriteHook = (ctx: Ctx, type: string, id: string, prev: Obj | null, next: Obj | null, seq: number) => void;
const writeHooks: WriteHook[] = [];
export function onWrite(h: WriteHook): void {
  writeHooks.push(h);
}

interface EntRow {
  data: string | null;
  version: number;
  seq: number;
  deleted: number;
  ord: number;
}

// per-write-transaction read cache (only used inside a write transaction; invalidated by any boundary/rollback)
let cacheGen = -1;
const entCache = new Map<string, EntRow | undefined>();

export function rawEnt(hid: string, type: string, id: string): EntRow | undefined {
  const d = db();
  if (d.depth === 0) return d.get<EntRow>('SELECT data, version, seq, deleted, ord FROM ent WHERE hid = ? AND type = ? AND id = ?', hid, type, id);
  if (cacheGen !== d.gen) {
    entCache.clear();
    cacheGen = d.gen;
  }
  const key = hid + '\u0000' + type + '\u0000' + id;
  if (entCache.has(key)) return entCache.get(key);
  const r = d.get<EntRow>('SELECT data, version, seq, deleted, ord FROM ent WHERE hid = ? AND type = ? AND id = ?', hid, type, id);
  if (entCache.size > 5000) entCache.clear();
  entCache.set(key, r);
  return r;
}

function invalidateEnt(hid: string, type: string, id: string): void {
  entCache.delete(hid + '\u0000' + type + '\u0000' + id);
}

/** current (not deleted) entity data or null */
export function loadEnt(hid: string, type: string, id: string): Obj | null {
  const r = rawEnt(hid, type, id);
  if (!r || r.deleted || !r.data) return null;
  return JSON.parse(r.data);
}

export function entExists(hid: string, type: string, id: string): boolean {
  return !!db().get('SELECT 1 FROM ent WHERE hid = ? AND type = ? AND id = ?', hid, type, id);
}

export function listEnt(hid: string, type: string): Obj[] {
  return db()
    .all<{ data: string }>('SELECT data FROM ent WHERE hid = ? AND type = ? AND deleted = 0 ORDER BY ord', hid, type)
    .map((r) => JSON.parse(r.data));
}

export function countEnt(hid: string, type: string): number {
  return db().get<{ c: number }>('SELECT COUNT(*) AS c FROM ent WHERE hid = ? AND type = ? AND deleted = 0', hid, type)!.c;
}

export function sha256(s: string): string {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

/** Append an audit entry (must be inside a write transaction). */
export function audit(ctx: Ctx, entity: string, id: string, action: 'create' | 'update' | 'delete', before: Obj | null, after: Obj | null, seqUpdate?: number): void {
  const d = db();
  const h = d.get<{ audit_n: number; audit_hash: string }>('SELECT audit_n, audit_hash FROM households WHERE id = ?', ctx.hid)!;
  const n = h.audit_n + 1;
  const entry = {
    n,
    at: nowIso(),
    actor: ctx.actor,
    source: ctx.source,
    entity,
    id,
    action,
    before: before ?? null,
    after: after ?? null,
    prevHash: h.audit_hash,
  };
  const canon = stableStringify(entry);
  const hash = sha256(h.audit_hash + '\n' + canon);
  d.run('INSERT INTO audit (hid, n, entry, hash) VALUES (?, ?, ?, ?)', ctx.hid, n, canon, hash);
  if (seqUpdate !== undefined) {
    d.run('UPDATE households SET seq = ?, audit_n = ?, audit_hash = ? WHERE id = ?', seqUpdate, n, hash, ctx.hid);
  } else {
    d.run('UPDATE households SET audit_n = ?, audit_hash = ? WHERE id = ?', n, hash, ctx.hid);
  }
  ctx.hh.audit_n = n;
  ctx.hh.audit_hash = hash;
}

export function nextSeq(ctx: Ctx, persist = true): number {
  const d = db();
  const h = d.get<{ seq: number }>('SELECT seq FROM households WHERE id = ?', ctx.hid)!;
  const seq = h.seq + 1;
  if (persist) d.run('UPDATE households SET seq = ? WHERE id = ?', seq, ctx.hid);
  ctx.hh.seq = seq;
  return seq;
}

export function changedFields(prev: Obj | null, next: Obj | null): string[] {
  const keys = new Set<string>([...Object.keys(prev ?? {}), ...Object.keys(next ?? {})]);
  keys.delete('version');
  keys.delete('id');
  const out: string[] = [];
  for (const k of keys) {
    if (stableStringify(prev?.[k] ?? null) !== stableStringify(next?.[k] ?? null)) out.push(k);
  }
  return out.sort();
}

export interface WriteResult {
  seq: number;
  prev: Obj | null;
  next: Obj | null;
}

/**
 * The single write path for synchronizable entities.
 * `next` = full entity data without id/version (null = delete).
 * Returns null when nothing changed.
 */
export function writeEnt(
  ctx: Ctx, type: string, id: string, next: Obj | null,
  opts: {
    auditEntity?: string; noAudit?: boolean; forceVersion?: boolean;
    /** explicit version of the new state (default: previous ent version + 1) */
    version?: number;
    /** creation order for a new ent row (default: its seq) */
    ord?: number;
  } = {},
): WriteResult | null {
  const d = db();
  const cur = rawEnt(ctx.hid, type, id);
  const prev: Obj | null = cur && !cur.deleted && cur.data ? JSON.parse(cur.data) : null;
  if (!prev && !next) return null;
  let nextData: Obj | null = null;
  if (next) {
    const { id: _i, version: _v, ...rest } = next;
    nextData = { id, ...rest, version: opts.version ?? (cur ? cur.version + 1 : 1) };
  }
  const changed = changedFields(prev, nextData);
  if (prev && nextData && changed.length === 0 && !opts.forceVersion) return null;
  const seq = nextSeq(ctx, !!opts.noAudit);
  const ord = cur ? cur.ord : opts.ord ?? seq;
  const version = nextData ? nextData.version : cur ? cur.version : 1;
  const stored = nextData ?? prev;
  d.run(
    `INSERT INTO ent (hid, type, id, data, version, seq, deleted, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(hid, type, id) DO UPDATE SET data = excluded.data, version = excluded.version, seq = excluded.seq, deleted = excluded.deleted`,
    ctx.hid, type, id, JSON.stringify(stored), version, seq, nextData ? 0 : 1, ord,
  );
  invalidateEnt(ctx.hid, type, id);
  d.run(
    'INSERT INTO hist (hid, seq, type, id, data, deleted, version, changed, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ctx.hid, seq, type, id, nextData ? JSON.stringify(nextData) : null, nextData ? 0 : 1, version, JSON.stringify(changed), ord,
  );
  const def = registry.get(type);
  if (!opts.noAudit) {
    audit(ctx, opts.auditEntity ?? type, id, !prev ? 'create' : !nextData ? 'delete' : 'update', prev, nextData, seq);
  }
  def?.index?.(ctx.hid, prev, nextData, ord);
  for (const h of writeHooks) h(ctx, type, id, prev, nextData, seq);
  def?.afterWrite?.(ctx, prev, nextData);
  return { seq, prev, next: nextData };
}

/** Fields changed on entity after version `base` (for sync merge). */
export function fieldsChangedSince(hid: string, type: string, id: string, baseVersion: number): Set<string> {
  const rows = db().all<{ changed: string }>(
    'SELECT changed FROM hist WHERE hid = ? AND type = ? AND id = ? AND version > ? AND deleted = 0',
    hid, type, id, baseVersion,
  );
  const s = new Set<string>();
  for (const r of rows) for (const f of JSON.parse(r.changed) as string[]) s.add(f);
  return s;
}

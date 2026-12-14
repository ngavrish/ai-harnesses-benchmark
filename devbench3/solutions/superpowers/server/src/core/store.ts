import crypto from 'node:crypto';
import { type Db, q } from '../db.js';
import { ApiError, notFound, validation } from '../errors.js';
import { recordChange } from './mutate.js';
import { createInputTransforms, createTransforms, getDef, type EntityDef, type ReadCtx, type WriteCtx, writeGuards } from './registry.js';
import { deepEqual, isObj, UUID_RE } from './validate.js';

export function mustDef(type: string): EntityDef {
  const def = getDef(type);
  if (!def) throw validation(`unknown entity ${type}`);
  return def;
}

export interface EntRow {
  ord: number;
  data: string | null;
  deleted: number;
  version: number;
  seq: number;
}

export function getRow(db: Db, hid: string, type: string, id: string): EntRow | undefined {
  return q(db, 'SELECT ord, data, deleted, version, seq FROM ent WHERE hid = ? AND type = ? AND id = ?').get(hid, type, id) as
    | EntRow
    | undefined;
}

/** Stored object, or null if missing or deleted. */
export function getEntity(db: Db, hid: string, type: string, id: string): any | null {
  const r = getRow(db, hid, type, id);
  if (!r || r.deleted || r.data === null) return null;
  return JSON.parse(r.data);
}

export function isVisible(c: ReadCtx, type: string, obj: any): boolean {
  const def = getDef(type);
  return !def?.visible || !c.member ? true : def.visible(c, obj);
}

/** getEntity + ACCESS visibility for c.member (invisible ⇒ null). Use for every reference lookup. */
export function getVisible(c: ReadCtx, type: string, id: string): any | null {
  if (typeof id !== 'string') return null;
  const obj = getEntity(c.db, c.hid, type, id);
  if (!obj) return null;
  return isVisible(c, type, obj) ? obj : null;
}

/** All non-deleted entities of a type, creation order. */
export function listEntities(db: Db, hid: string, type: string): any[] {
  const rows = q(db, 'SELECT data FROM ent WHERE hid = ? AND type = ? AND deleted = 0 ORDER BY ord').all(hid, type) as Array<{
    data: string;
  }>;
  return rows.map((r) => JSON.parse(r.data));
}

/** listEntities filtered by visibility. */
export function listVisible(c: ReadCtx, type: string): any[] {
  return listEntities(c.db, c.hid, type).filter((o) => isVisible(c, type, o));
}

export function toRest(c: ReadCtx, type: string, obj: any): any {
  if (obj === null || obj === undefined) return null;
  const def = getDef(type);
  return def?.toRest ? def.toRest(c, obj) : obj;
}

export function etagOf(body: unknown): string {
  return '"' + crypto.createHash('sha256').update(JSON.stringify(body)).digest('base64url').slice(0, 27) + '"';
}

function runGuards(c: WriteCtx, type: string, before: any, after: any): void {
  for (const g of writeGuards) g(c, type, before, after);
}

function stripClientFields(def: EntityDef, data: Record<string, any>): Record<string, any> {
  const d = { ...data };
  delete d.version;
  for (const f of def.serverFields ?? []) delete d[f];
  return d;
}

function withIdVersion(id: string, obj: any, version: number): any {
  const out: any = { id };
  for (const [k, v] of Object.entries(obj)) if (k !== 'id' && k !== 'version') out[k] = v;
  out.version = version;
  return out;
}

export interface CreateOpts {
  /** explicit id (sync op id); otherwise data.id or random UUID */
  id?: string;
  skipTransforms?: boolean;
  /** keep serverFields from data (recurring/bank/restore paths) */
  trusted?: boolean;
}

let lastMs = 0;
let seqA = 0;

/**
 * Time-ordered UUID (RFC 9562 version 7; 12-bit monotonic counter within a millisecond). Server-generated ids then
 * append at the end of the (hid, type, id) indexes instead of hitting random pages — matters for bulk import.
 */
export function uuid7(): string {
  let ms = Date.now();
  if (ms <= lastMs) {
    seqA++;
    if (seqA > 0xfff) {
      lastMs++;
      seqA = 0;
    }
    ms = lastMs;
  } else {
    lastMs = ms;
    seqA = crypto.randomInt(0, 0x400);
  }
  const r = crypto.randomBytes(8);
  r[0] = (r[0] & 0x3f) | 0x80;
  const h = ms.toString(16).padStart(12, '0') + '7' + seqA.toString(16).padStart(3, '0') + r.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Creates an entity. Order: format/refs (normalizeCreate) → createTransforms → writeGuards → ID_TAKEN → uniqueness → persist. */
export function createEntity(c: WriteCtx, type: string, data: any, opts: CreateOpts = {}): any {
  const def = mustDef(type);
  if (!isObj(data)) throw validation('data must be an object');
  const d = opts.trusted ? { ...data } : stripClientFields(def, data);
  let id: string;
  if (def.idFrom) {
    const derived = def.idFrom(d);
    if (derived === null) throw validation('invalid id fields');
    if (opts.id !== undefined && opts.id !== derived) throw validation('id does not match data');
    id = derived;
  } else {
    const given = opts.id ?? d.id;
    if (given === undefined || given === null) id = uuid7();
    else if (typeof given !== 'string' || !UUID_RE.test(given)) throw validation('id must be a UUID');
    else id = given;
  }
  let input: any = null;
  if (!opts.skipTransforms) for (const t of createInputTransforms) input = t(c, type, input ?? d) ?? input;
  let obj: any;
  if (input) {
    try {
      obj = def.normalizeCreate(c, input, id);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      obj = def.normalizeCreate(c, d, id);
    }
  } else obj = def.normalizeCreate(c, d, id);
  if (!opts.skipTransforms) for (const t of createTransforms) obj = t(c, type, obj);
  const existing = getRow(c.db, c.hid, type, id);
  const full = withIdVersion(id, obj, 1);
  runGuards(c, type, null, full);
  if (existing && !(existing.deleted && def.idFrom)) throw new ApiError('ID_TAKEN', 'id already taken');
  def.checkUnique?.(c, full, null);
  recordChange(c, type, id, 'create', null, full);
  def.onCreate?.(c, full);
  return full;
}

export interface UpdateOpts {
  baseVersion?: number;
  /** sync semantics: baseVersion required; < current → field merge; > current → VALIDATION */
  merge?: boolean;
  /** If-Match header value (compared with ETag of the REST representation) */
  ifMatch?: string;
  /** keep serverFields from patch */
  trusted?: boolean;
}

/** Fields whose value changed in history after version `baseVersion` (since the latest create). */
export function changedFieldsSince(db: Db, hid: string, type: string, id: string, baseVersion: number): Set<string> {
  const rows = q(db, 'SELECT version, action, data FROM history WHERE hid = ? AND type = ? AND id = ? ORDER BY seq').all(hid, type, id) as Array<{
    version: number;
    action: string;
    data: string | null;
  }>;
  let start = 0;
  rows.forEach((r, i) => {
    if (r.action === 'create') start = i;
  });
  const life = rows.slice(start);
  let baseIdx = -1;
  life.forEach((r, i) => {
    if (r.version === baseVersion) baseIdx = i;
  });
  const out = new Set<string>();
  if (baseIdx < 0) {
    // unknown base: treat every field as changed
    for (const r of life) if (r.data) for (const k of Object.keys(JSON.parse(r.data))) out.add(k);
    return out;
  }
  // first row with that version is the state after reaching baseVersion
  let firstIdx = life.findIndex((r) => r.version === baseVersion);
  if (firstIdx < 0) firstIdx = baseIdx;
  const added = getDef(type)?.addedFields ?? [];
  let prev = JSON.parse(life[firstIdx].data ?? '{}');
  for (let i = firstIdx + 1; i < life.length; i++) {
    const cur = JSON.parse(life[i].data ?? '{}');
    for (const k of new Set([...Object.keys(prev), ...Object.keys(cur)])) {
      if (k === 'version' || (added.includes(k) && !(k in prev))) continue;
      if (!deepEqual(prev[k], cur[k])) out.add(k);
    }
    prev = cur;
  }
  return out;
}

export function versionConflict(c: ReadCtx, type: string, cur: any, code = 'VERSION_CONFLICT'): ApiError {
  return new ApiError(code, code === 'VERSION_CONFLICT' ? 'version conflict' : 'precondition failed', { entity: toRest(c, type, cur) });
}

/** Updates an entity. Returns the new state, merge conflicts and whether anything changed (no change ⇒ no version bump). */
export function updateEntity(
  c: WriteCtx,
  type: string,
  id: string,
  patch: any,
  opts: UpdateOpts = {},
): { obj: any; conflicts: string[]; changed: boolean } {
  const def = mustDef(type);
  const cur = getVisible(c, type, id);
  if (!cur) throw notFound(`${type} not found`);
  if (!isObj(patch)) throw validation('patch must be an object');
  if (opts.ifMatch !== undefined && opts.ifMatch !== etagOf(toRest(c, type, cur))) throw versionConflict(c, type, cur, 'PRECONDITION_FAILED');
  const p = opts.trusted ? { ...patch } : stripClientFields(def, patch);
  delete p.id;
  delete p.version;
  for (const f of def.immutable ?? []) {
    if (f in p) {
      if (p[f] !== undefined && !deepEqual(p[f], cur[f])) throw validation(`${f} cannot be changed`);
      delete p[f];
    }
  }
  const conflicts: string[] = [];
  if (opts.merge) {
    const bv = opts.baseVersion;
    if (typeof bv !== 'number' || !Number.isSafeInteger(bv) || bv < 1) throw validation('baseVersion required');
    if (bv > cur.version) throw validation('baseVersion is newer than current version');
    if (bv < cur.version) {
      const changed = changedFieldsSince(c.db, c.hid, type, id, bv);
      for (const f of Object.keys(p)) {
        if (changed.has(f)) {
          conflicts.push(f);
          delete p[f];
        }
      }
    }
  } else if (opts.baseVersion !== undefined && opts.baseVersion !== cur.version) {
    throw versionConflict(c, type, cur);
  }
  const normalized = def.normalizeUpdate(c, cur, p);
  const next = withIdVersion(id, normalized, cur.version);
  if (deepEqual(next, cur)) return { obj: cur, conflicts, changed: false };
  next.version = cur.version + 1;
  runGuards(c, type, cur, next);
  def.checkUnique?.(c, next, id);
  recordChange(c, type, id, 'update', cur, next);
  def.onUpdate?.(c, cur, next);
  return { obj: next, conflicts, changed: true };
}

/** Deletes an entity. Returns the deleted state, or null when missing/already deleted/invisible. */
export function deleteEntity(c: WriteCtx, type: string, id: string, opts: { baseVersion?: number; ifMatch?: string } = {}): any | null {
  const def = mustDef(type);
  const cur = getVisible(c, type, id);
  if (!cur) return null;
  if (opts.ifMatch !== undefined && opts.ifMatch !== etagOf(toRest(c, type, cur))) throw versionConflict(c, type, cur, 'PRECONDITION_FAILED');
  if (opts.baseVersion !== undefined && opts.baseVersion !== cur.version) throw versionConflict(c, type, cur);
  runGuards(c, type, cur, null);
  def.checkDelete?.(c, cur);
  recordChange(c, type, id, 'delete', cur, null);
  def.onDelete?.(c, cur);
  return cur;
}

/** Restores a deleted entity with the same id (undo of delete). Validates like create. */
export function restoreEntity(c: WriteCtx, type: string, id: string, data: any): any {
  const def = mustDef(type);
  const row = getRow(c.db, c.hid, type, id);
  if (!row || !row.deleted) throw new ApiError('ID_TAKEN', 'id already taken');
  const input = { ...data };
  delete input.id;
  delete input.version;
  const normalized = def.normalizeCreate(c, input, id);
  for (const f of def.serverFields ?? []) if (f in data) normalized[f] = data[f];
  const full = withIdVersion(id, normalized, row.version + 1);
  runGuards(c, type, null, full);
  def.checkUnique?.(c, full, null);
  recordChange(c, type, id, 'create', null, full);
  def.onCreate?.(c, full);
  return full;
}

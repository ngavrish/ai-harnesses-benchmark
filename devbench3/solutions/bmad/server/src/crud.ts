import { db } from './db.js';
import { ApiError, fail, invalid, notFound } from './lib/errors.js';
import { isInt, isObj, reqUuid, uuid, type Obj, deepEqual } from './lib/validate.js';
import { requireWriter, type Ctx } from './context.js';
import { entityDef, entExists, fieldsChangedSince, loadEnt, writeEnt, type EntityDef } from './store.js';

export function defOf(type: string): EntityDef {
  const d = entityDef(type);
  if (!d) invalid(`unknown entity ${type}`);
  return d;
}

export function present(ctx: Ctx, def: EntityDef, data: Obj): Obj {
  return def.present ? def.present(ctx, data) : data;
}

export function isVisible(ctx: Ctx, def: EntityDef, data: Obj): boolean {
  if (!def.visible) return true;
  return def.visible(ctx, data);
}

export function isWritable(ctx: Ctx, def: EntityDef, data: Obj): boolean {
  if (def.writable) return def.writable(ctx, data);
  return isVisible(ctx, def, data);
}

/** Get a visible entity or throw NOT_FOUND */
export function getVisible(ctx: Ctx, type: string, id: string): Obj {
  const def = defOf(type);
  const data = loadEnt(ctx.hid, type, id);
  if (!data || !isVisible(ctx, def, data)) notFound(`${type} not found`);
  return data;
}

export function listVisible(ctx: Ctx, type: string): Obj[] {
  const def = defOf(type);
  const rows = db()
    .all<{ data: string }>('SELECT data FROM ent WHERE hid = ? AND type = ? AND deleted = 0 ORDER BY ord', ctx.hid, type)
    .map((r) => JSON.parse(r.data) as Obj)
    .filter((d) => isVisible(ctx, def, d));
  if (def.sort) rows.sort(def.sort);
  return rows;
}

function stripServer(def: EntityDef, input: Obj): Obj {
  const out: Obj = {};
  const server = new Set(['version', '__candidates', ...(def.serverFields ?? [])]);
  for (const [k, v] of Object.entries(input)) if (!server.has(k)) out[k] = v;
  return out;
}

export interface CreateOpts {
  /** server-only fields set by internal callers (recurringId, bankId, pending) */
  server?: Obj;
}

export function createEnt(ctx: Ctx, type: string, input: unknown, _opts: CreateOpts = {}): Obj {
  const def = defOf(type);
  requireWriter(ctx);
  if (!isObj(input)) invalid('body must be an object');
  let inp = stripServer(def, input);
  if (_opts.server) Object.assign(inp, _opts.server);
  if (def.prepareCreate) inp = def.prepareCreate(ctx, inp);
  let id: string;
  if (inp.id === undefined || inp.id === null) {
    if (def.idCheck) invalid('id required');
    id = uuid();
  } else {
    if (typeof inp.id !== 'string') invalid('id must be a string');
    id = inp.id;
  }
  const candidates: Obj[] = Array.isArray(inp.__candidates) ? inp.__candidates : [inp];
  let data: Obj | null = null;
  let lastErr: unknown = null;
  for (const cand of candidates) {
    try {
      const c = { ...cand };
      delete c.id;
      const dd = def.normalize(ctx, c, null);
      if (def.idCheck) def.idCheck(id, dd);
      else reqUuid(id, 'id');
      def.refs?.(ctx, dd, null);
      if (!isWritable(ctx, def, dd)) notFound('referenced entity not found');
      def.guard?.(ctx, null, dd);
      data = dd;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!data) throw lastErr;
  if (entExists(ctx.hid, type, id)) fail('ID_TAKEN', 'id already taken');
  def.conflicts?.(ctx, null, data);
  const r = writeEnt(ctx, type, id, data);
  return r!.next!;
}

export interface UpdateOpts {
  baseVersion?: unknown;
  ifMatch?: (current: Obj) => boolean;
  mode?: 'rest' | 'sync';
}

/** REST PATCH */
export function updateEnt(ctx: Ctx, type: string, id: string, patchIn: unknown, opts: UpdateOpts = {}): Obj {
  const def = defOf(type);
  requireWriter(ctx);
  if (!isObj(patchIn)) invalid('body must be an object');
  if (opts.baseVersion !== undefined && opts.baseVersion !== null && !isInt(opts.baseVersion)) invalid('baseVersion must be an integer');
  const prev = loadEnt(ctx.hid, type, id);
  if (!prev || !isVisible(ctx, def, prev) || !isWritable(ctx, def, prev)) notFound(`${type} not found`);
  if (opts.ifMatch && !opts.ifMatch(prev)) {
    throw new ApiError('PRECONDITION_FAILED', 'etag mismatch', { entity: present(ctx, def, prev) });
  }
  if (isInt(opts.baseVersion) && opts.baseVersion !== prev.version) {
    throw new ApiError('VERSION_CONFLICT', 'version conflict', { entity: present(ctx, def, prev) });
  }
  const patch = stripServer(def, patchIn);
  delete patch.id;
  delete patch.baseVersion;
  return applyPatch(ctx, def, id, prev, patch);
}

export function applyPatch(ctx: Ctx, def: EntityDef, id: string, prev: Obj, patch: Obj): Obj {
  if (def.noUpdate && Object.keys(patch).length > 0) invalid(`${def.type} is immutable`);
  for (const f of def.immutable ?? []) {
    if (f in patch && !deepEqual(patch[f], prev[f])) invalid(`${f} cannot be changed`);
  }
  const merged: Obj = { ...prev, ...patch };
  delete merged.id;
  delete merged.version;
  def.mergePatch?.(prev, patch, merged);
  const data = def.normalize(ctx, merged, prev);
  def.refs?.(ctx, data, prev);
  if (!isWritable(ctx, def, data)) notFound('referenced entity not found');
  def.guard?.(ctx, prev, data);
  def.conflicts?.(ctx, prev, data);
  const r = writeEnt(ctx, def.type, id, data);
  return r ? r.next! : prev;
}

export function deleteEnt(ctx: Ctx, type: string, id: string, opts: UpdateOpts = {}): void {
  const def = defOf(type);
  requireWriter(ctx);
  if (opts.baseVersion !== undefined && opts.baseVersion !== null && !isInt(opts.baseVersion)) invalid('baseVersion must be an integer');
  const prev = loadEnt(ctx.hid, type, id);
  if (!prev || !isVisible(ctx, def, prev) || !isWritable(ctx, def, prev)) notFound(`${type} not found`);
  if (opts.ifMatch && !opts.ifMatch(prev)) {
    throw new ApiError('PRECONDITION_FAILED', 'etag mismatch', { entity: present(ctx, def, prev) });
  }
  if (isInt(opts.baseVersion) && opts.baseVersion !== prev.version) {
    throw new ApiError('VERSION_CONFLICT', 'version conflict', { entity: present(ctx, def, prev) });
  }
  removeEnt(ctx, def, id, prev);
}

export function removeEnt(ctx: Ctx, def: EntityDef, id: string, prev: Obj): void {
  def.guard?.(ctx, prev, null);
  def.canDelete?.(ctx, prev);
  writeEnt(ctx, def.type, id, null);
}

/** sync update with field merge; returns {entity, conflicts} */
export function syncUpdate(ctx: Ctx, type: string, id: string, baseVersion: unknown, patchIn: unknown): { entity: Obj; conflicts: string[] } {
  const def = defOf(type);
  requireWriter(ctx);
  if (!isObj(patchIn)) invalid('data must be an object');
  if (!isInt(baseVersion)) invalid('baseVersion must be an integer');
  const prev = loadEnt(ctx.hid, type, id);
  if (!prev || !isVisible(ctx, def, prev) || !isWritable(ctx, def, prev)) notFound(`${type} not found`);
  if (baseVersion > prev.version) invalid('baseVersion is ahead of server');
  const patch = stripServer(def, patchIn);
  delete patch.id;
  const conflicts: string[] = [];
  if (baseVersion < prev.version) {
    const changed = fieldsChangedSince(ctx.hid, type, id, baseVersion);
    for (const k of Object.keys(patch)) {
      if (changed.has(k)) {
        conflicts.push(k);
        delete patch[k];
      }
    }
  }
  const entity = applyPatch(ctx, def, id, prev, patch);
  return { entity, conflicts: conflicts.sort() };
}

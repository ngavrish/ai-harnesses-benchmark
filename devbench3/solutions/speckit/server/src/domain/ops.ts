import type { Ctx } from '../core/ctx.js';
import { requireWriter } from '../core/ctx.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { eqJson, isObj, isUuid, uuid } from '../core/util.js';
import { savepoint } from '../core/db.js';
import { commit, getRow, TX } from '../store/store.js';
import { def, type EntityDef, hooks } from './registry.js';

export function outputOf(ctx: Ctx, type: string, obj: any): any {
  const d = def(type);
  return d.output ? d.output(ctx, obj) : obj;
}

function pick(d: EntityDef, input: any): any {
  const o: any = {};
  for (const f of d.fields) if (input[f] !== undefined) o[f] = input[f];
  return o;
}

function strip(obj: any): any {
  const { id: _i, version: _v, ...rest } = obj;
  return rest;
}

export function isVisible(ctx: Ctx, type: string, obj: any): boolean {
  const d = def(type);
  return d.visible ? d.visible(ctx, obj) : true;
}

export function getVisible(ctx: Ctx, type: string, id: string): any {
  const r = typeof id === 'string' ? getRow(ctx.hid, type, id) : null;
  if (!r || r.deleted || !isVisible(ctx, type, r.data)) throw new ApiError('NOT_FOUND', `${type} not found`);
  return r.data;
}

export interface CreateOpts {
  /** transaction rule application: 'auto' (REST/sync/assistant), 'always' (import/recurring/bank), 'never' */
  rules?: 'auto' | 'always' | 'never';
  /** extra server-set fields for create (recurringId, bankId, pending) */
  server?: Record<string, unknown>;
  idCheck?: boolean;
}

export function createEntity(ctx: Ctx, type: string, input: any, opts: CreateOpts = {}): any {
  const d = def(type);
  (d.checkWrite ?? requireWriter)(ctx);
  if (!isObj(input)) validation('body must be an object');
  let id: string;
  if (input.id !== undefined && input.id !== null) {
    if (d.customId) {
      if (typeof input.id !== 'string') validation('id must be a string');
    } else if (!isUuid(input.id)) validation('id must be a UUID');
    id = input.id;
  } else {
    if (d.customId) {
      id = `${input.month}:${input.categoryId}`;
    } else id = uuid();
  }
  const base = pick(d, input);
  if (opts.server) Object.assign(base, opts.server);

  let norm: any;
  if (type === TX && opts.rules !== 'never' && hooks.applyRules) {
    const explicit = Array.isArray(input.splits) && input.splits.length > 0 && typeof input.payee === 'string';
    const apply = opts.rules === 'always' || !explicit;
    if (apply) {
      const pre = {
        ...base,
        payee: base.payee ?? '',
        note: base.note ?? '',
        splits: base.splits ?? [],
        tags: base.tags ?? [],
      };
      let ruled: any = null;
      try {
        ruled = hooks.applyRules(ctx, pre);
      } catch {
        ruled = null;
      }
      if (ruled) {
        try {
          norm = savepoint(() => {
            const n = d.normalize(ctx, ruled, null);
            d.validate?.(ctx, n, null, id);
            return n;
          });
        } catch {
          norm = undefined;
        }
      }
    }
  }
  if (norm === undefined) {
    norm = d.normalize(ctx, base, null);
    d.validate?.(ctx, norm, null, id);
  }
  if (getRow(ctx.hid, type, id)) fail('ID_TAKEN', 'id already taken');
  d.createLimit?.(ctx);
  const stored = commit(ctx, type, id, null, norm);
  d.afterCreate?.(ctx, stored);
  return stored;
}

export interface UpdateOpts {
  baseVersion?: number;
  /** precomputed merged object: skip pick/merge (sync field merge) */
  merged?: any;
  conflictOutput?: boolean;
}

export function checkImmutable(d: EntityDef, before: any, patch: any): void {
  if (d.noUpdate) {
    for (const f of d.fields) if (patch[f] !== undefined && !eqJson(patch[f], before[f])) validation(`${f} cannot be changed`);
    return;
  }
  for (const f of d.immutable ?? []) {
    if (patch[f] !== undefined && !eqJson(patch[f], before[f])) validation(`${f} cannot be changed`);
  }
}

export function loadForWrite(ctx: Ctx, type: string, id: string): any {
  const d = def(type);
  const r = typeof id === 'string' ? getRow(ctx.hid, type, id) : null;
  if (!r || r.deleted || !isVisible(ctx, type, r.data)) throw new ApiError('NOT_FOUND', `${type} not found`);
  if (d.canModify && !d.canModify(ctx, r.data)) throw new ApiError('NOT_FOUND', `${type} not found`);
  return r.data;
}

export function versionConflict(ctx: Ctx, type: string, obj: any): never {
  throw new ApiError('VERSION_CONFLICT', 'version conflict', { entity: outputOf(ctx, type, obj) });
}

export function updateEntity(ctx: Ctx, type: string, id: string, patch: any, opts: UpdateOpts = {}): any {
  const d = def(type);
  (d.checkWrite ?? requireWriter)(ctx);
  const before = loadForWrite(ctx, type, id);
  if (opts.baseVersion !== undefined && opts.baseVersion !== before.version) versionConflict(ctx, type, before);
  if (!isObj(patch)) validation('body must be an object');
  checkImmutable(d, before, patch);
  let merged: any;
  if (opts.merged) merged = opts.merged;
  else {
    merged = { ...before, ...pick(d, patch) };
    if (type === TX && merged.type === 'transfer' && patch.toAmount === undefined && patch.amount !== undefined) {
      const a = getRow(ctx.hid, 'account', merged.accountId)?.data;
      const b = getRow(ctx.hid, 'account', merged.toAccountId)?.data;
      if (a && b && a.currency === b.currency) merged.toAmount = merged.amount;
    }
  }
  const norm = d.normalize(ctx, merged, before);
  d.validate?.(ctx, norm, before, id);
  if (eqJson(norm, strip(before))) return before;
  return commit(ctx, type, id, before, norm);
}

export function deleteEntity(ctx: Ctx, type: string, id: string, opts: { baseVersion?: number } = {}): void {
  const d = def(type);
  (d.checkWrite ?? requireWriter)(ctx);
  const before = loadForWrite(ctx, type, id);
  if (opts.baseVersion !== undefined && opts.baseVersion !== before.version) versionConflict(ctx, type, before);
  d.checkDelete?.(ctx, before);
  commit(ctx, type, id, before, null);
  d.afterDelete?.(ctx, before);
}

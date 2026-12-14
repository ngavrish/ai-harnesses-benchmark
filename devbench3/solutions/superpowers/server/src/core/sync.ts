import type { App } from '../app.js';
import { q, readTx, writeTx } from '../db.js';
import { ApiError, validation } from '../errors.js';
import { type Ctx, roleAtLeast } from '../http/context.js';
import { reply, type Router } from '../http/router.js';
import { changesHooks, getDef, syncHandlers, type ReadCtx, type WriteCtx } from './registry.js';
import { parseIntParam } from './rest.js';
import { createEntity, deleteEntity, getEntity, getVisible, isVisible, toRest, updateEntity } from './store.js';
import { isObj, requireObj } from './validate.js';

export interface SyncOp {
  opId: string;
  entity: string;
  action: string;
  id?: string;
  baseVersion?: number;
  data?: any;
}

export interface OpResult {
  opId: string;
  status: 'applied' | 'merged' | 'rejected';
  code?: string;
  conflicts?: string[];
  entity: any;
}

/** Changes since `since` (one row per entity, its latest state), visible to c. */
export function listChanges(c: ReadCtx, since: number): { cursor: number; changes: any[] } {
  return readTx(c.db, () => {
    for (const h of changesHooks) h(c, since);
    const hh = q(c.db, 'SELECT seq FROM households WHERE id = ?').get(c.hid) as { seq: number };
    const rows = q(c.db, 'SELECT seq, type, id, deleted, data FROM ent WHERE hid = ? AND seq > ? ORDER BY seq').all(c.hid, since) as Array<{
      seq: number;
      type: string;
      id: string;
      deleted: number;
      data: string | null;
    }>;
    const changes: any[] = [];
    for (const r of rows) {
      const def = getDef(r.type);
      if (def?.inChanges === false) continue;
      if (r.deleted || r.data === null) {
        changes.push({ seq: r.seq, entity: r.type, id: r.id, deleted: true, data: null });
        continue;
      }
      const obj = JSON.parse(r.data);
      if (!isVisible(c, r.type, obj)) continue;
      changes.push({ seq: r.seq, entity: r.type, id: r.id, deleted: false, data: toRest(c, r.type, obj) });
    }
    return { cursor: hh.seq, changes };
  });
}

/**
 * Same result as listChanges, serialized directly to a JSON string. Rows whose def has no toRest and needs no
 * visibility check are spliced in raw (no JSON.parse/stringify) — keeps since=0 fast on large households.
 */
export function listChangesJson(c: ReadCtx, since: number): string {
  return readTx(c.db, () => {
    for (const h of changesHooks) h(c, since);
    const hh = q(c.db, 'SELECT seq FROM households WHERE id = ?').get(c.hid) as { seq: number };
    const parts: string[] = [];
    const it = q(c.db, 'SELECT seq, type, id, deleted, data FROM ent WHERE hid = ? AND seq > ? ORDER BY seq').iterate(c.hid, since) as Iterable<{
      seq: number;
      type: string;
      id: string;
      deleted: number;
      data: string | null;
    }>;
    for (const r of it) {
      const def = getDef(r.type);
      if (def?.inChanges === false) continue;
      const head = `{"seq":${r.seq},"entity":${JSON.stringify(r.type)},"id":${JSON.stringify(r.id)},`;
      if (r.deleted || r.data === null) {
        parts.push(head + '"deleted":true,"data":null}');
        continue;
      }
      if (!def?.toRest && (!def?.visible || !c.member)) {
        parts.push(head + '"deleted":false,"data":' + r.data + '}');
        continue;
      }
      const obj = JSON.parse(r.data);
      if (!isVisible(c, r.type, obj)) continue;
      parts.push(head + '"deleted":false,"data":' + JSON.stringify(toRest(c, r.type, obj)) + '}');
    }
    return `{"cursor":${hh.seq},"changes":[${parts.join(',')}]}`;
  });
}

function currentState(c: ReadCtx, type: string, id: unknown): any {
  if (typeof id !== 'string' || !getDef(type)) return null;
  return toRest(c, type, getVisible(c, type, id));
}

/** Applies one sync op (inside writeTx; uses a savepoint so a rejection leaves no partial state). */
export function applyOp(c: WriteCtx, op: SyncOp): OpResult {
  const base = { opId: op.opId };
  const def = getDef(op.entity);
  try {
    if (!def || !def.syncable) throw validation('unknown entity');
    if (!roleAtLeast(c.role, 'editor') && c.actor !== 'system') throw new ApiError('FORBIDDEN', 'read-only role');
    const handler = syncHandlers.get(op.entity);
    if (handler) return writeTx(c.db, (): OpResult => ({ ...base, status: 'applied', entity: handler.apply(c, op) }));
    return writeTx(c.db, (): OpResult => {
      if (op.action === 'create') {
        if (!isObj(op.data)) throw validation('data must be an object');
        const obj = createEntity(c, op.entity, op.data, { id: typeof op.id === 'string' ? op.id : undefined });
        return { ...base, status: 'applied', entity: toRest(c, op.entity, obj) };
      }
      if (op.action === 'update') {
        if (typeof op.id !== 'string') throw validation('id required');
        const r = updateEntity(c, op.entity, op.id, isObj(op.data) ? op.data : {}, { merge: true, baseVersion: op.baseVersion });
        const ent = toRest(c, op.entity, r.obj);
        return r.conflicts.length ? { ...base, status: 'merged', conflicts: r.conflicts, entity: ent } : { ...base, status: 'applied', entity: ent };
      }
      if (op.action === 'delete') {
        if (typeof op.id !== 'string') throw validation('id required');
        // ACCESS.md: an existing but invisible entity is rejected NOT_FOUND
        if (getEntity(c.db, c.hid, op.entity, op.id) && !getVisible(c, op.entity, op.id)) throw new ApiError('NOT_FOUND', 'not found');
        deleteEntity(c, op.entity, op.id);
        return { ...base, status: 'applied', entity: null };
      }
      throw validation('unknown action');
    });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    const handler = syncHandlers.get(op.entity);
    const ent = e.code === 'NOT_FOUND' || !def ? null : handler ? handler.current(c, op.id) : currentState(c, op.entity, op.id);
    return { ...base, status: 'rejected', code: e.code, entity: ent };
  }
}

export function registerSyncRoutes(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  r.get(`${H}/changes`, (ctx: Ctx) => {
    const since = parseIntParam(ctx.query.since, 'since', 0, Number.MAX_SAFE_INTEGER, 0);
    return reply(200, listChangesJson(ctx.rc(), since), { 'Content-Type': 'application/json; charset=utf-8' });
  });

  r.post(`${H}/sync`, (ctx: Ctx) => {
    const b = requireObj(ctx.body);
    if (typeof b.clientId !== 'string' || b.clientId.length === 0 || b.clientId.length > 200) throw validation('clientId required');
    if (!Array.isArray(b.ops)) throw validation('ops must be an array');
    if (b.ops.length > 500) throw validation('at most 500 ops');
    for (const op of b.ops) {
      if (!isObj(op) || typeof op.opId !== 'string' || op.opId.length === 0 || op.opId.length > 200) throw validation('each op needs opId');
    }
    const clientId = b.clientId;
    const results: OpResult[] = [];
    for (const op of b.ops as SyncOp[]) {
      const res = ctx.write((c) => {
        const ex = q(c.db, 'SELECT result FROM sync_ops WHERE hid = ? AND client_id = ? AND op_id = ?').get(c.hid, clientId, op.opId) as
          | { result: string }
          | undefined;
        if (ex) return JSON.parse(ex.result) as OpResult;
        const result = applyOp(c, op);
        q(c.db, 'INSERT INTO sync_ops(hid, client_id, op_id, result) VALUES (?,?,?,?)').run(c.hid, clientId, op.opId, JSON.stringify(result));
        return result;
      }, 'sync');
      results.push(res);
    }
    const hh = q(ctx.app.db, 'SELECT seq FROM households WHERE id = ?').get(ctx.hid) as { seq: number };
    return { results, cursor: hh.seq };
  });
}

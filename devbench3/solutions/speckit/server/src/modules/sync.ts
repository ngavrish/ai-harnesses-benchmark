import { rawRes, route } from '../core/http.js';
import { all, get, iterate, run, savepoint } from '../core/db.js';
import { ApiError, validation } from '../core/errors.js';
import { isInt, isObj, eqJson } from '../core/util.js';
import type { Ctx } from '../core/ctx.js';
import { currentSeq, getRow } from '../store/store.js';
import { currentBalances } from '../domain/core.js';
import { checkImmutable, createEntity, deleteEntity, isVisible, outputOf, updateEntity } from '../domain/ops.js';
import { def, defs, hooks } from '../domain/registry.js';
import { hctx } from './households.js';

function syncable(type: unknown): type is string {
  return typeof type === 'string' && ((defs.has(type) && def(type).syncable) || hooks.customSync.has(type));
}

route('GET', '/api/households/:hid/changes', (req) => {
  const ctx = hctx(req);
  const s = req.query.get('since') ?? '0';
  if (!/^\d+$/.test(s)) validation('since must be a non-negative integer');
  const since = Number(s);
  const cursor = currentSeq(ctx.hid);
  if (ctx.accounts !== null || ctx.entities !== null) {
    const acc = get<{ seq: number }>("SELECT seq FROM ents WHERE hid = ? AND type = 'access' AND id = ?", ctx.hid, ctx.userId);
    if (acc && since > 0 && since < acc.seq) throw new ApiError('RESYNC_REQUIRED', 'access changed, resync from 0');
  }
  const unrestricted = ctx.accounts === null && ctx.entities === null;
  let bal: Map<string, number> | null = null;
  const parts: string[] = [];
  for (const r of iterate<{ seq: number; type: string; id: string; deleted: number; data: string }>(
    `SELECT seq, type, id, deleted, data FROM ents WHERE hid = ? AND seq > ?
     UNION ALL SELECT seq, 'transaction' AS type, id, deleted, data FROM txs WHERE hid = ? AND seq > ?
     ORDER BY seq`,
    ctx.hid, since, ctx.hid, since,
  )) {
    if (r.deleted) {
      parts.push(JSON.stringify({ seq: r.seq, entity: r.type, id: r.id, deleted: true, data: null }));
      continue;
    }
    if (r.type === 'transaction' && unrestricted) {
      // stored transaction JSON is exactly the API representation: splice it without re-parsing
      parts.push(`{"seq":${r.seq},"entity":"transaction","id":${JSON.stringify(r.id)},"deleted":false,"data":${r.data}}`);
      continue;
    }
    let data = JSON.parse(r.data);
    if (r.type !== 'access' && !isVisible(ctx, r.type, data)) continue;
    if (r.type === 'account') {
      if (!bal) bal = currentBalances(ctx.hid);
      data = { ...data, balance: data.openingBalance + (bal.get(data.id) ?? 0) };
    } else if (r.type !== 'access' && def(r.type).output && r.type !== 'transaction') {
      data = outputOf(ctx, r.type, data);
    }
    parts.push(JSON.stringify({ seq: r.seq, entity: r.type, id: r.id, deleted: false, data }));
  }
  return rawRes(200, `{"cursor":${cursor},"changes":[${parts.join(',')}]}`, { 'Content-Type': 'application/json; charset=utf-8' });
});

/** fields changed on server after baseVersion */
export function changedSince(ctx: Ctx, type: string, id: string, baseVersion: number): Set<string> {
  const out = new Set<string>();
  for (const r of all<{ before: string | null; after: string | null }>(
    'SELECT before, after FROM audit WHERE hid = ? AND entity = ? AND id = ? AND seq IS NOT NULL ORDER BY n',
    ctx.hid, type, id,
  )) {
    if (!r.after) continue;
    const a = JSON.parse(r.after);
    if (a.version <= baseVersion) continue;
    const b = r.before ? JSON.parse(r.before) : {};
    for (const k of Object.keys(a)) {
      if (k === 'version' || k === 'id') continue;
      if (!eqJson(a[k], b[k])) out.add(k);
    }
  }
  return out;
}

function entityOut(ctx: Ctx, type: string, id: string): any {
  const custom = hooks.customSync.get(type);
  if (custom) return custom.output(ctx, id);
  const r = getRow(ctx.hid, type, id);
  if (!r || r.deleted || !isVisible(ctx, type, r.data)) return null;
  return outputOf(ctx, type, r.data);
}

function applyOp(ctx: Ctx, op: any): any {
  const type = op.entity as string;
  const id = op.id as string;
  const custom = hooks.customSync.get(type);
  if (custom) return custom.apply(ctx, op);
  if (op.action === 'create') {
    if (!isObj(op.data)) validation('data required');
    const e = createEntity(ctx, type, { ...op.data, id });
    return { status: 'applied', entity: outputOf(ctx, type, e) };
  }
  if (op.action === 'update') {
    const d = def(type);
    if (ctx.role === 'viewer') throw new ApiError('FORBIDDEN', 'read-only');
    const row = getRow(ctx.hid, type, id);
    if (!row || row.deleted || !isVisible(ctx, type, row.data) || (d.canModify && !d.canModify(ctx, row.data))) {
      throw new ApiError('NOT_FOUND', 'entity not found');
    }
    if (!isInt(op.baseVersion)) validation('baseVersion required');
    if (!isObj(op.data)) validation('data required');
    if (d.noUpdate) validation('entity cannot be updated');
    const cur = row.data;
    if (op.baseVersion > cur.version) validation('baseVersion is ahead of server');
    const patch: any = {};
    for (const f of d.fields) if (op.data[f] !== undefined) patch[f] = op.data[f];
    const conflicts: string[] = [];
    if (op.baseVersion < cur.version) {
      const changed = changedSince(ctx, type, id, op.baseVersion);
      for (const f of Object.keys(patch)) {
        if (changed.has(f)) {
          conflicts.push(f);
          delete patch[f];
        }
      }
    }
    checkImmutable(d, cur, patch);
    const e = updateEntity(ctx, type, id, patch);
    return conflicts.length
      ? { status: 'merged', conflicts, entity: outputOf(ctx, type, e) }
      : { status: 'applied', entity: outputOf(ctx, type, e) };
  }
  if (op.action === 'delete') {
    if (ctx.role === 'viewer') throw new ApiError('FORBIDDEN', 'read-only');
    const row = getRow(ctx.hid, type, id);
    if (!row || row.deleted) return { status: 'applied', entity: null };
    deleteEntity(ctx, type, id);
    return { status: 'applied', entity: null };
  }
  validation('unknown action');
}

route('POST', '/api/households/:hid/sync', (req) => {
  const ctx = hctx(req, 'sync');
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (typeof b.clientId !== 'string' || !b.clientId || b.clientId.length > 200) validation('clientId required');
  if (!Array.isArray(b.ops)) validation('ops must be an array');
  if (b.ops.length > 500) validation('at most 500 ops');
  const results: any[] = [];
  for (const op of b.ops) {
    const opId = isObj(op) && typeof op.opId === 'string' ? op.opId : null;
    if (opId) {
      const prev = get<{ result: string }>('SELECT result FROM sync_ops WHERE hid = ? AND client_id = ? AND op_id = ?', ctx.hid, b.clientId, opId);
      if (prev) {
        results.push(JSON.parse(prev.result));
        continue;
      }
    }
    let r: any;
    if (!isObj(op) || !opId || !syncable(op.entity) || !['create', 'update', 'delete'].includes(op.action) || typeof op.id !== 'string' || !op.id) {
      r = { opId, status: 'rejected', code: 'VALIDATION', entity: null };
    } else if (ctx.role === 'viewer') {
      r = { opId, status: 'rejected', code: 'FORBIDDEN', entity: entityOut(ctx, op.entity, op.id) };
    } else {
      try {
        r = { opId, ...savepoint(() => applyOp(ctx, op)) };
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        const extra: any = {};
        if (e.extra?.limit !== undefined) extra.limit = e.extra.limit;
        if (e.extra?.max !== undefined) extra.max = e.extra.max;
        r = { opId, status: 'rejected', code: e.code, ...extra, entity: entityOut(ctx, op.entity, op.id) };
      }
    }
    if (opId) run('INSERT INTO sync_ops (hid, client_id, op_id, result) VALUES (?, ?, ?, ?)', ctx.hid, b.clientId, opId, JSON.stringify(r));
    results.push(r);
  }
  return { results, cursor: currentSeq(ctx.hid) };
});

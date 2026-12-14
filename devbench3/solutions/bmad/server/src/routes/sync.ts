import { db } from '../db.js';
import { route, ok } from '../http.js';
import { ApiError, fail, forbidden, invalid, notFound } from '../lib/errors.js';
import { isInt, isObj, sha256Hex, stableStringify, type Obj } from '../lib/validate.js';
import { requireOwner, type Ctx } from '../context.js';
import { allEntityDefs, entityDef, loadEnt, writeEnt, ZERO_HASH, type EntityDef } from '../store.js';
import { applyPatch, createEnt, deleteEnt, isVisible, isWritable, present, removeEnt, syncUpdate } from '../crud.js';
import { accountBalance } from '../entities/account.js';
import { getSnapshotParts, syncHandler } from '../hooks.js';

function syncDef(type: unknown): EntityDef | null {
  if (typeof type !== 'string') return null;
  const d = entityDef(type);
  if (!d || d.sync === false) return null;
  return d;
}

/** serialized changes (fast path: stored JSON spliced without re-parsing) */
export function changesSinceRaw(ctx: Ctx, since: number): string {
  checkResync(ctx, since);
  const rows = db().iter<{ type: string; id: string; data: string; seq: number; deleted: number }>(
    'SELECT type, id, data, seq, deleted FROM ent WHERE hid = ? AND seq > ? ORDER BY seq',
    ctx.hid, since,
  );
  const parts: string[] = [];
  for (const r of rows) {
    const head = `{"seq":${r.seq},"entity":${JSON.stringify(r.type)},"id":${JSON.stringify(r.id)},`;
    if (r.deleted) {
      parts.push(head + '"deleted":true,"data":null}');
      continue;
    }
    if (r.type === 'access') {
      const { id: _id, version: _v, ...access } = JSON.parse(r.data);
      parts.push(head + '"deleted":false,"data":' + JSON.stringify(access) + '}');
      continue;
    }
    const def = entityDef(r.type);
    if (!def || def.sync === false) continue;
    if (!def.present && (ctx.access === null || !def.visible) && ctx.entAccess === null) {
      parts.push(head + '"deleted":false,"data":' + r.data + '}');
      continue;
    }
    const data = JSON.parse(r.data);
    if (!isVisible(ctx, def, data)) continue;
    parts.push(head + '"deleted":false,"data":' + JSON.stringify(present(ctx, def, data)) + '}');
  }
  return `{"cursor":${ctx.hh.seq},"changes":[${parts.join(',')}]}`;
}

function checkResync(ctx: Ctx, since: number): void {
  if (ctx.member) {
    const acc = db().get<{ seq: number }>("SELECT seq FROM ent WHERE hid = ? AND type = 'access' AND id = ?", ctx.hid, ctx.member.user_id);
    if (acc && acc.seq > since && since > 0) throw new ApiError('RESYNC_REQUIRED', 'access changed, resync from 0');
  }
}

export function changesSince(ctx: Ctx, since: number): Obj {
  checkResync(ctx, since);
  const rows = db().all<{ type: string; id: string; data: string; seq: number; deleted: number }>(
    'SELECT type, id, data, seq, deleted FROM ent WHERE hid = ? AND seq > ? ORDER BY seq',
    ctx.hid, since,
  );
  const changes: Obj[] = [];
  for (const r of rows) {
    if (r.deleted) {
      changes.push({ seq: r.seq, entity: r.type, id: r.id, deleted: true, data: null });
      continue;
    }
    const data = JSON.parse(r.data);
    if (r.type === 'access') {
      const { id: _id, version: _v, ...access } = data;
      changes.push({ seq: r.seq, entity: 'access', id: r.id, deleted: false, data: access });
      continue;
    }
    const def = entityDef(r.type);
    if (!def || def.sync === false) continue;
    if (!isVisible(ctx, def, data)) continue;
    changes.push({ seq: r.seq, entity: r.type, id: r.id, deleted: false, data: present(ctx, def, data) });
  }
  return { cursor: ctx.hh.seq, changes };
}

function currentVisible(ctx: Ctx, def: EntityDef | null, id: unknown): Obj | null {
  if (!def || typeof id !== 'string') return null;
  const d = loadEnt(ctx.hid, def.type, id);
  if (!d || !isVisible(ctx, def, d)) return null;
  return present(ctx, def, d);
}

function applyOp(ctx: Ctx, op: Obj): Obj {
  const def = syncDef(op.entity);
  if (!def) invalid('unknown entity');
  if (typeof op.id !== 'string' || !op.id) invalid('id required');
  if (ctx.role === 'viewer') forbidden('viewer');
  const custom = syncHandler(def.type);
  if (custom) return custom.apply(ctx, op);
  const action = op.action;
  if (action === 'create') {
    const data = isObj(op.data) ? { ...op.data, id: op.id } : op.data;
    if (def.type === 'budget' && isObj(data)) {
      // budget id is derived
    }
    const e = createEnt(ctx, def.type, data);
    return { status: 'applied', entity: present(ctx, def, e) };
  }
  if (action === 'update') {
    if (def.noUpdate) {
      const cur = loadEnt(ctx.hid, def.type, op.id);
      if (!cur || !isVisible(ctx, def, cur)) notFound('not found');
      invalid(`${def.type} cannot be updated`);
    }
    const r = syncUpdate(ctx, def.type, op.id, op.baseVersion, op.data ?? {});
    return { status: r.conflicts.length ? 'merged' : 'applied', conflicts: r.conflicts.length ? r.conflicts : undefined, entity: present(ctx, def, r.entity) };
  }
  if (action === 'delete') {
    const cur = loadEnt(ctx.hid, def.type, op.id);
    if (!cur) return { status: 'applied', entity: null };
    if (!isVisible(ctx, def, cur)) notFound('not found');
    deleteEnt(ctx, def.type, op.id);
    return { status: 'applied', entity: null };
  }
  invalid('action must be create, update or delete');
}

export function pushOps(ctx: Ctx, clientId: string, ops: Obj[]): Obj[] {
  const results: Obj[] = [];
  for (const op of ops) {
    const prevRes = db().get<{ result: string }>('SELECT result FROM sync_ops WHERE hid = ? AND client_id = ? AND op_id = ?', ctx.hid, clientId, op.opId);
    if (prevRes) {
      results.push(JSON.parse(prevRes.result));
      continue;
    }
    let res: Obj;
    try {
      res = db().savepoint(() => ({ opId: op.opId, ...applyOp(ctx, op) }));
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      const def = syncDef(op.entity);
      const custom = syncHandler(def?.type);
      res = { opId: op.opId, status: 'rejected', code: e.code, entity: custom ? custom.current(ctx, op.id) : currentVisible(ctx, def, op.id) };
      if (e.extra.limit !== undefined) {
        res.limit = e.extra.limit;
        res.max = e.extra.max;
      }
    }
    for (const k of Object.keys(res)) if (res[k] === undefined) delete res[k];
    db().run('INSERT INTO sync_ops (hid, client_id, op_id, result) VALUES (?, ?, ?, ?)', ctx.hid, clientId, op.opId, JSON.stringify(res));
    results.push(res);
  }
  return results;
}

/** state at seq N */
export function snapshotAt(ctx: Ctx, n: number): Obj {
  const rows = db().all<{ type: string; id: string; data: string | null; deleted: number; ord: number; s: number }>(
    `SELECT type, id, data, deleted, ord, MAX(seq) AS s FROM hist WHERE hid = ? AND seq <= ? GROUP BY type, id`,
    ctx.hid, n,
  );
  const byType = new Map<string, { data: Obj; ord: number }[]>();
  for (const r of rows) {
    if (r.deleted || !r.data) continue;
    let l = byType.get(r.type);
    if (!l) byType.set(r.type, (l = []));
    l.push({ data: JSON.parse(r.data), ord: r.ord });
  }
  const get = (t: string) => (byType.get(t) ?? []).sort((a, b) => a.ord - b.ord);
  const txs = get('transaction');
  const trades = get('trade');
  // balances at that moment
  const bal = new Map<string, number>();
  for (const { data: t } of txs) {
    if (t.type === 'income') bal.set(t.accountId, (bal.get(t.accountId) ?? 0) + t.amount);
    else if (t.type === 'expense') bal.set(t.accountId, (bal.get(t.accountId) ?? 0) - t.amount);
    else {
      bal.set(t.accountId, (bal.get(t.accountId) ?? 0) - t.amount);
      bal.set(t.toAccountId, (bal.get(t.toAccountId) ?? 0) + t.toAmount);
    }
  }
  for (const { data: t } of trades) {
    const cash = tradeCash(t);
    const delta = t.side === 'buy' ? -(cash + t.fee) : cash - t.fee;
    bal.set(t.accountId, (bal.get(t.accountId) ?? 0) + delta);
  }
  const out: Obj = {
    seq: n,
    accounts: get('account').map(({ data: a }) => ({ ...a, balance: a.openingBalance + (bal.get(a.id) ?? 0) })),
    categories: get('category').map((x) => x.data),
    transactions: txs
      .slice()
      .sort((a, b) => (a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.ord - a.ord))
      .map((x) => x.data),
    budgets: get('budget').map((x) => x.data).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    recurring: get('recurring').map((x) => x.data),
  };
  const parts = getSnapshotParts();
  for (const def of allEntityDefs()) {
    if (['account', 'category', 'transaction', 'budget', 'recurring'].includes(def.type)) continue;
    if (def.sync === false || parts.has(def.plural)) continue;
    const l = get(def.type).map((x) => x.data);
    if (def.sort) l.sort(def.sort);
    out[def.plural] = l;
  }
  for (const [key, fn] of parts) out[key] = fn(ctx, n);
  return out;
}

function tradeCash(t: Obj): number {
  // quantity string with up to 6 decimals * price (cents) rounded half away from zero
  const [ip, fp = ''] = String(t.quantity).split('.');
  const q = BigInt(ip + fp.padEnd(6, '0'));
  const p = q * BigInt(t.price);
  const qq = p / 1000000n;
  const r = p % 1000000n;
  return Number(r * 2n >= 1000000n ? qq + 1n : qq);
}

function undo(ctx: Ctx, n: number): Obj {
  const row = db().get<{ type: string; id: string; data: string | null; deleted: number; changed: string }>(
    'SELECT type, id, data, deleted, changed FROM hist WHERE hid = ? AND seq = ?', ctx.hid, n,
  );
  if (!row) invalid('no such change');
  const def = entityDef(row.type);
  if (!def || !def.undoable) invalid('this change cannot be undone');
  const after = row.data ? JSON.parse(row.data) : null;
  const beforeRow = db().get<{ data: string | null; deleted: number }>(
    'SELECT data, deleted FROM hist WHERE hid = ? AND type = ? AND id = ? AND seq < ? ORDER BY seq DESC LIMIT 1',
    ctx.hid, row.type, row.id, n,
  );
  const before = beforeRow && !beforeRow.deleted && beforeRow.data ? JSON.parse(beforeRow.data) : null;
  // visibility
  const cur = loadEnt(ctx.hid, row.type, row.id);
  for (const s of [after, before, cur]) if (s && !isWritable(ctx, def, s)) notFound('not found');
  if (db().get('SELECT 1 FROM undone WHERE hid = ? AND seq = ?', ctx.hid, n)) fail('ALREADY_UNDONE', 'already undone');
  const later = db().all<{ changed: string; deleted: number }>(
    'SELECT changed, deleted FROM hist WHERE hid = ? AND type = ? AND id = ? AND seq > ? ORDER BY seq',
    ctx.hid, row.type, row.id, n,
  );
  const laterChanged = new Set<string>();
  let laterDeleted = false;
  for (const l of later) {
    if (l.deleted) laterDeleted = true;
    for (const f of JSON.parse(l.changed) as string[]) laterChanged.add(f);
  }
  const changed: string[] = JSON.parse(row.changed);
  const prevSource = ctx.source;
  ctx.source = 'undo';
  let result: Obj | null;
  if (!before && after) {
    // undo create -> delete
    if (later.length > 0) {
      const conflicts = laterDeleted ? changed : changed.filter((f) => laterChanged.has(f));
      if (laterDeleted || conflicts.length) throw new ApiError('UNDO_CONFLICT', 'entity changed later', { conflicts });
    }
    if (!cur) throw new ApiError('UNDO_CONFLICT', 'entity no longer exists', { conflicts: changed });
    removeEnt(ctx, def, row.id, cur);
    result = null;
  } else if (before && !after) {
    // undo delete -> restore
    if (cur || later.length > 0) throw new ApiError('UNDO_CONFLICT', 'entity re-created later', { conflicts: Object.keys(before).filter((k) => k !== 'id' && k !== 'version') });
    const { id: _i, version: _v, ...rest } = before;
    const data = def.normalize(ctx, rest, null);
    def.refs?.(ctx, data, null);
    def.guard?.(ctx, null, data);
    def.conflicts?.(ctx, null, data);
    result = writeEnt(ctx, def.type, row.id, data)!.next;
  } else if (before && after) {
    if (laterDeleted || !cur) throw new ApiError('UNDO_CONFLICT', 'entity deleted later', { conflicts: changed });
    const conflicts = changed.filter((f) => laterChanged.has(f));
    if (conflicts.length) throw new ApiError('UNDO_CONFLICT', 'fields changed later', { conflicts });
    const patch: Obj = {};
    for (const f of changed) patch[f] = before[f] === undefined ? null : before[f];
    // server-only fields restored directly
    const merged = { ...cur, ...patch };
    delete merged.id;
    delete merged.version;
    const data = def.normalize(ctx, merged, cur);
    for (const f of def.serverFields ?? []) if (f in patch) data[f] = patch[f];
    def.refs?.(ctx, data, cur);
    def.guard?.(ctx, cur, data);
    def.conflicts?.(ctx, cur, data);
    const w = writeEnt(ctx, def.type, row.id, data);
    result = w ? w.next : cur;
  } else {
    invalid('nothing to undo');
  }
  ctx.source = prevSource;
  db().run('INSERT INTO undone (hid, seq) VALUES (?, ?)', ctx.hid, n);
  return { reverted: [result ? present(ctx, def, result) : null], seq: ctx.hh.seq };
}

export function verifyAudit(hid: string): Obj {
  let prev = ZERO_HASH;
  let last = 0;
  for (const r of db().iter<{ n: number; entry: string; hash: string }>('SELECT n, entry, hash FROM audit WHERE hid = ? ORDER BY n', hid)) {
    let e: Obj;
    try {
      e = JSON.parse(r.entry);
    } catch {
      return { ok: false, brokenAt: r.n };
    }
    if (e.n !== r.n || e.n !== last + 1 || e.prevHash !== prev) return { ok: false, brokenAt: r.n };
    const h = sha256Hex(prev + '\n' + stableStringify(e));
    if (h !== r.hash) return { ok: false, brokenAt: r.n };
    prev = r.hash;
    last = r.n;
  }
  return { ok: true, last };
}

export function registerSyncRoutes(): void {
  const H = '/api/households/:hid';
  route('GET', `${H}/changes`, (r) => {
    const s = r.query.get('since') ?? '0';
    if (!/^\d+$/.test(s)) invalid('since must be a non-negative integer');
    return { status: 200, raw: changesSinceRaw(r.ctx, Number(s)), headers: { 'Content-Type': 'application/json; charset=utf-8' } };
  });

  route('POST', `${H}/sync`, (r) => {
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    if (typeof b.clientId !== 'string' || !b.clientId || b.clientId.length > 200) invalid('clientId required');
    if (!Array.isArray(b.ops) || b.ops.length > 500) invalid('ops must be an array of at most 500');
    for (const op of b.ops) {
      if (!isObj(op) || typeof op.opId !== 'string' || !op.opId || op.opId.length > 200) invalid('each op needs opId');
    }
    const ctx = r.ctx;
    ctx.source = 'sync';
    const results = pushOps(ctx, b.clientId, b.ops);
    return ok({ results, cursor: ctx.hh.seq });
  });

  route('GET', `${H}/snapshot`, (r) => {
    requireOwner(r.ctx);
    const s = r.query.get('seq');
    if (s === null || !/^-?\d+$/.test(s)) invalid('seq required');
    const n = Number(s);
    if (n < 0 || n > r.ctx.hh.seq) invalid('seq out of range');
    return ok(snapshotAt(r.ctx, n));
  });

  route('GET', `${H}/audit`, (r) => {
    requireOwner(r.ctx);
    const a = r.query.get('after') ?? '0';
    const l = r.query.get('limit') ?? '100';
    if (!/^\d+$/.test(a)) invalid('after must be >= 0');
    if (!/^\d+$/.test(l) || +l < 1 || +l > 1000) invalid('limit must be 1..1000');
    const rows = db().all<{ entry: string; hash: string }>('SELECT entry, hash FROM audit WHERE hid = ? AND n > ? ORDER BY n LIMIT ?', r.ctx.hid, +a, +l);
    const deleted = new Set(db().all<{ id: string }>('SELECT id FROM users WHERE deleted = 1').map((u) => u.id));
    const entries = rows.map((x) => {
      const e = JSON.parse(x.entry);
      if (deleted.has(e.actor)) e.actor = 'deleted-user';
      return { ...e, hash: x.hash };
    });
    return ok({ entries, last: r.ctx.hh.audit_n });
  });

  route('GET', `${H}/audit/verify`, (r) => {
    requireOwner(r.ctx);
    return ok(verifyAudit(r.ctx.hid));
  });

  route('POST', `${H}/undo`, (r) => {
    const ctx = r.ctx;
    if (ctx.role === 'viewer') forbidden('viewer');
    const b = r.body;
    if (!isObj(b) || !isInt(b.seq) || b.seq < 1 || b.seq > ctx.hh.seq) invalid('seq must be a valid change number');
    return ok(undo(ctx, b.seq));
  });

  void accountBalance;
  void applyPatch;
}

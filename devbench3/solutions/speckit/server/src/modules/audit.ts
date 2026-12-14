import { route } from '../core/http.js';
import { all, get, iterate, run } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { canon, isInt, isObj, sha256, eqJson } from '../core/util.js';
import { requireOwner, requireWriter } from '../core/ctx.js';
import { commit, currentSeq, getRow, TX } from '../store/store.js';
import { def, defs } from '../domain/registry.js';
import { deleteEntity, isVisible, outputOf, updateEntity } from '../domain/ops.js';
import { tradeEffect, txEffect } from '../domain/core.js';
import { hooks } from '../domain/registry.js';
import { countLive } from '../store/store.js';
import { hctx } from './households.js';

const ZERO = '0'.repeat(64);

interface AuditRow { n: number; seq: number | null; at: string; actor: string; source: string; entity: string; id: string; action: string; before: string | null; after: string | null; prev_hash: string; hash: string }

function entryOf(r: AuditRow): any {
  return {
    n: r.n,
    at: r.at,
    actor: r.actor,
    source: r.source,
    entity: r.entity,
    id: r.id,
    action: r.action,
    before: r.before ? JSON.parse(r.before) : null,
    after: r.after ? JSON.parse(r.after) : null,
    prevHash: r.prev_hash,
  };
}

route('GET', '/api/households/:hid/audit', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const a = req.query.get('after') ?? '0';
  const l = req.query.get('limit') ?? '100';
  if (!/^\d+$/.test(a)) validation('after must be integer');
  if (!/^\d+$/.test(l) || Number(l) < 1 || Number(l) > 1000) validation('limit must be 1-1000');
  const rows = all<AuditRow>('SELECT * FROM audit WHERE hid = ? AND n > ? ORDER BY n LIMIT ?', ctx.hid, Number(a), Number(l));
  const userExists = new Map<string, boolean>();
  const entries = rows.map((r) => {
    const e = { ...entryOf(r), hash: r.hash };
    if (e.actor !== 'system') {
      let ex = userExists.get(e.actor);
      if (ex === undefined) {
        ex = !!get('SELECT 1 FROM users WHERE id = ?', e.actor);
        userExists.set(e.actor, ex);
      }
      if (!ex) e.actor = 'deleted-user';
    }
    return e;
  });
  const last = get<{ m: number | null }>('SELECT MAX(n) m FROM audit WHERE hid = ?', ctx.hid)?.m ?? 0;
  return { entries, last };
});

route('GET', '/api/households/:hid/audit/verify', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  let prev = ZERO;
  let expectN = 1;
  let last = 0;
  for (const r of iterate<AuditRow>('SELECT * FROM audit WHERE hid = ? ORDER BY n', ctx.hid)) {
    const e = entryOf(r);
    const h = sha256(r.prev_hash + '\n' + canon(e));
    if (r.n !== expectN || r.prev_hash !== prev || h !== r.hash) return { ok: false, brokenAt: r.n };
    prev = r.hash;
    expectN++;
    last = r.n;
  }
  return { ok: true, last };
});

// ---------- snapshot ----------
const PLURAL: Record<string, string> = {
  account: 'accounts', category: 'categories', transaction: 'transactions', budget: 'budgets', recurring: 'recurring',
  rule: 'rules', settlement: 'settlements', trade: 'trades', loan: 'loans', entity: 'entities', ownership: 'ownerships',
  asset: 'assets', valuation: 'valuations', fundflow: 'fundflows', vendor: 'vendors', bill: 'bills', event: 'events',
};
export function pluralOf(type: string): string {
  return PLURAL[type] ?? type + 's';
}

route('GET', '/api/households/:hid/snapshot', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const s = req.query.get('seq');
  if (s === null || !/^-?\d+$/.test(s)) validation('seq must be an integer');
  const N = Number(s);
  if (N < 0 || N > currentSeq(ctx.hid)) validation('seq out of range');
  const state = new Map<string, { type: string; first: number; after: any }>();
  for (const r of iterate<{ seq: number; entity: string; id: string; after: string | null }>(
    'SELECT seq, entity, id, after FROM audit WHERE hid = ? AND seq IS NOT NULL AND seq <= ? ORDER BY seq',
    ctx.hid, N,
  )) {
    const k = r.entity + '|' + r.id;
    const cur = state.get(k);
    state.set(k, { type: r.entity, first: cur?.first ?? r.seq, after: r.after });
  }
  const out: Record<string, any[]> = { accounts: [], categories: [], transactions: [], budgets: [], recurring: [], leases: [] };
  for (const [t, d] of defs) if (d.syncable && !(pluralOf(t) in out)) out[pluralOf(t)] = [];
  const lists = new Map<string, Array<{ first: number; obj: any }>>();
  for (const v of state.values()) {
    if (!v.after) continue;
    if (!defs.has(v.type)) continue;
    let l = lists.get(v.type);
    if (!l) lists.set(v.type, (l = []));
    const obj = JSON.parse(v.after);
    // CHANGE4 §1: lease contracts of legal entities hidden from the member are not shown
    if (v.type === 'lease' && !isVisible(ctx, 'lease', obj)) continue;
    l.push({ first: v.first, obj });
  }
  for (const [t, l] of lists) {
    if (t === TX) l.sort((a, b) => (a.obj.date < b.obj.date ? 1 : a.obj.date > b.obj.date ? -1 : b.first - a.first));
    else if (t === 'budget') l.sort((a, b) => (a.obj.id < b.obj.id ? -1 : a.obj.id > b.obj.id ? 1 : 0));
    else l.sort((a, b) => a.first - b.first);
    out[pluralOf(t)] = l.map((x) => x.obj);
  }
  // balances at that moment
  const bal = new Map<string, number>();
  for (const t of out.transactions) txEffect(t, 1, (a, d) => bal.set(a, (bal.get(a) ?? 0) + d));
  for (const t of out.trades ?? []) bal.set(t.accountId, (bal.get(t.accountId) ?? 0) + tradeEffect(t));
  out.accounts = out.accounts.map((a) => ({ ...a, balance: a.openingBalance + (bal.get(a.id) ?? 0) }));
  return { seq: N, ...out };
});

// ---------- undo ----------
registerUndone();
function registerUndone(): void {}

const UNDOABLE = new Set(['account', 'category', 'transaction', 'budget', 'recurring', 'rule']);

function diffFields(a: any, b: any): string[] {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  const out: string[] = [];
  for (const k of keys) {
    if (k === 'version' || k === 'id') continue;
    if (!eqJson(a?.[k], b?.[k])) out.push(k);
  }
  return out;
}

route('POST', '/api/households/:hid/undo', (req) => {
  const ctx = hctx(req, 'undo');
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b) || !isInt(b.seq) || b.seq < 1) validation('seq must be a positive integer');
  const N = b.seq;
  const row = get<AuditRow>('SELECT * FROM audit WHERE hid = ? AND seq = ?', ctx.hid, N);
  if (!row || !UNDOABLE.has(row.entity)) validation('no undoable change with this seq');
  const type = row.entity;
  const d = def(type);
  const cur = getRow(ctx.hid, type, row.id);
  const before = row.before ? JSON.parse(row.before) : null;
  const after = row.after ? JSON.parse(row.after) : null;
  // visibility
  const probe = cur?.data ?? after ?? before;
  if (probe && !isVisible(ctx, type, probe)) fail('NOT_FOUND', 'entity not found');
  if (get('SELECT 1 FROM undone WHERE hid = ? AND seq = ?', ctx.hid, N)) fail('ALREADY_UNDONE', 'already undone');
  const later = all<{ before: string | null; after: string | null; action: string }>(
    'SELECT before, after, action FROM audit WHERE hid = ? AND entity = ? AND id = ? AND seq > ? ORDER BY seq',
    ctx.hid, type, row.id, N,
  );
  const changedByN = row.action === 'update' ? diffFields(before, after) : Object.keys(row.action === 'create' ? after : before).filter((k) => k !== 'id' && k !== 'version');
  const laterFields = new Set<string>();
  let deletedLater = false;
  for (const l of later) {
    if (l.action === 'delete') deletedLater = true;
    for (const f of diffFields(l.before ? JSON.parse(l.before) : null, l.after ? JSON.parse(l.after) : null)) laterFields.add(f);
  }
  const conflicts = changedByN.filter((f) => laterFields.has(f));
  if (row.action !== 'delete' && (deletedLater || !cur || cur.deleted)) throw new ApiError('UNDO_CONFLICT', 'entity was deleted later', { conflicts });
  if (conflicts.length) throw new ApiError('UNDO_CONFLICT', 'entity changed later', { conflicts });
  let result: any = null;
  if (row.action === 'create') {
    deleteEntity(ctx, type, row.id);
    result = null;
  } else if (row.action === 'update') {
    const patch: any = {};
    for (const f of changedByN) patch[f] = before[f] === undefined ? null : before[f];
    const serverOnly = (d.serverFields ?? []).filter((f) => f in patch);
    if (serverOnly.length) {
      const merged = { ...cur!.data, ...patch };
      const { id: _i, version: _v, ...rest } = merged;
      const norm = d.normalize(ctx, rest, cur!.data);
      for (const f of serverOnly) norm[f] = patch[f];
      d.validate?.(ctx, norm, cur!.data, row.id);
      result = commit(ctx, type, row.id, cur!.data, norm);
    } else result = updateEntity(ctx, type, row.id, patch);
  } else {
    // restore deleted entity
    if (cur && !cur.deleted) throw new ApiError('UNDO_CONFLICT', 'entity exists', { conflicts: [] });
    const { id: _i, version: _v, ...rest } = before;
    const norm = d.normalize(ctx, rest, null);
    for (const f of d.serverFields ?? []) if (f in rest) norm[f] = rest[f];
    d.validate?.(ctx, norm, null, row.id);
    if (type === 'account') hooks.checkLimit(ctx, 'accounts', countLive(ctx.hid, 'account'));
    if (type === 'recurring') hooks.checkLimit(ctx, 'recurring', countLive(ctx.hid, 'recurring'));
    if (type === 'rule') hooks.checkLimit(ctx, 'rules', countLive(ctx.hid, 'rule'));
    result = commit(ctx, type, row.id, null, norm);
  }
  run('INSERT INTO undone (hid, seq) VALUES (?, ?)', ctx.hid, N);
  return { reverted: [result ? outputOf(ctx, type, result) : null], seq: currentSeq(ctx.hid) };
});

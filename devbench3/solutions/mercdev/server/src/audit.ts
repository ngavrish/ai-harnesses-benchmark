import { KINDS, kind, requireOwner, requireWrite, getRow, out, updateEnt, deleteEnt, writeEnt } from './core.js';
import { route, H, hctx } from './http.js';
import { fail, v, isInt, canon, sha256, ApiError } from './util.js';
import { txEffects, validateTx } from './ledger.js';

route('GET', H + '/audit', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const after = r.query.after === undefined ? 0 : Number(r.query.after);
  const limit = r.query.limit === undefined ? 100 : Number(r.query.limit);
  if (!Number.isInteger(after) || after < 0) v('after invalid');
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) v('limit must be 1..1000');
  const users = new Set<string>();
  const entries = ctx.db.all<{ entry: string }>('SELECT entry FROM audit WHERE hid=? AND n>? ORDER BY n LIMIT ?', ctx.hh.id, after, limit).map((x) => JSON.parse(x.entry));
  for (const e of entries) if (e.actor !== 'system') users.add(e.actor);
  const live = new Set<string>();
  for (const u of users) if (ctx.db.get('SELECT 1 FROM users WHERE id=?', u)) live.add(u);
  for (const e of entries) if (e.actor !== 'system' && !live.has(e.actor)) e.actor = 'deleted-user';
  const last = ctx.db.get<{ audit_n: number }>('SELECT audit_n FROM households WHERE id=?', ctx.hh.id)!.audit_n;
  return { entries, last };
});

route('GET', H + '/audit/verify', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  let prev = '0'.repeat(64);
  let n = 0;
  for (const row of ctx.db.all<{ n: number; entry: string }>('SELECT n, entry FROM audit WHERE hid=? ORDER BY n', ctx.hh.id)) {
    const e = JSON.parse(row.entry);
    const hash = e.hash;
    delete e.hash;
    if (row.n !== n + 1 || e.n !== row.n || e.prevHash !== prev || sha256(prev + '\n' + canon(e)) !== hash) return { ok: false, brokenAt: row.n };
    prev = hash;
    n = row.n;
  }
  return { ok: true, last: n };
});

// ---------------- snapshot ----------------
const SNAP_KINDS: [string, string][] = [
  ['account', 'accounts'], ['category', 'categories'], ['transaction', 'transactions'], ['budget', 'budgets'], ['recurring', 'recurring'],
  ['rule', 'rules'], ['settlement', 'settlements'], ['trade', 'trades'], ['loan', 'loans'], ['entity', 'entities'], ['ownership', 'ownerships'],
  ['asset', 'assets'], ['valuation', 'valuations'], ['fundflow', 'fundflows'], ['vendor', 'vendors'], ['bill', 'bills'], ['event', 'events'], ['lease', 'leases'],
];

export const snapshotHooks: { tradeCash?: (t: any) => [string, number] } = {};

route('GET', H + '/snapshot', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const seq = Number(r.query.seq);
  if (r.query.seq === undefined || !Number.isInteger(seq) || seq < 0 || seq > ctx.hh.seq) v('seq out of range');
  const ords = new Map(ctx.db.all<{ kind: string; id: string; ord: number }>('SELECT kind, id, ord FROM ent WHERE hid=?', ctx.hh.id).map((x) => [x.kind + ':' + x.id, x.ord]));
  const rows = ctx.db
    .all<{ kind: string; id: string; data: string | null; ms: number }>('SELECT kind, id, data, MAX(seq) ms FROM hist WHERE hid=? AND seq<=? GROUP BY kind, id', ctx.hh.id, seq)
    .filter((x) => x.data !== null)
    .map((x) => ({ kind: x.kind, id: x.id, data: x.data as string, ord: ords.get(x.kind + ':' + x.id) ?? 0 }))
    .sort((a, b) => a.ord - b.ord);
  // Leases migrated from the previous version have no history: their migrated state holds from the seq they were migrated at.
  const seen = new Set(rows.map((x) => x.kind + ':' + x.id));
  for (const b of ctx.db.all<{ id: string; data: string }>('SELECT id, data FROM lease_base WHERE hid=? AND seq<=?', ctx.hh.id, seq))
    if (!seen.has('lease:' + b.id)) rows.push({ kind: 'lease', id: b.id, data: b.data, ord: ords.get('lease:' + b.id) ?? 0 });
  rows.sort((a, b) => a.ord - b.ord);
  const by = new Map<string, any[]>();
  for (const row of rows) {
    let a = by.get(row.kind);
    if (!a) by.set(row.kind, (a = []));
    const d = JSON.parse(row.data);
    d.__ord = row.ord;
    a.push(d);
  }
  const res: any = { seq };
  const bal = new Map<string, number>();
  for (const t of by.get('transaction') ?? []) for (const [a, x] of txEffects(t)) bal.set(a, (bal.get(a) ?? 0) + x);
  for (const t of by.get('trade') ?? []) {
    if (snapshotHooks.tradeCash) {
      const [a, x] = snapshotHooks.tradeCash(t);
      bal.set(a, (bal.get(a) ?? 0) + x);
    }
  }
  for (const [k, plural] of SNAP_KINDS) {
    let list = by.get(k) ?? [];
    const def = KINDS.get(k);
    if (def?.visible) list = list.filter((d) => def.visible!(ctx, d));
    if (k === 'transaction') list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.__ord - a.__ord));
    if (k === 'budget') list.sort((a, b) => (a.id < b.id ? -1 : 1));
    list = list.map((d) => {
      delete d.__ord;
      if (k === 'account') return { ...d, entityId: d.entityId ?? null, reconciledThrough: d.reconciledThrough ?? null, balance: d.openingBalance + (bal.get(d.id) ?? 0) };
      if (k === 'transaction' || k === 'entity' || k === 'lease') return out(ctx, k, d);
      return d;
    });
    res[plural] = list;
  }
  return res;
});

// ---------------- undo ----------------
const UNDOABLE = new Set(['account', 'category', 'transaction', 'budget', 'recurring', 'rule']);
function diffFields(a: any, b: any): string[] {
  const f: string[] = [];
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) if (k !== 'version' && canon(a?.[k]) !== canon(b?.[k])) f.push(k);
  return f;
}

route('POST', H + '/undo', (r) => {
  const ctx = hctx(r, 'undo');
  requireWrite(ctx);
  const n = r.body?.seq;
  if (!isInt(n) || n < 1 || n > ctx.hh.seq) v('seq out of range');
  const h = ctx.db.get<any>('SELECT * FROM hist WHERE hid=? AND seq=?', ctx.hh.id, n);
  if (!h) fail('NOT_FOUND', 'change not found');
  if (!UNDOABLE.has(h.kind)) v('change cannot be undone');
  const def = kind(h.kind);
  const after = h.data ? JSON.parse(h.data) : null;
  const prevRow = ctx.db.get<any>('SELECT data FROM hist WHERE hid=? AND kind=? AND id=? AND seq<? ORDER BY seq DESC LIMIT 1', ctx.hh.id, h.kind, h.id, n);
  const before = prevRow?.data ? JSON.parse(prevRow.data) : null;
  // visibility (restricted members)
  for (const s of [before, after]) if (s && def.visible && !def.visible(ctx, s)) fail('NOT_FOUND', 'not found');
  if (ctx.db.get('SELECT 1 FROM undone WHERE hid=? AND seq=?', ctx.hh.id, n)) fail('ALREADY_UNDONE', 'already undone');
  const changedByN = diffFields(before, after);
  const later = ctx.db.all<{ data: string | null }>('SELECT data FROM hist WHERE hid=? AND kind=? AND id=? AND seq>? ORDER BY seq', ctx.hh.id, h.kind, h.id, n);
  const cur = getRow(ctx, h.kind, h.id);
  const curState = cur && !cur.deleted ? cur.data : null;
  const conflicts = new Set<string>();
  let prev = after;
  for (const l of later) {
    const d = l.data ? JSON.parse(l.data) : null;
    for (const f of diffFields(prev, d)) if (changedByN.includes(f) || !d || !prev) conflicts.add(f);
    prev = d;
  }
  if (after && !curState) throw new ApiError('UNDO_CONFLICT', 'entity was deleted', { conflicts: [...conflicts].sort() });
  if (!after && curState) throw new ApiError('UNDO_CONFLICT', 'entity exists again', { conflicts: diffFields(null, curState).sort() });
  if (conflicts.size) throw new ApiError('UNDO_CONFLICT', 'entity changed later', { conflicts: [...conflicts].sort() });
  let result: any = null;
  if (!before) {
    deleteEnt(ctx, h.kind, curState);
  } else if (!after) {
    const restore = { ...before };
    delete restore.version;
    // validate references/uniqueness, but write the saved state back unchanged (no rules, server fields kept)
    if (h.kind === 'transaction') validateTx(ctx, restore);
    else def.create(ctx, { ...restore, id: h.id }, h.id);
    const full = restore;
    def.guard?.(ctx, null, full);
    def.limit?.(ctx);
    result = writeEnt(ctx, h.kind, h.id, full);
  } else {
    const patch: any = {};
    for (const f of changedByN) patch[f] = before[f];
    const next = { ...curState, ...patch };
    const fields = new Set(def.fields);
    const userPatch: any = {};
    const serverPatch: any = {};
    for (const f of Object.keys(patch)) (fields.has(f) ? userPatch : serverPatch)[f] = patch[f];
    result = Object.keys(userPatch).length ? updateEnt(ctx, h.kind, curState, userPatch) : curState;
    if (Object.keys(serverPatch).length) {
      const merged = { ...result, ...serverPatch };
      delete merged.version;
      def.guard?.(ctx, result, merged);
      result = writeEnt(ctx, h.kind, h.id, merged);
    }
    void next;
    if (result === curState) result = writeEnt(ctx, h.kind, h.id, (() => { const x = { ...curState }; delete x.version; return x; })());
  }
  ctx.db.run('INSERT INTO undone(hid,seq) VALUES(?,?)', ctx.hh.id, n);
  return { reverted: [result ? out(ctx, h.kind, result) : null], seq: ctx.hh.seq };
});

export { KINDS };

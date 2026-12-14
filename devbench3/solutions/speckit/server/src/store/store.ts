import { all, get, run, onBeforeCommit, inTx, registerTxState } from '../core/db.js';
import type { Ctx } from '../core/ctx.js';
import { nowIso } from '../core/clock.js';
import { canon, sha256 } from '../core/util.js';

export interface Row {
  id: string;
  type: string;
  ord: number;
  seq: number;
  version: number;
  deleted: boolean;
  data: any;
}

// ---- per-transaction household counters ----
interface HState { seq: number; auditN: number; auditHash: string; dirty: boolean }
let hstate = new Map<string, HState>();
const changedHids = new Set<string>();
// read cache for non-transaction entities within a transaction
let cache = new Map<string, any[]>();
registerTxState({
  snapshot: () => null,
  restore: () => {
    cache = new Map();
  },
  reset: () => {
    cache = new Map();
  },
});
registerTxState({
  snapshot: () => new Map([...hstate].map(([k, v]) => [k, { ...v }])),
  restore: (s: Map<string, HState>) => {
    hstate = s;
  },
  reset: () => {
    hstate = new Map();
    changedHids.clear();
  },
});

const ZERO = '0'.repeat(64);

function state(hid: string): HState {
  let s = hstate.get(hid);
  if (!s) {
    const r = get<{ seq: number; audit_n: number; audit_hash: string | null }>('SELECT seq, audit_n, audit_hash FROM households WHERE id = ?', hid);
    s = { seq: r?.seq ?? 0, auditN: r?.audit_n ?? 0, auditHash: r?.audit_hash ?? ZERO, dirty: false };
    if (hstate.size === 0) onBeforeCommit(flush);
    hstate.set(hid, s);
  }
  return s;
}

function flush(): void {
  for (const [hid, s] of hstate) {
    if (!s.dirty) continue;
    run('UPDATE households SET seq = ?, audit_n = ?, audit_hash = ? WHERE id = ?', s.seq, s.auditN, s.auditHash, hid);
  }
  for (const hid of changedHids) {
    const s = hstate.get(hid);
    run('INSERT INTO bus (hid, kind, data, created) VALUES (?, ?, ?, ?)', hid, 'changes', String(s?.seq ?? 0), Date.now());
  }
  hstate = new Map();
  changedHids.clear();
}

export function currentSeq(hid: string): number {
  if (inTx()) return state(hid).seq;
  return get<{ seq: number }>('SELECT seq FROM households WHERE id = ?', hid)?.seq ?? 0;
}

export function nextSeq(hid: string): number {
  const s = state(hid);
  s.seq += 1;
  s.dirty = true;
  changedHids.add(hid);
  return s.seq;
}

export function audit(ctx: Ctx, entity: string, id: string, action: 'create' | 'update' | 'delete', before: any, after: any, seq: number | null): void {
  const s = state(ctx.hid);
  const n = s.auditN + 1;
  const entry = {
    n,
    at: nowIso(),
    actor: ctx.userId,
    source: ctx.source,
    entity,
    id,
    action,
    before: before ?? null,
    after: after ?? null,
    prevHash: s.auditHash,
  };
  const hash = sha256(entry.prevHash + '\n' + canon(entry));
  run(
    'INSERT INTO audit (hid, n, seq, at, actor, source, entity, id, action, before, after, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    ctx.hid, n, seq, entry.at, entry.actor, entry.source, entity, id, action,
    before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after), entry.prevHash, hash,
  );
  s.auditN = n;
  s.auditHash = hash;
  s.dirty = true;
}

// ---- change listeners ----
export type ChangeListener = (ctx: Ctx, type: string, id: string, before: any, after: any, seq: number) => void;
const listeners: ChangeListener[] = [];
export function onChange(l: ChangeListener): void {
  listeners.push(l);
}

// ---- rows ----
export const TX = 'transaction';

function parseRow(r: any, type: string): Row {
  return { id: r.id, type, ord: r.ord, seq: r.seq, version: r.version, deleted: !!r.deleted, data: JSON.parse(r.data) };
}

export function getRow(hid: string, type: string, id: string): Row | null {
  if (type === TX) {
    const r = get('SELECT id, ord, seq, version, deleted, data FROM txs WHERE hid = ? AND id = ?', hid, id);
    return r ? parseRow(r, type) : null;
  }
  const r = get('SELECT id, ord, seq, version, deleted, data FROM ents WHERE hid = ? AND type = ? AND id = ?', hid, type, id);
  return r ? parseRow(r, type) : null;
}

export function getLive(hid: string, type: string, id: string): any | null {
  if (typeof id !== 'string') return null;
  if (type !== TX && inTx() && (type === 'account' || type === 'category' || type === 'rule' || type === 'entity')) {
    return listLive(hid, type).find((e) => e.id === id) ?? null;
  }
  const r = getRow(hid, type, id);
  return r && !r.deleted ? r.data : null;
}

export function listLive(hid: string, type: string): any[] {
  const key = hid + '|' + type;
  if (inTx()) {
    const c = cache.get(key);
    if (c) return c;
  }
  const list = all<{ data: string }>('SELECT data FROM ents WHERE hid = ? AND type = ? AND deleted = 0 ORDER BY ord', hid, type).map((r) =>
    JSON.parse(r.data),
  );
  if (inTx()) cache.set(key, list);
  return list;
}

export function countLive(hid: string, type: string): number {
  if (type === TX) return get<{ c: number }>('SELECT COUNT(*) c FROM txs WHERE hid = ? AND deleted = 0', hid)?.c ?? 0;
  return get<{ c: number }>('SELECT COUNT(*) c FROM ents WHERE hid = ? AND type = ? AND deleted = 0', hid, type)?.c ?? 0;
}

export function ordOf(hid: string, type: string, id: string): number {
  const r = getRow(hid, type, id);
  return r?.ord ?? 0;
}

function txCols(d: any): any[] {
  return [
    d.date, d.type, d.accountId, d.toAccountId ?? null, d.amount, d.toAmount ?? null,
    String(d.payee ?? '').toLowerCase(), String(d.note ?? '').toLowerCase(),
    ',' + (d.splits ?? []).map((s: any) => s.categoryId).join(',') + ',',
    ',' + (d.tags ?? []).join(',') + ',',
    d.pending ? 1 : 0, d.bankId ?? null, d.recurringId ?? null,
  ];
}

function writeRow(hid: string, type: string, id: string, ord: number, seq: number, version: number, deleted: boolean, data: any): void {
  const json = JSON.stringify(data);
  if (type === TX) {
    run(
      `INSERT INTO txs (hid, id, ord, seq, version, deleted, date, type, account_id, to_account_id, amount, to_amount, payee, note, cats, tags, pending, bank_id, recurring_id, data)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(hid, id) DO UPDATE SET ord=excluded.ord, seq=excluded.seq, version=excluded.version, deleted=excluded.deleted, date=excluded.date, type=excluded.type,
       account_id=excluded.account_id, to_account_id=excluded.to_account_id, amount=excluded.amount, to_amount=excluded.to_amount, payee=excluded.payee, note=excluded.note,
       cats=excluded.cats, tags=excluded.tags, pending=excluded.pending, bank_id=excluded.bank_id, recurring_id=excluded.recurring_id, data=excluded.data`,
      hid, id, ord, seq, version, deleted ? 1 : 0, ...txCols(data), json,
    );
  } else {
    run(
      `INSERT INTO ents (hid, type, id, ord, seq, version, deleted, data) VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT(hid, type, id) DO UPDATE SET ord=excluded.ord, seq=excluded.seq, version=excluded.version, deleted=excluded.deleted, data=excluded.data`,
      hid, type, id, ord, seq, version, deleted ? 1 : 0, json,
    );
  }
}

export interface CommitOpts {
  audit?: boolean; // default true
  auditEntity?: string;
}

/**
 * Persist a change of one entity. before=null → create (or restore if a deleted row exists); after=null → delete.
 * Returns the stored state (with version) or null.
 */
export function commit(ctx: Ctx, type: string, id: string, before: any | null, after: any | null, opts: CommitOpts = {}): any | null {
  const seq = nextSeq(ctx.hid);
  if (type !== TX) cache.delete(ctx.hid + '|' + type);
  const existing = getRow(ctx.hid, type, id);
  let action: 'create' | 'update' | 'delete';
  let stored: any = null;
  if (after === null) {
    action = 'delete';
    const last = existing?.data ?? before;
    writeRow(ctx.hid, type, id, existing?.ord ?? seq, seq, existing?.version ?? 0, true, last);
  } else {
    const prevVersion = existing ? existing.version : 0;
    action = before === null ? 'create' : 'update';
    stored = { ...after, id, version: prevVersion + 1 };
    if ('version' in after === false) {
      // keep key order stable: put version at the end
    }
    writeRow(ctx.hid, type, id, existing?.ord ?? seq, seq, stored.version, false, stored);
  }
  if (opts.audit !== false) audit(ctx, opts.auditEntity ?? type, id, action, before, stored, seq);
  for (const l of listeners) l(ctx, type, id, before, stored, seq);
  return stored;
}

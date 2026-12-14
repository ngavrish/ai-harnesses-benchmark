import crypto from 'node:crypto';
import { q } from '../db.js';
import { changeListeners, getDef, type WriteCtx } from './registry.js';

export const ZERO_HASH = '0'.repeat(64);

/** JSON with object keys sorted by code point, no whitespace. */
export function canon(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : canon(x))).join(',') + ']';
  const keys = Object.keys(v as object)
    .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canon((v as Record<string, unknown>)[k])).join(',') + '}';
}

export interface AuditRecord {
  n: number;
  at: string;
  actor: string;
  source: string;
  entity: string;
  id: string;
  action: string;
  before: unknown;
  after: unknown;
  prevHash: string;
}

export function auditHash(rec: AuditRecord): string {
  return crypto.createHash('sha256').update(rec.prevHash + '\n' + canon(rec), 'utf8').digest('hex');
}

/** Appends an audit record (hash chain). Use directly only for non-entity changes (members, subscription). */
export function recordAudit(
  c: WriteCtx,
  entity: string,
  id: string,
  action: 'create' | 'update' | 'delete',
  before: unknown,
  after: unknown,
  state?: { audit_n: number; audit_hash: string },
): void {
  const h =
    state ??
    (q(c.db, 'SELECT audit_n, audit_hash FROM households WHERE id = ?').get(c.hid) as { audit_n: number; audit_hash: string } | undefined);
  if (!h) return;
  const rec: AuditRecord = {
    n: h.audit_n + 1,
    at: c.now.toISOString(),
    actor: c.actor,
    source: c.source,
    entity,
    id,
    action,
    before: before ?? null,
    after: after ?? null,
    prevHash: h.audit_hash,
  };
  const hash = auditHash(rec);
  q(
    c.db,
    'INSERT INTO audit(hid, n, at, actor, source, entity, eid, action, before, after, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
  ).run(c.hid, rec.n, rec.at, rec.actor, rec.source, entity, id, action, JSON.stringify(rec.before), JSON.stringify(rec.after), rec.prevHash, hash);
  q(c.db, 'UPDATE households SET audit_n = ?, audit_hash = ? WHERE id = ?').run(rec.n, hash, c.hid);
}

interface AccKeys {
  deleted?: number;
  k_date?: string | null;
  k_acc?: string | null;
  k_acc2?: string | null;
  k_kind?: string | null;
  k_amount?: number | null;
  k_amount2?: number | null;
}

/** Adds (sign 1) or removes (sign -1) a transaction's movement to/from the acc_month aggregate (see db.ts). */
function accMonthApply(c: WriteCtx, k: AccKeys, sign: number): void {
  if (!k.k_date) return;
  const month = k.k_date.slice(0, 7);
  const up = q(
    c.db,
    `INSERT INTO acc_month(hid, acc, month, s, inc, exp) VALUES (?,?,?,?,?,?)
     ON CONFLICT(hid, acc, month) DO UPDATE SET s = s + excluded.s, inc = inc + excluded.inc, exp = exp + excluded.exp`,
  );
  const amt = k.k_amount ?? 0;
  if (k.k_acc) {
    up.run(c.hid, k.k_acc, month, sign * (k.k_kind === 'income' ? amt : -amt), k.k_kind === 'income' ? sign * amt : 0, k.k_kind === 'expense' ? sign * amt : 0);
  }
  if (k.k_acc2) up.run(c.hid, k.k_acc2, month, sign * (k.k_amount2 ?? 0), 0, 0);
}

/**
 * Records a change of an entity: next household seq, upsert of the `ent` row (data = after, or last state with
 * deleted=1 when after is null), a `history` row, an audit record (unless opts.audit === false or def.audited === false)
 * and calls changeListeners. Returns the new seq. Must run inside writeTx.
 */
export function recordChange(
  c: WriteCtx,
  type: string,
  id: string,
  action: 'create' | 'update' | 'delete',
  before: any | null,
  after: any | null,
  opts: { audit?: boolean } = {},
): number {
  const def = getDef(type);
  const row = q(c.db, 'UPDATE households SET seq = seq + 1 WHERE id = ? RETURNING seq, audit_n, audit_hash').get(c.hid) as {
    seq: number;
    audit_n: number;
    audit_hash: string;
  };
  const seq = row.seq;
  c.hh.seq = seq;
  const deleted = after === null ? 1 : 0;
  const state = after ?? before;
  const version = (state && typeof state.version === 'number' ? state.version : 0) as number;
  const k = state && def?.keys ? def.keys(state) : {};
  const data = state === null || state === undefined ? null : JSON.stringify(state);
  if (type === 'transaction') {
    // a create never replaces a live row (ID_TAKEN), so only updates/deletes need the previous keys
    const old = action === 'create' ? undefined : q(c.db, 'SELECT deleted, k_date, k_acc, k_acc2, k_kind, k_amount, k_amount2 FROM ent WHERE hid = ? AND type = ? AND id = ?').get(
      c.hid, type, id,
    ) as AccKeys | undefined;
    if (old && !old.deleted) accMonthApply(c, old, -1);
    if (!deleted) accMonthApply(c, k as AccKeys, 1);
  }
  q(
    c.db,
    `INSERT INTO ent(hid, type, id, data, version, deleted, seq, k_date, k_acc, k_acc2, k_amount, k_amount2, k_kind, k_text)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(hid, type, id) DO UPDATE SET data = excluded.data, version = excluded.version, deleted = excluded.deleted,
       seq = excluded.seq, k_date = excluded.k_date, k_acc = excluded.k_acc, k_acc2 = excluded.k_acc2, k_amount = excluded.k_amount,
       k_amount2 = excluded.k_amount2, k_kind = excluded.k_kind, k_text = excluded.k_text`,
  ).run(
    c.hid, type, id, data, version, deleted, seq,
    k.k_date ?? null, k.k_acc ?? null, k.k_acc2 ?? null, k.k_amount ?? null, k.k_amount2 ?? null, k.k_kind ?? null, k.k_text ?? null,
  );
  q(c.db, 'INSERT INTO history(hid, seq, type, id, version, deleted, action, data) VALUES (?,?,?,?,?,?,?,?)').run(
    c.hid, seq, type, id, version, deleted, action, data,
  );
  if (opts.audit !== false && def?.audited !== false) recordAudit(c, type, id, action, before, after, row);
  const ch = { seq, type, id, action, before, after };
  for (const l of changeListeners) l(c, ch);
  return seq;
}

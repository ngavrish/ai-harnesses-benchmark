import type { App } from '../app.js';
import { q, readTx } from '../db.js';
import { ApiError, notFound, validation } from '../errors.js';
import type { Ctx } from '../http/context.js';
import type { Router } from '../http/router.js';
import { auditHash, ZERO_HASH } from './mutate.js';
import { getDef, type ReadCtx, snapshotHooks, type WriteCtx } from './registry.js';
import { parseIntParam } from './rest.js';
import { deleteEntity, getRow, isVisible, restoreEntity, toRest, updateEntity } from './store.js';
import { deepEqual, requireObj } from './validate.js';

interface AuditRow {
  n: number;
  at: string;
  actor: string;
  source: string;
  entity: string;
  eid: string;
  action: string;
  before: string | null;
  after: string | null;
  prev_hash: string;
  hash: string;
}

function recOf(r: AuditRow) {
  return {
    n: r.n,
    at: r.at,
    actor: r.actor,
    source: r.source,
    entity: r.entity,
    id: r.eid,
    action: r.action,
    before: r.before === null ? null : JSON.parse(r.before),
    after: r.after === null ? null : JSON.parse(r.after),
    prevHash: r.prev_hash,
  };
}

export function verifyAudit(c: ReadCtx): { ok: true; last: number } | { ok: false; brokenAt: number } {
  let prev = ZERO_HASH;
  let expectN = 1;
  for (const r of q(c.db, 'SELECT * FROM audit WHERE hid = ? ORDER BY n').iterate(c.hid) as Iterable<AuditRow>) {
    const rec = recOf(r);
    if (r.n !== expectN || r.prev_hash !== prev || auditHash(rec) !== r.hash) return { ok: false, brokenAt: r.n };
    prev = r.hash;
    expectN++;
  }
  return { ok: true, last: expectN - 1 };
}

const SNAP_TYPES = ['account', 'category', 'transaction', 'budget', 'recurring'];

export function snapshot(c: ReadCtx, seq: number): Record<string, unknown> {
  return readTx(c.db, () => {
    const rows = c.db
      .prepare(
        `SELECT h.type AS type, h.id AS id, MAX(h.seq) AS s, h.deleted AS deleted, h.data AS data, e.ord AS ord
         FROM history h JOIN ent e ON e.hid = h.hid AND e.type = h.type AND e.id = h.id
         WHERE h.hid = ? AND h.seq <= ? AND h.type IN ('account', 'category', 'transaction', 'budget', 'recurring')
         GROUP BY h.type, h.id`,
      )
      .all(c.hid, seq) as Array<{ type: string; id: string; deleted: number; data: string; ord: number }>;
    const by: Record<string, Array<{ ord: number; obj: any }>> = {};
    for (const t of SNAP_TYPES) by[t] = [];
    for (const r of rows) if (!r.deleted && r.data) by[r.type].push({ ord: r.ord, obj: JSON.parse(r.data) });
    for (const t of SNAP_TYPES) by[t].sort((a, b) => a.ord - b.ord);
    const bal = new Map<string, number>();
    for (const { obj: t } of by.transaction) {
      if (t.type === 'income') bal.set(t.accountId, (bal.get(t.accountId) ?? 0) + t.amount);
      else bal.set(t.accountId, (bal.get(t.accountId) ?? 0) - t.amount);
      if (t.type === 'transfer' && t.toAccountId) bal.set(t.toAccountId, (bal.get(t.toAccountId) ?? 0) + (t.toAmount ?? 0));
    }
    const txns = [...by.transaction].sort((a, b) => (a.obj.date < b.obj.date ? 1 : a.obj.date > b.obj.date ? -1 : b.ord - a.ord));
    const snap: Record<string, any> = {
      seq,
      accounts: by.account.map(({ obj }) => ({ ...obj, balance: obj.openingBalance + (bal.get(obj.id) ?? 0) })),
      categories: by.category.map((x) => x.obj),
      transactions: txns.map((x) => x.obj),
      budgets: by.budget.map((x) => x.obj).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      recurring: by.recurring.map((x) => x.obj),
    };
    for (const h of snapshotHooks) h(c, seq, snap);
    return snap;
  });
}

function changedKeys(a: any, b: any): Set<string> {
  const out = new Set<string>();
  const ka = a ?? {};
  const kb = b ?? {};
  for (const k of new Set([...Object.keys(ka), ...Object.keys(kb)])) if (k !== 'version' && !deepEqual(ka[k], kb[k])) out.add(k);
  return out;
}

/** POST H/undo core. Must run inside writeTx with source 'undo'. */
export function undoChange(c: WriteCtx, seq: number): { reverted: any[]; seq: number } {
  const h = q(c.db, 'SELECT * FROM history WHERE hid = ? AND seq = ?').get(c.hid, seq) as
    | { type: string; id: string; deleted: number; data: string | null }
    | undefined;
  if (!h) throw validation('unknown seq');
  const def = getDef(h.type);
  if (!def || !(def.undoable ?? def.syncable)) throw validation('change cannot be undone');
  if (q(c.db, 'SELECT 1 AS x FROM undone WHERE hid = ? AND seq = ?').get(c.hid, seq)) throw new ApiError('ALREADY_UNDONE', 'already undone');
  const prev = q(c.db, 'SELECT deleted, data FROM history WHERE hid = ? AND type = ? AND id = ? AND seq < ? ORDER BY seq DESC LIMIT 1').get(
    c.hid, h.type, h.id, seq,
  ) as { deleted: number; data: string | null } | undefined;
  const prevState = prev && !prev.deleted && prev.data ? JSON.parse(prev.data) : null;
  const nState = h.deleted || !h.data ? null : JSON.parse(h.data);
  const kind = nState === null ? 'delete' : prevState === null ? 'create' : 'update';
  for (const s of [prevState, nState]) if (s && !isVisible(c, h.type, s)) throw notFound('entity not found');
  const later = q(c.db, 'SELECT deleted, data FROM history WHERE hid = ? AND type = ? AND id = ? AND seq > ? ORDER BY seq').all(
    c.hid, h.type, h.id, seq,
  ) as Array<{ deleted: number; data: string | null }>;
  const fieldsN = kind === 'update' ? changedKeys(prevState, nState) : changedKeys({}, nState ?? prevState);
  fieldsN.delete('id');
  const changedLater = new Set<string>();
  let last: any = nState;
  let lastDeleted = kind === 'delete';
  for (const r of later) {
    const st = r.deleted || !r.data ? null : JSON.parse(r.data);
    if (r.deleted !== (lastDeleted ? 1 : 0)) for (const k of changedKeys({}, st ?? last)) changedLater.add(k);
    else if (st) for (const k of changedKeys(last, st)) changedLater.add(k);
    if (st) last = st;
    lastDeleted = !!r.deleted;
  }
  changedLater.delete('id');
  const conflicts = [...fieldsN].filter((f) => changedLater.has(f)).sort();
  const row = getRow(c.db, c.hid, h.type, h.id)!;
  if ((kind !== 'delete' && row.deleted) || (kind === 'delete' && !row.deleted) || conflicts.length)
    throw new ApiError('UNDO_CONFLICT', 'entity changed after this change', { conflicts });
  let result: any = null;
  if (kind === 'create') {
    deleteEntity(c, h.type, h.id);
    result = null;
  } else if (kind === 'delete') {
    result = restoreEntity(c, h.type, h.id, prevState);
  } else {
    const patch: Record<string, unknown> = {};
    for (const f of fieldsN) patch[f] = prevState[f] === undefined ? null : prevState[f];
    result = updateEntity(c, h.type, h.id, patch, { trusted: true }).obj;
  }
  q(c.db, 'INSERT INTO undone(hid, seq) VALUES (?, ?)').run(c.hid, seq);
  return { reverted: [toRest(c, h.type, result)], seq: c.hh.seq };
}

export function registerAuditRoutes(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  r.get(
    `${H}/audit`,
    (ctx: Ctx) => {
      const after = parseIntParam(ctx.query.after, 'after', 0, Number.MAX_SAFE_INTEGER, 0);
      const limit = parseIntParam(ctx.query.limit, 'limit', 1, 1000, 100);
      const db = ctx.app.db;
      return readTx(db, () => {
        const rows = q(db, 'SELECT * FROM audit WHERE hid = ? AND n > ? ORDER BY n LIMIT ?').all(ctx.hid, after, limit) as unknown as AuditRow[];
        const known = new Map<string, boolean>();
        const exists = (id: string) => {
          if (!known.has(id)) known.set(id, !!q(db, 'SELECT 1 AS x FROM users WHERE id = ?').get(id));
          return known.get(id)!;
        };
        const last = (q(db, 'SELECT audit_n FROM households WHERE id = ?').get(ctx.hid) as { audit_n: number }).audit_n;
        return {
          entries: rows.map((x) => {
            const rec = recOf(x);
            return { ...rec, actor: rec.actor === 'system' || exists(rec.actor) ? rec.actor : 'deleted-user', hash: x.hash };
          }),
          last,
        };
      });
    },
    { minRole: 'owner' },
  );
  r.get(`${H}/audit/verify`, (ctx: Ctx) => verifyAudit(ctx.rc()), { minRole: 'owner' });
  r.get(
    `${H}/snapshot`,
    (ctx: Ctx) => {
      const v = ctx.query.seq;
      if (v === undefined || !/^-?\d+$/.test(v)) throw validation('seq must be an integer');
      const seq = Number(v);
      const cur = (q(ctx.app.db, 'SELECT seq FROM households WHERE id = ?').get(ctx.hid) as { seq: number }).seq;
      if (seq < 0 || seq > cur) throw validation('seq out of range');
      return snapshot(ctx.rc(), seq);
    },
    { minRole: 'owner' },
  );
  r.post(
    `${H}/undo`,
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      if (typeof b.seq !== 'number' || !Number.isSafeInteger(b.seq)) throw validation('seq must be an integer');
      return ctx.write((c) => undoChange(c, b.seq), 'undo');
    },
    { minRole: 'editor' },
  );
}

/**
 * Narrow side tables for fast reports/query and search:
 *  - qpost(hid, tid, date, acc, kind, cat, amt, pending, payee): one row per split of income/expense transactions
 *    (amt signed: income +, expense −; payee = trimmed lower-cased payee or NULL);
 *  - qtag(hid, tid, tag): one row per transaction tag.
 * Maintained in the same write tx by a change listener; backfilled once from `ent` by migration SQL.
 */
import { type Db, hidTables, q, schemaHooks } from '../../db.js';
import { changeListeners, type Change, type WriteCtx } from '../../core/registry.js';

const NL = `(length(e.k_text) - length(replace(e.k_text, char(10), '')))`;
const PAYEE_FROM_KTEXT = `nullif(trim(CASE WHEN ${NL} = 1 THEN substr(e.k_text, 1, instr(e.k_text, char(10)) - 1) ELSE substr(e.k_text, 1, length(json_extract(e.data, '$.payee'))) END), '')`;

function backfillSql(hidCond: string): string[] {
  return [
    `INSERT INTO qpost(hid, tid, tord, date, acc, kind, cat, amt, pending, payee)
     SELECT e.hid, e.id, e.ord, e.k_date, e.k_acc, e.k_kind, json_extract(s.value, '$.categoryId'),
       CASE e.k_kind WHEN 'income' THEN json_extract(s.value, '$.amount') ELSE -json_extract(s.value, '$.amount') END,
       CASE WHEN json_extract(e.data, '$.pending') = 1 THEN 1 ELSE 0 END, ${PAYEE_FROM_KTEXT}
     FROM ent e, json_each(e.data, '$.splits') s
     WHERE e.type = 'transaction' AND e.deleted = 0 AND e.k_kind IN ('income', 'expense')${hidCond}`,
    `INSERT INTO qtag(hid, tid, tord, tag) SELECT e.hid, e.id, e.ord, t.value FROM ent e, json_each(e.data, '$.tags') t
     WHERE e.type = 'transaction' AND e.deleted = 0${hidCond}`,
  ];
}

export function initQueryIndex(): void {
  schemaHooks.push(
    `CREATE TABLE IF NOT EXISTS qpost(hid TEXT NOT NULL, tid TEXT NOT NULL, tord INTEGER NOT NULL, date TEXT NOT NULL, acc TEXT NOT NULL, kind TEXT NOT NULL,
       cat TEXT NOT NULL, amt INTEGER NOT NULL, pending INTEGER NOT NULL, payee TEXT)`,
    `CREATE INDEX IF NOT EXISTS qpost_tid ON qpost(hid, tid)`,
    `CREATE INDEX IF NOT EXISTS qpost_date ON qpost(hid, pending, date, kind, acc, cat, amt, tord)`,
    `CREATE INDEX IF NOT EXISTS qpost_cat ON qpost(hid, cat, tord)`,
    `CREATE TABLE IF NOT EXISTS qtag(hid TEXT NOT NULL, tid TEXT NOT NULL, tord INTEGER NOT NULL, tag TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS qtag_tag ON qtag(hid, tag, tord)`,
    `CREATE INDEX IF NOT EXISTS qtag_tid ON qtag(hid, tid)`,
    `CREATE INDEX IF NOT EXISTS qtag_tord ON qtag(hid, tord, tag)`,
    // one-time backfill for databases created before this module existed
    ...backfillSql(` AND NOT EXISTS (SELECT 1 FROM meta WHERE k = 'qindex_v1')`),
    `INSERT OR IGNORE INTO meta(k, v) VALUES ('qindex_v1', '1')`,
  );
  hidTables.push('qpost', 'qtag');
  changeListeners.push((c: WriteCtx, ch: Change) => {
    if (ch.type === 'transaction') indexTxn(c.db, c.hid, ch.id, ch.after, ch.before === null);
  });
}

export function indexTxn(db: Db, hid: string, id: string, t: any | null, fresh = false): void {
  if (!fresh) {
    q(db, 'DELETE FROM qpost WHERE hid = ? AND tid = ?').run(hid, id);
    q(db, 'DELETE FROM qtag WHERE hid = ? AND tid = ?').run(hid, id);
  }
  if (!t) return;
  const row = q(db, `SELECT ord FROM ent WHERE hid = ? AND type = 'transaction' AND id = ?`).get(hid, id) as { ord: number } | undefined;
  if (!row) return;
  const tord = row.ord;
  for (const tag of t.tags ?? []) q(db, 'INSERT INTO qtag(hid, tid, tord, tag) VALUES (?, ?, ?, ?)').run(hid, id, tord, tag);
  if (t.type !== 'income' && t.type !== 'expense') return;
  const payee = String(t.payee ?? '').trim().toLowerCase() || null;
  const ins = q(db, 'INSERT INTO qpost(hid, tid, tord, date, acc, kind, cat, amt, pending, payee) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const s of t.splits ?? []) ins.run(hid, id, tord, t.date, t.accountId, t.type, s.categoryId, t.type === 'income' ? s.amount : -s.amount, t.pending ? 1 : 0, payee);
}

/** Rebuilds the side tables of one household from `ent` (tests / repair). */
export function rebuildQueryIndex(db: Db, hid: string): void {
  q(db, 'DELETE FROM qpost WHERE hid = ?').run(hid);
  q(db, 'DELETE FROM qtag WHERE hid = ?').run(hid);
  for (const sql of backfillSql(' AND e.hid = ?')) db.prepare(sql).run(hid);
}

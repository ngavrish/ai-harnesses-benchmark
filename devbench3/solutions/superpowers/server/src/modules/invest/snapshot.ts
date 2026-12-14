/** GET H/snapshot sections for Task 5 entities; trades also adjust account balances (INVEST.md §1). */
import type { ReadCtx } from '../../core/registry.js';
import { cashEffect } from '../../lib/invest.js';

const TYPES = ['trade', 'loan', 'entity', 'ownership', 'asset', 'valuation', 'fundflow'];

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function snapshotHook(c: ReadCtx, seq: number, snap: Record<string, any>): void {
  const rows = c.db
    .prepare(
      `SELECT h.type AS type, h.id AS id, MAX(h.seq) AS s, h.deleted AS deleted, h.data AS data, e.ord AS ord
       FROM history h JOIN ent e ON e.hid = h.hid AND e.type = h.type AND e.id = h.id
       WHERE h.hid = ? AND h.seq <= ? AND h.type IN (${TYPES.map(() => '?').join(',')})
       GROUP BY h.type, h.id`,
    )
    .all(c.hid, seq, ...TYPES) as Array<{ type: string; deleted: number; data: string | null; ord: number }>;
  const by: Record<string, Array<{ ord: number; obj: any }>> = {};
  for (const t of TYPES) by[t] = [];
  for (const r of rows) if (!r.deleted && r.data) by[r.type].push({ ord: r.ord, obj: JSON.parse(r.data) });
  for (const t of TYPES) by[t].sort((a, b) => a.ord - b.ord);
  const trades = by.trade.filter((x) => !c.member || snapVisible(snap, x.obj.accountId));
  const delta = new Map<string, number>();
  for (const { obj } of by.trade) delta.set(obj.accountId, (delta.get(obj.accountId) ?? 0) + cashEffect(obj));
  if (Array.isArray(snap.accounts)) snap.accounts = snap.accounts.map((a: any) => ({ ...a, balance: a.balance + (delta.get(a.id) ?? 0) }));
  // module docs (INVEST/LOANS/ENTITIES/ASSETS) put these entities in the snapshot: always present, like events/vendors/bills
  const put = (k: string, v: any[]) => {
    snap[k] = v;
  };
  put('trades', [...trades].sort((a, b) => cmp(a.obj.date, b.obj.date) || a.ord - b.ord).map((x) => x.obj));
  put('loans', by.loan.map((x) => x.obj));
  // history rows written before CHANGE.md §1 have no `residence` (same shape as entityDef.toRest)
  put('entities', by.entity.map((x) => ({ ...x.obj, residence: x.obj.residence ?? null })));
  put('ownerships', [...by.ownership].sort((a, b) => cmp(a.obj.ownedId, b.obj.ownedId) || cmp(a.obj.from, b.obj.from) || a.ord - b.ord).map((x) => x.obj));
  put('assets', by.asset.map((x) => x.obj).sort((a, b) => cmp(a.name.toLowerCase(), b.name.toLowerCase()) || cmp(a.id, b.id)));
  put('valuations', [...by.valuation].sort((a, b) => cmp(a.obj.date, b.obj.date) || a.ord - b.ord).map((x) => x.obj));
  put('fundflows', [...by.fundflow].sort((a, b) => cmp(a.obj.date, b.obj.date) || a.ord - b.ord).map((x) => x.obj));
}

function snapVisible(snap: Record<string, any>, accountId: string): boolean {
  return !Array.isArray(snap.accounts) || snap.accounts.some((a: any) => a.id === accountId);
}

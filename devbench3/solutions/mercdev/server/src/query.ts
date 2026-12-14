import { Ctx } from './core.js';
import { route, H, hctx } from './http.js';
import { v, isObj, isStr, isInt, isDate, dateToDays, isoWeek, divRound } from './util.js';
import { RateBook, convertedRows } from './ledger.js';
import { compileSearch } from './rules.js';
import { visibilityWhere } from './api.js';

const DIMS = ['month', 'week', 'category', 'account', 'payee', 'tag', 'type'];
const MEASURES = ['sum', 'count', 'avg', 'min', 'max'];
const KEYS = new Set(['from', 'to', 'filter', 'groupBy', 'measures', 'sort', 'limit']);
const DIM_SQL: Record<string, string> = {
  month: 's.month', week: 's.date', category: 's.category_id', account: 's.account_id', payee: "NULLIF(trim(t.payee), '')", tag: 'g.tag', type: 's.type',
};

interface Agg { sum: number; count: number; min: number | null; max: number | null }
const newAgg = (): Agg => ({ sum: 0, count: 0, min: null, max: null });
function addAgg(a: Agg, sum: number, count: number, min: number, max: number): void {
  a.sum += sum;
  a.count += count;
  a.min = a.min === null ? min : Math.min(a.min, min);
  a.max = a.max === null ? max : Math.max(a.max, max);
}

function aggregate(ctx: Ctx, b: any, dims: string[], rb: RateBook): Map<string, { keys: any[]; agg: Agg }> {
  const needTx = !!b.filter || dims.includes('payee') || ctx.accounts !== null;
  const where = ['s.hid=?', 's.date>=?', 's.date<=?', 's.pending=0'];
  const params: any[] = [ctx.hh.id, b.from, b.to];
  if (b.filter) {
    const c = compileSearch(ctx, b.filter);
    if (c) {
      where.push(c.sql);
      params.push(...c.params);
    }
  }
  visibilityWhere(ctx, where, params);
  const sel = dims.map((d, i) => `${DIM_SQL[d]} k${i}`);
  const groups = dims.map((_, i) => `k${i}`);
  const signed = `(CASE WHEN s.type='income' THEN {CONV} ELSE -{CONV} END)`;
  const sql = `SELECT ${[...sel, `SUM(${signed}) su`, 'COUNT(*) n', `MIN(${signed}) mi`, `MAX(${signed}) ma`].join(', ')}
    FROM txsplit s ${needTx ? 'JOIN tx t ON t.hid=s.hid AND t.id=s.tx_id' : ''} ${dims.includes('tag') ? 'LEFT JOIN txtag g ON g.hid=s.hid AND g.tx_id=s.tx_id' : ''}
    WHERE ${where.join(' AND ')} AND {CURCOND} ${groups.length ? 'GROUP BY ' + groups.join(', ') : ''}`;
  const res = new Map<string, { keys: any[]; agg: Agg }>();
  for (const row of convertedRows<any>(ctx, sql, params, 's.amount', 's.date', 's.cur', rb)) {
    if (!row.n) continue;
    const keys = dims.map((d, i) => (d === 'week' ? isoWeek(row[`k${i}`]) : row[`k${i}`] ?? null));
    const k = JSON.stringify(keys);
    let g = res.get(k);
    if (!g) res.set(k, (g = { keys, agg: newAgg() }));
    addAgg(g.agg, row.su, row.n, row.mi, row.ma);
  }
  return res;
}

function measure(a: Agg, m: string): number | null {
  switch (m) {
    case 'sum': return a.sum;
    case 'count': return a.count;
    case 'avg': return a.count ? Number(divRound(BigInt(a.sum), BigInt(a.count))) : null;
    case 'min': return a.min;
    default: return a.max;
  }
}
const cmpKey = (a: string | null, b: string | null): number => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : a > b ? 1 : 0);

route('POST', H + '/reports/query', (r) => {
  const ctx = hctx(r);
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  for (const k of Object.keys(b)) if (!KEYS.has(k)) v(`unknown field ${k}`);
  if (!isDate(b.from) || !isDate(b.to) || b.from > b.to) v('from/to invalid');
  if (dateToDays(b.to) - dateToDays(b.from) + 1 > 3660) v('range too long');
  if (b.filter !== undefined && (!isStr(b.filter) || b.filter.length > 500)) v('filter invalid');
  const groupBy: string[] = b.groupBy ?? [];
  if (!Array.isArray(groupBy) || groupBy.length > 3 || new Set(groupBy).size !== groupBy.length || groupBy.some((d) => !DIMS.includes(d))) v('groupBy invalid');
  const measures: string[] = b.measures;
  if (!Array.isArray(measures) || !measures.length || new Set(measures).size !== measures.length || measures.some((m) => !MEASURES.includes(m))) v('measures invalid');
  const sort: any[] = b.sort ?? [];
  if (!Array.isArray(sort)) v('sort invalid');
  const seen = new Set<string>();
  for (const s of sort) {
    if (!isObj(s) || !isStr(s.by) || (s.dir !== 'asc' && s.dir !== 'desc') || seen.has(s.by) || (!groupBy.includes(s.by) && !measures.includes(s.by))) v('sort invalid');
    for (const k of Object.keys(s)) if (k !== 'by' && k !== 'dir') v('sort invalid');
    seen.add(s.by);
  }
  const limit = b.limit === undefined ? 1000 : b.limit;
  if (!isInt(limit) || limit < 1 || limit > 1000) v('limit invalid');
  const rb = new RateBook(ctx);
  const groups = aggregate(ctx, b, groupBy, rb);
  const totalsAgg = groupBy.length && !groupBy.includes('tag') ? null : aggregate(ctx, b, [], rb);
  rb.check();
  let total = newAgg();
  if (totalsAgg) for (const g of totalsAgg.values()) addAgg(total, g.agg.sum, g.agg.count, g.agg.min ?? 0, g.agg.max ?? 0);
  else for (const g of groups.values()) addAgg(total, g.agg.sum, g.agg.count, g.agg.min ?? 0, g.agg.max ?? 0);
  if (!total.count) total = newAgg();
  let rows = [...groups.values()].filter((g) => g.agg.count > 0).map((g) => {
    const row: any = { keys: Object.fromEntries(groupBy.map((d, i) => [d, g.keys[i]])) };
    for (const m of measures) row[m] = measure(g.agg, m);
    return row;
  });
  rows.sort((x, y) => {
    for (const s of sort) {
      const dir = s.dir === 'asc' ? 1 : -1;
      const c = groupBy.includes(s.by) ? cmpKey(x.keys[s.by], y.keys[s.by]) : (x[s.by] ?? 0) - (y[s.by] ?? 0);
      if (c) return c * dir;
    }
    for (const d of groupBy) {
      const c = cmpKey(x.keys[d], y.keys[d]);
      if (c) return c;
    }
    return 0;
  });
  const truncated = rows.length > limit;
  rows = rows.slice(0, limit);
  const totals: any = {};
  for (const m of measures) totals[m] = total.count ? measure(total, m) : m === 'sum' || m === 'count' ? 0 : null;
  return { rows, totals, truncated };
});

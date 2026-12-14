/** QUERY.md: POST H/reports/query — postings (splits) aggregated in SQL; per-split currency conversion in JS. */
import type { App } from '../../app.js';
import { isDate, isoWeek, toDays } from '../../core/dates.js';
import { divRoundHalfAway } from '../../core/money.js';
import { RateBook } from '../../core/rates.js';
import type { ReadCtx } from '../../core/registry.js';
import { txnVisibilitySql } from '../../core/rest.js';
import { isObj } from '../../core/validate.js';
import { validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import type { ServerModule } from '../index.js';
import { compileSearch } from '../search/parse.js';
import { initQueryIndex } from './qindex.js';

const DIMS = ['month', 'week', 'category', 'account', 'payee', 'tag', 'type'] as const;
const MEASURES = ['sum', 'count', 'avg', 'min', 'max'] as const;
type Dim = (typeof DIMS)[number];
type Measure = (typeof MEASURES)[number];
const BODY_KEYS = new Set(['from', 'to', 'filter', 'groupBy', 'measures', 'sort', 'limit']);

export interface QueryBody {
  from: string;
  to: string;
  filter: string;
  groupBy: Dim[];
  measures: Measure[];
  sort: Array<{ by: string; dir: 'asc' | 'desc' }>;
  limit: number;
}

function distinctList<T extends string>(v: unknown, allowed: readonly T[], field: string, min: number, max: number): T[] {
  if (!Array.isArray(v) || v.length < min || v.length > max) throw validation(`${field} must have ${min}-${max} items`);
  for (const x of v) if (typeof x !== 'string' || !(allowed as readonly string[]).includes(x)) throw validation(`invalid ${field} item`);
  if (new Set(v).size !== v.length) throw validation(`duplicate ${field} item`);
  return v as T[];
}

export function parseQueryBody(b: unknown): QueryBody {
  if (!isObj(b)) throw validation('body must be an object');
  for (const k of Object.keys(b)) if (!BODY_KEYS.has(k)) throw validation(`unknown field ${k}`);
  if (!isDate(b.from) || !isDate(b.to)) throw validation('from and to must be YYYY-MM-DD');
  if (b.from > b.to) throw validation('from must be <= to');
  if (toDays(b.to) - toDays(b.from) + 1 > 3660) throw validation('range too long');
  let filter = '';
  if (b.filter !== undefined) {
    if (typeof b.filter !== 'string' || b.filter.length > 500) throw validation('filter must be a string up to 500 chars');
    filter = b.filter;
  }
  const groupBy = b.groupBy === undefined ? [] : distinctList(b.groupBy, DIMS, 'groupBy', 0, 3);
  const measures = distinctList(b.measures, MEASURES, 'measures', 1, MEASURES.length);
  const sort: QueryBody['sort'] = [];
  if (b.sort !== undefined) {
    if (!Array.isArray(b.sort)) throw validation('sort must be an array');
    const seen = new Set<string>();
    for (const s of b.sort) {
      if (!isObj(s)) throw validation('sort item must be an object');
      for (const k of Object.keys(s)) if (k !== 'by' && k !== 'dir') throw validation(`unknown sort field ${k}`);
      if (typeof s.by !== 'string' || !((groupBy as string[]).includes(s.by) || (measures as string[]).includes(s.by)))
        throw validation('sort.by must be a groupBy dimension or a measure');
      if (s.dir !== 'asc' && s.dir !== 'desc') throw validation('sort.dir must be asc or desc');
      if (seen.has(s.by)) throw validation('duplicate sort.by');
      seen.add(s.by);
      sort.push({ by: s.by, dir: s.dir });
    }
  }
  let limit = 1000;
  if (b.limit !== undefined) {
    if (typeof b.limit !== 'number' || !Number.isSafeInteger(b.limit) || b.limit < 1 || b.limit > 1000) throw validation('limit must be 1-1000');
    limit = b.limit;
  }
  return { from: b.from, to: b.to, filter, groupBy, measures, sort, limit };
}

interface Agg {
  sum: number;
  count: number;
  min: number;
  max: number;
}

/** SQL expression per dimension over qpost p / qtag t (raw key; finished in JS). */
function dimSql(d: Dim): string {
  switch (d) {
    case 'month':
      return 'substr(p.date, 1, 7)';
    case 'week':
      return 'p.date';
    case 'category':
      return 'p.cat';
    case 'account':
      return 'p.acc';
    case 'payee':
      return 'p.payee';
    case 'tag':
      return 't.tag';
    case 'type':
      return 'p.kind';
  }
}

function finishKey(d: Dim, v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (d === 'week') return isoWeek(String(v));
  if (d === 'payee') {
    const p = String(v).trim();
    return p === '' ? null : p;
  }
  return String(v);
}

function addAgg(m: Map<string, { keys: Array<string | null>; agg: Agg }>, keys: Array<string | null>, sum: number, count: number, min: number, max: number): void {
  const k = JSON.stringify(keys);
  const cur = m.get(k);
  if (!cur) m.set(k, { keys, agg: { sum, count, min, max } });
  else {
    cur.agg.sum += sum;
    cur.agg.count += count;
    if (min < cur.agg.min) cur.agg.min = min;
    if (max > cur.agg.max) cur.agg.max = max;
  }
}

interface Base {
  where: string;
  args: Array<string | number>;
}

/** Aggregates postings grouped by dims. Returns map of final key tuple → aggregate. */
function aggregate(c: ReadCtx, book: RateBook, dims: Dim[], base: Base, accCur: Map<string, string>) {
  const out = new Map<string, { keys: Array<string | null>; agg: Agg }>();
  const from = `FROM qpost p${dims.includes('tag') ? ' LEFT JOIN qtag t ON t.hid = p.hid AND t.tord = p.tord' : ''}`;
  const dimCols = dims.map((d, i) => `${dimSql(d)} AS d${i}`);
  const groupCols = dims.map((_, i) => `d${i}`);
  const foreignAccs = [...accCur].filter(([, cur]) => cur !== book.base).map(([id]) => id);
  const ph = foreignAccs.map(() => '?').join(',');
  {
    const sel = [...dimCols, 'sum(p.amt) AS vs', 'count(*) AS vc', 'min(p.amt) AS vmin', 'max(p.amt) AS vmax'].join(', ');
    const where = base.where + (foreignAccs.length ? ` AND p.acc NOT IN (${ph})` : '');
    const sql = `SELECT ${sel} ${from} WHERE ${where}${groupCols.length ? ` GROUP BY ${groupCols.join(', ')}` : ''}`;
    const rows = c.db.prepare(sql).all(...base.args, ...foreignAccs) as Array<Record<string, any>>;
    for (const r of rows) {
      if (!r.vc) continue;
      addAgg(out, dims.map((d, i) => finishKey(d, r[`d${i}`])), r.vs, r.vc, r.vmin, r.vmax);
    }
  }
  if (foreignAccs.length) {
    const sel = [...dimCols, 'p.date AS kd', 'p.acc AS ka', 'p.amt AS va', 'count(*) AS vc'].join(', ');
    const sql = `SELECT ${sel} ${from} WHERE ${base.where} AND p.acc IN (${ph}) GROUP BY ${[...groupCols, 'kd', 'ka', 'va'].join(', ')}`;
    const rows = c.db.prepare(sql).all(...base.args, ...foreignAccs) as Array<Record<string, any>>;
    for (const r of rows) {
      const val = book.toBase(r.va, accCur.get(r.ka)!, r.kd);
      addAgg(out, dims.map((d, i) => finishKey(d, r[`d${i}`])), val * r.vc, r.vc, val, val);
    }
  }
  return out;
}

function cmpKey(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a < b ? -1 : 1;
}

function measureValues(agg: Agg | null, measures: Measure[]): Record<string, number | null> {
  const o: Record<string, number | null> = {};
  for (const m of measures) {
    if (!agg || agg.count === 0) o[m] = m === 'sum' || m === 'count' ? 0 : null;
    else if (m === 'sum') o[m] = agg.sum;
    else if (m === 'count') o[m] = agg.count;
    else if (m === 'min') o[m] = agg.min;
    else if (m === 'max') o[m] = agg.max;
    else o[m] = Number(divRoundHalfAway(BigInt(agg.sum), BigInt(agg.count)));
  }
  return o;
}

export function runQuery(c: ReadCtx, q: QueryBody): { rows: any[]; totals: Record<string, number | null>; truncated: boolean } {
  const vis = txnVisibilitySql(c);
  const base: Base = { where: 'p.hid = ? AND p.pending = 0 AND p.date >= ? AND p.date <= ?', args: [c.hid, q.from, q.to] };
  const hasFilter = q.filter.trim() !== '';
  if (hasFilter || vis.sql) {
    let sub = `SELECT ord FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_date >= ? AND k_date <= ?`;
    const subArgs: Array<string | number> = [c.hid, q.from, q.to];
    if (hasFilter) {
      const f = compileSearch(c, q.filter);
      sub += ` AND ${f.sql}`;
      subArgs.push(...f.args);
    }
    sub += vis.sql;
    subArgs.push(...vis.args);
    base.where += ` AND p.tord IN (${sub})`;
    base.args.push(...subArgs);
  }
  const accCur = new Map<string, string>();
  for (const r of c.db.prepare(`SELECT id, json_extract(data, '$.currency') AS cur FROM ent WHERE hid = ? AND type = 'account'`).all(c.hid) as Array<{
    id: string;
    cur: string;
  }>)
    accCur.set(r.id, r.cur);
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const groups = aggregate(c, book, q.groupBy, base, accCur);
  let totalAgg: Agg | null = null;
  const mergeInto = (src: Iterable<{ agg: Agg }>) => {
    for (const { agg } of src) {
      if (!totalAgg) totalAgg = { ...agg };
      else {
        totalAgg.sum += agg.sum;
        totalAgg.count += agg.count;
        if (agg.min < totalAgg.min) totalAgg.min = agg.min;
        if (agg.max > totalAgg.max) totalAgg.max = agg.max;
      }
    }
  };
  if (q.groupBy.includes('tag')) mergeInto(aggregate(c, book, [], base, accCur).values());
  else mergeInto(groups.values());
  book.throwIfMissing();
  const list = [...groups.values()];
  list.sort((x, y) => {
    for (const s of q.sort) {
      const di = (q.groupBy as string[]).indexOf(s.by);
      let r: number;
      if (di >= 0) r = cmpKey(x.keys[di], y.keys[di]);
      else {
        const a = measureValues(x.agg, [s.by as Measure])[s.by] as number;
        const b = measureValues(y.agg, [s.by as Measure])[s.by] as number;
        r = a === b ? 0 : a < b ? -1 : 1;
      }
      if (r !== 0) return s.dir === 'asc' ? r : -r;
    }
    for (let i = 0; i < q.groupBy.length; i++) {
      const r = cmpKey(x.keys[i], y.keys[i]);
      if (r !== 0) return r;
    }
    return 0;
  });
  const truncated = list.length > q.limit;
  const rows = list.slice(0, q.limit).map((g) => {
    const keys: Record<string, string | null> = {};
    q.groupBy.forEach((d, i) => (keys[d] = g.keys[i]));
    return { keys, ...measureValues(g.agg, q.measures) };
  });
  return { rows, totals: measureValues(totalAgg, q.measures), truncated };
}

export const queryModule: ServerModule = {
  name: 'query',
  init() {
    initQueryIndex();
  },
  register(r: Router, _app: App) {
    r.post('/api/households/:hid/reports/query', (ctx: Ctx) => runQuery(ctx.rc(), parseQueryBody(ctx.body)), { idempotency: false });
  },
};

/**
 * QUERY.md: `POST H/reports/query` — report builder over postings (splits of income/expense transactions).
 * Base-currency accounts are aggregated in SQL (partial groups by raw columns); foreign-currency postings are
 * converted per split in JS. Partial groups are then folded into the requested dimensions (week keys, payee trim,
 * tag fan-out) — totals are folded once per posting group, never per tag.
 */
import { db, registerSchema } from '../db.js';
import { route, ok } from '../http.js';
import { invalid } from '../lib/errors.js';
import { dateToDays, isInt, isObj, isoWeek, reqDate, type Obj } from '../lib/validate.js';
import { convertMicro, MissingRate, roundDivHalfAway } from '../lib/money.js';
import type { Ctx } from '../context.js';
import { accountCurrencies, rateTable } from '../reports.js';
import { visibleAccSql } from '../routes/core.js';
import { compileQuery } from './search.js';

const DIMS = ['month', 'week', 'category', 'account', 'payee', 'tag', 'type'] as const;
const MEASURES = ['sum', 'count', 'avg', 'min', 'max'] as const;
type Dim = (typeof DIMS)[number];
type Measure = (typeof MEASURES)[number];
const BODY_FIELDS = new Set(['from', 'to', 'filter', 'groupBy', 'measures', 'sort', 'limit']);

/** raw SQL column each dimension is derived from */
const RAW: Record<Dim, string> = {
  month: 'substr(t.date, 1, 7)',
  week: 't.date',
  category: 's.cat',
  account: 't.acc',
  payee: 't.payee',
  tag: 't.tags',
  type: 't.type',
};

/** same keys derived from `tsplit` columns only (fast path) */
const RAW_SPLIT: Partial<Record<Dim, string>> = {
  month: 'substr(s.date, 1, 7)',
  week: 's.date',
  category: 's.cat',
  type: 's.type',
};

// tiny partial index: lets the fast path exclude pending transactions without scanning txi
registerSchema('CREATE INDEX IF NOT EXISTS txi_pending ON txi(hid, id) WHERE pending = 1;');

export interface QuerySpec {
  from: string;
  to: string;
  filter: string;
  groupBy: Dim[];
  measures: Measure[];
  sort: { by: string; dir: 'asc' | 'desc' }[];
  limit: number;
}

function distinctList<T extends string>(v: unknown, name: string, allowed: readonly T[], min: number, max: number): T[] {
  if (!Array.isArray(v)) invalid(`${name} must be an array`);
  if (v.length < min || v.length > max) invalid(`${name} must have ${min}..${max} items`);
  const seen = new Set<string>();
  for (const x of v) {
    if (typeof x !== 'string' || !(allowed as readonly string[]).includes(x)) invalid(`invalid ${name} item`);
    if (seen.has(x)) invalid(`duplicate ${name} item ${x}`);
    seen.add(x);
  }
  return v as T[];
}

export function parseSpec(b: unknown): QuerySpec {
  if (!isObj(b)) invalid('body must be an object');
  for (const k of Object.keys(b)) if (!BODY_FIELDS.has(k)) invalid(`unknown field ${k}`);
  const from = reqDate(b.from, 'from');
  const to = reqDate(b.to, 'to');
  if (from > to) invalid('from must be <= to');
  if (dateToDays(to) - dateToDays(from) + 1 > 3660) invalid('range longer than 3660 days');
  let filter = '';
  if (b.filter !== undefined) {
    if (typeof b.filter !== 'string' || b.filter.length > 500) invalid('filter must be a string up to 500 chars');
    filter = b.filter;
  }
  const groupBy = b.groupBy === undefined ? [] : distinctList(b.groupBy, 'groupBy', DIMS, 0, 3);
  if (b.measures === undefined) invalid('measures required');
  const measures = distinctList(b.measures, 'measures', MEASURES, 1, MEASURES.length);
  const sort: QuerySpec['sort'] = [];
  if (b.sort !== undefined) {
    if (!Array.isArray(b.sort)) invalid('sort must be an array');
    const seen = new Set<string>();
    for (const s of b.sort) {
      if (!isObj(s)) invalid('sort item must be an object');
      for (const k of Object.keys(s)) if (k !== 'by' && k !== 'dir') invalid(`unknown sort field ${k}`);
      const by = s.by;
      if (typeof by !== 'string' || !((groupBy as string[]).includes(by) || (measures as string[]).includes(by))) invalid('sort.by must be a groupBy dimension or a measure');
      if (s.dir !== 'asc' && s.dir !== 'desc') invalid('sort.dir must be asc or desc');
      if (seen.has(by)) invalid('duplicate sort.by');
      seen.add(by);
      sort.push({ by, dir: s.dir });
    }
  }
  let limit = 1000;
  if (b.limit !== undefined) {
    if (!isInt(b.limit) || b.limit < 1 || b.limit > 1000) invalid('limit must be an integer 1..1000');
    limit = b.limit;
  }
  return { from, to, filter, groupBy, measures, sort, limit };
}

interface Agg {
  sum: number;
  count: number;
  min: number;
  max: number;
}

function merge(into: Agg | undefined, a: Agg): Agg {
  if (!into) return { ...a };
  into.sum += a.sum;
  into.count += a.count;
  if (a.min < into.min) into.min = a.min;
  if (a.max > into.max) into.max = a.max;
  return into;
}

type Key = string | null;

function cmpKey(a: Key, b: Key): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function measureValue(m: Measure, g: Agg): number {
  switch (m) {
    case 'sum':
      return g.sum;
    case 'count':
      return g.count;
    case 'min':
      return g.min;
    case 'max':
      return g.max;
    case 'avg':
      return Number(roundDivHalfAway(BigInt(g.sum), BigInt(g.count)));
  }
}

export function runQuery(ctx: Ctx, spec: QuerySpec): Obj {
  // every lookup (names in the filter, account currencies) and both scans share one read snapshot
  return db().read(() => runQueryIn(ctx, spec));
}

function runQueryIn(ctx: Ctx, spec: QuerySpec): Obj {
  const filter = compileQuery(ctx, spec.filter);
  const vis = visibleAccSql(ctx);
  const base = ctx.hh.base_currency;
  const cur = accountCurrencies(ctx.hid);
  const foreign = [...cur.entries()].filter(([, c]) => c !== base).map(([id]) => id);
  const fph = foreign.map(() => '?').join(',');

  // Fast path (the common dashboard query): no filter, full access, dimensions available on `tsplit` itself →
  // aggregate splits without joining txi; pending and foreign-currency transactions are excluded by id
  // (both sets are small and indexed) and the foreign ones are converted per split below.
  const fast = !filter && ctx.access === null && spec.groupBy.every((d) => d in RAW_SPLIT);
  const raw = fast ? (RAW_SPLIT as Record<Dim, string>) : RAW;

  // distinct raw columns needed for the requested dimensions
  const rawCols = [...new Set(spec.groupBy.map((d) => raw[d]))];
  const colIdx = new Map(rawCols.map((c, i) => [c, i]));
  const sel = rawCols.map((c, i) => `${c} AS k${i}`).join(', ');
  const where = `s.hid = ? AND t.type IN ('income','expense') AND t.date >= ? AND t.date <= ? AND t.pending = 0${filter ? ` AND ${filter.sql}` : ''}${vis.sql}`;
  const params: (string | number)[] = [ctx.hid, spec.from, spec.to, ...(filter?.params ?? []), ...vis.params];
  const from = 'FROM tsplit s JOIN txi t ON t.hid = s.hid AND t.id = s.tx';
  const signed = "CASE WHEN t.type = 'income' THEN s.amount ELSE -s.amount END";
  const groupSql = rawCols.length ? ` GROUP BY ${rawCols.map((_, i) => `k${i}`).join(', ')}` : '';

  const partials: { raw: unknown[]; agg: Agg }[] = [];
  db().read(() => {
    let aggSql: string;
    let aggParams: (string | number)[];
    if (fast) {
      const sSigned = "CASE WHEN s.type = 'income' THEN s.amount ELSE -s.amount END";
      const excl = `SELECT id FROM txi WHERE hid = ? AND pending = 1${foreign.length ? ` UNION ALL SELECT id FROM txi WHERE hid = ? AND acc IN (${fph})` : ''}`;
      aggSql = `SELECT ${sel ? sel + ', ' : ''}SUM(${sSigned}) AS su, COUNT(*) AS c, MIN(${sSigned}) AS mi, MAX(${sSigned}) AS ma
        FROM tsplit s WHERE s.hid = ? AND s.type IN ('income','expense') AND s.date >= ? AND s.date <= ? AND s.tx NOT IN (${excl})${groupSql}`;
      aggParams = [ctx.hid, spec.from, spec.to, ctx.hid, ...(foreign.length ? [ctx.hid, ...foreign] : [])];
    } else {
      aggSql = `SELECT ${sel ? sel + ', ' : ''}SUM(${signed}) AS su, COUNT(*) AS c, MIN(${signed}) AS mi, MAX(${signed}) AS ma
        ${from} WHERE ${where}${foreign.length ? ` AND t.acc NOT IN (${fph})` : ''}${groupSql}`;
      aggParams = [...params, ...foreign];
    }
    for (const r of db().all<Obj>(aggSql, ...aggParams)) {
      if (!r.c) continue;
      partials.push({ raw: rawCols.map((_, i) => r[`k${i}`]), agg: { sum: r.su, count: r.c, min: r.mi, max: r.ma } });
    }
    if (foreign.length) {
      const rates = rateTable(ctx);
      const miss = new MissingRate();
      const rowSql = `SELECT ${sel ? sel + ', ' : ''}s.amount AS amount, t.type AS type, t.date AS date, t.acc AS acc
        ${from} WHERE ${where} AND t.acc IN (${fph})`;
      for (const r of db().iter<Obj>(rowSql, ...params, ...foreign)) {
        const c = cur.get(r.acc)!;
        const m = rates.get(c, r.date);
        if (m === null) {
          miss.note(c, r.date);
          continue;
        }
        const conv = convertMicro(r.amount, m);
        const v = r.type === 'income' ? conv : -conv;
        partials.push({ raw: rawCols.map((_, i) => r[`k${i}`]), agg: { sum: v, count: 1, min: v, max: v } });
      }
      miss.throwIf();
    }
  });

  // fold partial groups into requested dimension keys
  let totals: Agg | undefined;
  const groups = new Map<string, { keys: Key[]; agg: Agg }>();
  const weekCache = new Map<string, string>();
  for (const p of partials) {
    totals = merge(totals, p.agg);
    let keyLists: Key[][] = [[]];
    for (const d of spec.groupBy) {
      const rv = p.raw[colIdx.get(raw[d])!] as string;
      let vals: Key[];
      switch (d) {
        case 'week': {
          let w = weekCache.get(rv);
          if (!w) weekCache.set(rv, (w = isoWeek(rv)));
          vals = [w];
          break;
        }
        case 'payee': {
          const t = rv.trim();
          vals = [t === '' ? null : t];
          break;
        }
        case 'tag': {
          const tags = rv.split('|').filter(Boolean);
          vals = tags.length ? tags : [null];
          break;
        }
        default:
          vals = [rv];
      }
      keyLists = vals.length === 1 ? keyLists.map((k) => [...k, vals[0]]) : keyLists.flatMap((k) => vals.map((v) => [...k, v]));
    }
    for (const keys of keyLists) {
      const id = JSON.stringify(keys);
      const g = groups.get(id);
      if (g) merge(g.agg, p.agg);
      else groups.set(id, { keys, agg: { ...p.agg } });
    }
  }

  const list = [...groups.values()];
  const dimIndex = new Map(spec.groupBy.map((d, i) => [d as string, i]));
  list.sort((a, b) => {
    for (const s of spec.sort) {
      const di = dimIndex.get(s.by);
      const c = di !== undefined ? cmpKey(a.keys[di], b.keys[di]) : measureValue(s.by as Measure, a.agg) - measureValue(s.by as Measure, b.agg);
      if (c !== 0) return s.dir === 'asc' ? c : -c;
    }
    for (let i = 0; i < spec.groupBy.length; i++) {
      const c = cmpKey(a.keys[i], b.keys[i]);
      if (c !== 0) return c;
    }
    return 0;
  });
  const truncated = list.length > spec.limit;
  const rows = list.slice(0, spec.limit).map((g) => {
    const keys: Obj = {};
    spec.groupBy.forEach((d, i) => (keys[d] = g.keys[i]));
    const row: Obj = { keys };
    for (const m of spec.measures) row[m] = measureValue(m, g.agg);
    return row;
  });
  const tot: Obj = {};
  for (const m of spec.measures) {
    if (!totals) tot[m] = m === 'sum' || m === 'count' ? 0 : null;
    else tot[m] = measureValue(m, totals);
  }
  return { rows, totals: tot, truncated };
}

export function register(): void {
  // read-only: registered as `async` so the (possibly long) aggregation runs in a read snapshot, not under the write lock
  route('POST', '/api/households/:hid/reports/query', (r) => ok(runQuery(r.ctx, parseSpec(r.body))), { async: true });
}

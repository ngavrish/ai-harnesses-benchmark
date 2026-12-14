import { route } from '../core/http.js';
import { iterate } from '../core/db.js';
import { validation } from '../core/errors.js';
import { dateToDays, isDate, isoWeek } from '../core/dates.js';
import { convert, divRoundHalfAway } from '../core/money.js';
import { isInt, isObj } from '../core/util.js';
import type { Ctx } from '../core/ctx.js';
import { Missing, RateTable } from '../domain/rates.js';
import { hctx } from './households.js';
import { visibilitySql } from './entities-rest.js';
import { accountCurrencies } from './reports.js';
import { compileSearch } from './search.js';

const DIMS = ['month', 'week', 'category', 'account', 'payee', 'tag', 'type'];
const MEASURES = ['sum', 'count', 'avg', 'min', 'max'];
const ALLOWED = new Set(['from', 'to', 'filter', 'groupBy', 'measures', 'sort', 'limit']);

interface Agg { sum: number; count: number; min: number | null; max: number | null }
const newAgg = (): Agg => ({ sum: 0, count: 0, min: null, max: null });
function addAgg(a: Agg, v: number, n = 1, mn = v, mx = v): void {
  a.sum += v;
  a.count += n;
  a.min = a.min === null || mn < a.min ? mn : a.min;
  a.max = a.max === null || mx > a.max ? mx : a.max;
}

function cmpKey(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a < b ? -1 : 1;
}

export function runQuery(ctx: Ctx, body: any): any {
  if (!isObj(body)) validation('body required');
  for (const k of Object.keys(body)) if (!ALLOWED.has(k)) validation(`unknown field ${k}`);
  const { from, to } = body;
  if (!isDate(from) || !isDate(to) || from > to) validation('from/to invalid');
  if (dateToDays(to) - dateToDays(from) + 1 > 3660) validation('range too long');
  const filter = body.filter ?? '';
  if (typeof filter !== 'string' || filter.length > 500) validation('filter invalid');
  const groupBy: string[] = body.groupBy ?? [];
  if (!Array.isArray(groupBy) || groupBy.length > 3 || groupBy.some((g) => !DIMS.includes(g)) || new Set(groupBy).size !== groupBy.length) validation('groupBy invalid');
  const measures: string[] = body.measures;
  if (!Array.isArray(measures) || measures.length === 0 || measures.some((m) => !MEASURES.includes(m)) || new Set(measures).size !== measures.length) validation('measures invalid');
  const sort: Array<{ by: string; dir: string }> = body.sort ?? [];
  if (!Array.isArray(sort)) validation('sort invalid');
  const seenBy = new Set<string>();
  for (const s of sort) {
    if (!isObj(s) || Object.keys(s).some((k) => k !== 'by' && k !== 'dir')) validation('sort item invalid');
    if (!(groupBy.includes(s.by) || measures.includes(s.by)) || (s.dir !== 'asc' && s.dir !== 'desc') || seenBy.has(s.by)) validation('sort invalid');
    seenBy.add(s.by);
  }
  const limit = body.limit ?? 1000;
  if (!isInt(limit) || limit < 1 || limit > 1000) validation('limit invalid');
  const compiled = compileSearch(ctx, filter);

  const cur = accountCurrencies(ctx.hid);
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const missing = new Missing();
  const groups = new Map<string, { keys: (string | null)[]; agg: Agg }>();
  const totals = newAgg();
  const params: any[] = [ctx.hid, from, to, ...compiled.params];
  const where = `hid = ? AND deleted = 0 AND type != 'transfer' AND pending = 0 AND date >= ? AND date <= ? AND ${compiled.sql}${visibilitySql(ctx, params)}`;
  const needSplits = groupBy.includes('category') || measures.includes('min') || measures.includes('max');
  const fast = !needSplits && !groupBy.includes('tag') && !groupBy.includes('payee');
  const addGroup = (keys: (string | null)[], v: number, n: number, mn: number, mx: number) => {
    const k = JSON.stringify(keys);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { keys, agg: newAgg() }));
    addAgg(g.agg, v, n, mn, mx);
  };
  if (fast) {
    const foreign = [...cur].filter(([, c]) => c !== ctx.h.base).map(([id]) => id);
    const fq = foreign.map(() => '?').join(',');
    const keyOf = (date: string, a: string, type: string) =>
      groupBy.map((g) => (g === 'month' ? date.slice(0, 7) : g === 'week' ? isoWeek(date) : g === 'account' ? a : type));
    // base-currency accounts: aggregate in SQL per (account, date, type)
    for (const r of iterate<{ a: string; date: string; type: string; s: number; n: number }>(
      `SELECT account_id a, date, type, SUM(amount) s, SUM(length(cats) - length(replace(cats, ',', '')) - 1) n FROM txs WHERE ${where}${foreign.length ? ` AND account_id NOT IN (${fq})` : ''} GROUP BY account_id, date, type`,
      ...params, ...foreign,
    )) {
      const v = (r.type === 'income' ? 1 : -1) * r.s;
      addAgg(totals, v, r.n, v, v);
      addGroup(keyOf(r.date, r.a, r.type), v, r.n, v, v);
    }
    if (foreign.length) {
      for (const r of iterate<{ date: string; type: string; a: string; data: string }>(
        `SELECT date, type, account_id a, data FROM txs WHERE ${where} AND account_id IN (${fq})`,
        ...params, ...foreign,
      )) {
        const t = JSON.parse(r.data);
        const c = cur.get(r.a) ?? ctx.h.base;
        const rate = rates.get(c, r.date);
        if (rate === null) {
          missing.add(c, r.date);
          continue;
        }
        const sign = r.type === 'income' ? 1 : -1;
        let v = 0;
        for (const sp of t.splits) v += sign * convert(sp.amount, rate);
        const n = t.splits.length;
        addAgg(totals, v, n, v, v);
        addGroup(keyOf(r.date, r.a, r.type), v, n, v, v);
      }
    }
  } else {
    for (const r of iterate<{ data: string }>(`SELECT data FROM txs WHERE ${where}`, ...params)) {
      const t = JSON.parse(r.data);
      const c = cur.get(t.accountId) ?? ctx.h.base;
      const rate = rates.get(c, t.date);
      if (rate === null) {
        missing.add(c, t.date);
        continue;
      }
      const sign = t.type === 'income' ? 1 : -1;
      const tags: (string | null)[] = groupBy.includes('tag') ? (t.tags.length ? t.tags : [null]) : [null];
      const payee = String(t.payee ?? '').trim().toLowerCase() || null;
      for (const s of t.splits) {
        const v = sign * convert(s.amount, rate);
        addAgg(totals, v);
        for (const tag of tags) {
          const keys = groupBy.map((g) => {
            switch (g) {
              case 'month': return t.date.slice(0, 7);
              case 'week': return isoWeek(t.date);
              case 'category': return s.categoryId;
              case 'account': return t.accountId;
              case 'payee': return payee;
              case 'tag': return tag;
              default: return t.type;
            }
          });
          addGroup(keys, v, 1, v, v);
        }
      }
    }
  }
  missing.throwIf();
  const measureVal = (a: Agg, m: string): number | null => {
    switch (m) {
      case 'sum': return a.sum;
      case 'count': return a.count;
      case 'min': return a.min;
      case 'max': return a.max;
      default: return a.count ? Number(divRoundHalfAway(BigInt(a.sum), BigInt(a.count))) : null;
    }
  };
  let rows = [...groups.values()];
  if (!groupBy.length && totals.count === 0) rows = [];
  rows.sort((x, y) => {
    for (const s of sort) {
      let c: number;
      const gi = groupBy.indexOf(s.by);
      if (gi >= 0) c = cmpKey(x.keys[gi], y.keys[gi]);
      else {
        const a = measureVal(x.agg, s.by) ?? -Infinity;
        const b = measureVal(y.agg, s.by) ?? -Infinity;
        c = a < b ? -1 : a > b ? 1 : 0;
      }
      if (c) return s.dir === 'desc' ? -c : c;
    }
    for (let i = 0; i < groupBy.length; i++) {
      const c = cmpKey(x.keys[i], y.keys[i]);
      if (c) return c;
    }
    return 0;
  });
  const truncated = rows.length > limit;
  const out = rows.slice(0, limit).map((g) => {
    const o: any = { keys: Object.fromEntries(groupBy.map((d, i) => [d, g.keys[i]])) };
    for (const m of measures) o[m] = measureVal(g.agg, m);
    return o;
  });
  const tot: any = {};
  for (const m of measures) tot[m] = totals.count === 0 ? (m === 'sum' || m === 'count' ? 0 : null) : measureVal(totals, m);
  return { rows: out, totals: tot, truncated };
}

route('POST', '/api/households/:hid/reports/query', (req) => runQuery(hctx(req), req.body), { mode: 'read' });

import { route } from '../core/http.js';
import { all, iterate } from '../core/db.js';
import { validation } from '../core/errors.js';
import { isMonth, lastDayOfMonth, monthDiff, monthsRange, prevMonth } from '../core/dates.js';
import { convert } from '../core/money.js';
import type { Ctx } from '../core/ctx.js';
import { listLive } from '../store/store.js';
import { RateTable, Missing, MissingPrice } from '../domain/rates.js';
import { balancesAsOf } from '../domain/core.js';
import { isVisible } from '../domain/ops.js';
import { hctx } from './households.js';
import { accountValueExtras, networthExtras, networthRateExtras } from './hooks.js';
import { visibilitySql } from './entities-rest.js';

export function accountCurrencies(hid: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of all<{ id: string; data: string }>("SELECT id, data FROM ents WHERE hid = ? AND type = 'account'", hid)) m.set(r.id, JSON.parse(r.data).currency);
  return m;
}

/** spent per expense category in month (base currency) */
export function spentByCategory(ctx: Ctx, month: string, rates: RateTable, missing: Missing, cur: Map<string, string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of iterate<{ data: string }>(
    "SELECT data FROM txs WHERE hid = ? AND deleted = 0 AND type = 'expense' AND date >= ? AND date <= ?",
    ctx.hid, `${month}-01`, lastDayOfMonth(month),
  )) {
    const t = JSON.parse(r.data);
    const c = cur.get(t.accountId) ?? ctx.h.base;
    const rate = rates.get(c, t.date);
    if (rate === null) {
      missing.add(c, t.date);
      continue;
    }
    for (const s of t.splits) out.set(s.categoryId, (out.get(s.categoryId) ?? 0) + convert(s.amount, rate));
  }
  return out;
}

export function budgetStatus(ctx: Ctx, month: string): any[] {
  const budgets = listLive(ctx.hid, 'budget');
  const byId = new Map(budgets.map((b) => [b.id, b]));
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const cur = accountCurrencies(ctx.hid);
  const missing = new Missing();
  const spentCache = new Map<string, Map<string, number>>();
  const spentOf = (m: string, cat: string): number => {
    let s = spentCache.get(m);
    if (!s) {
      s = spentByCategory(ctx, m, rates, missing, cur);
      spentCache.set(m, s);
    }
    return s.get(cat) ?? 0;
  };
  const remCache = new Map<string, number>();
  const remaining = (b: any): number => {
    const cached = remCache.get(b.id);
    if (cached !== undefined) return cached;
    const v = b.limit + carryIn(b) - spentOf(b.month, b.categoryId);
    remCache.set(b.id, v);
    return v;
  };
  const carryIn = (b: any): number => {
    const pb = byId.get(`${prevMonth(b.month)}:${b.categoryId}`);
    return pb && pb.rollover ? remaining(pb) : 0;
  };
  const cats = new Map(listLive(ctx.hid, 'category').map((c) => [c.id, c]));
  const rows = budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const ci = carryIn(b);
      const spent = spentOf(month, b.categoryId);
      const available = b.limit + ci;
      const rem = available - spent;
      return { id: b.id, month: b.month, categoryId: b.categoryId, limit: b.limit, rollover: b.rollover, version: b.version, spent, carryIn: ci, available, remaining: rem, over: rem < 0 };
    });
  missing.throwIf();
  rows.sort((a, b) => {
    const na = (cats.get(a.categoryId)?.name ?? '').toLowerCase();
    const nb = (cats.get(b.categoryId)?.name ?? '').toLowerCase();
    return na < nb ? -1 : na > nb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return rows;
}

function monthRange(req: any): [string, string] {
  const from = req.query.get('from');
  const to = req.query.get('to');
  if (!isMonth(from) || !isMonth(to)) validation('from and to must be YYYY-MM');
  if (from > to) validation('from must be <= to');
  if (monthDiff(from, to) + 1 > 120) validation('at most 120 months');
  return [from, to];
}

export function cashflow(ctx: Ctx, from: string, to: string): any[] {
  const months = monthsRange(from, to);
  const acc = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0, net: 0 }]));
  const cur = accountCurrencies(ctx.hid);
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const missing = new Missing();
  const params: any[] = [ctx.hid, `${from}-01`, lastDayOfMonth(to)];
  const vis = visibilitySql(ctx, params);
  const baseAccs = new Set([...cur].filter(([, c]) => c === ctx.h.base).map(([id]) => id));
  // aggregated for base-currency accounts (incrementally maintained monthly totals)
  const mParams: any[] = [ctx.hid, from, to];
  let mVis = '';
  if (ctx.accounts !== null) {
    const ids = [...ctx.accounts];
    mVis = ids.length ? ` AND account_id IN (${ids.map(() => '?').join(',')})` : ' AND 0';
    mParams.push(...ids);
  }
  void vis;
  for (const r of all<{ a: string; m: string; type: string; s: number }>(
    `SELECT account_id a, month m, type, total s FROM tx_month WHERE hid = ? AND month >= ? AND month <= ?${mVis}`,
    ...mParams,
  )) {
    if (!baseAccs.has(r.a)) continue;
    const row = acc.get(r.m)!;
    if (r.type === 'income') row.income += r.s;
    else row.expense += r.s;
  }
  const foreign = [...cur.keys()].filter((id) => !baseAccs.has(id));
  if (foreign.length) {
    const p2: any[] = [ctx.hid, `${from}-01`, lastDayOfMonth(to), ...foreign];
    const vis2 = visibilitySql(ctx, p2);
    for (const r of iterate<{ a: string; date: string; type: string; amount: number }>(
      `SELECT account_id a, date, type, amount FROM txs WHERE hid = ? AND deleted = 0 AND type != 'transfer' AND date >= ? AND date <= ? AND account_id IN (${foreign.map(() => '?').join(',')})${vis2}`,
      ...p2,
    )) {
      const c = cur.get(r.a)!;
      const rate = rates.get(c, r.date);
      if (rate === null) {
        missing.add(c, r.date);
        continue;
      }
      const row = acc.get(r.date.slice(0, 7))!;
      const v = convert(r.amount, rate);
      if (r.type === 'income') row.income += v;
      else row.expense += v;
    }
  }
  missing.throwIf();
  return months.map((m) => {
    const r = acc.get(m)!;
    r.net = r.income - r.expense;
    return r;
  });
}

route('GET', '/api/households/:hid/reports/cashflow', (req) => {
  const ctx = hctx(req);
  const [from, to] = monthRange(req);
  return { baseCurrency: ctx.h.base, months: cashflow(ctx, from, to) };
});

export function networth(ctx: Ctx, from: string, to: string): any[] {
  const months = monthsRange(from, to);
  const accounts = listLive(ctx.hid, 'account').filter((a) => isVisible(ctx, 'account', a));
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const dates = months.map(lastDayOfMonth);
  const extras = networthExtras.map((f) => f(ctx, dates, accounts)).filter((x): x is Map<string, number> => !!x);
  // account-currency extras (market value of holdings); PRICE_MISSING before RATE_MISSING (INVEST.md §5)
  const mp = new MissingPrice();
  const accExtras = accountValueExtras.map((f) => f(ctx, dates, accounts, mp));
  mp.throwIf();
  const missing = new Missing();
  const rateExtras = networthRateExtras.map((f) => f(ctx, dates, (c, d) => rates.get(c, d), missing));
  const out = months.map((m, i) => {
    const d = dates[i];
    const bal = balancesAsOf(ctx.hid, d);
    let value = 0;
    for (const a of accounts) {
      let b = a.openingBalance + (bal.get(a.id) ?? 0);
      for (const x of accExtras) b += x.get(`${a.id}|${d}`) ?? 0;
      if (b === 0) continue;
      const rate = rates.get(a.currency, d);
      if (rate === null) {
        missing.add(a.currency, d);
        continue;
      }
      value += convert(b, rate);
    }
    for (const e of extras) value += e.get(d) ?? 0;
    for (const e of rateExtras) value += e.get(d) ?? 0;
    return { month: m, value };
  });
  missing.throwIf();
  return out;
}

route('GET', '/api/households/:hid/reports/networth', (req) => {
  const ctx = hctx(req);
  const [from, to] = monthRange(req);
  return { baseCurrency: ctx.h.base, months: networth(ctx, from, to) };
});

route('GET', '/api/households/:hid/reports/categories', (req) => {
  const ctx = hctx(req);
  const month = req.query.get('month');
  if (!isMonth(month)) validation('month must be YYYY-MM');
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const cur = accountCurrencies(ctx.hid);
  const missing = new Missing();
  const out = new Map<string, number>();
  const params: any[] = [ctx.hid, `${month}-01`, lastDayOfMonth(month)];
  const vis = visibilitySql(ctx, params);
  for (const r of iterate<{ data: string }>(
    `SELECT data FROM txs WHERE hid = ? AND deleted = 0 AND type = 'expense' AND date >= ? AND date <= ?${vis}`,
    ...params,
  )) {
    const t = JSON.parse(r.data);
    const c = cur.get(t.accountId) ?? ctx.h.base;
    const rate = rates.get(c, t.date);
    if (rate === null) {
      missing.add(c, t.date);
      continue;
    }
    for (const s of t.splits) out.set(s.categoryId, (out.get(s.categoryId) ?? 0) + convert(s.amount, rate));
  }
  missing.throwIf();
  const cats = new Map(listLive(ctx.hid, 'category').map((c) => [c.id, c]));
  const list = [...out]
    .filter(([id, v]) => v > 0 && cats.get(id)?.kind === 'expense')
    .map(([id, v]) => ({ categoryId: id, name: cats.get(id)!.name, spent: v }));
  list.sort((a, b) => b.spent - a.spent || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { baseCurrency: ctx.h.base, categories: list };
});

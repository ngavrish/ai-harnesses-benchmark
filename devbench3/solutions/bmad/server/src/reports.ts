import { db } from './db.js';
import { ApiError, invalid } from './lib/errors.js';
import { addMonth, lastDayOfMonth, monthDiff, reqMonth, type Obj } from './lib/validate.js';
import { convertMicro, MissingRate, RateTable } from './lib/money.js';
import type { Ctx } from './context.js';
import { listEnt } from './store.js';
import { accountExtraValue, extraBalance, networthExtras } from './hooks.js';
import { visibleAccSql } from './routes/core.js';

export function rateTable(ctx: Ctx): RateTable {
  return new RateTable(ctx.hh.base_currency, db().all('SELECT currency, date, rate FROM rates WHERE hid = ?', ctx.hid));
}

export function accountCurrencies(hid: string): Map<string, string> {
  const m = new Map<string, string>();
  for (const a of listEnt(hid, 'account')) m.set(a.id, a.currency);
  return m;
}

/** spent per category for month (all accounts, base currency). Throws RATE_MISSING. */
export function spentByCategory(ctx: Ctx, month: string, catFilter?: Set<string>): Map<string, number> {
  const base = ctx.hh.base_currency;
  const cur = accountCurrencies(ctx.hid);
  const rates = rateTable(ctx);
  const miss = new MissingRate();
  const out = new Map<string, number>();
  const rows = db().all<{ cat: string; amount: number; date: string; acc: string }>(
    `SELECT s.cat AS cat, s.amount AS amount, s.date AS date, t.acc AS acc FROM tsplit s JOIN txi t ON t.hid = s.hid AND t.id = s.tx
     WHERE s.hid = ? AND s.type = 'expense' AND s.date >= ? AND s.date <= ?`,
    ctx.hid, `${month}-01`, `${month}-31`,
  );
  for (const r of rows) {
    if (catFilter && !catFilter.has(r.cat)) continue;
    const c = cur.get(r.acc) ?? base;
    let v = r.amount;
    if (c !== base) {
      const m = rates.get(c, r.date);
      if (m === null) {
        miss.note(c, r.date);
        continue;
      }
      v = convertMicro(r.amount, m);
    }
    out.set(r.cat, (out.get(r.cat) ?? 0) + v);
  }
  miss.throwIf();
  return out;
}

export function budgetsForMonth(ctx: Ctx, month: string): Obj[] {
  const budgets = listEnt(ctx.hid, 'budget');
  const byId = new Map<string, Obj>(budgets.map((b) => [b.id, b]));
  const cats = new Map<string, Obj>(listEnt(ctx.hid, 'category').map((c) => [c.id, c]));
  const spentCache = new Map<string, Map<string, number>>();
  const spent = (m: string, cat: string): number => {
    let s = spentCache.get(m);
    if (!s) {
      s = spentByCategory(ctx, m);
      spentCache.set(m, s);
    }
    return s.get(cat) ?? 0;
  };
  const remainingMemo = new Map<string, number>();
  const calc = (b: Obj): { spent: number; carryIn: number; available: number; remaining: number } => {
    // iterative chain backwards
    const chain: Obj[] = [b];
    let m = b.month;
    for (;;) {
      const pm = addMonth(m, -1);
      const pb = byId.get(`${pm}:${b.categoryId}`);
      if (!pb || !pb.rollover || remainingMemo.has(pb.id)) break;
      chain.push(pb);
      m = pm;
    }
    let res = { spent: 0, carryIn: 0, available: 0, remaining: 0 };
    for (let i = chain.length - 1; i >= 0; i--) {
      const cb = chain[i];
      const pb = byId.get(`${addMonth(cb.month, -1)}:${cb.categoryId}`);
      const carryIn = pb && pb.rollover ? remainingMemo.get(pb.id) ?? 0 : 0;
      const sp = spent(cb.month, cb.categoryId);
      const available = cb.limit + carryIn;
      res = { spent: sp, carryIn, available, remaining: available - sp };
      remainingMemo.set(cb.id, res.remaining);
    }
    return res;
  };
  const list = budgets.filter((b) => b.month === month);
  const out: Obj[] = list.map((b) => {
    const c = calc(b);
    return { ...b, spent: c.spent, carryIn: c.carryIn, available: c.available, remaining: c.remaining, over: c.remaining < 0 };
  });
  out.sort((a, b) => {
    const na = (cats.get(a.categoryId)?.name ?? '').toLowerCase(), nb = (cats.get(b.categoryId)?.name ?? '').toLowerCase();
    return na < nb ? -1 : na > nb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return out;
}

/** budget numbers for one budget id (used by thresholds) */
export function budgetNumbers(ctx: Ctx, month: string, categoryId: string): Obj | null {
  const l = budgetsForMonth(ctx, month).find((b) => b.categoryId === categoryId);
  return l ?? null;
}

function monthRange(q: URLSearchParams): string[] {
  const from = reqMonth(q.get('from'), 'from');
  const to = reqMonth(q.get('to'), 'to');
  if (from > to) invalid('from must be <= to');
  const n = monthDiff(from, to) + 1;
  if (n > 120) invalid('at most 120 months');
  const months: string[] = [];
  for (let i = 0; i < n; i++) months.push(addMonth(from, i));
  return months;
}

export function cashflow(ctx: Ctx, q: URLSearchParams): Obj {
  const months = monthRange(q);
  const base = ctx.hh.base_currency;
  const cur = accountCurrencies(ctx.hid);
  const vis = visibleAccSql(ctx);
  const from = `${months[0]}-01`, to = `${months[months.length - 1]}-31`;
  const res = new Map<string, { income: number; expense: number }>(months.map((m) => [m, { income: 0, expense: 0 }]));
  const baseAccs = [...cur.entries()].filter(([, c]) => c === base).map(([id]) => id);
  const otherAccs = [...cur.entries()].filter(([, c]) => c !== base).map(([id]) => id);
  if (baseAccs.length) {
    const rows = db().all<{ m: string; type: string; s: number; acc: string }>(
      `SELECT substr(t.date, 1, 7) AS m, t.type AS type, t.acc AS acc, SUM(t.amount) AS s FROM txi t
       WHERE t.hid = ? AND t.type IN ('income','expense') AND t.date >= ? AND t.date <= ?${vis.sql}
       GROUP BY m, t.type, t.acc`,
      ctx.hid, from, to, ...vis.params,
    );
    const baseSet = new Set(baseAccs);
    for (const r of rows) {
      if (!baseSet.has(r.acc)) continue;
      const e = res.get(r.m);
      if (!e) continue;
      if (r.type === 'income') e.income += r.s;
      else e.expense += r.s;
    }
  }
  if (otherAccs.length) {
    const rates = rateTable(ctx);
    const miss = new MissingRate();
    const ph = otherAccs.map(() => '?').join(',');
    const rows = db().all<{ date: string; type: string; amount: number; acc: string }>(
      `SELECT t.date AS date, t.type AS type, t.amount AS amount, t.acc AS acc FROM txi t
       WHERE t.hid = ? AND t.type IN ('income','expense') AND t.date >= ? AND t.date <= ? AND t.acc IN (${ph})${vis.sql}`,
      ctx.hid, from, to, ...otherAccs, ...vis.params,
    );
    for (const r of rows) {
      const c = cur.get(r.acc)!;
      const m = rates.get(c, r.date);
      if (m === null) {
        miss.note(c, r.date);
        continue;
      }
      const v = convertMicro(r.amount, m);
      const e = res.get(r.date.slice(0, 7));
      if (!e) continue;
      if (r.type === 'income') e.income += v;
      else e.expense += v;
    }
    miss.throwIf();
  }
  return {
    baseCurrency: base,
    months: months.map((m) => {
      const e = res.get(m)!;
      return { month: m, income: e.income, expense: e.expense, net: e.income - e.expense };
    }),
  };
}

export function networth(ctx: Ctx, q: URLSearchParams): Obj {
  const months = monthRange(q);
  const base = ctx.hh.base_currency;
  const accounts = listEnt(ctx.hid, 'account').filter((a) => ctx.access === null || ctx.access.has(a.id));
  const lastDays = months.map((m) => lastDayOfMonth(m));
  const end = lastDays[lastDays.length - 1];
  // per-account cumulative balances at each month end
  const values: number[][] = accounts.map(() => months.map(() => 0));
  accounts.forEach((a, ai) => {
    const rows = db().all<{ m: string; s: number }>(
      `SELECT m, SUM(s) AS s FROM (
         SELECT substr(date, 1, 7) AS m, SUM(CASE type WHEN 'income' THEN amount ELSE -amount END) AS s FROM txi WHERE hid = ? AND acc = ? AND date <= ? GROUP BY m
         UNION ALL
         SELECT substr(date, 1, 7) AS m, SUM(amount2) AS s FROM txi WHERE hid = ? AND acc2 = ? AND date <= ? GROUP BY m
       ) GROUP BY m ORDER BY m`,
      ctx.hid, a.id, end, ctx.hid, a.id, end,
    );
    let acc = a.openingBalance as number;
    let ri = 0;
    months.forEach((m, mi) => {
      while (ri < rows.length && rows[ri].m <= m) acc += rows[ri++].s;
      values[ai][mi] = acc + extraBalance(ctx.hid, a.id, lastDays[mi]);
    });
  });
  // market values (PRICE_MISSING before rates)
  let priceMiss: ApiError | null = null;
  accounts.forEach((a, ai) => {
    months.forEach((_m, mi) => {
      try {
        values[ai][mi] += accountExtraValue(ctx, a.id, lastDays[mi]);
      } catch (e) {
        if (!(e instanceof ApiError) || e.code !== 'PRICE_MISSING') throw e;
        const k = (x: ApiError) => `${String(x.extra.date)}\u0000${String(x.extra.symbol)}`;
        if (!priceMiss || k(e) < k(priceMiss)) priceMiss = e;
      }
    });
  });
  if (priceMiss) throw priceMiss;
  const rates = rateTable(ctx);
  const miss = new MissingRate();
  const totals = months.map(() => 0);
  accounts.forEach((a, ai) => {
    months.forEach((_m, mi) => {
      const v = values[ai][mi];
      if (v === 0) return;
      if (a.currency === base) {
        totals[mi] += v;
        return;
      }
      const r = rates.get(a.currency, lastDays[mi]);
      if (r === null) {
        miss.note(a.currency, lastDays[mi]);
        return;
      }
      totals[mi] += convertMicro(v, r);
    });
  });
  let extras: number[] = [];
  try {
    extras = networthExtras(ctx, lastDays);
  } catch (e) {
    if (!(e instanceof ApiError) || e.code !== 'RATE_MISSING') throw e;
    miss.note(String(e.extra.currency), String(e.extra.date));
  }
  miss.throwIf();
  return { baseCurrency: base, months: months.map((m, i) => ({ month: m, value: totals[i] + extras[i] })) };
}

export function categoriesReport(ctx: Ctx, month: string): Obj {
  const cats = listEnt(ctx.hid, 'category').filter((c) => c.kind === 'expense');
  let spent: Map<string, number>;
  if (ctx.access === null) spent = spentByCategory(ctx, month);
  else spent = spentVisible(ctx, month);
  const out = cats
    .map((c) => ({ categoryId: c.id, name: c.name, spent: spent.get(c.id) ?? 0 }))
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { baseCurrency: ctx.hh.base_currency, categories: out };
}

function spentVisible(ctx: Ctx, month: string): Map<string, number> {
  const base = ctx.hh.base_currency;
  const cur = accountCurrencies(ctx.hid);
  const rates = rateTable(ctx);
  const miss = new MissingRate();
  const out = new Map<string, number>();
  const vis = visibleAccSql(ctx);
  const rows = db().all<{ cat: string; amount: number; date: string; acc: string }>(
    `SELECT s.cat AS cat, s.amount AS amount, s.date AS date, t.acc AS acc FROM tsplit s JOIN txi t ON t.hid = s.hid AND t.id = s.tx
     WHERE s.hid = ? AND s.type = 'expense' AND s.date >= ? AND s.date <= ?${vis.sql}`,
    ctx.hid, `${month}-01`, `${month}-31`, ...vis.params,
  );
  for (const r of rows) {
    const c = cur.get(r.acc) ?? base;
    let v = r.amount;
    if (c !== base) {
      const m = rates.get(c, r.date);
      if (m === null) {
        miss.note(c, r.date);
        continue;
      }
      v = convertMicro(r.amount, m);
    }
    out.set(r.cat, (out.get(r.cat) ?? 0) + v);
  }
  miss.throwIf();
  return out;
}

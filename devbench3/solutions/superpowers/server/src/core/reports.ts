import type { App } from '../app.js';
import { q } from '../db.js';
import { validation } from '../errors.js';
import type { Ctx } from '../http/context.js';
import type { Router } from '../http/router.js';
import { txnBalanceDelta } from './balance.js';
import { addMonths, isMonth, lastDayOfMonth, monthDiff, monthRange } from './dates.js';
import { RateBook } from './rates.js';
import { accountValueHooks, balanceHooks, networthHooks, networthPrechecks, type ReadCtx } from './registry.js';
import { listEntities, listVisible } from './store.js';
import { txnVisibilitySql } from './rest.js';

function accountCurrencies(c: ReadCtx): Map<string, string> {
  const m = new Map<string, string>();
  const rows = q(c.db, `SELECT id, json_extract(data, '$.currency') AS cur FROM ent WHERE hid = ? AND type = 'account'`).all(c.hid) as Array<{
    id: string;
    cur: string;
  }>;
  for (const r of rows) m.set(r.id, r.cur);
  return m;
}

/**
 * spent per category for month M (expense splits converted per split at txn date).
 * restrictTo: only these categories are converted (others ignored). visibleOnly applies ACCESS filters.
 */
export function spentByCategory(c: ReadCtx, book: RateBook, month: string, restrictTo: Set<string> | null, visibleOnly: boolean): Map<string, number> {
  const curs = accountCurrencies(c);
  let sql = `SELECT k_date, k_acc, data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_date >= ? AND k_date <= ? AND k_kind = 'expense'`;
  const args: Array<string | number> = [c.hid, `${month}-01`, lastDayOfMonth(month)];
  if (visibleOnly) {
    const v = txnVisibilitySql(c);
    sql += v.sql;
    args.push(...v.args);
  }
  const out = new Map<string, number>();
  for (const r of c.db.prepare(sql).iterate(...args) as Iterable<{ k_date: string; k_acc: string; data: string }>) {
    const t = JSON.parse(r.data);
    const cur = curs.get(r.k_acc) ?? book.base;
    for (const s of t.splits as Array<{ categoryId: string; amount: number }>) {
      if (restrictTo && !restrictTo.has(s.categoryId)) continue;
      out.set(s.categoryId, (out.get(s.categoryId) ?? 0) + book.toBase(s.amount, cur, r.k_date));
    }
  }
  return out;
}

export function budgetsReport(c: ReadCtx, month: string): any[] {
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const budgetAt = new Map<string, any>();
  const getBudget = (m: string, cat: string): any | null => {
    const k = `${m}:${cat}`;
    if (!budgetAt.has(k)) {
      const r = q(c.db, `SELECT data FROM ent WHERE hid = ? AND type = 'budget' AND id = ? AND deleted = 0`).get(c.hid, k) as { data: string } | undefined;
      budgetAt.set(k, r ? JSON.parse(r.data) : null);
    }
    return budgetAt.get(k);
  };
  const spentMemo = new Map<string, Map<string, number>>();
  const budgetCatsOf = (m: string): Set<string> => {
    const rows = q(c.db, `SELECT k_acc FROM ent WHERE hid = ? AND type = 'budget' AND deleted = 0 AND k_date = ?`).all(c.hid, `${m}-01`) as Array<{ k_acc: string }>;
    return new Set(rows.map((r) => r.k_acc));
  };
  const spent = (m: string, cat: string): number => {
    let s = spentMemo.get(m);
    if (!s) {
      s = spentByCategory(c, book, m, budgetCatsOf(m), false);
      spentMemo.set(m, s);
    }
    return s.get(cat) ?? 0;
  };
  const remMemo = new Map<string, number>();
  const carryIn = (m: string, cat: string): number => {
    const pm = addMonths(m, -1);
    const pb = getBudget(pm, cat);
    if (!pb || !pb.rollover) return 0;
    return remaining(pm, cat);
  };
  const remaining = (m: string, cat: string): number => {
    const k = `${m}:${cat}`;
    const memo = remMemo.get(k);
    if (memo !== undefined) return memo;
    // iterative over the rollover chain to avoid deep recursion
    const chain: string[] = [m];
    let cm = m;
    for (;;) {
      const pm = addMonths(cm, -1);
      const pb = getBudget(pm, cat);
      if (!pb || !pb.rollover || remMemo.has(`${pm}:${cat}`)) break;
      chain.push(pm);
      cm = pm;
    }
    let val = 0;
    for (let i = chain.length - 1; i >= 0; i--) {
      const mm = chain[i];
      const b = getBudget(mm, cat)!;
      const ci = carryIn(mm, cat);
      val = b.limit + ci - spent(mm, cat);
      remMemo.set(`${mm}:${cat}`, val);
    }
    return val;
  };
  const rows = q(c.db, `SELECT data FROM ent WHERE hid = ? AND type = 'budget' AND deleted = 0 AND k_date = ?`).all(c.hid, `${month}-01`) as Array<{
    data: string;
  }>;
  const cats = new Map<string, string>();
  for (const cat of listEntities(c.db, c.hid, 'category')) cats.set(cat.id, String(cat.name));
  const out = rows.map((r) => {
    const b = JSON.parse(r.data);
    const ci = carryIn(month, b.categoryId);
    const sp = spent(month, b.categoryId);
    const available = b.limit + ci;
    const rem = available - sp;
    return { ...b, spent: sp, carryIn: ci, available, remaining: rem, over: rem < 0 };
  });
  book.throwIfMissing();
  out.sort((a, b) => {
    const na = (cats.get(a.categoryId) ?? '').toLowerCase();
    const nb = (cats.get(b.categoryId) ?? '').toLowerCase();
    return na < nb ? -1 : na > nb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return out;
}

function monthParams(ctx: Ctx): { from: string; to: string } {
  const { from, to } = ctx.query;
  if (!isMonth(from) || !isMonth(to)) throw validation('from and to must be YYYY-MM');
  if (from > to) throw validation('from must be <= to');
  if (monthDiff(from, to) + 1 > 120) throw validation('at most 120 months');
  return { from, to };
}

export function cashflowReport(c: ReadCtx, from: string, to: string): Array<{ month: string; income: number; expense: number; net: number }> {
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const months = monthRange(from, to);
  const acc = new Map(months.map((m) => [m, { income: 0, expense: 0 }]));
  const byCur = new Map<string, string[]>();
  for (const a of listVisible(c, 'account')) {
    const l = byCur.get(a.currency) ?? [];
    l.push(a.id);
    byCur.set(a.currency, l);
  }
  const d1 = `${from}-01`;
  const d2 = lastDayOfMonth(to);
  const base = `FROM ent e INDEXED BY ent_txn_search WHERE e.hid = ? AND e.type = 'transaction' AND e.k_acc = ?
    AND e.k_date >= ? AND e.k_date <= ? AND e.deleted = 0 AND e.k_kind IN ('income', 'expense')`;
  const vis = txnVisibilitySql(c);
  const add = (rows: Array<{ m: string; k: string; s: number }>) => {
    for (const r of rows) {
      const slot = acc.get(r.m);
      if (!slot) continue;
      if (r.k === 'income') slot.income += r.s;
      else slot.expense += r.s;
    }
  };
  for (const [cur, ids] of byCur) {
    if (cur !== book.base) {
      let first: string | null = null;
      for (const id of ids) {
        const f = c.db.prepare(`SELECT MIN(e.k_date) AS d ${base}${vis.sql}`).get(c.hid, id, d1, d2, ...vis.args) as { d: string | null };
        if (f.d && (first === null || f.d < first)) first = f.d;
      }
      if (first === null) continue;
      const minRate = book.minDate(cur);
      if (minRate === null || first < minRate) {
        book.noteMissing(cur, first);
        continue;
      }
    }
    for (const id of ids) {
      if (cur === book.base && vis.sql === '') {
        // base currency, no ACCESS filter: monthly income/expense sums maintained in acc_month (see db.ts)
        const rows = q(c.db, 'SELECT month AS m, inc, exp FROM acc_month WHERE hid = ? AND acc = ? AND month >= ? AND month <= ?').all(
          c.hid, id, from, to,
        ) as Array<{ m: string; inc: number; exp: number }>;
        for (const r of rows) {
          add([
            { m: r.m, k: 'income', s: r.inc },
            { m: r.m, k: 'expense', s: r.exp },
          ]);
        }
        continue;
      }
      if (cur === book.base) {
        // one covering-index range per month (no temp b-tree for GROUP BY)
        const st = c.db.prepare(
          `SELECT SUM(CASE WHEN e.k_kind = 'income' THEN e.k_amount ELSE 0 END) AS i, SUM(CASE WHEN e.k_kind = 'expense' THEN e.k_amount ELSE 0 END) AS x ${base}${vis.sql}`,
        );
        for (const m of months) {
          const r = st.get(c.hid, id, `${m}-01`, lastDayOfMonth(m), ...vis.args) as { i: number | null; x: number | null };
          add([
            { m, k: 'income', s: r.i ?? 0 },
            { m, k: 'expense', s: r.x ?? 0 },
          ]);
        }
        continue;
      }
      const mx = c.db.prepare(`SELECT MAX(e.k_amount) AS mx ${base}${vis.sql}`).get(c.hid, id, d1, d2, ...vis.args) as { mx: number | null };
      const intervals = book.intervals(cur);
      if ((mx.mx ?? 0) * book.maxRate() < 9e18) {
        // one index range per rate interval [date_i, date_i+1); exact per-transaction half-away rounding in integer SQL
        const st = c.db.prepare(
          `SELECT substr(e.k_date, 1, 7) AS m, e.k_kind AS k, SUM((e.k_amount * CAST(? AS INTEGER) + 500000) / 1000000) AS s
           FROM ent e INDEXED BY ent_txn_search WHERE e.hid = ? AND e.type = 'transaction' AND e.k_acc = ? AND e.k_date >= ? AND e.k_date < ?
             AND e.k_date >= ? AND e.k_date <= ? AND e.deleted = 0 AND e.k_kind IN ('income', 'expense')${vis.sql} GROUP BY m, k`,
        );
        for (const iv of intervals) {
          if (iv.to <= d1 || iv.from > d2) continue;
          add(st.all(iv.rate, c.hid, id, iv.from, iv.to, d1, d2, ...vis.args) as any);
        }
      } else {
        const agg = new Map<string, number>();
        for (const r of c.db.prepare(`SELECT substr(e.k_date, 1, 7) AS m, e.k_kind AS k, e.k_date AS d, e.k_amount AS a ${base}${vis.sql}`).iterate(c.hid, id, d1, d2, ...vis.args) as Iterable<any>) {
          const key = `${r.m}|${r.k}`;
          agg.set(key, (agg.get(key) ?? 0) + book.toBase(r.a, cur, r.d));
        }
        add([...agg].map(([key, s]) => ({ m: key.split('|')[0], k: key.split('|')[1], s })));
      }
    }
  }
  book.throwIfMissing();
  return months.map((m) => {
    const s = acc.get(m)!;
    return { month: m, income: s.income, expense: s.expense, net: s.income - s.expense };
  });
}

export function networthReport(c: ReadCtx, from: string, to: string): Array<{ month: string; value: number }> {
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const months = monthRange(from, to);
  const ends = months.map(lastDayOfMonth);
  const values = months.map(() => 0);
  const before = lastDayOfMonth(addMonths(from, -1));
  const d2 = ends[ends.length - 1];
  const accounts = listVisible(c, 'account');
  for (const p of networthPrechecks) p(c, accounts.map((a) => a.id), ends);
  for (const a of accounts) {
    let bal = a.openingBalance + txnBalanceDelta(c, a.id, before);
    const deltas = new Map<string, number>();
    // monthly net movement (income/expense/transfers in and out) from the acc_month aggregate
    const rows = q(c.db, 'SELECT month AS m, s FROM acc_month WHERE hid = ? AND acc = ? AND month > ? AND month <= ?').all(
      c.hid, a.id, before.slice(0, 7), d2.slice(0, 7),
    ) as Array<{ m: string; s: number }>;
    for (const r of rows) deltas.set(r.m, r.s);
    months.forEach((m, i) => {
      bal += deltas.get(m) ?? 0;
      let b = bal;
      for (const h of balanceHooks) b += h(c, a.id, ends[i]);
      for (const h of accountValueHooks) b += h(c, a.id, ends[i]);
      if (b !== 0) values[i] += book.toBase(b, a.currency, ends[i]);
    });
  }
  for (const h of networthHooks) {
    const extra = h(c, ends, book);
    extra.forEach((v, i) => (values[i] += v));
  }
  book.throwIfMissing();
  return months.map((m, i) => ({ month: m, value: values[i] }));
}

export function categoriesReport(c: ReadCtx, month: string): Array<{ categoryId: string; name: string; spent: number }> {
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const spent = spentByCategory(c, book, month, null, true);
  book.throwIfMissing();
  const names = new Map<string, any>();
  for (const cat of listEntities(c.db, c.hid, 'category')) names.set(cat.id, cat);
  const out: Array<{ categoryId: string; name: string; spent: number }> = [];
  for (const [id, s] of spent) {
    const cat = names.get(id);
    if (s > 0 && cat && cat.kind === 'expense') out.push({ categoryId: id, name: cat.name, spent: s });
  }
  out.sort((a, b) => b.spent - a.spent || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.categoryId < b.categoryId ? -1 : 1));
  return out;
}

export function registerReportRoutes(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  r.get(`${H}/budgets`, (ctx: Ctx) => {
    if (!isMonth(ctx.query.month)) throw validation('month must be YYYY-MM');
    return budgetsReport(ctx.rc(), ctx.query.month);
  });
  r.get(`${H}/reports/cashflow`, (ctx: Ctx) => {
    const { from, to } = monthParams(ctx);
    const c = ctx.rc();
    return { baseCurrency: c.hh.base_currency, months: cashflowReport(c, from, to) };
  });
  r.get(`${H}/reports/networth`, (ctx: Ctx) => {
    const { from, to } = monthParams(ctx);
    const c = ctx.rc();
    return { baseCurrency: c.hh.base_currency, months: networthReport(c, from, to) };
  });
  r.get(`${H}/reports/categories`, (ctx: Ctx) => {
    if (!isMonth(ctx.query.month)) throw validation('month must be YYYY-MM');
    const c = ctx.rc();
    return { baseCurrency: c.hh.base_currency, categories: categoriesReport(c, ctx.query.month) };
  });
}

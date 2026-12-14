import { Ctx, listEnt, mustEnt, getEnt, requireWrite, checkLimit, writeEnt, restricted } from './core.js';
import { route, H, hctx } from './http.js';
import { fail, v, isMonth, isStr, isDate, monthAdd, monthDiff, lastDay, parseDec, uuid } from './util.js';
import { RateBook, createTxData, isClosedDate, isReconciledTx, convertedRows } from './ledger.js';
import { visibilityWhere } from './api.js';

export function monthRange(from: unknown, to: unknown, max = 120): string[] {
  if (!isMonth(from) || !isMonth(to)) v('from and to must be YYYY-MM');
  const n = monthDiff(from as string, to as string);
  if (n < 0) v('from must be <= to');
  if (n + 1 > max) v(`at most ${max} months`);
  return Array.from({ length: n + 1 }, (_, i) => monthAdd(from as string, i));
}

export function cashflow(ctx: Ctx, months: string[]): any[] {
  const rb = new RateBook(ctx);
  const res = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0, net: 0 }]));
  const where = ['t.hid=?', 't.date>=?', 't.date<=?', "t.type IN ('income','expense')"];
  const params: any[] = [ctx.hh.id, months[0] + '-01', lastDay(months[months.length - 1])];
  visibilityWhere(ctx, where, params);
  const sql = `SELECT t.month m, t.type ty, SUM({CONV}) s FROM tx t WHERE ${where.join(' AND ')} AND {CURCOND} GROUP BY t.month, t.type`;
  for (const r of convertedRows<any>(ctx, sql, params, 't.amount', 't.date', 't.cur', rb)) (res.get(r.m) as any)[r.ty] += r.s;
  rb.check();
  return [...res.values()].map((x) => ({ ...x, net: x.income - x.expense }));
}

export const networthHooks: {
  accountExtra?: (ctx: Ctx, accountId: string, date: string) => number; // in account currency (market value)
  globalExtra?: (ctx: Ctx, date: string, rb: RateBook) => number; // base currency (assets - loans)
  precheck?: (ctx: Ctx, dates: string[]) => void; // e.g. PRICE_MISSING
} = {};

export function networth(ctx: Ctx, months: string[]): any[] {
  const accounts = listEnt(ctx, 'account');
  const ends = months.map(lastDay);
  networthHooks.precheck?.(ctx, ends);
  const rb = new RateBook(ctx);
  const first = ends[0];
  const hid = ctx.hh.id;
  const deltas = new Map<string, Map<string, number>>(); // acc -> month -> delta
  const initial = new Map<string, number>();
  const add = (acc: string, m: string, x: number) => {
    if (m < months[0]) {
      initial.set(acc, (initial.get(acc) ?? 0) + x);
      return;
    }
    let mm = deltas.get(acc);
    if (!mm) deltas.set(acc, (mm = new Map()));
    mm.set(m, (mm.get(m) ?? 0) + x);
  };
  const last = ends[ends.length - 1];
  for (const r of ctx.db.all<any>(
    `SELECT account_id a, CASE WHEN date<? THEN '0000-00' ELSE month END m, SUM(CASE WHEN type='income' THEN amount ELSE -amount END) s FROM tx WHERE hid=? AND date<=? GROUP BY a, m`,
    first.slice(0, 7) + '-01', hid, last,
  )) add(r.a, r.m, r.s);
  for (const r of ctx.db.all<any>(
    `SELECT to_account_id a, CASE WHEN date<? THEN '0000-00' ELSE month END m, SUM(to_amount) s FROM tx WHERE hid=? AND type='transfer' AND date<=? GROUP BY a, m`,
    first.slice(0, 7) + '-01', hid, last,
  )) add(r.a, r.m, r.s);
  const running = new Map(accounts.map((a) => [a.id, a.openingBalance + (initial.get(a.id) ?? 0)]));
  const out: any[] = [];
  months.forEach((m, i) => {
    let value = 0;
    for (const a of accounts) {
      const bal = running.get(a.id)! + (deltas.get(a.id)?.get(m) ?? 0);
      running.set(a.id, bal);
      const total = bal + (networthHooks.accountExtra ? networthHooks.accountExtra(ctx, a.id, ends[i]) : 0);
      if (total !== 0) value += rb.conv(total, a.currency, ends[i]);
    }
    if (networthHooks.globalExtra && !restricted(ctx)) value += networthHooks.globalExtra(ctx, ends[i], rb);
    out.push({ month: m, value });
  });
  rb.check();
  return out;
}

export function categoriesReport(ctx: Ctx, month: string): any[] {
  const rb = new RateBook(ctx);
  const where = ['s.hid=?', 's.month=?', "s.type='expense'"];
  const params: any[] = [ctx.hh.id, month];
  if (restricted(ctx)) {
    const ids = [...ctx.accounts!];
    where.push(`s.account_id IN (${ids.map(() => '?').join(',') || 'NULL'})`);
    params.push(...ids);
  }
  const spent = new Map<string, number>();
  for (const r of ctx.db.all<any>(`SELECT s.category_id c, s.cur cu, s.date d, s.amount a, COUNT(*) n FROM txsplit s WHERE ${where.join(' AND ')} GROUP BY c, cu, d, a`, ...params)) {
    spent.set(r.c, (spent.get(r.c) ?? 0) + rb.conv(r.a, r.cu, r.d) * r.n);
  }
  rb.check();
  return listEnt(ctx, 'category')
    .filter((c) => c.kind === 'expense' && (spent.get(c.id) ?? 0) > 0)
    .map((c) => ({ categoryId: c.id, name: c.name, spent: spent.get(c.id)! }))
    .sort((a, b) => b.spent - a.spent || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0));
}

route('GET', H + '/reports/cashflow', (r) => {
  const ctx = hctx(r);
  return { baseCurrency: ctx.hh.base, months: cashflow(ctx, monthRange(r.query.from, r.query.to)) };
});
route('GET', H + '/reports/networth', (r) => {
  const ctx = hctx(r);
  return { baseCurrency: ctx.hh.base, months: networth(ctx, monthRange(r.query.from, r.query.to)) };
});
route('GET', H + '/reports/categories', (r) => {
  const ctx = hctx(r);
  if (!isMonth(r.query.month)) v('month invalid');
  return { baseCurrency: ctx.hh.base, categories: categoriesReport(ctx, r.query.month) };
});

// ---------------- CSV import ----------------
export function parseCsv(text: string): { fields: string[]; line: number }[] {
  const recs: { fields: string[]; line: number }[] = [];
  let i = 0, line = 1;
  const n = text.length;
  while (i < n) {
    const startLine = line;
    const fields: string[] = [];
    let field = '';
    let inQ = false, quotedField = false;
    let ended = false;
    while (i < n) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          inQ = false;
          i++;
          continue;
        }
        if (ch === '\n') line++;
        field += ch;
        i++;
        continue;
      }
      if (ch === '"' && field === '' && !quotedField) {
        inQ = true;
        quotedField = true;
        i++;
        continue;
      }
      if (ch === ',') {
        fields.push(field);
        field = '';
        quotedField = false;
        i++;
        continue;
      }
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 2;
        line++;
        ended = true;
        break;
      }
      if (ch === '\n') {
        i++;
        line++;
        ended = true;
        break;
      }
      field += ch;
      i++;
    }
    void ended;
    fields.push(field);
    if (fields.length === 1 && fields[0] === '' && !quotedField) continue;
    recs.push({ fields, line: startLine });
  }
  return recs;
}

route('POST', H + '/accounts/:id/import', (r) => {
  const ctx = hctx(r, 'import');
  requireWrite(ctx);
  const b = r.body;
  if (!b || !isStr(b.csv) || !isStr(b.incomeCategoryId) || !isStr(b.expenseCategoryId)) v('csv, incomeCategoryId, expenseCategoryId required');
  const recs = parseCsv(b.csv);
  if (!recs.length || recs[0].fields.length !== 4 || recs[0].fields.map((f) => f.trim().toLowerCase()).join(',') !== 'date,amount,payee,note') v('header must be date,amount,payee,note');
  const data = recs.slice(1);
  if (data.length > 10000) v('too many rows');
  const acc = mustEnt(ctx, 'account', r.params.id);
  const inc = getEnt(ctx, 'category', b.incomeCategoryId);
  const exp = getEnt(ctx, 'category', b.expenseCategoryId);
  if (!inc || !exp) fail('NOT_FOUND', 'category not found');
  if (inc.kind !== 'income' || exp.kind !== 'expense') v('category kinds mismatch');
  checkLimit(ctx, 'importRows', 0, data.length);
  const errors: { line: number; message: string }[] = [];
  const good: { date: string; amount: number; payee: string; note: string; key: string }[] = [];
  for (const rec of data) {
    const f = rec.fields;
    const err = (m: string) => errors.push({ line: rec.line, message: m });
    if (f.length !== 4) { err('expected 4 fields'); continue; }
    const [date, amt, payee, note] = f;
    if (!isDate(date)) { err('invalid date'); continue; }
    const a = parseDec(amt.trim(), 2, true);
    if (a === null || a === 0n) { err('invalid amount'); continue; }
    if (payee.length > 100) { err('payee too long'); continue; }
    if (note.length > 200) { err('note too long'); continue; }
    if (isClosedDate(ctx, date)) { err('period is closed'); continue; }
    const amount = Number(a);
    if (isReconciledTx(ctx, { date, accountId: acc.id, toAccountId: null })) { err('date is reconciled'); continue; }
    good.push({ date, amount, payee, note, key: `${date}|${amount}|${payee.trim().toLowerCase()}` });
  }
  const existing = new Map<string, number>();
  if (good.length) {
    const dates = good.map((g) => g.date).sort();
    for (const t of ctx.db.all<any>(
      `SELECT date, CASE WHEN type='income' THEN amount ELSE -amount END a, trim(payee) p, COUNT(*) n FROM tx WHERE hid=? AND account_id=? AND type IN ('income','expense') AND date>=? AND date<=? GROUP BY date, a, p`,
      ctx.hh.id, acc.id, dates[0], dates[dates.length - 1],
    )) {
      const k = `${t.date}|${t.a}|${t.p.trim()}`;
      existing.set(k, (existing.get(k) ?? 0) + t.n);
    }
  }
  const fileCount = new Map<string, number>();
  for (const g of good) fileCount.set(g.key, (fileCount.get(g.key) ?? 0) + 1);
  const skip = new Map<string, number>();
  for (const [k, f] of fileCount) skip.set(k, f - Math.max(0, f - (existing.get(k) ?? 0)));
  let imported = 0, duplicates = 0;
  for (const g of good) {
    const s = skip.get(g.key)!;
    if (s > 0) {
      skip.set(g.key, s - 1);
      duplicates++;
      continue;
    }
    const id = uuid();
    const input = {
      type: g.amount < 0 ? 'expense' : 'income', date: g.date, accountId: acc.id, amount: Math.abs(g.amount),
      splits: [{ categoryId: g.amount < 0 ? exp.id : inc.id, amount: Math.abs(g.amount) }], payee: g.payee, note: g.note,
    };
    writeEnt(ctx, 'transaction', id, createTxData(ctx, input, id));
    imported++;
  }
  return { imported, duplicates, errors };
});

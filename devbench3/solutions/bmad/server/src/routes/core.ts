import crypto from 'node:crypto';
import { db } from '../db.js';
import { route, ok, noContent } from '../http.js';
import { fail, invalid, notFound } from '../lib/errors.js';
import { isInt, isObj, isValidDate, isValidMonth, parseMoney, reqCurrency, reqDate, reqMonth, type Obj } from '../lib/validate.js';
import { formatRate, rateMicro } from '../lib/money.js';
import { parseCsv } from '../lib/csv.js';
import { accountVisible, checkOpenDate, isClosedDate, requireFullAccess, requireWriter, type Ctx } from '../context.js';
import { serverSecret } from '../auth.js';
import { emitEvent } from '../hooks.js';
import { createEnt, getVisible, present, deleteEnt, defOf, updateEnt } from '../crud.js';
import { loadEnt, writeEnt } from '../store.js';
import { restEntity, ifMatchFn, parseBaseVersionQuery } from './rest.js';
import { accountBalance, requireAccount } from '../entities/account.js';
import { runRecurring } from '../entities/recurring.js';
import { isReconciledTx } from '../entities/transaction.js';
import { checkLimit } from '../plan.js';
import { budgetsForMonth } from '../reports.js';

function signCursor(payload: string): string {
  return crypto.createHmac('sha256', serverSecret()).update('cursor:' + payload).digest('base64url').slice(0, 16);
}

export function encodeCursor(obj: Obj): string {
  const p = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${p}.${signCursor(p)}`;
}

export function decodeCursor(c: string): Obj {
  const [p, s] = c.split('.');
  if (!p || !s || signCursor(p) !== s) invalid('invalid cursor');
  try {
    const v = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    if (!isObj(v)) invalid('invalid cursor');
    return v;
  } catch {
    invalid('invalid cursor');
  }
}

export function visibleAccSql(ctx: Ctx, alias = 't'): { sql: string; params: string[] } {
  if (ctx.access === null) return { sql: '', params: [] };
  const ids = [...ctx.access];
  if (ids.length === 0) return { sql: ' AND 0', params: [] };
  const ph = ids.map(() => '?').join(',');
  return { sql: ` AND (${alias}.acc IN (${ph}) OR ${alias}.acc2 IN (${ph}))`, params: [...ids, ...ids] };
}

export function listTransactions(ctx: Ctx, q: URLSearchParams): { items: Obj[]; next: string | null } {
  const where: string[] = ['t.hid = ?'];
  const params: (string | number)[] = [ctx.hid];
  const accountId = q.get('accountId');
  const from = q.get('from'), to = q.get('to'), categoryId = q.get('categoryId');
  if (from !== null && !isValidDate(from)) invalid('from must be a date');
  if (to !== null && !isValidDate(to)) invalid('to must be a date');
  let limit = 1000;
  if (q.get('limit') !== null) {
    const l = Number(q.get('limit'));
    if (!/^\d+$/.test(q.get('limit')!) || l < 1 || l > 1000) invalid('limit must be 1..1000');
    limit = l;
  }
  let offset = 0;
  if (q.get('offset') !== null) {
    if (!/^\d+$/.test(q.get('offset')!)) invalid('offset must be >= 0');
    offset = Number(q.get('offset'));
  }
  const cursor = q.get('cursor');
  if (cursor !== null && q.get('offset') !== null) invalid('cursor and offset are exclusive');
  if (accountId) {
    where.push('(t.acc = ? OR t.acc2 = ?)');
    params.push(accountId, accountId);
  }
  if (from) {
    where.push('t.date >= ?');
    params.push(from);
  }
  if (to) {
    where.push('t.date <= ?');
    params.push(to);
  }
  if (categoryId) {
    where.push('EXISTS (SELECT 1 FROM tsplit s WHERE s.hid = t.hid AND s.tx = t.id AND s.cat = ?)');
    params.push(categoryId);
  }
  if (cursor !== null) {
    const c = decodeCursor(cursor);
    if (typeof c.d !== 'string' || !isInt(c.o)) invalid('invalid cursor');
    where.push('(t.date < ? OR (t.date = ? AND t.ord < ?))');
    params.push(c.d, c.d, c.o);
  }
  const vis = visibleAccSql(ctx);
  const sql = `SELECT e.data AS data, t.date AS date, t.ord AS ord FROM txi t JOIN ent e ON e.hid = t.hid AND e.type = 'transaction' AND e.id = t.id
    WHERE ${where.join(' AND ')}${vis.sql} ORDER BY t.date DESC, t.ord DESC LIMIT ? OFFSET ?`;
  const rows = db().all<{ data: string; date: string; ord: number }>(sql, ...params, ...vis.params, limit + 1, offset);
  let next: string | null = null;
  if (rows.length > limit) {
    rows.length = limit;
    const last = rows[rows.length - 1];
    next = encodeCursor({ d: last.date, o: last.ord });
  }
  return { items: rows.map((r) => JSON.parse(r.data)), next };
}

function importCsv(ctx: Ctx, accountId: string, b: Obj): Obj {
  requireWriter(ctx);
  if (typeof b.csv !== 'string') invalid('csv must be a string');
  if (typeof b.incomeCategoryId !== 'string' || typeof b.expenseCategoryId !== 'string') invalid('category ids required');
  const recs = parseCsv(b.csv);
  if (recs.length === 0) invalid('missing header');
  const header = recs[0].fields.map((f) => f.replace(/^\ufeff/, '').trim().toLowerCase());
  if (header.join(',') !== 'date,amount,payee,note') invalid('header must be date,amount,payee,note');
  const data = recs.slice(1);
  if (data.length > 10000) invalid('too many rows');
  const acc = requireAccount(ctx, accountId);
  const inc = loadEnt(ctx.hid, 'category', b.incomeCategoryId);
  const exp = loadEnt(ctx.hid, 'category', b.expenseCategoryId);
  if (inc && inc.kind !== 'income') invalid('incomeCategoryId must be income category');
  if (exp && exp.kind !== 'expense') invalid('expenseCategoryId must be expense category');
  if (!inc || !exp) notFound('category not found');
  checkLimit(ctx, 'importRows', 0, data.length);
  const errors: { line: number; message: string }[] = [];
  const valid: { line: number; date: string; amt: number; payee: string; note: string; key: string }[] = [];
  for (const r of data) {
    const f = r.fields;
    if (f.length !== 4) {
      errors.push({ line: r.line, message: 'expected 4 fields' });
      continue;
    }
    const [date, amountS, payee, note] = f;
    if (!isValidDate(date.trim())) {
      errors.push({ line: r.line, message: 'invalid date' });
      continue;
    }
    const amt = parseMoney(amountS.trim());
    if (amt === null || amt === 0) {
      errors.push({ line: r.line, message: 'invalid amount' });
      continue;
    }
    if (payee.length > 100) {
      errors.push({ line: r.line, message: 'payee too long' });
      continue;
    }
    if (note.length > 200) {
      errors.push({ line: r.line, message: 'note too long' });
      continue;
    }
    const d = date.trim();
    if (isClosedDate(ctx, d)) {
      errors.push({ line: r.line, message: 'PERIOD_CLOSED' });
      continue;
    }
    if (acc.reconciledThrough && d <= acc.reconciledThrough) {
      errors.push({ line: r.line, message: 'RECONCILED' });
      continue;
    }
    valid.push({ line: r.line, date: d, amt, payee, note, key: `${d}|${amt}|${payee.trim().toLowerCase()}` });
  }
  // existing keys
  const existing = new Map<string, number>();
  if (valid.length) {
    let minD = valid[0].date, maxD = valid[0].date;
    const pairs = new Set<string>();
    for (const v of valid) {
      if (v.date < minD) minD = v.date;
      if (v.date > maxD) maxD = v.date;
      pairs.add(`${v.date}|${Math.abs(v.amt)}`);
    }
    const add = (r: { date: string; type: string; amount: number; payee: string }) => {
      const k = `${r.date}|${r.type === 'expense' ? -r.amount : r.amount}|${r.payee.trim()}`;
      existing.set(k, (existing.get(k) ?? 0) + 1);
    };
    // point lookups on txi_bank_match (hid, acc, amount, date) WHERE bank_id IS NULL — independent of household size
    const st = db().stmt(
      "SELECT date, type, amount, payee FROM txi WHERE hid = ? AND acc = ? AND amount = ? AND date = ? AND bank_id IS NULL AND type IN ('income','expense')",
    );
    for (const pk of pairs) {
      const i = pk.indexOf('|');
      for (const r of st.all(ctx.hid, accountId, Number(pk.slice(i + 1)), pk.slice(0, i)) as { date: string; type: string; amount: number; payee: string }[]) add(r);
    }
    for (const r of db().all<{ date: string; type: string; amount: number; payee: string }>(
      "SELECT date, type, amount, payee FROM txi WHERE hid = ? AND acc = ? AND bank_id IS NOT NULL AND type IN ('income','expense') AND date >= ? AND date <= ?",
      ctx.hid, accountId, minD, maxD,
    )) add(r);
  }
  const seen = new Map<string, number>();
  let imported = 0, duplicates = 0;
  for (const v of valid) {
    const c = (seen.get(v.key) ?? 0) + 1;
    seen.set(v.key, c);
    if (c <= (existing.get(v.key) ?? 0)) {
      duplicates++;
      continue;
    }
    const isExp = v.amt < 0;
    const amount = Math.abs(v.amt);
    const input = {
      type: isExp ? 'expense' : 'income',
      date: v.date,
      accountId,
      amount,
      splits: [{ categoryId: isExp ? exp.id : inc.id, amount }],
      payee: v.payee,
      note: v.note,
    };
    try {
      db().savepoint(() => createEnt(ctx, 'transaction', input));
      imported++;
    } catch (e) {
      errors.push({ line: v.line, message: (e as Error).message });
    }
  }
  errors.sort((a, b) => a.line - b.line);
  return { imported, duplicates, errors };
}

export function registerCoreRoutes(): void {
  const H = '/api/households/:hid';
  restEntity('account', 'accounts');
  restEntity('category', 'categories');
  restEntity('recurring', 'recurring');

  route('GET', `${H}/accounts/:id/balance`, (r) => {
    const a = getVisible(r.ctx, 'account', r.params.id);
    const asOf = r.query.get('asOf');
    if (asOf !== null && !isValidDate(asOf)) invalid('asOf must be a date');
    return ok({ accountId: a.id, currency: a.currency, balance: accountBalance(r.ctx.hid, a, asOf) });
  });

  // transactions
  const txDef = defOf('transaction');
  route('GET', `${H}/transactions`, (r) => {
    const { items, next } = listTransactions(r.ctx, r.query);
    return ok(items, 200, next ? { 'X-Next-Cursor': next } : undefined);
  });
  route('POST', `${H}/transactions`, (r) => ok(createEnt(r.ctx, 'transaction', r.body), 201));
  route('GET', `${H}/transactions/:id`, (r) => ok(getVisible(r.ctx, 'transaction', r.params.id)));
  route('PATCH', `${H}/transactions/:id`, (r) => {
    const b = r.body;
    if (isObj(b) && 'type' in b) {
      const cur = getVisible(r.ctx, 'transaction', r.params.id);
      if (b.type !== cur.type) invalid('type cannot be changed');
    }
    const bv = isObj(b) ? b.baseVersion : undefined;
    return ok(updateEnt(r.ctx, 'transaction', r.params.id, b, { baseVersion: bv, ifMatch: ifMatchFn(r, 'transaction') }));
  });
  route('DELETE', `${H}/transactions/:id`, (r) => {
    deleteEnt(r.ctx, 'transaction', r.params.id, { baseVersion: parseBaseVersionQuery(r), ifMatch: ifMatchFn(r, 'transaction') });
    return noContent();
  });
  void txDef;

  // rates
  route('PUT', `${H}/rates/:currency/:date`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    const cur = reqCurrency(r.params.currency);
    const date = reqDate(r.params.date);
    if (cur === ctx.hh.base_currency) invalid('cannot set rate for base currency');
    const b = r.body;
    if (!isObj(b) || typeof b.rate !== 'string' || !/^\d+(\.\d{1,6})?$/.test(b.rate)) invalid('rate must be a decimal string');
    const micro = rateMicro(b.rate);
    if (micro <= 0n) invalid('rate must be > 0');
    checkOpenDate(ctx, date);
    const rate = formatRate(micro);
    db().run('INSERT INTO rates (hid, currency, date, rate) VALUES (?, ?, ?, ?) ON CONFLICT(hid, currency, date) DO UPDATE SET rate = excluded.rate', ctx.hid, cur, date, rate);
    emitEvent(ctx, 'rates.changed', { currency: cur, date });
    return ok({ currency: cur, date, rate });
  });
  route('GET', `${H}/rates`, (r) => ok(db().all('SELECT currency, date, rate FROM rates WHERE hid = ? ORDER BY currency, date', r.ctx.hid)));
  route('DELETE', `${H}/rates/:currency/:date`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    const cur = reqCurrency(r.params.currency);
    const date = reqDate(r.params.date);
    if (!db().get('SELECT 1 FROM rates WHERE hid = ? AND currency = ? AND date = ?', ctx.hid, cur, date)) notFound('rate not found');
    checkOpenDate(ctx, date);
    db().run('DELETE FROM rates WHERE hid = ? AND currency = ? AND date = ?', ctx.hid, cur, date);
    emitEvent(ctx, 'rates.changed', { currency: cur, date });
    return noContent();
  });

  // budgets
  route('PUT', `${H}/budgets/:month/:categoryId`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    const month = reqMonth(r.params.month);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const id = `${month}:${r.params.categoryId}`;
    const input = { month, categoryId: r.params.categoryId, limit: b.limit, rollover: b.rollover };
    const def = defOf('budget');
    const prev = loadEnt(ctx.hid, 'budget', id);
    const data = def.normalize(ctx, input, prev);
    def.refs!(ctx, data, prev);
    def.guard!(ctx, prev, data);
    const res = writeEnt(ctx, 'budget', id, data);
    return ok(res ? res.next : prev);
  });
  route('DELETE', `${H}/budgets/:month/:categoryId`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    const month = r.params.month;
    if (!isValidMonth(month)) invalid('month must be YYYY-MM');
    deleteEnt(ctx, 'budget', `${month}:${r.params.categoryId}`);
    return noContent();
  });
  route('GET', `${H}/budgets`, (r) => {
    const month = reqMonth(r.query.get('month'));
    return ok(budgetsForMonth(r.ctx, month));
  });

  // recurring run
  route('POST', `${H}/recurring/run`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    requireFullAccess(ctx);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const until = reqDate(b.until, 'until');
    ctx.source = 'recurring';
    return ok({ created: runRecurring(ctx, until) });
  });

  // import
  route('POST', `${H}/accounts/:id/import`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    if (!isObj(r.body)) invalid('body must be an object');
    ctx.source = 'import';
    return ok(importCsv(ctx, r.params.id, r.body));
  });

  void accountVisible;
  void isReconciledTx;
  void present;
  void fail;
}

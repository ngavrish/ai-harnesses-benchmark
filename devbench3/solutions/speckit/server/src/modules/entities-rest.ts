import { route, res, type Req } from '../core/http.js';
import { all, get, run } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { isDate, isMonth } from '../core/dates.js';
import { isObj } from '../core/util.js';
import { mac } from '../core/auth.js';
import { requireWriter, type Ctx } from '../core/ctx.js';
import { commit, getLive, getRow, listLive } from '../store/store.js';
import { accountBalance, budgetId, currentBalances, liveAccount } from '../domain/core.js';
import { createEntity, deleteEntity, getVisible, isVisible, outputOf, updateEntity } from '../domain/ops.js';
import { formatRate, parseRate } from '../domain/rates.js';
import { assertOpenDate, isClosedMonth } from '../domain/periods.js';
import { crud, withEtag } from './crud.js';
import { hctx } from './households.js';
import { budgetStatus } from './reports.js';

// ---------- accounts ----------
function listAccounts(ctx: Ctx): any[] {
  return listLive(ctx.hid, 'account').filter((a) => isVisible(ctx, 'account', a));
}

route('GET', '/api/households/:hid/accounts', (req) => {
  const ctx = hctx(req);
  const bal = currentBalances(ctx.hid);
  const body = listAccounts(ctx).map((a) => ({ ...a, balance: a.openingBalance + (bal.get(a.id) ?? 0) }));
  return withEtag(req, body);
});
crud('/api/households/:hid/accounts', 'account', { etag: true });

route('GET', '/api/households/:hid/accounts/:id/balance', (req) => {
  const ctx = hctx(req);
  const asOf = req.query.get('asOf');
  if (asOf !== null && !isDate(asOf)) validation('asOf must be a date');
  const a = getVisible(ctx, 'account', req.params.id);
  return { accountId: a.id, currency: a.currency, balance: accountBalance(ctx.hid, a, asOf ?? undefined) };
});

// ---------- categories ----------
crud('/api/households/:hid/categories', 'category', { etag: true, noGetOne: false });

// ---------- transactions ----------
interface TxCursor { d: string; o: number }

function encodeCursor(c: TxCursor): string {
  const p = `${c.d}|${c.o}`;
  return Buffer.from(`${p}|${mac(p)}`).toString('base64url');
}
function decodeCursor(s: string): TxCursor {
  let txt: string;
  try {
    txt = Buffer.from(s, 'base64url').toString('utf8');
  } catch {
    validation('invalid cursor');
  }
  const parts = txt.split('|');
  if (parts.length !== 3) validation('invalid cursor');
  const p = `${parts[0]}|${parts[1]}`;
  if (mac(p) !== parts[2] || !isDate(parts[0]) || !/^\d+$/.test(parts[1])) validation('invalid cursor');
  return { d: parts[0], o: Number(parts[1]) };
}

export function visibilitySql(ctx: Ctx, params: any[]): string {
  if (ctx.accounts === null) return '';
  const ids = [...ctx.accounts];
  if (!ids.length) return ' AND 0';
  const ph = ids.map(() => '?').join(',');
  params.push(...ids, ...ids);
  return ` AND (account_id IN (${ph}) OR to_account_id IN (${ph}))`;
}

function intParam(req: Req, k: string, min: number, max: number, def: number): number {
  const v = req.query.get(k);
  if (v === null || v === '') return def;
  if (!/^\d+$/.test(v)) validation(`${k} must be an integer`);
  const n = Number(v);
  if (n < min || n > max) validation(`${k} out of range`);
  return n;
}

route('GET', '/api/households/:hid/transactions', (req) => {
  const ctx = hctx(req);
  const q = req.query;
  const params: any[] = [ctx.hid];
  let where = 'hid = ? AND deleted = 0';
  const accountId = q.get('accountId');
  const from = q.get('from');
  const to = q.get('to');
  const categoryId = q.get('categoryId');
  if (from !== null && !isDate(from)) validation('from must be a date');
  if (to !== null && !isDate(to)) validation('to must be a date');
  const limit = intParam(req, 'limit', 1, 1000, 1000);
  const offsetRaw = q.get('offset');
  const cursorRaw = q.get('cursor');
  if (offsetRaw !== null && cursorRaw !== null) validation('cursor and offset are exclusive');
  const offset = intParam(req, 'offset', 0, Number.MAX_SAFE_INTEGER, 0);
  if (accountId !== null) {
    where += ' AND (account_id = ? OR to_account_id = ?)';
    params.push(accountId, accountId);
  }
  if (from) {
    where += ' AND date >= ?';
    params.push(from);
  }
  if (to) {
    where += ' AND date <= ?';
    params.push(to);
  }
  if (categoryId !== null) {
    where += ' AND cats LIKE ?';
    params.push(`%,${categoryId},%`);
  }
  where += visibilitySql(ctx, params);
  if (cursorRaw !== null) {
    const c = decodeCursor(cursorRaw);
    where += ' AND (date < ? OR (date = ? AND ord < ?))';
    params.push(c.d, c.d, c.o);
  }
  const rows = all<{ data: string; date: string; ord: number }>(
    `SELECT data, date, ord FROM txs WHERE ${where} ORDER BY date DESC, ord DESC LIMIT ? OFFSET ?`,
    ...params, limit + 1, offset,
  );
  const headers: Record<string, string> = {};
  if (rows.length > limit) {
    const last = rows[limit - 1];
    headers['X-Next-Cursor'] = encodeCursor({ d: last.date, o: last.ord });
    rows.length = limit;
  }
  const body = rows.map((r) => JSON.parse(r.data));
  return withEtag(req, body, headers);
});
crud('/api/households/:hid/transactions', 'transaction', { etag: true, list: () => [] });

// ---------- budgets ----------
route('PUT', '/api/households/:hid/budgets/:month/:categoryId', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const { month, categoryId } = req.params;
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (!isMonth(month)) validation('month must be YYYY-MM');
  const id = budgetId(month, categoryId);
  const existing = getLive(ctx.hid, 'budget', id);
  const data = { month, categoryId, limit: b.limit, rollover: b.rollover === undefined ? false : b.rollover };
  if (existing) return updateEntity(ctx, 'budget', id, { limit: data.limit, rollover: data.rollover });
  const row = getRow(ctx.hid, 'budget', id);
  if (row && row.deleted) {
    // re-create a previously deleted budget with the same id
    const d = { month, categoryId, limit: data.limit, rollover: data.rollover };
    const { def } = budgetDef();
    const norm = def.normalize(ctx, d, null);
    def.validate!(ctx, norm, null, id);
    return commit(ctx, 'budget', id, null, norm);
  }
  return createEntity(ctx, 'budget', { id, ...data });
});

import { def as getDef } from '../domain/registry.js';
function budgetDef() {
  return { def: getDef('budget') };
}

route('DELETE', '/api/households/:hid/budgets/:month/:categoryId', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const id = budgetId(req.params.month, req.params.categoryId);
  if (!getLive(ctx.hid, 'budget', id)) fail('NOT_FOUND', 'budget not found');
  deleteEntity(ctx, 'budget', id);
  return res(204);
});

route('GET', '/api/households/:hid/budgets', (req) => {
  const ctx = hctx(req);
  const month = req.query.get('month');
  if (!isMonth(month)) validation('month must be YYYY-MM');
  return budgetStatus(ctx, month);
});

// ---------- recurring ----------
crud('/api/households/:hid/recurring', 'recurring', {});

// ---------- rates ----------
route('PUT', '/api/households/:hid/rates/:currency/:date', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const { currency, date } = req.params;
  if (!/^[A-Z]{3}$/.test(currency)) validation('currency invalid');
  if (!isDate(date)) validation('date invalid');
  if (currency === ctx.h.base) validation('cannot set rate for base currency');
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const micro = parseRate(b.rate);
  if (micro === null) validation('rate must be a positive decimal with up to 6 places');
  assertOpenDate(ctx, date);
  run('INSERT INTO rates (hid, currency, date, micro) VALUES (?,?,?,?) ON CONFLICT(hid, currency, date) DO UPDATE SET micro = excluded.micro', ctx.hid, currency, date, micro);
  bumpRates(ctx);
  return { currency, date, rate: formatRate(micro) };
});

route('GET', '/api/households/:hid/rates', (req) => {
  const ctx = hctx(req);
  return all<{ currency: string; date: string; micro: number }>('SELECT currency, date, micro FROM rates WHERE hid = ? ORDER BY currency, date', ctx.hid).map((r) => ({
    currency: r.currency,
    date: r.date,
    rate: formatRate(r.micro),
  }));
});

route('DELETE', '/api/households/:hid/rates/:currency/:date', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const { currency, date } = req.params;
  if (!get('SELECT 1 FROM rates WHERE hid = ? AND currency = ? AND date = ?', ctx.hid, currency, date)) fail('NOT_FOUND', 'rate not found');
  assertOpenDate(ctx, date);
  run('DELETE FROM rates WHERE hid = ? AND currency = ? AND date = ?', ctx.hid, currency, date);
  bumpRates(ctx);
  return res(204);
});

export const rateListeners: Array<(ctx: Ctx) => void> = [];
function bumpRates(ctx: Ctx): void {
  for (const l of rateListeners) l(ctx);
}

export { liveAccount, isClosedMonth, outputOf, ApiError };

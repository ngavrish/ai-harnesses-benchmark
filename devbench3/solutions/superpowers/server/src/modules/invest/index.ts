/** INVEST.md — trades (syncable), prices (non-sync table), holdings, balance/networth integration. */
import type { App } from '../../app.js';
import { todayIn } from '../../clock.js';
import { hidTables, q, schemaHooks, type Db } from '../../db.js';
import { ApiError, notFound, STATUS, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { noContent, type Router } from '../../http/router.js';
import { isDate } from '../../core/dates.js';
import { accountValueHooks, balanceHooks, getDef, networthPrechecks, registerEntity, writeGuards, type EntityDef, type ReadCtx, type WriteCtx } from '../../core/registry.js';
import { bindCrud } from '../../core/rest.js';
import { createEntity, getEntity, getRow, getVisible, isVisible, listEntities, toRest } from '../../core/store.js';
import { isObj, reqIdStr, reqInt, requireObj } from '../../core/validate.js';
import { cashEffect, checkQuantities, holdings, parseQuantity, type PricePoint, type TradeInput } from '../../lib/invest.js';
import { backupSections } from '../lifecycle/backup.js';

export interface Trade {
  id: string;
  accountId: string;
  date: string;
  symbol: string;
  side: 'buy' | 'sell';
  quantity: string;
  price: number;
  fee: number;
  version: number;
}

const SYMBOL_RE = /^[A-Z][A-Z0-9.]{0,9}$/;

export function todayOf(c: ReadCtx): string {
  return todayIn(c.hh.timezone, c.now);
}

/** asOf query param (default: household today). */
export function asOfParam(c: ReadCtx, v: string | undefined): string {
  if (v === undefined) return todayOf(c);
  if (!isDate(v)) throw validation('asOf must be YYYY-MM-DD');
  return v;
}

export function priceMissing(symbol: string, date: string): ApiError {
  return new ApiError('PRICE_MISSING', `no price for ${symbol} on ${date}`, { symbol, date });
}

/** Trades of an account (non-deleted), creation order, with ord. */
export function accountTrades(db: Db, hid: string, accountId: string): Array<Trade & { ord: number }> {
  const rows = q(db, `SELECT ord, data FROM ent WHERE hid = ? AND type = 'trade' AND k_acc = ? AND deleted = 0 ORDER BY ord`).all(hid, accountId) as Array<{
    ord: number;
    data: string;
  }>;
  return rows.map((r) => ({ ...JSON.parse(r.data), ord: r.ord }));
}

export function hasTrades(db: Db, hid: string, accountId: string): boolean {
  return !!q(db, `SELECT 1 AS x FROM ent WHERE hid = ? AND type = 'trade' AND k_acc = ? AND deleted = 0 LIMIT 1`).get(hid, accountId);
}

export function allPrices(db: Db, hid: string): PricePoint[] {
  return q(db, 'SELECT symbol, date, price FROM prices WHERE hid = ? ORDER BY symbol, date').all(hid) as unknown as PricePoint[];
}

/**
 * Market value of an account's positions on `date` (account currency).
 * Returns missing = first symbol (alphabetical) without price on that date, or null.
 */
export function positionsValue(
  trades: readonly TradeInput[],
  prices: readonly PricePoint[],
  date: string,
): { value: number; missing: string | null } {
  if (trades.length === 0) return { value: 0, missing: null };
  const h = holdings(trades, prices, date);
  let value = 0;
  let missing: string | null = null;
  for (const p of h.positions) {
    if (p.marketValue === null) {
      if (missing === null || p.symbol < missing) missing = p.symbol;
    } else value += p.marketValue;
  }
  return { value, missing };
}

/** Value of positions for (account, date) pairs; throws PRICE_MISSING for the earliest date, then symbol. */
export function positionsValues(c: ReadCtx, accountIds: readonly string[], dates: readonly string[]): Map<string, number> {
  const prices = allPrices(c.db, c.hid);
  const out = new Map<string, number>();
  let miss: { symbol: string; date: string } | null = null;
  for (const id of accountIds) {
    const trades = accountTrades(c.db, c.hid, id);
    if (trades.length === 0) continue;
    for (const d of dates) {
      const r = positionsValue(trades, prices, d);
      out.set(`${id}|${d}`, r.value);
      if (r.missing !== null && (!miss || d < miss.date || (d === miss.date && r.missing < miss.symbol))) miss = { symbol: r.missing, date: d };
    }
  }
  if (miss) throw priceMissing(miss.symbol, miss.date);
  return out;
}

function tradeKeys(t: Trade) {
  return { k_date: t.date, k_acc: t.accountId, k_amount: cashEffect(t), k_kind: t.side, k_text: t.symbol };
}

function insufficient(v: { symbol: string; date: string }): ApiError {
  return new ApiError('INSUFFICIENT_QUANTITY', `insufficient quantity of ${v.symbol} on ${v.date}`, { symbol: v.symbol, date: v.date });
}

export const tradeDef: EntityDef<Trade> = {
  type: 'trade',
  syncable: true,
  mergeFields: ['accountId', 'date', 'symbol', 'side', 'quantity', 'price', 'fee'],
  immutable: ['accountId', 'date', 'symbol', 'side', 'quantity', 'price', 'fee'],
  normalizeCreate(c, d) {
    const accountId = reqIdStr(d.accountId, 'accountId');
    if (!isDate(d.date)) throw validation('date must be YYYY-MM-DD');
    if (typeof d.symbol !== 'string' || !SYMBOL_RE.test(d.symbol)) throw validation('symbol must match ^[A-Z][A-Z0-9.]{0,9}$');
    if (d.side !== 'buy' && d.side !== 'sell') throw validation('side must be buy or sell');
    const quantity = parseQuantity(d.quantity);
    if (quantity === null) throw validation('quantity must be a decimal string > 0 with at most 6 decimals');
    const price = reqInt(d.price, 'price', 1);
    const fee = d.fee === undefined || d.fee === null ? 0 : reqInt(d.fee, 'fee', 0);
    if (!getVisible(c, 'account', accountId)) throw notFound('account not found');
    return { accountId, date: d.date, symbol: d.symbol, side: d.side, quantity, price, fee } as Trade;
  },
  normalizeUpdate(_c, cur) {
    // all fields immutable (store rejects changes with VALIDATION)
    const { id: _i, version: _v, ...rest } = cur;
    return rest as Trade;
  },
  checkUnique(c, obj, selfId) {
    if (selfId !== null) return;
    const list = accountTrades(c.db, c.hid, obj.accountId).filter((t) => t.id !== obj.id);
    const row = getRow(c.db, c.hid, 'trade', obj.id);
    const ord = row ? row.ord : Number.MAX_SAFE_INTEGER;
    const next: TradeInput[] = [];
    let placed = false;
    for (const t of list) {
      if (!placed && t.ord > ord) {
        next.push(obj);
        placed = true;
      }
      next.push(t);
    }
    if (!placed) next.push(obj);
    const v = checkQuantities(next);
    if (v) throw insufficient(v);
  },
  checkDelete(c, cur) {
    const list = accountTrades(c.db, c.hid, cur.accountId).filter((t) => t.id !== cur.id);
    const v = checkQuantities(list);
    if (v) throw insufficient(v);
  },
  keys: tradeKeys,
  visible(c, obj) {
    const acc = getEntity(c.db, c.hid, 'account', obj.accountId);
    return acc ? isVisible(c, 'account', acc) : false;
  },
  toRest(_c, obj) {
    return obj;
  },
};

// ---- prices
function priceRow(db: Db, hid: string, symbol: string, date: string): { price: number } | undefined {
  return q(db, 'SELECT price FROM prices WHERE hid = ? AND symbol = ? AND date = ?').get(hid, symbol, date) as { price: number } | undefined;
}

function wrapAccountDef(): void {
  const acc = getDef('account');
  if (!acc) return;
  const origCreate = acc.normalizeCreate.bind(acc);
  const origUpdate = acc.normalizeUpdate.bind(acc);
  const origDelete = acc.checkDelete?.bind(acc);
  const checkEntity = (c: WriteCtx, entityId: unknown) => {
    if (entityId !== null && entityId !== undefined && !getEntity(c.db, c.hid, 'entity', entityId as string)) throw notFound('entity not found');
  };
  acc.normalizeCreate = (c, d, id) => {
    const o = origCreate(c, d, id);
    checkEntity(c, o.entityId);
    return o;
  };
  acc.normalizeUpdate = (c, cur, p) => {
    const o = origUpdate(c, cur, p);
    if ((o.entityId ?? null) !== (cur.entityId ?? null)) checkEntity(c, o.entityId);
    return o;
  };
  acc.checkDelete = (c, cur) => {
    origDelete?.(c, cur);
    if (hasTrades(c.db, c.hid, cur.id)) throw new ApiError('IN_USE', 'account has trades');
    for (const l of listEntities(c.db, c.hid, 'loan')) if (l.accountId === cur.id) throw new ApiError('IN_USE', 'account used by a loan');
  };
}

/** Per-ReadCtx cache of positions values computed by the networth precheck. */
const nwCache = new WeakMap<ReadCtx, Map<string, number>>();

export function stripVersion(o: any): any {
  const { version: _v, ...rest } = o;
  return rest;
}

/** Generic restore helper: maps ref fields through idMap, creates trusted, records idMap. */
export function restoreItems(
  c: WriteCtx,
  type: string,
  items: unknown[],
  idMap: Map<string, string>,
  refs: string[],
): void {
  if (!Array.isArray(items)) throw validation(`${type} backup must be an array`);
  for (const it of items) {
    if (!isObj(it) || typeof it.id !== 'string') throw validation(`bad ${type} in backup`);
    const data: Record<string, any> = { ...it };
    delete data.id;
    delete data.version;
    for (const f of refs) {
      const v = data[f];
      if (v === null || v === undefined) continue;
      const m = idMap.get(v);
      if (!m) throw validation(`broken reference ${f} in ${type}`);
      data[f] = m;
    }
    const obj = createEntity(c, type, data, { trusted: true, skipTransforms: true });
    idMap.set(it.id, obj.id);
  }
}

/** Stable sort by `date` (string compare); non-string dates keep their place at the end. */
function byDateStable<T>(items: T[]): T[] {
  const d = (x: any) => (x && typeof x.date === 'string' ? x.date : '\uffff');
  return items
    .map((x, i) => ({ x, i }))
    .sort((a, b) => (d(a.x) < d(b.x) ? -1 : d(a.x) > d(b.x) ? 1 : a.i - b.i))
    .map((p) => p.x);
}

export function initInvest(): void {
  STATUS.PRICE_MISSING = 422;
  STATUS.INSUFFICIENT_QUANTITY = 409;
  schemaHooks.push('CREATE TABLE IF NOT EXISTS prices(hid TEXT NOT NULL, symbol TEXT NOT NULL, date TEXT NOT NULL, price INTEGER NOT NULL, PRIMARY KEY(hid, symbol, date))');
  hidTables.push('prices');
  registerEntity(tradeDef);
  wrapAccountDef();
  balanceHooks.push((c, accountId, asOf) => {
    const r = q(c.db, `SELECT COALESCE(SUM(k_amount), 0) AS s FROM ent WHERE hid = ? AND type = 'trade' AND k_acc = ? AND k_date <= ? AND deleted = 0`).get(
      c.hid,
      accountId,
      asOf ?? '9999-12-31',
    ) as { s: number };
    return r.s;
  });
  networthPrechecks.push((c, accountIds, ends) => {
    nwCache.set(c, positionsValues(c, accountIds, ends));
  });
  accountValueHooks.push((c, accountId, asOf) => {
    const cache = nwCache.get(c);
    const k = `${accountId}|${asOf}`;
    if (cache && cache.has(k)) return cache.get(k)!;
    return positionsValues(c, [accountId], [asOf]).get(k) ?? 0;
  });
  backupSections.push({
    name: 'trades',
    order: 100,
    // chronological order (date, then creation) so a restore replays a valid chronology
    dump: (c) => byDateStable(listEntities(c.db, c.hid, 'trade')).map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'trade', Array.isArray(items) ? byDateStable(items as any[]) : items, idMap, ['accountId']),
  });
  backupSections.push({
    name: 'prices',
    order: 100,
    dump: (c) => allPrices(c.db, c.hid).map((p) => ({ symbol: p.symbol, date: p.date, price: p.price })),
    restore: (c, items) => {
      if (!Array.isArray(items)) throw validation('prices must be an array');
      for (const p of items) {
        if (!isObj(p) || typeof p.symbol !== 'string' || !SYMBOL_RE.test(p.symbol) || !isDate(p.date)) throw validation('bad price in backup');
        const price = reqInt(p.price, 'price', 1);
        q(c.db, 'INSERT OR REPLACE INTO prices(hid, symbol, date, price) VALUES (?,?,?,?)').run(c.hid, p.symbol, p.date, price);
      }
    },
  });
}

export function registerInvest(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  r.get(`${H}/trades`, (ctx: Ctx) => {
    const c = ctx.rc();
    const accountId = ctx.query.accountId;
    let sql = `SELECT data FROM ent WHERE hid = ? AND type = 'trade' AND deleted = 0`;
    const args: string[] = [c.hid];
    if (accountId !== undefined) {
      sql += ' AND k_acc = ?';
      args.push(accountId);
    }
    sql += ' ORDER BY k_date, ord';
    const rows = c.db.prepare(sql).all(...args) as Array<{ data: string }>;
    return rows.map((x) => JSON.parse(x.data)).filter((t) => isVisible(c, 'trade', t)).map((t) => toRest(c, 'trade', t));
  });
  bindCrud(r, { type: 'trade', path: `${H}/trades`, list: false });

  r.put(
    `${H}/prices/:symbol/:date`,
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const { symbol, date } = ctx.params;
      if (!SYMBOL_RE.test(symbol)) throw validation('invalid symbol');
      if (!isDate(date)) throw validation('invalid date');
      const price = reqInt(b.price, 'price', 1);
      const after = { symbol, date, price };
      ctx.write((c) => {
        const cur = priceRow(c.db, c.hid, symbol, date);
        const before = cur ? { symbol, date, price: cur.price } : null;
        for (const g of writeGuards) g(c, 'price', before, after);
        q(c.db, 'INSERT INTO prices(hid, symbol, date, price) VALUES (?,?,?,?) ON CONFLICT(hid, symbol, date) DO UPDATE SET price = excluded.price').run(
          c.hid,
          symbol,
          date,
          price,
        );
      });
      return after;
    },
    { minRole: 'editor' },
  );
  r.delete(
    `${H}/prices/:symbol/:date`,
    (ctx: Ctx) => {
      const { symbol, date } = ctx.params;
      ctx.write((c) => {
        const cur = priceRow(c.db, c.hid, symbol, date);
        if (!cur) throw notFound('price not found');
        for (const g of writeGuards) g(c, 'price', { symbol, date, price: cur.price }, null);
        q(c.db, 'DELETE FROM prices WHERE hid = ? AND symbol = ? AND date = ?').run(c.hid, symbol, date);
      });
      return noContent();
    },
    { minRole: 'editor' },
  );
  r.get(`${H}/prices`, (ctx: Ctx) => {
    const c = ctx.rc();
    const s = ctx.query.symbol;
    return allPrices(c.db, c.hid)
      .filter((p) => s === undefined || p.symbol === s)
      .map((p) => ({ symbol: p.symbol, date: p.date, price: p.price }));
  });

  r.get(`${H}/accounts/:id/holdings`, (ctx: Ctx) => {
    const c = ctx.rc();
    const asOf = asOfParam(c, ctx.query.asOf);
    const acc = getVisible(c, 'account', ctx.params.id);
    if (!acc) throw notFound('account not found');
    return holdings(accountTrades(c.db, c.hid, acc.id), allPrices(c.db, c.hid), asOf);
  });
}

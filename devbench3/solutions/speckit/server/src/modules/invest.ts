// INVEST.md — trades, prices, FIFO holdings, networth contribution.
import { route, res } from '../core/http.js';
import { all, get, run } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { isDate } from '../core/dates.js';
import { divRoundHalfAway } from '../core/money.js';
import { accountVisible, requireWriter, type Ctx } from '../core/ctx.js';
import { isInt, isObj } from '../core/util.js';
import { listLive } from '../store/store.js';
import { defineEntity } from '../domain/registry.js';
import { getVisible, isVisible } from '../domain/ops.js';
import { liveAccount, tradeCash } from '../domain/core.js';
import { assertOpenDate, isReconciledOn } from '../domain/periods.js';
import { crud } from './crud.js';
import { hctx, todayOf } from './households.js';
import { effectivePlan } from './billing.js';
import { accountValueExtras, backupParts } from './hooks.js';

const SYMBOL_RE = /^[A-Z][A-Z0-9.]{0,9}$/;
const QTY_RE = /^(\d+)(?:\.(\d{1,6}))?$/;
const M = 1_000_000n;

/** quantity string → micro units */
export function qtyMicro(q: string): bigint {
  const m = QTY_RE.exec(q);
  if (!m) throw new Error('bad quantity');
  return BigInt(m[1]) * M + BigInt(((m[2] ?? '') + '000000').slice(0, 6));
}
export function fmtQty(q: bigint): string {
  return `${q / M}.${String(q % M).padStart(6, '0')}`;
}
/** quantity (micro) × price, rounded half away from zero to cents */
export function qtyTimes(q: bigint, price: number): number {
  return Number(divRoundHalfAway(q * BigInt(price), M));
}

export function accountTrades(hid: string, accountId: string): any[] {
  // listLive is in creation order → stable sort by date gives chronology
  const list = listLive(hid, 'trade').filter((t) => t.accountId === accountId);
  return [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function checkChronology(list: any[]): void {
  const q = new Map<string, bigint>();
  for (const t of list) {
    const v = (q.get(t.symbol) ?? 0n) + (t.side === 'buy' ? 1n : -1n) * qtyMicro(t.quantity);
    if (v < 0n) fail('INSUFFICIENT_QUANTITY', 'insufficient quantity', { symbol: t.symbol, date: t.date });
    q.set(t.symbol, v);
  }
}

defineEntity({
  type: 'trade',
  syncable: true,
  fields: ['accountId', 'date', 'symbol', 'side', 'quantity', 'price', 'fee'],
  noUpdate: true,
  normalize(ctx, o, before) {
    if (!before && !ctx.system && effectivePlan(ctx.hid) !== 'family') {
      throw new ApiError('PLAN_REQUIRED', 'investments require the family plan');
    }
    if (typeof o.accountId !== 'string' || !o.accountId) validation('accountId required');
    if (!isDate(o.date)) validation('date must be YYYY-MM-DD');
    if (typeof o.symbol !== 'string' || !SYMBOL_RE.test(o.symbol)) validation('symbol invalid');
    if (o.side !== 'buy' && o.side !== 'sell') validation('side must be buy or sell');
    if (typeof o.quantity !== 'string' || !QTY_RE.test(o.quantity)) validation('quantity must be a decimal string');
    const q = qtyMicro(o.quantity);
    if (q <= 0n) validation('quantity must be positive');
    if (!isInt(o.price) || o.price <= 0) validation('price must be a positive integer');
    const fee = o.fee === undefined || o.fee === null ? 0 : o.fee;
    if (!isInt(fee) || fee < 0) validation('fee must be a non-negative integer');
    return { accountId: o.accountId, date: o.date, symbol: o.symbol, side: o.side, quantity: fmtQty(q), price: o.price, fee };
  },
  validate(ctx, t, before, id) {
    liveAccount(ctx, t.accountId);
    if (before) return;
    assertOpenDate(ctx, t.date);
    if (isReconciledOn(ctx, t.accountId, t.date)) fail('RECONCILED', 'date is reconciled');
    const list = accountTrades(ctx.hid, t.accountId).filter((x) => x.id !== id);
    list.push({ ...t, id });
    checkChronology(list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)));
  },
  checkDelete(ctx, t) {
    assertOpenDate(ctx, t.date);
    if (isReconciledOn(ctx, t.accountId, t.date)) fail('RECONCILED', 'date is reconciled');
    checkChronology(accountTrades(ctx.hid, t.accountId).filter((x) => x.id !== t.id));
  },
  visible: (ctx, t) => accountVisible(ctx, t.accountId),
});

route('GET', '/api/households/:hid/trades', (req) => {
  const ctx = hctx(req);
  const accountId = req.query.get('accountId');
  let list = listLive(ctx.hid, 'trade').filter((t) => isVisible(ctx, 'trade', t));
  if (accountId !== null) list = list.filter((t) => t.accountId === accountId);
  return [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
});
crud('/api/households/:hid/trades', 'trade');

// ---------------- prices ----------------
export class PriceTable {
  private m = new Map<string, { dates: string[]; prices: number[] }>();
  constructor(rows: Array<{ symbol: string; date: string; price: number }>) {
    for (const r of rows) {
      let e = this.m.get(r.symbol);
      if (!e) this.m.set(r.symbol, (e = { dates: [], prices: [] }));
      e.dates.push(r.date);
      e.prices.push(r.price);
    }
  }
  static load(hid: string): PriceTable {
    return new PriceTable(all('SELECT symbol, date, price FROM prices WHERE hid = ? ORDER BY symbol, date', hid));
  }
  get(symbol: string, date: string): number | null {
    const e = this.m.get(symbol);
    if (!e) return null;
    let lo = 0, hi = e.dates.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (e.dates[mid] <= date) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans < 0 ? null : e.prices[ans];
  }
}

function priceParams(symbol: string, date: string): void {
  if (!SYMBOL_RE.test(symbol)) validation('symbol invalid');
  if (!isDate(date)) validation('date invalid');
}

route('PUT', '/api/households/:hid/prices/:symbol/:date', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const { symbol, date } = req.params;
  priceParams(symbol, date);
  const b = req.body;
  if (!isObj(b) || !isInt(b.price) || b.price <= 0) validation('price must be a positive integer');
  assertOpenDate(ctx, date);
  run('INSERT INTO prices (hid, symbol, date, price) VALUES (?,?,?,?) ON CONFLICT(hid, symbol, date) DO UPDATE SET price = excluded.price', ctx.hid, symbol, date, b.price);
  return { symbol, date, price: b.price };
});

route('DELETE', '/api/households/:hid/prices/:symbol/:date', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const { symbol, date } = req.params;
  if (!get('SELECT 1 FROM prices WHERE hid = ? AND symbol = ? AND date = ?', ctx.hid, symbol, date)) fail('NOT_FOUND', 'price not found');
  assertOpenDate(ctx, date);
  run('DELETE FROM prices WHERE hid = ? AND symbol = ? AND date = ?', ctx.hid, symbol, date);
  return res(204);
});

route('GET', '/api/households/:hid/prices', (req) => {
  const ctx = hctx(req);
  const symbol = req.query.get('symbol');
  const rows =
    symbol !== null
      ? all('SELECT symbol, date, price FROM prices WHERE hid = ? AND symbol = ? ORDER BY symbol, date', ctx.hid, symbol)
      : all('SELECT symbol, date, price FROM prices WHERE hid = ? ORDER BY symbol, date', ctx.hid);
  return rows.map((r: any) => ({ symbol: r.symbol, date: r.date, price: r.price }));
});

// ---------------- FIFO holdings ----------------
interface Lot { date: string; q: bigint; cost: number }
export interface Holdings { lots: Map<string, Lot[]>; realized: number }

/** FIFO lots of an account for trades with date ≤ asOf */
export function fifo(hid: string, accountId: string, asOf: string): Holdings {
  const lots = new Map<string, Lot[]>();
  let realized = 0;
  for (const t of accountTrades(hid, accountId)) {
    if (t.date > asOf) break;
    const q = qtyMicro(t.quantity);
    const cash = tradeCash(t);
    let ls = lots.get(t.symbol);
    if (!ls) lots.set(t.symbol, (ls = []));
    if (t.side === 'buy') {
      ls.push({ date: t.date, q, cost: cash + t.fee });
      continue;
    }
    let rem = q;
    let removed = 0;
    while (rem > 0n && ls.length) {
      const lot = ls[0];
      const x = rem < lot.q ? rem : lot.q;
      const c = x === lot.q ? lot.cost : Number(divRoundHalfAway(x * BigInt(lot.cost), lot.q));
      removed += c;
      lot.q -= x;
      lot.cost -= c;
      rem -= x;
      if (lot.q === 0n) ls.shift();
    }
    realized += cash - t.fee - removed;
  }
  return { lots, realized };
}

/** Σ marketValue of positions (account currency) on date; missing prices collected into mp */
export function marketValueOn(hid: string, accountId: string, date: string, prices: PriceTable, mp: { add(s: string, d: string): void }): number {
  const h = fifo(hid, accountId, date);
  let v = 0;
  for (const [sym, ls] of h.lots) {
    const q = ls.reduce((s, l) => s + l.q, 0n);
    if (q <= 0n) continue;
    const p = prices.get(sym, date);
    if (p === null) {
      mp.add(sym, date);
      continue;
    }
    v += qtyTimes(q, p);
  }
  return v;
}

export function hasTrades(hid: string): boolean {
  return listLive(hid, 'trade').length > 0;
}

route('GET', '/api/households/:hid/accounts/:id/holdings', (req) => {
  const ctx = hctx(req);
  const asOfQ = req.query.get('asOf');
  if (asOfQ !== null && !isDate(asOfQ)) validation('asOf must be a date');
  const acc = getVisible(ctx, 'account', req.params.id);
  const asOf = asOfQ ?? todayOf(ctx);
  const h = fifo(ctx.hid, acc.id, asOf);
  const prices = PriceTable.load(ctx.hid);
  const positions: any[] = [];
  for (const sym of [...h.lots.keys()].sort()) {
    const ls = h.lots.get(sym)!;
    const q = ls.reduce((s, l) => s + l.q, 0n);
    if (q <= 0n) continue;
    const cost = ls.reduce((s, l) => s + l.cost, 0);
    const price = prices.get(sym, asOf);
    const mv = price === null ? null : qtyTimes(q, price);
    positions.push({
      symbol: sym,
      quantity: fmtQty(q),
      cost,
      price,
      marketValue: mv,
      unrealized: mv === null ? null : mv - cost,
      lots: ls.map((l) => ({ date: l.date, quantity: fmtQty(l.q), cost: l.cost })),
    });
  }
  return { asOf, positions, realized: h.realized };
});

// ---------------- networth ----------------
accountValueExtras.push((ctx, dates, accounts, mp) => {
  const out = new Map<string, number>();
  const trades = listLive(ctx.hid, 'trade');
  if (!trades.length) return out;
  const withTrades = new Set(trades.map((t) => t.accountId));
  const prices = PriceTable.load(ctx.hid);
  for (const a of accounts) {
    if (!withTrades.has(a.id)) continue;
    for (const d of dates) {
      const v = marketValueOn(ctx.hid, a.id, d, prices, mp);
      if (v) out.set(`${a.id}|${d}`, v);
    }
  }
  return out;
});

// ---------------- backup ----------------
backupParts.push({
  key: 'prices',
  dump(ctx: Ctx) {
    return all('SELECT symbol, date, price FROM prices WHERE hid = ? ORDER BY symbol, date', ctx.hid).map((r: any) => ({ symbol: r.symbol, date: r.date, price: r.price }));
  },
  restore(ctx: Ctx, data: any) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) validation('prices must be an array');
    for (const p of data) {
      if (!isObj(p) || typeof p.symbol !== 'string' || !SYMBOL_RE.test(p.symbol) || !isDate(p.date) || !isInt(p.price) || p.price <= 0) validation('invalid price');
      run('INSERT INTO prices (hid, symbol, date, price) VALUES (?,?,?,?) ON CONFLICT(hid, symbol, date) DO UPDATE SET price = excluded.price', ctx.hid, p.symbol, p.date, p.price);
    }
  },
});

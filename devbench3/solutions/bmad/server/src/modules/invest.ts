/** INVEST.md — trades, prices, FIFO holdings. */
import { db, registerSchema } from '../db.js';
import { route, ok, noContent } from '../http.js';
import { ApiError, fail, invalid, notFound } from '../lib/errors.js';
import { isInt, isObj, isValidDate, reqDate, type Obj } from '../lib/validate.js';
import { accountVisible, checkOpenDate, isClosedDate, requireWriter, today, type Ctx } from '../context.js';
import { defineEntity, loadEnt } from '../store.js';
import { getVisible } from '../crud.js';
import { restEntity } from '../routes/rest.js';
import { requireAccount } from '../entities/account.js';
import { addAccountValue, addBackupPart, addBalanceContribution, addInUse, runGuards } from '../hooks.js';
import { requirePlan } from '../plan.js';

registerSchema(`CREATE TABLE IF NOT EXISTS trade_idx (hid TEXT NOT NULL, id TEXT NOT NULL, acc TEXT NOT NULL, date TEXT NOT NULL,
  ord INTEGER NOT NULL, symbol TEXT NOT NULL, side TEXT NOT NULL, qty TEXT NOT NULL, price INTEGER NOT NULL, fee INTEGER NOT NULL,
  cash INTEGER NOT NULL, delta INTEGER NOT NULL, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS trade_idx_acc ON trade_idx(hid, acc, date, ord);
CREATE TABLE IF NOT EXISTS prices (hid TEXT NOT NULL, symbol TEXT NOT NULL, date TEXT NOT NULL, price INTEGER NOT NULL, PRIMARY KEY (hid, symbol, date));`);

export const SYMBOL_RE = /^[A-Z][A-Z0-9.]{0,9}$/;
const QTY_RE = /^\d+(\.\d{1,6})?$/;
const MICRO = 1000000n;

/** "1.5" -> 1500000n */
export function qtyMicro(q: string): bigint {
  const [ip, fp = ''] = q.split('.');
  return BigInt(ip + fp.padEnd(6, '0'));
}

/** 1500000n -> "1.500000" */
export function formatQty(m: bigint): string {
  const neg = m < 0n;
  const s = (neg ? -m : m).toString().padStart(7, '0');
  return (neg ? '-' : '') + s.slice(0, s.length - 6) + '.' + s.slice(s.length - 6);
}

/** round(n / d) half away from zero */
function roundDiv(n: bigint, d: bigint): bigint {
  const neg = n < 0n !== d < 0n;
  const an = n < 0n ? -n : n, ad = d < 0n ? -d : d;
  let q = an / ad;
  if ((an % ad) * 2n >= ad) q += 1n;
  return neg ? -q : q;
}

/** quantity × price rounded to cents (half away from zero) */
export function cashOf(qMicro: bigint, price: number): bigint {
  return roundDiv(qMicro * BigInt(price), MICRO);
}

export function tradeDelta(t: Obj): number {
  const cash = Number(cashOf(qtyMicro(t.quantity), t.price));
  return t.side === 'buy' ? -(cash + t.fee) : cash - t.fee;
}

interface TradeRow {
  id: string;
  date: string;
  ord: number;
  symbol: string;
  side: string;
  qty: string;
  price: number;
  fee: number;
  cash: number;
}

function accountTrades(hid: string, acc: string, asOf?: string | null): TradeRow[] {
  if (asOf) {
    return db().all<TradeRow>(
      'SELECT id, date, ord, symbol, side, qty, price, fee, cash FROM trade_idx WHERE hid = ? AND acc = ? AND date <= ? ORDER BY date, ord',
      hid, acc, asOf,
    );
  }
  return db().all<TradeRow>('SELECT id, date, ord, symbol, side, qty, price, fee, cash FROM trade_idx WHERE hid = ? AND acc = ? ORDER BY date, ord', hid, acc);
}

/** chronology check: quantity of every symbol >= 0 at every point */
function checkChronology(rows: { symbol: string; side: string; qty: string }[]): void {
  const q = new Map<string, bigint>();
  for (const r of rows) {
    const cur = q.get(r.symbol) ?? 0n;
    const next = r.side === 'buy' ? cur + BigInt(r.qty) : cur - BigInt(r.qty);
    if (next < 0n) fail('INSUFFICIENT_QUANTITY', `insufficient quantity of ${r.symbol}`, { symbol: r.symbol });
    q.set(r.symbol, next);
  }
}

function reconciledThrough(hid: string, acc: string): string | null {
  return (loadEnt(hid, 'account', acc)?.reconciledThrough as string | null | undefined) ?? null;
}

export const tradeDef = defineEntity({
  type: 'trade',
  plural: 'trades',
  noUpdate: true,
  prepareCreate(ctx, input) {
    requirePlan(ctx, ['family'], 'investments');
    return input;
  },
  normalize(_ctx, input) {
    if (typeof input.accountId !== 'string') invalid('accountId must be a string');
    const date = reqDate(input.date, 'date');
    if (typeof input.symbol !== 'string' || !SYMBOL_RE.test(input.symbol)) invalid('symbol must match ^[A-Z][A-Z0-9.]{0,9}$');
    if (input.side !== 'buy' && input.side !== 'sell') invalid('side must be buy or sell');
    if (typeof input.quantity !== 'string' || !QTY_RE.test(input.quantity)) invalid('quantity must be a decimal string with up to 6 decimals');
    const qm = qtyMicro(input.quantity);
    if (qm <= 0n) invalid('quantity must be > 0');
    if (!isInt(input.price) || input.price <= 0) invalid('price must be an integer > 0');
    const fee = input.fee === undefined ? 0 : input.fee;
    if (!isInt(fee) || fee < 0) invalid('fee must be an integer >= 0');
    const cash = cashOf(qm, input.price);
    if (cash + BigInt(fee) > BigInt(Number.MAX_SAFE_INTEGER)) invalid('trade amount too large');
    return { accountId: input.accountId, date, symbol: input.symbol, side: input.side, quantity: formatQty(qm), price: input.price, fee };
  },
  refs(ctx, next) {
    requireAccount(ctx, next.accountId);
  },
  guard(ctx, prev, next) {
    for (const t of [prev, next]) if (t && isClosedDate(ctx, t.date)) fail('PERIOD_CLOSED', 'period is closed');
    for (const t of [prev, next]) {
      if (!t) continue;
      const rt = reconciledThrough(ctx.hid, t.accountId);
      if (rt && t.date <= rt) fail('RECONCILED', 'account reconciled');
    }
    runGuards(ctx, 'trade', prev, next);
  },
  conflicts(ctx, prev, next) {
    if (prev) return;
    const rows: { symbol: string; side: string; qty: string; date: string }[] = accountTrades(ctx.hid, next.accountId)
      .filter((r) => r.symbol === next.symbol);
    let i = rows.length;
    while (i > 0 && rows[i - 1].date > next.date) i--;
    rows.splice(i, 0, { symbol: next.symbol, side: next.side, qty: qtyMicro(next.quantity).toString(), date: next.date });
    checkChronology(rows);
  },
  canDelete(ctx, prev) {
    const rows = accountTrades(ctx.hid, prev.accountId)
      .filter((r) => r.symbol === prev.symbol && r.id !== prev.id);
    checkChronology(rows);
  },
  visible(ctx, data) {
    return accountVisible(ctx, data.accountId);
  },
  index(hid, prev, next, ord) {
    if (prev) db().run('DELETE FROM trade_idx WHERE hid = ? AND id = ?', hid, prev.id);
    if (next) {
      const qm = qtyMicro(next.quantity);
      db().run(
        'INSERT INTO trade_idx (hid, id, acc, date, ord, symbol, side, qty, price, fee, cash, delta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        hid, next.id, next.accountId, next.date, ord, next.symbol, next.side, qm.toString(), next.price, next.fee,
        Number(cashOf(qm, next.price)), tradeDelta(next),
      );
    }
  },
  sort: (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0),
  remapIds(data, map) {
    return { ...data, accountId: map(data.accountId) };
  },
});

// ---------- prices ----------

export function priceAt(hid: string, symbol: string, date: string): number | null {
  return db().get<{ price: number }>('SELECT price FROM prices WHERE hid = ? AND symbol = ? AND date <= ? ORDER BY date DESC LIMIT 1', hid, symbol, date)?.price ?? null;
}

function reqSymbol(s: unknown): string {
  if (typeof s !== 'string' || !SYMBOL_RE.test(s)) invalid('symbol must match ^[A-Z][A-Z0-9.]{0,9}$');
  return s;
}

// ---------- holdings ----------

interface Lot {
  date: string;
  q: bigint;
  cost: bigint;
}

export interface Position {
  symbol: string;
  quantity: bigint;
  cost: bigint;
  lots: Lot[];
}

/** FIFO lots of an account as of D; returns positions (qty > 0, by symbol) and realized total */
export function computeHoldings(hid: string, acc: string, asOf: string): { positions: Position[]; realized: bigint } {
  const lots = new Map<string, Lot[]>();
  let realized = 0n;
  for (const t of accountTrades(hid, acc, asOf)) {
    let l = lots.get(t.symbol);
    if (!l) lots.set(t.symbol, (l = []));
    const q = BigInt(t.qty);
    const cash = BigInt(t.cash);
    if (t.side === 'buy') {
      l.push({ date: t.date, q, cost: cash + BigInt(t.fee) });
      continue;
    }
    let rem = q;
    let removed = 0n;
    while (rem > 0n && l.length) {
      const lot = l[0];
      const x = rem < lot.q ? rem : lot.q;
      const c = x === lot.q ? lot.cost : roundDiv(x * lot.cost, lot.q);
      removed += c;
      lot.q -= x;
      lot.cost -= c;
      rem -= x;
      if (lot.q === 0n) l.shift();
    }
    realized += cash - BigInt(t.fee) - removed;
  }
  const positions: Position[] = [];
  for (const [symbol, l] of lots) {
    const quantity = l.reduce((s, x) => s + x.q, 0n);
    if (quantity <= 0n) continue;
    positions.push({ symbol, quantity, cost: l.reduce((s, x) => s + x.cost, 0n), lots: l });
  }
  positions.sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
  return { positions, realized };
}

export function priceMissing(symbol: string, date: string): never {
  throw new ApiError('PRICE_MISSING', `no price for ${symbol} on ${date}`, { symbol, date });
}

/** market value of all positions of account at date (account currency); throws PRICE_MISSING (first symbol) */
export function marketValue(hid: string, acc: string, date: string): number {
  if (!db().get('SELECT 1 FROM trade_idx WHERE hid = ? AND acc = ? AND date <= ? LIMIT 1', hid, acc, date)) return 0;
  let v = 0n;
  for (const p of computeHoldings(hid, acc, date).positions) {
    const price = priceAt(hid, p.symbol, date);
    if (price === null) priceMissing(p.symbol, date);
    v += cashOf(p.quantity, price);
  }
  return Number(v);
}

function holdingsResponse(ctx: Ctx, acc: string, asOf: string): Obj {
  const { positions, realized } = computeHoldings(ctx.hid, acc, asOf);
  return {
    asOf,
    positions: positions.map((p) => {
      const price = priceAt(ctx.hid, p.symbol, asOf);
      const mv = price === null ? null : Number(cashOf(p.quantity, price));
      return {
        symbol: p.symbol,
        quantity: formatQty(p.quantity),
        cost: Number(p.cost),
        price,
        marketValue: mv,
        unrealized: mv === null ? null : mv - Number(p.cost),
        lots: p.lots.map((l) => ({ date: l.date, quantity: formatQty(l.q), cost: Number(l.cost) })),
      };
    }),
    realized: Number(realized),
  };
}

addBalanceContribution((hid, acc, asOf) => {
  const r = asOf
    ? db().get<{ s: number | null }>('SELECT SUM(delta) AS s FROM trade_idx WHERE hid = ? AND acc = ? AND date <= ?', hid, acc, asOf)
    : db().get<{ s: number | null }>('SELECT SUM(delta) AS s FROM trade_idx WHERE hid = ? AND acc = ?', hid, acc);
  return r?.s ?? 0;
});
addAccountValue((ctx, acc, date) => marketValue(ctx.hid, acc, date));
addInUse('account', (ctx, id) => !!db().get('SELECT 1 FROM trade_idx WHERE hid = ? AND acc = ? LIMIT 1', ctx.hid, id));

addBackupPart({
  key: 'prices',
  export(ctx) {
    return db().all('SELECT symbol, date, price FROM prices WHERE hid = ? ORDER BY symbol, date', ctx.hid);
  },
  import(ctx, data) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) invalid('prices must be an array');
    for (const p of data) {
      if (!isObj(p)) invalid('price must be an object');
      const symbol = reqSymbol(p.symbol);
      const date = reqDate(p.date);
      if (!isInt(p.price) || p.price <= 0) invalid('price must be an integer > 0');
      db().run('INSERT INTO prices (hid, symbol, date, price) VALUES (?, ?, ?, ?) ON CONFLICT(hid, symbol, date) DO UPDATE SET price = excluded.price', ctx.hid, symbol, date, p.price);
    }
  },
});

export function register(): void {
  const H = '/api/households/:hid';
  restEntity('trade', 'trades', {
    listFn: (r) => {
      const acc = r.query.get('accountId');
      return listTrades(r.ctx, acc);
    },
  });

  route('PUT', `${H}/prices/:symbol/:date`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    const symbol = reqSymbol(r.params.symbol);
    const date = reqDate(r.params.date);
    const b = r.body;
    if (!isObj(b) || !isInt(b.price) || b.price <= 0) invalid('price must be an integer > 0');
    checkOpenDate(ctx, date);
    db().run('INSERT INTO prices (hid, symbol, date, price) VALUES (?, ?, ?, ?) ON CONFLICT(hid, symbol, date) DO UPDATE SET price = excluded.price', ctx.hid, symbol, date, b.price);
    return ok({ symbol, date, price: b.price });
  });
  route('DELETE', `${H}/prices/:symbol/:date`, (r) => {
    const ctx = r.ctx;
    requireWriter(ctx);
    const symbol = reqSymbol(r.params.symbol);
    const date = reqDate(r.params.date);
    if (!db().get('SELECT 1 FROM prices WHERE hid = ? AND symbol = ? AND date = ?', ctx.hid, symbol, date)) notFound('price not found');
    checkOpenDate(ctx, date);
    db().run('DELETE FROM prices WHERE hid = ? AND symbol = ? AND date = ?', ctx.hid, symbol, date);
    return noContent();
  });
  route('GET', `${H}/prices`, (r) => {
    const s = r.query.get('symbol');
    if (s !== null) {
      reqSymbol(s);
      return ok(db().all('SELECT symbol, date, price FROM prices WHERE hid = ? AND symbol = ? ORDER BY date', r.ctx.hid, s));
    }
    return ok(db().all('SELECT symbol, date, price FROM prices WHERE hid = ? ORDER BY symbol, date', r.ctx.hid));
  });

  route('GET', `${H}/accounts/:id/holdings`, (r) => {
    const a = getVisible(r.ctx, 'account', r.params.id);
    const q = r.query.get('asOf');
    if (q !== null && !isValidDate(q)) invalid('asOf must be a date');
    return ok(holdingsResponse(r.ctx, a.id, q ?? today(r.ctx)));
  });
}

function listTrades(ctx: Ctx, acc: string | null): Obj[] {
  const rows = acc
    ? db().all<{ id: string }>('SELECT id FROM trade_idx WHERE hid = ? AND acc = ? ORDER BY date, ord', ctx.hid, acc)
    : db().all<{ id: string }>('SELECT id FROM trade_idx WHERE hid = ? ORDER BY date, ord', ctx.hid);
  const out: Obj[] = [];
  for (const { id } of rows) {
    const t = loadEnt(ctx.hid, 'trade', id);
    if (t && accountVisible(ctx, t.accountId)) out.push(t);
  }
  return out;
}

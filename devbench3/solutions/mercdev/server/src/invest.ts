import { Ctx, defineKind, getEnt, listEnt, plan, requireWrite, accountVisible, today, getRow } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { ApiError, fail, v, isObj, isStr, isInt, isDate, reqDate, parseDec, fmtDec, divRound } from './util.js';
import { addBal, tradeHooks, guardClosedDate, reconciledThrough } from './ledger.js';
import { networthHooks } from './reports.js';
import { restCrud } from './api.js';
import { snapshotHooks } from './audit.js';

const SYM_RE = /^[A-Z][A-Z0-9.]{0,9}$/;
const QTY_RE = /^\d+(\.\d{1,6})?$/;
export const qtyMicro = (q: string): bigint => parseDec(q, 6)!;
export const cashOf = (t: any): number => Number(divRound(qtyMicro(t.quantity) * BigInt(t.price), 1000000n));
export const tradeEffect = (t: any): number => (t.side === 'buy' ? -(cashOf(t) + t.fee) : cashOf(t) - t.fee);

function tradesOf(ctx: Ctx, accountId: string): any[] {
  return ctx.db
    .all<{ data: string; ord: number }>(`SELECT data, ord FROM ent WHERE hid=? AND kind='trade' AND deleted=0 AND instr(data, ?)>0 ORDER BY ord`, ctx.hh.id, accountId)
    .map((r) => JSON.parse(r.data))
    .filter((t) => t.accountId === accountId)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
function checkChronology(trades: any[]): void {
  const q = new Map<string, bigint>();
  for (const t of trades) {
    const cur = (q.get(t.symbol) ?? 0n) + (t.side === 'buy' ? 1n : -1n) * qtyMicro(t.quantity);
    if (cur < 0n) fail('INSUFFICIENT_QUANTITY', `insufficient quantity of ${t.symbol}`);
    q.set(t.symbol, cur);
  }
}

defineKind({
  name: 'trade',
  plural: 'trades',
  fields: ['accountId', 'date', 'symbol', 'side', 'quantity', 'price', 'fee'],
  noUpdate: true,
  create(ctx, inp, id) {
    if (!isObj(inp)) v('body must be an object');
    if (!isStr(inp.accountId)) v('accountId required');
    const date = reqDate(inp, 'date');
    if (!isStr(inp.symbol) || !SYM_RE.test(inp.symbol)) v('symbol invalid');
    if (inp.side !== 'buy' && inp.side !== 'sell') v('side invalid');
    if (!isStr(inp.quantity) || !QTY_RE.test(inp.quantity) || qtyMicro(inp.quantity) <= 0n) v('quantity invalid');
    if (!isInt(inp.price) || inp.price <= 0) v('price invalid');
    const fee = inp.fee === undefined ? 0 : inp.fee;
    if (!isInt(fee) || fee < 0) v('fee invalid');
    if (!getEnt(ctx, 'account', inp.accountId)) fail('NOT_FOUND', 'account not found');
    const t = { accountId: inp.accountId, date, symbol: inp.symbol, side: inp.side, quantity: fmtDec(qtyMicro(inp.quantity), 6), price: inp.price, fee };
    return { id, ...t };
  },
  update: () => v('trades are immutable'),
  limit(ctx) {
    if (plan(ctx) !== 'family') fail('PLAN_REQUIRED', 'investments require the family plan', { limit: 'trades' });
  },
  guard(ctx, before, after) {
    const t = after ?? before;
    guardClosedDate(ctx, t.date);
    const rt = reconciledThrough(ctx, t.accountId);
    if (rt && t.date <= rt) fail('RECONCILED', 'account is reconciled');
    const list = tradesOf(ctx, t.accountId).filter((x) => x.id !== t.id);
    if (after) {
      const i = list.findIndex((x) => x.date > after.date);
      list.splice(i < 0 ? list.length : i, 0, after);
    }
    checkChronology(list);
  },
  visible: (ctx, d) => accountVisible(ctx, d.accountId),
  onWrite(ctx, before, after) {
    if (before) addBal(ctx, before.accountId, -tradeEffect(before));
    if (after) addBal(ctx, after.accountId, tradeEffect(after));
  },
});
restCrud('trade', '/trades', {
  noPatch: false,
  list: (ctx, r) => {
    const all = listEnt(ctx, 'trade').filter((t) => !r.query.accountId || t.accountId === r.query.accountId);
    return all.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  },
});

tradeHooks.balanceAsOf = (ctx, acc, d) => (d ? tradesOf(ctx, acc).filter((t) => t.date <= d).reduce((s, t) => s + tradeEffect(t), 0) : 0);
snapshotHooks.tradeCash = (t) => [t.accountId, tradeEffect(t)];

// ---------------- prices ----------------
export function priceAt(ctx: Ctx, symbol: string, d: string): number | null {
  return ctx.db.get<{ price: number }>('SELECT price FROM prices WHERE hid=? AND symbol=? AND date<=? ORDER BY date DESC LIMIT 1', ctx.hh.id, symbol, d)?.price ?? null;
}
route('PUT', H + '/prices/:symbol/:date', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const { symbol, date } = r.params;
  if (!SYM_RE.test(symbol) || !isDate(date)) v('symbol or date invalid');
  const price = r.body?.price;
  if (!isInt(price) || price <= 0) v('price must be a positive integer');
  guardClosedDate(ctx, date);
  ctx.db.run('INSERT INTO prices(hid,symbol,date,price) VALUES(?,?,?,?) ON CONFLICT(hid,symbol,date) DO UPDATE SET price=excluded.price', ctx.hh.id, symbol, date, price);
  return { symbol, date, price };
});
route('DELETE', H + '/prices/:symbol/:date', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  if (!ctx.db.get('SELECT 1 FROM prices WHERE hid=? AND symbol=? AND date=?', ctx.hh.id, r.params.symbol, r.params.date)) fail('NOT_FOUND', 'price not found');
  guardClosedDate(ctx, r.params.date);
  ctx.db.run('DELETE FROM prices WHERE hid=? AND symbol=? AND date=?', ctx.hh.id, r.params.symbol, r.params.date);
  return reply(204);
});
route('GET', H + '/prices', (r) => {
  const ctx = hctx(r);
  const s = r.query.symbol;
  return ctx.db.all<any>('SELECT symbol, date, price FROM prices WHERE hid=? ' + (s ? 'AND symbol=? ' : '') + 'ORDER BY symbol, date', ...(s ? [ctx.hh.id, s] : [ctx.hh.id]));
});

// ---------------- holdings ----------------
export function holdings(ctx: Ctx, accountId: string, d: string, missing?: { symbol: string; date: string }[]): { positions: any[]; realized: number } {
  const lots = new Map<string, { date: string; q: bigint; c: bigint }[]>();
  let realized = 0n;
  for (const t of tradesOf(ctx, accountId)) {
    if (t.date > d) break;
    const q = qtyMicro(t.quantity);
    const cash = BigInt(cashOf(t));
    let L = lots.get(t.symbol);
    if (!L) lots.set(t.symbol, (L = []));
    if (t.side === 'buy') L.push({ date: t.date, q, c: cash + BigInt(t.fee) });
    else {
      let rest = q;
      let removed = 0n;
      while (rest > 0n && L.length) {
        const lot = L[0];
        const x = rest < lot.q ? rest : lot.q;
        const cost = x === lot.q ? lot.c : divRound(x * lot.c, lot.q);
        removed += cost;
        lot.q -= x;
        lot.c -= cost;
        rest -= x;
        if (lot.q === 0n) L.shift();
      }
      realized += cash - BigInt(t.fee) - removed;
    }
  }
  const positions: any[] = [];
  for (const symbol of [...lots.keys()].sort()) {
    const L = lots.get(symbol)!;
    const qty = L.reduce((s, l) => s + l.q, 0n);
    if (qty <= 0n) continue;
    const cost = L.reduce((s, l) => s + l.c, 0n);
    const price = priceAt(ctx, symbol, d);
    if (price === null) missing?.push({ symbol, date: d });
    const mv = price === null ? null : Number(divRound(qty * BigInt(price), 1000000n));
    positions.push({
      symbol, quantity: fmtDec(qty, 6), cost: Number(cost), price, marketValue: mv, unrealized: mv === null ? null : mv - Number(cost),
      lots: L.map((l) => ({ date: l.date, quantity: fmtDec(l.q, 6), cost: Number(l.c) })),
    });
  }
  return { positions, realized: Number(realized) };
}
export function marketValue(ctx: Ctx, accountId: string, d: string, missing: { symbol: string; date: string }[]): number {
  return holdings(ctx, accountId, d, missing).positions.reduce((s, p) => s + (p.marketValue ?? 0), 0);
}
export function priceMissing(missing: { symbol: string; date: string }[]): void {
  if (!missing.length) return;
  const m = [...missing].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0))[0];
  throw new ApiError('PRICE_MISSING', `missing price for ${m.symbol} on ${m.date}`, { symbol: m.symbol, date: m.date });
}
const hasTrades = (ctx: Ctx): boolean => !!ctx.db.get(`SELECT 1 FROM ent WHERE hid=? AND kind='trade' AND deleted=0 LIMIT 1`, ctx.hh.id);

route('GET', H + '/accounts/:id/holdings', (r) => {
  const ctx = hctx(r);
  const a = getEnt(ctx, 'account', r.params.id);
  if (!a) fail('NOT_FOUND', 'account not found');
  const d = r.query.asOf ?? today(ctx);
  if (!isDate(d)) v('asOf invalid');
  const h = holdings(ctx, a.id, d);
  return { asOf: d, positions: h.positions, realized: h.realized };
});

networthHooks.precheck = (ctx, dates) => {
  if (!hasTrades(ctx)) return;
  const missing: { symbol: string; date: string }[] = [];
  for (const a of listEnt(ctx, 'account')) for (const d of dates) holdings(ctx, a.id, d, missing);
  priceMissing(missing);
};
networthHooks.accountExtra = (ctx, acc, d) => (hasTrades(ctx) ? marketValue(ctx, acc, d, []) + tradeHooks.balanceAsOf!(ctx, acc, d) : 0);

export { getRow };

/** Investments (docs/INVEST.md): quantities, cash, FIFO lots, holdings. Quantities are kept as BigInt micro-units (1e-6). */
import { Q } from './rational.js';

const QTY_RE = /^\d+(\.\d{1,6})?$/;
const MICRO = 1000000n;

/** Validate a quantity string (`^\d+(\.\d{1,6})?$`, > 0); returns it normalized to 6 decimals, or null. */
export function parseQuantity(s: unknown): string | null {
  if (typeof s !== 'string' || !QTY_RE.test(s)) return null;
  const m = quantityToMicro(s);
  return m > 0n ? microToQuantity(m) : null;
}

/** Quantity string (assumed valid) → integer micro-units. */
export function quantityToMicro(s: string): bigint {
  const [i, f = ''] = s.split('.');
  return BigInt(i) * MICRO + BigInt(f.padEnd(6, '0'));
}

/** Micro-units → "N.NNNNNN". */
export function microToQuantity(m: bigint): string {
  return `${m / MICRO}.${(m % MICRO).toString().padStart(6, '0')}`;
}

function microTimesPrice(qMicro: bigint, price: number | bigint): number {
  return Number(Q(qMicro).mul(BigInt(price)).div(MICRO).roundHalfAwayFromZero());
}

/** cash = quantity × price, rounded to cent half away from zero. */
export function cash(quantity: string, price: number): number {
  return microTimesPrice(quantityToMicro(quantity), price);
}

/** Balance delta of a trade: buy −(cash + fee), sell +(cash − fee). */
export function cashEffect(t: { side: 'buy' | 'sell'; quantity: string; price: number; fee?: number }): number {
  const c = cash(t.quantity, t.price);
  const fee = t.fee ?? 0;
  return t.side === 'buy' ? -(c + fee) : c - fee;
}

export interface TradeInput {
  id?: string;
  date: string;
  symbol: string;
  side: 'buy' | 'sell';
  quantity: string;
  price: number;
  fee?: number;
}

export interface Lot {
  date: string;
  quantity: string;
  cost: number;
}

export interface Position {
  symbol: string;
  quantity: string;
  cost: number;
  lots: Lot[];
}

export interface Violation {
  index: number; // index in the input array
  id?: string;
  symbol: string;
  date: string;
}

export interface FifoResult {
  positions: Position[]; // quantity > 0 only, sorted by symbol
  realized: number; // Σ realized of sales with date ≤ asOf
  sales: { index: number; date: string; symbol: string; realized: number }[];
  violation: Violation | null; // first point where a symbol's quantity would go negative (processing stops there)
}

interface LotState {
  date: string;
  q: bigint;
  c: bigint;
}

/**
 * Run FIFO over trades. Input must be in creation order; it is stably sorted by date
 * (so ties keep creation order). Only trades with date ≤ asOf are used (all if asOf omitted).
 */
export function runFifo(trades: readonly TradeInput[], asOf?: string): FifoResult {
  const order = trades
    .map((t, index) => ({ t, index }))
    .filter((x) => asOf === undefined || x.t.date <= asOf)
    .sort((a, b) => (a.t.date < b.t.date ? -1 : a.t.date > b.t.date ? 1 : a.index - b.index));
  const lots = new Map<string, LotState[]>();
  const sales: FifoResult['sales'] = [];
  let realized = 0;
  let violation: Violation | null = null;

  for (const { t, index } of order) {
    const q = quantityToMicro(t.quantity);
    const c = BigInt(cash(t.quantity, t.price));
    const fee = BigInt(t.fee ?? 0);
    const list = lots.get(t.symbol) ?? [];
    lots.set(t.symbol, list);
    if (t.side === 'buy') {
      list.push({ date: t.date, q, c: c + fee });
      continue;
    }
    const held = list.reduce((a, l) => a + l.q, 0n);
    if (held < q) {
      violation = { index, ...(t.id !== undefined ? { id: t.id } : {}), symbol: t.symbol, date: t.date };
      break;
    }
    let rest = q;
    let removed = 0n;
    while (rest > 0n) {
      const lot = list[0];
      const x = rest < lot.q ? rest : lot.q;
      const take = x === lot.q ? lot.c : Q(x).mul(lot.c).div(lot.q).roundHalfAwayFromZero();
      removed += take;
      lot.q -= x;
      lot.c -= take;
      rest -= x;
      if (lot.q === 0n) list.shift();
    }
    const r = Number(c - fee - removed);
    realized += r;
    sales.push({ index, date: t.date, symbol: t.symbol, realized: r });
  }

  const positions: Position[] = [];
  for (const sym of [...lots.keys()].sort()) {
    const list = lots.get(sym)!;
    const qty = list.reduce((a, l) => a + l.q, 0n);
    if (qty <= 0n) continue;
    positions.push({
      symbol: sym,
      quantity: microToQuantity(qty),
      cost: Number(list.reduce((a, l) => a + l.c, 0n)),
      lots: list.map((l) => ({ date: l.date, quantity: microToQuantity(l.q), cost: Number(l.c) })),
    });
  }
  return { positions, realized, sales, violation };
}

/** null if every symbol's quantity stays ≥ 0 throughout the chronology, else the first violation. */
export function checkQuantities(trades: readonly TradeInput[]): Violation | null {
  return runFifo(trades).violation;
}

export interface PricePoint {
  symbol: string;
  date: string;
  price: number;
}

/** Price with the greatest date ≤ `date`, or null. */
export function priceOn(prices: readonly PricePoint[], symbol: string, date: string): number | null {
  let best: PricePoint | null = null;
  for (const p of prices) {
    if (p.symbol === symbol && p.date <= date && (best === null || p.date > best.date)) best = p;
  }
  return best ? best.price : null;
}

export interface HoldingPosition extends Position {
  price: number | null;
  marketValue: number | null;
  unrealized: number | null;
}

/** GET H/accounts/{id}/holdings body. Trades of one account, in creation order. */
export function holdings(
  trades: readonly TradeInput[],
  prices: readonly PricePoint[],
  asOf: string,
): { asOf: string; positions: HoldingPosition[]; realized: number } {
  const r = runFifo(trades, asOf);
  const positions = r.positions.map((p) => {
    const price = priceOn(prices, p.symbol, asOf);
    const marketValue = price === null ? null : microTimesPrice(quantityToMicro(p.quantity), price);
    return {
      symbol: p.symbol,
      quantity: p.quantity,
      cost: p.cost,
      price,
      marketValue,
      unrealized: marketValue === null ? null : marketValue - p.cost,
      lots: p.lots,
    };
  });
  return { asOf, positions, realized: r.realized };
}

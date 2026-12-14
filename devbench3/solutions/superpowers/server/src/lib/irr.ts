/**
 * IRR (docs/ASSETS.md §2), private fund metrics, and account performance (docs/PERFORMANCE.md).
 */
import { Rational, Q } from './rational.js';

export interface DatedFlow {
  date: string; // YYYY-MM-DD
  amount: number | Rational;
}

const DAY_MS = 86400000;

function dateMs(d: string): number {
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((dateMs(b) - dateMs(a)) / DAY_MS);
}

/** Exact rational value of a finite double. */
export function doubleToRational(x: number): Rational {
  if (!Number.isFinite(x)) throw new RangeError('doubleToRational: non-finite');
  if (x === 0) return Q(0);
  const buf = new DataView(new ArrayBuffer(8));
  buf.setFloat64(0, x);
  const bits = buf.getBigUint64(0);
  const sign = bits >> 63n ? -1n : 1n;
  const exp = Number((bits >> 52n) & 0x7ffn);
  let mant = bits & ((1n << 52n) - 1n);
  let e: number;
  if (exp === 0) {
    e = -1074; // subnormal
  } else {
    mant |= 1n << 52n;
    e = exp - 1075;
  }
  return e >= 0 ? new Rational(sign * mant * (1n << BigInt(e))) : new Rational(sign * mant, 1n << BigInt(-e));
}

export const IRR_LO = -0.99;
export const IRR_HI = 10;
export const IRR_ITERATIONS = 200;

/**
 * Raw IRR as double, or null. Zero flows are ignored; fewer than two remaining → null.
 * t_i = days from the earliest (non-zero) flow date / 365. Bisection on [−0.99, 10], 200 iterations.
 */
export function irrRate(flows: readonly DatedFlow[]): number | null {
  const fs = flows
    .map((f) => ({ date: f.date, amount: typeof f.amount === 'number' ? f.amount : f.amount.toNumber() }))
    .filter((f) => f.amount !== 0);
  if (fs.length < 2) return null;
  let t0 = fs[0].date;
  for (const f of fs) if (f.date < t0) t0 = f.date;
  const pts = fs.map((f) => ({ t: daysBetween(t0, f.date) / 365, a: f.amount }));
  const npv = (r: number) => {
    let s = 0;
    for (const p of pts) s += p.a / Math.pow(1 + r, p.t);
    return s;
  };
  let lo = IRR_LO;
  let hi = IRR_HI;
  const fLo = npv(lo);
  const fHi = npv(hi);
  if (Math.sign(fLo) === Math.sign(fHi)) return null;
  const sLo = Math.sign(fLo);
  for (let i = 0; i < IRR_ITERATIONS; i++) {
    const mid = (lo + hi) / 2;
    if (Math.sign(npv(mid)) === sLo) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** IRR as a string with exactly 4 decimals (half away from zero), or null. */
export function irr(flows: readonly DatedFlow[]): string | null {
  const r = irrRate(flows);
  return r === null ? null : doubleToRational(r).toFixed(4, 'halfAwayFromZero');
}

// ---------------- Private funds ----------------

export interface FundFlow {
  date: string;
  type: 'call' | 'distribution' | 'fee';
  amount: number;
}

export interface FundMetrics {
  called: number;
  fees: number;
  paidIn: number;
  distributed: number;
  unfunded: number;
  nav: number;
  dpi: string | null;
  rvpi: string | null;
  tvpi: string | null;
  irr: string | null;
}

/**
 * Fund metrics as of `asOf` (flows with date > asOf are ignored). `nav` = asset value on asOf (caller computes).
 * Ratios: exact division, 4 decimals half up; null when paidIn = 0.
 */
export function fundMetrics(input: { commitment: number; flows: readonly FundFlow[]; nav: number; asOf: string }): FundMetrics {
  const { commitment, nav, asOf } = input;
  const flows = input.flows.filter((f) => f.date <= asOf);
  let called = 0;
  let fees = 0;
  let distributed = 0;
  for (const f of flows) {
    if (f.type === 'call') called += f.amount;
    else if (f.type === 'fee') fees += f.amount;
    else distributed += f.amount;
  }
  const paidIn = called + fees;
  const ratio = (n: number) => (paidIn === 0 ? null : Q(n).div(paidIn).toFixed(4, 'halfUp'));
  const cf: DatedFlow[] = flows.map((f) => ({ date: f.date, amount: f.type === 'distribution' ? f.amount : -f.amount }));
  if (nav > 0) cf.push({ date: asOf, amount: nav });
  return {
    called,
    fees,
    paidIn,
    distributed,
    unfunded: Math.max(0, commitment - called),
    nav,
    dpi: ratio(distributed),
    rvpi: ratio(nav),
    tvpi: ratio(distributed + nav),
    irr: irr(cf),
  };
}

// ---------------- Account performance ----------------

export interface MonthInput {
  bmv: number;
  emv: number;
  flows: readonly { day: number; amount: number }[]; // day of month (1..N), external flow (+ in, − out)
  daysInMonth: number;
}

/** Modified Dietz month return. R exact; `return` = 6 decimals half away from zero; null if BMV + W ≤ 0. */
export function monthReturn(m: MonthInput): { cf: number; R: Rational | null; return: string | null } {
  let cf = 0;
  let W = Q(0);
  for (const f of m.flows) {
    cf += f.amount;
    W = W.add(Q(f.amount).mul(m.daysInMonth - f.day).div(m.daysInMonth));
  }
  const den = W.add(m.bmv);
  if (den.sign() <= 0) return { cf, R: null, return: null };
  const R = Q(m.emv - m.bmv - cf).div(den);
  return { cf, R, return: R.toFixed(6, 'halfAwayFromZero') };
}

/** Π(1 + R) − 1 exact, 6 decimals half away from zero; null if any R is null. */
export function twr(returns: readonly (Rational | null)[]): string | null {
  let p = Q(1);
  for (const R of returns) {
    if (R === null) return null;
    p = p.mul(R.add(1));
  }
  return p.sub(1).toFixed(6, 'halfAwayFromZero');
}

/**
 * Investor IRR: −bmv at startDate (end of month before first month), each external flow with reversed sign
 * at its date, +emv at endDate (end of last month). Zero flows ignored.
 */
export function performanceIrr(input: {
  startDate: string;
  bmv: number;
  flows: readonly { date: string; amount: number }[];
  endDate: string;
  emv: number;
}): string | null {
  const cf: DatedFlow[] = [{ date: input.startDate, amount: -input.bmv }];
  for (const f of input.flows) cf.push({ date: f.date, amount: -f.amount });
  cf.push({ date: input.endDate, amount: input.emv });
  return irr(cf);
}

function lastDayOf(month: string): number {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}

function prevMonthEnd(month: string): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 0));
  return d.toISOString().slice(0, 10);
}

export interface PerformanceMonthIn {
  month: string; // YYYY-MM
  bmv: number;
  emv: number;
  flows: readonly { date: string; amount: number }[]; // external flows dated within the month
}

export interface PerformanceMonthOut {
  month: string;
  bmv: number;
  emv: number;
  flows: number;
  return: string | null;
}

/** Full performance body (without accountId/currency): months rows, twr, irr. `months` must be non-empty, ordered. */
export function performanceReport(months: readonly PerformanceMonthIn[]): {
  months: PerformanceMonthOut[];
  twr: string | null;
  irr: string | null;
} {
  const rows: PerformanceMonthOut[] = [];
  const Rs: (Rational | null)[] = [];
  const allFlows: { date: string; amount: number }[] = [];
  for (const m of months) {
    const N = lastDayOf(m.month);
    const r = monthReturn({
      bmv: m.bmv,
      emv: m.emv,
      daysInMonth: N,
      flows: m.flows.map((f) => ({ day: Number(f.date.slice(8, 10)), amount: f.amount })),
    });
    rows.push({ month: m.month, bmv: m.bmv, emv: m.emv, flows: r.cf, return: r.return });
    Rs.push(r.R);
    allFlows.push(...m.flows);
  }
  const first = months[0];
  const last = months[months.length - 1];
  return {
    months: rows,
    twr: twr(Rs),
    irr: performanceIrr({
      startDate: prevMonthEnd(first.month),
      bmv: first.bmv,
      flows: allFlows,
      endDate: `${last.month}-${String(lastDayOf(last.month)).padStart(2, '0')}`,
      emv: last.emv,
    }),
  };
}

/** Pure dividend withholding helpers (CHANGE.md §3). Exact fractions; no DB access. */
import { type Frac, ZERO, add, cmp, frac, mul, parseDecimal, roundHalfAway } from './frac.js';
import { addDays } from './tz.js';

export interface Withholding {
  kind: 'ndfl' | 'profit_tax' | 'pfnl' | 'social' | 'wht';
  rate: string;
  amount: number;
}
export interface RecipientTax {
  withholding: Withholding[];
  basis: string[];
}

const NDFL_THRESHOLD = 240_000_000n;

/** R(x): integer rounding half away from zero. */
const R = (f: Frac): number => Number(roundHalfAway(f));

/** Rr(x) (kopecks → whole rubles, НК РФ ст. 52 п. 6): 100 × floor(x/100 + 1/2), x ≥ 0. */
function Rr(x: Frac): bigint {
  return 100n * roundHalfAway(mul(x, frac(1, 100)));
}

/** Percent of `amount` at decimal `rate`, rounded with R. */
function pct(amount: number, rate: string): number {
  return R(mul(frac(BigInt(amount)), mul(parseDecimal(rate), frac(1, 100))));
}

/** gross = R(amount × percent / 100). */
export function grossOf(amount: number, percent: string): number {
  return pct(amount, percent);
}

/** T(x) = 13 % of min(x, 240 000 000) + 15 % of the excess. */
function progressive(x: bigint): Frac {
  const low = x < NDFL_THRESHOLD ? x : NDFL_THRESHOLD;
  const high = x > NDFL_THRESHOLD ? x - NDFL_THRESHOLD : 0n;
  return add(frac(13n * low, 100n), frac(15n * high, 100n));
}

/** Resident individual НДФЛ on dividends, cumulative within the year: B = earlier gross. */
export function ndflResident(B: number, gross: number): Withholding {
  const b = BigInt(B);
  const total = b + BigInt(gross);
  const amount = Rr(progressive(total)) - Rr(progressive(b));
  const rate = total <= NDFL_THRESHOLD ? '13' : b >= NDFL_THRESHOLD ? '15' : '13/15';
  return { kind: 'ndfl', rate, amount: Number(amount) };
}

export function ruWithholding(r: {
  individual: boolean;
  residence: string;
  gross: number;
  priorGross: number;
  heldHalf365: boolean;
}): RecipientTax {
  if (r.individual) {
    if (r.residence === 'RU') {
      return {
        withholding: [ndflResident(r.priorGross, r.gross)],
        basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'],
      };
    }
    const amount = Number(Rr(frac(15n * BigInt(r.gross), 100n)));
    return {
      withholding: [{ kind: 'ndfl', rate: '15', amount }],
      basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'],
    };
  }
  const profit = (rate: string, basis: string): RecipientTax => ({
    withholding: [{ kind: 'profit_tax', rate, amount: pct(r.gross, rate) }],
    basis: [basis],
  });
  if (r.residence !== 'RU') return profit('15', 'НК РФ ст. 284 п. 3 пп. 3');
  if (r.heldHalf365) return profit('0', 'НК РФ ст. 284 п. 3 пп. 1');
  return profit('13', 'НК РФ ст. 284 п. 3 пп. 2');
}

export function frWithholding(r: { individual: boolean; residence: string; gross: number; year: number }): RecipientTax {
  const w = (kind: Withholding['kind'], rate: string): Withholding => ({ kind, rate, amount: pct(r.gross, rate) });
  if (r.individual) {
    if (r.residence === 'FR') {
      return {
        withholding: [w('pfnl', '12.8'), w('social', r.year >= 2026 ? '18.6' : '17.2')],
        basis: ['CGI art. 117 quater', 'CSS art. L136-8'],
      };
    }
    return { withholding: [w('wht', '12.8')], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
  }
  if (r.residence === 'FR') return { withholding: [], basis: ['CGI art. 119 bis 2'] };
  return { withholding: [w('wht', '25')], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
}

/**
 * True iff on every day from date − 365 days to date (inclusive) the sum of percents of
 * owner→payer edges active that day (from ≤ d ≤ to|∞) is ≥ 50. Only breakpoint days are checked.
 */
export function heldAtLeast50(edges: { from: string; to: string | null; percent: string }[], date: string): boolean {
  const start = addDays(date, -365);
  const days = new Set<string>([start]);
  for (const e of edges) {
    if (e.from > start && e.from <= date) days.add(e.from);
    if (e.to !== null) {
      const after = addDays(e.to, 1);
      if (after > start && after <= date) days.add(after);
    }
  }
  const half = frac(50);
  for (const d of days) {
    let sum = ZERO;
    for (const e of edges) {
      if (e.from <= d && (e.to === null || d <= e.to)) sum = add(sum, parseDecimal(e.percent));
    }
    if (cmp(sum, half) < 0) return false;
  }
  return true;
}

/** Exact sum of decimal percents, formatted like ENTITIES.md ("25.5", "100"). */
export function sumPercents(ps: string[]): string {
  let sum = ZERO;
  for (const p of ps) sum = add(sum, parseDecimal(p));
  return formatDecimal(sum);
}

function formatDecimal(f: Frac): string {
  let scale = 1n;
  let digits = 0;
  // Sums of finite decimals terminate; cap defensively.
  while ((f.n * scale) % f.d !== 0n && digits < 18) {
    scale *= 10n;
    digits++;
  }
  const v = roundHalfAway(mul(f, frac(scale)));
  const neg = v < 0n;
  const a = neg ? -v : v;
  const ip = a / scale;
  const fp = digits > 0 ? '.' + (a % scale).toString().padStart(digits, '0') : '';
  return (neg ? '-' : '') + ip.toString() + fp;
}

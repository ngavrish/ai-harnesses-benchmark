/** Money helpers: all amounts are integers in minor units (cents). */

export function formatAmount(amount: number): string {
  const n = Math.round(amount);
  const neg = n < 0;
  const abs = Math.abs(n);
  const units = Math.floor(abs / 100);
  const cents = abs % 100;
  return `${neg ? '-' : ''}${units}.${cents.toString().padStart(2, '0')}`;
}

const AMOUNT_RE = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parse a decimal amount ("12", "12.5", "-3.10") into cents.
 * Returns null on invalid input (format, >2 decimals, minus when not allowed).
 */
export function parseAmount(input: string, allowNegative = false): number | null {
  const s = input.trim();
  const m = AMOUNT_RE.exec(s);
  if (!m) return null;
  if (m[1] && !allowNegative) return null;
  const units = Number(m[2]);
  const frac = m[3] ? Number(m[3].padEnd(2, '0')) : 0;
  const value = units * 100 + frac;
  if (!Number.isSafeInteger(value)) return null;
  if (value === 0) return 0;
  return m[1] ? -value : value;
}

/** Parse a positive integer string (e.g. euros, counts). */
export function parseIntStrict(input: string, min = 0): number | null {
  const s = input.trim();
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < min) return null;
  return n;
}

const SCALE = 1_000_000n;

/** Parse a decimal rate string (≤ 6 decimals) to a BigInt scaled by 1e6. */
export function parseRate(rate: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(rate.trim());
  if (!m) return null;
  return BigInt(m[1]) * SCALE + BigInt((m[2] ?? '').padEnd(6, '0'));
}

/** Divide with rounding half away from zero. */
export function divRound(num: bigint, den: bigint): bigint {
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const neg = num < 0n;
  const a = neg ? -num : num;
  const q = a / den;
  const r = a % den;
  const res = r * 2n >= den ? q + 1n : q;
  return neg ? -res : res;
}

/** round(amount × rate) computed exactly, half away from zero. */
export function convert(amount: number, rate: string): number {
  const r = parseRate(rate);
  if (r === null) throw new Error(`bad rate ${rate}`);
  return Number(divRound(BigInt(amount) * r, SCALE));
}

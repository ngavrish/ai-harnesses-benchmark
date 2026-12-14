/** Tiny exact BigInt fraction helper (private to calendar/legal/accounting libs). */
export interface Frac {
  n: bigint;
  d: bigint; // always > 0, reduced
}

function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function frac(n: bigint | number, d: bigint | number = 1n): Frac {
  let nn = BigInt(n);
  let dd = BigInt(d);
  if (dd === 0n) throw new RangeError('division by zero');
  if (dd < 0n) {
    nn = -nn;
    dd = -dd;
  }
  const g = gcd(nn, dd) || 1n;
  return { n: nn / g, d: dd / g };
}

export const ZERO: Frac = { n: 0n, d: 1n };
export const ONE: Frac = { n: 1n, d: 1n };

export const add = (a: Frac, b: Frac): Frac => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac): Frac => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac): Frac => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac): Frac => frac(a.n * b.d, a.d * b.n);
export const cmp = (a: Frac, b: Frac): number => {
  const l = a.n * b.d;
  const r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
};

/** Parse a non-negative/negative decimal string like "25.5" exactly. */
export function parseDecimal(s: string): Frac {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new RangeError(`bad decimal: ${s}`);
  const fracPart = m[3] ?? '';
  const n = BigInt(m[2] + fracPart) * (m[1] ? -1n : 1n);
  return frac(n, 10n ** BigInt(fracPart.length));
}

/** Round to integer, half away from zero. */
export function roundHalfAway(f: Frac): bigint {
  const neg = f.n < 0n;
  const a = neg ? -f.n : f.n;
  const q = (2n * a + f.d) / (2n * f.d);
  return neg ? -q : q;
}

/** Decimal string with exactly `digits` places, half away from zero. */
export function toFixed(f: Frac, digits: number): string {
  const scale = 10n ** BigInt(digits);
  const v = roundHalfAway(mul(f, frac(scale)));
  const neg = v < 0n;
  const a = neg ? -v : v;
  const ip = a / scale;
  const fp = (a % scale).toString().padStart(digits, '0');
  return (neg ? '-' : '') + ip.toString() + (digits > 0 ? '.' + fp : '');
}

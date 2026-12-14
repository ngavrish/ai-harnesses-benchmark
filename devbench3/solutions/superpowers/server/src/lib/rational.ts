/** Exact rational numbers on BigInt. Immutable; always normalized (den > 0, gcd = 1). */

export type RationalLike = Rational | bigint | number | string;
export type RoundMode = 'halfUp' | 'halfAwayFromZero' | 'floor';

function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function floorDiv(a: bigint, b: bigint): bigint {
  // b > 0
  const q = a / b;
  return a % b !== 0n && a < 0n ? q - 1n : q;
}

const DEC_RE = /^([+-])?(\d*)(?:\.(\d*))?$/;
const FRAC_RE = /^([+-]?\d+)\/(\d+)$/;

export class Rational {
  readonly num: bigint;
  readonly den: bigint;

  constructor(num: bigint, den: bigint = 1n) {
    if (den === 0n) throw new RangeError('Rational: division by zero');
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    const g = gcd(num, den);
    this.num = g > 1n ? num / g : num;
    this.den = g > 1n ? den / g : den;
  }

  static ZERO = new Rational(0n);
  static ONE = new Rational(1n);

  /** Accepts Rational, bigint, safe integer number, decimal string ("-12.50", ".5") or "a/b". */
  static of(v: RationalLike): Rational {
    if (v instanceof Rational) return v;
    if (typeof v === 'bigint') return new Rational(v);
    if (typeof v === 'number') {
      if (!Number.isSafeInteger(v)) throw new RangeError(`Rational: not a safe integer: ${v}`);
      return new Rational(BigInt(v));
    }
    const s = v.trim();
    const f = FRAC_RE.exec(s);
    if (f) return new Rational(BigInt(f[1]), BigInt(f[2]));
    const m = DEC_RE.exec(s);
    if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) {
      throw new RangeError(`Rational: bad number "${v}"`);
    }
    const frac = m[3] ?? '';
    let n = BigInt((m[2] || '0') + frac);
    if (m[1] === '-') n = -n;
    return new Rational(n, 10n ** BigInt(frac.length));
  }

  static min(a: Rational, b: Rational): Rational {
    return a.lte(b) ? a : b;
  }
  static max(a: Rational, b: Rational): Rational {
    return a.gte(b) ? a : b;
  }

  add(o: RationalLike): Rational {
    const b = Rational.of(o);
    return new Rational(this.num * b.den + b.num * this.den, this.den * b.den);
  }
  sub(o: RationalLike): Rational {
    const b = Rational.of(o);
    return new Rational(this.num * b.den - b.num * this.den, this.den * b.den);
  }
  mul(o: RationalLike): Rational {
    const b = Rational.of(o);
    return new Rational(this.num * b.num, this.den * b.den);
  }
  div(o: RationalLike): Rational {
    const b = Rational.of(o);
    if (b.num === 0n) throw new RangeError('Rational: division by zero');
    return new Rational(this.num * b.den, this.den * b.num);
  }
  /** Integer power (negative allowed for non-zero). */
  pow(e: number): Rational {
    if (!Number.isInteger(e)) throw new RangeError('Rational.pow: integer exponent required');
    if (e < 0) return Rational.ONE.div(this.pow(-e));
    const E = BigInt(e);
    return new Rational(this.num ** E, this.den ** E);
  }
  neg(): Rational {
    return new Rational(-this.num, this.den);
  }
  abs(): Rational {
    return this.num < 0n ? this.neg() : this;
  }

  cmp(o: RationalLike): -1 | 0 | 1 {
    const b = Rational.of(o);
    const l = this.num * b.den;
    const r = b.num * this.den;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  eq(o: RationalLike): boolean {
    return this.cmp(o) === 0;
  }
  lt(o: RationalLike): boolean {
    return this.cmp(o) < 0;
  }
  lte(o: RationalLike): boolean {
    return this.cmp(o) <= 0;
  }
  gt(o: RationalLike): boolean {
    return this.cmp(o) > 0;
  }
  gte(o: RationalLike): boolean {
    return this.cmp(o) >= 0;
  }
  sign(): -1 | 0 | 1 {
    return this.num < 0n ? -1 : this.num > 0n ? 1 : 0;
  }
  isZero(): boolean {
    return this.num === 0n;
  }

  floor(): bigint {
    return floorDiv(this.num, this.den);
  }
  ceil(): bigint {
    return -floorDiv(-this.num, this.den);
  }
  /** Round to integer; .5 goes toward +infinity. */
  roundHalfUp(): bigint {
    return floorDiv(2n * this.num + this.den, 2n * this.den);
  }
  /** Round to integer; .5 goes away from zero. */
  roundHalfAwayFromZero(): bigint {
    return this.num < 0n ? -this.neg().roundHalfUp() : this.roundHalfUp();
  }
  round(mode: RoundMode): bigint {
    if (mode === 'floor') return this.floor();
    return mode === 'halfUp' ? this.roundHalfUp() : this.roundHalfAwayFromZero();
  }

  /** Exact decimal string with `digits` fraction digits. Negative zero renders as "0.000". */
  toFixed(digits: number, mode: RoundMode = 'halfAwayFromZero'): string {
    const scale = 10n ** BigInt(digits);
    const n = this.mul(scale).round(mode);
    const neg = n < 0n;
    const abs = (neg ? -n : n).toString().padStart(digits + 1, '0');
    const intPart = abs.slice(0, abs.length - digits);
    const fracPart = abs.slice(abs.length - digits);
    return (neg ? '-' : '') + intPart + (digits > 0 ? '.' + fracPart : '');
  }

  /** Exact integer as number (throws if not an integer). */
  toInt(): number {
    if (this.den !== 1n) throw new RangeError('Rational.toInt: not an integer');
    return Number(this.num);
  }
  toNumber(): number {
    return Number(this.num) / Number(this.den);
  }
  toString(): string {
    return this.den === 1n ? this.num.toString() : `${this.num}/${this.den}`;
  }
}

/** Shorthand for Rational.of. */
export function Q(v: RationalLike): Rational {
  return Rational.of(v);
}

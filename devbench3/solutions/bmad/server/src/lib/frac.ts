/** Exact rational arithmetic on BigInt. */
function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

export class Frac {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error('division by zero');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }
  static of(v: number | bigint | string | Frac): Frac {
    if (v instanceof Frac) return v;
    if (typeof v === 'bigint') return new Frac(v);
    if (typeof v === 'number') {
      if (Number.isInteger(v)) return new Frac(BigInt(v));
      return Frac.parse(String(v));
    }
    return Frac.parse(v);
  }
  /** parse decimal string like "-12.345" */
  static parse(s: string): Frac {
    const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s.trim());
    if (!m) throw new Error('bad decimal ' + s);
    const frac = m[3] ?? '';
    const n = BigInt(m[2] + frac) * (m[1] ? -1n : 1n);
    return new Frac(n, 10n ** BigInt(frac.length));
  }
  add(o: Frac | number | bigint): Frac {
    const b = Frac.of(o);
    return new Frac(this.n * b.d + b.n * this.d, this.d * b.d);
  }
  sub(o: Frac | number | bigint): Frac {
    const b = Frac.of(o);
    return new Frac(this.n * b.d - b.n * this.d, this.d * b.d);
  }
  mul(o: Frac | number | bigint): Frac {
    const b = Frac.of(o);
    return new Frac(this.n * b.n, this.d * b.d);
  }
  div(o: Frac | number | bigint): Frac {
    const b = Frac.of(o);
    return new Frac(this.n * b.d, this.d * b.n);
  }
  pow(k: number): Frac {
    return new Frac(this.n ** BigInt(k), this.d ** BigInt(k));
  }
  neg(): Frac {
    return new Frac(-this.n, this.d);
  }
  cmp(o: Frac | number | bigint): number {
    const b = Frac.of(o);
    const l = this.n * b.d, r = b.n * this.d;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  isZero(): boolean {
    return this.n === 0n;
  }
  sign(): number {
    return this.n < 0n ? -1 : this.n > 0n ? 1 : 0;
  }
  floor(): bigint {
    const q = this.n / this.d;
    return this.n < 0n && q * this.d !== this.n ? q - 1n : q;
  }
  /** round half away from zero */
  roundHalfAway(): bigint {
    const abs = this.n < 0n ? -this.n : this.n;
    const q = (2n * abs + this.d) / (2n * this.d);
    return this.n < 0n ? -q : q;
  }
  /** round half up (towards +inf) */
  roundHalfUp(): bigint {
    return new Frac(2n * this.n + this.d, 2n * this.d).floor();
  }
  toNumber(): number {
    return Number(this.n) / Number(this.d);
  }
  /** fixed decimal string with `digits` decimals */
  toFixed(digits: number, mode: 'away' | 'up' = 'away'): string {
    const scaled = this.mul(10n ** BigInt(digits));
    const r = mode === 'away' ? scaled.roundHalfAway() : scaled.roundHalfUp();
    const neg = r < 0n;
    let s = (neg ? -r : r).toString();
    if (digits > 0) {
      s = s.padStart(digits + 1, '0');
      s = s.slice(0, s.length - digits) + '.' + s.slice(s.length - digits);
    }
    return (neg ? '-' : '') + s;
  }
}

export const ZERO = new Frac(0n);
export const ONE = new Frac(1n);

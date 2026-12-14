// Exact rational arithmetic on BigInt and rounding helpers.
export class Rat {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error('division by zero');
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n < 0n ? -n : n, d);
    this.n = g > 1n ? n / g : n;
    this.d = g > 1n ? d / g : d;
  }
  static of(x: number | bigint | string | Rat): Rat {
    if (x instanceof Rat) return x;
    if (typeof x === 'bigint') return new Rat(x);
    if (typeof x === 'number') {
      if (Number.isInteger(x)) return new Rat(BigInt(x));
      return Rat.parse(String(x));
    }
    return Rat.parse(x);
  }
  static parse(s: string): Rat {
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s.trim());
    if (!m) throw new Error('bad decimal ' + s);
    const frac = m[3] ?? '';
    const n = BigInt(m[2] + frac) * (m[1] ? -1n : 1n);
    return new Rat(n, 10n ** BigInt(frac.length));
  }
  add(o: Rat | number | bigint): Rat {
    const r = Rat.of(o);
    return new Rat(this.n * r.d + r.n * this.d, this.d * r.d);
  }
  sub(o: Rat | number | bigint): Rat {
    const r = Rat.of(o);
    return new Rat(this.n * r.d - r.n * this.d, this.d * r.d);
  }
  mul(o: Rat | number | bigint): Rat {
    const r = Rat.of(o);
    return new Rat(this.n * r.n, this.d * r.d);
  }
  div(o: Rat | number | bigint): Rat {
    const r = Rat.of(o);
    return new Rat(this.n * r.d, this.d * r.n);
  }
  neg(): Rat {
    return new Rat(-this.n, this.d);
  }
  cmp(o: Rat | number | bigint): number {
    const r = Rat.of(o);
    const a = this.n * r.d;
    const b = r.n * this.d;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  isZero(): boolean {
    return this.n === 0n;
  }
  sign(): number {
    return this.n < 0n ? -1 : this.n > 0n ? 1 : 0;
  }
  pow(k: number): Rat {
    let r = new Rat(1n);
    for (let i = 0; i < k; i++) r = r.mul(this);
    return r;
  }
  /** round half away from zero */
  roundHalfAway(): bigint {
    return divRoundHalfAway(this.n, this.d);
  }
  /** round half up (towards +inf) */
  roundHalfUp(): bigint {
    return floorDiv(2n * this.n + this.d, 2n * this.d);
  }
  floor(): bigint {
    return floorDiv(this.n, this.d);
  }
  toNumber(): number {
    return Number(this.n) / Number(this.d);
  }
  /** decimal string with exactly `places` digits, half away from zero */
  toFixed(places: number, mode: 'away' | 'up' = 'away'): string {
    const scaled = this.mul(10n ** BigInt(places));
    const v = mode === 'away' ? scaled.roundHalfAway() : scaled.roundHalfUp();
    return fixed(v, places);
  }
}

export function fixed(v: bigint, places: number): string {
  const neg = v < 0n;
  let s = (neg ? -v : v).toString();
  if (places === 0) return (neg ? '-' : '') + s;
  while (s.length <= places) s = '0' + s;
  return (neg ? '-' : '') + s.slice(0, s.length - places) + '.' + s.slice(s.length - places);
}

export function gcd(a: bigint, b: bigint): bigint {
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a === 0n ? 1n : a;
}

export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  if ((a % b !== 0n) && ((a < 0n) !== (b < 0n))) return q - 1n;
  return q;
}

export function divRoundHalfAway(n: bigint, d: bigint): bigint {
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const neg = n < 0n;
  const a = neg ? -n : n;
  const q = (2n * a + d) / (2n * d);
  return neg ? -q : q;
}

/** amount (int minor units) × rate (micro units, rate*1e6) rounded half away from zero */
export function convert(amount: number, rateMicro: number): number {
  if (rateMicro === 1_000_000) return amount;
  const p = amount * rateMicro;
  if (Number.isSafeInteger(p)) {
    const a = Math.abs(p);
    const q = Math.floor(a / 1_000_000);
    const r = a - q * 1_000_000;
    const v = r * 2 >= 1_000_000 ? q + 1 : q;
    return p < 0 ? -v : v;
  }
  return Number(divRoundHalfAway(BigInt(amount) * BigInt(rateMicro), 1_000_000n));
}

/** parse decimal money string like "12.50" / "-3" into minor units; null if invalid */
export function parseMoney(s: string, maxPlaces = 2): number | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const frac = m[3] ?? '';
  if (m[3] !== undefined && frac.length === 0) return null;
  if (frac.length > maxPlaces) return null;
  const v = Number(m[2]) * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(v)) return null;
  return m[1] ? -v : v;
}

export function roundHalfAwayNum(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

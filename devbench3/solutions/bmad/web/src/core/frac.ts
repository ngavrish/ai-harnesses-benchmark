import { divRound } from './money';

/** Exact non-negative/negative rational with BigInt parts. */
export class Frac {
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
  static parse(s: string): Frac | null {
    const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s.trim());
    if (!m) return null;
    const frac = m[3] ?? '';
    const n = BigInt(m[2] + frac) * (m[1] ? -1n : 1n);
    return new Frac(n, 10n ** BigInt(frac.length));
  }
  add(o: Frac): Frac {
    return new Frac(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  mul(o: Frac): Frac {
    return new Frac(this.n * o.n, this.d * o.d);
  }
  div(o: Frac): Frac {
    return new Frac(this.n * o.d, this.d * o.n);
  }
  isZero(): boolean {
    return this.n === 0n;
  }
  /** Decimal string with exactly `digits` decimals, half away from zero. */
  toFixed(digits: number): string {
    const scale = 10n ** BigInt(digits);
    const v = divRound(this.n * scale, this.d);
    const neg = v < 0n;
    const abs = (neg ? -v : v).toString().padStart(digits + 1, '0');
    const int = abs.slice(0, abs.length - digits);
    const dec = abs.slice(abs.length - digits);
    return `${neg ? '-' : ''}${int}${digits > 0 ? `.${dec}` : ''}`;
  }
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

export interface OwnerEdge {
  ownerId: string;
  ownedId: string;
  percent: string;
}

/** Effective percent (0..100 scale) that `rootId` holds in every entity, over all paths. */
export function effectivePercents(rootId: string, edges: OwnerEdge[]): Map<string, Frac> {
  const out = new Map<string, Frac>();
  const hundred = new Frac(100n);
  const walk = (id: string, share: Frac, depth: number) => {
    if (depth > 64) return;
    for (const e of edges) {
      if (e.ownerId !== id) continue;
      const p = Frac.parse(e.percent);
      if (!p) continue;
      const s = share.mul(p).div(hundred);
      out.set(e.ownedId, (out.get(e.ownedId) ?? new Frac(0n)).add(s));
      walk(e.ownedId, s, depth + 1);
    }
  };
  walk(rootId, hundred, 0);
  return out;
}

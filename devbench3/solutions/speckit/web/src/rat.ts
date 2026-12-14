/** Tiny exact rational arithmetic on BigInt. */
export interface Rat {
  n: bigint;
  d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}

export function rat(n: bigint, d = 1n): Rat {
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

export function parseDecimal(s: string): Rat | null {
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) return null;
  const frac = m[3] ?? '';
  const n = BigInt(m[2] + frac) * (m[1] ? -1n : 1n);
  return rat(n, 10n ** BigInt(frac.length));
}

export const add = (a: Rat, b: Rat): Rat => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const mul = (a: Rat, b: Rat): Rat => rat(a.n * b.n, a.d * b.d);
export const div = (a: Rat, b: Rat): Rat => rat(a.n * b.d, a.d * b.n);

/** Format with exactly `digits` decimals, half away from zero. */
export function formatRat(r: Rat, digits: number): string {
  const scale = 10n ** BigInt(digits);
  const neg = r.n < 0n;
  const abs = neg ? -r.n : r.n;
  let q = (abs * scale) / r.d;
  const rem = (abs * scale) % r.d;
  if (rem * 2n >= r.d) q += 1n;
  const s = q.toString().padStart(digits + 1, '0');
  const out = digits ? `${s.slice(0, s.length - digits)}.${s.slice(s.length - digits)}` : s;
  return neg && q !== 0n ? `-${out}` : out;
}

export interface OwnerEdge {
  ownerId: string;
  ownedId: string;
  percent: string;
}

/** Effective percent of `root` in every entity it holds (directly or indirectly); root itself = 100. */
export function effectivePercents(root: string, edges: OwnerEdge[]): Record<string, Rat> {
  const byOwner = new Map<string, OwnerEdge[]>();
  for (const e of edges) {
    const l = byOwner.get(e.ownerId) ?? [];
    l.push(e);
    byOwner.set(e.ownerId, l);
  }
  const res: Record<string, Rat> = {};
  const hundred = rat(100n);
  const walk = (id: string, share: Rat, depth: number) => {
    if (depth > 64) return;
    for (const e of byOwner.get(id) ?? []) {
      const p = parseDecimal(e.percent);
      if (!p) continue;
      const contrib = div(mul(share, p), hundred);
      res[e.ownedId] = res[e.ownedId] ? add(res[e.ownedId], contrib) : contrib;
      walk(e.ownedId, contrib, depth + 1);
    }
  };
  walk(root, hundred, 0);
  res[root] = hundred;
  return res;
}

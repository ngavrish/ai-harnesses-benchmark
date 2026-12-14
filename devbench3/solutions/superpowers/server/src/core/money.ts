/** Money helpers. All amounts are integer minor units (cents). Rates are integer micro-units (rate × 1e6). */

const RATE_RE = /^\d{1,12}(\.\d{1,6})?$/;
const CENTS_RE = /^(-)?(\d{1,15})(?:\.(\d{1,2}))?$/;

/** Parses a rate decimal string ("0.92") into micro units (920000). Returns null when invalid or <= 0. */
export function parseRate(s: unknown): number | null {
  if (typeof s !== 'string' || !RATE_RE.test(s)) return null;
  const [i, f = ''] = s.split('.');
  const micro = BigInt(i) * 1000000n + BigInt((f + '000000').slice(0, 6));
  if (micro <= 0n || micro > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(micro);
}

/** micro units → "0.920000" (exactly 6 decimals). */
export function formatRate(micro: number | bigint): string {
  const m = BigInt(micro);
  const i = m / 1000000n;
  const f = (m % 1000000n).toString().padStart(6, '0');
  return `${i}.${f}`;
}

/** Divides n by d (d > 0) rounding half away from zero. */
export function divRoundHalfAway(n: bigint, d: bigint): bigint {
  const neg = n < 0n;
  const a = neg ? -n : n;
  const r = (a * 2n + d) / (2n * d);
  return neg ? -r : r;
}

/** round(amount × rate), exact, half away from zero. rateMicro = rate × 1e6. */
export function convert(amount: number, rateMicro: number | bigint): number {
  if (rateMicro === 1000000 || rateMicro === 1000000n) return amount;
  const p = amount * Number(rateMicro);
  if (Math.abs(p) <= 4e15) {
    // product is exact (< 2^53); floor((a + 500000) / 1e6) of exact integers is exact
    const a = Math.abs(p);
    const r = Math.floor((a + 500000) / 1000000);
    return p < 0 ? -r : r;
  }
  return Number(divRoundHalfAway(BigInt(amount) * BigInt(rateMicro), 1000000n));
}

/** Decimal string with optional '-', ≤ 2 decimals → cents. Returns null if invalid. */
export function parseCents(s: string): number | null {
  const m = CENTS_RE.exec(s);
  if (!m) return null;
  const v = Number(m[2]) * 100 + Number(((m[3] ?? '') + '00').slice(0, 2));
  if (!Number.isSafeInteger(v)) return null;
  return m[1] ? -v : v;
}

/** cents → "-1234.50" */
export function formatCents(c: number): string {
  const neg = c < 0;
  const a = Math.abs(c);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

export function isMoney(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v);
}

/** Money helpers: amounts are integers in minor units (cents). */

const MONEY_RE = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Parse a decimal string (`12`, `12.5`, `12.50`, `-3`) into minor units. Returns null if invalid. */
export function parseMoney(input: string, allowNegative = false): number | null {
  const s = input.trim();
  const m = MONEY_RE.exec(s);
  if (!m) return null;
  if (m[1] && !allowNegative) return null;
  const frac = (m[3] ?? '').padEnd(2, '0');
  const v = Number(m[2]) * 100 + Number(frac);
  if (!Number.isSafeInteger(v)) return null;
  return m[1] ? -v : v;
}

/** Format minor units as `-1234.50`. */
export function formatMoney(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const neg = v < 0;
  const abs = Math.abs(Math.trunc(v));
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/** Parse a decimal rate string into [numerator, denominator] BigInts. */
export function parseRate(rate: string): [bigint, bigint] | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rate.trim());
  if (!m) return null;
  const frac = m[2] ?? '';
  return [BigInt(m[1] + frac), 10n ** BigInt(frac.length)];
}

/** round(amount × rate) exactly, half away from zero. */
export function convertAmount(amount: number, rate: string): number | null {
  const r = parseRate(rate);
  if (!r) return null;
  const [num, den] = r;
  const prod = BigInt(amount) * num;
  const neg = prod < 0n;
  const abs = neg ? -prod : prod;
  let q = abs / den;
  const rem = abs % den;
  if (rem * 2n >= den) q += 1n;
  const res = Number(q);
  return neg ? -res : res;
}

/** Parse a non-negative integer string. */
export function parseIntStrict(input: string): number | null {
  const s = input.trim();
  if (!/^-?\d+$/.test(s)) return null;
  const v = Number(s);
  return Number.isSafeInteger(v) ? v : null;
}

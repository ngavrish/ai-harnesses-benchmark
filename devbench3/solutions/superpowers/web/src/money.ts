/** Parse a user-entered decimal amount (≤ 2 decimals) into integer cents. Returns null if invalid. */
export function parseAmount(input: string, opts: { allowNegative?: boolean; allowEmpty?: boolean } = {}): number | null {
  const s = input.trim();
  if (s === '') return opts.allowEmpty ? 0 : null;
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  if (m[1] && !opts.allowNegative) return null;
  const whole = BigInt(m[2]);
  const frac = BigInt((m[3] ?? '').padEnd(2, '0'));
  let cents = whole * 100n + frac;
  if (m[1]) cents = -cents;
  const n = Number(cents);
  if (!Number.isSafeInteger(n)) return null;
  return n === 0 ? 0 : n;
}

/** Format integer cents as `-1234.50`. */
export function formatMoney(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '';
  const neg = cents < 0;
  const abs = BigInt(Math.abs(Math.trunc(cents)));
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${whole.toString()}.${frac}`;
}

/** Integer division with rounding half away from zero. */
export function divRoundHalfAway(num: bigint, den: bigint): bigint {
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const neg = num < 0n;
  const a = neg ? -num : num;
  let q = a / den;
  const r = a % den;
  if (r * 2n >= den) q += 1n;
  return neg ? -q : q;
}

/** Convert amount by decimal rate string: round(amount × rate), exact, half away from zero. */
export function convert(amount: number, rate: string): number {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(rate.trim());
  if (!m) throw new Error('bad rate');
  const fracStr = m[2] ?? '';
  const scale = 10n ** BigInt(fracStr.length);
  const r = BigInt(m[1]) * scale + BigInt(fracStr === '' ? '0' : fracStr);
  return Number(divRoundHalfAway(BigInt(amount) * r, scale));
}

export function todayStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function monthStr(d: Date = new Date()): string {
  return todayStr(d).slice(0, 7);
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const pm = m === 1 ? 12 : m - 1;
  const py = m === 1 ? y - 1 : y;
  return `${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}`;
}

import { ApiError } from './errors.js';

/** rate string (<= 6 decimals) -> micro units bigint */
export function rateMicro(rate: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(rate);
  if (!m) throw new Error('bad rate');
  return BigInt(m[1]) * 1000000n + BigInt((m[2] ?? '').padEnd(6, '0'));
}

export function formatRate(micro: bigint): string {
  const s = micro.toString().padStart(7, '0');
  return s.slice(0, s.length - 6) + '.' + s.slice(s.length - 6);
}

/** round(amount * rate) half away from zero */
export function convertMicro(amount: number, micro: bigint): number {
  if (micro === 1000000n) return amount;
  const p = BigInt(amount) * micro;
  const neg = p < 0n;
  const abs = neg ? -p : p;
  let q = abs / 1000000n;
  if ((abs % 1000000n) * 2n >= 1000000n) q += 1n;
  return Number(neg ? -q : q);
}

export function roundDivHalfAway(n: bigint, d: bigint): bigint {
  const neg = (n < 0n) !== (d < 0n);
  const an = n < 0n ? -n : n, ad = d < 0n ? -d : d;
  let q = an / ad;
  if ((an % ad) * 2n >= ad) q += 1n;
  return neg ? -q : q;
}

export function rateMissing(currency: string, date: string): never {
  throw new ApiError('RATE_MISSING', `no rate for ${currency} on ${date}`, { currency, date });
}

/** Rate lookup helper over a sorted list of [date, micro] per currency. */
export class RateTable {
  private byCur = new Map<string, { dates: string[]; micros: bigint[] }>();
  constructor(readonly base: string, rows: { currency: string; date: string; rate: string }[]) {
    const tmp = new Map<string, { date: string; micro: bigint }[]>();
    for (const r of rows) {
      let l = tmp.get(r.currency);
      if (!l) tmp.set(r.currency, (l = []));
      l.push({ date: r.date, micro: rateMicro(r.rate) });
    }
    for (const [c, l] of tmp) {
      l.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      this.byCur.set(c, { dates: l.map((x) => x.date), micros: l.map((x) => x.micro) });
    }
  }
  /** micro rate or null if missing */
  get(currency: string, date: string): bigint | null {
    if (currency === this.base) return 1000000n;
    const e = this.byCur.get(currency);
    if (!e) return null;
    let lo = 0, hi = e.dates.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (e.dates[mid] <= date) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans < 0 ? null : e.micros[ans];
  }
}

/** Collects missing rate (earliest date, then currency) */
export class MissingRate {
  date: string | null = null;
  currency: string | null = null;
  note(currency: string, date: string): void {
    if (this.date === null || date < this.date || (date === this.date && currency < (this.currency as string))) {
      this.date = date;
      this.currency = currency;
    }
  }
  throwIf(): void {
    if (this.date !== null) rateMissing(this.currency as string, this.date);
  }
}

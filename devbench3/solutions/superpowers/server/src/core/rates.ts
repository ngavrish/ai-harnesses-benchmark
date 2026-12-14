import { type Db, q } from '../db.js';
import { ApiError } from '../errors.js';
import { convert } from './money.js';

/** In-memory view of a household's rates with RATE_MISSING bookkeeping (earliest date, then currency). */
export class RateBook {
  private byCur = new Map<string, Array<{ date: string; rate: number }>>();
  missing: { date: string; currency: string } | null = null;
  constructor(
    db: Db,
    hid: string,
    public base: string,
  ) {
    const rows = q(db, 'SELECT currency, date, rate FROM rates WHERE hid = ? ORDER BY currency, date').all(hid) as Array<{
      currency: string;
      date: string;
      rate: number;
    }>;
    for (const r of rows) {
      let a = this.byCur.get(r.currency);
      if (!a) this.byCur.set(r.currency, (a = []));
      a.push({ date: r.date, rate: r.rate });
    }
  }
  /** micro rate for currency on date (greatest date ≤ D), 1e6 for base, null if missing. */
  rate(currency: string, date: string): number | null {
    if (currency === this.base) return 1000000;
    const a = this.byCur.get(currency);
    if (!a || a.length === 0 || a[0].date > date) return null;
    let lo = 0;
    let hi = a.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (a[mid].date <= date) lo = mid;
      else hi = mid - 1;
    }
    return a[lo].rate;
  }
  noteMissing(currency: string, date: string): void {
    const m = this.missing;
    if (!m || date < m.date || (date === m.date && currency < m.currency)) this.missing = { date, currency };
  }
  /** Converts amount to base; records missing rate and returns 0 when absent. */
  toBase(amount: number, currency: string, date: string): number {
    if (currency === this.base) return amount;
    const r = this.rate(currency, date);
    if (r === null) {
      this.noteMissing(currency, date);
      return 0;
    }
    return convert(amount, r);
  }
  throwIfMissing(): void {
    if (this.missing) throw rateMissing(this.missing.currency, this.missing.date);
  }
  maxRate(): number {
    let m = 0;
    for (const a of this.byCur.values()) for (const r of a) if (r.rate > m) m = r.rate;
    return m;
  }
  /** Rate validity intervals [from, to) for a currency, ascending. */
  intervals(currency: string): Array<{ from: string; to: string; rate: number }> {
    const a = this.byCur.get(currency) ?? [];
    return a.map((r, i) => ({ from: r.date, to: i + 1 < a.length ? a[i + 1].date : '9999-12-31~', rate: r.rate }));
  }
  minDate(currency: string): string | null {
    const a = this.byCur.get(currency);
    return a && a.length ? a[0].date : null;
  }
}

export function rateMissing(currency: string, date: string): ApiError {
  return new ApiError('RATE_MISSING', `no rate for ${currency} on ${date}`, { currency, date });
}

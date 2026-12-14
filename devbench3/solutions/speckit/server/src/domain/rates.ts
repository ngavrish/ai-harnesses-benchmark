import { all } from '../core/db.js';
import { ApiError } from '../core/errors.js';

export const MICRO = 1_000_000;

export class RateTable {
  private m = new Map<string, { dates: string[]; micros: number[] }>();
  constructor(public base: string, rows: Array<{ currency: string; date: string; micro: number }>) {
    for (const r of rows) {
      let e = this.m.get(r.currency);
      if (!e) {
        e = { dates: [], micros: [] };
        this.m.set(r.currency, e);
      }
      e.dates.push(r.date);
      e.micros.push(r.micro);
    }
  }
  static load(hid: string, base: string): RateTable {
    return new RateTable(base, all('SELECT currency, date, micro FROM rates WHERE hid = ? ORDER BY currency, date', hid));
  }
  /** rate micro for currency on date, or null if missing */
  get(currency: string, date: string): number | null {
    if (currency === this.base) return MICRO;
    const e = this.m.get(currency);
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

/** collects missing (currency, date) pairs, reports earliest date then currency */
export class Missing {
  first: { currency: string; date: string } | null = null;
  add(currency: string, date: string): void {
    const f = this.first;
    if (!f || date < f.date || (date === f.date && currency < f.currency)) this.first = { currency, date };
  }
  throwIf(): void {
    if (this.first) throw new ApiError('RATE_MISSING', 'exchange rate missing', { currency: this.first.currency, date: this.first.date });
  }
}

export class MissingPrice {
  first: { symbol: string; date: string } | null = null;
  add(symbol: string, date: string): void {
    const f = this.first;
    if (!f || date < f.date || (date === f.date && symbol < f.symbol)) this.first = { symbol, date };
  }
  throwIf(): void {
    if (this.first) throw new ApiError('PRICE_MISSING', 'price missing', { symbol: this.first.symbol, date: this.first.date });
  }
}

export function parseRate(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(s);
  if (!m) return null;
  const v = Number(m[1]) * MICRO + Number(((m[2] ?? '') + '000000').slice(0, 6));
  if (!Number.isSafeInteger(v) || v <= 0) return null;
  return v;
}

export function formatRate(micro: number): string {
  const i = Math.floor(micro / MICRO);
  return `${i}.${String(micro % MICRO).padStart(6, '0')}`;
}

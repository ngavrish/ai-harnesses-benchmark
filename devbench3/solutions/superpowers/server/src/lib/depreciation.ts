/** Pure depreciation schedules (CHANGE.md §4): ru monthly, fr prorata temporis on a 360-day year. */
import { LibError } from './errors.js';
import { frac, roundHalfAway } from './frac.js';
import { daysInMonth, isValidDate } from './tz.js';

export interface Period {
  period: string;
  date: string;
  amount: number;
  cumulative: number;
  netBookValue: number;
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/** Cumulative depreciation bases c_1..c_K (c_K = N) per period, with period labels and dates. */
function bases(fw: 'ru' | 'fr', inServiceDate: string, n: number): { N: number; rows: { period: string; date: string; c: number }[] } {
  const [y, m, d] = inServiceDate.split('-').map(Number);
  const rows: { period: string; date: string; c: number }[] = [];
  if (fw === 'ru') {
    for (let k = 1; k <= n; k++) {
      const t = y * 12 + (m - 1) + k;
      const py = Math.floor(t / 12);
      const pm = (t % 12) + 1;
      rows.push({ period: `${pad(py, 4)}-${pad(pm)}`, date: `${pad(py, 4)}-${pad(pm)}-${pad(daysInMonth(py, pm))}`, c: k });
    }
    return { N: n, rows };
  }
  const N = 30 * n;
  const s = 30 * (m - 1) + Math.min(d, 30) - 1;
  let c = Math.min(360 - s, N);
  for (let py = y; ; py++) {
    rows.push({ period: pad(py, 4), date: `${pad(py, 4)}-12-31`, c });
    if (c >= N) break;
    c = Math.min(c + 360, N);
  }
  return { N, rows };
}

export function depreciationSchedule(fw: 'ru' | 'fr', cost: number, inServiceDate: string, usefulLifeMonths: number): Period[] {
  if (!Number.isSafeInteger(cost) || cost <= 0) throw new LibError('VALIDATION', 'cost must be an integer > 0');
  if (!Number.isInteger(usefulLifeMonths) || usefulLifeMonths < 1 || usefulLifeMonths > 1200) {
    throw new LibError('VALIDATION', 'usefulLifeMonths must be an integer 1–1200');
  }
  if (!isValidDate(inServiceDate)) throw new LibError('VALIDATION', 'inServiceDate must be a valid YYYY-MM-DD');
  const { N, rows } = bases(fw, inServiceDate, usefulLifeMonths);
  const C = BigInt(cost);
  const at = (c: number): number => Number(roundHalfAway(frac(C * BigInt(c), BigInt(N))));
  const out: Period[] = [];
  let prev = 0;
  for (const r of rows) {
    const cum = at(r.c);
    out.push({ period: r.period, date: r.date, amount: cum - prev, cumulative: cum, netBookValue: cost - cum });
    prev = cum;
  }
  return out;
}

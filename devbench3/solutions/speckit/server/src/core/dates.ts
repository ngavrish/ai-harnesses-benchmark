const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function isMonth(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = MONTH_RE.exec(s);
  if (!m) return false;
  const mo = +m[2];
  return mo >= 1 && mo <= 12;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

export function addMonthsToMonth(month: string, k: number): string {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + k;
  return `${String(Math.floor(idx / 12)).padStart(4, '0')}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function monthDiff(a: string, b: string): number {
  const [y1, m1] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  return (y2 * 12 + m2) - (y1 * 12 + m1);
}

export function prevMonth(month: string): string {
  return addMonthsToMonth(month, -1);
}

export function dateToDays(d: string): number {
  const [y, m, dd] = d.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, dd) / 86400000);
}

export function daysToDate(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

export function addDays(d: string, k: number): string {
  return daysToDate(dateToDays(d) + k);
}

/** add k months to date, clamping day to month length, using day `day` (default from d) */
export function addMonthsClamp(d: string, k: number, day?: number): string {
  const [y, m, dd] = d.split('-').map(Number);
  const target = addMonthsToMonth(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`, k);
  const [ty, tm] = target.split('-').map(Number);
  const dim = daysInMonth(ty, tm);
  const useDay = Math.min(day ?? dd, dim);
  return `${target}-${String(useDay).padStart(2, '0')}`;
}

/** ISO weekday 1..7 (Mon=1) */
export function isoWeekday(d: string): number {
  const wd = new Date(dateToDays(d) * 86400000).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export function isoWeek(d: string): string {
  const days = dateToDays(d);
  const wd = isoWeekday(d);
  const thursday = days - wd + 4;
  const th = daysToDate(thursday);
  const year = +th.slice(0, 4);
  const jan1 = dateToDays(`${th.slice(0, 4)}-01-01`);
  const week = Math.floor((thursday - jan1) / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** wall clock parts of instant t (ms) in tz */
export function wallParts(t: number, tz: string): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const parts = fmt(tz).formatToParts(new Date(t));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour') % 24, mi: get('minute'), s: get('second') };
}

export function tzOffset(t: number, tz: string): number {
  const p = wallParts(t, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(t / 1000) * 1000;
}

export function dateInTz(t: number, tz: string): string {
  const p = wallParts(t, tz);
  return `${String(p.y).padStart(4, '0')}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** local "YYYY-MM-DDTHH:MM" in tz → UTC ms. Gap → shifted forward; overlap → earlier instant. */
export function localToUtc(local: string, tz: string): number {
  const [dp, tp] = local.split('T');
  const [y, mo, d] = dp.split('-').map(Number);
  const [h, mi] = tp.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offA = tzOffset(guess - 36 * 3600000, tz);
  const offB = tzOffset(guess + 36 * 3600000, tz);
  const cands: number[] = [];
  for (const o of new Set([offA, offB, tzOffset(guess, tz)])) {
    const t = guess - o;
    if (tzOffset(t, tz) === o) cands.push(t);
  }
  if (cands.length) return Math.min(...cands);
  return guess - offA;
}

export function monthsRange(from: string, to: string): string[] {
  const out: string[] = [];
  const n = monthDiff(from, to);
  for (let i = 0; i <= n; i++) out.push(addMonthsToMonth(from, i));
  return out;
}

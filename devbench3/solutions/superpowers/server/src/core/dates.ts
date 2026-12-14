const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1 || mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function isMonth(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = MONTH_RE.exec(s);
  return !!m && Number(m[1]) >= 1 && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Days since 1970-01-01 for a YYYY-MM-DD. */
export function toDays(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  return Math.floor(t.getTime() / 86400000);
}

export function fromDays(days: number): string {
  const t = new Date(days * 86400000);
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function addDays(date: string, n: number): string {
  return fromDays(toDays(date) + n);
}

/** Adds n months to `date`, using `day` (default: day of `date`) clamped to the month's last day. */
export function addMonthsClamped(date: string, n: number, day?: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const dd = Math.min(day ?? d, daysInMonth(ny, nm));
  return `${pad(ny, 4)}-${pad(nm)}-${pad(dd)}`;
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(daysInMonth(y, m))}`;
}

export function addMonths(month: string, n: number): string {
  return addMonthsClamped(`${month}-01`, n).slice(0, 7);
}

export function prevMonth(month: string): string {
  return addMonths(month, -1);
}

/** Inclusive list of months from..to. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

export function monthDiff(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

/** ISO weekday 1 (Mon) … 7 (Sun). */
export function isoWeekday(date: string): number {
  const wd = new Date(toDays(date) * 86400000).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** ISO week "YYYY-Www". */
export function isoWeek(date: string): string {
  const days = toDays(date);
  const wd = isoWeekday(date);
  const thursday = days - wd + 4;
  const ty = Number(fromDays(thursday).slice(0, 4));
  const jan1 = toDays(`${pad(ty, 4)}-01-01`);
  const week = Math.floor((thursday - jan1) / 7) + 1;
  return `${pad(ty, 4)}-W${pad(week)}`;
}

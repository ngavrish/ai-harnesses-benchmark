/**
 * Time-zone helpers built on Intl (no dependencies).
 * Local date-times are strings "YYYY-MM-DDTHH:MM"; dates "YYYY-MM-DD".
 */

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      era: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** True when `tz` is an IANA zone known to Intl (exact case; aliases accepted). */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz === '' || tz.length > 64) return false;
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(tz)) return false;
  let resolved: string;
  try {
    resolved = new Intl.DateTimeFormat('en-US', { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return false;
  }
  // Intl matches case-insensitively; require the caller's spelling to match when it is the same zone.
  if (resolved.toLowerCase() === tz.toLowerCase()) return resolved === tz;
  if (tz === 'UTC' || tz === 'Etc/UTC') return true;
  // Alias (e.g. Europe/Kiev -> Europe/Kyiv): accept only if it is not merely a case variant of a known zone.
  const lower = tz.toLowerCase();
  const all = Intl.supportedValuesOf('timeZone');
  const exact = all.find((z) => z.toLowerCase() === lower);
  return exact === undefined || exact === tz;
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/** True for a real calendar date "YYYY-MM-DD". */
export function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = +m[1];
  const mo = +m[2];
  const d = +m[3];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

/** True for "YYYY-MM-DDTHH:MM" with a real date, HH 00–23, MM 00–59. */
export function isValidLocalDateTime(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(s);
  return !!m && isValidDate(m[1]) && +m[2] <= 23 && +m[3] <= 59;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Wall-clock milliseconds of a local "YYYY-MM-DDTHH:MM" interpreted as if UTC. */
function wallMs(local: string): number {
  const y = +local.slice(0, 4);
  const mo = +local.slice(5, 7);
  const d = +local.slice(8, 10);
  const h = +local.slice(11, 13);
  const mi = +local.slice(14, 16);
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d);
  t.setUTCHours(h, mi, 0, 0);
  return t.getTime();
}

/** Offset of `tz` from UTC at the instant `utcMs`, in minutes (may be fractional for LMT). */
export function tzOffsetMinutes(tz: string, utcMs: number): number {
  const parts = formatter(tz).formatToParts(new Date(utcMs));
  const get = (t: string): number => +(parts.find((p) => p.type === t)?.value ?? 0);
  let y = get('year');
  const era = parts.find((p) => p.type === 'era')?.value;
  if (era && /^B/i.test(era)) y = 1 - y;
  const t = new Date(0);
  t.setUTCFullYear(y, get('month') - 1, get('day'));
  t.setUTCHours(get('hour'), get('minute'), get('second'), 0);
  const whole = Math.floor(utcMs / 1000) * 1000;
  return (t.getTime() - whole) / 60000;
}

/**
 * Local "YYYY-MM-DDTHH:MM" in `tz` → UTC instant.
 * Nonexistent (spring-forward gap) → shifted forward by the gap (uses the pre-transition offset);
 * ambiguous (fall-back overlap) → the earlier of the two instants.
 */
export function localToUtc(tz: string, local: string): Date {
  const w = wallMs(local);
  const day = 86_400_000;
  const offs = new Set<number>([
    tzOffsetMinutes(tz, w - day),
    tzOffsetMinutes(tz, w),
    tzOffsetMinutes(tz, w + day),
  ]);
  const valid: number[] = [];
  for (const o of offs) {
    const t = w - o * 60000;
    if (tzOffsetMinutes(tz, t) === o) valid.push(t);
  }
  if (valid.length > 0) return new Date(Math.min(...valid));
  // Gap: interpret with the offset in effect before the transition (the smaller one around a forward jump).
  const before = tzOffsetMinutes(tz, w - day);
  const after = tzOffsetMinutes(tz, w + day);
  return new Date(w - Math.min(before, after) * 60000);
}

/** UTC instant → local "YYYY-MM-DDTHH:MM" in `tz`. */
export function utcToLocal(tz: string, instant: Date): string {
  const ms = instant.getTime() + tzOffsetMinutes(tz, instant.getTime()) * 60000;
  const t = new Date(ms);
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** Local calendar date "YYYY-MM-DD" in `tz` at instant `now`. */
export function todayIn(tz: string, now: Date): string {
  return utcToLocal(tz, now).slice(0, 10);
}

/** Day of week of a date "YYYY-MM-DD": 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: string): number {
  return new Date(wallMs(`${date}T00:00`)).getUTCDay();
}

/** Date "YYYY-MM-DD" plus `n` days. */
export function addDays(date: string, n: number): string {
  const t = new Date(wallMs(`${date}T00:00`) + n * 86_400_000);
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Strict ISO-8601 instant with `Z` or ±HH:MM offset → Date, else null. */
export function parseIsoInstant(s: unknown): Date | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(s);
  if (!m || !isValidDate(m[1]) || +m[2] > 23 || +m[3] > 59 || (m[4] !== undefined && +m[4] > 59)) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

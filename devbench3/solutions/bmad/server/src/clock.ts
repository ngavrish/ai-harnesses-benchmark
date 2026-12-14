import { db } from './db.js';

let offset = 0;
let enabled = false;
const listeners: (() => void)[] = [];

export function initClock(testClock: boolean): void {
  enabled = testClock;
  refreshClock();
}

export function testClockEnabled(): boolean {
  return enabled;
}

export function now(): number {
  return Date.now() + offset;
}

export function nowIso(): string {
  return new Date(now()).toISOString();
}

export function onClockJump(fn: () => void): void {
  listeners.push(fn);
}

export function refreshClock(): void {
  if (!enabled) {
    offset = 0;
    return;
  }
  const row = db().get<{ v: string }>("SELECT v FROM meta WHERE k = 'clock_offset'");
  const next = row ? Number(row.v) : 0;
  if (next !== offset) {
    const forward = next > offset;
    offset = next;
    if (forward) for (const l of listeners) l();
  }
}

export function setClock(iso: string | null): void {
  const off = iso === null ? 0 : Date.parse(iso) - Date.now();
  db().immediate(() => {
    db().run("INSERT INTO meta (k, v) VALUES ('clock_offset', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(off));
  });
  refreshClock();
}

/** YYYY-MM-DD of instant `ms` in IANA zone */
export function dateInZone(ms: number, tz: string): string {
  const f = fmtCache(tz);
  const parts = f.formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const fmts = new Map<string, Intl.DateTimeFormat>();
function fmtCache(tz: string): Intl.DateTimeFormat {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    fmts.set(tz, f);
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

export function todayIn(tz: string): string {
  return dateInZone(now(), tz);
}

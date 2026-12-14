/** CALENDAR.md: event validation, occurrences, feed and reminders (pure). */
import { LibError } from './errors.js';
import {
  addDays, daysInMonth, isValidDate, isValidLocalDateTime, isValidTimeZone, localToUtc, parseIsoInstant,
} from './tz.js';

export type EventKind = 'deadline' | 'meeting' | 'task';
export type Freq = 'weekly' | 'monthly' | 'yearly';

export interface Recurrence {
  freq: Freq;
  interval: number;
  until: string | null;
  count: number | null;
}

/** Writable fields of an `event` after normalization. */
export interface EventFields {
  title: string;
  kind: EventKind;
  start: string;
  timezone: string;
  durationMinutes: number;
  entityId: string | null;
  recurrence: Recurrence | null;
  reminders: number[];
}

/** Minimal event shape used by occurrence/feed/reminder functions. */
export interface CalEvent {
  id: string;
  title: string;
  kind: EventKind;
  start: string;
  timezone: string;
  durationMinutes: number;
  recurrence: Recurrence | null;
  reminders: number[];
  completed: number[];
}

const fail = (message: string, field?: string): never => {
  throw new LibError('VALIDATION', message, field ? { field } : undefined);
};

const cpLen = (s: string): number => [...s].length;
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

function normRecurrence(r: unknown, start: string): Recurrence | null {
  if (r === null || r === undefined) return null;
  if (typeof r !== 'object' || Array.isArray(r)) return fail('recurrence must be an object or null', 'recurrence');
  const o = r as Record<string, unknown>;
  if (o.freq !== 'weekly' && o.freq !== 'monthly' && o.freq !== 'yearly') return fail('recurrence.freq invalid', 'recurrence');
  const interval = o.interval === undefined ? 1 : o.interval;
  if (!isInt(interval) || interval < 1 || interval > 12) return fail('recurrence.interval must be 1..12', 'recurrence');
  const until = o.until ?? null;
  const count = o.count ?? null;
  if (until !== null && !isValidDate(until)) return fail('recurrence.until must be a date', 'recurrence');
  if (count !== null && (!isInt(count) || count < 1 || count > 500)) return fail('recurrence.count must be 1..500', 'recurrence');
  if (until !== null && count !== null) return fail('recurrence: until and count are exclusive', 'recurrence');
  if (until !== null && (until as string) < start.slice(0, 10)) return fail('recurrence.until before start', 'recurrence');
  return { freq: o.freq, interval, until: until as string | null, count: count as number | null };
}

/**
 * Validate and normalize event writable fields (full object: create, or merged current+patch for update).
 * Defaults: durationMinutes 0, entityId null, recurrence null, reminders [].
 * Throws LibError('VALIDATION', msg, {field}). Entity existence is the caller's job.
 */
export function normalizeEvent(input: unknown): EventFields {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return fail('body must be an object');
  const o = input as Record<string, unknown>;
  if (typeof o.title !== 'string' || cpLen(o.title) < 1 || cpLen(o.title) > 200) return fail('title must be 1..200 chars', 'title');
  if (o.kind !== 'deadline' && o.kind !== 'meeting' && o.kind !== 'task') return fail('kind invalid', 'kind');
  if (!isValidLocalDateTime(o.start)) return fail('start must be YYYY-MM-DDTHH:MM', 'start');
  if (!isValidTimeZone(o.timezone)) return fail('timezone invalid', 'timezone');
  const dur = o.durationMinutes === undefined ? 0 : o.durationMinutes;
  if (!isInt(dur) || dur < 0 || dur > 1440) return fail('durationMinutes must be 0..1440', 'durationMinutes');
  if (o.kind === 'deadline' && dur !== 0) return fail('deadline durationMinutes must be 0', 'durationMinutes');
  const entityId = o.entityId === undefined ? null : o.entityId;
  if (entityId !== null && (typeof entityId !== 'string' || entityId === '')) return fail('entityId must be string or null', 'entityId');
  const recurrence = normRecurrence(o.recurrence, o.start);
  const rem = o.reminders === undefined || o.reminders === null ? [] : o.reminders;
  if (!Array.isArray(rem) || rem.length > 5) return fail('reminders must be an array of at most 5', 'reminders');
  for (const m of rem) if (!isInt(m) || m < 0 || m > 43200) return fail('reminder must be integer 0..43200', 'reminders');
  if (new Set(rem).size !== rem.length) return fail('reminders must be distinct', 'reminders');
  const reminders = [...(rem as number[])].sort((a, b) => b - a);
  return {
    title: o.title, kind: o.kind, start: o.start, timezone: o.timezone, durationMinutes: dur,
    entityId: entityId as string | null, recurrence, reminders,
  };
}

/** Local date "YYYY-MM-DD" of repetition k (no count/until check). */
export function occurrenceDate(startDate: string, rec: Recurrence | null, k: number): string {
  if (!rec || k === 0) return startDate;
  const y = +startDate.slice(0, 4);
  const m = +startDate.slice(5, 7);
  const d = +startDate.slice(8, 10);
  const p2 = (n: number): string => String(n).padStart(2, '0');
  if (rec.freq === 'weekly') return addDays(startDate, 7 * rec.interval * k);
  if (rec.freq === 'monthly') {
    const idx = m - 1 + rec.interval * k;
    const ny = y + Math.floor(idx / 12);
    const nm = (idx % 12) + 1;
    return `${String(ny).padStart(4, '0')}-${p2(nm)}-${p2(Math.min(d, daysInMonth(ny, nm)))}`;
  }
  const ny = y + rec.interval * k;
  return `${String(ny).padStart(4, '0')}-${p2(m)}-${p2(Math.min(d, daysInMonth(ny, m)))}`;
}

/** Local start "YYYY-MM-DDTHH:MM" of occurrence k, or null if k is not an existing occurrence. */
export function occurrenceLocalStart(ev: Pick<CalEvent, 'start' | 'recurrence'>, k: number): string | null {
  if (!Number.isSafeInteger(k) || k < 0) return null;
  const rec = ev.recurrence;
  if (!rec) return k === 0 ? ev.start : null;
  if (rec.count !== null && k >= rec.count) return null;
  const date = occurrenceDate(ev.start.slice(0, 10), rec, k);
  if (rec.until !== null && date > rec.until) return null;
  return `${date}${ev.start.slice(10)}`;
}

/** True if `k` is an existing occurrence index of the event (for complete/reopen). */
export function isValidOccurrence(ev: Pick<CalEvent, 'start' | 'recurrence'>, k: unknown): k is number {
  return typeof k === 'number' && occurrenceLocalStart(ev, k) !== null;
}

/** Sorted-unique `completed` with k added / removed. */
export function withCompleted(completed: number[], k: number, done: boolean): number[] {
  const s = new Set(completed);
  if (done) s.add(k);
  else s.delete(k);
  return [...s].sort((a, b) => a - b);
}

export interface Occurrence {
  occurrence: number;
  localStart: string;
  startUtc: Date;
}

const DAY = 86_400_000;

/** All occurrences with startUtc in [fromMs, toMs), ascending. */
export function occurrencesBetween(
  ev: Pick<CalEvent, 'start' | 'recurrence' | 'timezone'>, fromMs: number, toMs: number,
): Occurrence[] {
  const out: Occurrence[] = [];
  const rec = ev.recurrence;
  let k = 0;
  if (rec) {
    const maxPeriod = (rec.freq === 'weekly' ? 7 : rec.freq === 'monthly' ? 31 : 366) * rec.interval * DAY;
    const first = localToUtc(ev.timezone, ev.start).getTime();
    k = Math.max(0, Math.floor((fromMs - first - 2 * DAY) / maxPeriod));
  }
  for (;; k++) {
    const ls = occurrenceLocalStart(ev, k);
    if (ls === null) break;
    const t = localToUtc(ev.timezone, ls);
    if (t.getTime() >= toMs) break;
    if (t.getTime() >= fromMs) out.push({ occurrence: k, localStart: ls, startUtc: t });
    if (!rec) break;
  }
  return out;
}

/** Validate `from`/`to` query (ISO UTC, from < to, ≤ 366 days) → Dates, else LibError VALIDATION. */
export function parseWindow(from: unknown, to: unknown): { from: Date; to: Date } {
  const f = parseIsoInstant(from);
  const t = parseIsoInstant(to);
  if (!f || !t) return fail('from/to must be ISO instants', !f ? 'from' : 'to');
  if (f.getTime() >= t.getTime()) return fail('from must be before to', 'from');
  if (t.getTime() - f.getTime() > 366 * DAY) return fail('window longer than 366 days', 'to');
  return { from: f, to: t };
}

export interface FeedBill {
  id: string;
  number: string | number;
  dueDate: string;
  status: string;
}

export interface FeedItem {
  source: 'event' | 'bill';
  id: string;
  title: string;
  kind: EventKind;
  occurrence: number;
  localStart: string;
  timezone: string;
  startUtc: string;
  endUtc: string;
  done: boolean;
}

/**
 * Calendar feed for [from, to). `events`/`bills` are in creation order (array index = creation rank).
 * Bills: only status pending/approved, local "<dueDate>T09:00" in `householdTimezone`.
 * Order: startUtc, event before bill, creation order, occurrence.
 */
export function buildFeed(args: {
  events: CalEvent[];
  bills: FeedBill[];
  householdTimezone: string;
  from: Date;
  to: Date;
}): FeedItem[] {
  const f = args.from.getTime();
  const t = args.to.getTime();
  const rows: { ms: number; src: number; ord: number; item: FeedItem }[] = [];
  args.events.forEach((ev, ord) => {
    const done = new Set(ev.completed ?? []);
    for (const o of occurrencesBetween(ev, f, t)) {
      rows.push({
        ms: o.startUtc.getTime(), src: 0, ord,
        item: {
          source: 'event', id: ev.id, title: ev.title, kind: ev.kind, occurrence: o.occurrence,
          localStart: o.localStart, timezone: ev.timezone, startUtc: o.startUtc.toISOString(),
          endUtc: new Date(o.startUtc.getTime() + ev.durationMinutes * 60000).toISOString(), done: done.has(o.occurrence),
        },
      });
    }
  });
  args.bills.forEach((b, ord) => {
    if (b.status !== 'pending' && b.status !== 'approved') return;
    const localStart = `${b.dueDate}T09:00`;
    const s = localToUtc(args.householdTimezone, localStart);
    if (s.getTime() < f || s.getTime() >= t) return;
    rows.push({
      ms: s.getTime(), src: 1, ord,
      item: {
        source: 'bill', id: b.id, title: `Bill ${b.number}`, kind: 'deadline', occurrence: 0, localStart,
        timezone: args.householdTimezone, startUtc: s.toISOString(), endUtc: s.toISOString(), done: false,
      },
    });
  });
  rows.sort((a, b) => a.ms - b.ms || a.src - b.src || a.ord - b.ord || a.item.occurrence - b.item.occurrence);
  return rows.map((r) => r.item);
}

export interface ReminderItem {
  eventId: string;
  occurrence: number;
  minutesBefore: number;
  fireAt: string;
}

/**
 * Reminders with fireAt = startUtc − minutesBefore in [from, to), non-completed occurrences only.
 * `events` in creation order. Order: fireAt, creation order, minutesBefore desc.
 */
export function listReminders(args: { events: CalEvent[]; from: Date; to: Date }): ReminderItem[] {
  const f = args.from.getTime();
  const t = args.to.getTime();
  const rows: { ms: number; ord: number; item: ReminderItem }[] = [];
  args.events.forEach((ev, ord) => {
    if (!ev.reminders || ev.reminders.length === 0) return;
    const maxBefore = Math.max(...ev.reminders) * 60000;
    const done = new Set(ev.completed ?? []);
    for (const o of occurrencesBetween(ev, f, t + maxBefore)) {
      if (done.has(o.occurrence)) continue;
      for (const m of ev.reminders) {
        const fire = o.startUtc.getTime() - m * 60000;
        if (fire < f || fire >= t) continue;
        rows.push({ ms: fire, ord, item: { eventId: ev.id, occurrence: o.occurrence, minutesBefore: m, fireAt: new Date(fire).toISOString() } });
      }
    }
  });
  rows.sort((a, b) => a.ms - b.ms || a.ord - b.ord || b.item.minutesBefore - a.item.minutesBefore);
  return rows.map((r) => r.item);
}

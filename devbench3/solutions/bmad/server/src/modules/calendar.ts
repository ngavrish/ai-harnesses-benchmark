/**
 * CALENDAR.md — events (synchronizable), recurrence, DST-correct local→UTC conversion, calendar feed and reminders.
 */
import { db } from '../db.js';
import { route, ok, type Req } from '../http.js';
import { invalid, notFound } from '../lib/errors.js';
import { addDays, addMonthsClamp, dateToDays, isInt, isObj, isValidDate, parseYmd, reqDate, reqInt, reqStr, type Obj } from '../lib/validate.js';
import { isValidTimezone } from '../clock.js';
import { entityVisible, requireWriter, type Ctx } from '../context.js';
import { defineEntity, loadEnt, writeEnt } from '../store.js';
import { defOf, getVisible, present } from '../crud.js';
import { restEntity } from '../routes/rest.js';
import { addInUse } from '../hooks.js';

const LOCAL_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/;
const KINDS = ['deadline', 'meeting', 'task'];
const FREQS = ['weekly', 'monthly', 'yearly'];
const HOUR = 3600000;
const DAY = 86400000;

// ---- time zone conversion

const fmts = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    fmts.set(tz, f);
  }
  return f;
}

/** UTC offset (ms) of zone `tz` at instant `ms` */
export function offsetAt(ms: number, tz: string): number {
  const t = Math.floor(ms / 1000) * 1000;
  const parts = fmt(tz).formatToParts(new Date(t));
  const g = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
  return asUtc - t;
}

/** local "YYYY-MM-DDTHH:MM" in `tz` → UTC ms (gap: shifted forward; overlap: earlier instant) */
export function localToUtc(local: string, tz: string): number {
  const m = LOCAL_RE.exec(local)!;
  const [y, mo, d] = parseYmd(m[1]);
  const L = Date.UTC(y, mo - 1, d, +m[2], +m[3]);
  const before = offsetAt(L - 12 * HOUR, tz);
  const after = offsetAt(L + 12 * HOUR, tz);
  const valid: number[] = [];
  for (const o of [before, after]) {
    const t = L - o;
    if (offsetAt(t, tz) === o) valid.push(t);
  }
  if (valid.length > 0) return Math.min(...valid);
  return L - before;
}

// ---- event entity

function normRecurrence(v: unknown, startDate: string): Obj | null {
  if (v === undefined || v === null) return null;
  if (!isObj(v)) invalid('recurrence must be an object or null');
  if (typeof v.freq !== 'string' || !FREQS.includes(v.freq)) invalid('recurrence.freq must be weekly, monthly or yearly');
  const interval = reqInt(v.interval, 'recurrence.interval', 1, 12);
  const until = v.until === undefined || v.until === null ? null : reqDate(v.until, 'recurrence.until');
  const count = v.count === undefined || v.count === null ? null : reqInt(v.count, 'recurrence.count', 1, 500);
  if (until !== null && count !== null) invalid('recurrence: until and count are mutually exclusive');
  if (until !== null && until < startDate) invalid('recurrence.until must be >= start date');
  return { freq: v.freq, interval, until, count };
}

function normReminders(v: unknown): number[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 5) invalid('reminders must be an array of at most 5');
  const seen = new Set<number>();
  for (const x of v) {
    const n = reqInt(x, 'reminder', 0, 43200);
    if (seen.has(n)) invalid('reminders must be distinct');
    seen.add(n);
  }
  return [...seen].sort((a, b) => b - a);
}

export const eventDef = defineEntity({
  type: 'event',
  plural: 'events',
  snapshot: true,
  serverFields: ['completed'],
  normalize(_ctx, input, prev) {
    const title = reqStr(input.title, 'title', 1, 200);
    if (typeof input.kind !== 'string' || !KINDS.includes(input.kind)) invalid('kind must be deadline, meeting or task');
    const m = typeof input.start === 'string' ? LOCAL_RE.exec(input.start) : null;
    if (!m || !isValidDate(m[1]) || +m[2] > 23 || +m[3] > 59) invalid('start must be a valid local YYYY-MM-DDTHH:MM');
    if (!isValidTimezone(input.timezone)) invalid('timezone must be a valid IANA zone');
    const durationMinutes = input.durationMinutes === undefined || input.durationMinutes === null ? 0 : reqInt(input.durationMinutes, 'durationMinutes', 0, 1440);
    if (input.kind === 'deadline' && durationMinutes !== 0) invalid('deadline must have durationMinutes 0');
    let entityId: string | null = null;
    if (input.entityId !== undefined && input.entityId !== null) {
      if (typeof input.entityId !== 'string' || !input.entityId) invalid('entityId must be a string or null');
      entityId = input.entityId;
    }
    return {
      title,
      kind: input.kind,
      start: input.start,
      timezone: input.timezone,
      durationMinutes,
      entityId,
      recurrence: normRecurrence(input.recurrence, m[1]),
      reminders: normReminders(input.reminders),
      completed: prev ? prev.completed ?? [] : [],
    };
  },
  refs(ctx, next) {
    if (next.entityId !== null && (!loadEnt(ctx.hid, 'entity', next.entityId) || !entityVisible(ctx, next.entityId))) notFound('entity not found');
  },
  remapIds(data, map) {
    return { ...data, entityId: data.entityId ? map(data.entityId) : null };
  },
});

addInUse('entity', (ctx, id) =>
  !!db().get("SELECT 1 FROM ent WHERE hid = ? AND type = 'event' AND deleted = 0 AND json_extract(data, '$.entityId') = ? LIMIT 1", ctx.hid, id),
);

// ---- occurrences

/** local date of occurrence k (no bounds check) */
export function occurrenceDate(ev: Obj, k: number): string {
  const d = ev.start.slice(0, 10);
  const r = ev.recurrence;
  if (!r) return d;
  if (r.freq === 'weekly') return addDays(d, 7 * r.interval * k);
  if (r.freq === 'monthly') return addMonthsClamp(d, r.interval * k);
  return addMonthsClamp(d, 12 * r.interval * k);
}

/** does occurrence k exist */
export function occurrenceExists(ev: Obj, k: number): boolean {
  if (!isInt(k) || k < 0) return false;
  const r = ev.recurrence;
  if (!r) return k === 0;
  if (r.count !== null && k >= r.count) return false;
  if (r.until !== null && occurrenceDate(ev, k) > r.until) return false;
  return true;
}

/** conservative first k whose local date may be >= `fromDate` */
function lowerK(ev: Obj, fromDate: string): number {
  const r = ev.recurrence;
  if (!r) return 0;
  const sd = ev.start.slice(0, 10);
  let k: number;
  if (r.freq === 'weekly') k = Math.floor((dateToDays(fromDate) - dateToDays(sd)) / (7 * r.interval)) - 1;
  else {
    const [fy, fm] = parseYmd(fromDate);
    const [sy, sm] = parseYmd(sd);
    const months = fy * 12 + fm - (sy * 12 + sm) - 1;
    k = Math.floor(months / (r.freq === 'monthly' ? r.interval : 12 * r.interval)) - 1;
  }
  return Math.max(0, k);
}

interface Occ {
  k: number;
  local: string;
  startMs: number;
}

/** occurrences with start instant in [fromMs, toMs) */
export function occurrencesBetween(ev: Obj, fromMs: number, toMs: number): Occ[] {
  const out: Occ[] = [];
  const fromDate = new Date(fromMs - 2 * DAY).toISOString().slice(0, 10);
  const stopDate = new Date(toMs + 2 * DAY).toISOString().slice(0, 10);
  const time = ev.start.slice(10);
  for (let k = lowerK(ev, fromDate); ; k++) {
    if (!occurrenceExists(ev, k)) break;
    const date = occurrenceDate(ev, k);
    if (date > stopDate) break;
    const local = date + time;
    const startMs = localToUtc(local, ev.timezone);
    if (startMs >= fromMs && startMs < toMs) out.push({ k, local, startMs });
    if (!ev.recurrence) break;
  }
  return out;
}

function parseRange(r: Req): [number, number] {
  const f = r.query.get('from'), t = r.query.get('to');
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
  if (!f || !t || !iso.test(f) || !iso.test(t)) invalid('from and to must be ISO-8601 instants');
  const from = Date.parse(f), to = Date.parse(t);
  if (Number.isNaN(from) || Number.isNaN(to)) invalid('from and to must be ISO-8601 instants');
  if (from >= to) invalid('from must be before to');
  if (to - from > 366 * DAY) invalid('range must not exceed 366 days');
  return [from, to];
}

function eventsWithOrd(hid: string, type: string): { data: Obj; ord: number }[] {
  return db()
    .all<{ data: string; ord: number }>('SELECT data, ord FROM ent WHERE hid = ? AND type = ? AND deleted = 0 ORDER BY ord', hid, type)
    .map((x) => ({ data: JSON.parse(x.data), ord: x.ord }));
}

export function calendarFeed(ctx: Ctx, from: number, to: number): Obj[] {
  const rows: { item: Obj; ms: number; src: number; ord: number; k: number }[] = [];
  for (const { data: ev, ord } of eventsWithOrd(ctx.hid, 'event')) {
    for (const o of occurrencesBetween(ev, from, to)) {
      rows.push({
        ms: o.startMs, src: 0, ord, k: o.k,
        item: {
          source: 'event', id: ev.id, title: ev.title, kind: ev.kind, occurrence: o.k, localStart: o.local, timezone: ev.timezone,
          startUtc: new Date(o.startMs).toISOString(), endUtc: new Date(o.startMs + ev.durationMinutes * 60000).toISOString(),
          done: (ev.completed ?? []).includes(o.k),
        },
      });
    }
  }
  const tz = ctx.hh.timezone;
  for (const { data: b, ord } of eventsWithOrd(ctx.hid, 'bill')) {
    if (b.status !== 'pending' && b.status !== 'approved') continue;
    const local = `${b.dueDate}T09:00`;
    const ms = localToUtc(local, tz);
    if (ms < from || ms >= to) continue;
    const iso = new Date(ms).toISOString();
    rows.push({
      ms, src: 1, ord, k: 0,
      item: { source: 'bill', id: b.id, title: `Bill ${b.number}`, kind: 'deadline', occurrence: 0, localStart: local, timezone: tz, startUtc: iso, endUtc: iso, done: false },
    });
  }
  rows.sort((a, b) => a.ms - b.ms || a.src - b.src || a.ord - b.ord || a.k - b.k);
  return rows.map((r) => r.item);
}

export function reminders(ctx: Ctx, from: number, to: number): Obj[] {
  const rows: { item: Obj; ms: number; ord: number; mb: number }[] = [];
  for (const { data: ev, ord } of eventsWithOrd(ctx.hid, 'event')) {
    if (!ev.reminders?.length) continue;
    for (const o of occurrencesBetween(ev, from, to + 30 * DAY)) {
      if ((ev.completed ?? []).includes(o.k)) continue;
      for (const mb of ev.reminders as number[]) {
        const fire = o.startMs - mb * 60000;
        if (fire >= from && fire < to) {
          rows.push({ ms: fire, ord, mb, item: { eventId: ev.id, occurrence: o.k, minutesBefore: mb, fireAt: new Date(fire).toISOString() } });
        }
      }
    }
  }
  rows.sort((a, b) => a.ms - b.ms || a.ord - b.ord || b.mb - a.mb);
  return rows.map((r) => r.item);
}

function setCompleted(ctx: Ctx, id: string, body: unknown, done: boolean): Obj {
  requireWriter(ctx);
  const ev = getVisible(ctx, 'event', id);
  if (!isObj(body)) invalid('body must be an object');
  const k = body.occurrence;
  if (!isInt(k) || !occurrenceExists(ev, k)) invalid('occurrence does not exist');
  const set = new Set<number>(ev.completed ?? []);
  if (done) set.add(k);
  else set.delete(k);
  const completed = [...set].sort((a, b) => a - b);
  const w = writeEnt(ctx, 'event', id, { ...ev, completed });
  return w ? w.next! : ev;
}

export function register(): void {
  const H = '/api/households/:hid';
  restEntity('event', 'events');
  route('POST', `${H}/events/:id/complete`, (r) => ok(present(r.ctx, defOf('event'), setCompleted(r.ctx, r.params.id, r.body, true))));
  route('POST', `${H}/events/:id/reopen`, (r) => ok(present(r.ctx, defOf('event'), setCompleted(r.ctx, r.params.id, r.body, false))));
  route('GET', `${H}/calendar`, (r) => {
    const [from, to] = parseRange(r);
    return ok(calendarFeed(r.ctx, from, to));
  });
  route('GET', `${H}/reminders`, (r) => {
    const [from, to] = parseRange(r);
    return ok(reminders(r.ctx, from, to));
  });
}

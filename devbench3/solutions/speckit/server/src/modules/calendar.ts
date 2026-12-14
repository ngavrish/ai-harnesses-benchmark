// CALENDAR.md — events, occurrences (DST-aware), feed, reminders, complete/reopen.
import { route } from '../core/http.js';
import { fail, validation } from '../core/errors.js';
import { addDays, addMonthsClamp, isDate, isValidTimezone, localToUtc } from '../core/dates.js';
import { requireWriter, type Ctx } from '../core/ctx.js';
import { isInt, isObj } from '../core/util.js';
import { commit, getLive, listLive } from '../store/store.js';
import { defineEntity } from '../domain/registry.js';
import { getVisible, outputOf } from '../domain/ops.js';
import { crud } from './crud.js';
import { hctx } from './households.js';

const START_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_REMIND = 43200;

defineEntity({
  type: 'event',
  syncable: true,
  fields: ['title', 'kind', 'start', 'timezone', 'durationMinutes', 'entityId', 'recurrence', 'reminders'],
  serverFields: ['completed'],
  normalize(_ctx, o, before) {
    if (typeof o.title !== 'string' || o.title.length < 1 || o.title.length > 200) validation('title must be 1-200 characters');
    if (!['deadline', 'meeting', 'task'].includes(o.kind)) validation('kind invalid');
    const m = typeof o.start === 'string' ? START_RE.exec(o.start) : null;
    if (!m || !isDate(m[1])) validation('start must be YYYY-MM-DDTHH:MM');
    if (!isValidTimezone(o.timezone)) validation('timezone invalid');
    const dur = o.durationMinutes ?? 0;
    if (!isInt(dur) || dur < 0 || dur > 1440) validation('durationMinutes must be 0-1440');
    if (o.kind === 'deadline' && dur !== 0) validation('deadline must have durationMinutes 0');
    const entityId = o.entityId ?? null;
    if (entityId !== null && (typeof entityId !== 'string' || !entityId)) validation('entityId must be a string id');
    let recurrence: any = null;
    if (o.recurrence !== undefined && o.recurrence !== null) {
      const r = o.recurrence;
      if (!isObj(r)) validation('recurrence must be an object');
      if (!['weekly', 'monthly', 'yearly'].includes(r.freq)) validation('recurrence.freq invalid');
      const interval = r.interval ?? 1;
      if (!isInt(interval) || interval < 1 || interval > 12) validation('recurrence.interval must be 1-12');
      const until = r.until ?? null;
      const count = r.count ?? null;
      if (until !== null && (!isDate(until) || until < m[1])) validation('recurrence.until invalid');
      if (count !== null && (!isInt(count) || count < 1 || count > 500)) validation('recurrence.count must be 1-500');
      if (until !== null && count !== null) validation('until and count are exclusive');
      recurrence = { freq: r.freq, interval, until, count };
    }
    const remIn = o.reminders ?? [];
    if (!Array.isArray(remIn) || remIn.length > 5) validation('reminders must be up to 5 items');
    for (const x of remIn) if (!isInt(x) || x < 0 || x > MAX_REMIND) validation('reminder must be 0-43200');
    if (new Set(remIn).size !== remIn.length) validation('reminders must be distinct');
    const reminders = [...remIn].sort((a: number, b: number) => b - a);
    return {
      title: o.title,
      kind: o.kind,
      start: o.start,
      timezone: o.timezone,
      durationMinutes: dur,
      entityId,
      recurrence,
      reminders,
      completed: before ? (before.completed ?? []) : [],
    };
  },
  validate(ctx, e) {
    if (e.entityId && !getLive(ctx.hid, 'entity', e.entityId)) fail('NOT_FOUND', 'entity not found');
  },
});

crud('/api/households/:hid/events', 'event');

// ---------------- occurrences ----------------
/** local date of occurrence k (no limits applied) */
export function occDate(e: any, k: number): string {
  const d0 = e.start.slice(0, 10);
  const r = e.recurrence;
  if (!r || k === 0) return d0;
  if (r.freq === 'weekly') return addDays(d0, 7 * r.interval * k);
  const day = Number(d0.slice(8, 10));
  return addMonthsClamp(d0, (r.freq === 'monthly' ? 1 : 12) * r.interval * k, day);
}

/** does occurrence k exist (limits) */
export function occExists(e: any, k: number): boolean {
  if (!Number.isSafeInteger(k) || k < 0) return false;
  const r = e.recurrence;
  if (!r) return k === 0;
  if (r.count !== null && k >= r.count) return false;
  if (r.until !== null && occDate(e, k) > r.until) return false;
  return true;
}

export function occStartUtc(e: any, k: number): number {
  return localToUtc(`${occDate(e, k)}T${e.start.slice(11, 16)}`, e.timezone);
}

/** occurrences with startUtc in [from, to) */
function occurrencesIn(e: any, from: number, to: number): Array<{ k: number; t: number }> {
  const out: Array<{ k: number; t: number }> = [];
  for (let k = 0; occExists(e, k); k++) {
    const t = occStartUtc(e, k);
    if (t >= to) break;
    if (t >= from) out.push({ k, t });
    if (!e.recurrence) break;
  }
  return out;
}

function parseRange(req: any): [number, number] {
  const f = req.query.get('from');
  const t = req.query.get('to');
  const from = typeof f === 'string' ? Date.parse(f) : NaN;
  const to = typeof t === 'string' ? Date.parse(t) : NaN;
  if (Number.isNaN(from) || Number.isNaN(to)) validation('from and to must be ISO timestamps');
  if (from >= to) validation('from must be < to');
  if (to - from > 366 * 86400000) validation('at most 366 days');
  return [from, to];
}

route('GET', '/api/households/:hid/calendar', (req) => {
  const ctx = hctx(req);
  const [from, to] = parseRange(req);
  const items: Array<{ row: any; t: number; src: number; i: number; k: number }> = [];
  listLive(ctx.hid, 'event').forEach((e, i) => {
    for (const { k, t } of occurrencesIn(e, from, to)) {
      items.push({
        t, src: 0, i, k,
        row: {
          source: 'event', id: e.id, title: e.title, kind: e.kind, occurrence: k,
          localStart: `${occDate(e, k)}T${e.start.slice(11, 16)}`, timezone: e.timezone,
          startUtc: new Date(t).toISOString(), endUtc: new Date(t + e.durationMinutes * 60000).toISOString(),
          done: (e.completed ?? []).includes(k),
        },
      });
    }
  });
  listLive(ctx.hid, 'bill').forEach((b, i) => {
    if (b.status !== 'pending' && b.status !== 'approved') return;
    const local = `${b.dueDate}T09:00`;
    const t = localToUtc(local, ctx.h.tz);
    if (t < from || t >= to) return;
    const iso = new Date(t).toISOString();
    items.push({
      t, src: 1, i, k: 0,
      row: { source: 'bill', id: b.id, title: `Bill ${b.number}`, kind: 'deadline', occurrence: 0, localStart: local, timezone: ctx.h.tz, startUtc: iso, endUtc: iso, done: false },
    });
  });
  items.sort((a, b) => a.t - b.t || a.src - b.src || a.i - b.i || a.k - b.k);
  return items.map((x) => x.row);
});

route('GET', '/api/households/:hid/reminders', (req) => {
  const ctx = hctx(req);
  const [from, to] = parseRange(req);
  const items: Array<{ row: any; i: number }> = [];
  listLive(ctx.hid, 'event').forEach((e, i) => {
    if (!e.reminders.length) return;
    const done = new Set<number>(e.completed ?? []);
    for (const { k, t } of occurrencesIn(e, from, to + MAX_REMIND * 60000)) {
      if (done.has(k)) continue;
      for (const m of e.reminders) {
        const fire = t - m * 60000;
        if (fire < from || fire >= to) continue;
        items.push({ i, row: { eventId: e.id, occurrence: k, minutesBefore: m, fireAt: new Date(fire).toISOString() } });
      }
    }
  });
  items.sort((a, b) => Date.parse(a.row.fireAt) - Date.parse(b.row.fireAt) || a.i - b.i || b.row.minutesBefore - a.row.minutesBefore);
  return items.map((x) => x.row);
});

// ---------------- complete / reopen ----------------
function markRoute(name: 'complete' | 'reopen'): void {
  route('POST', `/api/households/:hid/events/:id/${name}`, (req) => {
    const ctx: Ctx = hctx(req);
    requireWriter(ctx);
    const e = getVisible(ctx, 'event', req.params.id);
    const b = req.body;
    if (!isObj(b) || !isInt(b.occurrence) || !occExists(e, b.occurrence)) validation('occurrence invalid');
    const k = b.occurrence as number;
    const cur: number[] = e.completed ?? [];
    const has = cur.includes(k);
    if ((name === 'complete') === has) return outputOf(ctx, 'event', e);
    const completed = name === 'complete' ? [...cur, k].sort((x, y) => x - y) : cur.filter((x) => x !== k);
    const { version: _v, ...rest } = e;
    return outputOf(ctx, 'event', commit(ctx, 'event', e.id, e, { ...rest, completed }));
  });
}
markRoute('complete');
markRoute('reopen');

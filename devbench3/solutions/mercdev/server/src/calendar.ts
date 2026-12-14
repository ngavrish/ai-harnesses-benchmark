import { Ctx, defineKind, getEnt, listEnt, mustEnt, requireWrite, writeEnt, out } from './core.js';
import { route, H, hctx } from './http.js';
import { fail, v, isObj, isStr, isInt, isDate, isValidZone, reqStr, addDays, addMonthsClamp, pad, daysInMonth, localToUtc, utcToLocal } from './util.js';
import { restCrud } from './api.js';

const LOCAL_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/;
function validLocal(s: unknown): boolean {
  if (!isStr(s)) return false;
  const m = LOCAL_RE.exec(s);
  return !!m && isDate(m[1]) && +m[2] < 24 && +m[3] < 60;
}

function validEvent(ctx: Ctx, d: any): any {
  if (!isObj(d)) v('body must be an object');
  const title = reqStr(d, 'title', 1, 200, false);
  if (!['deadline', 'meeting', 'task'].includes(d.kind)) v('kind invalid');
  if (!validLocal(d.start)) v('start must be YYYY-MM-DDTHH:MM');
  const timezone = d.timezone ?? ctx.hh.tz;
  if (!isValidZone(timezone)) v('timezone invalid');
  const durationMinutes = d.durationMinutes ?? 0;
  if (!isInt(durationMinutes) || durationMinutes < 0 || durationMinutes > 1440) v('durationMinutes invalid');
  if (d.kind === 'deadline' && durationMinutes !== 0) v('deadline has no duration');
  let entityId = d.entityId ?? null;
  if (entityId !== null) entityId = mustEnt(ctx, 'entity', entityId).id;
  let recurrence = d.recurrence ?? null;
  if (recurrence !== null) {
    const rr = recurrence;
    if (!isObj(rr) || !['weekly', 'monthly', 'yearly'].includes(rr.freq)) v('recurrence invalid');
    const interval = rr.interval ?? 1;
    if (!isInt(interval) || interval < 1 || interval > 12) v('interval invalid');
    const until = rr.until ?? null;
    const count = rr.count ?? null;
    if (until !== null && count !== null) v('until and count are exclusive');
    if (until !== null && (!isDate(until) || until < d.start.slice(0, 10))) v('until invalid');
    if (count !== null && (!isInt(count) || count < 1 || count > 500)) v('count invalid');
    recurrence = { freq: rr.freq, interval, until, count };
  }
  const rem = d.reminders ?? [];
  if (!Array.isArray(rem) || rem.length > 5 || new Set(rem).size !== rem.length || rem.some((x: unknown) => !isInt(x) || x < 0 || x > 43200)) v('reminders invalid');
  return { title, kind: d.kind, start: d.start, timezone, durationMinutes, entityId, recurrence, reminders: [...rem].sort((a: number, b: number) => b - a) };
}

defineKind({
  name: 'event',
  plural: 'events',
  fields: ['title', 'kind', 'start', 'timezone', 'durationMinutes', 'entityId', 'recurrence', 'reminders'],
  create: (ctx, inp) => ({ ...validEvent(ctx, inp), completed: [] }),
  update: (ctx, cur, p) => ({ ...cur, ...validEvent(ctx, { ...cur, ...p }) }),
});
restCrud('event', '/events');

/** local start (YYYY-MM-DDTHH:MM) of occurrence k, or null if beyond limits */
export function occurrenceLocal(e: any, k: number): string | null {
  if (k < 0) return null;
  const date = e.start.slice(0, 10), time = e.start.slice(11);
  const r = e.recurrence;
  if (!r) return k === 0 ? e.start : null;
  if (r.count !== null && k >= r.count) return null;
  let d: string;
  if (r.freq === 'weekly') d = addDays(date, 7 * r.interval * k);
  else if (r.freq === 'monthly') d = addMonthsClamp(date, r.interval * k, +date.slice(8, 10));
  else {
    const y = +date.slice(0, 4) + r.interval * k;
    const m = +date.slice(5, 7);
    d = `${pad(y, 4)}-${pad(m)}-${pad(Math.min(+date.slice(8, 10), daysInMonth(y, m)))}`;
  }
  if (r.until !== null && d > r.until) return null;
  return `${d}T${time}`;
}

interface Item { source: string; id: string; title: string; kind: string; occurrence: number; localStart: string; timezone: string; startUtc: string; endUtc: string; done: boolean; _t: number; _ord: number }

function eventItems(ctx: Ctx, from: number, to: number): Item[] {
  const items: Item[] = [];
  const rows = ctx.db.all<{ data: string; ord: number }>(`SELECT data, ord FROM ent WHERE hid=? AND kind='event' AND deleted=0 ORDER BY ord`, ctx.hh.id);
  for (const row of rows) {
    const e = JSON.parse(row.data);
    for (let k = 0; k < 100000; k++) {
      const loc = occurrenceLocal(e, k);
      if (!loc) break;
      const t = localToUtc(loc, e.timezone);
      if (t >= to) break;
      if (t < from) continue;
      items.push({
        source: 'event', id: e.id, title: e.title, kind: e.kind, occurrence: k, localStart: loc, timezone: e.timezone,
        startUtc: new Date(t).toISOString(), endUtc: new Date(t + e.durationMinutes * 60000).toISOString(), done: e.completed.includes(k), _t: t, _ord: row.ord,
      });
    }
  }
  return items;
}
function range(q: Record<string, string>): [number, number] {
  const from = Date.parse(q.from), to = Date.parse(q.to);
  if (!q.from || !q.to || Number.isNaN(from) || Number.isNaN(to) || from >= to || to - from > 366 * 86400000) v('from/to invalid');
  return [from, to];
}
const strip = (i: Item) => {
  const o: any = { ...i };
  delete o._t;
  delete o._ord;
  return o;
};

route('GET', H + '/calendar', (r) => {
  const ctx = hctx(r);
  const [from, to] = range(r.query);
  const items = eventItems(ctx, from, to);
  const bills = ctx.db.all<{ data: string; ord: number }>(`SELECT data, ord FROM ent WHERE hid=? AND kind='bill' AND deleted=0 ORDER BY ord`, ctx.hh.id);
  for (const row of bills) {
    const b = JSON.parse(row.data);
    if (b.status !== 'pending' && b.status !== 'approved') continue;
    const loc = `${b.dueDate}T09:00`;
    const t = localToUtc(loc, ctx.hh.tz);
    if (t < from || t >= to) continue;
    const iso = new Date(t).toISOString();
    items.push({ source: 'bill', id: b.id, title: `Bill ${b.number}`, kind: 'deadline', occurrence: 0, localStart: loc, timezone: ctx.hh.tz, startUtc: iso, endUtc: iso, done: false, _t: t, _ord: row.ord });
  }
  items.sort((a, b) => a._t - b._t || (a.source === b.source ? 0 : a.source === 'event' ? -1 : 1) || a._ord - b._ord || a.occurrence - b.occurrence);
  return items.map(strip);
});

route('GET', H + '/reminders', (r) => {
  const ctx = hctx(r);
  const [from, to] = range(r.query);
  const res: any[] = [];
  for (const i of eventItems(ctx, from, to + 43200 * 60000)) {
    if (i.done) continue;
    const e = getEnt(ctx, 'event', i.id);
    for (const m of e.reminders) {
      const f = i._t - m * 60000;
      if (f >= from && f < to) res.push({ eventId: i.id, occurrence: i.occurrence, minutesBefore: m, fireAt: new Date(f).toISOString(), _f: f, _ord: i._ord });
    }
  }
  res.sort((a, b) => a._f - b._f || a._ord - b._ord || b.minutesBefore - a.minutesBefore);
  return res.map((x) => ({ eventId: x.eventId, occurrence: x.occurrence, minutesBefore: x.minutesBefore, fireAt: x.fireAt }));
});

function mark(path: string, done: boolean): void {
  route('POST', H + `/events/:id/${path}`, (r) => {
    const ctx = hctx(r);
    requireWrite(ctx);
    const e = mustEnt(ctx, 'event', r.params.id);
    const k = r.body?.occurrence;
    if (!isInt(k) || !occurrenceLocal(e, k)) v('occurrence invalid');
    const has = e.completed.includes(k);
    if (has === done) return out(ctx, 'event', e);
    const completed = done ? [...e.completed, k].sort((a: number, b: number) => a - b) : e.completed.filter((x: number) => x !== k);
    const next = { ...e, completed };
    delete next.version;
    return out(ctx, 'event', writeEnt(ctx, 'event', e.id, next));
  });
}
mark('complete', true);
mark('reopen', false);

export { listEnt, fail, utcToLocal };

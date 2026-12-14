/** CALENDAR.md — `event` entity, complete/reopen, feed and reminders. */
import { ApiError, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { bindCrud } from '../../core/rest.js';
import { recordChange } from '../../core/mutate.js';
import { registerEntity, snapshotHooks, writeGuards, type EntityDef, type WriteCtx } from '../../core/registry.js';
import { createEntity, getVisible, listEntities, listVisible, toRest } from '../../core/store.js';
import { isObj, requireObj } from '../../core/validate.js';
import { buildFeed, isValidOccurrence, listReminders, normalizeEvent, parseWindow, withCompleted } from '../../lib/calendar.js';
import { entityDeleteChecks } from '../entities/index.js';
import { backupSections } from '../lifecycle/backup.js';
import { dumpObj } from '../lifecycle/sections.js';
import { addFoStatuses, findEntity, lib, snapshotEntities } from '../accounting/common.js';
import type { ServerModule } from '../index.js';

const FIELDS = ['title', 'kind', 'start', 'timezone', 'durationMinutes', 'entityId', 'recurrence', 'reminders'];

function eventFields(c: WriteCtx, d: Record<string, any>, completed: number[]): any {
  const f = lib(() => normalizeEvent(d));
  if (f.entityId !== null && typeof f.entityId !== 'string') throw validation('entityId must be a string or null');
  if (f.entityId !== null && !findEntity(c, f.entityId)) throw notFound('entity not found');
  return {
    title: f.title,
    kind: f.kind,
    start: f.start,
    timezone: f.timezone,
    durationMinutes: f.durationMinutes,
    entityId: f.entityId,
    recurrence: f.recurrence,
    reminders: f.reminders,
    completed,
  };
}

function sanitizeCompleted(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is number => Number.isSafeInteger(x) && x >= 0))].sort((a, b) => a - b);
}

const eventDef: EntityDef = {
  type: 'event',
  syncable: true,
  mergeFields: FIELDS,
  serverFields: ['completed'],
  normalizeCreate: (c, d) => eventFields(c, d, sanitizeCompleted(d.completed)),
  normalizeUpdate(c, cur, p) {
    const merged: Record<string, any> = {};
    for (const k of FIELDS) merged[k] = k in p ? p[k] : cur[k];
    const next = eventFields(c, merged, cur.completed ?? []);
    // keep only completions that are still valid occurrences
    next.completed = next.completed.filter((k: number) => isValidOccurrence(next, k));
    return next;
  },
};

function setCompleted(c: WriteCtx, id: string, body: unknown, done: boolean): any {
  const ev = getVisible(c, 'event', id);
  if (!ev) throw notFound('event not found');
  const b = isObj(body) ? body : {};
  if (!isValidOccurrence(ev, b.occurrence)) throw validation('occurrence must be an existing occurrence');
  const completed = withCompleted(ev.completed ?? [], b.occurrence, done);
  if (completed.length === (ev.completed ?? []).length && completed.every((x, i) => x === ev.completed[i])) return ev;
  const next = { ...ev, completed, version: ev.version + 1 };
  for (const g of writeGuards) g(c, 'event', ev, next);
  recordChange(c, 'event', id, 'update', ev, next);
  return next;
}

export const calendarModule: ServerModule = {
  name: 'calendar',
  init() {
    addFoStatuses();
    registerEntity(eventDef);
    snapshotHooks.push((c, seq, snap) => {
      snap.events = snapshotEntities(c, seq, 'event').map((x) => x.obj);
    });
    entityDeleteChecks.push((c, entityId) => {
      if (listEntities(c.db, c.hid, 'event').some((e) => e.entityId === entityId)) throw new ApiError('IN_USE', 'entity has events');
    });
    backupSections.push({
      name: 'events',
      order: 520,
      dump: (c) => listEntities(c.db, c.hid, 'event').map(dumpObj),
      restore(c, items, idMap) {
        for (const it of items) {
          if (!isObj(it) || typeof it.id !== 'string') throw validation('bad event in backup');
          if (idMap.has(it.id)) throw validation(`duplicate id ${it.id} in backup`);
          const d: Record<string, any> = { ...it };
          delete d.id;
          delete d.version;
          if (d.entityId !== null && d.entityId !== undefined) {
            const n = idMap.get(d.entityId);
            if (!n) throw validation('dangling entityId in backup');
            d.entityId = n;
          }
          const obj = createEntity(c, 'event', d, { trusted: true, skipTransforms: true });
          idMap.set(it.id, obj.id);
        }
      },
    });
  },
  register(r: Router) {
    const H = '/api/households/:hid';
    bindCrud(r, { type: 'event', path: `${H}/events` });
    for (const [action, done] of [['complete', true], ['reopen', false]] as const) {
      r.post(
        `${H}/events/:id/${action}`,
        (ctx: Ctx) => {
          const body = requireObj(ctx.body ?? {});
          const obj = ctx.write((c) => setCompleted(c, ctx.params.id, body, done));
          return toRest(ctx.rc(), 'event', obj);
        },
        { minRole: 'editor' },
      );
    }
    r.get(`${H}/calendar`, (ctx: Ctx) => {
      const c = ctx.rc();
      const w = lib(() => parseWindow(ctx.query.from, ctx.query.to));
      return buildFeed({
        events: listVisible(c, 'event'),
        bills: listVisible(c, 'bill'),
        householdTimezone: c.hh.timezone,
        from: w.from,
        to: w.to,
      });
    });
    r.get(`${H}/reminders`, (ctx: Ctx) => {
      const c = ctx.rc();
      const w = lib(() => parseWindow(ctx.query.from, ctx.query.to));
      return listReminders({ events: listVisible(c, 'event'), from: w.from, to: w.to });
    });
  },
};

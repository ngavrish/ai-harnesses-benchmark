import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, newHousehold, newUser, type TestServer } from './helpers.js';
import { localToUtc } from '../src/modules/calendar.js';

let ts: TestServer;

beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

const ev = (o: Record<string, unknown> = {}) => ({ title: 'Meet', kind: 'meeting', start: '2026-05-10T10:00', timezone: 'UTC', ...o });

describe('local → UTC', () => {
  it('handles DST gap (shift forward) and overlap (earlier instant)', () => {
    expect(new Date(localToUtc('2026-03-29T02:30', 'Europe/Paris')).toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(new Date(localToUtc('2026-10-25T02:30', 'Europe/Paris')).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(new Date(localToUtc('2026-07-01T12:00', 'Europe/Paris')).toISOString()).toBe('2026-07-01T10:00:00.000Z');
    expect(new Date(localToUtc('2026-01-15T12:00', 'America/New_York')).toISOString()).toBe('2026-01-15T17:00:00.000Z');
    // New York spring forward 2026-03-08 02:30 → 03:30 EDT = 07:30Z
    expect(new Date(localToUtc('2026-03-08T02:30', 'America/New_York')).toISOString()).toBe('2026-03-08T07:30:00.000Z');
    // New York fall back 2026-11-01 01:30 ambiguous → earlier (EDT) = 05:30Z
    expect(new Date(localToUtc('2026-11-01T01:30', 'America/New_York')).toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });
});

describe('events', () => {
  it('validates and normalizes; viewer read-only; synchronizable with audit', async () => {
    const { u, H } = await newHousehold(ts.base);
    const bad = [
      ev({ kind: 'party' }),
      ev({ title: '' }),
      ev({ start: '2026-02-30T10:00' }),
      ev({ start: '2026-01-01T24:00' }),
      ev({ start: '2026-01-01 10:00' }),
      ev({ timezone: 'Mars/Base' }),
      ev({ kind: 'deadline', durationMinutes: 30 }),
      ev({ durationMinutes: 1441 }),
      ev({ recurrence: { freq: 'daily', interval: 1 } }),
      ev({ recurrence: { freq: 'weekly', interval: 13 } }),
      ev({ recurrence: { freq: 'weekly', interval: 1, until: '2026-06-01', count: 3 } }),
      ev({ recurrence: { freq: 'weekly', interval: 1, until: '2026-05-09' } }),
      ev({ recurrence: { freq: 'weekly', interval: 1, count: 501 } }),
      ev({ reminders: [10, 10] }),
      ev({ reminders: [1, 2, 3, 4, 5, 6] }),
      ev({ reminders: [43201] }),
    ];
    for (const b of bad) expect((await u.post(`${H}/events`, b)).status, JSON.stringify(b)).toBe(400);
    expect((await u.post(`${H}/events`, ev({ entityId: crypto.randomUUID() }))).status).toBe(404);
    const c = await u.post(`${H}/events`, ev({ reminders: [15, 1440, 0], completed: [3] }));
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({
      title: 'Meet', kind: 'meeting', start: '2026-05-10T10:00', timezone: 'UTC', durationMinutes: 0, entityId: null,
      recurrence: null, reminders: [1440, 15, 0], completed: [], version: 1,
    });
    const r = await u.post(`${H}/events`, ev({ recurrence: { freq: 'monthly', interval: 2 } }));
    expect(r.body.recurrence).toEqual({ freq: 'monthly', interval: 2, until: null, count: null });

    const viewer = await newUser(ts.base);
    await u.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    expect((await viewer.post(`${H}/events`, ev())).status).toBe(403);
    expect((await viewer.post(`${H}/events/${c.body.id}/complete`, { occurrence: 0 })).status).toBe(403);
    expect((await viewer.get(`${H}/events/${c.body.id}`)).status).toBe(200);

    const changes = (await u.get(`${H}/changes?since=0`)).body.changes;
    expect(changes.some((x: any) => x.entity === 'event' && x.id === c.body.id)).toBe(true);
    const audit = (await u.get(`${H}/audit`)).body.entries;
    expect(audit.some((x: any) => x.entity === 'event' && x.id === c.body.id && x.action === 'create')).toBe(true);
  });

  it('complete / reopen occurrences', async () => {
    const { u, H } = await newHousehold(ts.base);
    const e = (await u.post(`${H}/events`, ev({ recurrence: { freq: 'weekly', interval: 1, count: 4 } }))).body;
    const c1 = (await u.post(`${H}/events/${e.id}/complete`, { occurrence: 2 })).body;
    expect(c1).toMatchObject({ completed: [2], version: 2 });
    const c2 = (await u.post(`${H}/events/${e.id}/complete`, { occurrence: 0 })).body;
    expect(c2).toMatchObject({ completed: [0, 2], version: 3 });
    const again = await u.post(`${H}/events/${e.id}/complete`, { occurrence: 2 });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ completed: [0, 2], version: 3 });
    expect((await u.post(`${H}/events/${e.id}/complete`, { occurrence: 4 })).status).toBe(400);
    expect((await u.post(`${H}/events/${e.id}/complete`, { occurrence: -1 })).status).toBe(400);
    expect((await u.post(`${H}/events/${e.id}/complete`, { occurrence: 1.5 })).status).toBe(400);
    expect((await u.post(`${H}/events/${e.id}/reopen`, { occurrence: 2 })).body).toMatchObject({ completed: [0], version: 4 });
    expect((await u.post(`${H}/events/${e.id}/reopen`, { occurrence: 2 })).body).toMatchObject({ completed: [0], version: 4 });
    // completed is server-only
    expect((await u.patch(`${H}/events/${e.id}`, { completed: [], title: 'X' })).body).toMatchObject({ completed: [0], title: 'X' });
    // until bound
    const u2 = (await u.post(`${H}/events`, ev({ recurrence: { freq: 'weekly', interval: 1, until: '2026-05-24' } }))).body;
    expect((await u.post(`${H}/events/${u2.id}/complete`, { occurrence: 2 })).status).toBe(200);
    expect((await u.post(`${H}/events/${u2.id}/complete`, { occurrence: 3 })).status).toBe(400);
    const single = (await u.post(`${H}/events`, ev())).body;
    expect((await u.post(`${H}/events/${single.id}/complete`, { occurrence: 1 })).status).toBe(400);
    expect((await u.post(`${H}/events/${crypto.randomUUID()}/complete`, { occurrence: 0 })).status).toBe(404);
  });

  it('entity referenced by an event cannot be deleted', async () => {
    const { u, H } = await newHousehold(ts.base);
    const ent = (await u.post(`${H}/entities`, { name: 'Trust', type: 'trust', taxId: null })).body;
    const e = (await u.post(`${H}/events`, ev({ entityId: ent.id }))).body;
    expect(e.entityId).toBe(ent.id);
    expect((await u.del(`${H}/entities/${ent.id}`)).body.error.code).toBe('IN_USE');
    await u.del(`${H}/events/${e.id}`);
    expect((await u.del(`${H}/entities/${ent.id}`)).status).toBe(204);
  });
});

describe('calendar feed', () => {
  it('validates range', async () => {
    const { u, H } = await newHousehold(ts.base);
    expect((await u.get(`${H}/calendar?from=2026-01-02T00:00:00Z&to=2026-01-01T00:00:00Z`)).status).toBe(400);
    expect((await u.get(`${H}/calendar?from=2026-01-01T00:00:00Z&to=2026-01-01T00:00:00Z`)).status).toBe(400);
    expect((await u.get(`${H}/calendar?from=2026-01-01T00:00:00Z&to=2027-01-02T00:00:01Z`)).status).toBe(400);
    expect((await u.get(`${H}/calendar?from=2026-01-01T00:00:00Z`)).status).toBe(400);
    expect((await u.get(`${H}/calendar?from=nope&to=2026-01-01T00:00:00Z`)).status).toBe(400);
    expect((await u.get(`${H}/calendar?from=2026-03-29T01:30&to=2026-03-30T00:00:00Z`)).status).toBe(400);
    expect((await u.get(`${H}/calendar?from=2026-03-29T01:30:00%2B02:00&to=2026-03-30T00:00:00Z`)).status).toBe(200);
    expect((await u.get(`${H}/calendar?from=2026-01-01T00:00:00Z&to=2027-01-02T00:00:00Z`)).status).toBe(200);
    expect((await u.get(`${H}/reminders?from=2026-01-01T00:00:00Z&to=2028-01-01T00:00:00Z`)).status).toBe(400);
  });

  it('DST-correct occurrences, monthly clamp, yearly Feb 29, ordering with bills', async () => {
    const { u, H } = await newHousehold(ts.base);
    await u.patch(H, { timezone: 'Europe/Paris' });
    const gap = (await u.post(`${H}/events`, ev({ title: 'Gap', start: '2026-03-29T02:30', timezone: 'Europe/Paris', durationMinutes: 60 }))).body;
    const overlap = (await u.post(`${H}/events`, ev({ title: 'Overlap', kind: 'deadline', start: '2026-10-25T02:30', timezone: 'Europe/Paris' }))).body;
    let feed = (await u.get(`${H}/calendar?from=2026-03-29T00:00:00Z&to=2026-03-30T00:00:00Z`)).body;
    expect(feed).toEqual([{
      source: 'event', id: gap.id, title: 'Gap', kind: 'meeting', occurrence: 0, localStart: '2026-03-29T02:30', timezone: 'Europe/Paris',
      startUtc: '2026-03-29T01:30:00.000Z', endUtc: '2026-03-29T02:30:00.000Z', done: false,
    }]);
    feed = (await u.get(`${H}/calendar?from=2026-10-25T00:00:00Z&to=2026-10-26T00:00:00Z`)).body;
    expect(feed.map((x: any) => [x.id, x.startUtc, x.endUtc])).toEqual([[overlap.id, '2026-10-25T00:30:00.000Z', '2026-10-25T00:30:00.000Z']]);
    // boundary: to is exclusive, from inclusive
    expect((await u.get(`${H}/calendar?from=2026-10-25T00:30:00Z&to=2026-10-25T00:30:00.001Z`)).body).toHaveLength(1);
    expect((await u.get(`${H}/calendar?from=2026-10-24T00:00:00Z&to=2026-10-25T00:30:00Z`)).body).toHaveLength(0);

    const monthly = (await u.post(`${H}/events`, ev({ title: 'M', start: '2026-01-31T10:00', timezone: 'UTC', recurrence: { freq: 'monthly', interval: 1, count: 4 } }))).body;
    feed = (await u.get(`${H}/calendar?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z`)).body.filter((x: any) => x.id === monthly.id);
    expect(feed.map((x: any) => [x.occurrence, x.localStart])).toEqual([
      [0, '2026-01-31T10:00'], [1, '2026-02-28T10:00'], [2, '2026-03-31T10:00'], [3, '2026-04-30T10:00'],
    ]);

    const leap = (await u.post(`${H}/events`, ev({ title: 'Leap', start: '2028-02-29T08:00', timezone: 'UTC', recurrence: { freq: 'yearly', interval: 1, count: null } }))).body;
    feed = (await u.get(`${H}/calendar?from=2029-01-01T00:00:00Z&to=2029-12-31T00:00:00Z`)).body.filter((x: any) => x.id === leap.id);
    expect(feed.map((x: any) => [x.occurrence, x.localStart])).toEqual([[1, '2029-02-28T08:00']]);
    // far-future window of an unbounded weekly event
    const weekly = (await u.post(`${H}/events`, ev({ title: 'W', start: '2026-01-05T09:00', timezone: 'Europe/Paris', recurrence: { freq: 'weekly', interval: 2 } }))).body;
    feed = (await u.get(`${H}/calendar?from=2030-01-01T00:00:00Z&to=2030-01-20T00:00:00Z`)).body.filter((x: any) => x.id === weekly.id);
    // 2026-01-05 → 2030-01-05 = 1461 days; 2026-01-05 + 14·k: k=104 → 2029-12-31 (outside), k=105 → 2030-01-14
    expect(feed.map((x: any) => [x.occurrence, x.localStart, x.startUtc])).toEqual([[105, '2030-01-14T09:00', '2030-01-14T08:00:00.000Z']]);

    // bills in feed: pending/approved only, 09:00 household time; event before bill at same instant
    const acc = (await u.post(`${H}/accounts`, { name: 'A', currency: 'USD' })).body;
    const cat = (await u.post(`${H}/categories`, { name: 'C', kind: 'expense' })).body;
    const v = (await u.post(`${H}/vendors`, { name: 'V', country: 'FR', defaultCategoryId: cat.id })).body;
    const bill = (await u.post(`${H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'N1', issueDate: '2026-07-01', dueDate: '2026-07-10', amount: 5 })).body;
    await u.post(`${H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'N2', issueDate: '2026-07-01', dueDate: '2026-07-10', amount: 5 });
    const same = (await u.post(`${H}/events`, ev({ title: 'Same', start: '2026-07-10T09:00', timezone: 'Europe/Paris' }))).body;
    await u.post(`${H}/bills/${bill.id}/submit`);
    feed = (await u.get(`${H}/calendar?from=2026-07-10T00:00:00Z&to=2026-07-11T00:00:00Z`)).body;
    expect(feed).toEqual([
      { source: 'event', id: same.id, title: 'Same', kind: 'meeting', occurrence: 0, localStart: '2026-07-10T09:00', timezone: 'Europe/Paris', startUtc: '2026-07-10T07:00:00.000Z', endUtc: '2026-07-10T07:00:00.000Z', done: false },
      { source: 'bill', id: bill.id, title: 'Bill N1', kind: 'deadline', occurrence: 0, localStart: '2026-07-10T09:00', timezone: 'Europe/Paris', startUtc: '2026-07-10T07:00:00.000Z', endUtc: '2026-07-10T07:00:00.000Z', done: false },
    ]);
  });

  it('done flag and reminders', async () => {
    const { u, H } = await newHousehold(ts.base);
    const a = (await u.post(`${H}/events`, ev({ title: 'A', recurrence: { freq: 'weekly', interval: 1, count: 3 }, reminders: [60, 1440] }))).body;
    const b = (await u.post(`${H}/events`, ev({ title: 'B', start: '2026-05-10T11:00', reminders: [120] }))).body;
    await u.post(`${H}/events/${a.id}/complete`, { occurrence: 1 });
    const feed = (await u.get(`${H}/calendar?from=2026-05-01T00:00:00Z&to=2026-06-01T00:00:00Z`)).body;
    expect(feed.map((x: any) => [x.title, x.occurrence, x.done])).toEqual([['A', 0, false], ['B', 0, false], ['A', 1, true], ['A', 2, false]]);
    const rem = (await u.get(`${H}/reminders?from=2026-05-09T00:00:00Z&to=2026-05-25T00:00:00Z`)).body;
    // A k0 10:00 → 05-09T10:00 (1440), 05-10T09:00 (60); B 11:00 − 120 → 05-10T09:00 (later created → after A)
    // A k1 done; A k2 05-24T10:00 → 05-23T10:00, 05-24T09:00
    expect(rem).toEqual([
      { eventId: a.id, occurrence: 0, minutesBefore: 1440, fireAt: '2026-05-09T10:00:00.000Z' },
      { eventId: a.id, occurrence: 0, minutesBefore: 60, fireAt: '2026-05-10T09:00:00.000Z' },
      { eventId: b.id, occurrence: 0, minutesBefore: 120, fireAt: '2026-05-10T09:00:00.000Z' },
      { eventId: a.id, occurrence: 2, minutesBefore: 1440, fireAt: '2026-05-23T10:00:00.000Z' },
      { eventId: a.id, occurrence: 2, minutesBefore: 60, fireAt: '2026-05-24T09:00:00.000Z' },
    ]);
    // occurrence after `to`, reminder inside the window
    const only = (await u.get(`${H}/reminders?from=2026-05-23T00:00:00Z&to=2026-05-24T00:00:00Z`)).body;
    expect(only).toEqual([{ eventId: a.id, occurrence: 2, minutesBefore: 1440, fireAt: '2026-05-23T10:00:00.000Z' }]);
    // same instant, same event: minutesBefore descending
    const c = (await u.post(`${H}/events`, ev({ title: 'C', start: '2026-08-01T10:00', recurrence: { freq: 'weekly', interval: 1, count: 2 }, reminders: [0, 10080] }))).body;
    const r2 = (await u.get(`${H}/reminders?from=2026-08-08T09:00:00Z&to=2026-08-08T11:00:00Z`)).body;
    // k1 08-08T10:00 − 0 and k0... k0 is 08-01; k1 − 10080 = 08-01 → outside; only k1/0
    expect(r2).toEqual([{ eventId: c.id, occurrence: 1, minutesBefore: 0, fireAt: '2026-08-08T10:00:00.000Z' }]);
    const r3 = (await u.get(`${H}/reminders?from=2026-08-01T09:00:00Z&to=2026-08-01T11:00:00Z`)).body;
    // k0 − 0 = 08-01T10:00 and k1 − 10080 = 08-01T10:00 → same fireAt and event: minutesBefore desc
    expect(r3.map((x: any) => [x.occurrence, x.minutesBefore])).toEqual([[1, 10080], [0, 0]]);
  });
});

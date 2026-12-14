import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

describe('events', () => {
  it('CRUD, defaults, validation, complete/reopen, entity IN_USE', async () => {
    const h = await setupHousehold(ts);
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'Trust', type: 'trust' }, h.token)).body;
    const e = await ts.api(
      'POST',
      `${h.H}/events`,
      { title: 'Board', kind: 'meeting', start: '2026-03-02T10:00', timezone: 'Europe/Paris', durationMinutes: 60, entityId: ent.id, recurrence: { freq: 'weekly' }, reminders: [10, 60], completed: [3] },
      h.token,
    );
    expect(e.status).toBe(201);
    expect(e.body).toEqual({
      id: e.body.id, title: 'Board', kind: 'meeting', start: '2026-03-02T10:00', timezone: 'Europe/Paris', durationMinutes: 60, entityId: ent.id,
      recurrence: { freq: 'weekly', interval: 1, until: null, count: null }, reminders: [60, 10], completed: [], version: 1,
    });
    expect((await ts.api('POST', `${h.H}/events`, { title: 'X', kind: 'deadline', start: '2026-03-02T10:00', timezone: 'UTC', durationMinutes: 5 }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/events`, { title: 'X', kind: 'task', start: '2026-03-02T10:00', timezone: 'europe/paris' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/events`, { title: 'X', kind: 'task', start: '2026-03-02T10:00', timezone: 'UTC', entityId: '00000000-0000-4000-8000-000000000000' }, h.token)).status).toBe(404);

    const E = `${h.H}/events/${e.body.id}`;
    const c1 = await ts.api('POST', `${E}/complete`, { occurrence: 2 }, h.token);
    expect(c1.body).toMatchObject({ completed: [2], version: 2 });
    const c2 = await ts.api('POST', `${E}/complete`, { occurrence: 2 }, h.token);
    expect(c2.body).toMatchObject({ completed: [2], version: 2 });
    expect((await ts.api('POST', `${E}/complete`, { occurrence: -1 }, h.token)).status).toBe(400);
    const r1 = await ts.api('POST', `${E}/reopen`, { occurrence: 2 }, h.token);
    expect(r1.body).toMatchObject({ completed: [], version: 3 });

    const del = await ts.api('DELETE', `${h.H}/entities/${ent.id}`, undefined, h.token);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('IN_USE');
    const ch = await ts.api('GET', `${h.H}/changes?since=0`, undefined, h.token);
    expect(ch.body.changes.some((x: any) => x.entity === 'event')).toBe(true);
    const snap = await ts.api('GET', `${h.H}/snapshot?seq=${ch.body.cursor}`, undefined, h.token);
    expect(snap.body.events.map((x: any) => x.id)).toEqual([e.body.id]);
    expect(snap.body.events[0].completed).toEqual([]);
    expect(snap.body.vendors).toEqual([]);
    expect(snap.body.bills).toEqual([]);
  });

  it('feed with DST, bills, ordering; reminders', async () => {
    const h = await setupHousehold(ts);
    await ts.api('PATCH', h.H, { timezone: 'Europe/Paris' }, h.token);
    const ev = (
      await ts.api(
        'POST',
        `${h.H}/events`,
        { title: 'Night', kind: 'task', start: '2026-03-22T02:30', timezone: 'Europe/Paris', durationMinutes: 30, recurrence: { freq: 'weekly', count: 3 }, reminders: [60, 0] },
        h.token,
      )
    ).body;
    const feed = await ts.api('GET', `${h.H}/calendar?from=2026-03-20T00:00:00Z&to=2026-04-10T00:00:00Z`, undefined, h.token);
    expect(feed.status).toBe(200);
    expect(feed.body.map((x: any) => x.startUtc)).toEqual(['2026-03-22T01:30:00.000Z', '2026-03-29T01:30:00.000Z', '2026-04-05T00:30:00.000Z']);
    expect(feed.body[0]).toEqual({
      source: 'event', id: ev.id, title: 'Night', kind: 'task', occurrence: 0, localStart: '2026-03-22T02:30', timezone: 'Europe/Paris',
      startUtc: '2026-03-22T01:30:00.000Z', endUtc: '2026-03-22T02:00:00.000Z', done: false,
    });
    expect((await ts.api('GET', `${h.H}/calendar?from=2026-03-20T00:00:00Z&to=2026-03-10T00:00:00Z`, undefined, h.token)).status).toBe(400);
    expect((await ts.api('GET', `${h.H}/calendar?from=2026-01-01T00:00:00Z&to=2027-01-03T00:00:00Z`, undefined, h.token)).status).toBe(400);

    // bill in feed
    const food = await h.cat('Food');
    const acc = await h.acc('Main');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', defaultCategoryId: food.id }, h.token)).body;
    const b = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'B7', issueDate: '2026-03-01', dueDate: '2026-03-29', amount: 100 }, h.token)).body;
    let f2 = await ts.api('GET', `${h.H}/calendar?from=2026-03-29T00:00:00Z&to=2026-03-30T00:00:00Z`, undefined, h.token);
    expect(f2.body.map((x: any) => x.source)).toEqual(['event']); // draft bill not in feed
    await ts.api('POST', `${h.H}/bills/${b.id}/submit`, {}, h.token);
    f2 = await ts.api('GET', `${h.H}/calendar?from=2026-03-29T00:00:00Z&to=2026-03-30T00:00:00Z`, undefined, h.token);
    expect(f2.body[1]).toEqual({
      source: 'bill', id: b.id, title: 'Bill B7', kind: 'deadline', occurrence: 0, localStart: '2026-03-29T09:00', timezone: 'Europe/Paris',
      startUtc: '2026-03-29T07:00:00.000Z', endUtc: '2026-03-29T07:00:00.000Z', done: false,
    });

    await ts.api('POST', `${h.H}/events/${ev.id}/complete`, { occurrence: 1 }, h.token);
    const rem = await ts.api('GET', `${h.H}/reminders?from=2026-03-20T00:00:00Z&to=2026-04-10T00:00:00Z`, undefined, h.token);
    expect(rem.body).toEqual([
      { eventId: ev.id, occurrence: 0, minutesBefore: 60, fireAt: '2026-03-22T00:30:00.000Z' },
      { eventId: ev.id, occurrence: 0, minutesBefore: 0, fireAt: '2026-03-22T01:30:00.000Z' },
      { eventId: ev.id, occurrence: 2, minutesBefore: 60, fireAt: '2026-04-04T23:30:00.000Z' },
      { eventId: ev.id, occurrence: 2, minutesBefore: 0, fireAt: '2026-04-05T00:30:00.000Z' },
    ]);
  });
});

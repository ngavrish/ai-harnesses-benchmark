// CALENDAR.md: повторения 29–31, DST (разрыв/наложение), счета в ленте, напоминания, выполнение.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, req } from './h';

const ev = (H: any, b: any) => H.c('POST', '/events', { title: 'E', kind: 'meeting', durationMinutes: 60, ...b });
const cal = async (H: any, f: string, t: string) => ok(await H.c('GET', `/calendar?from=${f}&to=${t}`));
describe('calendar', () => {
  it('CAL01 DST gap and overlap: Paris, New York; Moscow without DST', async () => {
    const H = await hh('EUR', 'family');
    const w = ok(await ev(H, { start: '2026-03-22T02:30', timezone: 'Europe/Paris', recurrence: { freq: 'weekly', interval: 1, count: 3 } }), 201);
    expect(w).toMatchObject({ completed: [], reminders: [], entityId: null, recurrence: { freq: 'weekly', interval: 1, until: null, count: 3 } });
    expect((await cal(H, '2026-03-01T00:00:00Z', '2026-04-30T00:00:00Z')).map((x: any) => [x.localStart, x.startUtc, x.endUtc, x.occurrence])).toEqual([
      ['2026-03-22T02:30', '2026-03-22T01:30:00.000Z', '2026-03-22T02:30:00.000Z', 0], ['2026-03-29T02:30', '2026-03-29T01:30:00.000Z', '2026-03-29T02:30:00.000Z', 1], ['2026-04-05T02:30', '2026-04-05T00:30:00.000Z', '2026-04-05T01:30:00.000Z', 2]]);
    ok(await ev(H, { start: '2026-10-25T02:30', timezone: 'Europe/Paris' }), 201); ok(await ev(H, { start: '2026-11-01T01:30', timezone: 'America/New_York' }), 201);
    ok(await ev(H, { start: '2026-10-25T02:30', timezone: 'Europe/Moscow' }), 201);
    expect((await cal(H, '2026-10-01T00:00:00Z', '2026-11-30T00:00:00Z')).map((x: any) => [x.timezone, x.startUtc])).toEqual([
      ['Europe/Moscow', '2026-10-24T23:30:00.000Z'], ['Europe/Paris', '2026-10-25T00:30:00.000Z'], ['America/New_York', '2026-11-01T05:30:00.000Z']]);
  });
  it('CAL02 month-end and leap-day recurrence without drift; until/count', async () => {
    const H = await hh('EUR', 'family');
    ok(await ev(H, { start: '2026-01-31T10:00', timezone: 'Europe/Moscow', recurrence: { freq: 'monthly', interval: 1, count: 4 } }), 201);
    expect((await cal(H, '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z')).map((x: any) => x.startUtc)).toEqual(['2026-01-31T07:00:00.000Z', '2026-02-28T07:00:00.000Z', '2026-03-31T07:00:00.000Z', '2026-04-30T07:00:00.000Z']);
    const H2 = await hh('EUR', 'family');
    ok(await ev(H2, { kind: 'deadline', durationMinutes: 0, start: '2026-08-31T12:00', timezone: 'UTC', recurrence: { freq: 'monthly', interval: 2, until: '2027-02-28' } }), 201);
    expect((await cal(H2, '2026-08-01T00:00:00Z', '2027-07-01T00:00:00Z')).map((x: any) => x.localStart.slice(0, 10))).toEqual(['2026-08-31', '2026-10-31', '2026-12-31', '2027-02-28']);
    const H3 = await hh('EUR', 'family');
    ok(await ev(H3, { start: '2024-02-29T09:00', timezone: 'UTC', recurrence: { freq: 'yearly', interval: 1, until: null, count: null } }), 201);
    expect((await cal(H3, '2025-01-01T00:00:00Z', '2025-12-31T00:00:00Z')).map((x: any) => [x.localStart, x.occurrence])).toEqual([['2025-02-28T09:00', 1]]);
    expect((await cal(H3, '2028-01-01T00:00:00Z', '2028-12-31T00:00:00Z')).map((x: any) => x.localStart)).toEqual(['2028-02-29T09:00']);
    for (const b of [{ kind: 'deadline', durationMinutes: 30, start: '2026-01-01T10:00', timezone: 'UTC' }, { start: '2026-02-30T10:00', timezone: 'UTC' }, { start: '2026-01-01T24:00', timezone: 'UTC' },
      { start: '2026-01-01T10:00', timezone: 'Mars/Base' }, { start: '2026-01-01T10:00', timezone: 'UTC', recurrence: { freq: 'monthly', interval: 1, until: '2026-05-01', count: 2 } },
      { start: '2026-01-01T10:00', timezone: 'UTC', reminders: [5, 5] }, { start: '2026-01-01T10:00', timezone: 'UTC', recurrence: { freq: 'daily', interval: 1 } }]) err(await ev(H3, b), 400, 'VALIDATION');
    err(await H3.c('GET', '/calendar?from=2026-01-01T00:00:00Z&to=2027-01-03T00:00:00Z'), 400, 'VALIDATION');
  });
  it('CAL03 reminders across DST, completion, bills in the feed, sync ignores completed', async () => {
    const H = await hh('EUR', 'family'); ok(await H.c('PATCH', '', { timezone: 'Europe/Paris' }));
    const e = ok(await ev(H, { start: '2026-03-29T09:00', timezone: 'Europe/Paris', reminders: [60, 1440], recurrence: { freq: 'weekly', interval: 1, count: 2 } }), 201);
    expect(e.reminders).toEqual([1440, 60]);
    expect(ok(await H.c('GET', '/reminders?from=2026-03-27T00:00:00Z&to=2026-04-06T00:00:00Z'))).toEqual([
      { eventId: e.id, occurrence: 0, minutesBefore: 1440, fireAt: '2026-03-28T07:00:00.000Z' }, { eventId: e.id, occurrence: 0, minutesBefore: 60, fireAt: '2026-03-29T06:00:00.000Z' },
      { eventId: e.id, occurrence: 1, minutesBefore: 1440, fireAt: '2026-04-04T07:00:00.000Z' }, { eventId: e.id, occurrence: 1, minutesBefore: 60, fireAt: '2026-04-05T06:00:00.000Z' }]);
    const c = ok(await H.c('POST', `/events/${e.id}/complete`, { occurrence: 0 })); expect([c.completed, c.version]).toEqual([[0], 2]);
    expect(ok(await H.c('POST', `/events/${e.id}/complete`, { occurrence: 0 })).version).toBe(2); err(await H.c('POST', `/events/${e.id}/complete`, { occurrence: 2 }), 400, 'VALIDATION');
    expect(ok(await H.c('GET', '/reminders?from=2026-03-27T00:00:00Z&to=2026-04-06T00:00:00Z')).map((x: any) => x.occurrence)).toEqual([1, 1]);
    const s = ok(await H.c('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'event', action: 'update', id: e.id, baseVersion: 2, data: { completed: [], title: 'Board' } }] }));
    expect(s.results[0].entity).toMatchObject({ completed: [0], title: 'Board' });
    const acc = await H.acc('Ops', 'EUR', 100000); const cat = await H.cat('Fees');
    const v = ok(await H.c('POST', '/vendors', { name: 'Avocat', country: 'FR', defaultCategoryId: cat.id }), 201);
    const b = ok(await H.c('POST', '/bills', { vendorId: v.id, accountId: acc.id, number: 'H-9', issueDate: '2026-03-01', dueDate: '2026-04-05' , amount: 100 }), 201);
    ok(await H.c('POST', `/bills/${b.id}/submit`, {}));
    ok(await ev(H, { title: 'Same instant', start: '2026-04-05T09:00', timezone: 'Europe/Paris' }), 201);
    const f = await cal(H, '2026-03-29T00:00:00Z', '2026-04-06T00:00:00Z');
    expect(f.map((x: any) => [x.source, x.title, x.startUtc, x.done])).toEqual([['event', 'Board', '2026-03-29T07:00:00.000Z', true], ['event', 'Board', '2026-04-05T07:00:00.000Z', false],
      ['event', 'Same instant', '2026-04-05T07:00:00.000Z', false], ['bill', 'Bill H-9', '2026-04-05T07:00:00.000Z', false]]);
    expect(f[3]).toMatchObject({ id: b.id, kind: 'deadline', localStart: '2026-04-05T09:00', timezone: 'Europe/Paris', endUtc: '2026-04-05T07:00:00.000Z' });
    const bk = ok(await H.c('GET', '/backup')); const o = ok(await req(H.u.token, 'POST', '/api/households/restore', bk), 201);
    expect(ok(await req(H.u.token, 'GET', `/api/households/${o.id}/events`)).find((x: any) => x.title === 'Board')).toMatchObject({ completed: [0], reminders: [1440, 60] });
  });
});

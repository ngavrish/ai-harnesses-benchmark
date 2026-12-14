import { describe, it, expect } from 'vitest';
import {
  normalizeEvent, occurrenceDate, occurrenceLocalStart, isValidOccurrence, withCompleted, occurrencesBetween,
  parseWindow, buildFeed, listReminders, type CalEvent,
} from '../../src/lib/calendar.js';
import { LibError } from '../../src/lib/errors.js';

const base = { title: 'Tax', kind: 'meeting', start: '2026-03-22T02:30', timezone: 'Europe/Paris', durationMinutes: 60 };
const code = (fn: () => unknown): string | undefined => {
  try { fn(); } catch (e) { return e instanceof LibError ? e.code : 'OTHER'; }
  return undefined;
};

describe('normalizeEvent', () => {
  it('defaults and sorts reminders desc', () => {
    expect(normalizeEvent({ ...base, reminders: [10, 1440, 0] })).toEqual({
      ...base, entityId: null, recurrence: null, reminders: [1440, 10, 0],
    });
  });
  it('recurrence defaults', () => {
    expect(normalizeEvent({ ...base, recurrence: { freq: 'weekly', interval: 2 } }).recurrence)
      .toEqual({ freq: 'weekly', interval: 2, until: null, count: null });
  });
  it.each([
    [{ title: '' }], [{ title: 'x'.repeat(201) }], [{ kind: 'party' }], [{ start: '2026-02-30T10:00' }],
    [{ start: '2026-03-22T10:00:00' }], [{ timezone: 'Nowhere/City' }], [{ durationMinutes: 1441 }],
    [{ durationMinutes: 1.5 }], [{ kind: 'deadline', durationMinutes: 30 }], [{ reminders: [1, 1] }],
    [{ reminders: [1, 2, 3, 4, 5, 6] }], [{ reminders: [43201] }], [{ reminders: [-1] }],
    [{ recurrence: { freq: 'daily', interval: 1 } }], [{ recurrence: { freq: 'weekly', interval: 13 } }],
    [{ recurrence: { freq: 'weekly', interval: 1, count: 0 } }], [{ recurrence: { freq: 'weekly', interval: 1, count: 501 } }],
    [{ recurrence: { freq: 'weekly', interval: 1, count: 3, until: '2027-01-01' } }],
    [{ recurrence: { freq: 'weekly', interval: 1, until: '2026-03-21' } }], [{ entityId: 5 }],
  ])('rejects %j', (patch) => {
    expect(code(() => normalizeEvent({ ...base, ...patch }))).toBe('VALIDATION');
  });
  it('accepts edge values', () => {
    expect(normalizeEvent({ ...base, kind: 'deadline', durationMinutes: 0, reminders: [43200, 0, 1, 2, 3] }).reminders).toEqual([43200, 3, 2, 1, 0]);
    expect(normalizeEvent({ ...base, recurrence: { freq: 'weekly', interval: 1, until: '2026-03-22', count: null } }).recurrence?.until).toBe('2026-03-22');
  });
});

describe('occurrences', () => {
  it('monthly clamps from original day', () => {
    const r = { freq: 'monthly' as const, interval: 1, until: null, count: null };
    expect([0, 1, 2, 3, 12].map((k) => occurrenceDate('2026-01-31', r, k))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2027-01-31']);
    expect(occurrenceDate('2026-11-30', { ...r, interval: 3 }, 1)).toBe('2027-02-28');
  });
  it('yearly feb 29', () => {
    const r = { freq: 'yearly' as const, interval: 1, until: null, count: null };
    expect([1, 4].map((k) => occurrenceDate('2024-02-29', r, k))).toEqual(['2025-02-28', '2028-02-29']);
  });
  it('weekly interval', () => {
    expect(occurrenceDate('2026-12-28', { freq: 'weekly', interval: 2, until: null, count: null }, 1)).toBe('2027-01-11');
  });
  it('count/until bounds', () => {
    const ev = { start: '2026-01-31T10:00', recurrence: { freq: 'monthly' as const, interval: 1, until: null, count: 3 } };
    expect(occurrenceLocalStart(ev, 2)).toBe('2026-03-31T10:00');
    expect(occurrenceLocalStart(ev, 3)).toBeNull();
    const ev2 = { start: '2026-01-31T10:00', recurrence: { freq: 'monthly' as const, interval: 1, until: '2026-03-30', count: null } };
    expect(occurrenceLocalStart(ev2, 1)).toBe('2026-02-28T10:00');
    expect(occurrenceLocalStart(ev2, 2)).toBeNull();
    expect(isValidOccurrence({ start: '2026-01-01T00:00', recurrence: null }, 0)).toBe(true);
    expect(isValidOccurrence({ start: '2026-01-01T00:00', recurrence: null }, 1)).toBe(false);
    expect(isValidOccurrence(ev, -1)).toBe(false);
    expect(isValidOccurrence(ev, 1.5)).toBe(false);
    expect(isValidOccurrence(ev, '1')).toBe(false);
    expect(withCompleted([3, 1], 2, true)).toEqual([1, 2, 3]);
    expect(withCompleted([1, 2], 2, false)).toEqual([1]);
    expect(withCompleted([1, 2], 2, true)).toEqual([1, 2]);
  });
  it('skips ahead for far windows without losing occurrences', () => {
    const ev = { start: '2000-01-03T09:00', timezone: 'UTC', recurrence: { freq: 'weekly' as const, interval: 1, until: null, count: null } };
    const occ = occurrencesBetween(ev, Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 15));
    expect(occ.map((o) => o.localStart)).toEqual(['2026-01-05T09:00', '2026-01-12T09:00']);
    expect(occ[0].occurrence).toBe(1357);
  });
});

describe('parseWindow', () => {
  it('validates', () => {
    expect(parseWindow('2026-01-01T00:00:00Z', '2027-01-02T00:00:00.000Z').to.toISOString()).toBe('2027-01-02T00:00:00.000Z');
    expect(code(() => parseWindow('2026-01-01T00:00:00Z', '2027-01-02T00:00:01Z'))).toBe('VALIDATION');
    expect(code(() => parseWindow('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z'))).toBe('VALIDATION');
    expect(code(() => parseWindow('2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'))).toBe('VALIDATION');
    expect(code(() => parseWindow('yesterday', '2026-01-01T00:00:00Z'))).toBe('VALIDATION');
    expect(code(() => parseWindow(undefined, '2026-01-01T00:00:00Z'))).toBe('VALIDATION');
  });
});

const ev = (p: Partial<CalEvent>): CalEvent => ({
  id: 'e', title: 'T', kind: 'meeting', start: '2026-03-22T02:30', timezone: 'Europe/Paris', durationMinutes: 30,
  recurrence: null, reminders: [], completed: [], ...p,
});

describe('buildFeed', () => {
  it('DST gap occurrence and ordering', () => {
    const e1 = ev({ id: 'w', recurrence: { freq: 'weekly', interval: 1, until: null, count: null }, completed: [1] });
    const e2 = ev({ id: 'x', title: 'X', kind: 'task', start: '2026-03-29T03:30', durationMinutes: 0 });
    const feed = buildFeed({
      events: [e1, e2],
      bills: [
        { id: 'b1', number: 7, dueDate: '2026-03-29', status: 'pending' },
        { id: 'b2', number: 8, dueDate: '2026-03-29', status: 'paid' },
        { id: 'b3', number: 9, dueDate: '2026-03-20', status: 'approved' },
      ],
      householdTimezone: 'UTC',
      from: new Date('2026-03-20T00:00:00Z'),
      to: new Date('2026-04-06T00:00:00Z'),
    });
    expect(feed.map((f) => [f.source, f.id, f.occurrence, f.localStart, f.startUtc, f.endUtc, f.done])).toEqual([
      ['bill', 'b3', 0, '2026-03-20T09:00', '2026-03-20T09:00:00.000Z', '2026-03-20T09:00:00.000Z', false],
      ['event', 'w', 0, '2026-03-22T02:30', '2026-03-22T01:30:00.000Z', '2026-03-22T02:00:00.000Z', false],
      ['event', 'w', 1, '2026-03-29T02:30', '2026-03-29T01:30:00.000Z', '2026-03-29T02:00:00.000Z', true],
      ['event', 'x', 0, '2026-03-29T03:30', '2026-03-29T01:30:00.000Z', '2026-03-29T01:30:00.000Z', false],
      ['bill', 'b1', 0, '2026-03-29T09:00', '2026-03-29T09:00:00.000Z', '2026-03-29T09:00:00.000Z', false],
      ['event', 'w', 2, '2026-04-05T02:30', '2026-04-05T00:30:00.000Z', '2026-04-05T01:00:00.000Z', false],
    ]);
    expect(feed[0]).toMatchObject({ title: 'Bill 9', kind: 'deadline', timezone: 'UTC' });
  });
  it('event before bill at same instant; window end exclusive', () => {
    const e = ev({ id: 'e', start: '2026-05-01T09:00', timezone: 'UTC' });
    const feed = buildFeed({
      events: [e], bills: [{ id: 'b', number: 'A-1', dueDate: '2026-05-01', status: 'pending' }], householdTimezone: 'UTC',
      from: new Date('2026-05-01T09:00:00Z'), to: new Date('2026-05-01T09:00:01Z'),
    });
    expect(feed.map((f) => f.source)).toEqual(['event', 'bill']);
    expect(buildFeed({ events: [e], bills: [], householdTimezone: 'UTC', from: new Date('2026-05-01T08:00:00Z'), to: new Date('2026-05-01T09:00:00Z') })).toEqual([]);
  });
});

describe('listReminders', () => {
  it('fireAt window, completed skipped, ordering', () => {
    const a = ev({ id: 'a', start: '2026-06-01T10:00', timezone: 'UTC', reminders: [1440, 60, 0], recurrence: { freq: 'weekly', interval: 1, until: null, count: 3 }, completed: [1] });
    const b = ev({ id: 'b', start: '2026-06-01T10:00', timezone: 'UTC', reminders: [60] });
    const r = listReminders({ events: [a, b], from: new Date('2026-05-31T10:00:00Z'), to: new Date('2026-06-15T10:00:00Z') });
    expect(r).toEqual([
      { eventId: 'a', occurrence: 0, minutesBefore: 1440, fireAt: '2026-05-31T10:00:00.000Z' },
      { eventId: 'a', occurrence: 0, minutesBefore: 60, fireAt: '2026-06-01T09:00:00.000Z' },
      { eventId: 'b', occurrence: 0, minutesBefore: 60, fireAt: '2026-06-01T09:00:00.000Z' },
      { eventId: 'a', occurrence: 0, minutesBefore: 0, fireAt: '2026-06-01T10:00:00.000Z' },
      { eventId: 'a', occurrence: 2, minutesBefore: 1440, fireAt: '2026-06-14T10:00:00.000Z' },
      { eventId: 'a', occurrence: 2, minutesBefore: 60, fireAt: '2026-06-15T09:00:00.000Z' },
    ]);
  });
});

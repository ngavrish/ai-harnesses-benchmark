import { describe, it, expect } from 'vitest';
import {
  isValidTimeZone, isValidDate, isValidLocalDateTime, localToUtc, utcToLocal, todayIn, tzOffsetMinutes, weekdayOf, addDays,
} from '../../src/lib/tz.js';

describe('tz', () => {
  it('validates zones', () => {
    expect(isValidTimeZone('Europe/Paris')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('europe/paris')).toBe(false);
    expect(isValidTimeZone(42 as unknown as string)).toBe(false);
  });
  it('validates dates/local times', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2025-02-29')).toBe(false);
    expect(isValidDate('2025-13-01')).toBe(false);
    expect(isValidLocalDateTime('2026-03-29T02:30')).toBe(true);
    expect(isValidLocalDateTime('2026-03-29T24:00')).toBe(false);
    expect(isValidLocalDateTime('2026-03-29T23:60')).toBe(false);
    expect(isValidLocalDateTime('2026-03-29 23:00')).toBe(false);
  });
  it('local -> utc normal', () => {
    expect(localToUtc('Europe/Paris', '2026-01-15T10:00').toISOString()).toBe('2026-01-15T09:00:00.000Z');
    expect(localToUtc('Europe/Paris', '2026-07-15T10:00').toISOString()).toBe('2026-07-15T08:00:00.000Z');
    expect(localToUtc('Europe/Moscow', '2026-12-07T09:00').toISOString()).toBe('2026-12-07T06:00:00.000Z');
    expect(localToUtc('UTC', '2026-12-07T09:00').toISOString()).toBe('2026-12-07T09:00:00.000Z');
  });
  it('nonexistent time shifted forward by the gap', () => {
    expect(localToUtc('Europe/Paris', '2026-03-29T02:30').toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(localToUtc('Europe/Paris', '2026-03-29T02:00').toISOString()).toBe('2026-03-29T01:00:00.000Z');
    expect(localToUtc('Europe/Paris', '2026-03-29T03:00').toISOString()).toBe('2026-03-29T01:00:00.000Z');
    expect(localToUtc('America/New_York', '2026-03-08T02:30').toISOString()).toBe('2026-03-08T07:30:00.000Z');
  });
  it('ambiguous time -> earlier instant', () => {
    expect(localToUtc('Europe/Paris', '2026-10-25T02:30').toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(localToUtc('Europe/Paris', '2026-10-25T03:00').toISOString()).toBe('2026-10-25T02:00:00.000Z');
    expect(localToUtc('America/New_York', '2026-11-01T01:30').toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });
  it('utc -> local, offsets, today', () => {
    expect(utcToLocal('Europe/Paris', new Date('2026-03-29T01:30:00Z'))).toBe('2026-03-29T03:30');
    expect(utcToLocal('Europe/Paris', new Date('2026-10-25T01:30:00Z'))).toBe('2026-10-25T02:30');
    expect(tzOffsetMinutes('Europe/Paris', Date.UTC(2026, 6, 1))).toBe(120);
    expect(tzOffsetMinutes('Asia/Kolkata', Date.UTC(2026, 6, 1))).toBe(330);
    expect(todayIn('Europe/Moscow', new Date('2026-12-31T21:30:00Z'))).toBe('2027-01-01');
    expect(todayIn('America/New_York', new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });
  it('date helpers', () => {
    expect(weekdayOf('2026-12-07')).toBe(1);
    expect(weekdayOf('2026-12-06')).toBe(0);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });
});

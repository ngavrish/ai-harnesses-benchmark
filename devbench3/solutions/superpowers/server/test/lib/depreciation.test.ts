import { describe, it, expect } from 'vitest';
import { depreciationSchedule } from '../../src/lib/depreciation.js';
import { LibError } from '../../src/lib/errors.js';

describe('depreciationSchedule ru', () => {
  it('monthly from the month after service, R rounding of cumulative', () => {
    expect(depreciationSchedule('ru', 1000, '2026-01-15', 3)).toEqual([
      { period: '2026-02', date: '2026-02-28', amount: 333, cumulative: 333, netBookValue: 667 },
      { period: '2026-03', date: '2026-03-31', amount: 334, cumulative: 667, netBookValue: 333 },
      { period: '2026-04', date: '2026-04-30', amount: 333, cumulative: 1000, netBookValue: 0 },
    ]);
  });
  it('crosses year end, leap February', () => {
    const s = depreciationSchedule('ru', 100, '2027-12-31', 3);
    expect(s.map((p) => [p.period, p.date])).toEqual([
      ['2028-01', '2028-01-31'],
      ['2028-02', '2028-02-29'],
      ['2028-03', '2028-03-31'],
    ]);
    expect(s.map((p) => p.amount)).toEqual([33, 34, 33]);
  });
  it('zero amounts possible when cost < n', () => {
    const s = depreciationSchedule('ru', 1, '2026-01-01', 4);
    // R(0.25)=0, R(0.5)=1, R(0.75)=1, R(1)=1
    expect(s.map((p) => p.amount)).toEqual([0, 1, 0, 0]);
    expect(s[3].netBookValue).toBe(0);
  });
});

describe('depreciationSchedule fr', () => {
  it('prorata temporis 360-day year: service 2026-07-01, 24 months', () => {
    // s = 180, N = 720; c = 180, 540, 720
    expect(depreciationSchedule('fr', 36000, '2026-07-01', 24)).toEqual([
      { period: '2026', date: '2026-12-31', amount: 9000, cumulative: 9000, netBookValue: 27000 },
      { period: '2027', date: '2027-12-31', amount: 18000, cumulative: 27000, netBookValue: 9000 },
      { period: '2028', date: '2028-12-31', amount: 9000, cumulative: 36000, netBookValue: 0 },
    ]);
  });
  it('day 31 → s = 29 (Jan 31)', () => {
    // s = 29 → c1 = 331, N = 360
    const s = depreciationSchedule('fr', 36000, '2026-01-31', 12);
    expect(s.map((p) => [p.period, p.amount])).toEqual([
      ['2026', 33100],
      ['2027', 2900],
    ]);
  });
  it('March 31 uses min(31,30): s = 89', () => {
    // c1 = 271, N = 360
    const s = depreciationSchedule('fr', 360, '2026-03-31', 12);
    expect(s.map((p) => p.amount)).toEqual([271, 89]);
  });
  it('March 30 also s = 89', () => {
    expect(depreciationSchedule('fr', 360, '2026-03-30', 12).map((p) => p.amount)).toEqual([271, 89]);
  });
  it('one period when 360 − s ≥ N', () => {
    expect(depreciationSchedule('fr', 1000, '2026-01-01', 12)).toEqual([
      { period: '2026', date: '2026-12-31', amount: 1000, cumulative: 1000, netBookValue: 0 },
    ]);
    expect(depreciationSchedule('fr', 1000, '2026-06-01', 3)).toHaveLength(1);
  });
  it('rounding: cost 1000, N = 360·... with s = 359', () => {
    // 2026-12-30: s = 330 + 30 − 1 = 359 → c1 = 1, N = 30 (n = 1) → R(1000/30) = 33, then 967
    const s = depreciationSchedule('fr', 1000, '2026-12-30', 1);
    expect(s.map((p) => [p.period, p.amount, p.cumulative])).toEqual([
      ['2026', 33, 33],
      ['2027', 967, 1000],
    ]);
  });
  it('long life: many full 360-day years', () => {
    const s = depreciationSchedule('fr', 1200, '2026-01-01', 1200);
    expect(s).toHaveLength(100);
    expect(s.every((p) => p.amount === 12)).toBe(true);
  });
});

describe('depreciationSchedule validation', () => {
  it('rejects an impossible date (2026-02-30)', () => {
    expect(() => depreciationSchedule('fr', 1000, '2026-02-30', 12)).toThrow(LibError);
    expect(() => depreciationSchedule('ru', 1000, '2026-02-30', 12)).toThrow(LibError);
  });
  it('rejects bad cost / life', () => {
    expect(() => depreciationSchedule('ru', 0, '2026-01-01', 12)).toThrow(LibError);
    expect(() => depreciationSchedule('ru', 100, '2026-01-01', 0)).toThrow(LibError);
    expect(() => depreciationSchedule('ru', 100, '2026-01-01', 1201)).toThrow(LibError);
    expect(() => depreciationSchedule('ru', 1.5, '2026-01-01', 12)).toThrow(LibError);
  });
});

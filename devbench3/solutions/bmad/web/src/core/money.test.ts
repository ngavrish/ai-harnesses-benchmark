import { describe, expect, it } from 'vitest';
import { convert, divRound, formatAmount, parseAmount, parseIntStrict, parseRate } from './money';
import { addDays, currentMonth, isValidDate, isValidMonth, localTime, prevMonth, todayLocal } from './dates';

describe('money', () => {
  it('formats amounts', () => {
    expect(formatAmount(123450)).toBe('1234.50');
    expect(formatAmount(-5)).toBe('-0.05');
    expect(formatAmount(0)).toBe('0.00');
    expect(formatAmount(-123456)).toBe('-1234.56');
  });
  it('parses amounts', () => {
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('12.50')).toBe(1250);
    expect(parseAmount('-3.10', true)).toBe(-310);
    expect(parseAmount('-3.10')).toBeNull();
    expect(parseAmount('1.234')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('-0', true)).toBe(0);
  });
  it('parses ints and rates', () => {
    expect(parseIntStrict('42')).toBe(42);
    expect(parseIntStrict('-1')).toBeNull();
    expect(parseIntStrict('x')).toBeNull();
    expect(parseRate('0.92')).toBe(920000n);
    expect(parseRate('bad')).toBeNull();
  });
  it('converts with half away from zero', () => {
    expect(convert(1000, '0.920000')).toBe(920);
    expect(convert(1, '0.5')).toBe(1);
    expect(convert(-1, '0.5')).toBe(-1);
    expect(convert(3, '0.5')).toBe(2);
    expect(divRound(-7n, -2n)).toBe(4n);
    expect(() => convert(1, 'x')).toThrow();
  });
});

describe('dates', () => {
  it('validates dates and months', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2023-02-29')).toBe(false);
    expect(isValidDate('2023-13-01')).toBe(false);
    expect(isValidMonth('2026-03')).toBe(true);
    expect(isValidMonth('2026-13')).toBe(false);
    expect(prevMonth('2026-01')).toBe('2025-12');
    expect(prevMonth('2026-03')).toBe('2026-02');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(todayLocal(new Date(2026, 2, 5))).toBe('2026-03-05');
    expect(currentMonth(new Date(2026, 2, 5))).toBe('2026-03');
    expect(localTime('2026-03-10T08:00:00.000Z', 'Europe/Paris')).toBe('09:00');
  });
});

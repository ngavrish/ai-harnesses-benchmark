import { describe, expect, it } from 'vitest';
import { convertAmount, formatMoney, parseIntStrict, parseMoney, parseRate } from '../src/money';
import { add, effectivePercents, formatRat, parseDecimal, rat } from '../src/rat';

describe('money', () => {
  it('parses decimal input', () => {
    expect(parseMoney('12')).toBe(1200);
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney('12.50')).toBe(1250);
    expect(parseMoney(' 0.07 ')).toBe(7);
    expect(parseMoney('-3', true)).toBe(-300);
    expect(parseMoney('-3')).toBeNull();
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('1,5')).toBeNull();
  });
  it('formats minor units', () => {
    expect(formatMoney(-123450)).toBe('-1234.50');
    expect(formatMoney(5)).toBe('0.05');
    expect(formatMoney(0)).toBe('0.00');
    expect(formatMoney(-5)).toBe('-0.05');
    expect(formatMoney(100000000)).toBe('1000000.00');
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(undefined)).toBe('—');
  });
  it('converts with half away from zero rounding', () => {
    expect(convertAmount(1000, '0.920000')).toBe(920);
    expect(convertAmount(1, '0.5')).toBe(1);
    expect(convertAmount(-1, '0.5')).toBe(-1);
    expect(convertAmount(3, '0.333333')).toBe(1);
    expect(convertAmount(100, 'bad')).toBeNull();
    expect(parseRate('1.25')).toEqual([125n, 100n]);
    expect(parseRate('x')).toBeNull();
  });
  it('parses integers', () => {
    expect(parseIntStrict('42')).toBe(42);
    expect(parseIntStrict('-1')).toBe(-1);
    expect(parseIntStrict('1.5')).toBeNull();
  });
});

describe('rat', () => {
  it('formats and computes effective percents', () => {
    expect(formatRat(rat(1n, 3n), 6)).toBe('0.333333');
    expect(formatRat(rat(2n, 3n), 6)).toBe('0.666667');
    expect(formatRat(rat(-1n, 2n), 0)).toBe('-1');
    expect(formatRat(add(parseDecimal('25.5')!, parseDecimal('0.5')!), 2)).toBe('26.00');
    expect(parseDecimal('x')).toBeNull();
    const eff = effectivePercents('A', [
      { ownerId: 'A', ownedId: 'B', percent: '60' },
      { ownerId: 'B', ownedId: 'C', percent: '50' },
      { ownerId: 'A', ownedId: 'C', percent: '10' },
    ]);
    expect(formatRat(eff.A, 6)).toBe('100.000000');
    expect(formatRat(eff.B, 6)).toBe('60.000000');
    expect(formatRat(eff.C, 6)).toBe('40.000000');
  });
});

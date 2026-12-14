import { convert, formatMoney, parseAmount, prevMonth, divRoundHalfAway } from './money';

describe('money', () => {
  it('parses decimals to cents', () => {
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('12.50')).toBe(1250);
    expect(parseAmount('0.01')).toBe(1);
    expect(parseAmount(' 7 ')).toBe(700);
  });
  it('rejects bad input', () => {
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1,5')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('')).toBeNull();
  });
  it('handles negatives and empty when allowed', () => {
    expect(parseAmount('-1234.5', { allowNegative: true })).toBe(-123450);
    expect(parseAmount('', { allowEmpty: true })).toBe(0);
    expect(parseAmount('-0', { allowNegative: true })).toBe(0);
  });
  it('formats cents', () => {
    expect(formatMoney(-123450)).toBe('-1234.50');
    expect(formatMoney(5)).toBe('0.05');
    expect(formatMoney(0)).toBe('0.00');
    expect(formatMoney(-5)).toBe('-0.05');
    expect(formatMoney(100000)).toBe('1000.00');
    expect(formatMoney(null)).toBe('');
  });
  it('converts exactly with half away from zero', () => {
    expect(convert(1000, '0.920000')).toBe(920);
    expect(convert(1, '0.5')).toBe(1);
    expect(convert(-1, '0.5')).toBe(-1);
    expect(convert(3, '0.333333')).toBe(1);
    expect(convert(150, '1')).toBe(150);
    expect(divRoundHalfAway(-7n, -2n)).toBe(4n);
  });
  it('prev month', () => {
    expect(prevMonth('2026-01')).toBe('2025-12');
    expect(prevMonth('2026-03')).toBe('2026-02');
  });
});

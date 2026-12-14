import { describe, it, expect } from 'vitest';
import { frac, add, mul, parseDecimal, roundHalfAway, toFixed, cmp } from '../../src/lib/frac.js';

describe('frac', () => {
  it('arith + parse', () => {
    expect(add(frac(1, 3), frac(1, 6))).toEqual(frac(1, 2));
    expect(mul(parseDecimal('25.5'), frac(2))).toEqual(frac(51));
    expect(cmp(frac(1, 3), frac(1, 2))).toBe(-1);
  });
  it('round half away', () => {
    expect(roundHalfAway(frac(3, 2))).toBe(2n);
    expect(roundHalfAway(frac(-3, 2))).toBe(-2n);
    expect(roundHalfAway(frac(7, 5))).toBe(1n);
    expect(toFixed(frac(1, 3), 6)).toBe('0.333333');
    expect(toFixed(frac(2, 3), 6)).toBe('0.666667');
    expect(toFixed(frac(-1, 2000000), 6)).toBe('-0.000001');
    expect(toFixed(frac(100), 6)).toBe('100.000000');
  });
});

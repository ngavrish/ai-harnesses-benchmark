import { describe, it, expect } from 'vitest';
import { Rational, Q } from '../../src/lib/rational.js';

describe('Rational', () => {
  it('constructs from ints, bigints and decimal strings, normalized', () => {
    expect(Q(5).toString()).toBe('5');
    expect(Q(5n).toString()).toBe('5');
    expect(Q('12.50').toString()).toBe('25/2');
    expect(Q('-0.25').toString()).toBe('-1/4');
    expect(Q('+3').toString()).toBe('3');
    expect(Q('.5').toString()).toBe('1/2');
    expect(new Rational(6n, -4n).toString()).toBe('-3/2');
    expect(Rational.of(Q('1.5')).eq(Q('3/2'))).toBe(true);
    expect(Q('3/2').num).toBe(3n);
    expect(Q('3/2').den).toBe(2n);
  });

  it('rejects bad input', () => {
    expect(() => Q('abc')).toThrow();
    expect(() => Q('1.2.3')).toThrow();
    expect(() => Q(1.5)).toThrow();
    expect(() => new Rational(1n, 0n)).toThrow();
    expect(() => Q('1/0')).toThrow();
  });

  it('arithmetic', () => {
    expect(Q('0.1').add('0.2').eq(Q('0.3'))).toBe(true);
    expect(Q(1).sub(Q('1/3')).toString()).toBe('2/3');
    expect(Q('2/3').mul(3).toString()).toBe('2');
    expect(Q(1).div(3).toString()).toBe('1/3');
    expect(() => Q(1).div(0)).toThrow();
    expect(Q('1.01').pow(2).toString()).toBe('10201/10000');
    expect(Q(2).pow(0).toString()).toBe('1');
    expect(Q(2).pow(-2).toString()).toBe('1/4');
    expect(Q(-3).neg().toString()).toBe('3');
    expect(Q(-3).abs().toString()).toBe('3');
  });

  it('compare and sign', () => {
    expect(Q('1/3').cmp(Q('0.333'))).toBe(1);
    expect(Q('0.333').cmp(Q('1/3'))).toBe(-1);
    expect(Q(2).cmp(2)).toBe(0);
    expect(Q(-2).sign()).toBe(-1);
    expect(Q(0).sign()).toBe(0);
    expect(Q(3).sign()).toBe(1);
    expect(Q(1).lt(2)).toBe(true);
    expect(Q(1).lte(1)).toBe(true);
    expect(Q(2).gt(1)).toBe(true);
    expect(Q(2).gte(3)).toBe(false);
    expect(Q(0).isZero()).toBe(true);
    expect(Rational.min(Q(1), Q(2)).toString()).toBe('1');
    expect(Rational.max(Q(1), Q(2)).toString()).toBe('2');
  });

  it('rounding to integer', () => {
    expect(Q('2.5').roundHalfAwayFromZero()).toBe(3n);
    expect(Q('-2.5').roundHalfAwayFromZero()).toBe(-3n);
    expect(Q('2.4').roundHalfAwayFromZero()).toBe(2n);
    expect(Q('-2.6').roundHalfAwayFromZero()).toBe(-3n);
    expect(Q('2.5').roundHalfUp()).toBe(3n);
    expect(Q('-2.5').roundHalfUp()).toBe(-2n);
    expect(Q('-2.6').roundHalfUp()).toBe(-3n);
    expect(Q('-2.4').roundHalfUp()).toBe(-2n);
    expect(Q('2.9').floor()).toBe(2n);
    expect(Q('-2.1').floor()).toBe(-3n);
    expect(Q('-2').floor()).toBe(-2n);
    expect(Q('2.1').ceil()).toBe(3n);
    expect(Q('-2.1').ceil()).toBe(-2n);
    expect(Q(7).toNumber()).toBe(7);
    expect(Q('1/4').toNumber()).toBe(0.25);
    expect(Q(7).toInt()).toBe(7);
    expect(() => Q('1/2').toInt()).toThrow();
  });

  it('toFixed', () => {
    expect(Q('1/3').toFixed(4)).toBe('0.3333');
    expect(Q('2/3').toFixed(4)).toBe('0.6667');
    expect(Q('0.00005').toFixed(4, 'halfUp')).toBe('0.0001');
    expect(Q('-0.00005').toFixed(4, 'halfUp')).toBe('0.0000');
    expect(Q('-0.00005').toFixed(4, 'halfAwayFromZero')).toBe('-0.0001');
    expect(Q('-0.00004').toFixed(4)).toBe('0.0000');
    expect(Q('-1.5').toFixed(0)).toBe('-2');
    expect(Q('12.5').toFixed(2)).toBe('12.50');
    expect(Q('-12.345').toFixed(2, 'halfUp')).toBe('-12.34');
    expect(Q('1.999').toFixed(2, 'floor')).toBe('1.99');
    expect(Q('-1.991').toFixed(2, 'floor')).toBe('-2.00');
  });
});

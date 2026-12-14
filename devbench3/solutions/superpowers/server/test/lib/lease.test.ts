import { describe, expect, it } from 'vitest';
import { initialLiability, leasePlan, liabilitySplit, monthlyRate, paymentDates, presentValue, type LeaseModCalc } from '../../src/lib/lease.js';
import { frac } from '../../src/lib/frac.js';

const base = { startDate: '2026-01-31', termMonths: 3, payment: 1000, annualRate: '12', initialLiability: 2941 };
const mod = (o: Partial<LeaseModCalc>): LeaseModCalc => ({ j: 1, payment: 500, annualRate: '0', termMonths: 4, liability: 1500, difference: -470, bookDifference: 470, ...o });

describe('lease lib (CHANGE3 §1–3)', () => {
  it('present value and initial liability', () => {
    expect(monthlyRate('12')).toEqual(frac(1, 100));
    expect(monthlyRate('7.5')).toEqual(frac(75, 12000));
    expect(initialLiability(10000, '12', 12)).toBe(112551);
    expect(initialLiability(1000, '12', 3)).toBe(2941);
    expect(initialLiability(1000, '0', 7)).toBe(7000);
    expect(presentValue(1000, frac(0), 3)).toEqual(frac(3000));
    expect(initialLiability(1, '99.9999', 600)).toBe(12);
  });

  it('payment dates clamp the day', () => {
    expect(paymentDates('2026-01-31', 4)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(paymentDates('2027-12-15', 1)).toEqual(['2028-01-15']);
  });

  it('schedule without modifications', () => {
    const p = leasePlan(base, 2941, []);
    expect(p.rows).toEqual([
      { n: 1, date: '2026-02-28', opening: 2941, interest: 29, payment: 1000, principal: 971, closing: 1970, depreciation: 980 },
      { n: 2, date: '2026-03-31', opening: 1970, interest: 20, payment: 1000, principal: 980, closing: 990, depreciation: 981 },
      { n: 3, date: '2026-04-30', opening: 990, interest: 10, payment: 1000, principal: 990, closing: 0, depreciation: 980 },
    ]);
    expect(p.carryingAt(1)).toBe(1961);
    expect(p.carryingAt(0)).toBe(2941);
  });

  it('last row pays opening + interest; payment capped by opening + interest', () => {
    const small = leasePlan({ ...base, payment: 100, initialLiability: 1000 }, 0, []).rows;
    expect(small[2]).toMatchObject({ opening: 819, interest: 8, payment: 827, principal: 819, closing: 0, depreciation: 0 });
    const big = leasePlan({ ...base, payment: 5000, initialLiability: 2941 }, 10, []).rows;
    expect(big[0]).toMatchObject({ payment: 2970, principal: 2941, closing: 0 });
    expect(big[1]).toMatchObject({ opening: 0, interest: 0, payment: 0, principal: 0, closing: 0 });
  });

  it('modification with Δ < 0 within carrying amount', () => {
    const p = leasePlan(base, 2941, [mod({})]);
    expect(p.rows.map((r) => [r.n, r.date, r.opening, r.interest, r.payment, r.principal, r.closing, r.depreciation])).toEqual([
      [1, '2026-02-28', 2941, 29, 1000, 971, 1970, 980],
      [2, '2026-03-31', 1500, 0, 500, 500, 1000, 497],
      [3, '2026-04-30', 1000, 0, 500, 500, 500, 497],
      [4, '2026-05-31', 500, 0, 500, 500, 0, 497],
    ]);
    expect(p.assetChanges).toEqual([-470]);
    expect(p.carryingAt(1)).toBe(1491);
  });

  it('modification with Δ < 0 larger than carrying amount and Δ > 0', () => {
    const p = leasePlan(base, 2941, [mod({ payment: 1, termMonths: 2, liability: 1, difference: -1969, bookDifference: 1969 })]);
    expect(p.assetChanges).toEqual([-1961]);
    expect(p.rows[1]).toMatchObject({ opening: 1, payment: 1, closing: 0, depreciation: 0 });
    const q = leasePlan(base, 2941, [mod({ payment: 1000, termMonths: 5, liability: 4000, difference: 2030, bookDifference: 2030 })]);
    expect(q.assetChanges).toEqual([2030]);
    expect(q.rows.slice(1).map((r) => r.depreciation)).toEqual([998, 998, 997, 998]);
  });

  it('second modification at the same row overrides the first', () => {
    const p = leasePlan(base, 2941, [mod({}), mod({ payment: 750, termMonths: 3, liability: 1500, difference: 0, bookDifference: 0 })]);
    expect(p.assetChanges).toEqual([-470, 0]);
    expect(p.rows.slice(1).map((r) => [r.payment, r.depreciation])).toEqual([[750, 746], [750, 745]]);
  });

  it('liability split', () => {
    const rows = leasePlan(base, 2941, []).rows;
    expect(liabilitySplit(rows, 2941, '2026-01-31', '2026-01-30')).toEqual({ balance: 0, shortTerm: 0, longTerm: 0 });
    expect(liabilitySplit(rows, 2941, '2026-01-31', '2026-01-31')).toEqual({ balance: 2941, shortTerm: 2941, longTerm: 0 });
    expect(liabilitySplit(rows, 2941, '2026-01-31', '2026-03-31')).toEqual({ balance: 990, shortTerm: 990, longTerm: 0 });
    const long = leasePlan({ ...base, termMonths: 24, payment: 100, initialLiability: 2124 }, 0, []).rows;
    const s = liabilitySplit(long, 2124, '2026-01-31', '2026-01-31');
    expect(s.balance).toBe(2124);
    expect(s.shortTerm).toBe(long.slice(0, 12).reduce((a, r) => a + r.principal, 0));
    expect(s.longTerm).toBe(2124 - s.shortTerm);
  });
});

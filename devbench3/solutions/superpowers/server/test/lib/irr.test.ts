import { describe, it, expect } from 'vitest';
import {
  irr,
  irrRate,
  daysBetween,
  doubleToRational,
  fundMetrics,
  monthReturn,
  twr,
  performanceIrr,
  performanceReport,
} from '../../src/lib/irr.js';
import { Q } from '../../src/lib/rational.js';

function npv(r: number, flows: { date: string; amount: number }[]): number {
  const t0 = flows.map((f) => f.date).sort()[0];
  return flows.reduce((a, f) => a + f.amount / Math.pow(1 + r, daysBetween(t0, f.date) / 365), 0);
}

describe('helpers', () => {
  it('daysBetween', () => {
    expect(daysBetween('2021-01-01', '2022-01-01')).toBe(365);
    expect(daysBetween('2020-01-01', '2021-01-01')).toBe(366);
    expect(daysBetween('2020-03-01', '2020-02-28')).toBe(-2);
  });
  it('doubleToRational is exact', () => {
    expect(doubleToRational(0.5).toString()).toBe('1/2');
    expect(doubleToRational(-3).toString()).toBe('-3');
    expect(doubleToRational(0).toString()).toBe('0');
    expect(doubleToRational(0.1).toString()).toBe('3602879701896397/36028797018963968');
    expect(() => doubleToRational(NaN)).toThrow();
  });
});

describe('irr', () => {
  it('10% over one 365-day year', () => {
    expect(irr([{ date: '2021-01-01', amount: -1000 }, { date: '2022-01-01', amount: 1100 }])).toBe('0.1000');
  });
  it('10% over two years, unordered input', () => {
    expect(irr([{ date: '2023-01-01', amount: 1210 }, { date: '2021-01-01', amount: -1000 }])).toBe('0.1000');
  });
  it('negative return', () => {
    expect(irr([{ date: '2021-01-01', amount: -1000 }, { date: '2022-01-01', amount: 500 }])).toBe('-0.5000');
  });
  it('rate solves NPV = 0 for irregular flows', () => {
    const flows = [
      { date: '2020-01-01', amount: -400000 },
      { date: '2020-06-15', amount: -10000 },
      { date: '2021-03-01', amount: 100000 },
      { date: '2022-01-01', amount: 450000 },
    ];
    const r = irrRate(flows)!;
    expect(Math.abs(npv(r, flows))).toBeLessThan(1e-6);
    expect(irr(flows)).toBe(Q(String(r.toFixed(10))).toFixed(4));
  });
  it('null when fewer than two non-zero flows or same sign at both ends', () => {
    expect(irr([])).toBeNull();
    expect(irr([{ date: '2021-01-01', amount: -1000 }])).toBeNull();
    expect(irr([{ date: '2021-01-01', amount: -1000 }, { date: '2021-02-01', amount: 0 }])).toBeNull();
    expect(irr([{ date: '2021-01-01', amount: -1000 }, { date: '2022-01-01', amount: -5 }])).toBeNull();
    expect(irr([{ date: '2021-01-01', amount: -1000 }, { date: '2022-01-01', amount: 100000000 }])).toBeNull(); // > 1000%
  });
  it('accepts rational amounts', () => {
    expect(irr([{ date: '2021-01-01', amount: Q(-1000) }, { date: '2022-01-01', amount: Q(1100) }])).toBe('0.1000');
  });
});

describe('fundMetrics', () => {
  const flows = [
    { date: '2020-01-01', type: 'call' as const, amount: 400000 },
    { date: '2020-01-01', type: 'fee' as const, amount: 10000 },
    { date: '2021-01-01', type: 'distribution' as const, amount: 100000 },
    { date: '2030-01-01', type: 'call' as const, amount: 999 }, // after asOf
  ];
  it('computes aggregates and ratios (4 dp half up)', () => {
    const m = fundMetrics({ commitment: 1000000, flows, nav: 500000, asOf: '2022-01-01' });
    expect(m).toMatchObject({
      called: 400000,
      fees: 10000,
      paidIn: 410000,
      distributed: 100000,
      unfunded: 600000,
      nav: 500000,
      dpi: '0.2439',
      rvpi: '1.2195',
      tvpi: '1.4634',
    });
    const r = Number(m.irr);
    const cf = [
      { date: '2020-01-01', amount: -410000 },
      { date: '2021-01-01', amount: 100000 },
      { date: '2022-01-01', amount: 500000 },
    ];
    expect(m.irr).toBe(irr(cf));
    expect(Math.abs(npv(r, cf))).toBeLessThan(100);
  });
  it('half-up rounding of ratios', () => {
    const m = fundMetrics({ commitment: 1, flows: [{ date: '2020-01-01', type: 'call', amount: 20000 }, { date: '2020-02-01', type: 'distribution', amount: 1 }], nav: 0, asOf: '2020-12-31' });
    expect(m.dpi).toBe('0.0001');
    expect(m.rvpi).toBe('0.0000');
    expect(m.unfunded).toBe(0);
  });
  it('nulls when paidIn = 0, nav excluded from irr when 0', () => {
    const m = fundMetrics({ commitment: 1000, flows: [], nav: 0, asOf: '2020-01-01' });
    expect(m).toEqual({ called: 0, fees: 0, paidIn: 0, distributed: 0, unfunded: 1000, nav: 0, dpi: null, rvpi: null, tvpi: null, irr: null });
  });
});

describe('performance', () => {
  it('monthReturn: Modified Dietz with end-of-day flows', () => {
    const r = monthReturn({ bmv: 1000, emv: 1150, flows: [{ day: 16, amount: 100 }], daysInMonth: 30 });
    expect(r.cf).toBe(100);
    expect(r.R!.toString()).toBe('15/314');
    expect(r.return).toBe('0.047771');
  });
  it('monthReturn: flow on last day has zero weight', () => {
    const r = monthReturn({ bmv: 1000, emv: 1200, flows: [{ day: 31, amount: 100 }], daysInMonth: 31 });
    expect(r.return).toBe('0.100000');
  });
  it('monthReturn: null when denominator ≤ 0; negative rounding away from zero', () => {
    expect(monthReturn({ bmv: 0, emv: 0, flows: [], daysInMonth: 30 }).return).toBeNull();
    expect(monthReturn({ bmv: 0, emv: 100, flows: [{ day: 30, amount: 100 }], daysInMonth: 30 }).R).toBeNull();
    // -1/2000000*... : R = -0.0000005 exactly → "-0.000001"
    expect(monthReturn({ bmv: 2000000, emv: 1999999, flows: [], daysInMonth: 30 }).return).toBe('-0.000001');
  });
  it('twr: product of (1+R) − 1, null if any null', () => {
    expect(twr([Q('0.1'), Q('-0.05')])).toBe('0.045000');
    expect(twr([Q('0.1'), null])).toBeNull();
  });
  it('performanceIrr: investor flows with reversed signs', () => {
    expect(
      performanceIrr({ startDate: '2020-12-31', bmv: 1000, flows: [], endDate: '2021-12-31', emv: 1100 }),
    ).toBe('0.1000');
    // deposit on start date only: -1000 (bmv 0 skipped) then +1100
    expect(
      performanceIrr({ startDate: '2020-12-31', bmv: 0, flows: [{ date: '2020-12-31', amount: 1000 }], endDate: '2021-12-31', emv: 1100 }),
    ).toBe('0.1000');
    expect(performanceIrr({ startDate: '2020-12-31', bmv: 0, flows: [], endDate: '2021-12-31', emv: 1100 })).toBeNull();
  });
  it('performanceReport assembles months, twr and irr', () => {
    const rep = performanceReport([
      { month: '2021-01', bmv: 1000, emv: 1100, flows: [] },
      { month: '2021-02', bmv: 1100, emv: 1300, flows: [{ date: '2021-02-28', amount: 100 }, { date: '2021-02-14', amount: -50 }] },
    ]);
    expect(rep.months[0]).toEqual({ month: '2021-01', bmv: 1000, emv: 1100, flows: 0, return: '0.100000' });
    // CF = 50; W = -50 × 14/28 = -25 → R = (1300-1100-50)/(1100-25) = 150/1075
    expect(rep.months[1]).toEqual({ month: '2021-02', bmv: 1100, emv: 1300, flows: 50, return: Q(150).div(1075).toFixed(6) });
    expect(rep.twr).toBe(Q('1.1').mul(Q(1).add(Q(150).div(1075))).sub(1).toFixed(6));
    const expectedIrr = irr([
      { date: '2020-12-31', amount: -1000 },
      { date: '2021-02-28', amount: -100 },
      { date: '2021-02-14', amount: 50 },
      { date: '2021-02-28', amount: 1300 },
    ]);
    expect(rep.irr).toBe(expectedIrr);
    expect(rep.irr).not.toBeNull();
  });
});

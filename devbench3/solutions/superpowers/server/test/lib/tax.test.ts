import { describe, it, expect } from 'vitest';
import { ndfl, frIr, frIfi, LibError } from '../../src/lib/tax.js';

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(LibError);
    return (e as LibError).code;
  }
  return undefined;
}

const RES_BASIS = ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'];
const NONRES_BASIS = ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'];

describe('ndfl', () => {
  it('resident main 3 000 000 ₽ → 402 000 ₽', () => {
    expect(ndfl({ year: 2026, resident: true, main: 300000000, investment: 0 })).toEqual({
      year: 2026,
      main: { base: 300000000, tax: 40200000, parts: [{ rate: 13, amount: 240000000 }, { rate: 15, amount: 60000000 }] },
      investment: { base: 0, tax: 0, parts: [] },
      total: 40200000,
      basis: RES_BASIS,
    });
  });

  it('resident main 60 M ₽ uses all five brackets', () => {
    const r = ndfl({ year: 2025, resident: true, main: 6000000000, investment: 0 });
    expect(r.main.parts).toEqual([
      { rate: 13, amount: 240000000 },
      { rate: 15, amount: 260000000 },
      { rate: 18, amount: 1500000000 },
      { rate: 20, amount: 3000000000 },
      { rate: 22, amount: 1000000000 },
    ]);
    expect(r.main.tax).toBe(1160200000); // 11 602 000 ₽
  });

  it('bracket edge: exactly 2.4M ₽ is all 13%', () => {
    expect(ndfl({ year: 2026, resident: true, main: 240000000, investment: 0 }).main.parts).toEqual([{ rate: 13, amount: 240000000 }]);
  });

  it('investment base: 13% / 15%', () => {
    const r = ndfl({ year: 2026, resident: true, main: 100000, investment: 250000000 });
    expect(r.investment).toEqual({ base: 250000000, tax: 31200000 + 1500000, parts: [{ rate: 13, amount: 240000000 }, { rate: 15, amount: 10000000 }] });
    expect(r.main).toEqual({ base: 100000, tax: 13000, parts: [{ rate: 13, amount: 100000 }] });
    expect(r.total).toBe(13000 + 32700000);
  });

  it('rounds each tax to whole rubles, 50 kopecks up', () => {
    expect(ndfl({ year: 2026, resident: true, main: 5000, investment: 0 }).main.tax).toBe(700); // 6.50 ₽ → 7 ₽
    expect(ndfl({ year: 2026, resident: true, main: 1150, investment: 0 }).main.tax).toBe(100); // 1.495 ₽ → 1 ₽
    expect(ndfl({ year: 2026, resident: true, main: 300, investment: 0 }).main.tax).toBe(0); // 0.39 ₽ → 0
    expect(ndfl({ year: 2026, resident: true, main: 5000, investment: 5000 }).total).toBe(1400);
  });

  it('non-resident: 30% single part; investment must be 0', () => {
    expect(ndfl({ year: 2026, resident: false, main: 100000, investment: 0 })).toEqual({
      year: 2026,
      main: { base: 100000, tax: 30000, parts: [{ rate: 30, amount: 100000 }] },
      investment: { base: 0, tax: 0, parts: [] },
      total: 30000,
      basis: NONRES_BASIS,
    });
    expect(ndfl({ year: 2026, resident: false, main: 0, investment: 0 }).main.parts).toEqual([]);
    expect(code(() => ndfl({ year: 2026, resident: false, main: 100, investment: 1 }))).toBe('UNSUPPORTED');
  });

  it('validation and year', () => {
    expect(code(() => ndfl({ year: 2024, resident: true, main: 0, investment: 0 }))).toBe('UNSUPPORTED_YEAR');
    expect(code(() => ndfl({ year: 2027, resident: true, main: 0, investment: 0 }))).toBe('UNSUPPORTED_YEAR');
    expect(code(() => ndfl({ year: '2026', resident: true, main: 0, investment: 0 }))).toBe('VALIDATION');
    expect(code(() => ndfl({ year: 2026, resident: 'yes', main: 0, investment: 0 }))).toBe('VALIDATION');
    expect(code(() => ndfl({ year: 2026, resident: true, main: -1, investment: 0 }))).toBe('VALIDATION');
    expect(code(() => ndfl({ year: 2026, resident: true, main: 1.5, investment: 0 }))).toBe('VALIDATION');
    expect(code(() => ndfl({ year: 2026, resident: true, main: 0 }))).toBe('VALIDATION');
    expect(code(() => ndfl(null))).toBe('VALIDATION');
    expect(code(() => ndfl([]))).toBe('VALIDATION');
  });
});

const IR_BASIS = ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'];

describe('frIr', () => {
  it('single 30 000 €, 1 part → 2104', () => {
    // T = 11% × (29579 − 11600) + 30% × (30000 − 29579) = 1977.69 + 126.30 = 2103.99
    expect(frIr({ year: 2025, income: 30000, situation: 'single', parts: '1' })).toEqual({
      year: 2025,
      income: 30000,
      parts: '1',
      gross: 2104,
      decote: 0,
      net: 2104,
      capApplied: false,
      basis: IR_BASIS,
    });
  });

  it('décote for small tax', () => {
    // T = 924; décote = 897 − 0.4525 × 924 = 478.89 → 479
    expect(frIr({ year: 2025, income: 20000, situation: 'single', parts: '1' })).toMatchObject({ gross: 924, decote: 479, net: 445 });
  });

  it('décote capped at gross', () => {
    expect(frIr({ year: 2025, income: 12000, situation: 'single', parts: '1' })).toMatchObject({ gross: 44, decote: 44, net: 0 });
    expect(frIr({ year: 2025, income: 0, situation: 'single', parts: '1' })).toMatchObject({ gross: 0, decote: 0, net: 0 });
  });

  it('couple 60 000 €, 2 parts', () => {
    expect(frIr({ year: 2025, income: 60000, situation: 'couple', parts: '2' })).toMatchObject({ gross: 4208, decote: 0, net: 4208, capApplied: false });
  });

  it('plafonnement du quotient familial', () => {
    // I(3) = 3 × T(33333.33) = 9311.97; I(2) − 2 × 1807 = 16207.98 − 3614 = 12593.98
    expect(frIr({ year: 2025, income: 100000, situation: 'couple', parts: '3' })).toMatchObject({ gross: 12594, capApplied: true, parts: '3' });
    // half part, no cap at low income
    const r = frIr({ year: 2025, income: 20000, situation: 'single', parts: '1.5' }); // I(1.5) = 286 > 924 − 1807
    expect(r.capApplied).toBe(false);
  });

  it('top bracket 45%', () => {
    // T(200000) = 1977.69 + 0.30×54998 + 0.41×97340 + 0.45×18083 = 1977.69 + 16499.4 + 39909.4 + 8137.35 = 66523.84
    expect(frIr({ year: 2025, income: 200000, situation: 'single', parts: '1' }).gross).toBe(66524);
  });

  it('validation', () => {
    const ok = { year: 2025, income: 1000, situation: 'single', parts: '1' };
    expect(code(() => frIr({ ...ok, year: 2026 }))).toBe('UNSUPPORTED_YEAR');
    expect(code(() => frIr({ ...ok, year: 'x' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, income: -1 }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, situation: 'parent' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, parts: 1 }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, parts: '1.25' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, parts: '0.5' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, situation: 'couple', parts: '1.5' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, parts: '20.5' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, parts: 'abc' }))).toBe('VALIDATION');
    expect(code(() => frIr({ ...ok, parts: '' }))).toBe('VALIDATION');
    expect(frIr({ ...ok, parts: '20' }).parts).toBe('20');
    expect(frIr({ ...ok, parts: '2.0' }).parts).toBe('2.0');
  });
});

const IFI_BASIS = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];

describe('frIfi', () => {
  it('main residence abattement 30%, above threshold, no décote ≥ 1.4M', () => {
    expect(
      frIfi({ year: 2026, assets: [{ value: 1000000, mainResidence: true }, { value: 1000000, mainResidence: false }], debts: 0 }),
    ).toEqual({ year: 2026, netTaxable: 1700000, gross: 5300, decote: 0, tax: 5300, basis: IFI_BASIS });
  });

  it('décote between 1.3M and 1.4M', () => {
    // gross = 2500 + 0.7% × 50000 = 2850; décote = 17500 − 1.25% × 1 350 000 = 625
    expect(frIfi({ year: 2026, assets: [{ value: 1400000, mainResidence: false }], debts: 50000 })).toMatchObject({
      netTaxable: 1350000,
      gross: 2850,
      decote: 625,
      tax: 2225,
    });
  });

  it('tax rounded from exact values', () => {
    // gross = 2500.007, décote = 1249.9875 → tax = round(1250.0195) = 1250
    expect(frIfi({ year: 2026, assets: [{ value: 1300001, mainResidence: false }], debts: 0 })).toMatchObject({
      netTaxable: 1300001,
      gross: 2500,
      decote: 1250,
      tax: 1250,
    });
  });

  it('floors netTaxable; at or below 1.3M no tax; never negative', () => {
    expect(frIfi({ year: 2026, assets: [{ value: 1000001, mainResidence: true }], debts: 0 }).netTaxable).toBe(700000);
    expect(frIfi({ year: 2026, assets: [{ value: 1300000, mainResidence: false }], debts: 0 })).toMatchObject({ gross: 0, decote: 0, tax: 0 });
    expect(frIfi({ year: 2026, assets: [{ value: 100, mainResidence: false }], debts: 1000 }).netTaxable).toBe(0);
    expect(frIfi({ year: 2026, assets: [], debts: 0 }).netTaxable).toBe(0);
  });

  it('all brackets', () => {
    // 12M: 2500 + 0.007×1.27M + 0.01×2.43M + 0.0125×5M + 0.015×2M = 2500 + 8890 + 24300 + 62500 + 30000 = 128190
    expect(frIfi({ year: 2026, assets: [{ value: 12000000, mainResidence: false }], debts: 0 })).toMatchObject({ gross: 128190, tax: 128190 });
  });

  it('validation', () => {
    expect(code(() => frIfi({ year: 2025, assets: [], debts: 0 }))).toBe('UNSUPPORTED_YEAR');
    expect(code(() => frIfi({ year: 2026, assets: {}, debts: 0 }))).toBe('VALIDATION');
    expect(code(() => frIfi({ year: 2026, assets: [{ value: -1, mainResidence: false }], debts: 0 }))).toBe('VALIDATION');
    expect(code(() => frIfi({ year: 2026, assets: [{ value: 1 }], debts: 0 }))).toBe('VALIDATION');
    expect(code(() => frIfi({ year: 2026, assets: [null], debts: 0 }))).toBe('VALIDATION');
    expect(code(() => frIfi({ year: 2026, assets: [], debts: -5 }))).toBe('VALIDATION');
    expect(
      code(() => frIfi({ year: 2026, assets: [{ value: 1, mainResidence: true }, { value: 2, mainResidence: true }], debts: 0 })),
    ).toBe('VALIDATION');
  });
});

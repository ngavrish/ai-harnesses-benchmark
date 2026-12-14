import { describe, it, expect } from 'vitest';
import {
  grossOf,
  ndflResident,
  ruWithholding,
  frWithholding,
  heldAtLeast50,
  sumPercents,
} from '../../src/lib/dividends.js';

describe('grossOf', () => {
  it('R(amount × p / 100)', () => {
    expect(grossOf(1000000, '33.3333')).toBe(333333);
    expect(grossOf(1000000, '100')).toBe(1000000);
    expect(grossOf(3, '50')).toBe(2); // 1.5 → 2 (half up)
    expect(grossOf(1, '49.9999')).toBe(0);
  });
});

describe('ndflResident', () => {
  it('13 % below threshold', () => {
    expect(ndflResident(0, 100000)).toEqual({ kind: 'ndfl', rate: '13', amount: 13000 });
  });
  it('crossing the 240 000 000 threshold → 13/15', () => {
    // Rr(T(241e6)) − Rr(T(239e6)) = 31 350 000 − 31 070 000
    expect(ndflResident(239000000, 2000000)).toEqual({ kind: 'ndfl', rate: '13/15', amount: 280000 });
  });
  it('exactly at threshold stays 13', () => {
    expect(ndflResident(239000000, 1000000)).toEqual({ kind: 'ndfl', rate: '13', amount: 130000 });
  });
  it('B ≥ threshold → 15, 15 kop rounds to 0', () => {
    expect(ndflResident(240000000, 100)).toEqual({ kind: 'ndfl', rate: '15', amount: 0 });
  });
  it('ruble rounding: < 50 kop dropped, ≥ 50 kop → ruble', () => {
    // T(377) = 49.01 kop → 0; T(385) = 50.05 kop → 100
    expect(ndflResident(0, 377).amount).toBe(0);
    expect(ndflResident(0, 385).amount).toBe(100);
    // over threshold: 15 % of 330 = 49.5 → 0; of 340 = 51 → 100
    expect(ndflResident(240000000, 330).amount).toBe(0);
    expect(ndflResident(240000000, 340).amount).toBe(100);
    // exactly 50 kop: 13 % of 5000 kop = 650 kop = 6.50 rub → rounds up to 7 rub; 4999 → 649.87 kop → 6 rub
    expect(ndflResident(0, 5000).amount).toBe(700);
    expect(ndflResident(0, 4999).amount).toBe(600);
    // cumulative: B = 377 (Rr(T)=0), +8 → T(385) = 50.05 → 100
    expect(ndflResident(377, 8).amount).toBe(100);
    // Rr(T(500)) = Rr(65) = 100; T(500)→T(1000): Rr(130) = 100 → 0
    expect(ndflResident(500, 500).amount).toBe(0);
  });
});

describe('ruWithholding', () => {
  it('individual RU resident', () => {
    expect(ruWithholding({ individual: true, residence: 'RU', gross: 100000, priorGross: 0, heldHalf365: false })).toEqual({
      withholding: [{ kind: 'ndfl', rate: '13', amount: 13000 }],
      basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'],
    });
  });
  it('individual non-resident: 15 % rounded to rubles', () => {
    const base = { individual: true, residence: 'DE', priorGross: 999999999, heldHalf365: true };
    expect(ruWithholding({ ...base, gross: 333 })).toEqual({
      withholding: [{ kind: 'ndfl', rate: '15', amount: 0 }],
      basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'],
    });
    expect(ruWithholding({ ...base, gross: 334 }).withholding).toEqual([{ kind: 'ndfl', rate: '15', amount: 100 }]);
  });
  it('legal RU held ≥ 50 % → profit_tax 0', () => {
    expect(ruWithholding({ individual: false, residence: 'RU', gross: 100000, priorGross: 0, heldHalf365: true })).toEqual({
      withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }],
      basis: ['НК РФ ст. 284 п. 3 пп. 1'],
    });
  });
  it('legal RU otherwise → 13 %, R rounding', () => {
    expect(ruWithholding({ individual: false, residence: 'RU', gross: 1005, priorGross: 0, heldHalf365: false })).toEqual({
      withholding: [{ kind: 'profit_tax', rate: '13', amount: 131 }], // 130.65 → 131
      basis: ['НК РФ ст. 284 п. 3 пп. 2'],
    });
  });
  it('legal non-RU → 15 % (held flag ignored)', () => {
    expect(ruWithholding({ individual: false, residence: 'CY', gross: 1001, priorGross: 0, heldHalf365: true })).toEqual({
      withholding: [{ kind: 'profit_tax', rate: '15', amount: 150 }], // 150.15 → 150
      basis: ['НК РФ ст. 284 п. 3 пп. 3'],
    });
  });
});

describe('frWithholding', () => {
  it('individual FR 2025 → pfnl 12.8 + social 17.2', () => {
    expect(frWithholding({ individual: true, residence: 'FR', gross: 10000, year: 2025 })).toEqual({
      withholding: [
        { kind: 'pfnl', rate: '12.8', amount: 1280 },
        { kind: 'social', rate: '17.2', amount: 1720 },
      ],
      basis: ['CGI art. 117 quater', 'CSS art. L136-8'],
    });
  });
  it('individual FR 2026 → social 18.6', () => {
    expect(frWithholding({ individual: true, residence: 'FR', gross: 10005, year: 2026 }).withholding).toEqual([
      { kind: 'pfnl', rate: '12.8', amount: 1281 }, // 1280.64
      { kind: 'social', rate: '18.6', amount: 1861 }, // 1860.93
    ]);
  });
  it('individual non-FR → wht 12.8', () => {
    expect(frWithholding({ individual: true, residence: 'RU', gross: 10000, year: 2026 })).toEqual({
      withholding: [{ kind: 'wht', rate: '12.8', amount: 1280 }],
      basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'],
    });
  });
  it('legal FR → no withholding', () => {
    expect(frWithholding({ individual: false, residence: 'FR', gross: 10000, year: 2026 })).toEqual({
      withholding: [],
      basis: ['CGI art. 119 bis 2'],
    });
  });
  it('legal DE → wht 25', () => {
    expect(frWithholding({ individual: false, residence: 'DE', gross: 10002, year: 2025 })).toEqual({
      withholding: [{ kind: 'wht', rate: '25', amount: 2501 }], // 2500.5 → 2501
      basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'],
    });
  });
});

describe('heldAtLeast50', () => {
  const D = '2026-06-30';
  // D − 365 days = 2025-06-30
  it('60 % from date − 365 → true', () => {
    expect(heldAtLeast50([{ from: '2025-06-30', to: null, percent: '60' }], D)).toBe(true);
  });
  it('60 % from date − 364 → false', () => {
    expect(heldAtLeast50([{ from: '2025-07-01', to: null, percent: '60' }], D)).toBe(false);
  });
  it('ends the day before date → false; ends on date → true', () => {
    expect(heldAtLeast50([{ from: '2020-01-01', to: '2026-06-29', percent: '60' }], D)).toBe(false);
    expect(heldAtLeast50([{ from: '2020-01-01', to: '2026-06-30', percent: '60' }], D)).toBe(true);
  });
  it('two 25 % shares summing to 50 → true', () => {
    expect(
      heldAtLeast50(
        [
          { from: '2024-01-01', to: null, percent: '25' },
          { from: '2025-01-01', to: null, percent: '25' },
        ],
        D,
      ),
    ).toBe(true);
  });
  it('consecutive 50 % pieces without gap → true; one-day gap → false', () => {
    expect(
      heldAtLeast50(
        [
          { from: '2024-01-01', to: '2025-12-31', percent: '50' },
          { from: '2026-01-01', to: null, percent: '50' },
        ],
        D,
      ),
    ).toBe(true);
    expect(
      heldAtLeast50(
        [
          { from: '2024-01-01', to: '2025-12-30', percent: '50' },
          { from: '2026-01-01', to: null, percent: '50' },
        ],
        D,
      ),
    ).toBe(false);
  });
  it('exact fractional sum 49.9999 → false', () => {
    expect(
      heldAtLeast50(
        [
          { from: '2020-01-01', to: null, percent: '24.9999' },
          { from: '2020-01-01', to: null, percent: '25' },
        ],
        D,
      ),
    ).toBe(false);
  });
  it('edges outside window ignored; no edges → false', () => {
    expect(heldAtLeast50([], D)).toBe(false);
    expect(
      heldAtLeast50(
        [
          { from: '2020-01-01', to: null, percent: '60' },
          { from: '2027-01-01', to: null, percent: '10' },
          { from: '2010-01-01', to: '2011-01-01', percent: '10' },
        ],
        D,
      ),
    ).toBe(true);
  });
});

describe('sumPercents', () => {
  it('exact sum without trailing zeros', () => {
    expect(sumPercents(['25.5', '24.5'])).toBe('50');
    expect(sumPercents(['25.25', '0.25'])).toBe('25.5');
    expect(sumPercents(['33.3333', '0.0001'])).toBe('33.3334');
    expect(sumPercents(['100'])).toBe('100');
    expect(sumPercents(['10.10'])).toBe('10.1');
  });
});

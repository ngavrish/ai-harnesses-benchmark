import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let tok: string;
let H: string;
beforeAll(async () => {
  api = await startApi();
  const u = await api.user();
  tok = u.token;
  H = `/api/households/${await api.household(tok)}`;
});
afterAll(async () => {
  await api.close();
});

const post = (p: string, body: unknown) => api.call('POST', `${H}/tax/${p}`, body, tok);

describe('NDFL', () => {
  it('resident progressive scale and investment base', async () => {
    const r = await post('ru/ndfl', { year: 2026, resident: true, main: 300_000_000, investment: 1_234_567 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      year: 2026,
      main: { base: 300_000_000, tax: 40_200_000, parts: [{ rate: 13, amount: 240_000_000 }, { rate: 15, amount: 60_000_000 }] },
      // 13% × 1 234 567 = 160 493.71 kop = 1 604.94 ₽ → 1 605 ₽
      investment: { base: 1_234_567, tax: 160_500, parts: [{ rate: 13, amount: 1_234_567 }] },
      total: 40_360_500,
      basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'],
    });
  });

  it('all five brackets, investment above threshold, rounding down', async () => {
    const r = await post('ru/ndfl', { year: 2025, resident: true, main: 6_000_000_000, investment: 250_000_000 });
    // 0.13×240M + 0.15×260M + 0.18×1.5G + 0.2×3G + 0.22×1G kop
    expect(r.body.main.tax).toBe(31_200_000 + 39_000_000 + 270_000_000 + 600_000_000 + 220_000_000);
    expect(r.body.main.parts.map((p: any) => p.rate)).toEqual([13, 15, 18, 20, 22]);
    expect(r.body.investment).toEqual({ base: 250_000_000, tax: 32_700_000, parts: [{ rate: 13, amount: 240_000_000 }, { rate: 15, amount: 10_000_000 }] });
    const small = await post('ru/ndfl', { year: 2025, resident: true, main: 0, investment: 350 });
    expect(small.body.investment.tax).toBe(0); // 45.5 kop → 0 ₽
    expect(small.body.main).toEqual({ base: 0, tax: 0, parts: [] });
    const half = await post('ru/ndfl', { year: 2025, resident: true, main: 385, investment: 0 });
    expect(half.body.main.tax).toBe(100); // 50.05 kop → 1 ₽
  });

  it('non-resident', async () => {
    const r = await post('ru/ndfl', { year: 2026, resident: false, main: 100_001, investment: 0 });
    expect(r.body).toEqual({
      year: 2026,
      main: { base: 100_001, tax: 30_000, parts: [{ rate: 30, amount: 100_001 }] },
      investment: { base: 0, tax: 0, parts: [] },
      total: 30_000,
      basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'],
    });
    const u = await post('ru/ndfl', { year: 2026, resident: false, main: 1, investment: 1 });
    expect(u.status).toBe(422);
    expect(u.body.error.code).toBe('UNSUPPORTED');
  });

  it('errors', async () => {
    expect((await post('ru/ndfl', { year: 2024, resident: true, main: 1, investment: 0 })).body.error.code).toBe('UNSUPPORTED_YEAR');
    expect((await post('ru/ndfl', { year: 2024, resident: true, main: 1, investment: 0 })).status).toBe(422);
    expect((await post('ru/ndfl', { year: 2026, resident: true, main: -1, investment: 0 })).body.error.code).toBe('VALIDATION');
    expect((await post('ru/ndfl', { year: 2026, resident: 'y', main: 1, investment: 0 })).status).toBe(400);
    expect((await post('ru/ndfl', { year: 2026, resident: true, main: 1.5, investment: 0 })).status).toBe(400);
  });
});

describe('IR', () => {
  it('single, one part', async () => {
    const r = await post('fr/ir', { year: 2025, income: 30000, situation: 'single', parts: '1' });
    // 11% × 17 979 + 30% × 421 = 1 977.69 + 126.3 = 2 103.99 → 2 104; décote 897 − 952.06 < 0
    expect(r.body).toEqual({
      year: 2025, income: 30000, parts: '1', gross: 2104, decote: 0, net: 2104, capApplied: false,
      basis: ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'],
    });
  });

  it('couple with décote', async () => {
    const r = await post('fr/ir', { year: 2025, income: 50000, situation: 'couple', parts: '2' });
    // 2 × 11% × 13 400 = 2 948; décote 1 483 − 1 333.97 = 149.03 → 149
    expect(r.body).toMatchObject({ gross: 2948, decote: 149, net: 2799, capApplied: false, parts: '2' });
  });

  it('quotient familial cap', async () => {
    const r = await post('fr/ir', { year: 2025, income: 100000, situation: 'couple', parts: '3' });
    // I(3) = 9 311.97; I(2) − 2×1 807 = 16 207.98 − 3 614 = 12 593.98 → 12 594
    expect(r.body).toMatchObject({ gross: 12594, decote: 0, net: 12594, capApplied: true, parts: '3' });
    const small = await post('fr/ir', { year: 2025, income: 30000, situation: 'single', parts: '1.5' });
    // I(1.5) = 1.5 × 11% × (20 000 − 11 600) = 1 386; I(1) − 1 807 = 296.99 → no cap; décote 897 − 627.17 = 269.83 → 270
    expect(small.body).toMatchObject({ gross: 1386, decote: 270, net: 1116, capApplied: false, parts: '1.5' });
    const zero = await post('fr/ir', { year: 2025, income: 10000, situation: 'single', parts: '1' });
    expect(zero.body).toMatchObject({ gross: 0, decote: 0, net: 0 });
  });

  it('errors', async () => {
    expect((await post('fr/ir', { year: 2026, income: 1, situation: 'single', parts: '1' })).body.error.code).toBe('UNSUPPORTED_YEAR');
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'single', parts: '1.25' })).status).toBe(400);
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'couple', parts: '1.5' })).status).toBe(400);
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'single', parts: '20.5' })).status).toBe(400);
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'parent', parts: '1' })).status).toBe(400);
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'single', parts: 1 })).status).toBe(400);
  });
});

describe('IFI', () => {
  it('main residence abattement and debts', async () => {
    const r = await post('fr/ifi', { year: 2026, assets: [{ value: 2_000_000, mainResidence: true }, { value: 800_000, mainResidence: false }], debts: 100_000 });
    expect(r.body).toEqual({ year: 2026, netTaxable: 2_100_000, gross: 8100, decote: 0, tax: 8100, basis: ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'] });
  });
  it('décote and exact rounding', async () => {
    const r = await post('fr/ifi', { year: 2026, assets: [{ value: 1_350_001, mainResidence: false }], debts: 0 });
    // gross 2 850.007, décote 624.9875, tax 2 225.0195
    expect(r.body).toMatchObject({ netTaxable: 1_350_001, gross: 2850, decote: 625, tax: 2225 });
  });
  it('threshold and floor', async () => {
    const r = await post('fr/ifi', { year: 2026, assets: [{ value: 1_857_143, mainResidence: true }], debts: 0 });
    expect(r.body).toMatchObject({ netTaxable: 1_300_000, gross: 0, decote: 0, tax: 0 });
    const neg = await post('fr/ifi', { year: 2026, assets: [], debts: 5 });
    expect(neg.body.netTaxable).toBe(0);
    const big = await post('fr/ifi', { year: 2026, assets: [{ value: 12_000_000, mainResidence: false }], debts: 0 });
    // 2 500 + 8 890 + 24 300 + 62 500 + 30 000
    expect(big.body).toMatchObject({ gross: 128_190, decote: 0, tax: 128_190 });
  });
  it('errors', async () => {
    expect((await post('fr/ifi', { year: 2025, assets: [], debts: 0 })).body.error.code).toBe('UNSUPPORTED_YEAR');
    const two = await post('fr/ifi', { year: 2026, assets: [{ value: 1, mainResidence: true }, { value: 1, mainResidence: true }], debts: 0 });
    expect(two.body.error.code).toBe('VALIDATION');
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: -1, mainResidence: false }], debts: 0 })).status).toBe(400);
  });
});

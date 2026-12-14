import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
let owner: Awaited<ReturnType<typeof newUser>>;
let H: string;

beforeAll(async () => {
  ts = await startTestServer();
  const h = await newHousehold(ts.base);
  owner = h.u;
  H = h.H;
});

afterAll(async () => {
  await ts.close();
});

const RES_BASIS = ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'];
const NONRES_BASIS = ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'];
const IR_BASIS = ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'];
const IFI_BASIS = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];

describe('НДФЛ', () => {
  const ndfl = (body: unknown) => owner.post(`${H}/tax/ru/ndfl`, body);

  it('resident main over 2.4M: 13% + 15%', async () => {
    // 2 400 000 ₽ × 13% = 312 000 ₽; 600 000 ₽ × 15% = 90 000 ₽ → 402 000 ₽
    const r = await ndfl({ year: 2025, resident: true, main: 300000000, investment: 0 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      year: 2025,
      main: {
        base: 300000000,
        tax: 40200000,
        parts: [
          { rate: 13, amount: 240000000 },
          { rate: 15, amount: 60000000 },
        ],
      },
      investment: { base: 0, tax: 0, parts: [] },
      total: 40200000,
      basis: RES_BASIS,
    });
  });

  it('resident main across all five brackets', async () => {
    // 60 000 000 ₽: 2.4M×13%=312 000; 2.6M×15%=390 000; 15M×18%=2 700 000; 30M×20%=6 000 000; 10M×22%=2 200 000
    // total 11 602 000 ₽ = 1 160 200 000 kop
    const r = await ndfl({ year: 2026, resident: true, main: 6000000000, investment: 0 });
    expect(r.status).toBe(200);
    expect(r.body.main.parts).toEqual([
      { rate: 13, amount: 240000000 },
      { rate: 15, amount: 260000000 },
      { rate: 18, amount: 1500000000 },
      { rate: 20, amount: 3000000000 },
      { rate: 22, amount: 1000000000 },
    ]);
    expect(r.body.main.tax).toBe(1160200000);
    expect(r.body.total).toBe(1160200000);
  });

  it('rounds each tax to whole rubles, half up', async () => {
    // 12693 × 13% = 1650.09 kop → 16.5009 ₽ → 17 ₽
    let r = await ndfl({ year: 2025, resident: true, main: 12693, investment: 0 });
    expect(r.body.main.tax).toBe(1700);
    // 12692 × 13% = 1649.96 kop → 16.4996 ₽ → 16 ₽
    r = await ndfl({ year: 2025, resident: true, main: 12692, investment: 0 });
    expect(r.body.main.tax).toBe(1600);
    // non-resident: 5500 × 30% = 1650 kop exactly → 50 kop rounds up → 17 ₽
    r = await ndfl({ year: 2025, resident: false, main: 5500, investment: 0 });
    expect(r.body.main.tax).toBe(1700);
    // 5499 × 30% = 1649.7 kop → 16 ₽
    r = await ndfl({ year: 2025, resident: false, main: 5499, investment: 0 });
    expect(r.body.main.tax).toBe(1600);
  });

  it('investment base: 13% up to 2.4M, 15% above; total sums both', async () => {
    // investment 5 000 000 ₽: 2.4M×13%=312 000 + 2.6M×15%=390 000 = 702 000 ₽
    // main 1 000 000 ₽ × 13% = 130 000 ₽; total 832 000 ₽
    const r = await ndfl({ year: 2025, resident: true, main: 100000000, investment: 500000000 });
    expect(r.status).toBe(200);
    expect(r.body.main).toEqual({ base: 100000000, tax: 13000000, parts: [{ rate: 13, amount: 100000000 }] });
    expect(r.body.investment).toEqual({
      base: 500000000,
      tax: 70200000,
      parts: [
        { rate: 13, amount: 240000000 },
        { rate: 15, amount: 260000000 },
      ],
    });
    expect(r.body.total).toBe(83200000);
  });

  it('non-resident: 30% flat', async () => {
    // 1 000 000 ₽ × 30% = 300 000 ₽
    const r = await ndfl({ year: 2026, resident: false, main: 100000000, investment: 0 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      year: 2026,
      main: { base: 100000000, tax: 30000000, parts: [{ rate: 30, amount: 100000000 }] },
      investment: { base: 0, tax: 0, parts: [] },
      total: 30000000,
      basis: NONRES_BASIS,
    });
  });

  it('non-resident with investment income → 422 UNSUPPORTED', async () => {
    const r = await ndfl({ year: 2025, resident: false, main: 0, investment: 100 });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('UNSUPPORTED');
  });

  it('unsupported year → 422 UNSUPPORTED_YEAR', async () => {
    const r = await ndfl({ year: 2024, resident: true, main: 100, investment: 0 });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('UNSUPPORTED_YEAR');
  });

  it('validation errors → 400', async () => {
    for (const body of [
      { year: 2025, resident: true, main: 1.5, investment: 0 },
      { year: 2025, resident: true, main: -1, investment: 0 },
      { year: 2025, resident: true, main: '100', investment: 0 },
      { year: 2025, resident: 'yes', main: 100, investment: 0 },
      { year: '2025', resident: true, main: 100, investment: 0 },
      [1, 2],
    ]) {
      const r = await ndfl(body);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
  });
});

describe('Impôt sur le revenu', () => {
  const ir = (body: unknown) => owner.post(`${H}/tax/fr/ir`, body);

  it('couple, 2 parts, no décote', async () => {
    // quotient 30000: 11%×(29579−11600)=1977.69 + 30%×(30000−29579)=126.3 → 2103.99; ×2 = 4207.98 → 4208
    // décote: 1483 − 0.4525×4208 = −421.12 → 0
    const r = await ir({ year: 2025, income: 60000, situation: 'couple', parts: '2' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      year: 2025,
      income: 60000,
      parts: '2',
      gross: 4208,
      decote: 0,
      net: 4208,
      capApplied: false,
      basis: IR_BASIS,
    });
  });

  it('extra half-part below the cap', async () => {
    // I(2.5): quotient 24000 → 11%×12400 = 1364; ×2.5 = 3410
    // I(2) − 1807×1 = 4207.98 − 1807 = 2400.98 < 3410 → no cap; décote 1483 − 1543.025 < 0 → 0
    const r = await ir({ year: 2025, income: 60000, situation: 'couple', parts: '2.5' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ parts: '2.5', gross: 3410, decote: 0, net: 3410, capApplied: false });
  });

  it('plafonnement du quotient familial applies', async () => {
    // I(3): quotient 200000/3 → 1977.69 + 30%×(200000/3 − 29579) = 13103.99; ×3 = 39311.97
    // I(2): quotient 100000 → 1977.69 + 30%×54998=16499.4 + 41%×15423=6323.43 = 24800.52; ×2 = 49601.04
    // capped: 49601.04 − 1807×2 = 45987.04 > 39311.97 → gross 45987
    const r = await ir({ year: 2025, income: 200000, situation: 'couple', parts: '3' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ parts: '3', gross: 45987, decote: 0, net: 45987, capApplied: true });
  });

  it('single with positive décote', async () => {
    // quotient 20000: 11%×8400 = 924 → gross 924
    // décote 897 − 0.4525×924 = 897 − 418.11 = 478.89 → 479; net 445
    const r = await ir({ year: 2025, income: 20000, situation: 'single', parts: '1' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ gross: 924, decote: 479, net: 445, capApplied: false });
  });

  it('décote capped at gross', async () => {
    // quotient 12000: 11%×400 = 44 → gross 44; décote 897 − 19.91 = 877.09 → 877 → capped to 44; net 0
    const r = await ir({ year: 2025, income: 12000, situation: 'single', parts: '1' });
    expect(r.body).toMatchObject({ gross: 44, decote: 44, net: 0 });
  });

  it('bad parts → 400', async () => {
    for (const body of [
      { year: 2025, income: 60000, situation: 'couple', parts: '2.3' },
      { year: 2025, income: 60000, situation: 'couple', parts: '1.5' },
      { year: 2025, income: 60000, situation: 'single', parts: '0.5' },
      { year: 2025, income: 60000, situation: 'single', parts: '20.5' },
      { year: 2025, income: 60000, situation: 'single', parts: 2 },
      { year: 2025, income: 60000, situation: 'parent', parts: '2' },
      { year: 2025, income: -1, situation: 'single', parts: '1' },
    ]) {
      const r = await ir(body);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
  });

  it('unsupported year → 422', async () => {
    const r = await ir({ year: 2026, income: 60000, situation: 'couple', parts: '2' });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('UNSUPPORTED_YEAR');
  });
});

describe('IFI', () => {
  const ifi = (body: unknown) => owner.post(`${H}/tax/fr/ifi`, body);

  it('net taxable 1 350 000 with décote', async () => {
    // barème: 500000×0.5% = 2500 + 50000×0.7% = 350 → 2850
    // décote: 17500 − 1.25%×1350000 = 17500 − 16875 = 625; tax 2225
    const r = await ifi({ year: 2026, assets: [{ value: 1350000, mainResidence: false }], debts: 0 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ year: 2026, netTaxable: 1350000, gross: 2850, decote: 625, tax: 2225, basis: IFI_BASIS });
  });

  it('≤ 1 300 000 → no tax', async () => {
    const r = await ifi({ year: 2026, assets: [{ value: 1400000, mainResidence: false }], debts: 100000 });
    expect(r.body).toEqual({ year: 2026, netTaxable: 1300000, gross: 0, decote: 0, tax: 0, basis: IFI_BASIS });
    const r2 = await ifi({ year: 2026, assets: [], debts: 5 });
    expect(r2.body).toMatchObject({ netTaxable: 0, tax: 0 });
  });

  it('main residence 30% abattement, floor to euro', async () => {
    // 1000001×0.7 = 700000.7 + 1000000 = 1700000.7 → floor 1700000
    // barème: 2500 + 400000×0.7% = 2800 → 5300; no décote (≥ 1.4M)
    const r = await ifi({
      year: 2026,
      assets: [
        { value: 1000001, mainResidence: true },
        { value: 1000000, mainResidence: false },
      ],
      debts: 0,
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ netTaxable: 1700000, gross: 5300, decote: 0, tax: 5300 });
  });

  it('rounding of exact gross / décote', async () => {
    // netTaxable 1300001: gross 2500.007 → 2500; décote 17500 − 16250.0125 = 1249.9875 → 1250
    // tax = round(2500.007 − 1249.9875 = 1250.0195) = 1250
    const r = await ifi({ year: 2026, assets: [{ value: 1300001, mainResidence: false }], debts: 0 });
    expect(r.body).toMatchObject({ netTaxable: 1300001, gross: 2500, decote: 1250, tax: 1250 });
  });

  it('two main residences → 400', async () => {
    const r = await ifi({
      year: 2026,
      assets: [
        { value: 1, mainResidence: true },
        { value: 2, mainResidence: true },
      ],
      debts: 0,
    });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
  });

  it('bad input / year', async () => {
    let r = await ifi({ year: 2026, assets: [{ value: 1.5, mainResidence: false }], debts: 0 });
    expect(r.status).toBe(400);
    r = await ifi({ year: 2026, assets: {}, debts: 0 });
    expect(r.status).toBe(400);
    r = await ifi({ year: 2025, assets: [], debts: 0 });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('UNSUPPORTED_YEAR');
  });
});

describe('access', () => {
  it('viewer can call the calculators; outsiders cannot', async () => {
    const viewer = await newUser(ts.base);
    const add = await owner.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    expect(add.status).toBe(201);
    const r = await viewer.post(`${H}/tax/ru/ndfl`, { year: 2025, resident: true, main: 300000000, investment: 0 });
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(40200000);
    const r2 = await viewer.post(`${H}/tax/fr/ifi`, { year: 2026, assets: [{ value: 1350000, mainResidence: false }], debts: 0 });
    expect(r2.body.tax).toBe(2225);
    const outsider = await newUser(ts.base);
    const r3 = await outsider.post(`${H}/tax/fr/ir`, { year: 2025, income: 60000, situation: 'couple', parts: '2' });
    expect(r3.status).not.toBe(200);
  });
});

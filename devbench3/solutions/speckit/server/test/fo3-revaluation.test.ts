// CHANGE2.md §4: FX revaluation — ru (ПБУ 3/2006) and fr (PCG écarts de conversion, provision, extourne).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let t: string;
let H: string;
beforeAll(async () => {
  api = await startApi();
  t = (await api.user()).token;
  H = `/api/households/${await api.household(t, 'RUB')}`;
});
afterAll(async () => {
  await api.close();
});

function siren(base8: string): string {
  for (let c = 0; c <= 9; c++) {
    const s = base8 + c;
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      let d = Number(s[8 - i]);
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    if (sum % 10 === 0) return s;
  }
  throw new Error('unreachable');
}

const call = (m: string, p: string, body?: unknown, tok = t) => api.call(m, `${H}${p}`, body, tok);
async function entity(name: string, taxId: string | null = null): Promise<string> {
  const r = await call('POST', '/entities', { name, type: 'llc', taxId });
  if (r.status !== 201) throw new Error('entity ' + JSON.stringify(r.body));
  return r.body.id;
}
async function setup(name: string, fw: 'ru' | 'fr', subs: Array<[string, string]>, taxId: string | null = null): Promise<string> {
  const id = await entity(name, taxId);
  expect((await call('PUT', `/entities/${id}/books`, { framework: fw, currency: fw === 'ru' ? 'RUB' : 'EUR' })).status).toBe(200);
  for (const [code, currency] of subs) expect((await call('POST', `/entities/${id}/chart`, { code, name: code, currency })).status).toBe(201);
  return id;
}
const rate = async (cur: string, date: string, r: string) => expect((await call('PUT', `/rates/${cur}/${date}`, { rate: r })).status).toBe(200);
async function post(id: string, date: string, lines: any[]): Promise<any> {
  const r = await call('POST', `/entities/${id}/entries`, { date, journal: 'OD', label: 'Op', pieceRef: 'P', lines });
  if (r.status !== 201) throw new Error('entry ' + JSON.stringify(r.body));
  return r.body;
}
const ln = (account: string, debit: number, credit: number) => ({ account, debit, credit });
const reval = (id: string, date: unknown, tok = t) => call('POST', `/entities/${id}/fx-revaluation`, { date }, tok);
const entries = async (id: string) => (await call('GET', `/entities/${id}/entries`)).body;
const L = (account: string, debit: number, credit: number, label: string, currency: string, currencyAmount: number) => ({
  account, debit, credit, label, partnerId: null, currency, currencyAmount,
});

describe('ru', () => {
  let E = '';
  beforeAll(async () => {
    E = await setup('ООО Переоценка', 'ru', [['52.01', 'USD'], ['62.01', 'USD']]);
    await rate('USD', '2026-01-01', '90');
    await post(E, '2026-01-10', [ln('52.01', 100_000, 0), ln('80', 0, 9_000_000)]);
    await post(E, '2026-01-12', [ln('62.01', 50_000, 0), ln('90.01', 0, 4_500_000)]);
  });

  it('negative differences → Д 91.02 / К account; repeat creates nothing', async () => {
    await rate('USD', '2026-03-31', '85.5');
    const r = await reval(E, '2026-03-31');
    expect(r.status).toBe(200);
    expect(r.body.date).toBe('2026-03-31');
    expect(r.body.accounts).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 100_000, bookBalance: 9_000_000, revalued: 8_550_000, difference: -450_000 },
      { account: '62.01', currency: 'USD', currencyBalance: 50_000, bookBalance: 4_500_000, revalued: 4_275_000, difference: -225_000 },
    ]);
    expect(r.body.entryIds.length).toBe(1);
    const e = (await entries(E)).find((x: any) => x.id === r.body.entryIds[0]);
    const lab = 'Переоценка валютных статей';
    expect(e).toMatchObject({ date: '2026-03-31', journal: 'OD', label: lab, pieceRef: 'FX20260331', number: 3, reversalOf: null });
    expect(e.lines).toEqual([
      L('91.02', 450_000, 0, lab, 'RUB', 450_000),
      L('52.01', 0, 450_000, lab, 'USD', 0),
      L('91.02', 225_000, 0, lab, 'RUB', 225_000),
      L('62.01', 0, 225_000, lab, 'USD', 0),
    ]);
    const again = await reval(E, '2026-03-31');
    expect(again.body.entryIds).toEqual([]);
    expect(again.body.accounts.map((a: any) => a.difference)).toEqual([0, 0]);
    expect((await call('GET', `/entities/${E}/currency-balances?date=2026-03-31`)).body[0]).toEqual({
      account: '52.01', currency: 'USD', currencyBalance: 100_000, bookBalance: 8_550_000,
    });
    // revaluation lands in other expenses
    expect((await call('GET', `/entities/${E}/income-statement?year=2026`)).body).toMatchObject({ revenue: 4_500_000, expenses: 675_000 });
  });

  it('positive differences → Д account / К 91.01, rounding R()', async () => {
    await rate('USD', '2026-06-30', '92.123457');
    const r = await reval(E, '2026-06-30');
    // 100 000 × 92.123457 = 9 212 345.7 → 9 212 346; 50 000 × 92.123457 = 4 606 172.85 → 4 606 173
    expect(r.body.accounts.map((a: any) => [a.revalued, a.difference])).toEqual([[9_212_346, 662_346], [4_606_173, 331_173]]);
    const e = (await entries(E)).find((x: any) => x.id === r.body.entryIds[0]);
    const lab = 'Переоценка валютных статей';
    expect(e.lines).toEqual([
      L('52.01', 662_346, 0, lab, 'USD', 0),
      L('91.01', 0, 662_346, lab, 'RUB', 662_346),
      L('62.01', 331_173, 0, lab, 'USD', 0),
      L('91.01', 0, 331_173, lab, 'RUB', 331_173),
    ]);
  });

  it('validation, access, leaves, closed year, missing rate', async () => {
    expect((await reval(E, '2026-02-30')).status).toBe(400);
    expect((await call('POST', `/entities/${E}/fx-revaluation`, null)).status).toBe(400);
    const viewer = await api.user();
    await call('POST', '/members', { email: viewer.email, role: 'viewer' });
    expect((await reval(E, '2026-06-30', viewer.token)).status).toBe(403);

    const G = await setup('ООО Ошибки', 'ru', [['52.01', 'GBP'], ['52.02', 'CHF']]);
    await rate('GBP', '2026-01-01', '100');
    await rate('CHF', '2026-01-01', '95');
    await post(G, '2026-01-05', [ln('52.01', 1_000, 0), ln('80', 0, 100_000)]);
    await post(G, '2026-01-06', [ln('52.02', 1_000, 0), ln('80', 0, 95_000)]);
    // no accounts with lines on that date → empty result
    expect((await reval(G, '2026-01-01')).body).toEqual({ date: '2026-01-01', accounts: [], entryIds: [] });
    await rate('GBP', '2026-05-01', '110');
    expect((await call('POST', `/entities/${G}/chart`, { code: '91.01.01', name: 'Курсовые' })).status).toBe(201);
    const nl = await reval(G, '2026-05-31');
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.01' });
    expect((await entries(G)).length).toBe(2);
    // rate missing: rates are checked in account order
    expect((await call('DELETE', `/rates/CHF/2026-01-01`)).status).toBe(204);
    const rm = await reval(G, '2026-05-31');
    expect(rm.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'CHF', date: '2026-05-31' });
    await rate('CHF', '2026-01-01', '95');
    expect((await call('POST', `/entities/${G}/close-year`, { year: 2026 })).status).toBe(200);
    const yc = await reval(G, '2026-12-31');
    expect(yc.status).toBe(422); // ACCOUNT_NOT_LEAF comes before YEAR_CLOSED
    const H2 = await setup('ООО Закрыто', 'ru', [['52.01', 'GBP']]);
    await post(H2, '2026-01-05', [ln('52.01', 1_000, 0), ln('80', 0, 100_000)]);
    expect((await call('POST', `/entities/${H2}/close-year`, { year: 2026 })).status).toBe(200);
    expect((await reval(H2, '2026-12-31')).body.error.code).toBe('YEAR_CLOSED');
    // zero differences in a closed year: nothing to create, no error
    expect((await reval(H2, '2026-01-31')).body.entryIds).toEqual([]);
  });
});

describe('fr', () => {
  let F = '';
  beforeAll(async () => {
    F = await setup('SAS Change', 'fr', [['4011', 'USD'], ['4111', 'USD'], ['5121', 'USD']], siren('11111111'));
    await rate('EUR', '2025-01-01', '100');
    await rate('USD', '2025-01-01', '90');
    await post(F, '2025-02-01', [ln('5121', 1_000_000, 0), ln('101', 0, 900_000)]);
    await post(F, '2025-03-01', [ln('606', 450_000, 0), ln('4011', 0, 500_000)]);
    await post(F, '2025-04-01', [ln('4111', 200_000, 0), ln('706', 0, 180_000)]);
  });

  it('new built-in accounts', async () => {
    const chart = (await call('GET', `/entities/${F}/chart`)).body;
    const names = Object.fromEntries(chart.map((a: any) => [a.code, a.name]));
    expect(names).toMatchObject({
      '1515': 'Provisions pour pertes de change',
      '476': 'Différence de conversion - Actif',
      '477': 'Différence de conversion - Passif',
      '666': 'Pertes de change financières',
      '6865': 'Dotations aux provisions financières',
      '766': 'Gains de change financiers',
    });
  });

  it('only on 31 December', async () => {
    const r = await reval(F, '2025-12-30');
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('NOT_YEAR_END');
  });

  it('écarts de conversion with provision and extourne', async () => {
    await rate('USD', '2025-12-31', '99');
    const r = await reval(F, '2025-12-31');
    expect(r.status).toBe(200);
    expect(r.body.accounts).toEqual([
      { account: '4011', currency: 'USD', currencyBalance: -500_000, bookBalance: -450_000, revalued: -495_000, difference: -45_000 },
      { account: '4111', currency: 'USD', currencyBalance: 200_000, bookBalance: 180_000, revalued: 198_000, difference: 18_000 },
      { account: '5121', currency: 'USD', currencyBalance: 1_000_000, bookBalance: 900_000, revalued: 990_000, difference: 90_000 },
    ]);
    expect(r.body.entryIds.length).toBe(2);
    const all = await entries(F);
    const e1 = all.find((x: any) => x.id === r.body.entryIds[0]);
    const e2 = all.find((x: any) => x.id === r.body.entryIds[1]);
    const a = 'Écarts de conversion';
    expect(e1).toMatchObject({ date: '2025-12-31', journal: 'OD', label: a, pieceRef: 'FX20251231', reversalOf: null });
    expect(e1.lines).toEqual([
      L('476', 45_000, 0, a, 'EUR', 45_000),
      L('4011', 0, 45_000, a, 'USD', 0),
      L('4111', 18_000, 0, a, 'USD', 0),
      L('477', 0, 18_000, a, 'EUR', 18_000),
      L('5121', 90_000, 0, a, 'USD', 0),
      L('766', 0, 90_000, a, 'EUR', 90_000),
      L('6865', 45_000, 0, a, 'EUR', 45_000),
      L('1515', 0, 45_000, a, 'EUR', 45_000),
    ]);
    const x = 'Extourne écarts de conversion';
    expect(e2).toMatchObject({ date: '2026-01-01', journal: 'OD', label: x, pieceRef: 'FX20251231', reversalOf: null, number: 1 });
    expect(e2.lines).toEqual([
      L('476', 0, 45_000, x, 'EUR', 45_000),
      L('4011', 45_000, 0, x, 'USD', 0),
      L('4111', 0, 18_000, x, 'USD', 0),
      L('477', 18_000, 0, x, 'EUR', 18_000),
    ]);
    expect((await reval(F, '2025-12-31')).body.entryIds).toEqual([]);
    // income statement: 766 gain, 6865 provision
    expect((await call('GET', `/entities/${F}/income-statement?year=2025`)).body).toMatchObject({ revenue: 270_000, expenses: 495_000 });
    // closing and FEC include the currency lines
    expect((await call('POST', `/entities/${F}/close-year`, { year: 2025 })).status).toBe(200);
    const fec = (await call('GET', `/entities/${F}/fec?year=2025`)).body as string;
    expect(fec.split('\r\n').filter((l) => l.includes('|FX20251231|')).map((l) => l.split('|').slice(-2).join(' '))).toEqual([
      ' ', '0,00 USD', '0,00 USD', ' ', '0,00 USD', ' ', ' ', ' ',
    ]);
  });

  it('cash only → no extourne; loss on 512 → 666; non-leaf target', async () => {
    const G = await setup('SAS Cash', 'fr', [['5121', 'USD']], siren('22222222'));
    // the budget rate of USD on 2026-02-01 is 90 (set by the ru tests), EUR 100
    await post(G, '2026-02-01', [ln('5121', 100_000, 0), ln('101', 0, 90_000)]);
    await rate('USD', '2026-12-31', '85');
    const r = await reval(G, '2026-12-31');
    expect(r.body.entryIds.length).toBe(1);
    const e = (await entries(G)).find((x: any) => x.id === r.body.entryIds[0]);
    expect(e.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['666', 5_000, 0], ['5121', 0, 5_000]]);
    const K = await setup('SAS Leaf', 'fr', [['5121', 'USD']], siren('33333333'));
    await post(K, '2026-02-01', [ln('5121', 100_000, 0), ln('101', 0, 90_000)]);
    await rate('USD', '2027-12-31', '100');
    expect((await call('POST', `/entities/${K}/chart`, { code: '7661', name: 'Gains USD' })).status).toBe(201);
    const nl = await reval(K, '2027-12-31');
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '766' });
  });
});

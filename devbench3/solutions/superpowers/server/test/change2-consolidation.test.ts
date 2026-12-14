/** CHANGE2.md §5 — consolidation in a presentation currency (current-rate method), equity method for associates. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
});
afterAll(async () => {
  await ts.close();
});

type H = Awaited<ReturnType<typeof setupHousehold>>;
async function ent(h: H, name: string, fw: 'ru' | 'fr' | null, currency = 'RUB') {
  const body: any = { name, type: 'llc' };
  if (fw === 'fr') body.taxId = '732829320';
  const e = (await ts.api('POST', `${h.H}/entities`, body, h.token)).body;
  if (fw) expect((await ts.api('PUT', `${h.H}/entities/${e.id}/books`, { framework: fw, currency }, h.token)).status).toBe(200);
  return e.id as string;
}
const own = (h: H, ownerId: string, ownedId: string, percent: string) =>
  ts.api('POST', `${h.H}/ownerships`, { ownerId, ownedId, percent, from: '2025-01-01' }, h.token);
const post = async (h: H, id: string, date: string, lines: any[]) => {
  const r = await ts.api('POST', `${h.H}/entities/${id}/entries`, { date, journal: 'OD', label: 'L', pieceRef: 'P', lines }, h.token);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
};
const cons = (h: H, parentId: string, extra = '') => ts.api('GET', `${h.H}/consolidation?parentId=${parentId}&year=2026${extra}`, undefined, h.token);

async function scenario() {
  const h = await setupHousehold(ts, 'RUB');
  const P = await ent(h, 'Parent', 'ru', 'RUB');
  const S = await ent(h, 'Sub', 'ru', 'EUR');
  const A = await ent(h, 'Assoc', 'ru', 'USD');
  const N = await ent(h, 'NoBooks', null);
  expect((await own(h, P, S, '60')).status).toBe(201);
  expect((await own(h, P, A, '25')).status).toBe(201);
  expect((await own(h, P, N, '30')).status).toBe(201);
  for (const [d, r] of [['2026-01-01', '100'], ['2026-06-01', '110'], ['2026-12-31', '120']]) await ts.api('PUT', `${h.H}/rates/EUR/${d}`, { rate: r }, h.token);
  await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '80' }, h.token);
  await ts.api('PUT', `${h.H}/rates/USD/2026-12-31`, { rate: '90' }, h.token);
  await post(h, S, '2026-02-01', [{ account: '51', debit: 10000 }, { account: '80', credit: 10000 }]);
  await post(h, S, '2026-07-01', [{ account: '62', debit: 5000, partnerId: P }, { account: '90.01', credit: 5000 }]);
  await post(h, P, '2026-07-01', [{ account: '90.02', debit: 550000 }, { account: '60', credit: 550000, partnerId: S }]);
  await post(h, A, '2026-03-01', [{ account: '51', debit: 1000 }, { account: '80', credit: 1000 }]);
  return { h, P, S, A };
}

describe('consolidation in presentation currency (CHANGE2 §5)', () => {
  it('default currency = parent books: translation, minority with S_e, associates', async () => {
    const { h, P, S, A } = await scenario();
    const r = await cons(h, P);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const [a, b] = P < S ? [P, S] : [S, P];
    expect(r.body).toEqual({
      parentId: P,
      year: 2026,
      currency: 'RUB',
      perimeter: [{ entityId: P, interest: '100.000000' }, { entityId: S, interest: '60.000000' }],
      // S: 51 at D31 (120): 1 200 000; 80 at 02-01 (100): −1 000 000; 90.01 at 07-01 (110): −550 000; P: 90.02 550 000
      accounts: [
        { code: '51', balance: 1200000 },
        { code: '80', balance: -1000000 },
        { code: '90.01', balance: -550000 },
        { code: '90.02', balance: 550000 },
      ],
      // S 62→P at D31: 600 000; P 60→S: −550 000
      intercompany: [{ a, b, difference: 50000 }],
      // capital S = 1 000 000 + S_e 250 000; 40 %
      minorityInterests: [{ entityId: S, amount: 500000 }],
      totalMinority: 500000,
      translation: [{ entityId: S, amount: 250000 }],
      totalTranslation: 250000,
      // A: −R(−1000 × 90) = 90 000; 25 % → 22 500
      associates: [{ entityId: A, interest: '25.000000', equity: 90000, share: 22500 }],
      totalAssociates: 22500,
    });
  });

  it('currency=EUR: parent translated; S unchanged', async () => {
    const { h, P, S, A } = await scenario();
    const r = await cons(h, P, '&currency=EUR');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const [a, b] = P < S ? [P, S] : [S, P];
    expect(r.body).toMatchObject({
      currency: 'EUR',
      // P: 90.02 550 000/110 = 5000 (line date); 60→S group at D31: −550 000/120 = −4583.33 → −4583
      accounts: [
        { code: '51', balance: 10000 },
        { code: '80', balance: -10000 },
        { code: '90.01', balance: -5000 },
        { code: '90.02', balance: 5000 },
      ],
      intercompany: [{ a, b, difference: 417 }],
      minorityInterests: [{ entityId: S, amount: 4000 }],
      translation: [{ entityId: P, amount: 417 }],
      totalTranslation: 417,
      // A: 1000 × 90/120 = 750; 25 % = 187.5 → 188
      associates: [{ entityId: A, interest: '25.000000', equity: 750, share: 188 }],
      totalAssociates: 188,
    });
  });

  it('RATE_MISSING: earliest date, then smaller currency; VALIDATION on bad currency', async () => {
    const { h, P } = await scenario();
    const u = await cons(h, P, '&currency=CHF');
    expect(u.status).toBe(422);
    expect(u.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'CHF', date: '2026-02-01' });
    await ts.api('PUT', `${h.H}/rates/CHF/2026-01-01`, { rate: '95' }, h.token);
    await ts.api('DELETE', `${h.H}/rates/EUR/2026-01-01`, undefined, h.token); // S line 80 at 02-01 needs EUR
    const m = await cons(h, P, '&currency=CHF');
    expect(m.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-02-01' });
    for (const c of ['usd', 'US', 'USDX', '']) expect((await cons(h, P, `&currency=${c}`)).status, c).toBe(400);
  });

  it('RATE_MISSING tie on the same date: both B and P missing → smaller currency', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await ent(h, 'P', 'ru', 'RUB');
    const S = await ent(h, 'S', 'ru', 'USD');
    await own(h, P, S, '100');
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90' }, h.token);
    await post(h, S, '2026-03-01', [{ account: '51', debit: 100 }, { account: '80', credit: 100 }]);
    await ts.api('DELETE', `${h.H}/rates/USD/2026-01-01`, undefined, h.token); // no USD, no EUR rates at all
    const r = await cons(h, P, '&currency=EUR');
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-03-01' });
  });

  it('same currency → old numbers; framework mismatch still CONSOLIDATION_MISMATCH', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const P = await ent(h, 'P', 'ru', 'EUR');
    const S = await ent(h, 'S', 'ru', 'EUR');
    const F = await ent(h, 'F', 'fr', 'EUR');
    await own(h, P, S, '80');
    await post(h, S, '2026-02-01', [{ account: '51', debit: 1001 }, { account: '80', credit: 1001 }]);
    const r = await cons(h, P);
    expect(r.body).toEqual({
      parentId: P, year: 2026, currency: 'EUR',
      perimeter: [{ entityId: P, interest: '100.000000' }, { entityId: S, interest: '80.000000' }],
      accounts: [{ code: '51', balance: 1001 }, { code: '80', balance: -1001 }],
      intercompany: [], minorityInterests: [{ entityId: S, amount: 200 }], totalMinority: 200,
      translation: [], totalTranslation: 0, associates: [], totalAssociates: 0,
    });
    await own(h, P, F, '51');
    const mm = await cons(h, P);
    expect(mm.status).toBe(422);
    expect(mm.body.error).toMatchObject({ code: 'CONSOLIDATION_MISMATCH', entityId: F });
  });
});

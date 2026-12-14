/** CHANGE2.md §4 — FX revaluation (ПБУ 3/2006 / PCG écarts de conversion). */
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
async function books(h: H, fw: 'ru' | 'fr', currency: string) {
  const body: any = { name: fw === 'ru' ? 'OOO' : 'SAS', type: 'llc' };
  if (fw === 'fr') body.taxId = '732829320';
  const ent = (await ts.api('POST', `${h.H}/entities`, body, h.token)).body;
  const E = `${h.H}/entities/${ent.id}`;
  expect((await ts.api('PUT', `${E}/books`, { framework: fw, currency }, h.token)).status).toBe(200);
  return { ent, E };
}
const post = async (h: H, E: string, date: string, lines: any[]) => {
  const r = await ts.api('POST', `${E}/entries`, { date, journal: 'OD', label: 'L', pieceRef: 'P', lines }, h.token);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const reval = (h: H, E: string, date: unknown) => ts.api('POST', `${E}/fx-revaluation`, { date }, h.token);
const count = async (h: H, E: string) => (await ts.api('GET', `${E}/entries`, undefined, h.token)).body.length;
const ln = (account: string, debit: number, credit: number, label: string, currency: string, currencyAmount: number) =>
  ({ account, debit, credit, label, partnerId: null, currency, currencyAmount });

describe('fx-revaluation ru', () => {
  it('positive and negative differences, idempotent repeat, any date', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent, E } = await books(h, 'ru', 'RUB');
    await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '62.01', name: 'Client USD', currency: 'USD' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-06-30`, { rate: '95' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-12-31`, { rate: '85' }, h.token);
    await post(h, E, '2026-03-01', [{ account: '52.01', debit: 100000 }, { account: '80', credit: 9000000 }]);
    await post(h, E, '2026-03-02', [{ account: '62.01', debit: 50000 }, { account: '90.01', credit: 4500000 }]);

    expect((await reval(h, E, '2026-02-28')).body).toEqual({ date: '2026-02-28', accounts: [], entryIds: [] });

    const r = await reval(h, E, '2026-06-30');
    expect(r.status).toBe(200);
    expect(r.body.accounts).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 100000, bookBalance: 9000000, revalued: 9500000, difference: 500000 },
      { account: '62.01', currency: 'USD', currencyBalance: 50000, bookBalance: 4500000, revalued: 4750000, difference: 250000 },
    ]);
    expect(r.body.entryIds).toHaveLength(1);
    const e = (await ts.api('GET', `${E}/entries/${r.body.entryIds[0]}`, undefined, h.token)).body;
    const L = 'Переоценка валютных статей';
    expect(e).toMatchObject({ entityId: ent.id, date: '2026-06-30', journal: 'OD', label: L, pieceRef: 'FX20260630', reversalOf: null, number: 3 });
    expect(e.lines).toEqual([
      ln('52.01', 500000, 0, L, 'USD', 0), ln('91.01', 0, 500000, L, 'RUB', 500000),
      ln('62.01', 250000, 0, L, 'USD', 0), ln('91.01', 0, 250000, L, 'RUB', 250000),
    ]);

    const again = await reval(h, E, '2026-06-30');
    expect(again.body.entryIds).toEqual([]);
    expect(again.body.accounts.map((a: any) => a.difference)).toEqual([0, 0]);

    const dec = await reval(h, E, '2026-12-31');
    const e2 = (await ts.api('GET', `${E}/entries/${dec.body.entryIds[0]}`, undefined, h.token)).body;
    expect(e2.lines).toEqual([
      ln('91.02', 1000000, 0, L, 'RUB', 1000000), ln('52.01', 0, 1000000, L, 'USD', 0),
      ln('91.02', 500000, 0, L, 'RUB', 500000), ln('62.01', 0, 500000, L, 'USD', 0),
    ]);
    expect((await ts.api('GET', `${E}/currency-balances?date=2026-12-31`, undefined, h.token)).body).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 100000, bookBalance: 8500000 },
      { account: '62.01', currency: 'USD', currencyBalance: 50000, bookBalance: 4250000 },
    ]);
    const is = (await ts.api('GET', `${E}/income-statement?year=2026`, undefined, h.token)).body;
    expect(is).toEqual({ year: 2026, revenue: 4500000 + 750000, expenses: 1500000, result: 3750000 });
  });

  it('errors: VALIDATION, RATE_MISSING, ACCOUNT_NOT_LEAF, YEAR_CLOSED — nothing created', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h, 'ru', 'RUB');
    for (const d of [undefined, '2026-02-30', 20261231]) expect((await reval(h, E, d)).status).toBe(400);
    await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '52.02', name: 'CHF', currency: 'CHF' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90' }, h.token);
    await ts.api('PUT', `${h.H}/rates/CHF/2026-01-01`, { rate: '100' }, h.token);
    await post(h, E, '2026-03-01', [{ account: '52.01', debit: 100 }, { account: '52.02', debit: 100 }, { account: '80', credit: 19000 }]);
    expect((await ts.api('DELETE', `${h.H}/rates/CHF/2026-01-01`, undefined, h.token)).status).toBe(204);
    await ts.api('DELETE', `${h.H}/rates/USD/2026-01-01`, undefined, h.token);
    const m = await reval(h, E, '2026-12-31');
    expect(m.status).toBe(422);
    expect(m.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-12-31' });
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '91' }, h.token);
    expect((await reval(h, E, '2026-12-31')).body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'CHF' });
    await ts.api('PUT', `${h.H}/rates/CHF/2026-01-01`, { rate: '99' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '91.02.01', name: 'x' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '91.01.01', name: 'x' }, h.token);
    const nl = await reval(h, E, '2026-12-31'); // USD +100 (91.01), CHF −100 (91.02): first line with non-leaf = 91.01
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.01' });
    expect(await count(h, E)).toBe(1);

    const h2 = await setupHousehold(ts, 'RUB');
    const b2 = await books(h2, 'ru', 'RUB');
    await ts.api('POST', `${b2.E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h2.token);
    await ts.api('PUT', `${h2.H}/rates/USD/2026-01-01`, { rate: '90' }, h2.token);
    await post(h2, b2.E, '2026-03-01', [{ account: '52.01', debit: 100 }, { account: '80', credit: 9000 }]);
    expect((await ts.api('POST', `${b2.E}/close-year`, { year: 2026 }, h2.token)).status).toBe(200);
    expect((await reval(h2, b2.E, '2026-12-31')).body.entryIds).toEqual([]); // zero differences → no entry, no YEAR_CLOSED
    await ts.api('PUT', `${h2.H}/rates/USD/2026-12-01`, { rate: '91' }, h2.token);
    const yc = await reval(h2, b2.E, '2026-12-31');
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
  });
});

describe('fx-revaluation fr', () => {
  it('512 immediate, 401/411 écarts de conversion with provision and extourne', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const { E } = await books(h, 'fr', 'EUR');
    for (const code of ['5121', '4111', '4011']) await ts.api('POST', `${E}/chart`, { code, name: code, currency: 'USD' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '0.9' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-12-31`, { rate: '0.8' }, h.token);
    await post(h, E, '2026-03-01', [{ account: '5121', debit: 10000 }, { account: '101', credit: 9000 }]);
    await post(h, E, '2026-03-01', [{ account: '4111', debit: 20000 }, { account: '706', credit: 18000 }]);
    await post(h, E, '2026-03-01', [{ account: '606', debit: 4500 }, { account: '4011', credit: 5000 }]);

    const ny = await reval(h, E, '2026-06-30');
    expect(ny.status).toBe(422);
    expect(ny.body.error.code).toBe('NOT_YEAR_END');

    const r = await reval(h, E, '2026-12-31');
    expect(r.status).toBe(200);
    expect(r.body.accounts).toEqual([
      { account: '4011', currency: 'USD', currencyBalance: -5000, bookBalance: -4500, revalued: -4000, difference: 500 },
      { account: '4111', currency: 'USD', currencyBalance: 20000, bookBalance: 18000, revalued: 16000, difference: -2000 },
      { account: '5121', currency: 'USD', currencyBalance: 10000, bookBalance: 9000, revalued: 8000, difference: -1000 },
    ]);
    expect(r.body.entryIds).toHaveLength(2);
    const [e1, e2] = await Promise.all(r.body.entryIds.map(async (id: string) => (await ts.api('GET', `${E}/entries/${id}`, undefined, h.token)).body));
    const L = 'Écarts de conversion';
    expect(e1).toMatchObject({ date: '2026-12-31', journal: 'OD', label: L, pieceRef: 'FX20261231', reversalOf: null });
    expect(e1.lines).toEqual([
      ln('4011', 500, 0, L, 'USD', 0), ln('477', 0, 500, L, 'EUR', 500),
      ln('476', 2000, 0, L, 'EUR', 2000), ln('4111', 0, 2000, L, 'USD', 0),
      ln('666', 1000, 0, L, 'EUR', 1000), ln('5121', 0, 1000, L, 'USD', 0),
      ln('6865', 2000, 0, L, 'EUR', 2000), ln('1515', 0, 2000, L, 'EUR', 2000),
    ]);
    const X = 'Extourne écarts de conversion';
    expect(e2).toMatchObject({ date: '2027-01-01', journal: 'OD', label: X, pieceRef: 'FX20261231', reversalOf: null, number: 1 });
    expect(e2.lines).toEqual([
      ln('4011', 0, 500, X, 'USD', 0), ln('477', 500, 0, X, 'EUR', 500),
      ln('476', 0, 2000, X, 'EUR', 2000), ln('4111', 2000, 0, X, 'USD', 0),
    ]);
    expect((await reval(h, E, '2026-12-31')).body.entryIds).toEqual([]);
  });

  it('only 512 → no extourne; non-leaf 477; closed extourne year → YEAR_CLOSED', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const { E } = await books(h, 'fr', 'EUR');
    await ts.api('POST', `${E}/chart`, { code: '5121', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '4111', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2024-01-01`, { rate: '0.9' }, h.token);
    await post(h, E, '2024-03-01', [{ account: '5121', debit: 1000 }, { account: '101', credit: 900 }]);
    await ts.api('PUT', `${h.H}/rates/USD/2024-12-31`, { rate: '1' }, h.token);
    const r = await reval(h, E, '2024-12-31');
    expect(r.body.entryIds).toHaveLength(1);
    const e = (await ts.api('GET', `${E}/entries/${r.body.entryIds[0]}`, undefined, h.token)).body;
    expect(e.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['5121', 100, 0], ['766', 0, 100]]);

    await post(h, E, '2024-03-02', [{ account: '4111', debit: 1000 }, { account: '706', credit: 900 }]);
    expect((await ts.api('POST', `${E}/close-year`, { year: 2024 }, h.token)).status).toBe(200);
    expect((await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token)).status).toBe(200);
    await ts.api('PUT', `${h.H}/rates/USD/2025-12-31`, { rate: '1.1' }, h.token);
    const before = await count(h, E);
    const yc = await reval(h, E, '2025-12-31'); // 2025 open, extourne 2026-01-01 closed
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
    expect(await count(h, E)).toBe(before);

    expect((await ts.api('POST', `${E}/chart`, { code: '4771', name: 'x' }, h.token)).status).toBe(201);
    const nl = await reval(h, E, '2025-12-31');
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '477' }); // lines: 4111, 477, 5121, 766
  });
});

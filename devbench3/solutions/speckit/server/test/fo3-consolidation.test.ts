// CHANGE2.md §5: consolidation in a presentation currency (current-rate method), translation differences,
// minority interests with translation, equity-method associates, RATE_MISSING selection.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let t: string;
beforeAll(async () => {
  api = await startApi();
  t = (await api.user()).token;
});
afterAll(async () => {
  await api.close();
});

function client(H: string) {
  const call = (m: string, p: string, body?: unknown) => api.call(m, `${H}${p}`, body, t);
  return {
    call,
    async entity(name: string, currency: string | null): Promise<string> {
      const r = await call('POST', '/entities', { name, type: 'llc', taxId: null });
      if (r.status !== 201) throw new Error('entity ' + JSON.stringify(r.body));
      if (currency) expect((await call('PUT', `/entities/${r.body.id}/books`, { framework: 'ru', currency })).status).toBe(200);
      return r.body.id;
    },
    async own(ownerId: string, ownedId: string, percent: string): Promise<void> {
      expect((await call('POST', '/ownerships', { ownerId, ownedId, percent, from: '2025-01-01', to: null })).status).toBe(201);
    },
    async rate(cur: string, date: string, r: string): Promise<void> {
      expect((await call('PUT', `/rates/${cur}/${date}`, { rate: r })).status).toBe(200);
    },
    async post(id: string, date: string, lines: any[]): Promise<void> {
      const r = await call('POST', `/entities/${id}/entries`, { date, journal: 'OD', label: 'Op', pieceRef: 'P', lines });
      if (r.status !== 201) throw new Error('entry ' + JSON.stringify(r.body));
    },
    cons: (q: string) => call('GET', `/consolidation?${q}`),
  };
}
const ln = (account: string, debit: number, credit: number, partnerId: string | null = null) => ({ account, debit, credit, partnerId });

describe('group with a USD subsidiary and associates', () => {
  let c: ReturnType<typeof client>;
  let P = '', S = '', A = '', N = '', X = '';
  beforeAll(async () => {
    c = client(`/api/households/${await api.household(t, 'RUB')}`);
    P = await c.entity('Parent', 'RUB');
    S = await c.entity('Sub USD', 'USD');
    A = await c.entity('Assoc', 'RUB');
    N = await c.entity('No books', null);
    X = await c.entity('Small', 'RUB');
    await c.own(P, S, '80');
    await c.own(P, A, '25');
    await c.own(P, N, '30');
    await c.own(P, X, '10');
    await c.rate('USD', '2026-01-01', '90');
    await c.rate('USD', '2026-06-30', '95');
    await c.rate('USD', '2026-12-31', '100');
    await c.post(P, '2026-01-10', [ln('51', 1_000_000, 0), ln('80', 0, 1_000_000)]);
    await c.post(P, '2026-02-01', [ln('58', 450_000, 0, S), ln('51', 0, 450_000)]);
    await c.post(S, '2026-01-10', [ln('51', 10_000, 0), ln('80', 0, 10_000)]);
    await c.post(S, '2026-02-01', [ln('51', 5_000, 0), ln('66', 0, 5_000, P)]);
    await c.post(S, '2026-06-30', [ln('62', 2_000, 0), ln('90.01', 0, 2_000)]);
    await c.post(A, '2026-03-01', [ln('51', 40_002, 0), ln('80', 0, 40_002)]);
    await c.post(A, '2026-04-01', [ln('51', 10_001, 0), ln('91.01', 0, 10_001)]);
    await c.post(X, '2026-04-01', [ln('51', 5, 0), ln('80', 0, 5)]);
  });

  it('default presentation currency = parent book currency (RUB)', async () => {
    const r = await c.cons(`parentId=${P}&year=2026`);
    expect(r.status).toBe(200);
    const [a, b] = [P, S].sort();
    expect(r.body).toEqual({
      parentId: P,
      year: 2026,
      currency: 'RUB',
      perimeter: [{ entityId: P, interest: '100.000000' }, { entityId: S, interest: '80.000000' }],
      // S: 80 at 90 (−900 000), 90.01 at 95 (−190 000); 51/62 at the closing rate 100
      accounts: [
        { code: '51', balance: 2_050_000 },
        { code: '62', balance: 200_000 },
        { code: '80', balance: -1_900_000 },
        { code: '90.01', balance: -190_000 },
      ],
      intercompany: [{ a, b, difference: -50_000 }],
      minorityInterests: [{ entityId: S, amount: 202_000 }],
      totalMinority: 202_000,
      translation: [{ entityId: S, amount: 110_000 }],
      totalTranslation: 110_000,
      associates: [{ entityId: A, interest: '25.000000', equity: 40_002, share: 10_001 }],
      totalAssociates: 10_001,
    });
  });

  it('presentation currency USD', async () => {
    const r = await c.cons(`parentId=${P}&year=2026&currency=USD`);
    expect(r.status).toBe(200);
    const [a, b] = [P, S].sort();
    expect(r.body).toMatchObject({
      currency: 'USD',
      // P: 80 at 1/90 → −11 111; 51 550 000/100 → 5 500; 58 (eliminated) 450 000/100 → 4 500
      accounts: [
        { code: '51', balance: 20_500 },
        { code: '62', balance: 2_000 },
        { code: '80', balance: -21_111 },
        { code: '90.01', balance: -2_000 },
      ],
      intercompany: [{ a, b, difference: -500 }],
      minorityInterests: [{ entityId: S, amount: 2_000 }],
      totalMinority: 2_000,
      translation: [{ entityId: P, amount: -1_111 }],
      totalTranslation: -1_111,
      // −R(−40 002 / 100) = 400; R(400 × 25 %) = 100
      associates: [{ entityId: A, interest: '25.000000', equity: 400, share: 100 }],
      totalAssociates: 100,
    });
  });

  it('validation and missing rates', async () => {
    expect((await c.cons(`parentId=${P}&year=2026&currency=usd`)).status).toBe(400);
    expect((await c.cons(`parentId=${P}&year=2026&currency=US`)).status).toBe(400);
    const r = await c.cons(`parentId=${P}&year=2026&currency=GBP`);
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'GBP', date: '2026-01-10' });
  });
});

describe('RATE_MISSING: earliest date, then smaller currency', () => {
  it('ties on the date are broken by currency', async () => {
    const c = client(`/api/households/${await api.household(t, 'RUB')}`);
    const P = await c.entity('P', 'RUB');
    const S = await c.entity('S', 'USD');
    await c.own(P, S, '100');
    await c.post(P, '2026-03-01', [ln('51', 100, 0), ln('80', 0, 100)]);
    // S has no rate at all; the subsidiary needs USD and ZAR on 2026-01-05 for its equity line
    await c.rate('USD', '2026-01-05', '90');
    await c.post(S, '2026-01-05', [ln('51', 100, 0), ln('80', 0, 100)]);
    expect((await c.call('DELETE', '/rates/USD/2026-01-05')).status).toBe(204);
    const r = await c.cons(`parentId=${P}&year=2026&currency=ZAR`);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-05' });
    const r2 = await c.cons(`parentId=${P}&year=2026`);
    expect(r2.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-05' });
    await c.rate('USD', '2026-01-01', '90');
    const r3 = await c.cons(`parentId=${P}&year=2026`);
    expect(r3.status).toBe(200);
    expect(r3.body.accounts).toEqual([{ code: '51', balance: 9_100 }, { code: '80', balance: -9_100 }]);
    expect(r3.body.translation).toEqual([]);
  });
});

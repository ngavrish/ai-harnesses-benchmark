import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/db.js';
import { client, newHousehold, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;
beforeAll(async () => {
  s = await startTestServer();
  await client(s.base).put('/api/__test/clock', { now: '2026-06-15T12:00:00.000Z' });
});
afterAll(async () => {
  await s.close();
});

describe('performance', () => {
  it('computes monthly returns, twr and irr', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'Inv', currency: 'USD', openingBalance: 100000 })).body.id;
    const other = (await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 0 })).body.id;
    const inc = (await u.post(`${H}/categories`, { name: 'Div', kind: 'income' })).body.id;
    const exp = (await u.post(`${H}/categories`, { name: 'Fees', kind: 'expense' })).body.id;
    await u.post(`${H}/transactions`, { type: 'transfer', date: '2026-01-11', accountId: other, toAccountId: acc, amount: 10000 });
    await u.post(`${H}/transactions`, { type: 'income', date: '2026-01-20', accountId: acc, amount: 2000, splits: [{ categoryId: inc, amount: 2000 }] });
    await u.post(`${H}/transactions`, { type: 'expense', date: '2026-02-05', accountId: acc, amount: 500, splits: [{ categoryId: exp, amount: 500 }] });
    await u.post(`${H}/transactions`, { type: 'transfer', date: '2026-02-28', accountId: acc, toAccountId: other, amount: 20000 });

    const r = await u.get(`${H}/accounts/${acc}/performance?from=2026-01&to=2026-02`);
    expect(r.status).toBe(200);
    // R1 = 2000 / (100000 + 10000*20/31); R2 = -500 / 112000
    expect(r.body).toEqual({
      accountId: acc,
      currency: 'USD',
      months: [
        { month: '2026-01', bmv: 100000, emv: 112000, flows: 10000, return: '0.018788' },
        { month: '2026-02', bmv: 112000, emv: 91500, flows: -20000, return: '-0.004464' },
      ],
      twr: '0.014240',
      irr: '0.0890',
    });
  });

  it('returns null when the denominator is not positive and validates the range', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'Z', currency: 'USD' })).body.id;
    const r = await u.get(`${H}/accounts/${acc}/performance?from=2026-01&to=2026-01`);
    expect(r.body).toEqual({ accountId: acc, currency: 'USD', months: [{ month: '2026-01', bmv: 0, emv: 0, flows: 0, return: null }], twr: null, irr: null });
    expect((await u.get(`${H}/accounts/${acc}/performance?from=2026-02&to=2026-01`)).status).toBe(400);
    expect((await u.get(`${H}/accounts/${acc}/performance?from=2016-01&to=2026-01`)).status).toBe(400);
    expect((await u.get(`${H}/accounts/${acc}/performance?from=2026-1&to=2026-01`)).status).toBe(400);
    expect((await u.get(`${H}/accounts/${crypto.randomUUID()}/performance?from=2026-01&to=2026-01`)).status).toBe(404);
  });

  it('includes market value of holdings and reports missing prices', async () => {
    const { u, H, hid } = await newHousehold(s.base);
    db().run(
      "INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?)",
      hid,
      JSON.stringify({ id: 's', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1 }),
    );
    const acc = (await u.post(`${H}/accounts`, { name: 'B', currency: 'USD', openingBalance: 10000 })).body.id;
    await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-15', symbol: 'MSFT', side: 'buy', quantity: '2', price: 1000 });
    await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-15', symbol: 'AAPL', side: 'buy', quantity: '1', price: 1000 });
    const miss = await u.get(`${H}/accounts/${acc}/performance?from=2026-01&to=2026-02`);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'AAPL', date: '2026-01-31' });
    await u.put(`${H}/prices/MSFT/2026-01-01`, { price: 1100 });
    await u.put(`${H}/prices/AAPL/2026-01-01`, { price: 900 });
    const r = await u.get(`${H}/accounts/${acc}/performance?from=2026-01&to=2026-01`);
    // V(Jan 31) = 10000 - 3000 + 2*1100 + 900 = 10100 ; R = 100 / 10000
    expect(r.body.months[0]).toEqual({ month: '2026-01', bmv: 10000, emv: 10100, flows: 0, return: '0.010000' });
    expect(r.body.twr).toBe('0.010000');
  });
});

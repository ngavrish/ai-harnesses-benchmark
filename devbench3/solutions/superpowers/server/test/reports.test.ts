import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

describe('reports', () => {
  it('budgets with recursive rollover and conversion', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const usd = await acc('USD', 'USD');
    const eur = await acc('EUR', 'EUR');
    const food = await cat('food');
    const apps = await cat('Apps');
    const tx = (accountId: string, date: string, amount: number, categoryId = food.id) =>
      ts.api('POST', `${H}/transactions`, { type: 'expense', date, accountId, amount, splits: [{ categoryId, amount }] }, token);
    await ts.api('PUT', `${H}/budgets/2026-01/${food.id}`, { limit: 1000, rollover: true }, token);
    await ts.api('PUT', `${H}/budgets/2026-02/${food.id}`, { limit: 1000, rollover: true }, token);
    await ts.api('PUT', `${H}/budgets/2026-03/${food.id}`, { limit: 1000, rollover: false }, token);
    await ts.api('PUT', `${H}/budgets/2026-03/${apps.id}`, { limit: 50, rollover: false }, token);
    await tx(usd.id, '2026-01-10', 300);
    await tx(usd.id, '2026-02-10', 1500);
    await tx(eur.id, '2026-03-02', 101, apps.id);
    const miss = await ts.api('GET', `${H}/budgets?month=2026-03`, undefined, token);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-03-02' });
    await ts.api('PUT', `${H}/rates/EUR/2026-03-01`, { rate: '1.5' }, token);
    const r = await ts.api('GET', `${H}/budgets?month=2026-03`, undefined, token);
    expect(r.status).toBe(200);
    // Jan: rem 700; Feb: 1000+700-1500=200; Mar carry 200
    expect(r.body.map((b: any) => [b.categoryId, b.spent, b.carryIn, b.available, b.remaining, b.over])).toEqual([
      [apps.id, 152, 0, 50, -102, true],
      [food.id, 0, 200, 1200, 1200, false],
    ]);
    expect((await ts.api('GET', `${H}/budgets?month=2026-3`, undefined, token)).status).toBe(400);
    const cats = await ts.api('GET', `${H}/reports/categories?month=2026-02`, undefined, token);
    expect(cats.body).toEqual({ baseCurrency: 'USD', categories: [{ categoryId: food.id, name: 'food', spent: 1500 }] });
  });

  it('cashflow, networth, RATE_MISSING ordering', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const usd = await acc('USD', 'USD', 10000);
    const eur = await acc('EUR', 'EUR', 1000);
    const gbp = await acc('GBP', 'GBP', 0);
    const food = await cat('Food');
    const sal = await cat('Salary', 'income');
    const post = (b: any) => ts.api('POST', `${H}/transactions`, b, token);
    await post({ type: 'income', date: '2026-01-15', accountId: usd.id, amount: 5000, splits: [{ categoryId: sal.id, amount: 5000 }] });
    await post({ type: 'expense', date: '2026-01-20', accountId: eur.id, amount: 333, splits: [{ categoryId: food.id, amount: 333 }] });
    await post({ type: 'expense', date: '2026-03-01', accountId: gbp.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }] });
    await post({ type: 'transfer', date: '2026-02-01', accountId: usd.id, toAccountId: eur.id, amount: 1000, toAmount: 900 });
    let cf = await ts.api('GET', `${H}/reports/cashflow?from=2026-01&to=2026-03`, undefined, token);
    expect(cf.status).toBe(422);
    expect(cf.body.error).toMatchObject({ currency: 'EUR', date: '2026-01-20' });
    await ts.api('PUT', `${H}/rates/EUR/2026-01-01`, { rate: '1.5' }, token);
    await ts.api('PUT', `${H}/rates/GBP/2026-01-01`, { rate: '1.255' }, token);
    cf = await ts.api('GET', `${H}/reports/cashflow?from=2025-12&to=2026-03`, undefined, token);
    expect(cf.body).toEqual({
      baseCurrency: 'USD',
      months: [
        { month: '2025-12', income: 0, expense: 0, net: 0 },
        { month: '2026-01', income: 5000, expense: 500, net: 4500 }, // 333*1.5=499.5 → 500
        { month: '2026-02', income: 0, expense: 0, net: 0 },
        { month: '2026-03', income: 0, expense: 126, net: -126 }, // 125.5 → 126
      ],
    });
    for (const qs of ['from=2026-02&to=2026-01', 'from=2016-01&to=2026-01', 'from=2026-1&to=2026-02', 'to=2026-01']) {
      expect((await ts.api('GET', `${H}/reports/cashflow?${qs}`, undefined, token)).status).toBe(400);
    }
    expect((await ts.api('GET', `${H}/reports/cashflow?from=2016-02&to=2026-01`, undefined, token)).status).toBe(200);
    const nw = await ts.api('GET', `${H}/reports/networth?from=2025-12&to=2026-03`, undefined, token);
    expect(nw.status).toBe(422);
    expect(nw.body.error).toMatchObject({ currency: 'EUR', date: '2025-12-31' });
    await ts.api('PUT', `${H}/rates/EUR/2025-12-01`, { rate: '1' }, token);
    const nw2 = await ts.api('GET', `${H}/reports/networth?from=2025-12&to=2026-03`, undefined, token);
    // Dec: usd 10000 + eur 1000*1 = 11000 (gbp 0 balance needs no rate)
    // Jan: usd 15000 + eur 667*1.5=1000.5→1001 => 16001
    // Feb: usd 14000 + eur 1567*1.5=2350.5→2351 => 16351
    // Mar: + gbp -100*1.255=-125.5 → -126 => 16225
    expect(nw2.body.months).toEqual([
      { month: '2025-12', value: 11000 },
      { month: '2026-01', value: 16001 },
      { month: '2026-02', value: 16351 },
      { month: '2026-03', value: 16225 },
    ]);
  });
});

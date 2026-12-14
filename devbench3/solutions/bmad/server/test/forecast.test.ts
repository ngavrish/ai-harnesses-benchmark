import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/db.js';
import { systemCtx } from '../src/context.js';
import { writeEnt } from '../src/store.js';
import { client, newHousehold, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;
beforeAll(async () => {
  s = await startTestServer();
  await client(s.base).put('/api/__test/clock', { now: '2026-06-15T12:00:00.000Z' });
});
afterAll(async () => {
  await s.close();
});

function bill(hid: string, data: Record<string, unknown>): string {
  const id = crypto.randomUUID();
  db().immediate(() => writeEnt(systemCtx(hid), 'bill', id, data));
  return id;
}

describe('forecast', () => {
  it('orders events by day and source and tracks min / first negative', async () => {
    const { u, H, hid } = await newHousehold(s.base);
    db().run(
      "INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?)",
      hid,
      JSON.stringify({ id: 's', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1 }),
    );
    const acc = (await u.post(`${H}/accounts`, { name: 'Main', currency: 'USD', openingBalance: 100000 })).body.id;
    const oth = (await u.post(`${H}/accounts`, { name: 'Other', currency: 'USD' })).body.id;
    const inc = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body.id;
    const exp = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body.id;
    await u.post(`${H}/transactions`, { type: 'income', date: '2026-02-10', accountId: acc, amount: 5000, splits: [{ categoryId: inc, amount: 5000 }] });
    const t1 = (await u.post(`${H}/transactions`, { type: 'expense', date: '2026-03-05', accountId: acc, amount: 3000, splits: [{ categoryId: exp, amount: 3000 }] })).body.id;
    const tr = (await u.post(`${H}/trades`, { accountId: acc, date: '2026-03-05', symbol: 'X', side: 'buy', quantity: '1', price: 1000 })).body.id;
    const t2 = (await u.post(`${H}/transactions`, { type: 'income', date: '2026-03-15', accountId: acc, amount: 700, splits: [{ categoryId: inc, amount: 700 }] })).body.id;
    const r1 = (await u.post(`${H}/recurring`, { template: { type: 'expense', accountId: acc, amount: 1000, splits: [{ categoryId: exp, amount: 1000 }] }, startDate: '2026-01-15', frequency: 'monthly' })).body.id;
    const r2 = (await u.post(`${H}/recurring`, { template: { type: 'transfer', accountId: oth, toAccountId: acc, amount: 2500 }, startDate: '2026-03-10', frequency: 'monthly' })).body.id;
    const loan = (await u.post(`${H}/loans`, { name: 'Car', principal: 3000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-03-20', accountId: acc })).body.id;
    await u.post(`${H}/loans`, { name: 'Other loan', principal: 3000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-03-20' });
    const b1 = bill(hid, { accountId: acc, status: 'pending', dueDate: '2026-02-20', amount: 200000 });
    const b2 = bill(hid, { accountId: acc, status: 'approved', dueDate: '2026-03-15', amount: 500 });
    bill(hid, { accountId: acc, status: 'draft', dueDate: '2026-03-15', amount: 7 });
    bill(hid, { accountId: acc, status: 'pending', dueDate: '2026-04-15', amount: 7 });

    const r = await u.get(`${H}/accounts/${acc}/forecast?from=2026-03-01&to=2026-03-31`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      accountId: acc,
      currency: 'USD',
      opening: 105000,
      closing: -98300,
      min: { date: '2026-03-05', balance: -99000 },
      firstNegative: '2026-03-01',
      points: [
        { date: '2026-03-01', balance: -95000, events: [{ source: 'bill', id: b1, amount: -200000 }] },
        { date: '2026-03-05', balance: -99000, events: [{ source: 'transaction', id: t1, amount: -3000 }, { source: 'transaction', id: tr, amount: -1000 }] },
        { date: '2026-03-10', balance: -96500, events: [{ source: 'recurring', id: r2, amount: 2500 }] },
        {
          date: '2026-03-15', balance: -97300, events: [
            { source: 'transaction', id: t2, amount: 700 },
            { source: 'recurring', id: r1, amount: -1000 },
            { source: 'bill', id: b2, amount: -500 },
          ],
        },
        { date: '2026-03-20', balance: -98300, events: [{ source: 'loan', id: loan, amount: -1000 }] },
      ],
    });
  });

  it('skips occurrences already created and handles empty ranges', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'Main', currency: 'USD', openingBalance: 500 })).body.id;
    const exp = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body.id;
    const rule = (await u.post(`${H}/recurring`, { template: { type: 'expense', accountId: acc, amount: 100, splits: [{ categoryId: exp, amount: 100 }] }, startDate: '2026-03-01', frequency: 'weekly' })).body.id;
    const run = await u.post(`${H}/recurring/run`, { until: '2026-03-08' });
    expect(run.body.created).toHaveLength(2);
    // delete the created one on 03-08: it must not reappear in the forecast
    await u.del(`${H}/transactions/${run.body.created[1].id}`);
    const r = await u.get(`${H}/accounts/${acc}/forecast?from=2026-03-02&to=2026-03-15`);
    expect(r.body.opening).toBe(400);
    expect(r.body.points).toEqual([{ date: '2026-03-15', balance: 300, events: [{ source: 'recurring', id: rule, amount: -100 }] }]);
    expect(r.body.min).toEqual({ date: '2026-03-15', balance: 300 });
    expect(r.body.firstNegative).toBe(null);

    const e = await u.get(`${H}/accounts/${acc}/forecast?from=2026-01-01&to=2026-01-31`);
    expect(e.body).toMatchObject({ opening: 500, closing: 500, min: { date: '2026-01-01', balance: 500 }, firstNegative: null, points: [] });

    expect((await u.get(`${H}/accounts/${acc}/forecast?from=2026-01-02&to=2026-01-01`)).status).toBe(400);
    expect((await u.get(`${H}/accounts/${acc}/forecast?from=2026-01-01&to=2027-01-02`)).status).toBe(400);
    expect((await u.get(`${H}/accounts/${acc}/forecast?from=2026-01-01&to=2027-01-01`)).status).toBe(200);
    expect((await u.get(`${H}/accounts/${acc}/forecast?to=2026-12-31`)).status).toBe(400);
    expect((await u.get(`${H}/accounts/${crypto.randomUUID()}/forecast?from=2026-01-01&to=2026-01-31`)).status).toBe(404);
  });
});

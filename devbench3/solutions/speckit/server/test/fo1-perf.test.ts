import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  process.env.PAYBILL_WEBHOOK_SECRET = 'whsec_test';
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

async function makeFamily(hid: string): Promise<void> {
  const body = JSON.stringify({
    id: `ev_${hid}`,
    type: 'subscription.created',
    data: { subscription: { id: `sub_${hid}`, reference: hid, plan: 'family', status: 'active', version: 1, currentPeriodEnd: '2099-01-01T00:00:00Z' } },
  });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_test').update(`${t}.`).update(body).digest('hex');
  const r = await api.call('POST', '/api/billing/webhook', body, undefined, { 'Content-Type': 'application/json', 'Paybill-Signature': `t=${t},v1=${sig}` });
  if (r.status !== 200) throw new Error('webhook failed');
}

async function setup() {
  const u = await api.user();
  const hid = await api.household(u.token, 'USD');
  await makeFamily(hid);
  const H = `/api/households/${hid}`;
  const call = (m: string, p: string, b?: unknown) => api.call(m, H + p, b, u.token);
  return { u, hid, H, call };
}

describe('performance', () => {
  it('modified Dietz months, TWR, IRR', async () => {
    const { call } = await setup();
    const acc = (await call('POST', '/accounts', { name: 'Inv', currency: 'USD', openingBalance: 100000 })).body;
    const bank = (await call('POST', '/accounts', { name: 'Bank', currency: 'USD', openingBalance: 0 })).body;
    const inc = (await call('POST', '/categories', { name: 'Div', kind: 'income' })).body;
    await call('POST', '/transactions', { type: 'transfer', date: '2026-01-11', accountId: bank.id, toAccountId: acc.id, amount: 20000 });
    await call('POST', '/transactions', { type: 'income', date: '2026-01-15', accountId: acc.id, amount: 1000, splits: [{ categoryId: inc.id, amount: 1000 }] });
    await call('POST', '/trades', { accountId: acc.id, date: '2026-02-10', symbol: 'X', side: 'buy', quantity: '10', price: 100 });
    await call('POST', '/transactions', { type: 'transfer', date: '2026-02-28', accountId: acc.id, toAccountId: bank.id, amount: 5000 });
    await call('PUT', '/prices/X/2026-03-01', { price: 150 });
    const miss = await call('GET', `/accounts/${acc.id}/performance?from=2026-01&to=2026-02`);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'X', date: '2026-02-28' });
    await call('PUT', '/prices/X/2026-02-20', { price: 150 });
    const r = await call('GET', `/accounts/${acc.id}/performance?from=2026-01&to=2026-02`);
    expect(r.body).toEqual({
      accountId: acc.id,
      currency: 'USD',
      months: [
        // R = 1000 / (100000 + 20000·20/31)
        { month: '2026-01', bmv: 100000, emv: 121000, flows: 20000, return: '0.008857' },
        // R = (116500 − 121000 + 5000) / 121000
        { month: '2026-02', bmv: 121000, emv: 116500, flows: -5000, return: '0.004132' },
      ],
      twr: '0.013026',
      irr: '0.0825',
    });
    expect((await call('GET', `/accounts/${acc.id}/performance?from=2026-03&to=2026-02`)).status).toBe(400);
    expect((await call('GET', `/accounts/${acc.id}/performance?from=2010-01&to=2020-01`)).status).toBe(400);
    // empty account: denominator 0 → null
    const empty = (await call('POST', '/accounts', { name: 'Empty', currency: 'USD' })).body;
    const e = (await call('GET', `/accounts/${empty.id}/performance?from=2026-01&to=2026-01`)).body;
    expect(e).toMatchObject({ months: [{ month: '2026-01', bmv: 0, emv: 0, flows: 0, return: null }], twr: null, irr: null });
  });
});

describe('forecast', () => {
  it('projects transactions, trades, recurring, loans and bills', async () => {
    const { call } = await setup();
    const a = (await call('POST', '/accounts', { name: 'A', currency: 'USD', openingBalance: 10000 })).body;
    const b = (await call('POST', '/accounts', { name: 'B', currency: 'USD', openingBalance: 0 })).body;
    const exp = (await call('POST', '/categories', { name: 'Rent', kind: 'expense' })).body;
    const inc = (await call('POST', '/categories', { name: 'Pay', kind: 'income' })).body;
    const rec1 = (await call('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 2000, splits: [{ categoryId: exp.id, amount: 2000 }] }, startDate: '2026-02-10', frequency: 'monthly' })).body;
    await call('POST', '/recurring/run', { until: '2026-02-28' });
    const rec2 = (await call('POST', '/recurring', { template: { type: 'transfer', accountId: b.id, toAccountId: a.id, amount: 700 }, startDate: '2026-03-20', frequency: 'monthly' })).body;
    const t1 = (await call('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: a.id, amount: 3000, splits: [{ categoryId: exp.id, amount: 3000 }] })).body;
    const tr = (await call('POST', '/trades', { accountId: a.id, date: '2026-03-05', symbol: 'X', side: 'buy', quantity: '1', price: 500 })).body;
    const t2 = (await call('POST', '/transactions', { type: 'income', date: '2026-03-05', accountId: a.id, amount: 1000, splits: [{ categoryId: inc.id, amount: 1000 }] })).body;
    const loan = (await call('POST', '/loans', { name: 'L', principal: 20000, annualRate: '0', termMonths: 2, firstPaymentDate: '2026-03-15', accountId: a.id })).body;
    await call('PUT', '/approval-policy', { rules: [{ minAmount: 0, approvals: 1 }] });
    const v = (await call('POST', '/vendors', { name: 'V', country: 'FR', defaultCategoryId: exp.id })).body;
    const bill = (await call('POST', '/bills', { vendorId: v.id, accountId: a.id, number: '1', issueDate: '2026-02-01', dueDate: '2026-02-20', amount: 400 })).body;
    await call('POST', `/bills/${bill.id}/submit`);
    // draft bills are ignored
    await call('POST', '/bills', { vendorId: v.id, accountId: a.id, number: '2', issueDate: '2026-02-01', dueDate: '2026-03-02', amount: 1 });

    const f = await call('GET', `/accounts/${a.id}/forecast?from=2026-03-01&to=2026-03-31`);
    expect(f.body).toEqual({
      accountId: a.id,
      currency: 'USD',
      opening: 8000,
      closing: -6200,
      min: { date: '2026-03-15', balance: -6900 },
      firstNegative: '2026-03-15',
      points: [
        { date: '2026-03-01', balance: 7600, events: [{ source: 'bill', id: bill.id, amount: -400 }] },
        {
          date: '2026-03-05',
          balance: 5100,
          events: [
            { source: 'transaction', id: t1.id, amount: -3000 },
            { source: 'transaction', id: t2.id, amount: 1000 },
            { source: 'transaction', id: tr.id, amount: -500 },
          ],
        },
        { date: '2026-03-10', balance: 3100, events: [{ source: 'recurring', id: rec1.id, amount: -2000 }] },
        { date: '2026-03-15', balance: -6900, events: [{ source: 'loan', id: loan.id, amount: -10000 }] },
        { date: '2026-03-20', balance: -6200, events: [{ source: 'recurring', id: rec2.id, amount: 700 }] },
      ],
    });
    const fb = (await call('GET', `/accounts/${b.id}/forecast?from=2026-03-01&to=2026-03-31`)).body;
    expect(fb.points).toEqual([{ date: '2026-03-20', balance: -700, events: [{ source: 'recurring', id: rec2.id, amount: -700 }] }]);
    expect(fb.min).toEqual({ date: '2026-03-20', balance: -700 });
    expect((await call('GET', `/accounts/${a.id}/forecast?from=2026-03-01&to=2027-03-01`)).status).toBe(200); // 366 days inclusive
    expect((await call('GET', `/accounts/${a.id}/forecast?from=2026-03-01&to=2027-03-02`)).status).toBe(400);
    expect((await call('GET', `/accounts/${a.id}/forecast?from=2026-03-02&to=2026-03-01`)).status).toBe(400);
    expect((await call('GET', `/accounts/${a.id}/forecast?from=2026-01-01&to=2026-12-31`)).status).toBe(200);
    expect((await call('GET', `/accounts/nope/forecast?from=2026-03-01&to=2026-03-02`)).status).toBe(404);
  });
});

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

let evn = 0;
async function makeFamily(a: Api, hid: string): Promise<void> {
  const body = JSON.stringify({
    id: `ev_${hid}_${++evn}`,
    type: 'subscription.created',
    data: { subscription: { id: `sub_${hid}`, reference: hid, plan: 'family', status: 'active', version: 1, currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false } },
  });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', process.env.PAYBILL_WEBHOOK_SECRET ?? '').update(`${t}.`).update(body).digest('hex');
  const r = await a.call('POST', '/api/billing/webhook', body, undefined, { 'Content-Type': 'application/json', 'Paybill-Signature': `t=${t},v1=${sig}` });
  if (r.status !== 200) throw new Error('webhook failed ' + JSON.stringify(r.body));
}

async function setup(base = 'USD') {
  const u = await api.user();
  const hid = await api.household(u.token, base);
  const H = `/api/households/${hid}`;
  const call = (m: string, p: string, b?: unknown) => api.call(m, H + p, b, u.token);
  return { u, hid, H, call };
}

describe('investments', () => {
  it('requires the family plan', async () => {
    const { call } = await setup();
    const acc = await call('POST', '/accounts', { name: 'Broker', currency: 'USD', openingBalance: 1000 });
    const r = await call('POST', '/trades', { accountId: acc.body.id, date: '2026-01-10', symbol: 'AAA', side: 'buy', quantity: '1', price: 100 });
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('PLAN_REQUIRED');
  });

  it('trades, FIFO holdings, prices, balances, networth', async () => {
    const { hid, call } = await setup();
    await makeFamily(api, hid);
    const acc = (await call('POST', '/accounts', { name: 'Broker', currency: 'USD', openingBalance: 100000 })).body;
    const t1 = await call('POST', '/trades', { accountId: acc.id, date: '2026-01-10', symbol: 'AAA', side: 'buy', quantity: '10', price: 1000, fee: 50 });
    expect(t1.status).toBe(201);
    expect(t1.body).toMatchObject({ accountId: acc.id, date: '2026-01-10', symbol: 'AAA', side: 'buy', quantity: '10.000000', price: 1000, fee: 50, version: 1 });
    const t2 = await call('POST', '/trades', { accountId: acc.id, date: '2026-01-20', symbol: 'AAA', side: 'buy', quantity: '3', price: 1001, fee: 1 });
    expect(t2.body.fee).toBe(1);
    // oversell → INSUFFICIENT_QUANTITY
    const over = await call('POST', '/trades', { accountId: acc.id, date: '2026-02-05', symbol: 'AAA', side: 'sell', quantity: '13.000001', price: 1500 });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    // backdated sell before the buys → INSUFFICIENT_QUANTITY
    const back = await call('POST', '/trades', { accountId: acc.id, date: '2026-01-15', symbol: 'AAA', side: 'sell', quantity: '11', price: 1500 });
    expect(back.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    const s1 = await call('POST', '/trades', { accountId: acc.id, date: '2026-02-05', symbol: 'AAA', side: 'sell', quantity: '11', price: 1500, fee: 30 });
    expect(s1.status).toBe(201);
    // deleting a buy would break the chronology
    const delBuy = await call('DELETE', `/trades/${t1.body.id}`);
    expect(delBuy.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    // trades are immutable
    const patch = await call('PATCH', `/trades/${t1.body.id}`, { price: 2 });
    expect(patch.status).toBe(400);
    expect(patch.body.error.code).toBe('VALIDATION');
    // bad formats
    expect((await call('POST', '/trades', { accountId: acc.id, date: '2026-02-05', symbol: 'aaa', side: 'buy', quantity: '1', price: 1 })).status).toBe(400);
    expect((await call('POST', '/trades', { accountId: acc.id, date: '2026-02-05', symbol: 'AAA', side: 'buy', quantity: '1.1234567', price: 1 })).status).toBe(400);
    expect((await call('POST', '/trades', { accountId: acc.id, date: '2026-02-05', symbol: 'AAA', side: 'buy', quantity: '0', price: 1 })).status).toBe(400);
    // balance: 100000 − 10050 − 3004 + (16500 − 30)
    const a = await call('GET', `/accounts/${acc.id}`);
    expect(a.body.balance).toBe(103416);
    const asOf = await call('GET', `/accounts/${acc.id}/balance?asOf=2026-01-31`);
    expect(asOf.body.balance).toBe(100000 - 10050 - 3004);
    // prices
    const p0 = await call('PUT', '/prices/AAA/2026-02-01', { price: 1600 });
    expect(p0.body).toEqual({ symbol: 'AAA', date: '2026-02-01', price: 1600 });
    expect((await call('PUT', '/prices/AAA/2026-02-01', { price: 0 })).status).toBe(400);
    // holdings: lot1 (10, 10050) fully removed, 1 of lot2 (3, 3004) → round(3004/3)=1001
    const h = await call('GET', `/accounts/${acc.id}/holdings?asOf=2026-02-28`);
    expect(h.body).toEqual({
      asOf: '2026-02-28',
      positions: [{ symbol: 'AAA', quantity: '2.000000', cost: 2003, price: 1600, marketValue: 3200, unrealized: 1197, lots: [{ date: '2026-01-20', quantity: '2.000000', cost: 2003 }] }],
      realized: 16470 - 11051,
    });
    const h0 = await call('GET', `/accounts/${acc.id}/holdings?asOf=2026-01-25`);
    expect(h0.body.positions[0]).toMatchObject({ quantity: '13.000000', cost: 13054, price: null, marketValue: null, unrealized: null });
    expect(h0.body.realized).toBe(0);
    // networth: January has no price → PRICE_MISSING
    const nw0 = await call('GET', '/reports/networth?from=2026-01&to=2026-02');
    expect(nw0.status).toBe(422);
    expect(nw0.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'AAA', date: '2026-01-31' });
    await call('PUT', '/prices/AAA/2026-01-15', { price: 1100 });
    const nw = await call('GET', '/reports/networth?from=2025-12&to=2026-02');
    expect(nw.body.months).toEqual([
      { month: '2025-12', value: 100000 },
      { month: '2026-01', value: 100000 - 13054 + 13 * 1100 },
      { month: '2026-02', value: 103416 + 3200 },
    ]);
    const prices = await call('GET', '/prices?symbol=AAA');
    expect(prices.body.map((p: any) => p.date)).toEqual(['2026-01-15', '2026-02-01']);
    // list ordering & filter
    const list = await call('GET', `/trades?accountId=${acc.id}`);
    expect(list.body.map((t: any) => t.date)).toEqual(['2026-01-10', '2026-01-20', '2026-02-05']);
    expect((await call('GET', '/trades?accountId=nope')).body).toEqual([]);
    // account with trades cannot be deleted
    expect((await call('DELETE', `/accounts/${acc.id}`)).body.error.code).toBe('IN_USE');
    // delete the sell → ok
    expect((await call('DELETE', `/trades/${s1.body.id}`)).status).toBe(204);
    expect((await call('DELETE', '/prices/AAA/2020-01-01')).status).toBe(404);
    expect((await call('DELETE', '/prices/AAA/2026-02-01')).status).toBe(204);
  });

  it('fractional quantities round like cash', async () => {
    const { hid, call } = await setup();
    await makeFamily(api, hid);
    const acc = (await call('POST', '/accounts', { name: 'B', currency: 'USD' })).body;
    await call('POST', '/trades', { accountId: acc.id, date: '2026-01-10', symbol: 'B.X', side: 'buy', quantity: '0.5', price: 3 });
    // 0.5 × 3 = 1.5 → 2
    expect((await call('GET', `/accounts/${acc.id}`)).body.balance).toBe(-2);
    await call('PUT', '/prices/B.X/2026-01-01', { price: 5 });
    const h = await call('GET', `/accounts/${acc.id}/holdings?asOf=2026-01-10`);
    expect(h.body.positions[0]).toMatchObject({ quantity: '0.500000', cost: 2, marketValue: 3, unrealized: 1 });
  });

  it('PRICE_MISSING is checked before RATE_MISSING; periods and reconciliation', async () => {
    const { hid, call } = await setup();
    await makeFamily(api, hid);
    const eur = (await call('POST', '/accounts', { name: 'EUR', currency: 'EUR', openingBalance: 500 })).body;
    const acc = (await call('POST', '/accounts', { name: 'B', currency: 'USD', openingBalance: 1000 })).body;
    await call('POST', '/trades', { accountId: acc.id, date: '2026-03-10', symbol: 'ZZZ', side: 'buy', quantity: '1', price: 100 });
    const nw = await call('GET', '/reports/networth?from=2026-01&to=2026-03');
    expect(nw.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'ZZZ', date: '2026-03-31' });
    await call('PUT', '/prices/ZZZ/2026-03-01', { price: 150 });
    const nw2 = await call('GET', '/reports/networth?from=2026-01&to=2026-03');
    expect(nw2.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-01-31' });
    await call('PUT', '/rates/EUR/2026-01-01', { rate: '1.5' });
    const nw3 = await call('GET', '/reports/networth?from=2026-03&to=2026-03');
    expect(nw3.body.months).toEqual([{ month: '2026-03', value: 750 + 1000 - 100 + 150 }]);
    // reconcile and closed period
    const rec = await call('POST', `/accounts/${acc.id}/reconcile`, { date: '2026-03-10', balance: 900 });
    expect(rec.status).toBe(200);
    const r1 = await call('POST', '/trades', { accountId: acc.id, date: '2026-03-10', symbol: 'ZZZ', side: 'buy', quantity: '1', price: 100 });
    expect(r1.body.error.code).toBe('RECONCILED');
    await call('PUT', '/period', { closedThrough: '2026-02' });
    const r2 = await call('POST', '/trades', { accountId: eur.id, date: '2026-02-10', symbol: 'ZZZ', side: 'buy', quantity: '1', price: 100 });
    expect(r2.body.error.code).toBe('PERIOD_CLOSED');
    expect((await call('PUT', '/prices/ZZZ/2026-02-01', { price: 1 })).body.error.code).toBe('PERIOD_CLOSED');
  });

  it('restricted members only see trades of visible accounts', async () => {
    const { hid, call, H } = await setup();
    await makeFamily(api, hid);
    const a1 = (await call('POST', '/accounts', { name: 'A1', currency: 'USD' })).body;
    const a2 = (await call('POST', '/accounts', { name: 'A2', currency: 'USD' })).body;
    const t = (await call('POST', '/trades', { accountId: a2.id, date: '2026-01-10', symbol: 'X', side: 'buy', quantity: '1', price: 1 })).body;
    const v = await api.user();
    await call('POST', '/members', { email: v.email, role: 'editor' });
    await call('PUT', `/members/${v.id}/access`, { accounts: [a1.id] });
    expect((await api.call('GET', `${H}/trades`, undefined, v.token)).body).toEqual([]);
    expect((await api.call('GET', `${H}/trades/${t.id}`, undefined, v.token)).status).toBe(404);
    expect((await api.call('GET', `${H}/accounts/${a2.id}/holdings`, undefined, v.token)).status).toBe(404);
    const c = await api.call('POST', `${H}/trades`, { accountId: a2.id, date: '2026-01-10', symbol: 'X', side: 'buy', quantity: '1', price: 1 }, v.token);
    expect(c.status).toBe(404);
  });
});

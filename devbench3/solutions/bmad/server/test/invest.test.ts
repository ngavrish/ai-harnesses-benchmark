import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/db.js';
import { client, newHousehold, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;

function setFamily(hid: string): void {
  db().run(
    "INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v",
    hid,
    JSON.stringify({ id: 'sub', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1 }),
  );
}

beforeAll(async () => {
  s = await startTestServer();
  await client(s.base).put('/api/__test/clock', { now: '2026-06-15T12:00:00.000Z' });
});
afterAll(async () => {
  await s.close();
});

async function setup() {
  const h = await newHousehold(s.base);
  setFamily(h.hid);
  const acc = await h.u.post(`${h.H}/accounts`, { name: 'Broker', currency: 'USD', openingBalance: 100000 });
  return { ...h, acc: acc.body.id as string };
}

describe('trades', () => {
  it('requires the family plan', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = await u.post(`${H}/accounts`, { name: 'B', currency: 'USD' });
    const r = await u.post(`${H}/trades`, { accountId: acc.body.id, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 });
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('PLAN_REQUIRED');
  });

  it('validates fields', async () => {
    const { u, H, acc } = await setup();
    const base = { accountId: acc, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 };
    for (const bad of [
      { symbol: 'aapl' },
      { symbol: 'TOOLONGSYMBOL' },
      { side: 'hold' },
      { quantity: '0' },
      { quantity: '1.1234567' },
      { quantity: 1 },
      { price: 0 },
      { price: 1.5 },
      { fee: -1 },
      { date: '2026-02-30' },
    ]) {
      const r = await u.post(`${H}/trades`, { ...base, ...bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    const nf = await u.post(`${H}/trades`, { ...base, accountId: crypto.randomUUID() });
    expect(nf.status).toBe(404);
  });

  it('computes balances, FIFO holdings, realized and enforces chronology', async () => {
    const { u, H, acc } = await setup();
    const t1 = await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '10', price: 1500, fee: 100 });
    expect(t1.status).toBe(201);
    expect(t1.body).toMatchObject({ quantity: '10.000000', fee: 100, version: 1 });
    const t2 = await u.post(`${H}/trades`, { accountId: acc, date: '2026-02-10', symbol: 'AAPL', side: 'buy', quantity: '5.5', price: 2001 });
    expect(t2.body.fee).toBe(0);
    expect(t2.body.quantity).toBe('5.500000');
    const t3 = await u.post(`${H}/trades`, { accountId: acc, date: '2026-03-10', symbol: 'AAPL', side: 'sell', quantity: '12', price: 2500, fee: 50 });
    expect(t3.status).toBe(201);

    // balance: 100000 - 15100 - 11006 + 29950
    expect((await u.get(`${H}/accounts/${acc}/balance`)).body.balance).toBe(103844);
    expect((await u.get(`${H}/accounts/${acc}/balance?asOf=2026-02-28`)).body.balance).toBe(73894);
    expect((await u.get(`${H}/accounts/${acc}`)).body.balance).toBe(103844);

    // oversell and back-dated sell
    const over = await u.post(`${H}/trades`, { accountId: acc, date: '2026-03-15', symbol: 'AAPL', side: 'sell', quantity: '4', price: 2500 });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    const back = await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-05', symbol: 'AAPL', side: 'sell', quantity: '1', price: 2500 });
    expect(back.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    // deleting the second buy would break the March sale
    const del = await u.del(`${H}/trades/${t2.body.id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('INSUFFICIENT_QUANTITY');

    // holdings before price exists
    const h1 = await u.get(`${H}/accounts/${acc}/holdings?asOf=2026-02-15`);
    expect(h1.body).toEqual({
      asOf: '2026-02-15',
      positions: [{
        symbol: 'AAPL', quantity: '15.500000', cost: 26106, price: null, marketValue: null, unrealized: null,
        lots: [{ date: '2026-01-10', quantity: '10.000000', cost: 15100 }, { date: '2026-02-10', quantity: '5.500000', cost: 11006 }],
      }],
      realized: 0,
    });
    expect((await u.put(`${H}/prices/AAPL/2026-03-01`, { price: 2600 })).body).toEqual({ symbol: 'AAPL', date: '2026-03-01', price: 2600 });
    const h2 = await u.get(`${H}/accounts/${acc}/holdings?asOf=2026-03-31`);
    expect(h2.body).toEqual({
      asOf: '2026-03-31',
      positions: [{ symbol: 'AAPL', quantity: '3.500000', cost: 7004, price: 2600, marketValue: 9100, unrealized: 2096, lots: [{ date: '2026-02-10', quantity: '3.500000', cost: 7004 }] }],
      realized: 10848,
    });
    const h3 = await u.get(`${H}/accounts/${acc}/holdings`);
    expect(h3.body.asOf).toBe('2026-06-15');
    expect((await u.get(`${H}/accounts/${acc}/holdings?asOf=bad`)).status).toBe(400);

    // list order and filter
    const list = await u.get(`${H}/trades?accountId=${acc}`);
    expect(list.body.map((t: any) => t.id)).toEqual([t1.body.id, t2.body.id, t3.body.id]);
    expect((await u.get(`${H}/trades?accountId=${crypto.randomUUID()}`)).body).toEqual([]);
    expect((await u.get(`${H}/trades/${t1.body.id}`)).body.id).toBe(t1.body.id);

    // immutability
    const p = await u.patch(`${H}/trades/${t1.body.id}`, { fee: 5 });
    expect(p.status).toBe(400);
    expect(p.body.error.code).toBe('VALIDATION');
    const sy = await u.post(`${H}/sync`, { clientId: 'c1', ops: [{ opId: '1', entity: 'trade', action: 'update', id: t1.body.id, baseVersion: 1, data: { price: 1 } }] });
    expect(sy.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });

    // account with trades cannot be deleted
    const da = await u.del(`${H}/accounts/${acc}`);
    expect(da.status).toBe(409);
    expect(da.body.error.code).toBe('IN_USE');

    // deleting the sale is fine and restores the balance
    expect((await u.del(`${H}/trades/${t3.body.id}`)).status).toBe(204);
    expect((await u.get(`${H}/accounts/${acc}/balance`)).body.balance).toBe(73894);
    expect((await u.get(`${H}/trades/${t3.body.id}`)).status).toBe(404);
  });

  it('syncs trades and includes them in changes and snapshot', async () => {
    const { u, H, acc } = await setup();
    const id = crypto.randomUUID();
    const sy = await u.post(`${H}/sync`, {
      clientId: 'c',
      ops: [
        { opId: '1', entity: 'trade', action: 'create', id, data: { accountId: acc, date: '2026-01-02', symbol: 'BRK.B', side: 'buy', quantity: '0.333333', price: 300 } },
        { opId: '2', entity: 'trade', action: 'create', id: crypto.randomUUID(), data: { accountId: acc, date: '2026-01-01', symbol: 'BRK.B', side: 'sell', quantity: '1', price: 300 } },
      ],
    });
    expect(sy.body.results[0].status).toBe('applied');
    // cash = 0.333333 * 300 = 99.9999 -> 100
    expect(sy.body.results[0].entity.quantity).toBe('0.333333');
    expect(sy.body.results[1]).toMatchObject({ status: 'rejected', code: 'INSUFFICIENT_QUANTITY' });
    const ch = await u.get(`${H}/changes?since=0`);
    const c = ch.body.changes.find((x: any) => x.id === id);
    expect(c.entity).toBe('trade');
    const snap = await u.get(`${H}/snapshot?seq=${ch.body.cursor}`);
    expect(snap.body.trades.map((t: any) => t.id)).toEqual([id]);
    expect(snap.body.accounts[0].balance).toBe(100000 - 100);
    expect((await u.get(`${H}/accounts/${acc}/balance`)).body.balance).toBe(99900);
  });

  it('hides trades of invisible accounts from restricted members', async () => {
    const { u, H, hid, acc } = await setup();
    const t = await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-10', symbol: 'X', side: 'buy', quantity: '1', price: 10 });
    const ed = await newHousehold(s.base);
    await u.post(`${H}/members`, { email: ed.u.email, role: 'editor' });
    db().run("UPDATE members SET accounts = '[]' WHERE hid = ? AND user_id = ?", hid, ed.u.userId);
    expect((await ed.u.get(`${H}/trades`)).body).toEqual([]);
    expect((await ed.u.get(`${H}/trades/${t.body.id}`)).status).toBe(404);
    expect((await ed.u.post(`${H}/trades`, { accountId: acc, date: '2026-01-10', symbol: 'X', side: 'buy', quantity: '1', price: 10 })).status).toBe(404);
    expect((await ed.u.get(`${H}/accounts/${acc}/holdings`)).status).toBe(404);
  });

  it('respects closed periods for trades and prices', async () => {
    const { u, H, hid, acc } = await setup();
    const t = await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-10', symbol: 'X', side: 'buy', quantity: '1', price: 10 });
    await u.put(`${H}/prices/X/2026-01-10`, { price: 11 });
    db().run("UPDATE households SET closed_through = '2026-01' WHERE id = ?", hid);
    expect((await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-31', symbol: 'X', side: 'buy', quantity: '1', price: 10 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.del(`${H}/trades/${t.body.id}`)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.put(`${H}/prices/X/2026-01-31`, { price: 11 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.del(`${H}/prices/X/2026-01-10`)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.post(`${H}/trades`, { accountId: acc, date: '2026-02-01', symbol: 'X', side: 'buy', quantity: '1', price: 10 })).status).toBe(201);
    // reconciled account
    const a = db().get<{ data: string }>("SELECT data FROM ent WHERE hid = ? AND type = 'account' AND id = ?", hid, acc)!;
    db().run("UPDATE ent SET data = ? WHERE hid = ? AND type = 'account' AND id = ?", JSON.stringify({ ...JSON.parse(a.data), reconciledThrough: '2026-03-01' }), hid, acc);
    expect((await u.post(`${H}/trades`, { accountId: acc, date: '2026-02-15', symbol: 'X', side: 'buy', quantity: '1', price: 10 })).body.error.code).toBe('RECONCILED');
  });
});

describe('prices', () => {
  it('put, list, delete', async () => {
    const { u, H } = await setup();
    expect((await u.put(`${H}/prices/MSFT/2026-01-02`, { price: 400 })).status).toBe(200);
    await u.put(`${H}/prices/AAPL/2026-01-03`, { price: 200 });
    await u.put(`${H}/prices/AAPL/2026-01-01`, { price: 190 });
    expect((await u.put(`${H}/prices/AAPL/2026-01-01`, { price: 195 })).body.price).toBe(195);
    expect((await u.get(`${H}/prices`)).body).toEqual([
      { symbol: 'AAPL', date: '2026-01-01', price: 195 },
      { symbol: 'AAPL', date: '2026-01-03', price: 200 },
      { symbol: 'MSFT', date: '2026-01-02', price: 400 },
    ]);
    expect((await u.get(`${H}/prices?symbol=MSFT`)).body).toEqual([{ symbol: 'MSFT', date: '2026-01-02', price: 400 }]);
    expect((await u.get(`${H}/prices?symbol=bad`)).status).toBe(400);
    expect((await u.put(`${H}/prices/bad/2026-01-01`, { price: 1 })).status).toBe(400);
    expect((await u.put(`${H}/prices/AAPL/2026-01-01`, { price: 0 })).status).toBe(400);
    expect((await u.del(`${H}/prices/MSFT/2026-01-02`)).status).toBe(204);
    expect((await u.del(`${H}/prices/MSFT/2026-01-02`)).status).toBe(404);
  });
});

describe('networth with holdings', () => {
  it('adds market value and reports the earliest missing price', async () => {
    const { u, H } = await newHousehold(s.base);
    const hid = H.split('/').pop()!;
    setFamily(hid);
    const a = await u.post(`${H}/accounts`, { name: 'A', currency: 'USD' });
    const b = await u.post(`${H}/accounts`, { name: 'B', currency: 'USD', openingBalance: 100000 });
    await u.post(`${H}/trades`, { accountId: a.body.id, date: '2026-01-20', symbol: 'ZZZ', side: 'buy', quantity: '1', price: 100 });
    await u.post(`${H}/trades`, { accountId: b.body.id, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '10', price: 1500, fee: 100 });
    await u.post(`${H}/trades`, { accountId: b.body.id, date: '2026-02-10', symbol: 'AAPL', side: 'buy', quantity: '5.5', price: 2001 });
    await u.post(`${H}/trades`, { accountId: b.body.id, date: '2026-03-10', symbol: 'AAPL', side: 'sell', quantity: '12', price: 2500, fee: 50 });
    await u.put(`${H}/prices/AAPL/2026-03-01`, { price: 2600 });
    const miss = await u.get(`${H}/reports/networth?from=2026-01&to=2026-03`);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'AAPL', date: '2026-01-31' });
    await u.put(`${H}/prices/ZZZ/2026-01-01`, { price: 150 });
    const nw = await u.get(`${H}/reports/networth?from=2026-03&to=2026-03`);
    expect(nw.body.months).toEqual([{ month: '2026-03', value: 50 + 103844 + 9100 }]);
  });
});

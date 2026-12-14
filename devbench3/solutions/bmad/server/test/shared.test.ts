import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { baseShares, settleTransfers } from '../src/modules/shared.js';

let s: TestServer;

beforeAll(async () => {
  s = await startTestServer();
  await client(s.base).put('/api/__test/clock', { now: '2024-06-15T12:00:00Z' });
});
afterAll(async () => {
  await s?.close();
});

async function setup() {
  const h = await newHousehold(s.base);
  const { u, H } = h;
  const b = await newUser(s.base);
  const c = await newUser(s.base);
  const v = await newUser(s.base);
  await u.post(`${H}/members`, { email: b.email, role: 'editor' });
  // free plan allows 2 members: lift the limit via a fake subscription
  const { db } = await import('../src/db.js');
  db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?)", h.hid, JSON.stringify({
    id: 'sub_' + h.hid, customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z',
    cancelAtPeriodEnd: false, pastDueSince: null, reference: h.hid, version: 1,
  }));
  await u.post(`${H}/members`, { email: c.email, role: 'editor' });
  await u.post(`${H}/members`, { email: v.email, role: 'viewer' });
  const usd = (await u.post(`${H}/accounts`, { name: 'USD', currency: 'USD' })).body;
  const eur = (await u.post(`${H}/accounts`, { name: 'EUR', currency: 'EUR' })).body;
  const cat = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const exp = (accountId: string, amount: number, shared: unknown, date = '2024-05-01') =>
    u.post(`${H}/transactions`, { type: 'expense', date, accountId, amount, splits: [{ categoryId: cat.id, amount }], shared });
  return { ...h, b, c, v, usd, eur, cat, exp };
}

describe('shared shares', () => {
  it('computes shares for every mode', async () => {
    const { u, b, c, usd, exp } = await setup();
    let r = await exp(usd.id, 1000, { paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }, { userId: b.userId }, { userId: c.userId }] });
    expect(r.status).toBe(201);
    expect(r.body.shared.parts.map((p: any) => p.share)).toEqual([334, 333, 333]);
    r = await exp(usd.id, 1000, { paidBy: u.userId, mode: 'percent', parts: [{ userId: u.userId, value: 33.33 }, { userId: b.userId, value: 33.33 }, { userId: c.userId, value: 33.34 }] });
    expect(r.body.shared.parts.map((p: any) => p.share)).toEqual([333, 333, 334]);
    r = await exp(usd.id, 100, { paidBy: b.userId, mode: 'weights', parts: [{ userId: u.userId, value: 1 }, { userId: b.userId, value: 2 }] });
    expect(r.body.shared.parts.map((p: any) => p.share)).toEqual([33, 67]);
    r = await exp(usd.id, 100, { paidBy: b.userId, mode: 'exact', parts: [{ userId: u.userId, value: 40 }, { userId: b.userId, value: 60 }] });
    expect(r.body.shared.parts.map((p: any) => p.share)).toEqual([40, 60]);
  });

  it('rejects invalid shared payloads', async () => {
    const { u, b, v, usd, exp } = await setup();
    const bad = async (shared: unknown) => expect((await exp(usd.id, 100, shared)).status).toBe(400);
    await bad({ paidBy: v.userId, mode: 'equal', parts: [{ userId: u.userId }] });
    await bad({ paidBy: 'stranger', mode: 'equal', parts: [{ userId: u.userId }] });
    await bad({ paidBy: u.userId, mode: 'equal', parts: [{ userId: 'stranger' }] });
    await bad({ paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }, { userId: u.userId }] });
    await bad({ paidBy: u.userId, mode: 'exact', parts: [{ userId: u.userId, value: 10 }, { userId: b.userId, value: 10 }] });
    await bad({ paidBy: u.userId, mode: 'percent', parts: [{ userId: u.userId, value: 50.001 }, { userId: b.userId, value: 49.999 }] });
    await bad({ paidBy: u.userId, mode: 'weights', parts: [{ userId: u.userId, value: 0 }] });
    await bad({ paidBy: u.userId, mode: 'bogus', parts: [{ userId: u.userId }] });
    await bad({ paidBy: u.userId, mode: 'equal', parts: [] });
  });

  it('PATCH shared and amount recompute shares; member removal blocked by IN_USE', async () => {
    const { u, H, b, c, usd, cat, exp } = await setup();
    const t = (await exp(usd.id, 100, { paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }, { userId: b.userId }] })).body;
    let r = await u.patch(`${H}/transactions/${t.id}`, { amount: 101, splits: [{ categoryId: cat.id, amount: 101 }] });
    expect(r.body.shared.parts.map((p: any) => p.share)).toEqual([51, 50]);
    r = await u.patch(`${H}/transactions/${t.id}`, { shared: { paidBy: c.userId, mode: 'equal', parts: [{ userId: c.userId }] } });
    expect(r.body.shared).toEqual({ paidBy: c.userId, mode: 'equal', parts: [{ userId: c.userId, share: 101 }] });
    const del = await u.del(`${H}/members/${c.userId}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('IN_USE');
    await u.patch(`${H}/transactions/${t.id}`, { shared: null });
    expect((await u.del(`${H}/members/${c.userId}`)).status).toBe(204);
  });
});

describe('settle', () => {
  it('computes balances with per-share currency conversion and deterministic transfers', async () => {
    const { u, H, b, c, v, usd, eur, exp } = await setup();
    await u.put(`${H}/rates/EUR/2024-01-01`, { rate: '1.25' });
    await exp(usd.id, 1000, { paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }, { userId: b.userId }, { userId: c.userId }] });
    await exp(eur.id, 10, { paidBy: b.userId, mode: 'equal', parts: [{ userId: c.userId }, { userId: u.userId }] });
    const p = await c.post(`${H}/settle/payments`, { from: c.userId, to: u.userId, amount: 100, date: '2024-05-02' });
    expect(p.status).toBe(201);
    expect(p.body).toMatchObject({ from: c.userId, to: u.userId, amount: 100, date: '2024-05-02', createdBy: c.userId });
    const r = await b.get(`${H}/settle`);
    expect(r.status).toBe(200);
    expect(r.body.baseCurrency).toBe('USD');
    expect(r.body.balances).toEqual([
      { userId: u.userId, paid: 1000, owed: 440, net: 560 },
      { userId: b.userId, paid: 13, owed: 333, net: -320 },
      { userId: c.userId, paid: 100, owed: 340, net: -240 },
      { userId: v.userId, paid: 0, owed: 0, net: 0 },
    ]);
    expect(r.body.transfers).toEqual([
      { from: b.userId, to: u.userId, amount: 320 },
      { from: c.userId, to: u.userId, amount: 240 },
    ]);
  });

  it('RATE_MISSING when a shared expense cannot be converted', async () => {
    const { u, H, eur, exp } = await setup();
    await exp(eur.id, 10, { paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }] });
    const r = await u.get(`${H}/settle`);
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('RATE_MISSING');
  });

  it('settleTransfers and baseShares helpers', () => {
    expect(settleTransfers([{ userId: 'b', net: -100 }, { userId: 'a', net: -100 }, { userId: 'c', net: 200 }])).toEqual([
      { from: 'a', to: 'c', amount: 100 },
      { from: 'b', to: 'c', amount: 100 },
    ]);
    expect(settleTransfers([{ userId: 'x', net: 0 }])).toEqual([]);
    expect(baseShares(13, [5, 5], 1250000n)).toEqual([7, 6]);
    expect(baseShares(12, [3, 5], 1500000n)).toEqual([5, 7]);
  });
});

describe('settlement payments', () => {
  it('CRUD, ordering, permissions, validation', async () => {
    const { u, H, b, v } = await setup();
    const p1 = (await u.post(`${H}/settle/payments`, { from: b.userId, to: u.userId, amount: 5, date: '2024-05-03' })).body;
    const p2 = (await b.post(`${H}/settle/payments`, { from: b.userId, to: u.userId, amount: 6, date: '2024-05-01' })).body;
    const p3 = (await b.post(`${H}/settle/payments`, { from: u.userId, to: b.userId, amount: 7, date: '2024-05-03' })).body;
    const list = (await v.get(`${H}/settle/payments`)).body;
    expect(list.map((x: any) => x.id)).toEqual([p2.id, p1.id, p3.id]);
    expect((await v.post(`${H}/settle/payments`, { from: b.userId, to: u.userId, amount: 5, date: '2024-05-03' })).status).toBe(403);
    const bad = async (body: unknown) => expect((await u.post(`${H}/settle/payments`, body)).status).toBe(400);
    await bad({ from: b.userId, to: b.userId, amount: 5, date: '2024-05-03' });
    await bad({ from: b.userId, to: 'stranger', amount: 5, date: '2024-05-03' });
    await bad({ from: b.userId, to: u.userId, amount: 0, date: '2024-05-03' });
    await bad({ from: b.userId, to: u.userId, amount: 5, date: '2024-02-30' });
    expect((await u.patch(`${H}/settle/payments/${p1.id}`, { amount: 9 })).status).toBe(404);
    expect((await u.del(`${H}/settle/payments/${p1.id}`)).status).toBe(204);
    expect((await u.get(`${H}/settle/payments/${p1.id}`)).status).toBe(404);
  });

  it('synchronizable: create/delete applied, update rejected; changes include settlements', async () => {
    const { u, H, b } = await setup();
    const id = crypto.randomUUID();
    const r = await u.post(`${H}/sync`, {
      clientId: 'c',
      ops: [
        { opId: '1', entity: 'settlement', action: 'create', id, data: { from: b.userId, to: u.userId, amount: 10, date: '2024-05-01', createdBy: 'hacker' } },
        { opId: '2', entity: 'settlement', action: 'update', id, baseVersion: 1, data: { amount: 11 } },
      ],
    });
    expect(r.body.results[0]).toMatchObject({ status: 'applied', entity: { id, createdBy: u.userId, amount: 10 } });
    expect(r.body.results[1]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    const ch = (await u.get(`${H}/changes?since=0`)).body.changes;
    expect(ch.some((c: any) => c.entity === 'settlement' && c.id === id)).toBe(true);
    const d = await u.post(`${H}/sync`, { clientId: 'c', ops: [{ opId: '3', entity: 'settlement', action: 'delete', id, baseVersion: 1 }] });
    expect(d.body.results[0]).toMatchObject({ status: 'applied', entity: null });
  });

  it('closed period blocks creating and deleting settlements', async () => {
    const { u, H, b } = await setup();
    const p = (await u.post(`${H}/settle/payments`, { from: b.userId, to: u.userId, amount: 5, date: '2024-02-03' })).body;
    await u.put(`${H}/period`, { closedThrough: '2024-02' });
    let r = await u.post(`${H}/settle/payments`, { from: b.userId, to: u.userId, amount: 5, date: '2024-02-10' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PERIOD_CLOSED');
    r = await u.del(`${H}/settle/payments/${p.id}`);
    expect(r.body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.post(`${H}/settle/payments`, { from: b.userId, to: u.userId, amount: 5, date: '2024-03-01' })).status).toBe(201);
  });
});

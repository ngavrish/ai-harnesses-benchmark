import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;

beforeAll(async () => {
  s = await startTestServer();
});
afterAll(async () => {
  await s?.close();
});

async function setup() {
  const h = await newHousehold(s.base);
  const { u, H } = h;
  const a1 = (await u.post(`${H}/accounts`, { name: 'A1', currency: 'USD' })).body;
  const a2 = (await u.post(`${H}/accounts`, { name: 'A2', currency: 'USD' })).body;
  const cat = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const ed = await newUser(s.base);
  await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
  return { ...h, a1, a2, cat, ed };
}

describe('PUT H/members/:userId/access', () => {
  it('sets, lists and validates access', async () => {
    const { u, H, a1, a2, ed } = await setup();
    const ids = [a1.id, a2.id].sort();
    let r = await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a2.id, a1.id] });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ userId: ed.userId, accounts: ids, entities: 'all' });
    const members = (await u.get(`${H}/members`)).body;
    expect(members[0]).toMatchObject({ userId: u.userId, accounts: 'all', entities: 'all' });
    expect(members[1]).toMatchObject({ userId: ed.userId, accounts: ids, entities: 'all' });
    expect((await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a1.id, a1.id] })).status).toBe(400);
    expect((await u.put(`${H}/members/${ed.userId}/access`, { accounts: ['missing'] })).status).toBe(400);
    expect((await u.put(`${H}/members/${ed.userId}/access`, { accounts: 'some' })).status).toBe(400);
    expect((await u.put(`${H}/members/${ed.userId}/access`, { accounts: 'all', entities: ['missing'] })).status).toBe(400);
    expect((await u.put(`${H}/members/${u.userId}/access`, { accounts: [a1.id] })).status).toBe(400);
    expect((await u.put(`${H}/members/nobody/access`, { accounts: 'all' })).status).toBe(404);
    expect((await ed.put(`${H}/members/${ed.userId}/access`, { accounts: 'all' })).status).toBe(403);
    r = await u.put(`${H}/members/${ed.userId}/access`, { accounts: 'all', entities: [] });
    expect(r.body).toEqual({ userId: ed.userId, accounts: 'all', entities: [] });
    // entities omitted keeps previous value
    r = await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a1.id] });
    expect(r.body).toEqual({ userId: ed.userId, accounts: [a1.id], entities: [] });
  });

  it('writes an unaudited access change record and forces resync', async () => {
    const { u, H, a1, ed } = await setup();
    const before = (await ed.get(`${H}/changes?since=0`)).body.cursor;
    const auditBefore = (await u.get(`${H}/audit`)).body.last;
    await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a1.id] });
    const full = (await u.get(`${H}/changes?since=${before}`)).body;
    expect(full.cursor).toBe(before + 1);
    expect(full.changes).toEqual([{ seq: before + 1, entity: 'access', id: ed.userId, deleted: false, data: { userId: ed.userId, accounts: [a1.id], entities: 'all' } }]);
    expect((await u.get(`${H}/audit`)).body.last).toBe(auditBefore);
    // re-sending the same list changes nothing
    await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a1.id] });
    expect((await u.get(`${H}/changes?since=0`)).body.cursor).toBe(before + 1);
    const stale = await ed.get(`${H}/changes?since=${before}`);
    expect(stale.status).toBe(410);
    expect(stale.body.error.code).toBe('RESYNC_REQUIRED');
    const fresh = await ed.get(`${H}/changes?since=0`);
    expect(fresh.status).toBe(200);
    expect(fresh.body.changes.filter((c: any) => c.entity === 'account').map((c: any) => c.id)).toEqual([a1.id]);
    // granting full access again also forces resync
    await u.put(`${H}/members/${ed.userId}/access`, { accounts: 'all' });
    expect((await ed.get(`${H}/changes?since=${fresh.body.cursor}`)).status).toBe(410);
  });

  it('restricted member sees only visible accounts and transactions', async () => {
    const { u, H, a1, a2, cat, ed } = await setup();
    const t1 = (await u.post(`${H}/transactions`, { type: 'expense', date: '2024-01-02', accountId: a1.id, amount: 5, splits: [{ categoryId: cat.id, amount: 5 }] })).body;
    const t2 = (await u.post(`${H}/transactions`, { type: 'expense', date: '2024-01-03', accountId: a2.id, amount: 6, splits: [{ categoryId: cat.id, amount: 6 }] })).body;
    const tr = (await u.post(`${H}/transactions`, { type: 'transfer', date: '2024-01-04', accountId: a2.id, toAccountId: a1.id, amount: 7 })).body;
    await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a1.id] });
    expect((await ed.get(`${H}/accounts`)).body.map((a: any) => a.id)).toEqual([a1.id]);
    expect((await ed.get(`${H}/accounts/${a2.id}`)).status).toBe(404);
    expect((await ed.get(`${H}/transactions`)).body.map((t: any) => t.id).sort()).toEqual([t1.id, tr.id].sort());
    expect((await ed.get(`${H}/transactions/${t2.id}`)).status).toBe(404);
    // visible through one side only: cannot modify
    expect((await ed.patch(`${H}/transactions/${tr.id}`, { note: 'x' })).status).toBe(404);
    expect((await ed.del(`${H}/transactions/${tr.id}`)).status).toBe(404);
    expect((await ed.patch(`${H}/transactions/${t1.id}`, { note: 'x' })).status).toBe(200);
    // reference to an invisible account behaves as non-existent
    const bad = await ed.post(`${H}/transactions`, { type: 'expense', date: '2024-01-05', accountId: a2.id, amount: 1, splits: [{ categoryId: cat.id, amount: 1 }] });
    expect(bad.status).toBe(404);
    // duplicate names checked across the whole household
    expect((await ed.post(`${H}/accounts`, { name: 'A2', currency: 'USD' })).body.error.code).toBe('DUPLICATE_NAME');
    // a new account created by the member is added to their list
    const a3 = (await ed.post(`${H}/accounts`, { name: 'A3', currency: 'USD' })).body;
    const m = (await u.get(`${H}/members`)).body.find((x: any) => x.userId === ed.userId);
    expect(m.accounts).toEqual([a1.id, a3.id].sort());
    // deleted account disappears from lists
    await ed.del(`${H}/accounts/${a3.id}`);
    expect((await u.get(`${H}/members`)).body.find((x: any) => x.userId === ed.userId).accounts).toEqual([a1.id]);
    // forbidden batch operations
    expect((await ed.post(`${H}/recurring/run`, { until: '2024-01-31' })).status).toBe(403);
    // budgets and settle still count everything
    expect((await ed.get(`${H}/settle`)).status).toBe(200);
  });

  it('owner transfer resets both parties to all', async () => {
    const { u, H, a1, ed } = await setup();
    await u.put(`${H}/members/${ed.userId}/access`, { accounts: [a1.id], entities: [] });
    const cur = (await ed.get(`${H}/changes?since=0`)).body.cursor;
    const r = await u.post(`${H}/transfer-ownership`, { userId: ed.userId });
    expect(r.status).toBe(200);
    const members = (await ed.get(`${H}/members`)).body;
    for (const m of members) {
      expect(m.accounts).toBe('all');
      expect(m.entities).toBe('all');
    }
    expect((await ed.get(`${H}/changes?since=${cur}`)).status).toBe(410);
    expect((await ed.get(`${H}/accounts`)).body).toHaveLength(2);
  });
});

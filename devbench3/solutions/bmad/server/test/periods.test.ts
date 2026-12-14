import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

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
  const acc = (await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 1000 })).body;
  const acc2 = (await u.post(`${H}/accounts`, { name: 'Bank', currency: 'USD' })).body;
  const cat = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const tx = async (date: string, amount: number, accountId = acc.id) =>
    (await u.post(`${H}/transactions`, { type: 'expense', date, accountId, amount, splits: [{ categoryId: cat.id, amount }] })).body;
  return { ...h, acc, acc2, cat, tx };
}

describe('PUT H/period', () => {
  it('closes, moves and reopens the period; returned by GET H and /api/me', async () => {
    const { u, H, hid } = await setup();
    const seqBefore = (await u.get(`${H}/changes?since=0`)).body.cursor;
    const auditBefore = (await u.get(`${H}/audit`)).body.last;
    let r = await u.put(`${H}/period`, { closedThrough: '2024-03' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ closedThrough: '2024-03' });
    expect((await u.get(H)).body.closedThrough).toBe('2024-03');
    const me = await u.get('/api/me');
    expect(me.body.households.find((x: any) => x.id === hid).closedThrough).toBe('2024-03');
    expect((await u.get(`${H}/changes?since=0`)).body.cursor).toBe(seqBefore);
    expect((await u.get(`${H}/audit`)).body.last).toBe(auditBefore);
    r = await u.put(`${H}/period`, { closedThrough: '2024-05' });
    expect(r.body.closedThrough).toBe('2024-05');
    r = await u.put(`${H}/period`, { closedThrough: '2024-01' });
    expect(r.body.closedThrough).toBe('2024-01');
    r = await u.put(`${H}/period`, { closedThrough: null });
    expect(r.body).toEqual({ closedThrough: null });
  });

  it('validates month and rejects current/future months', async () => {
    const { u, H } = await setup();
    expect((await u.put(`${H}/period`, { closedThrough: '2024-06' })).status).toBe(400);
    expect((await u.put(`${H}/period`, { closedThrough: '2024-13' })).status).toBe(400);
    expect((await u.put(`${H}/period`, {})).status).toBe(400);
    expect((await u.put(`${H}/period`, { closedThrough: '2024-05' })).status).toBe(200);
  });

  it('only owner may close', async () => {
    const { u, H } = await setup();
    const ed = await newUser(s.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    const r = await ed.put(`${H}/period`, { closedThrough: '2024-01' });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('FORBIDDEN');
  });

  it('guards transactions, budgets, rates, openingBalance and categories with budgets', async () => {
    const { u, H, acc, cat, tx } = await setup();
    const old = await tx('2024-02-10', 100);
    await u.put(`${H}/budgets/2024-02/${cat.id}`, { limit: 500 });
    await u.put(`${H}/rates/EUR/2024-02-01`, { rate: '1.1' });
    const cat2 = (await u.post(`${H}/categories`, { name: 'Old', kind: 'expense' })).body;
    await u.put(`${H}/budgets/2024-01/${cat2.id}`, { limit: 10 });
    expect((await u.put(`${H}/period`, { closedThrough: '2024-03' })).status).toBe(200);
    const pc = (r: any) => {
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('PERIOD_CLOSED');
    };
    pc(await u.post(`${H}/transactions`, { type: 'expense', date: '2024-03-31', accountId: acc.id, amount: 5, splits: [{ categoryId: cat.id, amount: 5 }] }));
    pc(await u.patch(`${H}/transactions/${old.id}`, { note: 'x' }));
    pc(await u.del(`${H}/transactions/${old.id}`));
    const fresh = await tx('2024-04-01', 7);
    pc(await u.patch(`${H}/transactions/${fresh.id}`, { date: '2024-03-01' }));
    pc(await u.put(`${H}/budgets/2024-03/${cat.id}`, { limit: 5 }));
    pc(await u.del(`${H}/budgets/2024-02/${cat.id}`));
    pc(await u.put(`${H}/rates/EUR/2024-03-01`, { rate: '1.2' }));
    pc(await u.del(`${H}/rates/EUR/2024-02-01`));
    pc(await u.patch(`${H}/accounts/${acc.id}`, { openingBalance: 1 }));
    pc(await u.del(`${H}/categories/${cat2.id}`));
    expect((await u.patch(`${H}/accounts/${acc.id}`, { name: 'Renamed' })).status).toBe(200);
    expect((await u.put(`${H}/budgets/2024-04/${cat.id}`, { limit: 5 })).status).toBe(200);
    // sync rejection
    const sync = await u.post(`${H}/sync`, {
      clientId: 'c1',
      ops: [{ opId: '1', entity: 'transaction', action: 'update', id: old.id, baseVersion: old.version, data: { note: 'y' } }],
    });
    expect(sync.body.results[0]).toMatchObject({ status: 'rejected', code: 'PERIOD_CLOSED' });
  });

  it('recurring run skips closed dates permanently', async () => {
    const { u, H, acc, cat } = await setup();
    await u.post(`${H}/recurring`, {
      template: { type: 'expense', accountId: acc.id, amount: 10, splits: [{ categoryId: cat.id, amount: 10 }] },
      startDate: '2024-01-10', frequency: 'monthly',
    });
    await u.put(`${H}/period`, { closedThrough: '2024-02' });
    let r = await u.post(`${H}/recurring/run`, { until: '2024-04-30' });
    expect(r.body.created.map((t: any) => t.date)).toEqual(['2024-03-10', '2024-04-10']);
    await u.put(`${H}/period`, { closedThrough: null });
    r = await u.post(`${H}/recurring/run`, { until: '2024-04-30' });
    expect(r.body.created).toEqual([]);
  });

  it('CSV import puts closed-range rows into errors', async () => {
    const { u, H, acc, cat } = await setup();
    const inc = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
    await u.put(`${H}/period`, { closedThrough: '2024-02' });
    const r = await u.post(`${H}/accounts/${acc.id}/import`, {
      csv: 'date,amount,payee,note\n2024-02-01,-5.00,A,\n2024-03-01,-6.00,B,\n',
      incomeCategoryId: inc.id, expenseCategoryId: cat.id,
    });
    expect(r.body.imported).toBe(1);
    expect(r.body.errors).toEqual([{ line: 2, message: expect.any(String) }]);
  });
});

describe('reconcile', () => {
  it('mismatch, success, guards and unreconcile', async () => {
    const { u, H, acc, acc2, cat, tx } = await setup();
    const t1 = await tx('2024-05-01', 100);
    const t2 = await tx('2024-05-20', 50);
    let r = await u.post(`${H}/accounts/${acc.id}/reconcile`, { date: '2024-05-10', balance: 950 });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'RECONCILE_MISMATCH', expected: 900, difference: 50 });
    r = await u.post(`${H}/accounts/${acc.id}/reconcile`, { date: '2024-05-10', balance: 900 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: acc.id, reconciledThrough: '2024-05-10', version: acc.version + 1, balance: 850 });
    // appears in changes as an account change
    const ch = await u.get(`${H}/changes?since=0`);
    expect(ch.body.changes.find((c: any) => c.id === acc.id).data.reconciledThrough).toBe('2024-05-10');
    // date must be after reconciledThrough, not in future
    expect((await u.post(`${H}/accounts/${acc.id}/reconcile`, { date: '2024-05-10', balance: 900 })).status).toBe(400);
    expect((await u.post(`${H}/accounts/${acc.id}/reconcile`, { date: '2024-06-16', balance: 850 })).status).toBe(400);
    expect((await u.post(`${H}/accounts/${acc.id}/reconcile`, { date: 'x', balance: 850 })).status).toBe(400);
    expect((await u.post(`${H}/accounts/nope/reconcile`, { date: '2024-05-11', balance: 850 })).status).toBe(404);
    const rec = (x: any) => {
      expect(x.status).toBe(409);
      expect(x.body.error.code).toBe('RECONCILED');
    };
    rec(await u.patch(`${H}/transactions/${t1.id}`, { amount: 101, splits: [{ categoryId: cat.id, amount: 101 }] }));
    rec(await u.del(`${H}/transactions/${t1.id}`));
    rec(await u.patch(`${H}/transactions/${t2.id}`, { date: '2024-05-05' }));
    rec(await u.post(`${H}/transactions`, { type: 'transfer', date: '2024-05-02', accountId: acc2.id, toAccountId: acc.id, amount: 5 }));
    rec(await u.patch(`${H}/accounts/${acc.id}`, { openingBalance: 5 }));
    expect((await u.patch(`${H}/transactions/${t1.id}`, { note: 'ok', payee: 'p' })).status).toBe(200);
    // client cannot set reconciledThrough
    const p = await u.patch(`${H}/accounts/${acc.id}`, { reconciledThrough: null, name: 'Cash2' });
    expect(p.body.reconciledThrough).toBe('2024-05-10');
    // editor cannot unreconcile
    const ed = await newUser(s.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    expect((await ed.del(`${H}/accounts/${acc.id}/reconcile`)).status).toBe(403);
    r = await u.del(`${H}/accounts/${acc.id}/reconcile`);
    expect(r.status).toBe(200);
    expect(r.body.reconciledThrough).toBeNull();
    expect((await u.del(`${H}/transactions/${t1.id}`)).status).toBe(204);
  });

  it('pending transactions block reconcile and closing', async () => {
    const { u, H, acc, tx } = await setup();
    const t = await tx('2024-05-01', 10);
    const { db } = await import('../src/db.js');
    db().run('UPDATE txi SET pending = 1 WHERE id = ?', t.id);
    let r = await u.post(`${H}/accounts/${acc.id}/reconcile`, { date: '2024-05-10', balance: 990 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PENDING_TRANSACTIONS');
    r = await u.put(`${H}/period`, { closedThrough: '2024-05' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PENDING_TRANSACTIONS');
    expect((await u.get(H)).body.closedThrough).toBeNull();
    expect((await u.put(`${H}/period`, { closedThrough: '2024-04' })).status).toBe(200);
  });

  it('viewer cannot reconcile', async () => {
    const { u, H, acc } = await setup();
    const v = await newUser(s.base);
    await u.post(`${H}/members`, { email: v.email, role: 'viewer' });
    expect((await v.post(`${H}/accounts/${acc.id}/reconcile`, { date: '2024-05-10', balance: 1000 })).status).toBe(403);
  });
});

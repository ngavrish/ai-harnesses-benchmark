import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

describe('core bookkeeping', () => {
  it('health', async () => {
    const r = await api.call('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
  });

  it('accounts, categories, transactions, balances', async () => {
    const u = await api.user();
    const hid = await api.household(u.token);
    const H = `/api/households/${hid}`;
    const acc = await api.call('POST', `${H}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 1000 }, u.token);
    expect(acc.status).toBe(201);
    expect(acc.body.balance).toBe(1000);
    const dup = await api.call('POST', `${H}/accounts`, { name: ' cash ', currency: 'USD' }, u.token);
    expect(dup.body.error.code).toBe('DUPLICATE_NAME');
    const cat = await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, u.token);
    expect(cat.status).toBe(201);
    const tx = await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-03-05', accountId: acc.body.id, amount: 250, splits: [{ categoryId: cat.body.id, amount: 250 }], payee: 'Shop' }, u.token);
    expect(tx.status).toBe(201);
    expect(tx.body).toMatchObject({ type: 'expense', amount: 250, version: 1, tags: [], shared: null, bankId: null, pending: false, recurringId: null, toAccountId: null });
    const a2 = await api.call('GET', `${H}/accounts/${acc.body.id}`, undefined, u.token);
    expect(a2.body.balance).toBe(750);
    const bal = await api.call('GET', `${H}/accounts/${acc.body.id}/balance?asOf=2026-03-04`, undefined, u.token);
    expect(bal.body.balance).toBe(1000);
    const patch = await api.call('PATCH', `${H}/transactions/${tx.body.id}`, { note: 'hi', baseVersion: 1 }, u.token);
    expect(patch.body.version).toBe(2);
    const conflict = await api.call('PATCH', `${H}/transactions/${tx.body.id}`, { note: 'x', baseVersion: 1 }, u.token);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.entity.version).toBe(2);
    const list = await api.call('GET', `${H}/transactions`, undefined, u.token);
    expect(list.body.length).toBe(1);
    const etag = list.headers.get('etag')!;
    const nm = await api.call('GET', `${H}/transactions`, undefined, u.token, { 'If-None-Match': etag });
    expect(nm.status).toBe(304);
    const inuse = await api.call('DELETE', `${H}/accounts/${acc.body.id}`, undefined, u.token);
    expect(inuse.body.error.code).toBe('IN_USE');
    const budget = await api.call('PUT', `${H}/budgets/2026-03/${cat.body.id}`, { limit: 200, rollover: true }, u.token);
    expect(budget.status).toBe(200);
    const bl = await api.call('GET', `${H}/budgets?month=2026-03`, undefined, u.token);
    expect(bl.body[0]).toMatchObject({ spent: 250, remaining: -50, over: true });
    const bl2 = await api.call('GET', `${H}/budgets?month=2026-04`, undefined, u.token);
    expect(bl2.body).toEqual([]);
    await api.call('PUT', `${H}/budgets/2026-04/${cat.body.id}`, { limit: 100 }, u.token);
    const bl3 = await api.call('GET', `${H}/budgets?month=2026-04`, undefined, u.token);
    expect(bl3.body[0]).toMatchObject({ carryIn: -50, available: 50 });
    const cf = await api.call('GET', `${H}/reports/cashflow?from=2026-02&to=2026-03`, undefined, u.token);
    expect(cf.body.months).toEqual([
      { month: '2026-02', income: 0, expense: 0, net: 0 },
      { month: '2026-03', income: 0, expense: 250, net: -250 },
    ]);
    const ch = await api.call('GET', `${H}/changes?since=0`, undefined, u.token);
    expect(ch.body.cursor).toBeGreaterThan(3);
    const sync = await api.call('POST', `${H}/sync`, { clientId: 'c1', ops: [
      { opId: '1', entity: 'transaction', action: 'update', id: tx.body.id, baseVersion: 1, data: { note: 'mine', payee: 'P2' } },
    ] }, u.token);
    expect(sync.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['note'] });
    expect(sync.body.results[0].entity.payee).toBe('P2');
  });
});

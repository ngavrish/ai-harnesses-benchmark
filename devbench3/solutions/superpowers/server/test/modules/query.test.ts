import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer, perfMs } from '../helpers.js';
import { seedTxns, settle } from './_seed.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

describe('reports/query', () => {
  it('groups postings, converts per split, sorts, totals, tags multiply rows', async () => {
    const h = await setupHousehold(ts);
    const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
    const usd = await h.acc('Cash');
    const eur = await h.acc('Euro', 'EUR');
    const food = await h.cat('Food');
    const fun = await h.cat('Fun');
    const sal = await h.cat('Salary', 'income');
    await api('PUT', '/rates/EUR/2026-01-01', { rate: '1.333333' });
    const mk = async (o: Record<string, unknown>) => {
      const r = await api('POST', '/transactions', { type: 'expense', accountId: usd.id, payee: '', ...o });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body;
    };
    await mk({ date: '2026-01-05', amount: 1000, payee: ' Lidl ', tags: ['a', 'b'], splits: [{ categoryId: food.id, amount: 600 }, { categoryId: fun.id, amount: 400 }] });
    await mk({ date: '2026-01-20', amount: 5000, payee: 'Job', type: 'income', splits: [{ categoryId: sal.id, amount: 5000 }] });
    // EUR: per-split conversion 1 → 1.333333 → 1 each (not 3*1.33=4)
    await mk({ date: '2026-02-02', amount: 3, accountId: eur.id, payee: 'lidl', splits: [{ categoryId: food.id, amount: 1 }, { categoryId: fun.id, amount: 2 }] });
    await mk({ date: '2026-02-03', amount: 300, type: 'transfer', toAccountId: eur.id, toAmount: 200, splits: undefined });
    const q = (b: Record<string, unknown>) => api('POST', '/reports/query', { from: '2026-01-01', to: '2026-12-31', measures: ['sum', 'count'], ...b });
    const r0 = await q({});
    expect(r0.status).toBe(200);
    // EUR splits: 1*1.333333=1.33→1 ; 2*1.333333=2.67→3 → -4
    expect(r0.body).toEqual({ rows: [{ keys: {}, sum: 5000 - 1000 - 4, count: 5 }], totals: { sum: 3996, count: 5 }, truncated: false });
    const r1 = await q({ groupBy: ['month', 'type'], measures: ['sum', 'count', 'avg', 'min', 'max'] });
    expect(r1.body.rows).toEqual([
      { keys: { month: '2026-01', type: 'expense' }, sum: -1000, count: 2, avg: -500, min: -600, max: -400 },
      { keys: { month: '2026-01', type: 'income' }, sum: 5000, count: 1, avg: 5000, min: 5000, max: 5000 },
      { keys: { month: '2026-02', type: 'expense' }, sum: -4, count: 2, avg: -2, min: -3, max: -1 },
    ]);
    const r2 = await q({ groupBy: ['tag'], sort: [{ by: 'count', dir: 'desc' }] });
    expect(r2.body.rows).toEqual([
      { keys: { tag: null }, sum: 4996, count: 3 },
      { keys: { tag: 'a' }, sum: -1000, count: 2 },
      { keys: { tag: 'b' }, sum: -1000, count: 2 },
    ]);
    expect(r2.body.totals).toEqual({ sum: 3996, count: 5 });
    const r3 = await q({ groupBy: ['payee', 'week'], filter: 'lidl', limit: 1 });
    expect(r3.body).toEqual({ rows: [{ keys: { payee: 'lidl', week: '2026-W02' }, sum: -1000, count: 2 }], totals: { sum: -1004, count: 4 }, truncated: true });
    const r4 = await q({ groupBy: ['category', 'account'], sort: [{ by: 'sum', dir: 'asc' }] });
    expect(r4.body.rows[0]).toEqual({ keys: { category: food.id, account: usd.id }, sum: -600, count: 1 });
    const empty = await q({ filter: 'zzz', measures: ['sum', 'count', 'avg', 'min', 'max'] });
    expect(empty.body).toEqual({ rows: [], totals: { sum: 0, count: 0, avg: null, min: null, max: null }, truncated: false });
    // validation
    for (const bad of [
      { measures: [] },
      { measures: ['sum', 'sum'] },
      { groupBy: ['month', 'month'] },
      { groupBy: ['month', 'week', 'tag', 'type'] },
      { extra: 1 },
      { sort: [{ by: 'avg', dir: 'asc' }] },
      { from: '2016-01-01' },
      { filter: 'foo:bar' },
      { limit: 0 },
    ]) {
      const r = await q(bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    // rate missing
    const g = await api('POST', '/accounts', { name: 'Pounds', currency: 'GBP' });
    await mk({ date: '2026-03-01', amount: 5, accountId: g.body.id, splits: [{ categoryId: food.id, amount: 5 }] });
    const rm = await q({});
    expect(rm.status).toBe(422);
    expect(rm.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'GBP', date: '2026-03-01' });
  });

  it('perf: groupBy 2 dims + filter < 1 s at 50k', async () => {
    const h = await setupHousehold(ts);
    const a1 = await h.acc('Main');
    const a2 = await h.acc('Second');
    const e1 = await h.cat('Groceries');
    const e2 = await h.cat('Travel');
    const i1 = await h.cat('Wages', 'income');
    seedTxns(ts.app, h.hid, 50000, { accounts: [a1.id, a2.id], expenseCats: [e1.id, e2.id], incomeCats: [i1.id] });
    await settle(ts.url);
    for (const body of [
      { groupBy: ['month', 'category'], filter: '-tag:trip', measures: ['sum', 'count', 'avg'] },
      { groupBy: ['payee', 'tag'], filter: 'amount:>10', measures: ['sum', 'min', 'max'] },
      { groupBy: ['week', 'account'], filter: 'lidl OR uber', measures: ['sum'] },
      { groupBy: ['month', 'type'], measures: ['sum', 'count'] },
    ]) {
      const t0 = performance.now();
      const r = await ts.api('POST', `${h.H}/reports/query`, { from: '2017-01-01', to: '2026-12-31', ...body }, h.token);
      const ms = performance.now() - t0;
      console.log('query@50k', JSON.stringify(body), Math.round(ms));
      expect(r.status).toBe(200);
      expect(ms).toBeLessThan(perfMs(1000));
    }
  }, 120000);
});

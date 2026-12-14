import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { db } from '../src/db.js';

let srv: TestServer;
beforeAll(async () => {
  srv = await startTestServer();
});
afterAll(async () => {
  await srv.close();
});

async function fixture() {
  const h = await newHousehold(srv.base);
  const { u, H } = h;
  const usd = (await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD' })).body;
  const eur = (await u.post(`${H}/accounts`, { name: 'Euro', currency: 'EUR' })).body;
  const food = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const fun = (await u.post(`${H}/categories`, { name: 'Fun', kind: 'expense' })).body;
  const sal = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
  const mk = async (t: any) => {
    const r = await u.post(`${H}/transactions`, t);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body;
  };
  await u.put(`${H}/rates/EUR/2026-01-01`, { rate: '1.500000' });
  // 2026-01-05 Mon (2026-W02), 2026-01-01 Thu (2026-W01), 2025-12-29 Mon (2026-W01)
  await mk({ type: 'expense', date: '2026-01-05', accountId: usd.id, amount: 1000, payee: ' Shop ', splits: [{ categoryId: food.id, amount: 600 }, { categoryId: fun.id, amount: 400 }], tags: ['a', 'b'] });
  await mk({ type: 'expense', date: '2026-01-01', accountId: eur.id, amount: 101, payee: 'shop', splits: [{ categoryId: food.id, amount: 101 }], tags: ['a'] }); // 151.5 -> 152
  await mk({ type: 'income', date: '2026-02-10', accountId: usd.id, amount: 5000, payee: '', splits: [{ categoryId: sal.id, amount: 5000 }] });
  await mk({ type: 'transfer', date: '2026-02-11', accountId: usd.id, toAccountId: eur.id, amount: 100, toAmount: 50 });
  await mk({ type: 'expense', date: '2025-12-29', accountId: usd.id, amount: 7, payee: 'Kiosk', splits: [{ categoryId: fun.id, amount: 7 }] });
  return { ...h, usd, eur, food, fun, sal };
}

describe('POST reports/query validation', () => {
  it('rejects malformed bodies', async () => {
    const { u, H } = await newHousehold(srv.base);
    const base = { from: '2026-01-01', to: '2026-01-31', measures: ['sum'] };
    const bad: any[] = [
      {},
      { ...base, extra: 1 },
      { ...base, from: '2026-02-30' },
      { ...base, from: '2026-02-01', to: '2026-01-01' },
      { ...base, from: '2016-01-01', to: '2026-01-31' },
      { ...base, measures: [] },
      { ...base, measures: ['sum', 'sum'] },
      { ...base, measures: ['median'] },
      { from: '2026-01-01', to: '2026-01-31' },
      { ...base, groupBy: ['month', 'month'] },
      { ...base, groupBy: ['month', 'week', 'type', 'tag'] },
      { ...base, groupBy: ['day'] },
      { ...base, groupBy: 'month' },
      { ...base, sort: [{ by: 'count', dir: 'asc' }] },
      { ...base, sort: [{ by: 'sum', dir: 'up' }] },
      { ...base, sort: [{ by: 'sum', dir: 'asc' }, { by: 'sum', dir: 'desc' }] },
      { ...base, sort: [{ by: 'sum', dir: 'asc', x: 1 }] },
      { ...base, limit: 0 },
      { ...base, limit: 1001 },
      { ...base, limit: 1.5 },
      { ...base, filter: 'x'.repeat(501) },
      { ...base, filter: 5 },
      { ...base, filter: 'foo:bar' },
      { ...base, filter: 'account:nope' },
    ];
    for (const b of bad) {
      const r = await u.post(`${H}/reports/query`, b);
      expect(r.status, JSON.stringify(b).slice(0, 100)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const okr = await u.post(`${H}/reports/query`, { from: '2016-01-01', to: '2026-01-07', measures: ['sum', 'count', 'avg', 'min', 'max'] });
    expect(okr.status).toBe(200);
    expect(okr.body).toEqual({ rows: [], totals: { sum: 0, count: 0, avg: null, min: null, max: null }, truncated: false });
  });
});

describe('POST reports/query results', () => {
  it('aggregates postings per split with conversion, signs and dimensions', async () => {
    const f = await fixture();
    const { u, H } = f;
    const q = (b: any) => u.post(`${H}/reports/query`, { from: '2025-12-01', to: '2026-03-31', ...b });
    const all = await q({ measures: ['sum', 'count', 'avg', 'min', 'max'] });
    // postings: -600, -400, -152 (EUR 101*1.5), +5000, -7
    expect(all.body.rows).toEqual([{ keys: {}, sum: 3841, count: 5, avg: 768, min: -600, max: 5000 }]);
    expect(all.body.totals).toEqual({ sum: 3841, count: 5, avg: 768, min: -600, max: 5000 });

    const byMonthType = await q({ groupBy: ['month', 'type'], measures: ['sum', 'count'] });
    expect(byMonthType.body.rows).toEqual([
      { keys: { month: '2025-12', type: 'expense' }, sum: -7, count: 1 },
      { keys: { month: '2026-01', type: 'expense' }, sum: -1152, count: 3 },
      { keys: { month: '2026-02', type: 'income' }, sum: 5000, count: 1 },
    ]);

    const byWeek = await q({ groupBy: ['week'], measures: ['count'] });
    expect(byWeek.body.rows).toEqual([
      { keys: { week: '2026-W01' }, count: 2 },
      { keys: { week: '2026-W02' }, count: 2 },
      { keys: { week: '2026-W07' }, count: 1 },
    ]);

    const byCat = await q({ groupBy: ['category'], measures: ['sum'], sort: [{ by: 'sum', dir: 'asc' }] });
    expect(byCat.body.rows).toEqual([
      { keys: { category: f.food.id }, sum: -752 },
      { keys: { category: f.fun.id }, sum: -407 },
      { keys: { category: f.sal.id }, sum: 5000 },
    ]);

    const byPayee = await q({ groupBy: ['payee'], measures: ['count', 'sum'] });
    expect(byPayee.body.rows).toEqual([
      { keys: { payee: null }, count: 1, sum: 5000 },
      { keys: { payee: 'kiosk' }, count: 1, sum: -7 },
      { keys: { payee: 'shop' }, count: 3, sum: -1152 },
    ]);

    // tag fan-out: posting of tx with tags [a,b] counted in both, totals once
    const byTag = await q({ groupBy: ['tag'], measures: ['count', 'sum'], sort: [{ by: 'tag', dir: 'desc' }] });
    expect(byTag.body.rows).toEqual([
      { keys: { tag: 'b' }, count: 2, sum: -1000 },
      { keys: { tag: 'a' }, count: 3, sum: -1152 },
      { keys: { tag: null }, count: 2, sum: 4993 },
    ]);
    expect(byTag.body.totals).toEqual({ count: 5, sum: 3841 });

    const byAcc = await q({ groupBy: ['account', 'type'], measures: ['max'], sort: [{ by: 'max', dir: 'desc' }], limit: 2 });
    expect(byAcc.body.truncated).toBe(true);
    expect(byAcc.body.rows).toEqual([
      { keys: { account: f.usd.id, type: 'income' }, max: 5000 },
      { keys: { account: f.usd.id, type: 'expense' }, max: -7 },
    ]);

    const filtered = await q({ filter: 'tag:a -account:euro', groupBy: ['category'], measures: ['sum'] });
    // filter on transaction level: all splits of the matching tx
    expect(filtered.body.rows.map((r: any) => r.sum).sort()).toEqual([-400, -600]);
    const empty = await q({ filter: '', measures: ['avg'], from: '2026-03-01' });
    expect(empty.body).toEqual({ rows: [], totals: { avg: null }, truncated: false });
  });

  it('avg rounds half away from zero and pending transactions are excluded', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'A', currency: 'USD' })).body;
    const c = (await u.post(`${H}/categories`, { name: 'C', kind: 'expense' })).body;
    for (const amount of [1, 2]) {
      await u.post(`${H}/transactions`, { type: 'expense', date: '2026-01-02', accountId: acc.id, amount, payee: 'p', splits: [{ categoryId: c.id, amount }] });
    }
    const p = (await u.post(`${H}/transactions`, { type: 'expense', date: '2026-01-03', accountId: acc.id, amount: 100, payee: 'p', splits: [{ categoryId: c.id, amount: 100 }] })).body;
    db().run('UPDATE txi SET pending = 1 WHERE hid = ? AND id = ?', hid, p.id);
    const r = await u.post(`${H}/reports/query`, { from: '2026-01-01', to: '2026-01-31', measures: ['avg', 'sum', 'count'] });
    expect(r.body.rows).toEqual([{ keys: {}, avg: -2, sum: -3, count: 2 }]); // -1.5 -> -2
  });

  it('reports RATE_MISSING for the earliest date then currency', async () => {
    const { u, H } = await newHousehold(srv.base);
    const gbp = (await u.post(`${H}/accounts`, { name: 'G', currency: 'GBP' })).body;
    const eur = (await u.post(`${H}/accounts`, { name: 'E', currency: 'EUR' })).body;
    const c = (await u.post(`${H}/categories`, { name: 'C', kind: 'expense' })).body;
    const mk = (acc: string, date: string) => u.post(`${H}/transactions`, { type: 'expense', date, accountId: acc, amount: 10, payee: 'p', splits: [{ categoryId: c.id, amount: 10 }] });
    await mk(gbp.id, '2026-01-05');
    await mk(eur.id, '2026-01-05');
    await mk(eur.id, '2026-01-09');
    const r = await u.post(`${H}/reports/query`, { from: '2026-01-01', to: '2026-01-31', measures: ['sum'] });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-01-05' });
    // out-of-filter postings do not need rates
    const ok = await u.post(`${H}/reports/query`, { from: '2026-01-01', to: '2026-01-31', measures: ['sum'], filter: 'account:nonexistent OR type:income' });
    expect(ok.status).toBe(400);
    const ok2 = await u.post(`${H}/reports/query`, { from: '2026-01-06', to: '2026-01-31', measures: ['sum'], filter: '-account:e' });
    expect(ok2.status).toBe(200);
    expect(ok2.body.totals.sum).toBe(0);
  });

  it('restricted member sees only visible accounts', async () => {
    const f = await fixture();
    const { u, H } = f;
    const m = await newUser(srv.base);
    await u.post(`${H}/members`, { email: m.email, role: 'viewer' });
    await u.put(`${H}/members/${m.userId}/access`, { accounts: [f.eur.id] });
    const r = await m.post(`${H}/reports/query`, { from: '2025-12-01', to: '2026-03-31', measures: ['sum', 'count'] });
    expect(r.body.totals).toEqual({ sum: -152, count: 1 });
  });
});

describe('query performance', () => {
  it('groups 50 000 transactions by two dimensions with a filter in < 1 s', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'Main', currency: 'USD' })).body;
    const inc = (await u.post(`${H}/categories`, { name: 'Inc', kind: 'income' })).body;
    const exp = (await u.post(`${H}/categories`, { name: 'Exp', kind: 'expense' })).body;
    // bulk-load index rows directly (the report reads txi/tsplit only)
    const d = db();
    d.immediate(() => {
      for (let n = 0; n < 50000; n++) {
        const id = `perf-${n}`;
        const date = new Date(Date.UTC(2016, 0, 1) + (n % 3650) * 86400000).toISOString().slice(0, 10);
        const type = n % 7 === 0 ? 'income' : 'expense';
        const amount = (n % 9000) + 1;
        d.run(
          'INSERT INTO txi (hid, id, date, ord, type, acc, acc2, amount, amount2, pending, payee, note, tags, bank_id, rec_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          hid, id, date, 1000 + n, type, acc.id, null, amount, null, 0, `payee ${n % 100}`, `note ${n % 37}`, n % 3 ? '||' : `|t${n % 5}|`, null, null,
        );
        d.run('INSERT INTO tsplit (hid, tx, cat, amount, date, type) VALUES (?,?,?,?,?,?)', hid, id, type === 'income' ? inc.id : exp.id, amount, date, type);
      }
    });
    const t0 = performance.now();
    const r = await u.post(`${H}/reports/query`, { from: '2016-01-01', to: '2025-12-31', groupBy: ['month', 'tag'], measures: ['sum', 'count', 'avg'], filter: 'payee -note:"note 1"', sort: [{ by: 'sum', dir: 'desc' }] });
    const ms = performance.now() - t0;
    expect(r.status).toBe(200);
    expect(ms).toBeLessThan(1000);
    expect(r.body.rows.length).toBeGreaterThan(100);
    const t1 = performance.now();
    const r2 = await u.post(`${H}/reports/query`, { from: '2016-01-01', to: '2025-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] });
    expect(performance.now() - t1).toBeLessThan(1000);
    expect(r2.body.totals.count).toBe(50000);
    expect(r2.body.rows).toHaveLength(240);
  }, 120_000);
});

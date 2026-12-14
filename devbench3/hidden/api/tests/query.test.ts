// QUERY.md: конструктор отчётов.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req } from './h';

async function data() {
  const H = await hh('USD', 'family'); const main = await H.acc('Main', 'USD', 0); const euro = await H.acc('Euro', 'EUR', 0);
  ok(await H.c('PUT', '/rates/EUR/2026-01-01', { rate: '1.333333' }));
  const food = await H.cat('Food'); const fun = await H.cat('Fun'); const sal = await H.cat('Salary', 'income');
  await H.tx({ type: 'expense', accountId: main.id, amount: 1000, date: '2026-01-05', payee: ' Shop ', tags: ['a', 'b'], splits: [{ categoryId: food.id, amount: 600 }, { categoryId: fun.id, amount: 400 }] });
  await H.tx({ type: 'expense', accountId: euro.id, amount: 100, date: '2026-01-05', payee: 'shop', splits: [{ categoryId: food.id, amount: 50 }, { categoryId: fun.id, amount: 50 }] });
  await H.tx({ type: 'income', accountId: main.id, amount: 3000, date: '2026-02-01', payee: 'Job', tags: ['a'], splits: [{ categoryId: sal.id, amount: 3000 }] });
  await H.tx({ type: 'transfer', accountId: main.id, toAccountId: euro.id, amount: 500, toAmount: 370, date: '2026-01-06' });
  await H.tx({ type: 'expense', accountId: main.id, amount: 10, date: '2025-12-29', payee: '', splits: [{ categoryId: food.id, amount: 10 }] });
  await H.tx({ type: 'expense', accountId: main.id, amount: 7, date: '2027-01-01', splits: [{ categoryId: fun.id, amount: 7 }] });
  const q = async (b: any) => ok(await H.c('POST', '/reports/query', b));
  return { ...H, main, euro, food, fun, sal, q };
}

describe('report query', () => {
  it('X01 validation', async () => {
    const H = await data(); const base = { from: '2026-01-01', to: '2026-01-31', measures: ['sum'] };
    const bad = [{}, { ...base, from: '2026-02-01' }, { ...base, from: '2016-01-01' }, { ...base, measures: [] }, { ...base, measures: ['sum', 'sum'] }, { ...base, measures: ['median'] },
      { ...base, groupBy: ['month', 'month'] }, { ...base, groupBy: ['month', 'week', 'tag', 'type'] }, { ...base, groupBy: ['day'] }, { ...base, limit: 0 }, { ...base, limit: 1001 },
      { ...base, sort: [{ by: 'count', dir: 'asc' }] }, { ...base, sort: [{ by: 'sum', dir: 'up' }] }, { ...base, sort: [{ by: 'sum', dir: 'asc' }, { by: 'sum', dir: 'desc' }] },
      { ...base, filter: 'amount:>' }, { ...base, filter: 'account:Nope' }, { ...base, filter: 'x'.repeat(501) }, { ...base, extra: 1 }];
    for (const b of bad) err(await H.c('POST', '/reports/query', b), 400, 'VALIDATION');
    ok(await H.c('POST', '/reports/query', { ...base, from: '2016-01-03', to: '2026-01-01' }));          // ровно 3660 дней
  });
  it('X02 month grouping, per-split conversion, transfers excluded, totals', async () => {
    const H = await data();
    const r = await H.q({ from: '2025-12-01', to: '2027-12-31', groupBy: ['month'], measures: ['sum', 'count'] });
    expect(r.rows).toEqual([{ keys: { month: '2025-12' }, sum: -10, count: 1 }, { keys: { month: '2026-01' }, sum: -1134, count: 4 },
      { keys: { month: '2026-02' }, sum: 3000, count: 1 }, { keys: { month: '2027-01' }, sum: -7, count: 1 }]);
    expect(r.totals).toEqual({ sum: 1849, count: 7 }); expect(r.truncated).toBe(false);
    const all = await H.q({ from: '2025-12-01', to: '2027-12-31', measures: ['count'] }); expect(all.rows).toEqual([{ keys: {}, count: 7 }]);
    const none = await H.q({ from: '2024-01-01', to: '2024-12-31', measures: ['sum', 'count', 'avg', 'min', 'max'] });
    expect(none).toEqual({ rows: [], totals: { sum: 0, count: 0, avg: null, min: null, max: null }, truncated: false });
  });
  it('X03 tags multiply rows but not totals; ISO weeks', async () => {
    const H = await data();
    const r = await H.q({ from: '2025-12-01', to: '2027-12-31', groupBy: ['tag'], measures: ['sum', 'count'] });
    expect(r.rows).toEqual([{ keys: { tag: null }, sum: -151, count: 4 }, { keys: { tag: 'a' }, sum: 2000, count: 3 }, { keys: { tag: 'b' }, sum: -1000, count: 2 }]);
    expect(r.totals).toEqual({ sum: 1849, count: 7 });
    const w = await H.q({ from: '2025-12-29', to: '2027-01-01', groupBy: ['week'], measures: ['sum'] });
    expect(w.rows).toEqual([{ keys: { week: '2026-W01' }, sum: -10 }, { keys: { week: '2026-W02' }, sum: -1134 }, { keys: { week: '2026-W05' }, sum: 3000 }, { keys: { week: '2026-W53' }, sum: -7 }]);
  });
  it('X04 payee normalisation, avg rounding, measure sort, limit, filter on transaction level', async () => {
    const H = await data();
    const r = await H.q({ from: '2025-12-01', to: '2027-12-31', filter: 'type:expense', groupBy: ['payee', 'category'], measures: ['sum', 'avg', 'min', 'max'], sort: [{ by: 'sum', dir: 'asc' }], limit: 2 });
    expect(r.rows).toEqual([{ keys: { payee: 'shop', category: H.food.id }, sum: -667, avg: -334, min: -600, max: -67 }, { keys: { payee: 'shop', category: H.fun.id }, sum: -467, avg: -234, min: -400, max: -67 }]);
    expect(r.truncated).toBe(true); expect(r.totals).toEqual({ sum: -1151, avg: -192, min: -600, max: -7 });
    const f = await H.q({ from: '2026-01-01', to: '2026-01-31', filter: 'category:Fun', groupBy: ['category'], measures: ['sum'] });
    const exp = [[H.food.id, -667], [H.fun.id, -467]].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    expect(f.rows.map((x: any) => [x.keys.category, x.sum])).toEqual(exp);
    const t = await H.q({ from: '2025-12-01', to: '2027-12-31', groupBy: ['type', 'account'], measures: ['count'], sort: [{ by: 'type', dir: 'desc' }] });
    expect(t.rows.map((x: any) => [x.keys.type, x.keys.account === H.main.id ? 'M' : 'E', x.count])).toEqual(
      [['income', 'M', 1], ...[['expense', 'M', 4], ['expense', 'E', 2]].sort((a, b) => ((a[1] === 'M' ? H.main.id : H.euro.id) < (b[1] === 'M' ? H.main.id : H.euro.id) ? -1 : 1))]);
  });
  it('X05 rate missing, viewer access', async () => {
    const H = await data(); const v = await member(H, 'viewer'); const gbp = await H.acc('Pounds', 'GBP');
    await H.exp(gbp.id, H.food.id, 5, '2025-06-01');
    const r = await H.c('POST', '/reports/query', { from: '2025-01-01', to: '2026-12-31', measures: ['sum'] }); err(r, 422, 'RATE_MISSING');
    expect([r.body.error.currency, r.body.error.date]).toEqual(['GBP', '2025-06-01']);
    expect(ok(await req(v.token, 'POST', H.H + '/reports/query', { from: '2025-12-01', to: '2025-12-31', measures: ['sum'] })).totals).toEqual({ sum: -10 });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

async function data() {
  const h = await setupHousehold(ts);
  setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown, tok = h.token) => ts.api(m, h.H + p, b, tok);
  const cash = await h.acc('Cash');
  const card = await h.acc('My Card');
  const food = await h.cat('Food');
  const fun = await h.cat('Fun Stuff');
  const sal = await h.cat('Salary', 'income');
  const mk = async (o: Record<string, unknown>) => {
    const r = await api('POST', '/transactions', { type: 'expense', accountId: cash.id, payee: '', note: '', ...o });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body;
  };
  const t1 = await mk({ date: '2026-01-05', amount: 1250, payee: 'Coffee Shop', note: 'latte', tags: ['morning'], splits: [{ categoryId: food.id, amount: 1250 }] });
  const t2 = await mk({ date: '2026-01-20', amount: 5000, payee: 'Cinema', note: 'say "hi"', splits: [{ categoryId: fun.id, amount: 3000 }, { categoryId: food.id, amount: 2000 }] });
  const t3 = await mk({ type: 'income', date: '2026-02-01', amount: 100000, payee: 'Employer', splits: [{ categoryId: sal.id, amount: 100000 }], tags: ['work'] });
  const t4 = await mk({ type: 'transfer', date: '2026-02-03', amount: 2000, accountId: cash.id, toAccountId: card.id, payee: 'move' });
  const t5 = await mk({ date: '2026-02-28', amount: 1251, accountId: card.id, payee: 'shop', note: 'coffee beans', splits: [{ categoryId: food.id, amount: 1251 }], tags: ['morning', 'work'] });
  return { ...h, api, cash, card, food, fun, sal, t: [t1, t2, t3, t4, t5] };
}

describe('t3 contract search', () => {
  it('grammar and prefixes', async () => {
    const s = await data();
    const [t1, t2, t3, t4, t5] = s.t;
    const ids = async (q: string) => {
      const r = await s.api('GET', `/search?q=${encodeURIComponent(q)}`);
      expect(r.status, q + JSON.stringify(r.body)).toBe(200);
      expect(r.body.total).toBe(r.body.items.length);
      return r.body.items.map((x: any) => x.id);
    };
    expect(await ids('coffee')).toEqual([t5.id, t1.id]);
    expect(await ids('COFFEE shop')).toEqual([t5.id, t1.id]);
    expect(await ids('payee:coffee')).toEqual([t1.id]);
    expect(await ids('note:coffee')).toEqual([t5.id]);
    expect(await ids('"coffee shop"')).toEqual([t1.id]);
    expect(await ids('"say \\"hi\\""')).toEqual([t2.id]);
    expect(await ids('coffee OR cinema')).toEqual([t5.id, t2.id, t1.id]);
    expect(await ids('latte shop OR employer')).toEqual([t3.id, t1.id]);
    expect(await ids('latte (shop OR employer)')).toEqual([t1.id]);
    expect(await ids('-coffee type:expense')).toEqual([t2.id]);
    expect(await ids('-(coffee OR cinema)')).toEqual([t4.id, t3.id]);
    expect(await ids('tag:morning')).toEqual([t5.id, t1.id]);
    expect(await ids('tag:MORNING tag:work')).toEqual([t5.id]);
    expect(await ids('type:transfer')).toEqual([t4.id]);
    expect(await ids('account:"my card"')).toEqual([t5.id, t4.id]);
    expect(await ids('account:cash')).toEqual([t4.id, t3.id, t2.id, t1.id]);
    expect(await ids('category:food')).toEqual([t5.id, t2.id, t1.id]);
    expect(await ids('category:"fun stuff"')).toEqual([t2.id]);
    expect(await ids('amount:12.50')).toEqual([t1.id]);
    expect(await ids('amount:12.5')).toEqual([t1.id]);
    expect(await ids('amount:>12.50')).toEqual([t5.id, t4.id, t3.id, t2.id]);
    expect(await ids('amount:>=12.51 amount:<=50')).toEqual([t5.id, t4.id, t2.id]);
    expect(await ids('amount:<12.51')).toEqual([t1.id]);
    expect(await ids('amount:12.50..20')).toEqual([t5.id, t4.id, t1.id]);
    expect(await ids('date:2026-01')).toEqual([t2.id, t1.id]);
    expect(await ids('date:2026-02-01')).toEqual([t3.id]);
    expect(await ids('date:2026-01-20..2026-02-01')).toEqual([t3.id, t2.id]);
    expect(await ids('date:2026-02-03..')).toEqual([t5.id, t4.id]);
    expect(await ids('date:..2026-01-05')).toEqual([t1.id]);
    for (const bad of ['foo:bar', 'account:nope', 'category:nope', '(coffee', 'coffee)', '"open', 'amount:abc', 'amount:1.234', 'date:2026-13', 'date:2026-02-30', 'type:other', 'OR', 'a OR', '-', '']) {
      const r = await s.api('GET', `/search?q=${encodeURIComponent(bad)}`);
      expect(r.status, bad).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    expect((await s.api('GET', '/search?q=a&limit=0')).status).toBe(400);
    expect((await s.api('GET', '/search?q=a&limit=201')).status).toBe(400);
  });

  it('total, cursor pagination, restricted', async () => {
    const s = await data();
    const p1 = await s.api('GET', '/search?q=' + encodeURIComponent('date:2026-01-01..') + '&limit=2');
    expect(p1.body.total).toBe(5);
    expect(p1.body.items.length).toBe(2);
    const p2 = await s.api('GET', '/search?q=' + encodeURIComponent('date:2026-01-01..') + '&limit=2&cursor=' + encodeURIComponent(p1.body.nextCursor));
    expect(p2.body.total).toBe(5);
    const p3 = await s.api('GET', '/search?q=' + encodeURIComponent('date:2026-01-01..') + '&limit=2&cursor=' + encodeURIComponent(p2.body.nextCursor));
    expect(p3.body.nextCursor).toBeNull();
    expect([...p1.body.items, ...p2.body.items, ...p3.body.items].map((x: any) => x.id)).toEqual(s.t.map((x) => x.id).reverse());
    const m = await ts.register();
    await s.api('POST', '/members', { email: m.user.email, role: 'viewer' });
    await s.api('PUT', `/members/${m.user.id}/access`, { accounts: [s.card.id] });
    const r = await s.api('GET', '/search?q=' + encodeURIComponent('date:2026-01-01..'), undefined, m.token);
    expect(r.body.total).toBe(2);
    expect((await s.api('GET', '/search?q=account:cash', undefined, m.token)).status).toBe(400);
  });
});

describe('t3 contract query', () => {
  const Q = (o: Record<string, unknown>) => ({ from: '2026-01-01', to: '2026-12-31', measures: ['sum'], ...o });
  it('validation', async () => {
    const s = await data();
    const bad = [
      { ...Q({}), extra: 1 },
      Q({ from: '2026-02-01', to: '2026-01-01' }),
      Q({ from: '2016-01-01', to: '2026-01-10' }),
      Q({ measures: [] }),
      Q({ measures: ['sum', 'sum'] }),
      Q({ measures: ['median'] }),
      Q({ groupBy: ['month', 'month'] }),
      Q({ groupBy: ['month', 'week', 'tag', 'type'] }),
      Q({ groupBy: ['day'] }),
      Q({ sort: [{ by: 'month', dir: 'asc' }] }),
      Q({ groupBy: ['month'], sort: [{ by: 'month', dir: 'up' }] }),
      Q({ groupBy: ['month'], sort: [{ by: 'month', dir: 'asc' }, { by: 'month', dir: 'desc' }] }),
      Q({ groupBy: ['month'], sort: [{ by: 'month', dir: 'asc', x: 1 }] }),
      Q({ limit: 0 }),
      Q({ limit: 1001 }),
      Q({ limit: 1.5 }),
      Q({ filter: 'x'.repeat(501) }),
      Q({ filter: 'foo:bar' }),
      Q({ filter: 'account:nope' }),
      { to: '2026-01-01', measures: ['sum'] },
      { from: '2026-01-01', to: '2026-01-01' },
    ];
    for (const b of bad) {
      const r = await s.api('POST', '/reports/query', b);
      expect(r.status, JSON.stringify(b)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    expect((await s.api('POST', '/reports/query', Q({ from: '2016-01-01', to: '2026-01-07' }))).status).toBe(200);
    expect((await s.api('POST', '/reports/query', Q({ filter: '' }))).status).toBe(200);
  });

  it('keys, measures, tags, totals, sort, avg rounding, empty', async () => {
    const s = await data();
    const r = await s.api('POST', '/reports/query', Q({ groupBy: ['tag'], measures: ['sum', 'count', 'avg', 'min', 'max'] }));
    expect(r.status).toBe(200);
    expect(r.body.rows).toEqual([
      { keys: { tag: null }, sum: -5000, count: 2, avg: -2500, min: -3000, max: -2000 },
      { keys: { tag: 'morning' }, sum: -2501, count: 2, avg: -1251, min: -1251, max: -1250 },
      { keys: { tag: 'work' }, sum: 98749, count: 2, avg: 49375, min: -1251, max: 100000 },
    ]);
    expect(r.body.totals).toEqual({ sum: 100000 - 1250 - 5000 - 1251, count: 5, avg: Math.round((100000 - 7501) / 5), min: -3000, max: 100000 });
    expect(r.body.truncated).toBe(false);
    const w = await s.api('POST', '/reports/query', { from: '2024-12-29', to: '2027-01-03', groupBy: ['week', 'payee'], measures: ['count'], sort: [{ by: 'count', dir: 'desc' }], limit: 2 });
    expect(w.body.truncated).toBe(true);
    expect(w.body.rows[0]).toEqual({ keys: { week: '2026-W04', payee: 'cinema' }, count: 2 });
    expect(w.body.rows[1].keys).toEqual({ week: '2026-W02', payee: 'coffee shop' });
    const e = await s.api('POST', '/reports/query', { from: '2020-01-01', to: '2020-01-02', measures: ['sum', 'count', 'avg', 'min', 'max'] });
    expect(e.body).toEqual({ rows: [], totals: { sum: 0, count: 0, avg: null, min: null, max: null }, truncated: false });
    const one = await s.api('POST', '/reports/query', Q({ measures: ['count'], filter: 'coffee' }));
    expect(one.body.rows).toEqual([{ keys: {}, count: 2 }]);
    // half away from zero: -2501/2 = -1250.5 → -1251 checked above. type/account/category
    const t = await s.api('POST', '/reports/query', Q({ groupBy: ['type', 'category'], measures: ['sum'], sort: [{ by: 'sum', dir: 'asc' }] }));
    expect(t.body.rows[0]).toEqual({ keys: { type: 'expense', category: s.food.id }, sum: -4501 });
    // ISO week edge years
    const edge = await data();
    await edge.api('POST', '/transactions', { type: 'expense', accountId: edge.cash.id, date: '2027-01-01', amount: 1, payee: '  ', splits: [{ categoryId: edge.food.id, amount: 1 }] });
    await edge.api('POST', '/transactions', { type: 'expense', accountId: edge.cash.id, date: '2025-12-29', amount: 1, payee: 'X ', splits: [{ categoryId: edge.food.id, amount: 1 }] });
    const ew = await edge.api('POST', '/reports/query', { from: '2025-12-29', to: '2027-01-01', groupBy: ['week', 'payee'], measures: ['count'], filter: 'amount:0.01' });
    expect(ew.body.rows).toEqual([{ keys: { week: '2026-W01', payee: 'x' }, count: 1 }, { keys: { week: '2026-W53', payee: null }, count: 1 }]);
  });

  it('per-split conversion and RATE_MISSING; restricted', async () => {
    const s = await data();
    const eur = await s.acc('Euro', 'EUR');
    await s.api('POST', '/transactions', { type: 'expense', accountId: eur.id, date: '2026-03-03', amount: 3, payee: 'e', splits: [{ categoryId: s.food.id, amount: 1 }, { categoryId: s.fun.id, amount: 2 }] });
    const miss = await s.api('POST', '/reports/query', Q({ measures: ['sum'] }));
    expect(miss.status).toBe(422);
    expect(miss.body.error.code).toBe('RATE_MISSING');
    const pr = await s.api('PUT', '/rates/EUR/2026-03-01', { rate: '1.5' });
    expect(pr.status, JSON.stringify(pr.body)).toBeLessThan(300);
    const ok = await s.api('POST', '/reports/query', Q({ measures: ['sum'], filter: 'account:euro' }));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    // per split: round(1*1.5)=2 (half away) + 2*1.5=3 → -5 (whole txn would give round(4.5)=5 also); check min/max per split
    const mm = await s.api('POST', '/reports/query', Q({ measures: ['sum', 'min', 'max', 'count'], filter: 'account:euro' }));
    expect(mm.body.totals).toMatchObject({ count: 2, min: -3, max: -2 });
    const m = await ts.register();
    await s.api('POST', '/members', { email: m.user.email, role: 'viewer' });
    await s.api('PUT', `/members/${m.user.id}/access`, { accounts: [s.card.id] });
    const rr = await s.api('POST', '/reports/query', Q({ measures: ['count'] }), m.token);
    expect(rr.body.totals.count).toBe(1);
  });
});

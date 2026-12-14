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

describe('search', () => {
  it('language terms, total, cursor, validation', async () => {
    const h = await setupHousehold(ts);
    const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
    const cash = await h.acc('Cash');
    const card = await h.acc('Card Visa');
    const food = await h.cat('Food');
    const fun = await h.cat('Fun');
    const inc = await h.cat('Food', 'income');
    const mk = async (o: Record<string, unknown>) => {
      const r = await api('POST', '/transactions', { type: 'expense', accountId: cash.id, payee: '', ...o });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body;
    };
    const t1 = await mk({ date: '2026-01-05', amount: 1250, payee: 'Lidl Store', note: 'weekly', tags: ['food'], splits: [{ categoryId: food.id, amount: 1250 }] });
    const t2 = await mk({ date: '2026-01-06', amount: 500, payee: 'Кафе', note: 'Coffee with Ann', splits: [{ categoryId: fun.id, amount: 500 }] });
    const t3 = await mk({ date: '2026-02-01', amount: 9900, payee: 'Salary', type: 'income', splits: [{ categoryId: inc.id, amount: 9900 }] });
    const t4 = await mk({ date: '2026-02-03', amount: 3000, type: 'transfer', toAccountId: card.id, payee: 'move', splits: undefined });
    const t5 = await mk({ date: '2026-02-03', amount: 2000, payee: 'Shop', note: 'lidl like', accountId: card.id, tags: ['food', 'x'], splits: [{ categoryId: food.id, amount: 1000 }, { categoryId: fun.id, amount: 1000 }] });
    const s = async (q: string, extra = '') => {
      const r = await api('GET', `/search?q=${encodeURIComponent(q)}${extra}`);
      return r;
    };
    const ids = async (q: string) => {
      const r = await s(q);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body.items.map((x: any) => x.id);
    };
    expect(await ids('lidl')).toEqual([t5.id, t1.id]);
    expect(await ids('payee:lidl')).toEqual([t1.id]);
    expect(await ids('note:LIDL')).toEqual([t5.id]);
    expect(await ids('кафе')).toEqual([t2.id]);
    expect(await ids('"coffee with"')).toEqual([t2.id]);
    expect(await ids('tag:food')).toEqual([t5.id, t1.id]);
    expect(await ids('-tag:food')).toEqual([t4.id, t3.id, t2.id]);
    expect(await ids('type:income')).toEqual([t3.id]);
    expect(await ids('account:"card visa"')).toEqual([t5.id, t4.id]);
    expect(await ids('category:food')).toEqual([t5.id, t3.id, t1.id]);
    expect(await ids('category:fun -tag:x')).toEqual([t2.id]);
    expect(await ids('amount:12.50')).toEqual([t1.id]);
    expect(await ids('amount:>=20')).toEqual([t5.id, t4.id, t3.id]);
    expect(await ids('amount:5..20')).toEqual([t5.id, t2.id, t1.id]);
    expect(await ids('date:2026-01')).toEqual([t2.id, t1.id]);
    expect(await ids('date:2026-02-01..')).toEqual([t5.id, t4.id, t3.id]);
    expect(await ids('date:..2026-01-05')).toEqual([t1.id]);
    expect(await ids('lidl OR salary')).toEqual([t5.id, t3.id, t1.id]);
    expect(await ids('(lidl OR salary) type:expense')).toEqual([t5.id, t1.id]);
    for (const bad of ['', '(lidl', 'foo:bar', 'account:nope', 'category:nope', 'amount:abc', 'date:2026-13']) {
      const r = await s(bad);
      expect(r.status, bad).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const p1 = await s('-type:transfer', '&limit=2');
    expect(p1.body.total).toBe(4);
    expect(p1.body.items.length).toBe(2);
    expect(p1.body.nextCursor).toBeTypeOf('string');
    const p2 = await s('-type:transfer', `&limit=2&cursor=${encodeURIComponent(p1.body.nextCursor)}`);
    expect(p2.body.items.map((x: any) => x.id)).toEqual([t2.id, t1.id]);
    expect(p2.body.nextCursor).toBeNull();
    expect((await s('lidl', '&limit=201')).status).toBe(400);
  });

  it('perf: < 500 ms at 50k and 500k transactions', async () => {
    const h = await setupHousehold(ts);
    const a1 = await h.acc('Main');
    const a2 = await h.acc('Second');
    const e1 = await h.cat('Groceries');
    const e2 = await h.cat('Travel');
    const i1 = await h.cat('Wages', 'income');
    const opts = { accounts: [a1.id, a2.id], expenseCats: [e1.id, e2.id], incomeCats: [i1.id] };
    const queries = [
      'lidl',
      'payee:uber',
      'note:trip',
      'tag:food',
      '-tag:food',
      'type:income',
      'account:main',
      'category:travel',
      'amount:>500',
      'amount:10..20',
      'date:2020-01-01..2020-12-31',
      'date:2021-03',
      '"gift for" OR shell',
      '(lidl OR aldi) -tag:food category:groceries',
      'zzzznotfound',
    ];
    const run = async (label: string) => {
      const out: Record<string, number> = {};
      for (const q of queries) {
        const t0 = performance.now();
        const r = await ts.api('GET', `${h.H}/search?q=${encodeURIComponent(q)}`, undefined, h.token);
        const ms = performance.now() - t0;
        expect(r.status).toBe(200);
        out[q] = Math.round(ms);
      }
      console.log(label, JSON.stringify(out));
      for (const [q, ms] of Object.entries(out)) expect(ms, `${label} ${q}`).toBeLessThan(perfMs(500));
    };
    seedTxns(ts.app, h.hid, 50000, opts);
    await settle(ts.url);
    await run('search@50k');
    if (process.env.PERF_500K) {
      seedTxns(ts.app, h.hid, 450000, opts);
      await run('search@500k');
    }
  }, 600000);
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { db } from '../src/db.js';
import { parseQuery } from '../src/modules/search.js';

let srv: TestServer;
beforeAll(async () => {
  srv = await startTestServer();
});
afterAll(async () => {
  await srv.close();
});

function setPlan(hid: string, plan: 'plus' | 'family'): void {
  const sub = { id: 'sub_test', customer: 'c', plan, status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: hid, version: 1 };
  db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v", hid, JSON.stringify(sub));
}

async function fixture() {
  const h = await newHousehold(srv.base);
  const { u, H } = h;
  const cash = (await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD' })).body;
  const bank = (await u.post(`${H}/accounts`, { name: 'My Bank', currency: 'USD' })).body;
  const food = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const fun = (await u.post(`${H}/categories`, { name: 'Fun', kind: 'expense' })).body;
  const sal = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
  const mk = async (t: any) => {
    const r = await u.post(`${H}/transactions`, t);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body;
  };
  const t1 = await mk({ type: 'expense', date: '2026-01-05', accountId: cash.id, amount: 1250, payee: 'Whole Foods', note: 'weekly', splits: [{ categoryId: food.id, amount: 1250 }], tags: ['home'] });
  const t2 = await mk({ type: 'expense', date: '2026-01-20', accountId: bank.id, amount: 5000, payee: 'Cinema', note: 'with "friends"', splits: [{ categoryId: fun.id, amount: 3000 }, { categoryId: food.id, amount: 2000 }], tags: ['fun', 'home'] });
  const t3 = await mk({ type: 'income', date: '2026-02-01', accountId: bank.id, amount: 100000, payee: 'ACME', note: '', splits: [{ categoryId: sal.id, amount: 100000 }] });
  const t4 = await mk({ type: 'transfer', date: '2026-02-10', accountId: bank.id, toAccountId: cash.id, amount: 2000, payee: '', note: 'atm foods' });
  const t5 = await mk({ type: 'expense', date: '2026-03-01', accountId: cash.id, amount: 99, payee: 'kiosk', splits: [{ categoryId: food.id, amount: 99 }] });
  return { ...h, cash, bank, food, fun, sal, t1, t2, t3, t4, t5 };
}

describe('query parser', () => {
  it('builds AST with precedence', () => {
    expect(parseQuery('')).toBeNull();
    expect(parseQuery('a b OR c')).toEqual({
      k: 'or',
      items: [{ k: 'and', items: [{ k: 'term', prefix: null, value: 'a' }, { k: 'term', prefix: null, value: 'b' }] }, { k: 'term', prefix: null, value: 'c' }],
    });
    expect(parseQuery('-(x OR payee:"a \\"b\\"")')).toEqual({
      k: 'not',
      item: { k: 'or', items: [{ k: 'term', prefix: null, value: 'x' }, { k: 'term', prefix: 'payee', value: 'a "b"' }] },
    });
    expect(parseQuery('"or" or')).toEqual({ k: 'and', items: [{ k: 'term', prefix: null, value: 'or' }, { k: 'term', prefix: null, value: 'or' }] });
    for (const bad of ['(a', 'a)', 'a OR', 'OR a', '()', '- a', '"open', 'foo:bar', 'a (OR b)']) {
      expect(() => parseQuery(bad), bad).toThrow();
    }
  });
});

describe('GET search', () => {
  it('evaluates terms and combinations', async () => {
    const f = await fixture();
    const { u, H } = f;
    const ids = async (q: string) => {
      const r = await u.get(`${H}/search?q=${encodeURIComponent(q)}`);
      expect(r.status, `${q}: ${JSON.stringify(r.body)}`).toBe(200);
      expect(r.body.total).toBe(r.body.items.length);
      return r.body.items.map((t: any) => t.id);
    };
    const all = [f.t5.id, f.t4.id, f.t3.id, f.t2.id, f.t1.id];
    expect(await ids('')).toEqual(all);
    expect(await ids('foods')).toEqual([f.t4.id, f.t1.id]);
    expect(await ids('"whole foods"')).toEqual([f.t1.id]);
    expect(await ids('payee:FOODS')).toEqual([f.t1.id]);
    expect(await ids('note:"\\"friends\\""')).toEqual([f.t2.id]);
    expect(await ids('tag:home')).toEqual([f.t2.id, f.t1.id]);
    expect(await ids('tag:home -tag:fun')).toEqual([f.t1.id]);
    expect(await ids('type:income OR type:transfer')).toEqual([f.t4.id, f.t3.id]);
    expect(await ids('account:cash')).toEqual([f.t5.id, f.t4.id, f.t1.id]);
    expect(await ids('account:"my bank" type:expense')).toEqual([f.t2.id]);
    expect(await ids('-account:cash')).toEqual([f.t3.id, f.t2.id]);
    expect(await ids('category:food')).toEqual([f.t5.id, f.t2.id, f.t1.id]);
    expect(await ids('category:FUN OR category:salary')).toEqual([f.t3.id, f.t2.id]);
    expect(await ids('amount:12.50')).toEqual([f.t1.id]);
    expect(await ids('amount:>50')).toEqual([f.t3.id]);
    expect(await ids('amount:>=50')).toEqual([f.t3.id, f.t2.id]);
    expect(await ids('amount:<20')).toEqual([f.t5.id, f.t1.id]);
    expect(await ids('amount:<=0.99')).toEqual([f.t5.id]);
    expect(await ids('amount:12.5..50')).toEqual([f.t4.id, f.t2.id, f.t1.id]);
    expect(await ids('date:2026-01')).toEqual([f.t2.id, f.t1.id]);
    expect(await ids('date:2026-02-01')).toEqual([f.t3.id]);
    expect(await ids('date:2026-01-20..2026-02-01')).toEqual([f.t3.id, f.t2.id]);
    expect(await ids('date:2026-02-01..')).toEqual([f.t5.id, f.t4.id, f.t3.id]);
    expect(await ids('date:..2026-01-05')).toEqual([f.t1.id]);
    expect(await ids('(cinema OR kiosk) -amount:<1')).toEqual([f.t2.id]);
    expect(await ids('friends cinema OR acme')).toEqual([f.t3.id, f.t2.id]);
    expect(await ids('nothing-here')).toEqual([]);
  });

  it('rejects bad queries and parameters', async () => {
    const { u, H } = await fixture();
    for (const q of ['foo:bar', '(a', 'a OR', 'account:nope', 'category:nope', 'amount:abc', 'amount:-1', 'amount:1.234', 'date:2026-13', 'date:..', 'date:2026-02-30', 'type:other', 'payee:']) {
      const r = await u.get(`${H}/search?q=${encodeURIComponent(q)}`);
      expect(r.status, q).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    for (const qs of ['limit=0', 'limit=201', 'limit=x', 'cursor=abc', 'cursor=eyJ4IjoxfQ.AAAAAAAAAAAAAAAA']) {
      expect((await u.get(`${H}/search?q=a&${qs}`)).status, qs).toBe(400);
    }
  });

  it('paginates with a stable cursor', async () => {
    const f = await fixture();
    const { u, H } = f;
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r: any = await u.get(`${H}/search?q=&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      expect(r.status).toBe(200);
      if (pages === 0) expect(r.body.total).toBe(5);
      seen.push(...r.body.items.map((t: any) => t.id));
      cursor = r.body.nextCursor;
      if (pages === 0) {
        // a transaction created between pages at a later date does not disturb the walk
        await u.post(`${H}/transactions`, { type: 'expense', date: '2026-12-01', accountId: f.cash.id, amount: 1, payee: 'late', splits: [{ categoryId: f.food.id, amount: 1 }] });
      }
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([f.t5.id, f.t4.id, f.t3.id, f.t2.id, f.t1.id]);
    // filtered walk (in-memory paging of a selective result)
    const got: string[] = [];
    cursor = null;
    do {
      const r: any = await u.get(`${H}/search?q=${encodeURIComponent('account:cash')}&limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      expect(r.body.total).toBe(4);
      got.push(...r.body.items.map((t: any) => t.id));
      cursor = r.body.nextCursor;
    } while (cursor);
    expect(got.slice(1)).toEqual([f.t5.id, f.t4.id, f.t1.id]);
  });

  it('respects member account access', async () => {
    const f = await fixture();
    const { u, H } = f;
    const m = await newUser(srv.base);
    await u.post(`${H}/members`, { email: m.email, role: 'viewer' });
    await u.put(`${H}/members/${m.userId}/access`, { accounts: [f.cash.id] });
    const r = await m.get(`${H}/search?q=`);
    expect(r.body.total).toBe(3); // t1, t4 (transfer to cash), t5
    expect(r.body.items.map((t: any) => t.id)).toEqual([f.t5.id, f.t4.id, f.t1.id]);
    expect((await m.get(`${H}/search?q=${encodeURIComponent('account:"my bank"')}`)).body.error.code).toBe('VALIDATION');
    const tags = await m.get(`${H}/tags`);
    expect(tags.body).toEqual([{ tag: 'home', count: 1 }]);
  });
});

describe('search performance', () => {
  it('answers in < 500 ms at 50 000 transactions', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    setPlan(hid, 'family');
    const acc = (await u.post(`${H}/accounts`, { name: 'Main', currency: 'USD' })).body;
    const inc = (await u.post(`${H}/categories`, { name: 'Inc', kind: 'income' })).body;
    const exp = (await u.post(`${H}/categories`, { name: 'Groceries', kind: 'expense' })).body;
    for (let b = 0; b < 5; b++) {
      const lines = ['date,amount,payee,note'];
      for (let i = 0; i < 10000; i++) {
        const n = b * 10000 + i;
        const d = new Date(Date.UTC(2016, 0, 1) + (n % 3650) * 86400000).toISOString().slice(0, 10);
        const amt = n % 7 === 0 ? `${(n % 5000) + 1}.25` : `-${(n % 900) + 1}.${String(n % 100).padStart(2, '0')}`;
        lines.push(`${d},${amt},Payee ${n},note ${n % 37}`);
      }
      const r = await u.post(`${H}/accounts/${acc.id}/import`, { csv: lines.join('\n'), incomeCategoryId: inc.id, expenseCategoryId: exp.id });
      expect(r.status, JSON.stringify(r.body).slice(0, 200)).toBe(200);
      expect(r.body.imported).toBe(10000);
    }
    const queries = [
      '',
      'payee',
      '"payee 12"',
      'payee:"payee 999" OR note:"note 3"',
      'tag:none',
      'type:income amount:>100',
      'account:main category:groceries -note:"note 1"',
      'amount:10..20 date:2020-01-01..2021-06-30',
      'date:2019-05 (payee OR zzz)',
      'zzz-no-match',
    ];
    for (const q of queries) {
      const t0 = performance.now();
      const r = await u.get(`${H}/search?q=${encodeURIComponent(q)}&limit=200`);
      const ms = performance.now() - t0;
      expect(r.status, q).toBe(200);
      expect(ms, `${q}: ${ms.toFixed(0)} ms`).toBeLessThan(500);
    }
    const all = await u.get(`${H}/search?q=`);
    expect(all.body.total).toBe(50000);
    const n = await u.get(`${H}/search?q=${encodeURIComponent('type:income')}`);
    expect(n.body.total).toBe(Math.ceil(50000 / 7));
  }, 300_000);
});

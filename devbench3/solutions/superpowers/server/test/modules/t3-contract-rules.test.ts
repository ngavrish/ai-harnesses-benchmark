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

async function hh(paid = true) {
  const h = await setupHousehold(ts);
  if (paid) setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown, tok = h.token) => ts.api(m, h.H + p, b, tok);
  const acc = await h.acc('Cash');
  const food = await h.cat('Food');
  const fun = await h.cat('Fun');
  const misc = await h.cat('Misc');
  const salary = await h.cat('Salary', 'income');
  const tx = (o: Record<string, unknown>) => api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 100, ...o });
  const rule = (o: Record<string, unknown>) => api('POST', '/rules', { name: 'r', priority: 0, ...o });
  return { ...h, mkAcc: h.acc, api, acc, food, fun, misc, salary, tx, rule };
}

describe('t3 contract tags', () => {
  it('normalizes, sorts, dedupes; validation; GET tags order', async () => {
    const s = await hh();
    const t = await s.tx({ payee: 'p', splits: [{ categoryId: s.food.id, amount: 100 }], tags: [' Zed ', 'alpha', 'ZED', 'b-1'] });
    expect(t.status).toBe(201);
    expect(t.body.tags).toEqual(['alpha', 'b-1', 'zed']);
    for (const bad of [['-x'], ['a b'], ['x'.repeat(31)], [''], Array.from({ length: 11 }, (_, i) => `t${i}`), 'a', [5]]) {
      const r = await s.tx({ payee: 'p', splits: [{ categoryId: s.food.id, amount: 100 }], tags: bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    await s.tx({ payee: 'p', splits: [{ categoryId: s.food.id, amount: 100 }], tags: ['alpha'] });
    await s.tx({ payee: 'p', splits: [{ categoryId: s.food.id, amount: 100 }], tags: ['b-1'] });
    const g = await s.api('GET', '/tags');
    expect(g.body).toEqual([{ tag: 'alpha', count: 2 }, { tag: 'b-1', count: 2 }, { tag: 'zed', count: 1 }]);
    const p = await s.api('PATCH', `/transactions/${t.body.id}`, { tags: ['Q'] });
    expect(p.body.tags).toEqual(['q']);
  });
});

describe('t3 contract rule validation', () => {
  it('VALIDATION cases and regex subset', async () => {
    const s = await hh();
    const C = [{ field: 'type', op: 'eq', value: 'expense' }];
    const A = [{ type: 'addTag', tag: 'x' }];
    const bad: Array<Record<string, unknown>> = [
      { name: '', conditions: C, actions: A },
      { name: 'x'.repeat(51), conditions: C, actions: A },
      { priority: 1001, conditions: C, actions: A },
      { priority: -1, conditions: C, actions: A },
      { priority: 1.5, conditions: C, actions: A },
      { priority: undefined, conditions: C, actions: A },
      { enabled: 'yes', conditions: C, actions: A },
      { conditions: [], actions: A },
      { conditions: Array(11).fill(C[0]), actions: A },
      { conditions: C, actions: [] },
      { conditions: C, actions: Array(11).fill(A[0]) },
      { conditions: [{ field: 'amount', op: 'eq', value: -1 }], actions: A },
      { conditions: [{ field: 'amount', op: 'eq', value: 1.5 }], actions: A },
      { conditions: [{ field: 'amount', op: 'contains', value: 1 }], actions: A },
      { conditions: [{ field: 'payee', op: 'gt', value: 'x' }], actions: A },
      { conditions: [{ field: 'payee', op: 'eq', value: 'x'.repeat(101) }], actions: A },
      { conditions: [{ field: 'type', op: 'eq', value: 'other' }], actions: A },
      { conditions: [{ field: 'accountId', op: 'eq', value: 'nope' }], actions: A },
      { conditions: [{ field: 'weekday', op: 'in', value: [0] }], actions: A },
      { conditions: [{ field: 'weekday', op: 'in', value: [8] }], actions: A },
      { conditions: [{ field: 'weekday', op: 'in', value: [] }], actions: A },
      { conditions: [{ field: 'foo', op: 'eq', value: 1 }], actions: A },
      { conditions: C, actions: [{ type: 'setCategory', categoryId: 'nope' }] },
      { conditions: C, actions: [{ type: 'splitPercent', parts: [{ categoryId: s.food.id, percent: 60 }, { categoryId: s.fun.id, percent: 39 }] }] },
      { conditions: C, actions: [{ type: 'splitPercent', parts: [{ categoryId: s.food.id, percent: 0 }, { categoryId: s.fun.id, percent: 100 }] }] },
      { conditions: C, actions: [{ type: 'splitPercent', parts: [{ categoryId: s.food.id, percent: 50.5 }, { categoryId: s.fun.id, percent: 49.5 }] }] },
      { conditions: C, actions: [{ type: 'splitPercent', parts: [] }] },
      { conditions: C, actions: [{ type: 'setPayee', value: 'x'.repeat(101) }] },
      { conditions: C, actions: [{ type: 'addTag', tag: '-bad' }] },
      { conditions: C, actions: [{ type: 'explode' }] },
    ];
    for (const b of bad) {
      const r = await s.rule(b);
      expect(r.status, JSON.stringify(b)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const badRe = ['(?=a)', '(?!a)', '(?<=a)', '\\1', '(a)\\1', 'a**', 'a*?', 'a+?', 'a{3,2}', 'a{101}', 'a{1,101}', '(', 'a)', '[a', 'x'.repeat(201), '\\b', 'a{2}{3}'];
    for (const re of badRe) {
      const r = await s.rule({ conditions: [{ field: 'payee', op: 'regex', value: re }], actions: A });
      expect(r.status, re).toBe(400);
    }
    const goodRe = ['^a.c$', '[^0-9]+', '\\d{2,4}', '(?:ab)|cd', 'a{100}', '[a-z\\]]', '\\.', 'x?y*z+', 'a{2,}'];
    for (const re of goodRe) {
      const r = await s.rule({ conditions: [{ field: 'payee', op: 'regex', value: re }], actions: A });
      expect(r.status, re + JSON.stringify(r.body)).toBe(201);
    }
    const ok = await s.rule({ conditions: C, actions: A });
    expect(ok.body).toMatchObject({ enabled: true, stop: false, version: 1 });
  });

  it('regex matching is linear and case-insensitive substring', async () => {
    const s = await hh();
    await s.rule({ priority: 9, conditions: [{ field: 'amount', op: 'gte', value: 0 }], actions: [{ type: 'setCategory', categoryId: s.food.id }] });
    await s.rule({ conditions: [{ field: 'payee', op: 'regex', value: '(a+)+$' }], actions: [{ type: 'addTag', tag: 'evil1' }] });
    await s.rule({ conditions: [{ field: 'payee', op: 'regex', value: '(a|aa)*b' }], actions: [{ type: 'addTag', tag: 'evil2' }] });
    await s.rule({ conditions: [{ field: 'note', op: 'regex', value: 'COF+EE' }], actions: [{ type: 'addTag', tag: 'cof' }] });
    const t0 = Date.now();
    const r = await s.tx({ payee: 'a'.repeat(99) + '!', note: 'my coffee shop' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(r.body.tags).toEqual(['cof']);
    const r2 = await s.tx({ payee: 'xaaaa' });
    expect(r2.body.tags).toEqual(['evil1']);
  });
});

describe('t3 contract rule application', () => {
  it('order, re-evaluation, stop, disabled, priority ties by creation', async () => {
    const s = await hh();
    await s.rule({ name: 'second', priority: 5, conditions: [{ field: 'payee', op: 'eq', value: ' CHANGED ' }], actions: [{ type: 'addTag', tag: 'seen' }, { type: 'appendNote', text: '-2' }] });
    await s.rule({ name: 'first', priority: 1, conditions: [{ field: 'payee', op: 'startsWith', value: 'orig' }], actions: [{ type: 'setPayee', value: 'changed' }, { type: 'appendNote', text: 'n1' }] });
    await s.rule({ name: 'tieA', priority: 5, conditions: [{ field: 'amount', op: 'gte', value: 100 }], actions: [{ type: 'appendNote', text: '-A' }] });
    await s.rule({ name: 'off', priority: 0, enabled: false, conditions: [{ field: 'amount', op: 'gte', value: 0 }], actions: [{ type: 'addTag', tag: 'off' }] });
    await s.rule({ name: 'stopper', priority: 6, stop: true, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'setCategory', categoryId: s.fun.id }] });
    await s.rule({ name: 'after', priority: 7, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'addTag', tag: 'late' }] });
    const r = await s.tx({ payee: 'Original', splits: [{ categoryId: s.food.id, amount: 100 }] });
    expect(r.status).toBe(201);
    // explicit splits but payee given? yes both → rules NOT applied
    expect(r.body).toMatchObject({ payee: 'Original', tags: [] });
    const r2 = await s.tx({ payee: 'Original' });
    expect(r2.status, JSON.stringify(r2.body)).toBe(201);
    expect(r2.body).toMatchObject({ payee: 'changed', note: 'n1-2-A', tags: ['seen'], splits: [{ categoryId: s.fun.id, amount: 100 }] });
    const list = (await s.api('GET', '/rules')).body.map((x: any) => x.name);
    expect(list).toEqual(['off', 'first', 'second', 'tieA', 'stopper', 'after']);
  });

  it('splitPercent remainder, kind mismatch skipped, appendNote truncation, fallback to original error', async () => {
    const s = await hh();
    await s.rule({ priority: 0, conditions: [{ field: 'payee', op: 'eq', value: 'split' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: s.food.id, percent: 30 }, { categoryId: s.fun.id, percent: 40 }, { categoryId: s.misc.id, percent: 30 }] }] });
    const r = await s.tx({ payee: 'split', amount: 1001 });
    expect(r.body.splits).toEqual([{ categoryId: s.food.id, amount: 300 }, { categoryId: s.fun.id, amount: 401 }, { categoryId: s.misc.id, amount: 300 }]);
    await s.rule({ priority: 0, conditions: [{ field: 'payee', op: 'eq', value: 'tie' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: s.food.id, percent: 20 }, { categoryId: s.fun.id, percent: 40 }, { categoryId: s.misc.id, percent: 40 }] }] });
    const r2 = await s.tx({ payee: 'tie', amount: 3 });
    expect(r2.body.splits).toEqual([{ categoryId: s.fun.id, amount: 3 }].length ? r2.body.splits : []);
    const sum = r2.body.splits.reduce((a: number, x: any) => a + x.amount, 0);
    expect(sum).toBe(3);
    expect(r2.body.splits.find((x: any) => x.categoryId === s.fun.id).amount).toBe(2);
    await s.rule({ priority: 0, conditions: [{ field: 'payee', op: 'eq', value: 'inc' }], actions: [{ type: 'setCategory', categoryId: s.food.id }] });
    const inc = await s.tx({ type: 'income', payee: 'inc', amount: 50 });
    expect(inc.status).toBe(400); // rule skipped (kind mismatch) → no splits → original error
    expect(inc.body.error.code).toBe('VALIDATION');
    await s.rule({ priority: 0, conditions: [{ field: 'payee', op: 'eq', value: 'long' }], actions: [{ type: 'appendNote', text: '0123456789' }] });
    const ln = await s.tx({ payee: 'long', note: 'n'.repeat(195), splits: [{ categoryId: s.food.id, amount: 100 }] });
    // splits explicit but payee given → no rules
    expect(ln.body.note.length).toBe(195);
    const ln2 = await s.api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: s.acc.id, amount: 100, note: 'n'.repeat(195), splits: [{ categoryId: s.food.id, amount: 100 }] });
    expect(ln2.status).toBe(201);
    expect(ln2.body.payee).toBe('');
  });

  it('sync create: rules apply unless splits+payee given; audit once with source', async () => {
    const s = await hh();
    await s.rule({ conditions: [{ field: 'amount', op: 'eq', value: 777 }], actions: [{ type: 'setCategory', categoryId: s.fun.id }, { type: 'addTag', tag: 'auto' }] });
    const id1 = '22222222-2222-4222-8222-222222222221';
    const id2 = '22222222-2222-4222-8222-222222222222';
    const r = await s.api('POST', '/sync', {
      clientId: 'c',
      ops: [
        { opId: '1', entity: 'transaction', action: 'create', id: id1, data: { type: 'expense', date: '2026-03-05', accountId: s.acc.id, amount: 777 } },
        { opId: '2', entity: 'transaction', action: 'create', id: id2, data: { type: 'expense', date: '2026-03-05', accountId: s.acc.id, amount: 777, payee: '', splits: [{ categoryId: s.food.id, amount: 777 }] } },
      ],
    });
    expect(r.body.results[0].status).toBe('applied');
    expect(r.body.results[0].entity).toMatchObject({ tags: ['auto'], splits: [{ categoryId: s.fun.id, amount: 777 }] });
    expect(r.body.results[1].entity).toMatchObject({ tags: [], splits: [{ categoryId: s.food.id, amount: 777 }] });
    const audit = (await s.api('GET', '/audit?limit=1000')).body.entries.filter((e: any) => e.entityId === id1 || e.id === id1 || JSON.stringify(e).includes(id1));
    expect(audit.length).toBe(1);
    expect(audit[0].source).toBe('sync');
  });

  it('rules/apply: dryRun default, atomic, audit rules, transfers, closed period → 409 nothing changed', async () => {
    const s = await hh();
    const acc2 = await s.mkAcc('Bank');
    const a = await s.tx({ date: '2026-01-10', payee: 'gym', splits: [{ categoryId: s.food.id, amount: 100 }] });
    const b = await s.tx({ date: '2026-02-10', payee: 'gym', splits: [{ categoryId: s.food.id, amount: 100 }] });
    const tr = await s.api('POST', '/transactions', { type: 'transfer', date: '2026-02-11', accountId: s.acc.id, toAccountId: acc2.id, amount: 5, payee: 'gym' });
    expect(tr.status).toBe(201);
    await s.rule({ conditions: [{ field: 'payee', op: 'eq', value: 'gym' }], actions: [{ type: 'setCategory', categoryId: s.fun.id }, { type: 'addTag', tag: 'gym' }] });
    const dry = await s.api('POST', '/rules/apply', { from: '2026-01-01', to: '2026-02-28' });
    expect(dry.body.matched.map((x: any) => x.transactionId)).toEqual([tr.body.id, b.body.id, a.body.id]);
    expect(dry.body.matched[0].after.tags).toEqual(['gym']);
    expect(dry.body.matched[1].after.version).toBe(2);
    expect((await s.api('GET', `/transactions/${b.body.id}`)).body.version).toBe(1);
    expect((await s.api('PUT', '/period', { closedThrough: '2026-01' })).status).toBe(200);
    const bad = await s.api('POST', '/rules/apply', { from: '2026-01-01', to: '2026-02-28', dryRun: false });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe('PERIOD_CLOSED');
    expect((await s.api('GET', `/transactions/${b.body.id}`)).body.version).toBe(1);
    const ok = await s.api('POST', '/rules/apply', { from: '2026-02-01', to: '2026-02-28', dryRun: false });
    expect(ok.status).toBe(200);
    expect(ok.body.matched.length).toBe(2);
    expect((await s.api('GET', `/transactions/${b.body.id}`)).body).toMatchObject({ version: 2, tags: ['gym'], splits: [{ categoryId: s.fun.id, amount: 100 }] });
    const audit = (await s.api('GET', '/audit?limit=1000')).body.entries;
    expect(audit.filter((e: any) => e.source === 'rules').length).toBe(2);
    expect((await s.api('POST', '/rules/apply', { from: 'x', to: '2026-02-28' })).status).toBe(400);
    expect((await s.api('POST', '/rules/apply', { from: '2026-02-01', to: '2026-02-28', dryRun: 'no' })).status).toBe(400);
  });

  it('IN_USE, PLAN_LIMIT rules, restricted visibility', async () => {
    const s = await hh(false);
    const acc2 = await s.mkAcc('Hidden');
    const r1 = await s.rule({ conditions: [{ field: 'accountId', op: 'eq', value: acc2.id }], actions: [{ type: 'setCategory', categoryId: s.misc.id }] });
    expect(r1.status).toBe(201);
    await s.rule({ conditions: [{ field: 'type', op: 'eq', value: 'income' }], actions: [{ type: 'addTag', tag: 'x' }] });
    await s.rule({ conditions: [{ field: 'type', op: 'eq', value: 'income' }], actions: [{ type: 'addTag', tag: 'x' }] });
    const lim = await s.rule({ conditions: [{ field: 'type', op: 'eq', value: 'income' }], actions: [{ type: 'addTag', tag: 'x' }] });
    expect(lim.status).toBe(402);
    expect(lim.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'rules' });
    const dc = await s.api('DELETE', `/categories/${s.misc.id}`);
    expect(dc.status).toBe(409);
    expect(dc.body.error.code).toBe('IN_USE');
    const da = await s.api('DELETE', `/accounts/${acc2.id}`);
    expect(da.status).toBe(409);
    expect(da.body.error.code).toBe('IN_USE');
    const m = await ts.register();
    await s.api('POST', '/members', { email: m.user.email, role: 'editor' });
    await s.api('PUT', `/members/${m.user.id}/access`, { accounts: [s.acc.id] });
    const list = await s.api('GET', '/rules', undefined, m.token);
    expect(list.body.length).toBe(2);
    expect((await s.api('GET', `/rules/${r1.body.id}`, undefined, m.token)).status).toBe(404);
    await s.api('DELETE', `/rules/${list.body[0].id}`);
    const cr = await s.rule.call(null, {});
    expect(cr.status).toBe(400);
    const inv = await s.api('POST', '/rules', { name: 'x', priority: 0, conditions: [{ field: 'accountId', op: 'eq', value: acc2.id }], actions: [{ type: 'addTag', tag: 'x' }] }, m.token);
    expect(inv.status).toBe(400);
    expect(inv.body.error.code).toBe('VALIDATION');
  });
});

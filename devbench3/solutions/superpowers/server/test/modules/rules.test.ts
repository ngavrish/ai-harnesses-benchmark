import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer, perfMs } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

async function hh() {
  const h = await setupHousehold(ts);
  const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
  const acc = await h.acc('Cash');
  const food = await h.cat('Food');
  const fun = await h.cat('Fun');
  const salary = await h.cat('Salary', 'income');
  return { ...h, api, acc, food, fun, salary };
}

describe('rules CRUD', () => {
  it('creates, validates, lists by priority, patches, deletes', async () => {
    const { api, acc, food } = await hh();
    const r1 = await api('POST', '/rules', {
      name: 'Shop',
      priority: 10,
      conditions: [{ field: 'payee', op: 'contains', value: 'shop' }],
      actions: [{ type: 'setCategory', categoryId: food.id }],
    });
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({ name: 'Shop', priority: 10, enabled: true, stop: false, version: 1 });
    const r2 = await api('POST', '/rules', {
      name: 'Acc',
      priority: 5,
      conditions: [{ field: 'accountId', op: 'eq', value: acc.id }],
      actions: [{ type: 'addTag', tag: ' Home ' }],
    });
    expect(r2.status).toBe(201);
    expect(r2.body.actions[0].tag).toBe('home');
    const list = await api('GET', '/rules');
    expect(list.body.map((x: any) => x.name)).toEqual(['Acc', 'Shop']);
    for (const bad of [
      { name: 'x', priority: 1, conditions: [], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1001, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'payee', op: 'regex', value: '(a)\\1' }], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'payee', op: 'regex', value: 'a**' }], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: 'nope' }], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'setCategory', categoryId: 'nope' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 50 }] }] },
      { name: 'x', priority: 1, conditions: [{ field: 'weekday', op: 'in', value: [8] }], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'amount', op: 'gt', value: -1 }], actions: [{ type: 'setPayee', value: 'a' }] },
      { name: 'x', priority: 1, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'addTag', tag: '-bad' }] },
    ]) {
      const r = await api('POST', '/rules', bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const p = await api('PATCH', `/rules/${r1.body.id}`, { enabled: false });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ enabled: false, version: 2 });
    // IN_USE
    expect((await api('DELETE', `/categories/${food.id}`)).body.error.code).toBe('IN_USE');
    expect((await api('DELETE', `/accounts/${acc.id}`)).body.error.code).toBe('IN_USE');
    expect((await api('DELETE', `/rules/${r1.body.id}`)).status).toBe(204);
    expect((await api('DELETE', `/categories/${food.id}`)).status).toBe(204);
    // changes include rule
    const ch = await api('GET', '/changes?since=0');
    expect(ch.body.changes.some((x: any) => x.entity === 'rule' && x.deleted)).toBe(true);
  });

  it('syncs rules via POST /sync with field merge', async () => {
    const { api, food } = await hh();
    const id = '11111111-1111-4111-8111-111111111111';
    const r = await api('POST', '/sync', {
      clientId: 'c1',
      ops: [
        {
          opId: '1',
          entity: 'rule',
          action: 'create',
          id,
          data: { name: 'S', priority: 1, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'setCategory', categoryId: food.id }] },
        },
      ],
    });
    expect(r.body.results[0].status).toBe('applied');
    await api('PATCH', `/rules/${id}`, { name: 'S2' });
    const m = await api('POST', '/sync', { clientId: 'c1', ops: [{ opId: '2', entity: 'rule', action: 'update', id, baseVersion: 1, data: { name: 'S3', priority: 7 } }] });
    expect(m.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['name'] });
    expect(m.body.results[0].entity).toMatchObject({ name: 'S2', priority: 7 });
  });
});

describe('rules application', () => {
  it('applies on REST create without splits; exception with splits+payee; stop; priorities', async () => {
    const { api, acc, food, fun } = await hh();
    await api('POST', '/rules', {
      name: 'A',
      priority: 1,
      conditions: [{ field: 'payee', op: 'startsWith', value: '  SHOP' }],
      actions: [{ type: 'setCategory', categoryId: food.id }, { type: 'addTag', tag: 'groceries' }, { type: 'setPayee', value: 'Shop Inc' }],
    });
    await api('POST', '/rules', {
      name: 'B',
      priority: 2,
      stop: true,
      conditions: [{ field: 'payee', op: 'eq', value: 'shop inc' }],
      actions: [{ type: 'appendNote', text: '!' }],
    });
    await api('POST', '/rules', {
      name: 'C',
      priority: 3,
      conditions: [{ field: 'type', op: 'eq', value: 'expense' }],
      actions: [{ type: 'addTag', tag: 'never' }],
    });
    const t = await api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 1234, payee: 'shop 24' });
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({ splits: [{ categoryId: food.id, amount: 1234 }], tags: ['groceries'], payee: 'Shop Inc', note: '!', version: 1 });
    // explicit splits + payee → no rules
    const t2 = await api('POST', '/transactions', {
      type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 100, payee: 'shop x', splits: [{ categoryId: fun.id, amount: 100 }],
    });
    expect(t2.body).toMatchObject({ splits: [{ categoryId: fun.id }], tags: [], payee: 'shop x' });
    // splits given but no payee → rules apply
    const t3 = await api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 100, splits: [{ categoryId: fun.id, amount: 100 }] });
    expect(t3.body.tags).toEqual(['never']);
    // invalid result → original error
    const t4 = await api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 100, payee: 'nothing' });
    expect(t4.status).toBe(400);
    // audit: one record with source rest
    const audit = await api('GET', '/audit?limit=1000');
    const recs = audit.body.entries.filter((e: any) => e.entityId === t.body.id || e.id === t.body.id || JSON.stringify(e).includes(t.body.id));
    expect(recs.length).toBe(1);
    expect(recs[0].source).toBe('rest');
  });

  it('splitPercent remainder goes to largest percent; weekday/amount/regex conditions; sync create', async () => {
    const { api, acc, food, fun } = await hh();
    await api('POST', '/rules', {
      name: 'P',
      priority: 0,
      conditions: [{ field: 'amount', op: 'gte', value: 100 }, { field: 'weekday', op: 'in', value: [4] }, { field: 'note', op: 'regex', value: '^(a+)+$' }],
      actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 30 }, { categoryId: fun.id, percent: 70 }] }],
    });
    // 2026-03-05 is Thursday
    const t = await api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 1001, note: 'aaaa' });
    expect(t.body.splits).toEqual([{ categoryId: food.id, amount: 300 }, { categoryId: fun.id, amount: 701 }]);
    const s = await api('POST', '/sync', {
      clientId: 'x',
      ops: [{ opId: '1', entity: 'transaction', action: 'create', id: '22222222-2222-4222-8222-222222222222', data: { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 200, note: 'AAA' } }],
    });
    expect(s.body.results[0].status).toBe('applied');
    expect(s.body.results[0].entity.splits).toEqual([{ categoryId: food.id, amount: 60 }, { categoryId: fun.id, amount: 140 }]);
    // pathological regex input is fast
    const t0 = Date.now();
    const r = await api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 1001, note: 'a'.repeat(99) + 'b' });
    expect(r.status).toBe(400);
    expect(Date.now() - t0).toBeLessThan(perfMs(1000));
  });

  it('applies on import and recurring always', async () => {
    const { api, acc, food, fun, salary } = await hh();
    await api('POST', '/rules', {
      name: 'imp',
      priority: 0,
      conditions: [{ field: 'payee', op: 'contains', value: 'cafe' }],
      actions: [{ type: 'setCategory', categoryId: fun.id }, { type: 'addTag', tag: 'auto' }],
    });
    const csv = 'date,amount,payee,note\n2026-03-01,-12.50,Cafe Roma,\n2026-03-02,-3.00,Bakery,\n';
    const imp = await api('POST', `/accounts/${acc.id}/import`, { csv, incomeCategoryId: salary.id, expenseCategoryId: food.id });
    expect(imp.status).toBe(200);
    expect(imp.body.imported).toBe(2);
    const list = await api('GET', '/transactions');
    const cafe = list.body.find((x: any) => x.payee === 'Cafe Roma');
    expect(cafe.splits[0].categoryId).toBe(fun.id);
    expect(cafe.tags).toEqual(['auto']);
    await api('POST', '/recurring', {
      template: { type: 'expense', accountId: acc.id, amount: 500, splits: [{ categoryId: food.id, amount: 500 }], payee: 'Cafe Club' },
      startDate: '2026-03-01',
      frequency: 'monthly',
    });
    const run = await api('POST', '/recurring/run', { until: '2026-03-01' });
    expect(run.body.created[0]).toMatchObject({ splits: [{ categoryId: fun.id, amount: 500 }], tags: ['auto'] });
  });

  it('POST /rules/apply dry run and commit', async () => {
    const { api, acc, food, fun } = await hh();
    const a = await api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 100, payee: 'Uber', splits: [{ categoryId: food.id, amount: 100 }] });
    await api('POST', '/transactions', { type: 'expense', date: '2026-03-06', accountId: acc.id, amount: 100, payee: 'Lidl', splits: [{ categoryId: food.id, amount: 100 }] });
    const b = await api('POST', '/transactions', { type: 'expense', date: '2026-03-07', accountId: acc.id, amount: 200, payee: 'uber eats', splits: [{ categoryId: food.id, amount: 200 }] });
    await api('POST', '/transactions', { type: 'expense', date: '2026-04-07', accountId: acc.id, amount: 200, payee: 'uber', splits: [{ categoryId: food.id, amount: 200 }] });
    await api('POST', '/rules', { name: 'u', priority: 0, conditions: [{ field: 'payee', op: 'contains', value: 'uber' }], actions: [{ type: 'setCategory', categoryId: fun.id }] });
    const dry = await api('POST', '/rules/apply', { from: '2026-03-01', to: '2026-03-31' });
    expect(dry.status).toBe(200);
    expect(dry.body.matched.map((x: any) => x.transactionId)).toEqual([b.body.id, a.body.id]);
    expect(dry.body.matched[0].before.splits[0].categoryId).toBe(food.id);
    expect(dry.body.matched[0].after.splits[0].categoryId).toBe(fun.id);
    expect((await api('GET', `/transactions/${a.body.id}`)).body.version).toBe(1);
    const real = await api('POST', '/rules/apply', { from: '2026-03-01', to: '2026-03-31', dryRun: false });
    expect(real.body.matched.length).toBe(2);
    const g = await api('GET', `/transactions/${a.body.id}`);
    expect(g.body).toMatchObject({ version: 2, splits: [{ categoryId: fun.id, amount: 100 }] });
    const again = await api('POST', '/rules/apply', { from: '2026-03-01', to: '2026-03-31', dryRun: false });
    expect(again.body.matched).toEqual([]);
    expect((await api('POST', '/rules/apply', { from: '2026-03-31', to: '2026-03-01' })).status).toBe(400);
  });

  it('GET /tags counts', async () => {
    const { api, acc, food } = await hh();
    const mk = (tags: string[]) =>
      api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 1, payee: 'p', tags, splits: [{ categoryId: food.id, amount: 1 }] });
    await mk(['b', 'a']);
    await mk(['B']);
    await mk(['c']);
    await mk([]);
    const r = await api('GET', '/tags');
    expect(r.body).toEqual([
      { tag: 'b', count: 2 },
      { tag: 'a', count: 1 },
      { tag: 'c', count: 1 },
    ]);
  });
});

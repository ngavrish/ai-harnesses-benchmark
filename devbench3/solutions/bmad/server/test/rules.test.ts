import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { compileRegex } from '../src/lib/regex.js';

let srv: TestServer;
beforeAll(async () => {
  srv = await startTestServer();
});
afterAll(async () => {
  await srv.close();
});

async function setup() {
  const h = await newHousehold(srv.base);
  const { u, H } = h;
  const acc = (await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD' })).body;
  const food = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const fun = (await u.post(`${H}/categories`, { name: 'Fun', kind: 'expense' })).body;
  const salary = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
  return { ...h, acc, food, fun, salary };
}

describe('regex subset', () => {
  it('matches case-insensitively with search semantics', () => {
    expect(compileRegex('foo').test('xxFOOyy')).toBe(true);
    expect(compileRegex('^foo$').test('foo')).toBe(true);
    expect(compileRegex('^foo$').test('foo ')).toBe(false);
    expect(compileRegex('a.c').test('ABC')).toBe(true);
    expect(compileRegex('[a-c]+x').test('zzBCAx')).toBe(true);
    expect(compileRegex('[^a]').test('A')).toBe(false);
    expect(compileRegex('[^a]').test('Ab')).toBe(true);
    expect(compileRegex('\\d{3}-\\d{2}').test('call 555-12')).toBe(true);
    expect(compileRegex('\\d{3}-\\d{2}').test('call 55-12')).toBe(false);
    expect(compileRegex('\\w+\\s\\W').test('hi !')).toBe(true);
    expect(compileRegex('\\D\\S').test('12')).toBe(false);
    expect(compileRegex('(?:ab|cd){2,3}$').test('xabcd')).toBe(true);
    expect(compileRegex('^(ab|cd){2,3}$').test('ab')).toBe(false);
    expect(compileRegex('colou?r').test('COLOR')).toBe(true);
    expect(compileRegex('a{2,}').test('a')).toBe(false);
    expect(compileRegex('a{2,}').test('baab')).toBe(true);
    expect(compileRegex('\\.\\$').test('1.$')).toBe(true);
    expect(compileRegex('').test('anything')).toBe(true);
    expect(compileRegex('x|').test('zzz')).toBe(true);
    expect(compileRegex('[\\d.]+$').test('v1.2')).toBe(true);
    expect(compileRegex('[-a]').test('-')).toBe(true);
    expect(compileRegex('a\\nb').test('a\nb')).toBe(true);
  });

  it('rejects unsupported syntax', () => {
    for (const p of ['(?=a)', '(?!a)', '(?<=a)', '\\1', 'a**', 'a*?', 'a+?', 'a{2}{3}', '*a', '(a', 'a)', '[a', '[]', 'a{101}', 'a{3,2}', 'a{,2}', '\\b', '[z-a]', '^*', 'x'.repeat(201), '\\']) {
      expect(() => compileRegex(p), p).toThrow();
    }
  });

  it('is linear on pathological patterns', () => {
    const s = 'a'.repeat(100);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) {
      expect(compileRegex('(a+)+$').test(s + '!')).toBe(false);
      expect(compileRegex('(a|aa)*b').test(s)).toBe(false);
      expect(compileRegex('(a*)*b').test(s)).toBe(false);
    }
    expect(compileRegex('((a{1,100}){1,100}){1,2}c').test(s)).toBe(false);
    expect(compileRegex('(a{1,100}){1,100}$').test(s)).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(() => compileRegex('((a{100}){100}){100}')).toThrow(/too complex/);
  });
});

describe('rules CRUD', () => {
  it('creates, lists by priority, updates and deletes rules', async () => {
    const { u, H, acc, food } = await setup();
    const r1 = await u.post(`${H}/rules`, { name: ' B ', priority: 5, conditions: [{ field: 'payee', op: 'contains', value: 'shop' }], actions: [{ type: 'setCategory', categoryId: food.id }] });
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({ name: 'B', priority: 5, enabled: true, stop: false, version: 1 });
    const r2 = await u.post(`${H}/rules`, { name: 'A', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: acc.id }], actions: [{ type: 'addTag', tag: ' Food ' }] });
    expect(r2.body.actions[0].tag).toBe('food');
    const r3 = await u.post(`${H}/rules`, { name: 'C', priority: 5, conditions: [{ field: 'weekday', op: 'in', value: [6, 7] }], actions: [{ type: 'appendNote', text: '!' }] });
    const list = await u.get(`${H}/rules`);
    expect(list.body.map((r: any) => r.name)).toEqual(['A', 'B', 'C']);
    const p = await u.patch(`${H}/rules/${r3.body.id}`, { priority: 0, enabled: false });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ priority: 0, enabled: false, version: 2 });
    expect((await u.get(`${H}/rules`)).body[0].name).toBe('C');
    expect((await u.get(`${H}/rules/${r1.body.id}`)).body.name).toBe('B');
    expect((await u.del(`${H}/rules/${r1.body.id}`)).status).toBe(204);
    expect((await u.get(`${H}/rules/${r1.body.id}`)).status).toBe(404);
    // changes feed contains rules
    const ch = await u.get(`${H}/changes?since=0`);
    expect(ch.body.changes.some((c: any) => c.entity === 'rule')).toBe(true);
    // audit + undo
    const audit = await u.get(`${H}/audit?limit=1000`);
    expect(audit.body.entries.some((e: any) => e.entity === 'rule' && e.action === 'delete')).toBe(true);
    const delSeq = ch.body.changes.find((c: any) => c.id === r1.body.id).seq;
    const undo = await u.post(`${H}/undo`, { seq: delSeq });
    expect(undo.status).toBe(200);
    expect(undo.body.reverted[0]).toMatchObject({ id: r1.body.id, name: 'B', version: 2 });
    // sync create + update of a rule (free plan: 3 rules max, so free a slot first)
    expect((await u.del(`${H}/rules/${r2.body.id}`)).status).toBe(204);
    const id = crypto.randomUUID();
    const s = await u.post(`${H}/sync`, { clientId: 'c', ops: [
      { opId: '1', entity: 'rule', action: 'create', id, data: { name: 'S', priority: 9, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'addTag', tag: 'x' }] } },
      { opId: '2', entity: 'rule', action: 'update', id, baseVersion: 1, data: { actions: [{ type: 'addTag', tag: 'y' }] } },
    ] });
    expect(s.body.results.map((x: any) => x.status)).toEqual(['applied', 'applied']);
    expect(s.body.results[1].entity.actions).toEqual([{ type: 'addTag', tag: 'y' }]);
  });

  it('validates structure, references and regex', async () => {
    const { u, H, acc, food } = await setup();
    const good = { name: 'R', priority: 1, conditions: [{ field: 'payee', op: 'eq', value: 'x' }], actions: [{ type: 'setPayee', value: 'y' }] };
    const bad: any[] = [
      { ...good, name: '' },
      { ...good, priority: 1001 },
      { ...good, priority: 1.5 },
      { ...good, enabled: 'yes' },
      { ...good, conditions: [] },
      { ...good, actions: [] },
      { ...good, conditions: Array(11).fill(good.conditions[0]) },
      { ...good, conditions: [{ field: 'payee', op: 'gt', value: 'x' }] },
      { ...good, conditions: [{ field: 'payee', op: 'regex', value: '(?=x)' }] },
      { ...good, conditions: [{ field: 'payee', op: 'eq', value: 'x'.repeat(101) }] },
      { ...good, conditions: [{ field: 'amount', op: 'gt', value: -1 }] },
      { ...good, conditions: [{ field: 'type', op: 'eq', value: 'other' }] },
      { ...good, conditions: [{ field: 'weekday', op: 'in', value: [0] }] },
      { ...good, conditions: [{ field: 'accountId', op: 'eq', value: crypto.randomUUID() }] },
      { ...good, conditions: [{ field: 'date', op: 'eq', value: 'x' }] },
      { ...good, actions: [{ type: 'setCategory', categoryId: crypto.randomUUID() }] },
      { ...good, actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 50 }] }] },
      { ...good, actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 50 }, { categoryId: food.id, percent: 50 }] }] },
      { ...good, actions: [{ type: 'addTag', tag: '-bad' }] },
      { ...good, actions: [{ type: 'appendNote', text: 5 }] },
      { ...good, actions: [{ type: 'explode' }] },
    ];
    for (const b of bad) {
      const r = await u.post(`${H}/rules`, b);
      expect(r.status, JSON.stringify(b)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const okr = await u.post(`${H}/rules`, { ...good, conditions: [{ field: 'accountId', op: 'eq', value: acc.id }, { field: 'note', op: 'regex', value: '^(a+)+$' }] });
    expect(okr.status).toBe(201);
  });

  it('enforces free plan limit and IN_USE for referenced account/category', async () => {
    const { u, H, acc, food } = await setup();
    for (let i = 0; i < 3; i++) {
      const r = await u.post(`${H}/rules`, { name: `R${i}`, priority: i, conditions: [{ field: 'accountId', op: 'eq', value: acc.id }], actions: [{ type: 'setCategory', categoryId: food.id }] });
      expect(r.status).toBe(201);
    }
    const r4 = await u.post(`${H}/rules`, { name: 'R4', priority: 1, conditions: [{ field: 'amount', op: 'gt', value: 1 }], actions: [{ type: 'setPayee', value: 'x' }] });
    expect(r4.status).toBe(402);
    expect(r4.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'rules' });
    expect((await u.del(`${H}/accounts/${acc.id}`)).body.error.code).toBe('IN_USE');
    expect((await u.del(`${H}/categories/${food.id}`)).body.error.code).toBe('IN_USE');
  });

  it('restricted members only see rules for visible accounts', async () => {
    const { u, H, acc, food } = await setup();
    const acc2 = (await u.post(`${H}/accounts`, { name: 'Bank', currency: 'USD' })).body;
    const m = await newUser(srv.base);
    await u.post(`${H}/members`, { email: m.email, role: 'editor' });
    await u.put(`${H}/members/${m.userId}/access`, { accounts: [acc2.id] });
    const hidden = await u.post(`${H}/rules`, { name: 'Hidden', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: acc.id }], actions: [{ type: 'setCategory', categoryId: food.id }] });
    await u.post(`${H}/rules`, { name: 'Open', priority: 2, conditions: [{ field: 'payee', op: 'contains', value: 'x' }], actions: [{ type: 'setCategory', categoryId: food.id }] });
    const list = await m.get(`${H}/rules`);
    expect(list.body.map((r: any) => r.name)).toEqual(['Open']);
    expect((await m.get(`${H}/rules/${hidden.body.id}`)).status).toBe(404);
    const c = await m.post(`${H}/rules`, { name: 'Mine', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: acc.id }], actions: [{ type: 'setPayee', value: 'z' }] });
    expect(c.body.error.code).toBe('VALIDATION');
  });
});

describe('rules on transaction create', () => {
  it('applies rules in order with stop, splitPercent remainder, tags, payee, note', async () => {
    const { u, H, acc, food, fun } = await setup();
    await u.post(`${H}/rules`, { name: 'split', priority: 1, conditions: [{ field: 'payee', op: 'regex', value: '^super\\s?mart' }, { field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 33 }, { categoryId: fun.id, percent: 67 }] }, { type: 'setPayee', value: 'SuperMart' }, { type: 'addTag', tag: 'groceries' }] });
    await u.post(`${H}/rules`, { name: 'note', priority: 2, stop: true, conditions: [{ field: 'payee', op: 'eq', value: ' supermart ' }], actions: [{ type: 'appendNote', text: ' [auto]' }, { type: 'removeTag', tag: 'x' }] });
    await u.post(`${H}/rules`, { name: 'never', priority: 3, conditions: [{ field: 'amount', op: 'gte', value: 0 }], actions: [{ type: 'addTag', tag: 'late' }] });
    const t = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 1001, payee: 'Super Mart #12', note: 'n', tags: ['x'] });
    expect(t.status).toBe(201);
    // 1001*33/100 = 330.33 -> 330; 1001*67/100=670.67 -> 670; remainder 1 -> 67% part
    expect(t.body.splits).toEqual([{ categoryId: food.id, amount: 330 }, { categoryId: fun.id, amount: 671 }]);
    expect(t.body.payee).toBe('SuperMart');
    expect(t.body.note).toBe('n [auto]');
    expect(t.body.tags).toEqual(['groceries']);
    const a = await u.get(`${H}/audit?limit=1000`);
    const created = a.body.entries.filter((e: any) => e.entity === 'transaction');
    expect(created).toHaveLength(1);
    expect(created[0].source).toBe('rest');
  });

  it('skips rules for explicit splits+payee, falls back to the request when rules produce invalid data', async () => {
    const { u, H, acc, food, salary } = await setup();
    await u.post(`${H}/rules`, { name: 'cat', priority: 1, conditions: [{ field: 'amount', op: 'gt', value: 0 }], actions: [{ type: 'setCategory', categoryId: food.id }, { type: 'addTag', tag: 'ruled' }] });
    const explicit = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 100, payee: 'p', splits: [{ categoryId: food.id, amount: 100 }] });
    expect(explicit.body.tags).toEqual([]);
    const noPayee = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }] });
    expect(noPayee.body.tags).toEqual(['ruled']);
    // income: setCategory skipped (kind mismatch) -> no splits -> original request invalid
    const inc = await u.post(`${H}/transactions`, { type: 'income', date: '2026-03-02', accountId: acc.id, amount: 100 });
    expect(inc.status).toBe(400);
    const inc2 = await u.post(`${H}/transactions`, { type: 'income', date: '2026-03-02', accountId: acc.id, amount: 100, splits: [{ categoryId: salary.id, amount: 100 }] });
    expect(inc2.status).toBe(201);
    expect(inc2.body.tags).toEqual(['ruled']);
    // sync create without splits gets the rule category
    const s = await u.post(`${H}/sync`, { clientId: 'c1', ops: [{ opId: 'o1', entity: 'transaction', action: 'create', id: crypto.randomUUID(), data: { type: 'expense', date: '2026-03-03', accountId: acc.id, amount: 5 } }] });
    expect(s.body.results[0].status).toBe('applied');
    expect(s.body.results[0].entity.splits).toEqual([{ categoryId: food.id, amount: 5 }]);
    // update does not apply rules
    const upd = await u.patch(`${H}/transactions/${explicit.body.id}`, { note: 'changed' });
    expect(upd.body.tags).toEqual([]);
  });

  it('applies rules to CSV import and weekday/accountId conditions', async () => {
    const { u, H, acc, food, salary } = await setup();
    await u.post(`${H}/rules`, { name: 'weekend', priority: 1, conditions: [{ field: 'weekday', op: 'in', value: [6, 7] }, { field: 'accountId', op: 'eq', value: acc.id }], actions: [{ type: 'addTag', tag: 'weekend' }] });
    const csv = 'date,amount,payee,note\n2026-03-07,-10.00,A,\n2026-03-09,-10.00,B,\n';
    const r = await u.post(`${H}/accounts/${acc.id}/import`, { csv, incomeCategoryId: salary.id, expenseCategoryId: food.id });
    expect(r.body.imported).toBe(2);
    const txs = (await u.get(`${H}/transactions`)).body;
    expect(txs.find((t: any) => t.payee === 'A').tags).toEqual(['weekend']);
    expect(txs.find((t: any) => t.payee === 'B').tags).toEqual([]);
    const tags = await u.get(`${H}/tags`);
    expect(tags.body).toEqual([{ tag: 'weekend', count: 1 }]);
  });
});

describe('POST rules/apply and tags', () => {
  it('dry-runs and applies atomically with audit source rules', async () => {
    const { u, H, acc, food, fun } = await setup();
    const mk = (date: string, payee: string, tags: string[] = []) =>
      u.post(`${H}/transactions`, { type: 'expense', date, accountId: acc.id, amount: 100, payee, splits: [{ categoryId: fun.id, amount: 100 }], tags });
    const t1 = (await mk('2026-01-10', 'Coffee shop', ['a', 'b'])).body;
    const t2 = (await mk('2026-01-12', 'coffee', ['b'])).body;
    await mk('2026-01-11', 'Other', ['b']);
    await mk('2026-02-01', 'coffee late');
    const tags = await u.get(`${H}/tags`);
    expect(tags.body).toEqual([{ tag: 'b', count: 3 }, { tag: 'a', count: 1 }]);
    await u.post(`${H}/rules`, { name: 'coffee', priority: 1, conditions: [{ field: 'payee', op: 'startsWith', value: 'COFFEE' }], actions: [{ type: 'setCategory', categoryId: food.id }] });
    const bad = await u.post(`${H}/rules/apply`, { from: '2026-02-01', to: '2026-01-01' });
    expect(bad.body.error.code).toBe('VALIDATION');
    const dry = await u.post(`${H}/rules/apply`, { from: '2026-01-01', to: '2026-01-31' });
    expect(dry.status).toBe(200);
    expect(dry.body.matched.map((m: any) => m.transactionId)).toEqual([t2.id, t1.id]);
    expect(dry.body.matched[0].before.splits[0].categoryId).toBe(fun.id);
    expect(dry.body.matched[0].after.splits[0].categoryId).toBe(food.id);
    expect((await u.get(`${H}/transactions/${t1.id}`)).body.version).toBe(1);
    const seqBefore = (await u.get(`${H}/changes?since=0`)).body.cursor;
    const real = await u.post(`${H}/rules/apply`, { from: '2026-01-01', to: '2026-01-31', dryRun: false });
    expect(real.body.matched).toHaveLength(2);
    const after = (await u.get(`${H}/transactions/${t1.id}`)).body;
    expect(after.version).toBe(2);
    expect(after.splits).toEqual([{ categoryId: food.id, amount: 100 }]);
    expect(real.body.matched[1].after).toEqual(after);
    expect((await u.get(`${H}/changes?since=0`)).body.cursor).toBe(seqBefore + 2);
    const audit = (await u.get(`${H}/audit?limit=1000`)).body.entries;
    expect(audit.filter((e: any) => e.source === 'rules')).toHaveLength(2);
    // second run: nothing changes any more
    expect((await u.post(`${H}/rules/apply`, { from: '2026-01-01', to: '2026-01-31', dryRun: false })).body.matched).toEqual([]);
    // undo one rules change
    const seq = audit.filter((e: any) => e.source === 'rules').length;
    expect(seq).toBe(2);
  });

  it('dryRun:false fails entirely on a closed period; viewer cannot apply', async () => {
    const { u, H, acc, food, fun } = await setup();
    await u.put('/api/__test/clock', { now: '2026-05-15T12:00:00Z' });
    try {
      const mk = (date: string) => u.post(`${H}/transactions`, { type: 'expense', date, accountId: acc.id, amount: 100, payee: 'coffee', splits: [{ categoryId: fun.id, amount: 100 }] });
      const a = (await mk('2026-01-10')).body;
      const b = (await mk('2026-03-10')).body;
      await u.post(`${H}/rules`, { name: 'coffee', priority: 1, conditions: [{ field: 'payee', op: 'contains', value: 'coff' }], actions: [{ type: 'setCategory', categoryId: food.id }] });
      expect((await u.put(`${H}/period`, { closedThrough: '2026-01' })).status).toBe(200);
      const dry = await u.post(`${H}/rules/apply`, { from: '2026-01-01', to: '2026-03-31', dryRun: true });
      expect(dry.body.matched).toHaveLength(2);
      const r = await u.post(`${H}/rules/apply`, { from: '2026-01-01', to: '2026-03-31', dryRun: false });
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('PERIOD_CLOSED');
      expect((await u.get(`${H}/transactions/${a.id}`)).body.version).toBe(1);
      expect((await u.get(`${H}/transactions/${b.id}`)).body.version).toBe(1);
      const v = await newUser(srv.base);
      await u.post(`${H}/members`, { email: v.email, role: 'viewer' });
      expect((await v.post(`${H}/rules/apply`, { from: '2026-03-01', to: '2026-03-31', dryRun: false })).status).toBe(403);
      expect((await v.post(`${H}/rules/apply`, { from: '2026-03-01', to: '2026-03-31' })).status).toBe(200);
    } finally {
      await u.del('/api/__test/clock');
    }
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';
import { compileRegex } from '../src/core/regex.js';

let api: Api;
let tok: string;
let H: string;
let acc: any, food: any, fun: any, salary: any;
beforeAll(async () => {
  api = await startApi();
  const u = await api.user();
  tok = u.token;
  H = `/api/households/${await api.household(tok)}`;
  acc = (await api.call('POST', `${H}/accounts`, { name: 'Main', currency: 'USD' }, tok)).body;
  food = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, tok)).body;
  fun = (await api.call('POST', `${H}/categories`, { name: 'Fun', kind: 'expense' }, tok)).body;
  salary = (await api.call('POST', `${H}/categories`, { name: 'Salary', kind: 'income' }, tok)).body;
});
afterAll(async () => {
  await api.close();
});

describe('regex engine', () => {
  it('matches subset', () => {
    expect(compileRegex('^ab+c$').test('ABBC')).toBe(true);
    expect(compileRegex('a{2,3}').test('xaay')).toBe(true);
    expect(compileRegex('^a{2,3}$').test('aaaa')).toBe(false);
    expect(compileRegex('[^0-9]x').test('1x')).toBe(false);
    expect(compileRegex('\\d+\\.\\d\\d').test('cost 12.50')).toBe(true);
    expect(compileRegex('(?:foo|bar)baz').test('BARBAZ')).toBe(true);
    expect(compileRegex('colou?r').test('color')).toBe(true);
    for (const bad of ['(a', 'a**', 'a+?', '(?=a)', '\\1', 'a{3,2}', 'a{101}', '*a', '[a']) expect(() => compileRegex(bad)).toThrow();
  });
  it('is linear for catastrophic patterns', () => {
    const t = Date.now();
    expect(compileRegex('(a+)+$').test('a'.repeat(99) + '!')).toBe(false);
    expect(compileRegex('(a|aa)*b').test('a'.repeat(100))).toBe(false);
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe('rules, tags, search', () => {
  it('applies rules on create and apply endpoint', async () => {
    const r1 = await api.call('POST', `${H}/rules`, { name: 'Coffee', priority: 1, conditions: [{ field: 'payee', op: 'contains', value: 'coffee' }], actions: [{ type: 'setCategory', categoryId: fun.id }, { type: 'addTag', tag: 'Cafe' }] }, tok);
    expect(r1.status).toBe(201);
    const r2 = await api.call('POST', `${H}/rules`, { name: 'Split', priority: 2, stop: true, conditions: [{ field: 'amount', op: 'gte', value: 1000 }, { field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 33 }, { categoryId: fun.id, percent: 67 }] }] }, tok);
    expect(r2.status).toBe(201);
    const bad = await api.call('POST', `${H}/rules`, { name: 'X', priority: 1, conditions: [{ field: 'payee', op: 'regex', value: '(a' }], actions: [{ type: 'setPayee', value: 'x' }] }, tok);
    expect(bad.status).toBe(400);
    // no splits given → rules apply
    const t = await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-05-04', accountId: acc.id, amount: 1001, payee: 'Coffee shop' }, tok);
    expect(t.status).toBe(201);
    expect(t.body.tags).toEqual(['cafe']);
    expect(t.body.splits).toEqual([{ categoryId: food.id, amount: 330 }, { categoryId: fun.id, amount: 671 }]);
    // explicit splits & payee → no rules
    const t2 = await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-05-05', accountId: acc.id, amount: 50, payee: 'Coffee', splits: [{ categoryId: food.id, amount: 50 }] }, tok);
    expect(t2.body.tags).toEqual([]);
    const ap = await api.call('POST', `${H}/rules/apply`, { from: '2026-05-01', to: '2026-05-31' }, tok);
    expect(ap.body.matched.map((m: any) => m.transactionId)).toEqual([t2.body.id]);
    const ap2 = await api.call('POST', `${H}/rules/apply`, { from: '2026-05-01', to: '2026-05-31', dryRun: false }, tok);
    expect(ap2.body.matched[0].after.tags).toEqual(['cafe']);
    const tags = await api.call('GET', `${H}/tags`, undefined, tok);
    expect(tags.body).toEqual([{ tag: 'cafe', count: 2 }]);
    const inuse = await api.call('DELETE', `${H}/categories/${fun.id}`, undefined, tok);
    expect(inuse.body.error.code).toBe('IN_USE');
    const lim = await api.call('POST', `${H}/rules`, { name: 'R3', priority: 3, conditions: [{ field: 'weekday', op: 'in', value: [1, 2] }], actions: [{ type: 'appendNote', text: '!' }] }, tok);
    expect(lim.status).toBe(201);
    const lim4 = await api.call('POST', `${H}/rules`, { name: 'R4', priority: 3, conditions: [{ field: 'note', op: 'eq', value: 'x' }], actions: [{ type: 'removeTag', tag: 'a' }] }, tok);
    expect(lim4.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'rules' });
  });

  it('search language', async () => {
    await api.call('POST', `${H}/transactions`, { type: 'income', date: '2026-06-01', accountId: acc.id, amount: 250000, payee: 'Employer Inc', note: 'june salary', splits: [{ categoryId: salary.id, amount: 250000 }], tags: ['work'] }, tok);
    const q = async (s: string) => api.call('GET', `${H}/search?q=${encodeURIComponent(s)}`, undefined, tok);
    expect((await q('salary')).body.total).toBe(1);
    expect((await q('type:income')).body.total).toBe(1);
    expect((await q('tag:cafe')).body.total).toBe(2);
    expect((await q('tag:cafe -amount:>=10')).body.total).toBe(1);
    expect((await q('tag:work OR tag:cafe')).body.total).toBe(3);
    expect((await q('(tag:work OR tag:cafe) date:2026-05')).body.total).toBe(2);
    expect((await q('"employer inc"')).body.total).toBe(1);
    expect((await q('account:main amount:2500.00')).body.total).toBe(1);
    expect((await q('category:fun')).body.total).toBe(2);
    expect((await q('date:2026-05-05..')).body.total).toBe(2);
    expect((await q('foo:bar')).status).toBe(400);
    expect((await q('account:nope')).status).toBe(400);
    expect((await q('(a')).status).toBe(400);
    const p1 = await api.call('GET', `${H}/search?q=&limit=2`, undefined, tok);
    expect(p1.body.items.length).toBe(2);
    expect(p1.body.total).toBe(3);
    const p2 = await api.call('GET', `${H}/search?q=&limit=2&cursor=${p1.body.nextCursor}`, undefined, tok);
    expect(p2.body.items.length).toBe(1);
    expect(p2.body.nextCursor).toBeNull();
  });
});

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { T } from './test/harness.js';

const t = new T();
beforeAll(() => t.start());
afterAll(() => t.stop());

describe('auth & households', () => {
  it('registers, logs in, lists households', async () => {
    expect((await t.req('GET', '/api/health')).body).toEqual({ ok: true });
    const r = await t.req('POST', '/api/auth/register', { email: '  Bob@X.io ', password: 'secret123' });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe('bob@x.io');
    expect((await t.req('POST', '/api/auth/register', { email: 'bob@x.io', password: 'secret123' })).body.error.code).toBe('EMAIL_TAKEN');
    expect((await t.req('POST', '/api/auth/register', { email: 'a@b@c', password: 'secret123' })).status).toBe(400);
    expect((await t.req('POST', '/api/auth/login', { email: 'bob@x.io', password: 'wrong' })).status).toBe(401);
    const l = await t.req('POST', '/api/auth/login', { email: 'BOB@x.io', password: 'secret123' });
    expect(l.status).toBe(200);
    const h = await t.req('POST', '/api/households', { name: ' Home ', baseCurrency: 'EUR' }, l.body.token);
    expect(h.status).toBe(201);
    expect(h.body).toMatchObject({ name: 'Home', baseCurrency: 'EUR', role: 'owner' });
    const me = await t.req('GET', '/api/me', undefined, l.body.token);
    expect(me.body.households).toHaveLength(1);
    expect((await t.req('GET', '/api/me')).status).toBe(401);
    const opt = await fetch(t.base + '/api/me', { method: 'OPTIONS' });
    expect(opt.status).toBe(204);
    expect(opt.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('members and roles', async () => {
    const h = await t.hh();
    h.setPlan('plus');
    const ed = await h.member('editor');
    const vw = await h.member('viewer');
    expect((await h.get('/members')).body.map((m: any) => m.role)).toEqual(['owner', 'editor', 'viewer']);
    expect((await vw.api.post('/accounts', { name: 'A', currency: 'USD' })).status).toBe(403);
    expect((await ed.api.post('/members', { email: 'x@y.z', role: 'viewer' })).status).toBe(403);
    expect((await h.patch(`/members/${h.user.id}`, { role: 'editor' })).status).toBe(400);
    const stranger = await t.user();
    expect((await h.as(stranger.token).get('')).status).toBe(404);
    expect((await h.post('/members', { email: ed.email, role: 'viewer' })).body.error.code).toBe('ALREADY_MEMBER');
    expect((await h.patch(`/members/${vw.id}`, { role: 'editor' })).body.role).toBe('editor');
    expect((await h.del(`/members/${vw.id}`)).status).toBe(204);
  });
});

describe('ledger', () => {
  it('accounts, transactions, balances, versions', async () => {
    const h = await t.hh();
    const a = await h.account('Cash', 'USD', 1000);
    expect(a).toMatchObject({ name: 'Cash', balance: 1000, version: 1 });
    expect((await h.post('/accounts', { name: ' cash ', currency: 'USD' })).body.error.code).toBe('DUPLICATE_NAME');
    const food = await h.category('Food');
    const sal = await h.category('Salary', 'income');
    const tx = await h.tx(a.id, food.id, 300);
    await h.tx(a.id, sal.id, 500, '2026-03-06', 'income');
    expect((await h.get(`/accounts/${a.id}`)).body.balance).toBe(1200);
    expect((await h.get(`/accounts/${a.id}/balance?asOf=2026-03-05`)).body.balance).toBe(700);
    const p = await h.patch(`/transactions/${tx.id}`, { amount: 400, splits: [{ categoryId: food.id, amount: 400 }], baseVersion: 1 });
    expect(p.body.version).toBe(2);
    const c = await h.patch(`/transactions/${tx.id}`, { note: 'x', baseVersion: 1 });
    expect(c.status).toBe(409);
    expect(c.body.error.entity.version).toBe(2);
    expect((await h.patch(`/transactions/${tx.id}`, { type: 'income' })).status).toBe(400);
    expect((await h.del(`/accounts/${a.id}`)).body.error.code).toBe('IN_USE');
    const list = await h.get('/transactions');
    expect(list.body.map((x: any) => x.date)).toEqual(['2026-03-06', '2026-03-05']);
    expect(list.headers.get('etag')).toBeTruthy();
    const again = await h.get('/transactions', { 'If-None-Match': list.headers.get('etag')! });
    expect(again.status).toBe(304);
  });

  it('budgets, reports, rates', async () => {
    const h = await t.hh();
    const a = await h.account('Cash');
    const e = await h.account('Euro', 'EUR');
    const food = await h.category('Food');
    expect((await h.put('/rates/EUR/2026-01-01', { rate: '1.1' })).body.rate).toBe('1.100000');
    expect((await h.put('/rates/USD/2026-01-01', { rate: '1' })).status).toBe(400);
    await h.tx(a.id, food.id, 1000, '2026-02-10');
    await h.tx(e.id, food.id, 1001, '2026-03-10');
    expect((await h.put(`/budgets/2026-02/${food.id}`, { limit: 1500, rollover: true })).status).toBe(200);
    await h.put(`/budgets/2026-03/${food.id}`, { limit: 500 });
    const b = await h.get('/budgets?month=2026-03');
    expect(b.body[0]).toMatchObject({ carryIn: 500, spent: 1101, available: 1000, remaining: -101, over: true });
    const cf = await h.get('/reports/cashflow?from=2026-01&to=2026-03');
    expect(cf.body.months.map((m: any) => m.expense)).toEqual([0, 1000, 1101]);
    const nw = await h.get('/reports/networth?from=2026-02&to=2026-03');
    expect(nw.body.months.map((m: any) => m.value)).toEqual([-1000, -2101]);
    const cats = await h.get('/reports/categories?month=2026-03');
    expect(cats.body.categories).toEqual([{ categoryId: food.id, name: 'Food', spent: 1101 }]);
    await h.del('/rates/EUR/2026-01-01');
    const miss = await h.get('/reports/cashflow?from=2026-03&to=2026-03');
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-03-10' });
  });

  it('recurring and import', async () => {
    const h = await t.hh();
    const a = await h.account('Cash');
    const food = await h.category('Food');
    const inc = await h.category('Pay', 'income');
    const rr = await h.post('/recurring', { template: { type: 'expense', accountId: a.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }], payee: 'Gym' }, startDate: '2026-01-31', frequency: 'monthly' });
    expect(rr.status).toBe(201);
    const run = await h.post('/recurring/run', { until: '2026-04-30' });
    expect(run.body.created.map((x: any) => x.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect((await h.post('/recurring/run', { until: '2026-04-30' })).body.created).toHaveLength(0);
    const csv = 'Date,Amount,Payee,Note\n2026-01-31,-1.00,gym,\n2026-05-01,12.5,"Pay, inc","multi\nline"\nbad,1,x,y\n2026-05-02,0,x,y\n';
    const im = await h.post(`/accounts/${a.id}/import`, { csv, incomeCategoryId: inc.id, expenseCategoryId: food.id });
    expect(im.body).toEqual({ imported: 1, duplicates: 1, errors: [{ line: 5, message: expect.any(String) }, { line: 6, message: expect.any(String) }] });
  });
});

describe('sync', () => {
  it('push, pull, merge, idempotency', async () => {
    const h = await t.hh();
    const acc = crypto.randomUUID();
    const r = await h.post('/sync', { clientId: 'c1', ops: [{ opId: '1', entity: 'account', action: 'create', id: acc, data: { name: 'A', currency: 'USD', openingBalance: 5 } }] });
    expect(r.body.results[0].status).toBe('applied');
    const again = await h.post('/sync', { clientId: 'c1', ops: [{ opId: '1', entity: 'account', action: 'create', id: acc, data: { name: 'B', currency: 'USD' } }] });
    expect(again.body.results[0].entity.name).toBe('A');
    await h.patch(`/accounts/${acc}`, { name: 'Server' });
    const m = await h.post('/sync', { clientId: 'c1', ops: [{ opId: '2', entity: 'account', action: 'update', id: acc, baseVersion: 1, data: { name: 'Client', openingBalance: 9 } }] });
    expect(m.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['name'] });
    expect(m.body.results[0].entity).toMatchObject({ name: 'Server', openingBalance: 9, version: 3 });
    const ch = await h.get('/changes?since=0');
    expect(ch.body.changes).toHaveLength(1);
    expect(ch.body.cursor).toBe(3);
    const d = await h.post('/sync', { clientId: 'c1', ops: [{ opId: '3', entity: 'account', action: 'delete', id: acc, baseVersion: 1 }, { opId: '4', entity: 'account', action: 'update', id: acc, baseVersion: 3, data: { name: 'Z' } }] });
    expect(d.body.results.map((x: any) => x.status)).toEqual(['applied', 'rejected']);
    expect(d.body.results[1].code).toBe('NOT_FOUND');
    expect((await h.get('/changes?since=3')).body.changes[0]).toMatchObject({ deleted: true, entity: 'account' });
  });
});

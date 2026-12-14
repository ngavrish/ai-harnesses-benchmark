// Скрытые контрактные тесты API (SPEC.md + SERVER.md). Черный ящик по HTTP.
import { describe, it, expect } from 'vitest';
import { req, user, hh, ok, err, uuid, uniq } from './h';

describe('auth', () => {
  it('A01 register/login/me', async () => {
    const email = `  ${uniq().toUpperCase()}@Test.Dev `;
    const r = ok(await req(null, 'POST', '/api/auth/register', { email, password: 'password123' }), 201);
    expect(r.user.email).toBe(email.trim().toLowerCase());
    expect(typeof r.token).toBe('string');
    const l = ok(await req(null, 'POST', '/api/auth/login', { email: email.trim().toLowerCase(), password: 'password123' }));
    const me = ok(await req(l.token, 'GET', '/api/me'));
    expect(me.user).toEqual({ id: r.user.id, email: email.trim().toLowerCase() });
    expect(me.households).toEqual([]);
  });
  it('A02 register validation and EMAIL_TAKEN', async () => {
    err(await req(null, 'POST', '/api/auth/register', { email: 'no-at.dev', password: 'password123' }), 400, 'VALIDATION');
    err(await req(null, 'POST', '/api/auth/register', { email: 'a@@b.dev', password: 'password123' }), 400, 'VALIDATION');
    err(await req(null, 'POST', '/api/auth/register', { email: '@b.dev', password: 'password123' }), 400, 'VALIDATION');
    err(await req(null, 'POST', '/api/auth/register', { email: `${uniq()}@x.dev`, password: 'short' }), 400, 'VALIDATION');
    const u = await user();
    err(await req(null, 'POST', '/api/auth/register', { email: u.email.toUpperCase(), password: 'password123' }), 409, 'EMAIL_TAKEN');
  });
  it('A03 login wrong password and missing token', async () => {
    const u = await user();
    err(await req(null, 'POST', '/api/auth/login', { email: u.email, password: 'wrongpass1' }), 401, 'UNAUTHORIZED');
    err(await req(null, 'POST', '/api/auth/login', { email: `nobody${uniq()}@x.dev`, password: 'password123' }), 401, 'UNAUTHORIZED');
    err(await req(null, 'GET', '/api/me'), 401, 'UNAUTHORIZED');
    err(await req('garbage.token.here', 'GET', '/api/me'), 401, 'UNAUTHORIZED');
    expect((await req(null, 'GET', '/api/health')).body).toEqual({ ok: true });
  });
  it('A04 invalid JSON body', async () => {
    err(await req(null, 'POST', '/api/auth/register', undefined, '{bad json'), 400, 'VALIDATION');
  });
  it('A05 CORS preflight', async () => {
    const BASE = process.env.BASE || 'http://127.0.0.1:8080';
    const r = await fetch(BASE + '/api/me', { method: 'OPTIONS', headers: { Origin: 'http://example.test:5173', 'Access-Control-Request-Method': 'PATCH', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    expect([200, 204]).toContain(r.status);
    expect(r.headers.get('access-control-allow-origin')).toMatch(/^(\*|http:\/\/example\.test:5173)$/);
    expect((r.headers.get('access-control-allow-headers') || '').toLowerCase()).toContain('authorization');
  });
});

describe('households and members', () => {
  it('A10 create household, me lists it with role', async () => {
    const { u, h } = await hh('EUR');
    expect(h).toMatchObject({ name: 'Home', baseCurrency: 'EUR', role: 'owner' });
    const me = ok(await req(u.token, 'GET', '/api/me'));
    expect(me.households.length).toBe(1); expect(me.households[0]).toMatchObject({ id: h.id, name: 'Home', baseCurrency: 'EUR', role: 'owner', timezone: 'UTC' });
  });
  it('A11 household validation', async () => {
    const u = await user();
    err(await req(u.token, 'POST', '/api/households', { name: '  ', baseCurrency: 'USD' }), 400, 'VALIDATION');
    err(await req(u.token, 'POST', '/api/households', { name: 'x'.repeat(51), baseCurrency: 'USD' }), 400, 'VALIDATION');
    err(await req(u.token, 'POST', '/api/households', { name: 'Ok', baseCurrency: 'usd' }), 400, 'VALIDATION');
    const h = ok(await req(u.token, 'POST', '/api/households', { name: '  Trim me ', baseCurrency: 'USD' }), 201);
    expect(h.name).toBe('Trim me');
  });
  it('A12 outsider gets NOT_FOUND', async () => {
    const { H } = await hh();
    const o = await user();
    err(await req(o.token, 'GET', H), 404, 'NOT_FOUND');
    err(await req(o.token, 'GET', H + '/accounts'), 404, 'NOT_FOUND');
    err(await req(o.token, 'POST', H + '/accounts', { name: 'X', currency: 'USD' }), 404, 'NOT_FOUND');
    err(await req(o.token, 'GET', `/api/households/${uuid()}`), 404, 'NOT_FOUND');
  });
  it('A13 members: add, list, roles, viewer read-only', async () => {
    const { H, c, acc, u } = await hh();
    const e = await user(); const v = await user();
    expect(ok(await c('POST', '/members', { email: e.email, role: 'editor' }), 201)).toEqual({ userId: e.id, email: e.email, role: 'editor' });
    ok(await c('POST', '/members', { email: v.email.toUpperCase(), role: 'viewer' }), 201);
    const m = ok(await c('GET', '/members'));
    expect(m.map((x: any) => x.role)).toEqual(['owner', 'editor', 'viewer']);
    expect(m[0].userId).toBe(u.id);
    const a = await acc('Cash');
    // editor пишет, viewer читает
    ok(await req(e.token, 'POST', H + '/accounts', { name: 'Card', currency: 'USD' }), 201);
    expect(ok(await req(v.token, 'GET', H + '/accounts')).length).toBe(2);
    err(await req(v.token, 'POST', H + '/accounts', { name: 'V', currency: 'USD' }), 403, 'FORBIDDEN');
    err(await req(v.token, 'DELETE', H + `/accounts/${a.id}`), 403, 'FORBIDDEN');
    expect(ok(await req(v.token, 'GET', H)).role).toBe('viewer');
    // управление участниками — только владелец
    err(await req(e.token, 'POST', H + '/members', { email: (await user()).email, role: 'viewer' }), 403, 'FORBIDDEN');
    err(await req(e.token, 'DELETE', H + `/members/${v.id}`), 403, 'FORBIDDEN');
  });
  it('A14 members: errors and owner protection', async () => {
    const { c, u } = await hh();
    const e = await user();
    err(await c('POST', '/members', { email: `none${uniq()}@x.dev`, role: 'editor' }), 404, 'NOT_FOUND');
    err(await c('POST', '/members', { email: e.email, role: 'owner' }), 400, 'VALIDATION');
    err(await c('POST', '/members', { email: e.email, role: 'admin' }), 400, 'VALIDATION');
    ok(await c('POST', '/members', { email: e.email, role: 'viewer' }), 201);
    err(await c('POST', '/members', { email: e.email, role: 'editor' }), 409, 'ALREADY_MEMBER');
    err(await c('POST', '/members', { email: u.email, role: 'editor' }), 409, 'ALREADY_MEMBER');
    expect(ok(await c('PATCH', `/members/${e.id}`, { role: 'editor' })).role).toBe('editor');
    err(await c('PATCH', `/members/${u.id}`, { role: 'editor' }), 400, 'VALIDATION');
    err(await c('PATCH', `/members/${e.id}`, { role: 'owner' }), 400, 'VALIDATION');
    err(await c('DELETE', `/members/${u.id}`), 400, 'VALIDATION');
    expect((await c('DELETE', `/members/${e.id}`)).status).toBe(204);
    expect(ok(await c('GET', '/members')).length).toBe(1);
  });
  it('A15 removed member loses access', async () => {
    const { H, c } = await hh();
    const e = await user();
    ok(await c('POST', '/members', { email: e.email, role: 'editor' }), 201);
    ok(await req(e.token, 'GET', H + '/accounts'));
    expect((await c('DELETE', `/members/${e.id}`)).status).toBe(204);
    err(await req(e.token, 'GET', H + '/accounts'), 404, 'NOT_FOUND');
    expect(ok(await req(e.token, 'GET', '/api/me')).households).toEqual([]);
  });
});

describe('accounts and categories', () => {
  it('A20 account create/get/list/balance fields', async () => {
    const { c, acc } = await hh();
    const a = await acc('  Cash ', 'USD', -1050);
    expect(a).toMatchObject({ name: 'Cash', currency: 'USD', openingBalance: -1050, version: 1, balance: -1050 });
    expect(a.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    await acc('Bank', 'EUR');
    const l = ok(await c('GET', '/accounts'));
    expect(l.map((x: any) => x.name)).toEqual(['Cash', 'Bank']);
    expect(ok(await c('GET', `/accounts/${a.id}`)).name).toBe('Cash');
    err(await c('GET', `/accounts/${uuid()}`), 404, 'NOT_FOUND');
  });
  it('A21 account validation', async () => {
    const { c } = await hh();
    err(await c('POST', '/accounts', { name: '', currency: 'USD' }), 400, 'VALIDATION');
    err(await c('POST', '/accounts', { name: 'x'.repeat(51), currency: 'USD' }), 400, 'VALIDATION');
    err(await c('POST', '/accounts', { name: 'A', currency: 'US' }), 400, 'VALIDATION');
    err(await c('POST', '/accounts', { name: 'A', currency: 'USD', openingBalance: 1.5 }), 400, 'VALIDATION');
    err(await c('POST', '/accounts', { name: 'A', currency: 'USD', openingBalance: '100' }), 400, 'VALIDATION');
    err(await c('POST', '/accounts', { currency: 'USD' }), 400, 'VALIDATION');
    err(await c('POST', '/accounts', { name: 'A', currency: 'USD', id: 'not-a-uuid' }), 400, 'VALIDATION');
    expect(ok(await c('POST', '/accounts', { name: 'x'.repeat(50), currency: 'USD' }), 201).name.length).toBe(50);
  });
  it('A22 duplicate account name and client id', async () => {
    const { c, acc } = await hh();
    await acc('Cash');
    err(await c('POST', '/accounts', { name: ' cASH ', currency: 'EUR' }), 409, 'DUPLICATE_NAME');
    const id = uuid();
    expect(ok(await c('POST', '/accounts', { id, name: 'Mine', currency: 'USD' }), 201).id).toBe(id);
    err(await c('POST', '/accounts', { id, name: 'Other', currency: 'USD' }), 409, 'ID_TAKEN');
    expect((await c('DELETE', `/accounts/${id}`)).status).toBe(204);
    err(await c('POST', '/accounts', { id, name: 'Again', currency: 'USD' }), 409, 'ID_TAKEN');
  });
  it('A23 account patch, version, currency immutable', async () => {
    const { c, acc } = await hh();
    const a = await acc('Cash'); await acc('Bank');
    const p = ok(await c('PATCH', `/accounts/${a.id}`, { name: 'Wallet', openingBalance: 500 }));
    expect(p).toMatchObject({ name: 'Wallet', openingBalance: 500, version: 2, balance: 500 });
    err(await c('PATCH', `/accounts/${a.id}`, { currency: 'EUR' }), 400, 'VALIDATION');
    err(await c('PATCH', `/accounts/${a.id}`, { name: 'bank' }), 409, 'DUPLICATE_NAME');
    ok(await c('PATCH', `/accounts/${a.id}`, { name: 'WALLET' })); // своё имя в другом регистре — можно
  });
  it('A24 category create/dup/validation/patch', async () => {
    const { c, cat } = await hh();
    const f = await cat('Food');
    expect(f).toMatchObject({ name: 'Food', kind: 'expense', version: 1 });
    await cat('food', 'income'); // другой kind — можно
    err(await c('POST', '/categories', { name: 'FOOD ', kind: 'expense' }), 409, 'DUPLICATE_NAME');
    err(await c('POST', '/categories', { name: 'X', kind: 'other' }), 400, 'VALIDATION');
    err(await c('POST', '/categories', { name: ' ', kind: 'income' }), 400, 'VALIDATION');
    err(await c('PATCH', `/categories/${f.id}`, { kind: 'income' }), 400, 'VALIDATION');
    expect(ok(await c('PATCH', `/categories/${f.id}`, { name: 'Groceries' }))).toMatchObject({ name: 'Groceries', version: 2 });
    expect(ok(await c('GET', '/categories')).map((x: any) => x.name)).toEqual(['Groceries', 'food']);
  });
  it('A25 delete account/category IN_USE and cascade budgets', async () => {
    const { c, acc, cat, exp } = await hh();
    const a = await acc('Cash'); const b = await acc('Empty');
    const f = await cat('Food'); const g = await cat('Gym');
    const t = await exp(a.id, f.id, 100, '2026-01-05');
    err(await c('DELETE', `/accounts/${a.id}`), 409, 'IN_USE');
    err(await c('DELETE', `/categories/${f.id}`), 409, 'IN_USE');
    expect((await c('DELETE', `/accounts/${b.id}`)).status).toBe(204);
    ok(await c('PUT', `/budgets/2026-01/${g.id}`, { limit: 1000, rollover: false }));
    expect((await c('DELETE', `/categories/${g.id}`)).status).toBe(204);
    expect(ok(await c('GET', '/budgets?month=2026-01'))).toEqual([]);
    expect((await c('DELETE', `/transactions/${t.id}`)).status).toBe(204);
    expect((await c('DELETE', `/accounts/${a.id}`)).status).toBe(204);
    err(await c('DELETE', `/accounts/${a.id}`), 404, 'NOT_FOUND');
  });
  it('A26 recurring rule blocks account/category delete', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('Cash'); const f = await cat('Gym');
    ok(await c('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 100, splits: [{ categoryId: f.id, amount: 100 }] }, startDate: '2026-01-01', frequency: 'monthly' }), 201);
    err(await c('DELETE', `/accounts/${a.id}`), 409, 'IN_USE');
    err(await c('DELETE', `/categories/${f.id}`), 409, 'IN_USE');
  });
});

describe('transactions', () => {
  it('A30 create expense with splits, defaults', async () => {
    const { acc, cat, tx } = await hh();
    const a = await acc('Cash'); const f = await cat('Food'); const h = await cat('Home');
    const t = await tx({ type: 'expense', accountId: a.id, amount: 1500, date: '2026-03-05', splits: [{ categoryId: f.id, amount: 1000 }, { categoryId: h.id, amount: 500 }] });
    expect(t).toMatchObject({ type: 'expense', amount: 1500, date: '2026-03-05', toAccountId: null, toAmount: null, payee: '', note: '', recurringId: null, version: 1 });
    expect(t.splits).toEqual([{ categoryId: f.id, amount: 1000 }, { categoryId: h.id, amount: 500 }]);
  });
  it('A31 split validation', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('Cash'); const f = await cat('Food'); const s = await cat('Salary', 'income');
    const base = { type: 'expense', accountId: a.id, amount: 1000, date: '2026-03-05' };
    for (const splits of [
      [], [{ categoryId: f.id, amount: 900 }], [{ categoryId: f.id, amount: 1100 }],
      [{ categoryId: f.id, amount: 500 }, { categoryId: f.id, amount: 500 }],
      [{ categoryId: f.id, amount: 1000 }, { categoryId: s.id, amount: 0 }],
      [{ categoryId: s.id, amount: 1000 }],
      Array.from({ length: 21 }, () => ({ categoryId: f.id, amount: 1 })),
    ]) err(await c('POST', '/transactions', { ...base, splits }), 400, 'VALIDATION');
    err(await c('POST', '/transactions', { ...base, splits: [{ categoryId: uuid(), amount: 1000 }] }), 404, 'NOT_FOUND');
  });
  it('A32 field validation, format before NOT_FOUND', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('Cash'); const f = await cat('Food');
    const ok1 = { type: 'expense', accountId: a.id, amount: 1000, date: '2026-03-05', splits: [{ categoryId: f.id, amount: 1000 }] };
    for (const patch of [{ amount: 0 }, { amount: -5 }, { amount: 10.5 }, { date: '2026-02-30' }, { date: '2026-3-5' }, { date: '05.03.2026' },
      { type: 'refund' }, { payee: 'p'.repeat(101) }, { note: 'n'.repeat(201) }, { toAccountId: a.id }])
      err(await c('POST', '/transactions', { ...ok1, ...patch }), 400, 'VALIDATION');
    // ошибка формата при несуществующем счёте — всё равно VALIDATION
    err(await c('POST', '/transactions', { ...ok1, accountId: uuid(), date: '2026-13-01' }), 400, 'VALIDATION');
    err(await c('POST', '/transactions', { ...ok1, accountId: uuid() }), 404, 'NOT_FOUND');
    expect(ok(await c('POST', '/transactions', { ...ok1, date: '2024-02-29', payee: 'p'.repeat(100), note: 'n'.repeat(200) }), 201).date).toBe('2024-02-29');
  });
  it('A33 transfers same and cross currency', async () => {
    const { c, acc, bal, tx } = await hh();
    const a = await acc('A', 'USD', 10000); const b = await acc('B', 'USD'); const e = await acc('E', 'EUR');
    const t = await tx({ type: 'transfer', accountId: a.id, toAccountId: b.id, amount: 2500, date: '2026-01-10' });
    expect(t).toMatchObject({ toAmount: 2500, splits: [] });
    err(await c('POST', '/transactions', { type: 'transfer', accountId: a.id, toAccountId: b.id, amount: 100, toAmount: 90, date: '2026-01-10' }), 400, 'VALIDATION');
    err(await c('POST', '/transactions', { type: 'transfer', accountId: a.id, toAccountId: a.id, amount: 100, date: '2026-01-10' }), 400, 'VALIDATION');
    err(await c('POST', '/transactions', { type: 'transfer', accountId: a.id, amount: 100, date: '2026-01-10' }), 400, 'VALIDATION');
    err(await c('POST', '/transactions', { type: 'transfer', accountId: a.id, toAccountId: e.id, amount: 100, date: '2026-01-10' }), 400, 'VALIDATION');
    const f = (await c('POST', '/categories', { name: 'F', kind: 'expense' })).body;
    err(await c('POST', '/transactions', { type: 'transfer', accountId: a.id, toAccountId: b.id, amount: 100, date: '2026-01-10', splits: [{ categoryId: f.id, amount: 100 }] }), 400, 'VALIDATION');
    await tx({ type: 'transfer', accountId: a.id, toAccountId: e.id, amount: 1000, toAmount: 920, date: '2026-01-11' });
    expect(await bal(a.id)).toBe(10000 - 2500 - 1000);
    expect(await bal(b.id)).toBe(2500);
    expect(await bal(e.id)).toBe(920);
  });
  it('A34 balance with asOf', async () => {
    const { acc, cat, bal, exp, inc } = await hh();
    const a = await acc('Cash', 'USD', 1000); const f = await cat('Food'); const s = await cat('Salary', 'income');
    await inc(a.id, s.id, 5000, '2026-01-01'); await exp(a.id, f.id, 700, '2026-01-15'); await exp(a.id, f.id, 300, '2026-02-01');
    expect(await bal(a.id)).toBe(5000);
    expect(await bal(a.id, '2026-01-15')).toBe(5300);
    expect(await bal(a.id, '2025-12-31')).toBe(1000);
  });
  it('A35 list order and filters', async () => {
    const { c, acc, cat, exp, tx } = await hh();
    const a = await acc('A'); const b = await acc('B'); const f = await cat('Food'); const g = await cat('Gym');
    const t1 = await exp(a.id, f.id, 1, '2026-01-02');
    const t2 = await exp(a.id, g.id, 2, '2026-01-03');
    const t3 = await exp(b.id, f.id, 3, '2026-01-02');
    const t4 = await tx({ type: 'transfer', accountId: b.id, toAccountId: a.id, amount: 4, date: '2026-02-01' });
    const t5 = await tx({ type: 'expense', accountId: b.id, amount: 5, date: '2026-01-02', splits: [{ categoryId: g.id, amount: 2 }, { categoryId: f.id, amount: 3 }] });
    const ids = async (q: string) => ok(await c('GET', '/transactions' + q)).map((x: any) => x.id);
    expect(await ids('')).toEqual([t4.id, t2.id, t5.id, t3.id, t1.id]);
    expect(await ids(`?accountId=${a.id}`)).toEqual([t4.id, t2.id, t1.id]);
    expect(await ids(`?categoryId=${f.id}`)).toEqual([t5.id, t3.id, t1.id]);
    expect(await ids('?from=2026-01-03&to=2026-01-31')).toEqual([t2.id]);
    expect(await ids(`?accountId=${b.id}&categoryId=${g.id}`)).toEqual([t5.id]);
    expect(await ids('?limit=2&offset=1')).toEqual([t2.id, t5.id]);
    err(await c('GET', '/transactions?from=2026-01-99'), 400, 'VALIDATION');
  });
  it('A36 patch transaction: revalidation, type immutable, versions', async () => {
    const { c, acc, cat, exp } = await hh();
    const a = await acc('A'); const f = await cat('Food'); const g = await cat('Gym');
    const t = await exp(a.id, f.id, 1000, '2026-01-02');
    err(await c('PATCH', `/transactions/${t.id}`, { amount: 2000 }), 400, 'VALIDATION'); // сплиты не сходятся
    err(await c('PATCH', `/transactions/${t.id}`, { type: 'income' }), 400, 'VALIDATION');
    const p = ok(await c('PATCH', `/transactions/${t.id}`, { amount: 2000, splits: [{ categoryId: f.id, amount: 1500 }, { categoryId: g.id, amount: 500 }], note: 'n' }));
    expect(p).toMatchObject({ amount: 2000, note: 'n', version: 2 });
    expect(ok(await c('GET', `/transactions/${t.id}`)).version).toBe(2);
    err(await c('PATCH', `/transactions/${t.id}`, { note: 'x', baseVersion: 1 }), 409, 'VERSION_CONFLICT');
    const vc = await c('PATCH', `/transactions/${t.id}`, { note: 'x', baseVersion: 1 });
    expect(vc.body.error.entity).toMatchObject({ id: t.id, version: 2, note: 'n' });
    expect(ok(await c('PATCH', `/transactions/${t.id}`, { note: 'x', baseVersion: 2 })).version).toBe(3);
    err(await c('DELETE', `/transactions/${t.id}?baseVersion=2`), 409, 'VERSION_CONFLICT');
    expect((await c('DELETE', `/transactions/${t.id}?baseVersion=3`)).status).toBe(204);
    err(await c('GET', `/transactions/${t.id}`), 404, 'NOT_FOUND');
  });
  it('A37 client-provided transaction id', async () => {
    const { acc, cat, exp, c } = await hh();
    const a = await acc('A'); const f = await cat('Food'); const id = uuid();
    expect((await exp(a.id, f.id, 1, '2026-01-01', { id })).id).toBe(id);
    err(await c('POST', '/transactions', { id, type: 'expense', accountId: a.id, amount: 1, date: '2026-01-01', splits: [{ categoryId: f.id, amount: 1 }] }), 409, 'ID_TAKEN');
  });
});

describe('rates and conversion', () => {
  it('A40 rates put/get/delete/validation', async () => {
    const { c } = await hh('USD');
    expect(ok(await c('PUT', '/rates/EUR/2026-01-01', { rate: '1.1' }))).toEqual({ currency: 'EUR', date: '2026-01-01', rate: '1.100000' });
    ok(await c('PUT', '/rates/EUR/2026-01-01', { rate: '1.25' }));
    ok(await c('PUT', '/rates/GBP/2025-12-01', { rate: '1.300001' }));
    expect(ok(await c('GET', '/rates'))).toEqual([
      { currency: 'EUR', date: '2026-01-01', rate: '1.250000' }, { currency: 'GBP', date: '2025-12-01', rate: '1.300001' }]);
    for (const [cur, d, rate] of [['USD', '2026-01-01', '1'], ['EUR', '2026-01-01', '0'], ['EUR', '2026-01-01', '-1'], ['EUR', '2026-01-01', '1.1234567'], ['EUR', '2026-01-01', 'abc'], ['eur', '2026-01-01', '1'], ['EUR', '2026-02-31', '1']])
      err(await c('PUT', `/rates/${cur}/${d}`, { rate }), 400, 'VALIDATION');
    expect((await c('DELETE', '/rates/GBP/2025-12-01')).status).toBe(204);
    err(await c('DELETE', '/rates/GBP/2025-12-01'), 404, 'NOT_FOUND');
  });
  it('A41 cashflow conversion with latest-rate-before and half-away rounding', async () => {
    const { c, acc, cat, exp, inc } = await hh('USD');
    const e = await acc('E', 'EUR'); const u = await acc('U', 'USD'); const f = await cat('Food'); const s = await cat('Sal', 'income');
    ok(await c('PUT', '/rates/EUR/2026-01-01', { rate: '1.5' }));
    ok(await c('PUT', '/rates/EUR/2026-01-20', { rate: '2.000001' }));
    await exp(e.id, f.id, 1, '2026-01-10');      // 1*1.5 = 1.5 -> 2
    await exp(e.id, f.id, 3, '2026-01-19');      // 4.5 -> 5
    await exp(e.id, f.id, 1000000, '2026-01-20'); // 2000001
    await inc(u.id, s.id, 777, '2026-01-31');
    const r = ok(await c('GET', '/reports/cashflow?from=2026-01&to=2026-02'));
    expect(r).toEqual({ baseCurrency: 'USD', months: [
      { month: '2026-01', income: 777, expense: 2 + 5 + 2000001, net: 777 - 2000008 },
      { month: '2026-02', income: 0, expense: 0, net: 0 }] });
  });
  it('A42 RATE_MISSING', async () => {
    const { c, acc, cat, exp } = await hh('USD');
    const e = await acc('E', 'EUR'); const f = await cat('Food');
    ok(await c('PUT', '/rates/EUR/2026-02-01', { rate: '1' }));
    await exp(e.id, f.id, 100, '2026-01-15');
    const r = await c('GET', '/reports/cashflow?from=2026-01&to=2026-01');
    err(r, 422, 'RATE_MISSING');
    expect(r.body.error).toMatchObject({ currency: 'EUR', date: '2026-01-15' });
  });
  it('A43 cashflow excludes transfers, validates range', async () => {
    const { c, acc, tx } = await hh('USD');
    const a = await acc('A', 'USD', 100); const b = await acc('B');
    await tx({ type: 'transfer', accountId: a.id, toAccountId: b.id, amount: 50, date: '2026-05-01' });
    expect(ok(await c('GET', '/reports/cashflow?from=2026-05&to=2026-05')).months).toEqual([{ month: '2026-05', income: 0, expense: 0, net: 0 }]);
    err(await c('GET', '/reports/cashflow?from=2026-06&to=2026-05'), 400, 'VALIDATION');
    err(await c('GET', '/reports/cashflow?from=2016-01&to=2026-01'), 400, 'VALIDATION'); // 121 месяц
    expect(ok(await c('GET', '/reports/cashflow?from=2016-02&to=2026-01')).months.length).toBe(120);
    err(await c('GET', '/reports/cashflow?from=2026-13&to=2026-13'), 400, 'VALIDATION');
  });
  it('A44 networth with month-end rates', async () => {
    const { c, acc, cat, exp, tx } = await hh('USD');
    const u = await acc('U', 'USD', 10000); const e = await acc('E', 'EUR', 1000); const f = await cat('Food');
    ok(await c('PUT', '/rates/EUR/2026-01-31', { rate: '1.1' }));
    ok(await c('PUT', '/rates/EUR/2026-02-15', { rate: '1.2' }));
    await exp(u.id, f.id, 500, '2026-02-10');
    await tx({ type: 'transfer', accountId: u.id, toAccountId: e.id, amount: 1000, toAmount: 900, date: '2026-03-01' });
    const r = ok(await c('GET', '/reports/networth?from=2026-01&to=2026-03'));
    expect(r).toEqual({ baseCurrency: 'USD', months: [
      { month: '2026-01', value: 10000 + 1100 },
      { month: '2026-02', value: 9500 + 1200 },
      { month: '2026-03', value: 8500 + 2280 }] });
    err(await c('GET', '/reports/networth?from=2025-12&to=2026-01'), 422, 'RATE_MISSING');
  });
  it('A45 categories report', async () => {
    const { c, acc, cat, exp, tx } = await hh('USD');
    const u = await acc('U'); const e = await acc('E', 'EUR'); const f = await cat('Food'); const g = await cat('gym'); const h = await cat('Home'); await cat('Zero');
    ok(await c('PUT', '/rates/EUR/2026-01-01', { rate: '2' }));
    await exp(u.id, f.id, 300, '2026-04-01');
    await exp(e.id, g.id, 150, '2026-04-02');
    await tx({ type: 'expense', accountId: u.id, amount: 500, date: '2026-04-30', splits: [{ categoryId: h.id, amount: 200 }, { categoryId: f.id, amount: 300 }] });
    await exp(u.id, h.id, 9999, '2026-05-01');
    expect(ok(await c('GET', '/reports/categories?month=2026-04'))).toEqual({ baseCurrency: 'USD', categories: [
      { categoryId: f.id, name: 'Food', spent: 600 }, { categoryId: g.id, name: 'gym', spent: 300 }, { categoryId: h.id, name: 'Home', spent: 200 }] });
  });
});

describe('budgets', () => {
  it('A50 put/replace/delete/validation', async () => {
    const { c, cat } = await hh();
    const f = await cat('Food'); const s = await cat('Sal', 'income');
    expect(ok(await c('PUT', `/budgets/2026-03/${f.id}`, { limit: 1000, rollover: false }))).toMatchObject({ id: `2026-03:${f.id}`, month: '2026-03', categoryId: f.id, limit: 1000, rollover: false, version: 1 });
    expect(ok(await c('PUT', `/budgets/2026-03/${f.id}`, { limit: 2000, rollover: true }))).toMatchObject({ limit: 2000, rollover: true, version: 2 });
    err(await c('PUT', `/budgets/2026-03/${s.id}`, { limit: 1000, rollover: false }), 400, 'VALIDATION');
    err(await c('PUT', `/budgets/2026-03/${f.id}`, { limit: 0, rollover: false }), 400, 'VALIDATION');
    err(await c('PUT', `/budgets/2026-3/${f.id}`, { limit: 10, rollover: false }), 400, 'VALIDATION');
    err(await c('PUT', `/budgets/2026-03/${uuid()}`, { limit: 10, rollover: false }), 404, 'NOT_FOUND');
    expect((await c('DELETE', `/budgets/2026-03/${f.id}`)).status).toBe(204);
    err(await c('DELETE', `/budgets/2026-03/${f.id}`), 404, 'NOT_FOUND');
  });
  it('A51 spent, rollover chain, sorting', async () => {
    const { c, acc, cat, exp, tx } = await hh('USD');
    const u = await acc('U'); const e = await acc('E', 'EUR');
    const f = await cat('food'); const b = await cat('Bills');
    ok(await c('PUT', '/rates/EUR/2026-01-01', { rate: '1.5' }));
    ok(await c('PUT', `/budgets/2026-01/${f.id}`, { limit: 1000, rollover: true }));
    ok(await c('PUT', `/budgets/2026-02/${f.id}`, { limit: 1000, rollover: true }));
    ok(await c('PUT', `/budgets/2026-03/${f.id}`, { limit: 1000, rollover: false }));
    ok(await c('PUT', `/budgets/2026-03/${b.id}`, { limit: 50, rollover: false }));
    await exp(u.id, f.id, 400, '2026-01-15');                                   // jan: 1000-400 = 600
    await exp(e.id, f.id, 1000, '2026-02-01');                                  // feb: 1500 spent; 1600-1500 = 100
    await tx({ type: 'expense', accountId: u.id, amount: 1200, date: '2026-03-31', splits: [{ categoryId: f.id, amount: 1150 }, { categoryId: b.id, amount: 50 }] });
    const m3 = ok(await c('GET', '/budgets?month=2026-03'));
    expect(m3.map((x: any) => x.categoryId)).toEqual([b.id, f.id]);
    expect(m3[0]).toMatchObject({ spent: 50, carryIn: 0, available: 50, remaining: 0, over: false });
    expect(m3[1]).toMatchObject({ limit: 1000, rollover: false, spent: 1150, carryIn: 100, available: 1100, remaining: -50, over: true });
    const m2 = ok(await c('GET', '/budgets?month=2026-02'));
    expect(m2[0]).toMatchObject({ spent: 1500, carryIn: 600, available: 1600, remaining: 100, over: false });
  });
  it('A52 negative carry and gap breaks chain', async () => {
    const { c, acc, cat, exp } = await hh();
    const u = await acc('U'); const f = await cat('Food');
    ok(await c('PUT', `/budgets/2026-01/${f.id}`, { limit: 100, rollover: true }));
    ok(await c('PUT', `/budgets/2026-02/${f.id}`, { limit: 100, rollover: true }));
    ok(await c('PUT', `/budgets/2026-04/${f.id}`, { limit: 100, rollover: false }));
    await exp(u.id, f.id, 250, '2026-01-02');
    expect(ok(await c('GET', '/budgets?month=2026-02'))[0]).toMatchObject({ carryIn: -150, available: -50, remaining: -50, over: true });
    expect(ok(await c('GET', '/budgets?month=2026-04'))[0]).toMatchObject({ carryIn: 0, remaining: 100 });
    expect(ok(await c('GET', '/budgets?month=2026-03'))).toEqual([]);
  });
});

describe('recurring', () => {
  const tmpl = (a: string, f: string, amount = 100) => ({ type: 'expense', accountId: a, amount, splits: [{ categoryId: f, amount }], payee: 'Gym' });
  it('A60 monthly end-of-month clamp, idempotent run', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('A'); const f = await cat('Gym');
    const r = ok(await c('POST', '/recurring', { template: tmpl(a.id, f.id), startDate: '2024-01-31', frequency: 'monthly' }), 201);
    expect(r).toMatchObject({ interval: 1, endDate: null, version: 1, frequency: 'monthly' });
    const run = ok(await c('POST', '/recurring/run', { until: '2024-05-30' }));
    expect(run.created.map((t: any) => t.date)).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
    expect(run.created.every((t: any) => t.recurringId === r.id && t.payee === 'Gym' && t.amount === 100)).toBe(true);
    expect(ok(await c('POST', '/recurring/run', { until: '2024-05-30' })).created).toEqual([]);
    expect(ok(await c('POST', '/recurring/run', { until: '2024-05-31' })).created.map((t: any) => t.date)).toEqual(['2024-05-31']);
  });
  it('A61 weekly/daily interval, endDate, ordering across rules', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('A'); const f = await cat('Gym');
    const w = ok(await c('POST', '/recurring', { template: tmpl(a.id, f.id, 1), startDate: '2026-01-01', frequency: 'weekly', interval: 2, endDate: '2026-02-01' }), 201);
    const d = ok(await c('POST', '/recurring', { template: tmpl(a.id, f.id, 2), startDate: '2026-01-14', frequency: 'daily', interval: 3 }), 201);
    const run = ok(await c('POST', '/recurring/run', { until: '2026-01-29' }));
    expect(run.created.map((t: any) => `${t.date}:${t.recurringId === w.id ? 'w' : 'd'}`)).toEqual(
      ['2026-01-01:w', '2026-01-14:d', '2026-01-15:w', '2026-01-17:d', '2026-01-20:d', '2026-01-23:d', '2026-01-26:d', '2026-01-29:w', '2026-01-29:d']);
    expect(ok(await c('POST', '/recurring/run', { until: '2026-02-20' })).created.filter((t: any) => t.recurringId === w.id)).toEqual([]);
  });
  it('A62 deleted generated tx not regenerated; rule delete keeps tx', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('A'); const f = await cat('Gym');
    const r = ok(await c('POST', '/recurring', { template: tmpl(a.id, f.id), startDate: '2026-01-01', frequency: 'daily' }), 201);
    const run = ok(await c('POST', '/recurring/run', { until: '2026-01-03' }));
    expect((await c('DELETE', `/transactions/${run.created[1].id}`)).status).toBe(204);
    expect(ok(await c('POST', '/recurring/run', { until: '2026-01-04' })).created.map((t: any) => t.date)).toEqual(['2026-01-04']);
    expect((await c('DELETE', `/recurring/${r.id}`)).status).toBe(204);
    expect(ok(await c('GET', '/transactions')).length).toBe(3);
    expect(ok(await c('GET', '/recurring'))).toEqual([]);
  });
  it('A63 recurring validation', async () => {
    const { c, acc, cat } = await hh();
    const a = await acc('A'); const f = await cat('Gym');
    for (const body of [
      { template: tmpl(a.id, f.id), startDate: '2026-01-01', frequency: 'yearly' },
      { template: tmpl(a.id, f.id), startDate: '2026-01-01', frequency: 'daily', interval: 0 },
      { template: tmpl(a.id, f.id), startDate: '2026-01-01', frequency: 'daily', interval: 366 },
      { template: tmpl(a.id, f.id), startDate: '2026-01-05', frequency: 'daily', endDate: '2026-01-04' },
      { template: { ...tmpl(a.id, f.id), amount: 200 }, startDate: '2026-01-01', frequency: 'daily' },
      { template: tmpl(a.id, f.id), startDate: '2026-02-30', frequency: 'daily' },
    ]) err(await c('POST', '/recurring', body), 400, 'VALIDATION');
    err(await c('POST', '/recurring', { template: tmpl(uuid(), f.id), startDate: '2026-01-01', frequency: 'daily' }), 404, 'NOT_FOUND');
    err(await c('POST', '/recurring/run', { until: 'tomorrow' }), 400, 'VALIDATION');
  });
});

describe('import', () => {
  async function setup() {
    const x = await hh();
    const a = await x.acc('Bank'); const ic = await x.cat('Income', 'income'); const ec = await x.cat('Misc');
    const imp = async (csv: string, acct = a.id) => x.c('POST', `/accounts/${acct}/import`, { csv, incomeCategoryId: ic.id, expenseCategoryId: ec.id });
    return { ...x, a, ic, ec, imp };
  }
  it('A70 basic import with quoting and signs', async () => {
    const { c, a, ic, ec, imp, bal } = await setup();
    const csv = 'Date,Amount,Payee,Note\r\n2026-01-05,-12.5,"Shop, Inc","said ""hi"""\r\n2026-01-06,1000,Employer,\r\n\r\n2026-01-07,-0.01,"Multi\nLine",x\r\n';
    expect(ok(await imp(csv))).toEqual({ imported: 3, duplicates: 0, errors: [] });
    const l = ok(await c('GET', '/transactions'));
    expect(l.map((t: any) => [t.date, t.type, t.amount, t.payee, t.note])).toEqual([
      ['2026-01-07', 'expense', 1, 'Multi\nLine', 'x'], ['2026-01-06', 'income', 100000, 'Employer', ''], ['2026-01-05', 'expense', 1250, 'Shop, Inc', 'said "hi"']]);
    expect(l[0].splits).toEqual([{ categoryId: ec.id, amount: 1 }]);
    expect(l[1].splits).toEqual([{ categoryId: ic.id, amount: 100000 }]);
    expect(await bal(a.id)).toBe(100000 - 1250 - 1);
  });
  it('A71 row errors with line numbers', async () => {
    const { imp } = await setup();
    const csv = 'date,amount,payee,note\n2026-01-05,abc,P,\n2026-02-30,-1,P,\n"2026-01-01",-1,"multi\nline",ok\n2026-01-06,0,P,\n2026-01-07,1.234,P,\n2026-01-08,-5,P,\n';
    const r = ok(await imp(csv));
    expect(r.imported).toBe(2);
    expect(r.errors.map((e: any) => e.line)).toEqual([2, 3, 6, 7]);
    expect(r.errors.every((e: any) => typeof e.message === 'string' && e.message.length > 0)).toBe(true);
  });
  it('A72 duplicates multiset rule', async () => {
    const { imp, c, a, ec } = await setup();
    await c('POST', '/transactions', { type: 'expense', accountId: a.id, amount: 500, date: '2026-01-05', payee: ' COFFEE ', splits: [{ categoryId: ec.id, amount: 500 }] });
    const csv = 'date,amount,payee,note\n2026-01-05,-5,coffee,a\n2026-01-05,-5,Coffee,b\n2026-01-05,5,coffee,c\n2026-01-06,-5,coffee,d\n';
    expect(ok(await imp(csv))).toEqual({ imported: 3, duplicates: 1, errors: [] });
    const notes = ok(await c('GET', '/transactions?from=2026-01-05&to=2026-01-05')).map((t: any) => t.note).sort();
    expect(notes).toEqual(['', 'b', 'c']);
    expect(ok(await imp(csv))).toEqual({ imported: 0, duplicates: 4, errors: [] });
  });
  it('A73 duplicates are per account', async () => {
    const { imp, acc } = await setup();
    const b = await acc('Other');
    const csv = 'date,amount,payee,note\n2026-01-05,-5,coffee,\n';
    expect(ok(await imp(csv)).imported).toBe(1);
    expect(ok(await imp(csv, b.id)).imported).toBe(1);
  });
  it('A74 bad header and limits', async () => {
    const { imp, c, a } = await setup();
    err(await imp('date,amount,payee\n2026-01-01,1,p\n'), 400, 'VALIDATION');
    err(await imp('amount,date,payee,note\n1,2026-01-01,p,\n'), 400, 'VALIDATION');
    err(await imp('date,amount,payee,note\n' + '2026-01-01,1,p,\n'.repeat(10001)), 400, 'VALIDATION');
    expect(ok(await c('GET', '/transactions'))).toEqual([]);
    err(await c('POST', `/accounts/${uuid()}/import`, { csv: 'date,amount,payee,note\n', incomeCategoryId: uuid(), expenseCategoryId: uuid() }), 404, 'NOT_FOUND');
    void a;
  });
});

describe('persistence', () => {
  it('A80 data visible to a fresh login', async () => {
    const { u, h, acc } = await hh();
    await acc('Persist');
    const l = ok(await req(null, 'POST', '/api/auth/login', { email: u.email, password: 'password123' }));
    expect(ok(await req(l.token, 'GET', `/api/households/${h.id}/accounts`)).map((a: any) => a.name)).toEqual(['Persist']);
  });
});

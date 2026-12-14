import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

describe('accounts & categories', () => {
  it('CRUD, uniqueness, immutable fields, version, ETag', async () => {
    const { token, H } = await setupHousehold(ts);
    const a = await ts.api('POST', `${H}/accounts`, { name: ' Cash ', currency: 'USD', openingBalance: 1000, version: 9, balance: 5 }, token);
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ name: 'Cash', currency: 'USD', openingBalance: 1000, version: 1, balance: 1000, reconciledThrough: null, entityId: null });
    expect(a.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await ts.api('POST', `${H}/accounts`, { name: 'cash', currency: 'EUR' }, token)).body.error.code).toBe('DUPLICATE_NAME');
    expect((await ts.api('POST', `${H}/accounts`, { name: 'X', currency: 'EUR', id: 'not-uuid' }, token)).status).toBe(400);
    expect((await ts.api('POST', `${H}/accounts`, { name: 'X', currency: 'EUR', id: a.body.id }, token)).body.error.code).toBe('ID_TAKEN');
    expect((await ts.api('POST', `${H}/accounts`, { name: 'X' }, token)).status).toBe(400);
    expect((await ts.api('POST', `${H}/accounts`, { name: 'X', currency: 'EUR', openingBalance: 1.5 }, token)).status).toBe(400);
    const id = '11111111-2222-4333-8444-555555555555';
    const b = await ts.api('POST', `${H}/accounts`, { id, name: 'Bank', currency: 'EUR' }, token);
    expect(b.body.id).toBe(id);
    const list = await ts.api('GET', `${H}/accounts`, undefined, token);
    expect(list.body.map((x: any) => x.name)).toEqual(['Cash', 'Bank']);
    const etag = list.headers.get('etag')!;
    expect(etag).toMatch(/^".+"$/);
    const nm = await ts.api('GET', `${H}/accounts`, undefined, token, { 'If-None-Match': etag });
    expect(nm.status).toBe(304);
    expect((await ts.api('PATCH', `${H}/accounts/${id}`, { currency: 'USD' }, token)).status).toBe(400);
    const p = await ts.api('PATCH', `${H}/accounts/${id}`, { name: 'Bank2', baseVersion: 1 }, token);
    expect(p.body).toMatchObject({ name: 'Bank2', version: 2 });
    const same = await ts.api('PATCH', `${H}/accounts/${id}`, { name: 'Bank2' }, token);
    expect(same.body.version).toBe(2);
    const vc = await ts.api('PATCH', `${H}/accounts/${id}`, { name: 'Bank3', baseVersion: 1 }, token);
    expect(vc.status).toBe(409);
    expect(vc.body.error.code).toBe('VERSION_CONFLICT');
    expect(vc.body.error.entity).toMatchObject({ id, name: 'Bank2', version: 2 });
    expect((await ts.api('PATCH', `${H}/accounts/${id}`, { name: 'Cash' }, token)).body.error.code).toBe('DUPLICATE_NAME');
    // If-Match
    const one = await ts.api('GET', `${H}/accounts/${id}`, undefined, token);
    const pf = await ts.api('PATCH', `${H}/accounts/${id}`, { name: 'Z' }, token, { 'If-Match': '"nope"' });
    expect(pf.status).toBe(412);
    expect(pf.body.error.code).toBe('PRECONDITION_FAILED');
    expect(pf.body.error.entity.name).toBe('Bank2');
    const ok = await ts.api('PATCH', `${H}/accounts/${id}`, { name: 'Z' }, token, { 'If-Match': one.headers.get('etag')! });
    expect(ok.status).toBe(200);
    expect((await ts.api('DELETE', `${H}/accounts/${id}?baseVersion=1`, undefined, token)).status).toBe(409);
    expect((await ts.api('DELETE', `${H}/accounts/${id}?baseVersion=3`, undefined, token)).status).toBe(204);
    expect((await ts.api('GET', `${H}/accounts/${id}`, undefined, token)).status).toBe(404);
    expect((await ts.api('DELETE', `${H}/accounts/${id}`, undefined, token)).status).toBe(404);
    expect((await ts.api('POST', `${H}/accounts`, { id, name: 'Again', currency: 'EUR' }, token)).body.error.code).toBe('ID_TAKEN');
    // categories
    const c1 = await ts.api('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, token);
    expect(c1.body).toMatchObject({ name: 'Food', kind: 'expense', version: 1 });
    expect((await ts.api('POST', `${H}/categories`, { name: 'FOOD ', kind: 'expense' }, token)).body.error.code).toBe('DUPLICATE_NAME');
    expect((await ts.api('POST', `${H}/categories`, { name: 'Food', kind: 'income' }, token)).status).toBe(201);
    expect((await ts.api('POST', `${H}/categories`, { name: 'Bad', kind: 'other' }, token)).status).toBe(400);
    expect((await ts.api('PATCH', `${H}/categories/${c1.body.id}`, { kind: 'income' }, token)).status).toBe(400);
    expect((await ts.api('PATCH', `${H}/categories/${c1.body.id}`, { name: 'Groceries' }, token)).body.name).toBe('Groceries');
  });

  it('viewer cannot write; non-member 404', async () => {
    const { token, H } = await setupHousehold(ts);
    const v = await ts.register();
    await ts.api('POST', `${H}/members`, { email: v.user.email, role: 'viewer' }, token);
    expect((await ts.api('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, v.token)).status).toBe(403);
    expect((await ts.api('GET', `${H}/accounts`, undefined, v.token)).status).toBe(200);
    const o = await ts.register();
    expect((await ts.api('GET', `${H}/accounts`, undefined, o.token)).status).toBe(404);
    expect((await ts.api('GET', `/api/households/nope/accounts`, undefined, o.token)).status).toBe(404);
  });
});

describe('transactions', () => {
  it('validation, transfer rules, IN_USE, cascade', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const usd = await acc('USD acc');
    const usd2 = await acc('USD 2');
    const eur = await acc('EUR acc', 'EUR');
    const food = await cat('Food');
    const fun = await cat('Fun');
    const sal = await cat('Salary', 'income');
    const base = { type: 'expense', date: '2026-03-05', accountId: usd.id, amount: 1500, splits: [{ categoryId: food.id, amount: 1000 }, { categoryId: fun.id, amount: 500 }] };
    const t = await ts.api('POST', `${H}/transactions`, { ...base, payee: 'Shop', recurringId: 'x', version: 7 }, token);
    expect(t.status).toBe(201);
    expect(t.body).toEqual({
      id: t.body.id, type: 'expense', date: '2026-03-05', accountId: usd.id, amount: 1500, splits: base.splits,
      toAccountId: null, toAmount: null, payee: 'Shop', note: '', recurringId: null, tags: [], shared: null, bankId: null, pending: false, version: 1,
    });
    const bad = async (body: any, code = 'VALIDATION') => {
      const r = await ts.api('POST', `${H}/transactions`, body, token);
      expect(r.body.error?.code, JSON.stringify(body)).toBe(code);
    };
    await bad({ ...base, date: '2026-02-30' });
    await bad({ ...base, amount: 0 });
    await bad({ ...base, amount: 1600 });
    await bad({ ...base, splits: [] });
    await bad({ ...base, splits: [{ categoryId: food.id, amount: 750 }, { categoryId: food.id, amount: 750 }] });
    await bad({ ...base, type: 'income' });
    await bad({ ...base, splits: [{ categoryId: sal.id, amount: 1500 }] });
    await bad({ ...base, payee: 'x'.repeat(101) });
    await bad({ ...base, toAccountId: usd2.id });
    await bad({ ...base, accountId: 'nope' }, 'NOT_FOUND');
    await bad({ ...base, splits: [{ categoryId: 'nope', amount: 1500 }] }, 'NOT_FOUND');
    await bad({ ...base, accountId: 'nope', amount: -1 }, 'VALIDATION');
    // transfers
    const tr = await ts.api('POST', `${H}/transactions`, { type: 'transfer', date: '2026-03-06', accountId: usd.id, toAccountId: usd2.id, amount: 300 }, token);
    expect(tr.status).toBe(201);
    expect(tr.body).toMatchObject({ splits: [], toAmount: 300 });
    await bad({ type: 'transfer', date: '2026-03-06', accountId: usd.id, toAccountId: usd.id, amount: 300 });
    await bad({ type: 'transfer', date: '2026-03-06', accountId: usd.id, toAccountId: usd2.id, amount: 300, toAmount: 200 });
    await bad({ type: 'transfer', date: '2026-03-06', accountId: usd.id, toAccountId: eur.id, amount: 300 });
    await bad({ type: 'transfer', date: '2026-03-06', accountId: usd.id, toAccountId: usd2.id, amount: 300, splits: [{ categoryId: food.id, amount: 300 }] });
    const fx = await ts.api('POST', `${H}/transactions`, { type: 'transfer', date: '2026-03-06', accountId: usd.id, toAccountId: eur.id, amount: 300, toAmount: 270 }, token);
    expect(fx.body.toAmount).toBe(270);
    // patch rules
    const p1 = await ts.api('PATCH', `${H}/transactions/${tr.body.id}`, { amount: 450 }, token);
    expect(p1.body).toMatchObject({ amount: 450, toAmount: 450, version: 2 });
    const p2 = await ts.api('PATCH', `${H}/transactions/${fx.body.id}`, { amount: 500 }, token);
    expect(p2.body).toMatchObject({ amount: 500, toAmount: 270 });
    expect((await ts.api('PATCH', `${H}/transactions/${t.body.id}`, { type: 'income' }, token)).status).toBe(400);
    expect((await ts.api('PATCH', `${H}/transactions/${t.body.id}`, { amount: 2000 }, token)).status).toBe(400);
    const p3 = await ts.api('PATCH', `${H}/transactions/${t.body.id}`, { amount: 2000, splits: [{ categoryId: food.id, amount: 2000 }], recurringId: 'zzz' }, token);
    expect(p3.body).toMatchObject({ amount: 2000, recurringId: null, version: 2 });
    // balances
    expect((await ts.api('GET', `${H}/accounts/${usd.id}`, undefined, token)).body.balance).toBe(-2000 - 450 - 500);
    expect((await ts.api('GET', `${H}/accounts/${eur.id}/balance?asOf=2026-03-05`, undefined, token)).body).toEqual({ accountId: eur.id, currency: 'EUR', balance: 0 });
    expect((await ts.api('GET', `${H}/accounts/${eur.id}/balance?asOf=2026-03-06`, undefined, token)).body.balance).toBe(270);
    expect((await ts.api('GET', `${H}/accounts/${eur.id}/balance?asOf=bad`, undefined, token)).status).toBe(400);
    // IN_USE
    expect((await ts.api('DELETE', `${H}/accounts/${eur.id}`, undefined, token)).body.error.code).toBe('IN_USE');
    expect((await ts.api('DELETE', `${H}/categories/${food.id}`, undefined, token)).body.error.code).toBe('IN_USE');
    // category delete cascades budgets
    const lone = await cat('Lone');
    await ts.api('PUT', `${H}/budgets/2026-03/${lone.id}`, { limit: 100, rollover: false }, token);
    expect((await ts.api('DELETE', `${H}/categories/${lone.id}`, undefined, token)).status).toBe(204);
    expect((await ts.api('GET', `${H}/budgets?month=2026-03`, undefined, token)).body).toEqual([]);
    expect((await ts.api('DELETE', `${H}/transactions/${t.body.id}`, undefined, token)).status).toBe(204);
    expect((await ts.api('DELETE', `${H}/categories/${fun.id}`, undefined, token)).status).toBe(204);
  });

  it('list filters, ordering, pagination', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A');
    const b = await acc('B');
    const food = await cat('Food');
    const other = await cat('Other');
    const mk = async (date: string, accountId = a.id, categoryId = food.id) =>
      (await ts.api('POST', `${H}/transactions`, { type: 'expense', date, accountId, amount: 100, splits: [{ categoryId, amount: 100 }] }, token)).body;
    const t1 = await mk('2026-01-01');
    const t2 = await mk('2026-01-02', b.id);
    const t3 = await mk('2026-01-02', a.id, other.id);
    const t4 = await mk('2025-12-31');
    const tr = (await ts.api('POST', `${H}/transactions`, { type: 'transfer', date: '2026-01-03', accountId: b.id, toAccountId: a.id, amount: 5 }, token)).body;
    const ids = (r: any) => r.body.map((x: any) => x.id);
    expect(ids(await ts.api('GET', `${H}/transactions`, undefined, token))).toEqual([tr.id, t3.id, t2.id, t1.id, t4.id]);
    expect(ids(await ts.api('GET', `${H}/transactions?accountId=${a.id}`, undefined, token))).toEqual([tr.id, t3.id, t1.id, t4.id]);
    expect(ids(await ts.api('GET', `${H}/transactions?from=2026-01-01&to=2026-01-02`, undefined, token))).toEqual([t3.id, t2.id, t1.id]);
    expect(ids(await ts.api('GET', `${H}/transactions?categoryId=${other.id}`, undefined, token))).toEqual([t3.id]);
    expect(ids(await ts.api('GET', `${H}/transactions?limit=2&offset=1`, undefined, token))).toEqual([t3.id, t2.id]);
    expect((await ts.api('GET', `${H}/transactions?limit=0`, undefined, token)).status).toBe(400);
    expect((await ts.api('GET', `${H}/transactions?limit=1001`, undefined, token)).status).toBe(400);
    expect((await ts.api('GET', `${H}/transactions?from=2026-13-01`, undefined, token)).status).toBe(400);
    // cursor
    const seen: string[] = [];
    let r = await ts.api('GET', `${H}/transactions?limit=2`, undefined, token);
    seen.push(...ids(r));
    let cur = r.headers.get('x-next-cursor');
    expect(cur).toBeTruthy();
    await mk('2026-02-01'); // inserted between pages (newer; not part of remaining pages)
    await ts.api('DELETE', `${H}/transactions/${t2.id}`, undefined, token);
    while (cur) {
      r = await ts.api('GET', `${H}/transactions?limit=2&cursor=${encodeURIComponent(cur)}`, undefined, token);
      expect(r.status).toBe(200);
      seen.push(...ids(r));
      cur = r.headers.get('x-next-cursor');
    }
    expect(seen).toEqual([tr.id, t3.id, t1.id, t4.id]);
    expect((await ts.api('GET', `${H}/transactions?cursor=abc.def`, undefined, token)).status).toBe(400);
    expect((await ts.api('GET', `${H}/transactions?cursor=abc.def&offset=1`, undefined, token)).status).toBe(400);
    const single = await ts.api('GET', `${H}/transactions/${t1.id}`, undefined, token);
    expect(single.headers.get('etag')).toBeTruthy();
  });
});

describe('budgets & recurring REST', () => {
  it('budget put/replace/delete', async () => {
    const { token, H, cat } = await setupHousehold(ts);
    const food = await cat('Food');
    const sal = await cat('Salary', 'income');
    const p = await ts.api('PUT', `${H}/budgets/2026-03/${food.id}`, { limit: 30000, rollover: true }, token);
    expect(p.status).toBe(200);
    expect(p.body).toEqual({ id: `2026-03:${food.id}`, month: '2026-03', categoryId: food.id, limit: 30000, rollover: true, version: 1 });
    const p2 = await ts.api('PUT', `${H}/budgets/2026-03/${food.id}`, { limit: 100 }, token);
    expect(p2.body).toMatchObject({ limit: 100, rollover: false, version: 2 });
    expect((await ts.api('PUT', `${H}/budgets/2026-03/${sal.id}`, { limit: 100 }, token)).status).toBe(400);
    expect((await ts.api('PUT', `${H}/budgets/2026-3/${food.id}`, { limit: 100 }, token)).status).toBe(400);
    expect((await ts.api('PUT', `${H}/budgets/2026-03/nope`, { limit: 100 }, token)).status).toBe(404);
    expect((await ts.api('PUT', `${H}/budgets/2026-03/${food.id}`, { limit: 0 }, token)).status).toBe(400);
    expect((await ts.api('DELETE', `${H}/budgets/2026-03/${food.id}`, undefined, token)).status).toBe(204);
    expect((await ts.api('DELETE', `${H}/budgets/2026-03/${food.id}`, undefined, token)).status).toBe(404);
    const again = await ts.api('PUT', `${H}/budgets/2026-03/${food.id}`, { limit: 5, rollover: false }, token);
    expect(again.status).toBe(200);
  });

  it('recurring create/list/delete validation', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A');
    const gym = await cat('Gym');
    const template = { type: 'expense', accountId: a.id, amount: 5000, splits: [{ categoryId: gym.id, amount: 5000 }], payee: 'Gym' };
    const r = await ts.api('POST', `${H}/recurring`, { template, startDate: '2026-01-31', frequency: 'monthly' }, token);
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: r.body.id,
      template: { type: 'expense', accountId: a.id, amount: 5000, splits: template.splits, toAccountId: null, toAmount: null, payee: 'Gym', note: '' },
      startDate: '2026-01-31', frequency: 'monthly', interval: 1, endDate: null, version: 1,
    });
    for (const b of [
      { template, startDate: '2026-01-31', frequency: 'yearly' },
      { template, startDate: '2026-01-31', frequency: 'daily', interval: 0 },
      { template, startDate: '2026-01-31', frequency: 'daily', interval: 366 },
      { template, startDate: '2026-01-31', frequency: 'daily', endDate: '2026-01-30' },
      { template: { ...template, amount: 1 }, startDate: '2026-01-31', frequency: 'daily' },
      { startDate: '2026-01-31', frequency: 'daily' },
    ]) {
      expect((await ts.api('POST', `${H}/recurring`, b, token)).status).toBe(400);
    }
    expect((await ts.api('POST', `${H}/recurring`, { template: { ...template, accountId: 'x' }, startDate: '2026-01-31', frequency: 'daily' }, token)).status).toBe(404);
    expect((await ts.api('GET', `${H}/recurring`, undefined, token)).body).toHaveLength(1);
    expect((await ts.api('DELETE', `${H}/accounts/${a.id}`, undefined, token)).body.error.code).toBe('IN_USE');
    expect((await ts.api('DELETE', `${H}/categories/${gym.id}`, undefined, token)).body.error.code).toBe('IN_USE');
    expect((await ts.api('DELETE', `${H}/recurring/${r.body.id}`, undefined, token)).status).toBe(204);
    expect((await ts.api('DELETE', `${H}/accounts/${a.id}`, undefined, token)).status).toBe(204);
  });
});

describe('review fixes', () => {
  it('M2: malformed path params → 400 before 404', async () => {
    const { token, H } = await setupHousehold(ts);
    expect((await ts.api('DELETE', `${H}/rates/usd/2026-01-01`, undefined, token)).status).toBe(400);
    expect((await ts.api('DELETE', `${H}/rates/EUR/2026-02-30`, undefined, token)).status).toBe(400);
    expect((await ts.api('DELETE', `${H}/rates/EUR/2026-02-01`, undefined, token)).status).toBe(404);
    expect((await ts.api('DELETE', `${H}/budgets/2026-13/abc`, undefined, token)).status).toBe(400);
    expect((await ts.api('DELETE', `${H}/budgets/2026-12/abc`, undefined, token)).status).toBe(404);
  });

  it('L3: cursor bound to household and filters', async () => {
    const one = await setupHousehold(ts);
    const two = await setupHousehold(ts);
    const a = await one.acc('A');
    const c = await one.cat('C');
    for (const d of ['2026-01-01', '2026-01-02']) {
      await ts.api('POST', `${one.H}/transactions`, { type: 'expense', date: d, accountId: a.id, amount: 1, splits: [{ categoryId: c.id, amount: 1 }] }, one.token);
    }
    const r = await ts.api('GET', `${one.H}/transactions?limit=1`, undefined, one.token);
    const cur = encodeURIComponent(r.headers.get('x-next-cursor')!);
    expect((await ts.api('GET', `${one.H}/transactions?limit=1&cursor=${cur}`, undefined, one.token)).status).toBe(200);
    expect((await ts.api('GET', `${one.H}/transactions?limit=1&cursor=${cur}&accountId=${a.id}`, undefined, one.token)).status).toBe(400);
    const b = await two.acc('B');
    expect(b.id).toBeTruthy();
    expect((await ts.api('GET', `${two.H}/transactions?limit=1&cursor=${cur}`, undefined, two.token)).status).toBe(400);
  });

  it('L4: invalid JSON response stored under Idempotency-Key', async () => {
    const { token, H } = await setupHousehold(ts);
    const send = () =>
      fetch(`${ts.url}${H}/categories`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'Idempotency-Key': 'bad-json' }, body: '{oops' });
    const r1 = await send();
    const r2 = await send();
    expect([r1.status, r2.status]).toEqual([400, 400]);
    expect(r1.headers.get('idempotent-replayed')).toBeNull();
    expect(r2.headers.get('idempotent-replayed')).toBe('true');
  });
});

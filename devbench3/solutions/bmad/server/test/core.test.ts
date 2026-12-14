import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

async function setup(currency = 'USD') {
  const { u, hid, H } = await newHousehold(ts.base, currency);
  const acc = (await u.post(`${H}/accounts`, { name: 'Cash', currency, openingBalance: 1000 })).body;
  const food = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const salary = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
  return { u, hid, H, acc, food, salary };
}

describe('auth & households', () => {
  it('registers, logs in, validates', async () => {
    const c = client(ts.base);
    const r = await c.post('/api/auth/register', { email: '  Mixed@Case.Dev ', password: 'password123' });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe('mixed@case.dev');
    expect((await c.post('/api/auth/register', { email: 'mixed@case.dev', password: 'password123' })).body.error.code).toBe('EMAIL_TAKEN');
    expect((await c.post('/api/auth/register', { email: 'bad', password: 'password123' })).status).toBe(400);
    expect((await c.post('/api/auth/register', { email: 'a@b', password: 'short' })).status).toBe(400);
    expect((await c.post('/api/auth/login', { email: 'mixed@case.dev', password: 'wrong-pass' })).status).toBe(401);
    const l = await c.post('/api/auth/login', { email: 'MIXED@case.dev', password: 'password123' });
    expect(l.status).toBe(200);
    expect((await client(ts.base, 'garbage').get('/api/me')).status).toBe(401);
    expect((await c.get('/api/health')).body).toEqual({ ok: true });
    const bad = await fetch(ts.base + '/api/auth/login', { method: 'POST', body: '{bad', headers: { 'Content-Type': 'application/json' } });
    expect(bad.status).toBe(400);
  });

  it('tokens expire after their TTL', async () => {
    const u = await newUser(ts.base);
    expect((await u.get('/api/me')).status).toBe(200);
    const c = client(ts.base);
    await c.put('/api/__test/clock', { now: new Date(Date.now() + 401 * 86400_000).toISOString() });
    try {
      expect((await u.get('/api/me')).status).toBe(401);
    } finally {
      await c.del('/api/__test/clock');
    }
  });

  it('household CRUD and membership', async () => {
    const { u, hid, H } = await newHousehold(ts.base);
    const me = await u.get('/api/me');
    expect(me.body.households[0]).toMatchObject({ id: hid, role: 'owner', timezone: 'UTC', closedThrough: null });
    expect((await u.patch(H, { timezone: 'Mars/Base' })).status).toBe(400);
    expect((await u.patch(H, { timezone: 'Europe/Belgrade', name: 'X' })).body).toMatchObject({ timezone: 'Europe/Belgrade', name: 'X' });
    const v = await newUser(ts.base);
    expect((await v.get(H)).status).toBe(404);
    expect((await u.post(`${H}/members`, { email: 'nobody@x.y', role: 'editor' })).status).toBe(404);
    expect((await u.post(`${H}/members`, { email: v.email, role: 'owner' })).status).toBe(400);
    const add = await u.post(`${H}/members`, { email: v.email, role: 'viewer' });
    expect(add.status).toBe(201);
    expect((await u.post(`${H}/members`, { email: v.email, role: 'viewer' })).body.error.code).toBe('ALREADY_MEMBER');
    const w = await newUser(ts.base);
    expect((await u.post(`${H}/members`, { email: w.email, role: 'editor' })).body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'members', max: 2 });
    expect((await v.get(H)).body.role).toBe('viewer');
    expect((await v.post(`${H}/accounts`, { name: 'A', currency: 'USD' })).status).toBe(403);
    expect((await v.post(`${H}/members`, { email: w.email, role: 'editor' })).status).toBe(403);
    expect((await u.patch(`${H}/members/${u.userId}`, { role: 'editor' })).status).toBe(400);
    expect((await u.patch(`${H}/members/${v.userId}`, { role: 'editor' })).body.role).toBe('editor');
    const members = await u.get(`${H}/members`);
    expect(members.body.map((m: any) => m.role)).toEqual(['owner', 'editor']);
    expect((await u.del(`${H}/members/${v.userId}`)).status).toBe(204);
    expect((await v.get(H)).status).toBe(404);
  });
});

describe('accounts, categories, transactions', () => {
  it('validates and computes balances', async () => {
    const { u, H, acc, food, salary } = await setup();
    expect((await u.post(`${H}/accounts`, { name: ' cash ', currency: 'USD' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await u.post(`${H}/accounts`, { name: 'X', currency: 'usd' })).status).toBe(400);
    expect((await u.post(`${H}/accounts`, { id: 'not-uuid', name: 'X', currency: 'USD' })).status).toBe(400);
    expect((await u.patch(`${H}/accounts/${acc.id}`, { currency: 'EUR' })).status).toBe(400);
    expect((await u.post(`${H}/categories`, { name: 'food', kind: 'expense' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await u.post(`${H}/categories`, { name: 'food', kind: 'income' })).status).toBe(201);
    const t = await u.post(`${H}/transactions`, {
      type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 1500,
      splits: [{ categoryId: food.id, amount: 1000 }, { categoryId: food.id, amount: 500 }],
    });
    expect(t.status).toBe(400);
    const bad = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-02-30', accountId: acc.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }] });
    expect(bad.status).toBe(400);
    const wrongKind = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-02-03', accountId: acc.id, amount: 100, splits: [{ categoryId: salary.id, amount: 100 }], payee: 'x' });
    expect(wrongKind.status).toBe(400);
    const missing = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-02-03', accountId: acc.id, amount: 100, splits: [{ categoryId: '00000000-0000-0000-0000-000000000000', amount: 100 }], payee: 'x' });
    expect(missing.status).toBe(404);
    const e = await u.post(`${H}/transactions`, { type: 'expense', date: '2026-03-05', accountId: acc.id, amount: 1500, splits: [{ categoryId: food.id, amount: 1500 }], payee: 'Shop' });
    expect(e.status).toBe(201);
    expect(e.body).toMatchObject({ toAccountId: null, toAmount: null, note: '', recurringId: null, tags: [], shared: null, bankId: null, pending: false, version: 1 });
    const inc = await u.post(`${H}/transactions`, { type: 'income', date: '2026-03-06', accountId: acc.id, amount: 5000, splits: [{ categoryId: salary.id, amount: 5000 }], payee: 'Job' });
    expect(inc.status).toBe(201);
    const acc2 = (await u.post(`${H}/accounts`, { name: 'Bank', currency: 'USD' })).body;
    const tr = await u.post(`${H}/transactions`, { type: 'transfer', date: '2026-03-07', accountId: acc.id, toAccountId: acc2.id, amount: 700 });
    expect(tr.body.toAmount).toBe(700);
    const tr2 = await u.patch(`${H}/transactions/${tr.body.id}`, { amount: 800 });
    expect(tr2.body.toAmount).toBe(800);
    expect((await u.patch(`${H}/transactions/${tr.body.id}`, { type: 'income' })).status).toBe(400);
    const accs = (await u.get(`${H}/accounts`)).body;
    expect(accs.find((a: any) => a.id === acc.id).balance).toBe(1000 - 1500 + 5000 - 800);
    expect(accs.find((a: any) => a.id === acc2.id).balance).toBe(800);
    const asOf = await u.get(`${H}/accounts/${acc.id}/balance?asOf=2026-03-05`);
    expect(asOf.body).toEqual({ accountId: acc.id, currency: 'USD', balance: -500 });
    const list = await u.get(`${H}/transactions?accountId=${acc2.id}`);
    expect(list.body.map((x: any) => x.id)).toEqual([tr.body.id]);
    const all = await u.get(`${H}/transactions`);
    expect(all.body.map((x: any) => x.date)).toEqual(['2026-03-07', '2026-03-06', '2026-03-05']);
    expect((await u.get(`${H}/transactions?categoryId=${food.id}`)).body.length).toBe(1);
    expect((await u.del(`${H}/accounts/${acc2.id}`)).body.error.code).toBe('IN_USE');
    expect((await u.del(`${H}/categories/${food.id}`)).body.error.code).toBe('IN_USE');
    // version conflict
    const vc = await u.patch(`${H}/transactions/${e.body.id}`, { note: 'x', baseVersion: 7 });
    expect(vc.status).toBe(409);
    expect(vc.body.error.entity.id).toBe(e.body.id);
    const okp = await u.patch(`${H}/transactions/${e.body.id}`, { note: 'x', baseVersion: 1 });
    expect(okp.body.version).toBe(2);
    expect((await u.del(`${H}/transactions/${e.body.id}?baseVersion=1`)).status).toBe(409);
    expect((await u.del(`${H}/transactions/${e.body.id}`)).status).toBe(204);
    expect((await u.get(`${H}/transactions/${e.body.id}`)).status).toBe(404);
  });

  it('cross-currency, rates and reports', async () => {
    const { u, H, acc, food, salary } = await setup();
    const eur = (await u.post(`${H}/accounts`, { name: 'Euro', currency: 'EUR' })).body;
    expect((await u.put(`${H}/rates/USD/2026-01-01`, { rate: '1' })).status).toBe(400);
    expect((await u.put(`${H}/rates/EUR/2026-01-01`, { rate: '1.1234567' })).status).toBe(400);
    expect((await u.post(`${H}/transactions`, { type: 'transfer', date: '2026-01-10', accountId: acc.id, toAccountId: eur.id, amount: 1000 })).status).toBe(400);
    await u.post(`${H}/transactions`, { type: 'transfer', date: '2026-01-10', accountId: acc.id, toAccountId: eur.id, amount: 1000, toAmount: 900 });
    await u.post(`${H}/transactions`, { type: 'expense', date: '2026-01-15', accountId: eur.id, amount: 333, splits: [{ categoryId: food.id, amount: 333 }], payee: 'Cafe' });
    const miss = await u.get(`${H}/reports/cashflow?from=2026-01&to=2026-02`);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-01-15' });
    const r = await u.put(`${H}/rates/EUR/2026-01-01`, { rate: '1.5' });
    expect(r.body).toEqual({ currency: 'EUR', date: '2026-01-01', rate: '1.500000' });
    await u.post(`${H}/transactions`, { type: 'income', date: '2026-02-01', accountId: acc.id, amount: 100, splits: [{ categoryId: salary.id, amount: 100 }], payee: 'p' });
    const cf = await u.get(`${H}/reports/cashflow?from=2026-01&to=2026-02`);
    expect(cf.body.months).toEqual([
      { month: '2026-01', income: 0, expense: 500, net: -500 },
      { month: '2026-02', income: 100, expense: 0, net: 100 },
    ]);
    const nw = await u.get(`${H}/reports/networth?from=2026-01&to=2026-01`);
    // USD: 1000 - 1000 = 0 ; EUR: 900-333 = 567 * 1.5 = 850.5 -> 851
    expect(nw.body.months[0].value).toBe(851);
    const cats = await u.get(`${H}/reports/categories?month=2026-01`);
    expect(cats.body.categories).toEqual([{ categoryId: food.id, name: 'Food', spent: 500 }]);
    expect((await u.get(`${H}/rates`)).body.length).toBe(1);
    expect((await u.del(`${H}/rates/EUR/2026-01-02`)).status).toBe(404);
    expect((await u.del(`${H}/rates/EUR/2026-01-01`)).status).toBe(204);
    expect((await u.get(`${H}/reports/cashflow?from=2026-02&to=2026-01`)).status).toBe(400);
  });

  it('budgets with rollover', async () => {
    const { u, H, acc, food, salary } = await setup();
    expect((await u.put(`${H}/budgets/2026-01/${salary.id}`, { limit: 100, rollover: false })).status).toBe(400);
    await u.put(`${H}/budgets/2026-01/${food.id}`, { limit: 1000, rollover: true });
    await u.put(`${H}/budgets/2026-02/${food.id}`, { limit: 1000, rollover: true });
    await u.put(`${H}/budgets/2026-03/${food.id}`, { limit: 500 });
    await u.post(`${H}/transactions`, { type: 'expense', date: '2026-01-15', accountId: acc.id, amount: 1500, splits: [{ categoryId: food.id, amount: 1500 }], payee: 'x' });
    await u.post(`${H}/transactions`, { type: 'expense', date: '2026-02-15', accountId: acc.id, amount: 200, splits: [{ categoryId: food.id, amount: 200 }], payee: 'x' });
    const b = await u.get(`${H}/budgets?month=2026-03`);
    expect(b.body[0]).toMatchObject({ limit: 500, carryIn: 300, available: 800, spent: 0, remaining: 800, over: false });
    const j = await u.get(`${H}/budgets?month=2026-01`);
    expect(j.body[0]).toMatchObject({ spent: 1500, remaining: -500, over: true });
    expect((await u.del(`${H}/budgets/2026-04/${food.id}`)).status).toBe(404);
    expect((await u.del(`${H}/budgets/2026-03/${food.id}`)).status).toBe(204);
  });

  it('recurring monthly clamps and runs idempotently', async () => {
    const { u, H, acc, food } = await setup();
    const rule = await u.post(`${H}/recurring`, {
      template: { type: 'expense', accountId: acc.id, amount: 5000, splits: [{ categoryId: food.id, amount: 5000 }], payee: 'Gym' },
      startDate: '2024-01-31', frequency: 'monthly',
    });
    expect(rule.status).toBe(201);
    const run = await u.post(`${H}/recurring/run`, { until: '2024-04-30' });
    expect(run.body.created.map((t: any) => t.date)).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
    expect(run.body.created[0].recurringId).toBe(rule.body.id);
    await u.del(`${H}/transactions/${run.body.created[1].id}`);
    const again = await u.post(`${H}/recurring/run`, { until: '2024-05-31' });
    expect(again.body.created.map((t: any) => t.date)).toEqual(['2024-05-31']);
    await u.post(`${H}/recurring`, { template: { type: 'expense', accountId: acc.id, amount: 1, splits: [{ categoryId: food.id, amount: 1 }] }, startDate: '2024-01-01', frequency: 'weekly', interval: 2, endDate: '2024-01-31' });
    expect((await u.post(`${H}/recurring`, { template: { type: 'expense', accountId: acc.id, amount: 1, splits: [{ categoryId: food.id, amount: 1 }] }, startDate: '2024-01-01', frequency: 'daily' })).body.error.code).toBe('PLAN_LIMIT');
    const r2 = await u.post(`${H}/recurring/run`, { until: '2024-01-31' });
    expect(r2.body.created.map((t: any) => t.date)).toEqual(['2024-01-01', '2024-01-15', '2024-01-29']);
    expect((await u.get(`${H}/recurring`)).body.length).toBe(2);
    expect((await u.del(`${H}/recurring/${rule.body.id}`)).status).toBe(204);
  });

  it('imports CSV with duplicates and errors', async () => {
    const { u, H, acc, food, salary } = await setup();
    const csv = 'Date,Amount,Payee,Note\r\n2026-01-01,-12.50,"Cafe, Inc",\r\n\r\n2026-01-02,100,Salary,"multi\nline"\r\nbad,1,,\r\n2026-01-01,-12.5,cafe, inc ,dup\r\n2026-01-03,0,x,\r\n';
    const r = await u.post(`${H}/accounts/${acc.id}/import`, { csv, incomeCategoryId: salary.id, expenseCategoryId: food.id });
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(2);
    expect(r.body.errors.map((e: any) => e.line)).toEqual([6, 7, 8]);
    const r2 = await u.post(`${H}/accounts/${acc.id}/import`, { csv: 'date,amount,payee,note\n2026-01-01,-12.50,Cafe, Inc\n2026-01-01,-12.50," cafe, inc ",\n2026-01-01,-12.50,"Cafe, Inc",\n', incomeCategoryId: salary.id, expenseCategoryId: food.id });
    expect(r2.body).toMatchObject({ imported: 2, duplicates: 1 });
    expect((await u.post(`${H}/accounts/${acc.id}/import`, { csv: 'a,b\n', incomeCategoryId: salary.id, expenseCategoryId: food.id })).status).toBe(400);
    let big = 'date,amount,payee,note\n';
    for (let i = 0; i < 501; i++) big += `2025-01-01,1.00,p${i},\n`;
    const pl = await u.post(`${H}/accounts/${acc.id}/import`, { csv: big, incomeCategoryId: salary.id, expenseCategoryId: food.id });
    expect(pl.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'importRows', max: 500 });
  });
});

describe('sync protocol', () => {
  it('push/pull with merge, conflicts, idempotency', async () => {
    const { u, H, acc, food } = await setup();
    const txId = '11111111-1111-4111-8111-111111111111';
    const push = await u.post(`${H}/sync`, {
      clientId: 'c1',
      ops: [
        { opId: '1', entity: 'transaction', action: 'create', id: txId, data: { type: 'expense', date: '2026-01-01', accountId: acc.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }], payee: 'A', note: 'n' } },
        { opId: '2', entity: 'transaction', action: 'create', id: txId, data: { type: 'expense', date: '2026-01-01', accountId: acc.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }] } },
        { opId: '3', entity: 'nope', action: 'create', id: 'x', data: {} },
      ],
    });
    expect(push.body.results.map((r: any) => r.status)).toEqual(['applied', 'rejected', 'rejected']);
    expect(push.body.results[1].code).toBe('ID_TAKEN');
    // server-side edit then stale client edit
    await u.patch(`${H}/transactions/${txId}`, { payee: 'Server' });
    const m = await u.post(`${H}/sync`, { clientId: 'c1', ops: [{ opId: '4', entity: 'transaction', action: 'update', id: txId, baseVersion: 1, data: { payee: 'Client', note: 'client note' } }] });
    expect(m.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['payee'] });
    expect(m.body.results[0].entity).toMatchObject({ payee: 'Server', note: 'client note', version: 3 });
    // replay returns stored result
    const rep = await u.post(`${H}/sync`, { clientId: 'c1', ops: [{ opId: '4', entity: 'transaction', action: 'update', id: txId, baseVersion: 1, data: { payee: 'Other' } }] });
    expect(rep.body.results[0].entity.version).toBe(3);
    const ahead = await u.post(`${H}/sync`, { clientId: 'c1', ops: [{ opId: '5', entity: 'transaction', action: 'update', id: txId, baseVersion: 99, data: { note: 'z' } }] });
    expect(ahead.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    const noop = await u.post(`${H}/sync`, { clientId: 'c1', ops: [{ opId: '6', entity: 'transaction', action: 'update', id: txId, baseVersion: 3, data: { note: 'client note' } }] });
    expect(noop.body.results[0].entity.version).toBe(3);
    const del = await u.post(`${H}/sync`, { clientId: 'c1', ops: [
      { opId: '7', entity: 'transaction', action: 'delete', id: txId, baseVersion: 1 },
      { opId: '8', entity: 'transaction', action: 'delete', id: txId, baseVersion: 1 },
      { opId: '9', entity: 'transaction', action: 'update', id: txId, baseVersion: 3, data: { note: 'q' } },
      { opId: '10', entity: 'account', action: 'delete', id: acc.id, baseVersion: 1 },
    ] });
    expect(del.body.results.map((r: any) => [r.status, r.code ?? null])).toEqual([['applied', null], ['applied', null], ['rejected', 'NOT_FOUND'], ['applied', null]]);
    const ch = await u.get(`${H}/changes?since=0`);
    expect(ch.body.cursor).toBe(del.body.cursor);
    const t = ch.body.changes.find((c: any) => c.id === txId);
    expect(t).toMatchObject({ entity: 'transaction', deleted: true, data: null });
    const seqs = ch.body.changes.map((c: any) => c.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    const since = await u.get(`${H}/changes?since=${ch.body.cursor}`);
    expect(since.body.changes).toEqual([]);
    // budget via sync
    const b = await u.post(`${H}/sync`, { clientId: 'c2', ops: [{ opId: 'b', entity: 'budget', action: 'create', id: `2026-01:${food.id}`, data: { month: '2026-01', categoryId: food.id, limit: 10, rollover: false } }] });
    expect(b.body.results[0].status).toBe('applied');
    expect((await u.post(`${H}/sync`, { clientId: 'c2', ops: [{ opId: 'c', entity: 'budget', action: 'create', id: 'bad', data: { month: '2026-01', categoryId: food.id, limit: 10 } }] })).body.results[0].code).toBe('VALIDATION');
  });

  it('viewer ops are rejected FORBIDDEN', async () => {
    const { u, H, acc } = await setup();
    const v = await newUser(ts.base);
    await u.post(`${H}/members`, { email: v.email, role: 'viewer' });
    const r = await v.post(`${H}/sync`, { clientId: 'v', ops: [{ opId: '1', entity: 'account', action: 'update', id: acc.id, baseVersion: 1, data: { name: 'Z' } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN' });
    expect((await v.post(`${H}/sync`, { clientId: 'v', ops: 'x' })).status).toBe(400);
  });
});

describe('audit, snapshot, undo', () => {
  it('keeps a verifiable hash chain and supports undo', async () => {
    const { u, H, acc, food } = await setup();
    const t = (await u.post(`${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: acc.id, amount: 100, splits: [{ categoryId: food.id, amount: 100 }], payee: 'A' })).body;
    await u.patch(`${H}/transactions/${t.id}`, { payee: 'B' });
    const a = await u.get(`${H}/audit?after=0&limit=2`);
    expect(a.body.entries.length).toBe(2);
    expect(a.body.entries[0]).toMatchObject({ n: 1, actor: u.userId, source: 'rest', entity: 'account', action: 'create', before: null, prevHash: '0'.repeat(64) });
    expect(a.body.last).toBe(5);
    expect((await u.get(`${H}/audit/verify`)).body).toEqual({ ok: true, last: 5 });
    const snap = await u.get(`${H}/snapshot?seq=4`);
    expect(snap.body.transactions[0].payee).toBe('A');
    expect(snap.body.accounts[0].balance).toBe(900);
    expect((await u.get(`${H}/snapshot?seq=99`)).status).toBe(400);
    expect((await u.get(`${H}/snapshot?seq=0`)).body.accounts).toEqual([]);
    // undo update (seq 5)
    const un = await u.post(`${H}/undo`, { seq: 5 });
    expect(un.body.reverted[0].payee).toBe('A');
    expect((await u.post(`${H}/undo`, { seq: 5 })).body.error.code).toBe('ALREADY_UNDONE');
    // conflict: undo create of tx (seq 4) after later updates to payee
    const c = await u.post(`${H}/undo`, { seq: 4 });
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe('UNDO_CONFLICT');
    // undo of the undo (redo)
    const redo = await u.post(`${H}/undo`, { seq: un.body.seq });
    expect(redo.body.reverted[0].payee).toBe('B');
    // undo create of account in use -> IN_USE
    expect((await u.post(`${H}/undo`, { seq: 1 })).body.error.code).toBe('IN_USE');
    // delete & undo delete
    await u.del(`${H}/transactions/${t.id}`);
    const ch = await u.get(`${H}/changes?since=0`);
    const restored = await u.post(`${H}/undo`, { seq: ch.body.cursor });
    expect(restored.body.reverted[0].id).toBe(t.id);
    const log = await u.get(`${H}/audit?after=0&limit=1000`);
    expect(log.body.entries.at(-1).source).toBe('undo');
    expect((await u.get(`${H}/audit/verify`)).body.ok).toBe(true);
  });
});

describe('platform', () => {
  it('idempotency keys replay and mismatch', async () => {
    const { u, H } = await setup();
    const k = { 'Idempotency-Key': 'key-1' };
    const a = await u.post(`${H}/accounts`, { name: 'Idem', currency: 'USD' }, k);
    const b = await u.post(`${H}/accounts`, { currency: 'USD', name: 'Idem' }, k);
    expect(b.status).toBe(201);
    expect(b.body.id).toBe(a.body.id);
    expect(b.headers.get('idempotent-replayed')).toBe('true');
    const c = await u.post(`${H}/accounts`, { name: 'Other', currency: 'USD' }, k);
    expect(c.status).toBe(422);
    expect(c.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
    const e1 = await u.post(`${H}/accounts`, { name: 'Idem', currency: 'USD' }, { 'Idempotency-Key': 'k2' });
    expect(e1.status).toBe(409);
    const e2 = await u.post(`${H}/accounts`, { name: 'Idem', currency: 'USD' }, { 'Idempotency-Key': 'k2' });
    expect(e2.status).toBe(409);
    expect(e2.headers.get('idempotent-replayed')).toBe('true');
    expect((await u.post(`${H}/accounts`, { name: 'Z', currency: 'USD' }, { 'Idempotency-Key': '' })).status).toBe(400);
  });

  it('etags and conditional requests', async () => {
    const { u, H, acc } = await setup();
    const g = await u.get(`${H}/accounts/${acc.id}`);
    const tag = g.headers.get('etag')!;
    expect(tag).toMatch(/^"/);
    expect((await u.get(`${H}/accounts/${acc.id}`, { 'If-None-Match': tag })).status).toBe(304);
    const l = await u.get(`${H}/accounts`);
    expect((await u.get(`${H}/accounts`, { 'If-None-Match': l.headers.get('etag')! })).status).toBe(304);
    const p = await u.patch(`${H}/accounts/${acc.id}`, { name: 'New' }, { 'If-Match': '"nope"' });
    expect(p.status).toBe(412);
    expect(p.body.error.entity.id).toBe(acc.id);
    expect((await u.patch(`${H}/accounts/${acc.id}`, { name: 'New' }, { 'If-Match': tag })).status).toBe(200);
  });

  it('cursor pagination is stable', async () => {
    const { u, H, acc, food } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) {
      ids.push((await u.post(`${H}/transactions`, { type: 'expense', date: `2026-01-0${(i % 3) + 1}`, accountId: acc.id, amount: 1, splits: [{ categoryId: food.id, amount: 1 }], payee: 'x' })).body.id);
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    let first = true;
    for (;;) {
      const r: any = await u.get(`${H}/transactions?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      seen.push(...r.body.map((t: any) => t.id));
      if (first) {
        await u.post(`${H}/transactions`, { type: 'expense', date: '2026-01-09', accountId: acc.id, amount: 1, splits: [{ categoryId: food.id, amount: 1 }], payee: 'new' });
        first = false;
      }
      cursor = r.headers.get('x-next-cursor');
      if (!cursor) break;
    }
    expect(new Set(seen).size).toBe(seen.length);
    for (const id of ids) expect(seen).toContain(id);
    expect((await u.get(`${H}/transactions?cursor=abc.def`)).status).toBe(400);
    expect((await u.get(`${H}/transactions?cursor=abc&offset=1`)).status).toBe(400);
  });

  it('test clock and scheduler auto recurring', async () => {
    const { u, H, acc, food } = await setup();
    const c = client(ts.base);
    expect((await c.put('/api/__test/clock', { now: '2027-05-10T10:00:00Z' })).body.now).toBe('2027-05-10T10:00:00.000Z');
    await u.post(`${H}/recurring`, { template: { type: 'expense', accountId: acc.id, amount: 10, splits: [{ categoryId: food.id, amount: 10 }], payee: 'Sub' }, startDate: '2027-05-08', frequency: 'daily' });
    await u.patch(H, { autoRecurring: true });
    let n = 0;
    for (let i = 0; i < 40 && n < 3; i++) {
      await new Promise((r) => setTimeout(r, 100));
      n = (await u.get(`${H}/transactions`)).body.length;
    }
    expect(n).toBe(3);
    await c.put('/api/__test/clock', { now: '2027-05-12T00:00:01Z' });
    for (let i = 0; i < 40 && n < 5; i++) {
      await new Promise((r) => setTimeout(r, 100));
      n = (await u.get(`${H}/transactions`)).body.length;
    }
    expect(n).toBe(5);
    const audit = await u.get(`${H}/audit?after=0&limit=1000`);
    expect(audit.body.entries.some((e: any) => e.actor === 'system' && e.source === 'scheduler')).toBe(true);
    expect((await c.del('/api/__test/clock')).status).toBe(204);
  });

  it('live websocket notifies changes', async () => {
    const { u, hid, H } = await setup();
    const ws = new WebSocket(`ws://127.0.0.1:${ts.port}/api/households/${hid}/live?token=${u.token}`);
    const msgs: any[] = [];
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('ws error'));
    });
    ws.onmessage = (e) => msgs.push(JSON.parse(String(e.data)));
    await u.post(`${H}/accounts`, { name: 'Live', currency: 'USD' });
    for (let i = 0; i < 20 && !msgs.some((m) => m.type === 'changes'); i++) await new Promise((r) => setTimeout(r, 100));
    expect(msgs.some((m) => m.type === 'changes' && typeof m.cursor === 'number')).toBe(true);
    ws.close();
    const bad = new WebSocket(`ws://127.0.0.1:${ts.port}/api/households/${hid}/live?token=bad`);
    const err = await new Promise((resolve) => {
      bad.onerror = () => resolve('error');
      bad.onopen = () => resolve('open');
    });
    expect(err).toBe('error');
  });

  it('CORS preflight', async () => {
    const r = await fetch(ts.base + '/api/me', { method: 'OPTIONS', headers: { Origin: 'http://x', 'Access-Control-Request-Method': 'GET' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-headers')).toContain('Authorization');
  });
});

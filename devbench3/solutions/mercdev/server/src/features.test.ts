import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { T, HHApi } from './test/harness.js';

const t = new T();
beforeAll(() => t.start());
afterAll(() => t.stop());

async function setup(plan: 'free' | 'plus' | 'family' = 'family') {
  const h = await t.hh();
  h.setPlan(plan);
  const acc = await h.account('Cash', 'USD', 10000);
  const food = await h.category('Food');
  const fun = await h.category('Fun');
  const pay = await h.category('Pay', 'income');
  return { h, acc, food, fun, pay };
}

describe('audit, snapshot, undo', () => {
  it('chains hashes, snapshots history and undoes', async () => {
    const { h, acc, food } = await setup();
    const tx = await h.tx(acc.id, food.id, 500);
    await h.patch(`/transactions/${tx.id}`, { note: 'n1' });
    await h.patch(`/transactions/${tx.id}`, { payee: 'P2' });
    const audit = await h.get('/audit?after=0&limit=1000');
    expect(audit.body.entries.map((e: any) => e.n)).toEqual(audit.body.entries.map((_: any, i: number) => i + 1));
    expect(audit.body.entries[0].prevHash).toBe('0'.repeat(64));
    expect((await h.get('/audit/verify')).body).toMatchObject({ ok: true });
    const seqTx = 5; // acc, food, fun, pay, tx
    const snap = await h.get(`/snapshot?seq=${seqTx}`);
    expect(snap.body.transactions[0].note).toBe('');
    expect(snap.body.accounts[0].balance).toBe(9500);
    expect((await h.get('/snapshot?seq=999')).status).toBe(400);
    expect((await h.get('/snapshot?seq=0')).body.accounts).toEqual([]);
    const u = await h.post('/undo', { seq: 6 });
    expect(u.body.reverted[0].note).toBe('');
    expect(u.body.reverted[0].payee).toBe('P2');
    expect((await h.post('/undo', { seq: 6 })).body.error.code).toBe('ALREADY_UNDONE');
    expect((await h.post('/undo', { seq: 5 })).body.error).toMatchObject({ code: 'UNDO_CONFLICT' });
    await h.del(`/transactions/${tx.id}`);
    const del = await h.post('/undo', { seq: 9 });
    expect(del.body.reverted[0]).toMatchObject({ id: tx.id, payee: 'P2' });
    const vw = await h.member('viewer');
    expect((await vw.api.post('/undo', { seq: 1 })).status).toBe(403);
    expect((await vw.api.get('/audit')).status).toBe(403);
  });
});

describe('undo of delete restores the saved state', () => {
  it('keeps server fields and does not rerun rules', async () => {
    const { h, acc, food } = await setup();
    const sav = await h.account('Savings');
    await h.post('/rules', { name: 'T', priority: 1, conditions: [{ field: 'type', op: 'eq', value: 'transfer' }], actions: [{ type: 'setPayee', value: 'RULED' }] });
    const tr = (await h.post('/transactions', { type: 'transfer', date: '2026-03-01', accountId: acc.id, toAccountId: sav.id, amount: 100 })).body;
    await h.patch(`/transactions/${tr.id}`, { payee: 'manual' });
    await h.del(`/transactions/${tr.id}`);
    const seq = (await h.get('/changes?since=0')).body.cursor;
    const u = await h.post('/undo', { seq });
    expect(u.body.reverted[0]).toMatchObject({ id: tr.id, payee: 'manual' });
    await h.post('/recurring', { template: { type: 'expense', accountId: acc.id, amount: 5, splits: [{ categoryId: food.id, amount: 5 }], payee: 'Gym' }, startDate: '2026-01-01', frequency: 'monthly' });
    const gen = (await h.post('/recurring/run', { until: '2026-01-01' })).body.created[0];
    await h.del(`/transactions/${gen.id}`);
    const seq2 = (await h.get('/changes?since=0')).body.cursor;
    expect((await h.post('/undo', { seq: seq2 })).body.reverted[0].recurringId).toBe(gen.recurringId);
  });
});

describe('rules, tags, search', () => {
  it('applies rules on create and in bulk', async () => {
    const { h, acc, food, fun } = await setup();
    const r1 = await h.post('/rules', { name: 'Shop', priority: 1, conditions: [{ field: 'payee', op: 'regex', value: '^amz' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 33 }, { categoryId: fun.id, percent: 67 }] }, { type: 'addTag', tag: 'Online' }] });
    expect(r1.status).toBe(201);
    expect((await h.post('/rules', { name: 'bad', priority: 1, conditions: [{ field: 'payee', op: 'regex', value: '(?=x)' }], actions: [{ type: 'setPayee', value: 'x' }] })).status).toBe(400);
    const created = await h.post('/transactions', { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 1001, payee: 'AMZ market' });
    expect(created.body.splits).toEqual([{ categoryId: food.id, amount: 330 }, { categoryId: fun.id, amount: 671 }]);
    expect(created.body.tags).toEqual(['online']);
    const explicit = await h.tx(acc.id, food.id, 50, '2026-03-03', 'expense', { payee: 'amz' });
    expect(explicit.tags).toEqual([]);
    await h.post('/rules', { name: 'Note', priority: 2, conditions: [{ field: 'amount', op: 'lte', value: 100 }, { field: 'weekday', op: 'in', value: [1, 2, 3, 4, 5, 6, 7] }], actions: [{ type: 'appendNote', text: ' small' }], stop: true });
    const dry = await h.post('/rules/apply', { from: '2026-03-01', to: '2026-03-31' });
    expect(dry.body.matched).toHaveLength(1);
    expect((await h.get(`/transactions/${explicit.id}`)).body.note).toBe('');
    const wet = await h.post('/rules/apply', { from: '2026-03-01', to: '2026-03-31', dryRun: false });
    expect(wet.body.matched[0].after.note).toBe(' small');
    expect((await h.get('/tags')).body).toEqual([{ tag: 'amz', count: 0 }].slice(1).concat([{ tag: 'online', count: 2 }]));
    const s = await h.get('/search?q=' + encodeURIComponent('tag:online -payee:market OR (amount:>=10 date:2026-03 category:food)'));
    expect(s.body.total).toBeGreaterThanOrEqual(1);
    expect((await h.get('/search?q=foo:bar')).status).toBe(400);
    expect((await h.get('/search?q=account:Nope')).status).toBe(400);
    const page = await h.get('/search?q=&limit=1');
    expect(page.body.nextCursor).toBeTruthy();
    const page2 = await h.get('/search?limit=1&cursor=' + encodeURIComponent(page.body.nextCursor));
    expect(page2.body.items[0].id).not.toBe(page.body.items[0].id);
    const free = await setup('free');
    for (let i = 0; i < 3; i++) await free.h.post('/rules', { name: 'r' + i, priority: i, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'setPayee', value: 'x' }] });
    expect((await free.h.post('/rules', { name: 'r4', priority: 1, conditions: [{ field: 'type', op: 'eq', value: 'expense' }], actions: [{ type: 'setPayee', value: 'x' }] })).body.error.limit).toBe('rules');
  });
});

describe('shared expenses', () => {
  it('computes shares and settlement transfers', async () => {
    const { h, acc, food } = await setup('plus');
    const m = await h.member('editor');
    const me = h.user.id;
    const tx = await h.post('/transactions', { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 1000, splits: [{ categoryId: food.id, amount: 1000 }], payee: 'Dinner', shared: { paidBy: me, mode: 'percent', parts: [{ userId: me, value: 33.33 }, { userId: m.id, value: 66.67 }] } });
    expect(tx.body.shared.parts.map((p: any) => p.share)).toEqual([333, 667]);
    const eq = await h.post('/transactions', { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 101, splits: [{ categoryId: food.id, amount: 101 }], payee: 'x', shared: { paidBy: m.id, mode: 'equal', parts: [{ userId: me }, { userId: m.id }] } });
    expect(eq.body.shared.parts.map((p: any) => p.share)).toEqual([51, 50]);
    const s = await h.get('/settle');
    expect(s.body.balances).toEqual([{ userId: me, paid: 1000, owed: 384, net: 616 }, { userId: m.id, paid: 101, owed: 717, net: -616 }]);
    expect(s.body.transfers).toEqual([{ from: m.id, to: me, amount: 616 }]);
    const p = await h.post('/settle/payments', { from: m.id, to: me, amount: 616, date: '2026-03-05' });
    expect(p.status).toBe(201);
    expect((await h.get('/settle')).body.transfers).toEqual([]);
    expect((await h.del(`/members/${m.id}`)).body.error.code).toBe('IN_USE');
    expect((await h.post('/sync', { clientId: 'x', ops: [{ opId: '1', entity: 'settlement', action: 'update', id: p.body.id, baseVersion: 1, data: { amount: 1 } }] })).body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
  });
});

describe('periods and reconciliation', () => {
  it('blocks writes in closed periods and reconciled ranges', async () => {
    const { h, acc, food } = await setup();
    const old = await h.tx(acc.id, food.id, 100, '2025-01-10');
    expect((await h.put('/period', { closedThrough: '2025-01' })).body.closedThrough).toBe('2025-01');
    expect((await h.patch(`/transactions/${old.id}`, { note: 'x' })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await h.post('/transactions', { type: 'expense', date: '2025-01-05', accountId: acc.id, amount: 1, splits: [{ categoryId: food.id, amount: 1 }], payee: 'x' })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await h.put('/rates/EUR/2025-01-01', { rate: '1.1' })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await h.patch(`/accounts/${acc.id}`, { openingBalance: 1 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await h.put('/period', { closedThrough: '2999-01' })).status).toBe(400);
    await h.put('/period', { closedThrough: null });
    const mis = await h.post(`/accounts/${acc.id}/reconcile`, { date: '2025-02-01', balance: 1 });
    expect(mis.body.error).toMatchObject({ code: 'RECONCILE_MISMATCH', expected: 9900, difference: -9899 });
    const ok = await h.post(`/accounts/${acc.id}/reconcile`, { date: '2025-02-01', balance: 9900 });
    expect(ok.body.reconciledThrough).toBe('2025-02-01');
    expect((await h.patch(`/transactions/${old.id}`, { amount: 5, splits: [{ categoryId: food.id, amount: 5 }] })).body.error.code).toBe('RECONCILED');
    expect((await h.patch(`/transactions/${old.id}`, { note: 'ok' })).status).toBe(200);
    expect((await h.del(`/accounts/${acc.id}/reconcile`)).body.reconciledThrough).toBeNull();
  });
});

describe('access restrictions', () => {
  it('hides invisible accounts everywhere', async () => {
    const { h, acc, food } = await setup('plus');
    const secret = await h.account('Secret');
    await h.tx(secret.id, food.id, 100);
    await h.tx(acc.id, food.id, 200);
    const m = await h.member('editor');
    const ch0 = await m.api.get('/changes?since=0');
    const r = await h.put(`/members/${m.id}/access`, { accounts: [acc.id] });
    expect(r.body).toMatchObject({ userId: m.id, accounts: [acc.id] });
    expect((await m.api.get(`/changes?since=${ch0.body.cursor}`)).status).toBe(410);
    expect((await m.api.get('/accounts')).body.map((a: any) => a.id)).toEqual([acc.id]);
    expect((await m.api.get(`/accounts/${secret.id}`)).status).toBe(404);
    expect((await m.api.get('/transactions')).body).toHaveLength(1);
    expect((await m.api.post('/transactions', { type: 'expense', date: '2026-03-01', accountId: secret.id, amount: 1, splits: [{ categoryId: food.id, amount: 1 }], payee: 'x' })).status).toBe(404);
    expect((await m.api.post('/recurring/run', { until: '2026-01-01' })).status).toBe(403);
    const own = await m.api.post('/accounts', { name: 'Mine', currency: 'USD' });
    expect((await h.get('/members')).body.find((x: any) => x.userId === m.id).accounts).toContain(own.body.id);
    const ch = await m.api.get('/changes?since=0');
    expect(ch.body.changes.some((c: any) => c.entity === 'access')).toBe(true);
    expect(ch.body.changes.some((c: any) => c.id === secret.id)).toBe(false);
    expect((await m.api.get('/reports/cashflow?from=2026-03&to=2026-03')).body.months[0].expense).toBe(200);
  });
});

describe('account lifecycle', () => {
  it('transfers ownership, exports, backs up and deletes', async () => {
    const { h, acc, food } = await setup('plus');
    await h.tx(acc.id, food.id, 300);
    await h.put('/rates/EUR/2026-01-01', { rate: '1.25' });
    const backup = await h.get('/backup');
    expect(backup.body.format).toBe('fb-backup/1');
    const restored = await t.req('POST', '/api/households/restore', backup.body, h.token);
    expect(restored.status).toBe(201);
    const b2 = await t.req('GET', `/api/households/${restored.body.id}/backup`, undefined, h.token);
    const norm = (b: any) => JSON.stringify({ ...b, accounts: b.accounts.map((x: any) => ({ ...x, id: 0 })), categories: b.categories.map((x: any) => ({ ...x, id: 0 })), transactions: b.transactions.map((x: any) => ({ ...x, id: 0, accountId: 0, splits: x.splits.map((s: any) => ({ ...s, categoryId: 0 })) })) });
    expect(norm(b2.body)).toBe(norm(backup.body));
    expect((await t.req('POST', '/api/households/restore', { format: 'fb-backup/1', household: { name: 'x', baseCurrency: 'USD' }, transactions: [{ id: crypto.randomUUID(), type: 'expense', accountId: crypto.randomUUID() }] }, h.token)).status).toBe(400);
    const m = await h.member('editor');
    expect((await t.req('DELETE', '/api/me', { password: 'password1' }, h.token)).body.error.code).toBe('OWNER_MUST_TRANSFER');
    const tr = await h.post('/transfer-ownership', { userId: m.id });
    expect(tr.body.role).toBe('editor');
    const ex = await t.req('GET', '/api/me/export', undefined, h.token);
    expect(ex.body.households.length).toBeGreaterThanOrEqual(2);
    expect((await h.post('/leave')).status).toBe(204);
    expect((await t.req('DELETE', '/api/me', { password: 'bad' }, h.token)).status).toBe(401);
    expect((await t.req('DELETE', '/api/me', { password: 'password1' }, h.token)).status).toBe(204);
    expect((await t.req('GET', '/api/me', undefined, h.token)).status).toBe(401);
    expect((await m.api.post('/leave')).body.error.code).toBe('OWNER_MUST_TRANSFER');
  });
});

describe('report builder', () => {
  it('groups, sorts and totals postings', async () => {
    const { h, acc, food, fun, pay } = await setup();
    await h.post('/transactions', { type: 'expense', date: '2026-03-02', accountId: acc.id, amount: 300, splits: [{ categoryId: food.id, amount: 100 }, { categoryId: fun.id, amount: 200 }], payee: ' Shop ', tags: ['a', 'b'] });
    await h.tx(acc.id, pay.id, 1000, '2026-04-01', 'income');
    const q = await h.post('/reports/query', { from: '2026-01-01', to: '2026-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count', 'avg', 'min', 'max'], sort: [{ by: 'sum', dir: 'asc' }] });
    expect(q.body.rows).toEqual([
      { keys: { month: '2026-03', type: 'expense' }, sum: -300, count: 2, avg: -150, min: -200, max: -100 },
      { keys: { month: '2026-04', type: 'income' }, sum: 1000, count: 1, avg: 1000, min: 1000, max: 1000 },
    ]);
    expect(q.body.totals).toEqual({ sum: 700, count: 3, avg: 233, min: -200, max: 1000 });
    const tags = await h.post('/reports/query', { from: '2026-01-01', to: '2026-12-31', groupBy: ['tag'], measures: ['count'], filter: 'type:expense', limit: 1 });
    expect(tags.body).toMatchObject({ rows: [{ keys: { tag: 'a' }, count: 2 }], truncated: true, totals: { count: 2 } });
    const pw = await h.post('/reports/query', { from: '2026-01-01', to: '2026-12-31', groupBy: ['payee', 'week', 'category', 'account'], measures: ['sum'] });
    expect(pw.status).toBe(400);
    const pw2 = await h.post('/reports/query', { from: '2026-01-01', to: '2026-12-31', groupBy: ['payee', 'week'], measures: ['sum'] });
    expect(pw2.body.rows[0].keys).toEqual({ payee: 'shop', week: '2026-W10' });
    expect((await h.post('/reports/query', { from: '2026-01-01', to: '2026-01-02', measures: ['sum'], extra: 1 })).status).toBe(400);
    expect((await h.post('/reports/query', { from: '2027-01-01', to: '2027-01-02', measures: ['avg', 'sum'] })).body).toEqual({ rows: [], totals: { avg: null, sum: 0 }, truncated: false });
  });
});

describe('investments and loans', () => {
  it('tracks FIFO lots, holdings and balance', async () => {
    const { h, acc } = await setup();
    const buy = (date: string, q: string, price: number, side = 'buy', fee = 0) => h.post('/trades', { accountId: acc.id, date, symbol: 'ACME', side, quantity: q, price, fee });
    expect((await buy('2026-01-02', '10', 1000, 'buy', 50)).body.quantity).toBe('10.000000');
    await buy('2026-01-05', '5', 1200);
    expect((await buy('2026-01-03', '20', 1000, 'sell')).body.error.code).toBe('INSUFFICIENT_QUANTITY');
    await buy('2026-01-10', '12', 1500, 'sell', 10);
    await h.put('/prices/ACME/2026-01-10', { price: 1600 });
    const hold = await h.get(`/accounts/${acc.id}/holdings?asOf=2026-01-31`);
    expect(hold.body.realized).toBe(17990 - 10050 - 2400);
    expect(hold.body.positions[0]).toMatchObject({ symbol: 'ACME', quantity: '3.000000', cost: 3600, marketValue: 4800, unrealized: 1200 });
    expect((await h.get(`/accounts/${acc.id}`)).body.balance).toBe(10000 - 10050 - 6000 + 17990);
    const nw = await h.get('/reports/networth?from=2026-01&to=2026-01');
    expect(nw.body.months[0].value).toBe(10000 - 10050 - 6000 + 17990 + 4800);
    const plus = await setup('plus');
    expect((await plus.h.post('/trades', { accountId: plus.acc.id, date: '2026-01-02', symbol: 'X', side: 'buy', quantity: '1', price: 1 })).body.error.code).toBe('PLAN_REQUIRED');
    const tr = (await h.get('/trades')).body[0];
    expect((await h.patch(`/trades/${tr.id}`, { price: 5 })).status).toBe(400);
    expect((await h.del(`/accounts/${acc.id}`)).body.error.code).toBe('IN_USE');
  });

  it('computes exact loan schedules', async () => {
    const { h } = await setup();
    const l = await h.post('/loans', { name: 'Car', principal: 100000, annualRate: '12', termMonths: 2, firstPaymentDate: '2026-01-31' });
    const s = await h.get(`/loans/${l.body.id}/schedule`);
    expect(s.body).toMatchObject({ payment: 50751, totalInterest: 1502, payoffDate: '2026-02-28' });
    expect(s.body.rows[1]).toMatchObject({ n: 2, interest: 502, payment: 50751, balance: 0 });
    const z = await h.post('/loans', { name: 'Zero', principal: 1200, annualRate: '0', termMonths: 12, firstPaymentDate: '2026-01-15', extra: [{ date: '2026-02-01', amount: 500 }] });
    const zs = await h.get(`/loans/${z.body.id}/schedule`);
    expect(zs.body.rows[1]).toMatchObject({ extra: 500, balance: 500 });
    expect(zs.body.payoffDate).toBe('2026-07-15');
  });
});

describe('family office', () => {
  it('entities, ownership, assets, funds, look-through', async () => {
    const { h, acc } = await setup();
    const ent = async (name: string, type = 'llc', taxId: string | null = null) => (await h.post('/entities', { name, type, taxId })).body;
    const me = await ent('Me', 'individual');
    const hold = await ent('Holding');
    const sub = await ent('Sub');
    expect((await h.post('/entities', { name: 'holding', type: 'llc' })).body.error.code).toBe('DUPLICATE_NAME');
    await h.post('/ownerships', { ownerId: me.id, ownedId: hold.id, percent: '100.00', from: '2020-01-01' });
    await h.post('/ownerships', { ownerId: hold.id, ownedId: sub.id, percent: '60', from: '2020-01-01' });
    expect((await h.post('/ownerships', { ownerId: sub.id, ownedId: hold.id, percent: '10', from: '2020-01-01' })).body.error.code).toBe('OWNERSHIP_CYCLE');
    expect((await h.post('/ownerships', { ownerId: me.id, ownedId: sub.id, percent: '50', from: '2021-01-01' })).body.error.code).toBe('OWNERSHIP_EXCEEDS');
    expect((await h.post('/ownerships', { ownerId: hold.id, ownedId: me.id, percent: '5', from: '2021-01-01' })).status).toBe(400);
    await h.patch(`/accounts/${acc.id}`, { entityId: sub.id });
    const house = await h.post('/assets', { name: 'House', kind: 'real_estate', entityId: hold.id, currency: 'USD', acquiredDate: '2020-01-01', acquisitionCost: 50000 });
    await h.post('/valuations', { assetId: house.body.id, date: '2025-01-01', value: 70000 });
    expect((await h.post('/valuations', { assetId: house.body.id, date: '2025-01-01', value: 1 })).body.error.code).toBe('DUPLICATE');
    expect((await h.get(`/assets/${house.body.id}/value?asOf=2026-01-01`)).body).toMatchObject({ value: 70000, held: true, gain: 20000, realized: null });
    const nw = await h.get(`/entities/${me.id}/networth?asOf=2026-06-01`);
    expect(nw.body).toMatchObject({ direct: 0, total: 70000 + 6000 });
    expect(nw.body.holdings).toEqual(expect.arrayContaining([{ entityId: sub.id, effectivePercent: '60.000000', value: 6000 }]));
    expect((await h.get('/structure?asOf=2026-01-01')).body.entities.find((e: any) => e.id === sub.id).owners).toEqual([{ ownerId: hold.id, percent: '60' }]);
    const fund = await h.post('/assets', { name: 'Fund', kind: 'private_fund', currency: 'USD', acquiredDate: '2024-01-01', acquisitionCost: 0, commitment: 100000 });
    await h.post('/fundflows', { assetId: fund.body.id, date: '2024-01-01', type: 'call', amount: 50000 });
    await h.post('/fundflows', { assetId: fund.body.id, date: '2025-01-01', type: 'distribution', amount: 20000 });
    await h.post('/valuations', { assetId: fund.body.id, date: '2025-01-01', value: 40000 });
    const f = await h.get(`/assets/${fund.body.id}/fund?asOf=2025-01-01`);
    expect(f.body).toMatchObject({ called: 50000, unfunded: 50000, dpi: '0.4000', tvpi: '1.2000', rvpi: '0.8000' });
    expect(f.body.irr).toMatch(/^0\.19/);
    expect((await h.post('/fundflows', { assetId: house.body.id, date: '2024-01-01', type: 'call', amount: 1 })).status).toBe(400);
    expect((await h.del(`/entities/${hold.id}`)).body.error.code).toBe('IN_USE');
  });

  it('performance, payables and forecast', async () => {
    const { h, acc, food } = await setup('family');
    h.setPlan('family');
    const sav = await h.account('Savings', 'USD', 0);
    await h.post('/transactions', { type: 'transfer', date: '2026-01-01', accountId: acc.id, toAccountId: sav.id, amount: 1000 });
    const perf = await h.get(`/accounts/${sav.id}/performance?from=2026-01&to=2026-01`);
    expect(perf.body.months[0]).toMatchObject({ bmv: 0, emv: 1000, flows: 1000, return: '0.000000' });
    const vendor = await h.post('/vendors', { name: 'ACME', country: 'FR', iban: 'FR76 3000 6000 0112 3456 7890 189', defaultCategoryId: food.id });
    expect(vendor.body.iban).toBe('FR7630006000011234567890189');
    expect((await h.post('/vendors', { name: 'B', country: 'FR', iban: 'FR7630006000011234567890188' })).status).toBe(400);
    await h.put('/approval-policy', { rules: [{ minAmount: 0, approvals: 1 }] });
    const today = new Date().toISOString().slice(0, 10);
    const bill = await h.post('/bills', { vendorId: vendor.body.id, accountId: acc.id, number: 'INV-1', issueDate: today, dueDate: today, amount: 2500 });
    expect(bill.body).toMatchObject({ status: 'draft', categoryId: food.id });
    expect((await h.post(`/bills/${bill.body.id}/submit`)).body).toMatchObject({ status: 'pending', requiredApprovals: 1 });
    expect((await h.post(`/bills/${bill.body.id}/approve`)).body.error.code).toBe('SELF_APPROVAL');
    const m = await h.member('editor');
    expect((await m.api.post(`/bills/${bill.body.id}/approve`)).body.status).toBe('approved');
    const fc = await h.get(`/accounts/${acc.id}/forecast?from=${today}&to=${today}`);
    expect(fc.body.points[0].events.map((e: any) => e.source)).toContain('bill');
    const paid = await h.post(`/bills/${bill.body.id}/pay`, { date: today });
    expect(paid.body.status).toBe('paid');
    expect((await h.del(`/transactions/${paid.body.transactionId}`)).body.error.code).toBe('IN_USE');
    expect((await h.patch(`/bills/${bill.body.id}`, { amount: 1 })).body.error.code).toBe('BILL_LOCKED');
    expect((await h.get(`/accounts/${acc.id}/forecast?from=2026-01-01&to=2027-06-01`)).status).toBe(400);
  });

  it('tax calculators', async () => {
    const { h } = await setup();
    const n = await h.post('/tax/ru/ndfl', { year: 2026, resident: true, main: 300000000, investment: 0 });
    expect(n.body).toMatchObject({ total: 40200000, main: { parts: [{ rate: 13, amount: 240000000 }, { rate: 15, amount: 60000000 }] } });
    expect((await h.post('/tax/ru/ndfl', { year: 2024, resident: true, main: 1, investment: 0 })).body.error.code).toBe('UNSUPPORTED_YEAR');
    expect((await h.post('/tax/ru/ndfl', { year: 2025, resident: false, main: 1, investment: 5 })).body.error.code).toBe('UNSUPPORTED');
    const ir = await h.post('/tax/fr/ir', { year: 2025, income: 30000, situation: 'single', parts: '1' });
    expect(ir.body).toMatchObject({ gross: 2104, decote: 0, net: 2104, capApplied: false });
    const ifi = await h.post('/tax/fr/ifi', { year: 2026, assets: [{ value: 2000000, mainResidence: false }], debts: 0 });
    expect(ifi.body).toMatchObject({ netTaxable: 2000000, gross: 7400, decote: 0, tax: 7400 });
  });

  it('accounting: books, entries, closing, FEC, consolidation', async () => {
    const { h } = await setup();
    const parent = (await h.post('/entities', { name: 'Parent SA', type: 'llc', taxId: '732829320' })).body;
    const child = (await h.post('/entities', { name: 'Child SA', type: 'llc', taxId: '732829320' })).body;
    await h.post('/ownerships', { ownerId: parent.id, ownedId: child.id, percent: '80', from: '2020-01-01' });
    expect((await h.put(`/entities/${parent.id}/books`, { framework: 'fr', currency: 'USD' })).status).toBe(400);
    expect((await h.put(`/entities/${parent.id}/books`, { framework: 'fr', currency: 'EUR' })).body.closedYears).toEqual([]);
    await h.put(`/entities/${child.id}/books`, { framework: 'fr', currency: 'EUR' });
    expect((await h.post(`/entities/${parent.id}/chart`, { code: '5121', name: 'BNP' })).status).toBe(201);
    const e1 = await h.post(`/entities/${parent.id}/entries`, { date: '2025-03-01', journal: 'VE', label: 'Sale', pieceRef: 'F1', lines: [{ account: '411', debit: 12000, credit: 0 }, { account: '706', debit: 0, credit: 10000 }, { account: '44571', debit: 0, credit: 2000 }] });
    expect(e1.body.number).toBe(1);
    expect((await h.post(`/entities/${parent.id}/entries`, { date: '2025-03-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [{ account: '512', debit: 1, credit: 0 }, { account: '706', debit: 0, credit: 1 }] })).status).toBe(400);
    expect((await h.post(`/entities/${parent.id}/entries`, { date: '2025-03-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [{ account: '5121', debit: 2, credit: 0 }, { account: '706', debit: 0, credit: 1 }] })).body.error).toMatchObject({ code: 'UNBALANCED', difference: 1 });
    await h.post(`/entities/${parent.id}/entries`, { date: '2025-04-01', journal: 'AC', label: 'Rent', pieceRef: 'R1', lines: [{ account: '613', debit: 3000, credit: 0 }, { account: '5121', debit: 0, credit: 3000 }] });
    await h.post(`/entities/${parent.id}/entries`, { date: '2025-05-01', journal: 'OD', label: 'Loan to child', pieceRef: 'L1', lines: [{ account: '455', debit: 500, credit: 0, partnerId: child.id }, { account: '5121', debit: 0, credit: 500 }] });
    await h.post(`/entities/${child.id}/entries`, { date: '2025-01-01', journal: 'OD', label: 'Capital', pieceRef: 'C1', lines: [{ account: '512', debit: 1000, credit: 0 }, { account: '101', debit: 0, credit: 1000 }] });
    const rev = await h.post(`/entities/${parent.id}/entries/${e1.body.id}/reverse`, { date: '2025-03-02' });
    expect(rev.body.label).toBe('Extourne 1');
    expect((await h.post(`/entities/${parent.id}/entries/${e1.body.id}/reverse`, { date: '2025-03-02' })).body.error.code).toBe('ALREADY_REVERSED');
    expect((await h.del(`/entities/${parent.id}/entries/${e1.body.id}`)).body.error.code).toBe('ENTRY_IMMUTABLE');
    const tb = await h.get(`/entities/${parent.id}/trial-balance?from=2025-01-01&to=2025-12-31`);
    expect(tb.body.totals.debit).toBe(tb.body.totals.credit);
    expect((await h.get(`/entities/${parent.id}/income-statement?year=2025`)).body).toEqual({ year: 2025, revenue: 0, expenses: 3000, result: -3000 });
    expect((await h.get(`/entities/${parent.id}/vat?from=2025-01-01&to=2025-12-31`)).body).toEqual({ collected: 0, deductible: 0, net: 0 });
    expect((await h.get(`/entities/${parent.id}/fec?year=2025`)).body.error.code).toBe('YEAR_OPEN');
    const close = await h.post(`/entities/${parent.id}/close-year`, { year: 2025 });
    expect(close.body.entries[0].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['613', 0, 3000], ['129', 3000, 0]]);
    expect((await h.post(`/entities/${parent.id}/entries`, { date: '2025-06-01', journal: 'OD', label: 'x', pieceRef: 'x', lines: [{ account: '5121', debit: 1, credit: 0 }, { account: '706', debit: 0, credit: 1 }] })).body.error.code).toBe('YEAR_CLOSED');
    const fec = await fetch(`${t.base}/api/households/${h.hid}/entities/${parent.id}/fec?year=2025`, { headers: { Authorization: `Bearer ${h.token}` } });
    expect(fec.headers.get('content-disposition')).toContain('732829320FEC20251231.txt');
    const text = await fec.text();
    expect(text.split('\r\n')[0]).toMatch(/^JournalCode\|JournalLib/);
    expect(text).toContain('|120,00|0,00|');
    const cons = await h.get(`/consolidation?parentId=${parent.id}&year=2025`);
    expect(cons.body.perimeter).toEqual([{ entityId: parent.id, interest: '100.000000' }, { entityId: child.id, interest: '80.000000' }]);
    expect(cons.body.minorityInterests).toEqual([{ entityId: child.id, amount: 200 }]);
    expect(cons.body.intercompany).toEqual([{ a: [parent.id, child.id].sort()[0], b: [parent.id, child.id].sort()[1], difference: 500 }]);
    const ru = (await h.post('/entities', { name: 'OOO', type: 'llc' })).body;
    await h.put(`/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' });
    await h.post(`/entities/${ru.id}/entries`, { date: '2025-02-01', journal: 'VE', label: 'Выручка', pieceRef: '1', lines: [{ account: '62', debit: 1200, credit: 0 }, { account: '90.01', debit: 0, credit: 1200 }] });
    await h.post(`/entities/${ru.id}/entries`, { date: '2025-02-01', journal: 'VE', label: 'НДС', pieceRef: '1', lines: [{ account: '90.03', debit: 200, credit: 0 }, { account: '68.02', debit: 0, credit: 200 }] });
    expect((await h.get(`/entities/${ru.id}/income-statement?year=2025`)).body.result).toBe(1000);
    const rc = await h.post(`/entities/${ru.id}/close-year`, { year: 2025 });
    expect(rc.body.entries).toHaveLength(2);
    expect(rc.body.entries[1].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['99', 1000, 0], ['84', 0, 1000]]);
  });

  it('documents', async () => {
    const { h } = await setup();
    const b64 = Buffer.from('hello').toString('base64');
    const d = await h.post('/documents', { name: 'a.txt', folder: '/legal/2026', mime: 'text/plain', content: b64 });
    expect(d.body).toMatchObject({ version: 1, size: 5 });
    expect((await h.post('/documents', { name: 'A.TXT', folder: '/legal/2026', mime: 'text/plain', content: b64 })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await h.post('/documents', { name: 'b', mime: 'text/plain', content: 'not base64!' })).status).toBe(400);
    const same = await h.req('PUT', `/documents/${d.body.id}/content`, { content: b64 });
    expect(same.body.version).toBe(1);
    const v2 = await h.req('PUT', `/documents/${d.body.id}/content`, { content: Buffer.from('world!').toString('base64') });
    expect(v2.body.version).toBe(2);
    const c1 = await fetch(`${t.base}/api/households/${h.hid}/documents/${d.body.id}/content?version=1`, { headers: { Authorization: `Bearer ${h.token}` } });
    expect(await c1.text()).toBe('hello');
    expect((await h.get('/documents?folder=/legal&recursive=true')).body).toHaveLength(1);
    expect((await h.get('/documents?folder=/legal')).body).toHaveLength(0);
    expect((await h.get(`/documents/${d.body.id}/versions`)).body).toHaveLength(2);
    await h.patch(`/documents/${d.body.id}`, { legalHold: true });
    expect((await h.del(`/documents/${d.body.id}`)).body.error.code).toBe('LEGAL_HOLD');
    const big = Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64');
    expect((await h.post('/documents', { name: 'big', mime: 'application/pdf', content: big })).status).toBe(413);
  });

  it('calendar and reminders', async () => {
    const { h } = await setup();
    const ev = await h.post('/events', { title: 'Board', kind: 'meeting', start: '2026-03-29T02:30', timezone: 'Europe/Paris', durationMinutes: 60, recurrence: { freq: 'monthly', interval: 1, count: 3 }, reminders: [15, 60] });
    expect(ev.body.reminders).toEqual([60, 15]);
    const cal = await h.get('/calendar?from=2026-03-01T00:00:00Z&to=2026-06-30T00:00:00Z');
    expect(cal.body.map((x: any) => x.startUtc)).toEqual(['2026-03-29T01:30:00.000Z', '2026-04-29T00:30:00.000Z', '2026-05-29T00:30:00.000Z']);
    await h.post(`/events/${ev.body.id}/complete`, { occurrence: 1 });
    const again = await h.post(`/events/${ev.body.id}/complete`, { occurrence: 1 });
    expect(again.body).toMatchObject({ completed: [1], version: 2 });
    const rem = await h.get('/reminders?from=2026-03-01T00:00:00Z&to=2026-06-30T00:00:00Z');
    expect(rem.body).toHaveLength(4);
    expect((await h.post(`/events/${ev.body.id}/complete`, { occurrence: 3 })).status).toBe(400);
    expect((await h.post('/events', { title: 'x', kind: 'deadline', start: '2026-01-01T10:00', durationMinutes: 5 })).status).toBe(400);
  });
});

describe('legal', () => {
  it('refuses, escalates and books lawyers', async () => {
    const { h } = await setup();
    const refused = await h.post('/legal/consultations', { question: 'Как уклониться от налогов в России?' });
    expect(refused.body).toMatchObject({ status: 'refused', jurisdiction: 'ru', answer: null });
    expect((await h.post('/legal/consultations', { question: 'What about inheritance?' })).body.error.code).toBe('JURISDICTION_REQUIRED');
    const esc = await h.post('/legal/consultations', { question: 'Привет из Москвы, как дела?' });
    expect(esc.body).toMatchObject({ status: 'escalated', norms: [] });
    const norms = await h.get('/legal/norms?jurisdiction=fr');
    expect(norms.body[0].id).toBe('eu.650.21');
    const slotsDate = new Date(Date.now() + 10 * 86400000);
    while ([0, 6].includes(slotsDate.getUTCDay())) slotsDate.setUTCDate(slotsDate.getUTCDate() + 1);
    const date = slotsDate.toISOString().slice(0, 10);
    const slots = await h.get(`/legal/lawyers/paris-1/slots?date=${date}`);
    expect(slots.body).toHaveLength(18);
    const b = await h.post('/legal/bookings', { lawyerId: 'paris-1', start: slots.body[0], durationMinutes: 90 });
    expect(b.body).toMatchObject({ localStart: `${date}T09:00`, price: 60000, status: 'booked' });
    expect((await h.post('/legal/bookings', { lawyerId: 'paris-1', start: slots.body[1], durationMinutes: 30 })).body.error.code).toBe('SLOT_TAKEN');
    expect((await h.post('/legal/bookings', { lawyerId: 'paris-1', start: slots.body[17], durationMinutes: 60 })).body.error.code).toBe('OUTSIDE_HOURS');
    expect((await h.get(`/legal/lawyers/paris-1/slots?date=${date}`)).body).toHaveLength(15);
    const c = await h.post(`/legal/bookings/${b.body.id}/cancel`);
    expect(c.body).toMatchObject({ status: 'canceled', cancellationFee: 0 });
    expect((await h.post(`/legal/bookings/${b.body.id}/cancel`)).body.error.code).toBe('INVALID_STATE');
  });
});

export { HHApi };

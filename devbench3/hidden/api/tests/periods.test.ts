// PERIODS.md: закрытие периодов и сверка счетов — по всем путям записи.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req, user, uuid } from './h';

async function setup() {
  const H = await hh('USD', 'family'); const a = await H.acc('Main', 'USD', 10000); const b = await H.acc('Card', 'USD', 0);
  const f = await H.cat('Food'); const sal = await H.cat('Salary', 'income');
  const t1 = await H.exp(a.id, f.id, 1000, '2026-03-10', { payee: 'Old' }); const t2 = await H.exp(a.id, f.id, 500, '2026-06-10', { payee: 'New' });
  return { ...H, a, b, f, sal, t1, t2 };
}

describe('period close', () => {
  it('D01 owner only, validation, visible in household and me', async () => {
    const H = await setup(); const e = await member(H, 'editor');
    err(await req(e.token, 'PUT', H.H + '/period', { closedThrough: '2026-03' }), 403, 'FORBIDDEN');
    const month = new Date().toISOString().slice(0, 7);
    for (const b of [{ closedThrough: month }, { closedThrough: '2099-01' }, { closedThrough: '2026-13' }, { closedThrough: '2026-3' }, {}, { closedThrough: '2026-03', x: 1 }])
      err(await H.c('PUT', '/period', b), 400, 'VALIDATION');
    expect(ok(await H.c('GET', '')).closedThrough).toBe(null);
    expect(ok(await H.c('PUT', '/period', { closedThrough: '2026-04' }))).toEqual({ closedThrough: '2026-04' });
    expect(ok(await H.c('GET', '')).closedThrough).toBe('2026-04');
    expect(ok(await req(H.u.token, 'GET', '/api/me')).households.find((x: any) => x.id === H.h.id).closedThrough).toBe('2026-04');
    expect(ok(await H.c('PUT', '/period', { closedThrough: '2026-02' })).closedThrough).toBe('2026-02');
    expect(ok(await H.c('PUT', '/period', { closedThrough: null })).closedThrough).toBe(null);
    const last = ok(await H.c('GET', '/audit?limit=1000')).last;
    ok(await H.c('PUT', '/period', { closedThrough: '2026-01' })); expect(ok(await H.c('GET', '/audit?limit=1000')).last).toBe(last);
  });
  it('D02 REST writes into the closed range are refused; validation and rights first', async () => {
    const H = await setup(); const v = await member(H, 'viewer'); const e = await member(H, 'editor');
    ok(await H.c('PUT', '/period', { closedThrough: '2026-04' }));
    err(await H.c('POST', '/transactions', { type: 'expense', accountId: H.a.id, amount: 1, date: '2026-04-30', splits: [{ categoryId: H.f.id, amount: 1 }] }), 409, 'PERIOD_CLOSED');
    err(await H.c('POST', '/transactions', { type: 'expense', accountId: H.a.id, amount: 1, date: '2026-04-30', splits: [{ categoryId: H.f.id, amount: 2 }] }), 400, 'VALIDATION');
    err(await req(v.token, 'POST', H.H + '/transactions', { type: 'expense', accountId: H.a.id, amount: 1, date: '2026-04-30', splits: [{ categoryId: H.f.id, amount: 1 }] }), 403, 'FORBIDDEN');
    ok(await H.c('POST', '/transactions', { type: 'expense', accountId: H.a.id, amount: 1, date: '2026-05-01', splits: [{ categoryId: H.f.id, amount: 1 }] }), 201);
    err(await H.c('PATCH', `/transactions/${H.t1.id}`, { note: 'x' }), 409, 'PERIOD_CLOSED');
    err(await H.c('PATCH', `/transactions/${H.t1.id}`, { tags: ['late'] }), 409, 'PERIOD_CLOSED');
    err(await H.c('PATCH', `/transactions/${H.t2.id}`, { date: '2026-02-01' }), 409, 'PERIOD_CLOSED');
    ok(await H.c('PATCH', `/transactions/${H.t1.id}`, { note: '' }));                             // без изменений — не запрещено
    err(await req(e.token, 'DELETE', `${H.H}/transactions/${H.t1.id}`), 409, 'PERIOD_CLOSED');
    err(await H.c('PUT', `/budgets/2026-04/${H.f.id}`, { limit: 100, rollover: false }), 409, 'PERIOD_CLOSED');
    ok(await H.c('PUT', `/budgets/2026-05/${H.f.id}`, { limit: 100, rollover: false }));
    const eur = await H.acc('Euro', 'EUR');
    err(await H.c('PUT', '/rates/EUR/2026-04-30', { rate: '1.1' }), 409, 'PERIOD_CLOSED');
    ok(await H.c('PUT', '/rates/EUR/2026-05-01', { rate: '1.1' }));
    err(await H.c('PATCH', `/accounts/${eur.id}`, { openingBalance: 5 }), 409, 'PERIOD_CLOSED');
    ok(await H.c('PATCH', `/accounts/${eur.id}`, { name: 'Euros' }));
    err(await H.c('POST', '/settle/payments', { from: e.id, to: H.u.id, amount: 10, date: '2026-01-01' }), 409, 'PERIOD_CLOSED');
    ok(await H.c('POST', '/settle/payments', { from: e.id, to: H.u.id, amount: 10, date: '2026-05-02' }), 201);
    const g = await H.cat('Gym'); ok(await H.c('PUT', '/period', { closedThrough: null })); ok(await H.c('PUT', `/budgets/2026-01/${g.id}`, { limit: 5, rollover: false }));
    ok(await H.c('PUT', '/period', { closedThrough: '2026-04' })); err(await H.c('DELETE', `/categories/${g.id}`), 409, 'PERIOD_CLOSED');
    expect(ok(await H.c('GET', `/budgets?month=2026-01`)).length).toBe(1);
    ok(await H.c('PUT', '/period', { closedThrough: null })); ok(await H.c('PATCH', `/transactions/${H.t1.id}`, { note: 'x' }));
  });
  it('D03 sync, assistant-free paths and undo honour the closed period', async () => {
    const H = await setup();
    const p = ok(await H.c('PATCH', `/transactions/${H.t1.id}`, { note: 'before' }));
    const seq = ok(await H.c('GET', '/changes?since=0')).cursor;                                     // seq изменения note
    ok(await H.c('PUT', '/period', { closedThrough: '2026-04' }));
    const nid = uuid();
    const s = ok(await H.c('POST', '/sync', { clientId: 'd', ops: [
      { opId: '1', entity: 'transaction', action: 'update', id: H.t1.id, baseVersion: p.version, data: { note: 'sync' } },
      { opId: '2', entity: 'transaction', action: 'create', id: nid, data: { type: 'expense', accountId: H.a.id, amount: 3, date: '2026-03-03', splits: [{ categoryId: H.f.id, amount: 3 }] } },
      { opId: '3', entity: 'transaction', action: 'update', id: H.t2.id, baseVersion: 1, data: { note: 'fine' } },
      { opId: '4', entity: 'transaction', action: 'delete', id: H.t1.id, baseVersion: p.version },
      { opId: '5', entity: 'budget', action: 'create', id: `2026-02:${H.f.id}`, data: { month: '2026-02', categoryId: H.f.id, limit: 9 } }] }));
    expect(s.results.map((r: any) => [r.status, r.code ?? null])).toEqual([['rejected', 'PERIOD_CLOSED'], ['rejected', 'PERIOD_CLOSED'], ['applied', null], ['rejected', 'PERIOD_CLOSED'], ['rejected', 'PERIOD_CLOSED']]);
    expect(s.results[0].entity.note).toBe('before');
    err(await H.c('POST', '/undo', { seq }), 409, 'PERIOD_CLOSED');
    ok(await H.c('PUT', '/period', { closedThrough: null })); expect(ok(await H.c('POST', '/undo', { seq })).reverted[0].note).toBe('');
  });
  it('D04 batch paths skip the closed range: recurring and CSV import', async () => {
    const H = await setup();
    ok(await H.c('POST', '/recurring', { template: { type: 'income', accountId: H.a.id, amount: 100, payee: 'Job', splits: [{ categoryId: H.sal.id, amount: 100 }] }, startDate: '2026-03-15', frequency: 'monthly' }), 201);
    ok(await H.c('PUT', '/period', { closedThrough: '2026-04' }));
    expect(ok(await H.c('POST', '/recurring/run', { until: '2026-06-30' })).created.map((t: any) => t.date)).toEqual(['2026-05-15', '2026-06-15']);
    ok(await H.c('PUT', '/period', { closedThrough: null }));
    expect(ok(await H.c('POST', '/recurring/run', { until: '2026-06-30' })).created).toEqual([]);
    ok(await H.c('PUT', '/period', { closedThrough: '2026-04' }));
    const csv = 'date,amount,payee,note\n2026-04-30,-5.00,Shop,\n2026-05-01,-5.00,Shop,\n2026-03-10,-10.00,Old,\n';
    const r = ok(await H.c('POST', `/accounts/${H.a.id}/import`, { csv, incomeCategoryId: H.sal.id, expenseCategoryId: H.f.id }));
    expect([r.imported, r.duplicates, r.errors.map((x: any) => x.line)]).toEqual([1, 0, [2, 4]]);
  });
});

describe('reconciliation', () => {
  it('R01 reconcile: mismatch details, success, ordering, rights', async () => {
    const H = await setup(); const v = await member(H, 'viewer'); const e = await member(H, 'editor');
    const r = await H.c('POST', `/accounts/${H.a.id}/reconcile`, { date: '2026-03-31', balance: 9100 });
    err(r, 422, 'RECONCILE_MISMATCH'); expect(r.body.error.expected).toBe(9000); expect(r.body.error.difference).toBe(100);
    err(await req(v.token, 'POST', `${H.H}/accounts/${H.a.id}/reconcile`, { date: '2026-03-31', balance: 9000 }), 403, 'FORBIDDEN');
    for (const b of [{ date: '2099-01-01', balance: 0 }, { date: '2026-03-31', balance: 1.5 }, { date: 'x', balance: 0 }]) err(await H.c('POST', `/accounts/${H.a.id}/reconcile`, b), 400, 'VALIDATION');
    err(await H.c('POST', `/accounts/${uuid()}/reconcile`, { date: '2026-03-31', balance: 9000 }), 404, 'NOT_FOUND');
    const acc = ok(await req(e.token, 'POST', `${H.H}/accounts/${H.a.id}/reconcile`, { date: '2026-03-31', balance: 9000 }));
    expect(acc).toMatchObject({ id: H.a.id, reconciledThrough: '2026-03-31', version: 2, balance: 8500 });
    err(await H.c('POST', `/accounts/${H.a.id}/reconcile`, { date: '2026-03-31', balance: 9000 }), 400, 'VALIDATION');
    expect(ok(await H.c('PATCH', `/accounts/${H.a.id}`, { reconciledThrough: null, name: 'Main2' })).reconciledThrough).toBe('2026-03-31');
  });
  it('R02 reconciled transactions: balance fields locked, others editable; transfers on either side', async () => {
    const H = await setup(); const e = await member(H, 'editor');
    ok(await H.c('POST', `/accounts/${H.a.id}/reconcile`, { date: '2026-03-31', balance: 9000 }));
    err(await H.c('PATCH', `/transactions/${H.t1.id}`, { amount: 900, splits: [{ categoryId: H.f.id, amount: 900 }] }), 409, 'RECONCILED');
    err(await H.c('PATCH', `/transactions/${H.t1.id}`, { date: '2026-04-02' }), 409, 'RECONCILED');
    err(await H.c('PATCH', `/transactions/${H.t1.id}`, { accountId: H.b.id }), 409, 'RECONCILED');
    const g = await H.cat('Gifts');
    const p = ok(await H.c('PATCH', `/transactions/${H.t1.id}`, { note: 'ok', tags: ['x'], splits: [{ categoryId: H.f.id, amount: 400 }, { categoryId: g.id, amount: 600 }] }));
    expect(p.version).toBe(2);
    err(await req(e.token, 'DELETE', `${H.H}/transactions/${H.t1.id}`), 409, 'RECONCILED');
    err(await H.c('POST', '/transactions', { type: 'expense', accountId: H.a.id, amount: 1, date: '2026-03-31', splits: [{ categoryId: H.f.id, amount: 1 }] }), 409, 'RECONCILED');
    ok(await H.c('POST', '/transactions', { type: 'expense', accountId: H.b.id, amount: 1, date: '2026-03-31', splits: [{ categoryId: H.f.id, amount: 1 }] }), 201);
    err(await H.c('POST', '/transactions', { type: 'transfer', accountId: H.b.id, toAccountId: H.a.id, amount: 5, date: '2026-03-01' }), 409, 'RECONCILED');
    err(await H.c('PATCH', `/transactions/${H.t2.id}`, { date: '2026-03-31' }), 409, 'RECONCILED');
    ok(await H.c('PATCH', `/transactions/${H.t2.id}`, { date: '2026-04-01' }));
    err(await H.c('PATCH', `/accounts/${H.a.id}`, { openingBalance: 1 }), 409, 'RECONCILED');
    ok(await H.c('PATCH', `/accounts/${H.b.id}`, { openingBalance: 1 }));
    const s = ok(await H.c('POST', '/sync', { clientId: 'r', ops: [
      { opId: '1', entity: 'transaction', action: 'update', id: H.t1.id, baseVersion: 2, data: { amount: 7, splits: [{ categoryId: H.f.id, amount: 7 }] } },
      { opId: '2', entity: 'transaction', action: 'update', id: H.t1.id, baseVersion: 2, data: { payee: 'Synced' } },
      { opId: '3', entity: 'account', action: 'update', id: H.a.id, baseVersion: 2, data: { reconciledThrough: null } }] }));
    expect(s.results.map((r: any) => [r.status, r.code ?? null])).toEqual([['rejected', 'RECONCILED'], ['applied', null], ['applied', null]]);
    expect(s.results[2].entity.reconciledThrough).toBe('2026-03-31');
    err(await req(e.token, 'DELETE', `${H.H}/accounts/${H.a.id}/reconcile`), 403, 'FORBIDDEN');
    expect(ok(await H.c('DELETE', `/accounts/${H.a.id}/reconcile`)).reconciledThrough).toBe(null);
    expect((await H.c('DELETE', `/transactions/${H.t1.id}`)).status).toBe(204);
  });
  it('R03 reconcile change is a normal account change: changes feed, audit, snapshot; batch paths skip', async () => {
    const H = await setup();
    ok(await H.c('POST', '/recurring', { template: { type: 'expense', accountId: H.a.id, amount: 100, payee: 'Rent', splits: [{ categoryId: H.f.id, amount: 100 }] }, startDate: '2026-03-20', frequency: 'monthly' }), 201);
    const acc = ok(await H.c('POST', `/accounts/${H.a.id}/reconcile`, { date: '2026-04-25', balance: 9000 }));
    const chs = ok(await H.c('GET', '/changes?since=0')); const ch = chs.changes.find((x: any) => x.id === H.a.id); expect(ch.data.reconciledThrough).toBe('2026-04-25'); expect(ch.data.version).toBe(acc.version);
    const au = ok(await H.c('GET', '/audit?limit=1000')).entries; const last = au[au.length - 1];
    expect(last).toMatchObject({ entity: 'account', id: H.a.id, action: 'update' }); expect(last.after.reconciledThrough).toBe('2026-04-25');
    expect(ok(await H.c('GET', `/snapshot?seq=${chs.cursor}`)).accounts.find((x: any) => x.id === H.a.id).reconciledThrough).toBe('2026-04-25');
    expect(ok(await H.c('POST', '/recurring/run', { until: '2026-05-31' })).created.map((t: any) => t.date)).toEqual(['2026-05-20']);
    const csv = 'date,amount,payee,note\n2026-04-25,-1.00,A,\n2026-04-26,-1.00,B,\n';
    const r = ok(await H.c('POST', `/accounts/${H.a.id}/import`, { csv, incomeCategoryId: H.sal.id, expenseCategoryId: H.f.id }));
    expect([r.imported, r.errors.map((x: any) => x.line)]).toEqual([1, [2]]);
  });
  it('R04 backup keeps reconciledThrough, not closedThrough', async () => {
    const H = await setup();
    ok(await H.c('POST', `/accounts/${H.a.id}/reconcile`, { date: '2026-03-31', balance: 9000 })); ok(await H.c('PUT', '/period', { closedThrough: '2026-02' }));
    const b = ok(await H.c('GET', '/backup')); expect(b.household.closedThrough).toBeUndefined();
    expect(b.accounts.find((x: any) => x.name === 'Main').reconciledThrough).toBe('2026-03-31');
    const o = await user(); const r = ok(await req(o.token, 'POST', '/api/households/restore', b), 201); expect(r.closedThrough ?? null).toBe(null);
    const R = `/api/households/${r.id}`; expect(ok(await req(o.token, 'GET', R)).closedThrough).toBe(null);
    const main = ok(await req(o.token, 'GET', R + '/accounts')).find((x: any) => x.name === 'Main'); expect(main.reconciledThrough).toBe('2026-03-31');
    const t = ok(await req(o.token, 'GET', R + '/transactions')).find((x: any) => x.payee === 'Old');
    err(await req(o.token, 'DELETE', `${R}/transactions/${t.id}`), 409, 'RECONCILED');
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeTx } from '../../src/db.js';
import { systemCtx } from '../../src/http/context.js';
import { createEntity } from '../../src/core/store.js';
import { setFamilyPlan } from './_plan.js';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00.000Z' });
});
afterAll(async () => ts.close());

async function setup() {
  const s = await setupHousehold(ts);
  setFamilyPlan(ts, s.hid);
  const a = await s.acc('Cash', 'USD', 1000);
  const food = await s.cat('Food');
  const salary = await s.cat('Salary', 'income');
  const tx = (date: string, amount = 100, extra: any = {}) =>
    ts.api('POST', `${s.H}/transactions`, { type: 'expense', date, accountId: a.id, amount, splits: [{ categoryId: food.id, amount }], ...extra }, s.token);
  return { ...s, a, food, salary, tx };
}

describe('period close', () => {
  it('PUT H/period validation, roles, visibility in GET H and /api/me, no seq bump', async () => {
    const s = await setup();
    const ed = await ts.register();
    await ts.api('POST', `${s.H}/members`, { email: ed.user.email, role: 'editor' }, s.token);
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-01' }, ed.token)).status).toBe(403);
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-06' }, s.token)).status).toBe(400);
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-13' }, s.token)).status).toBe(400);
    expect((await ts.api('PUT', `${s.H}/period`, {}, s.token)).status).toBe(400);
    const seq0 = (await ts.api('GET', `${s.H}/changes`, undefined, s.token)).body.cursor;
    const r = await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-05' }, s.token);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ closedThrough: '2026-05' });
    expect((await ts.api('GET', s.H, undefined, s.token)).body.closedThrough).toBe('2026-05');
    const me = await ts.api('GET', '/api/me', undefined, s.token);
    expect(me.body.households[0].closedThrough).toBe('2026-05');
    expect((await ts.api('GET', `${s.H}/changes`, undefined, s.token)).body.cursor).toBe(seq0);
    expect((await ts.api('GET', `${s.H}/audit`, undefined, s.token)).body.entries.length).toBe(4);
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-02' }, s.token)).body.closedThrough).toBe('2026-02');
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: null }, s.token)).body).toEqual({ closedThrough: null });
  });

  it('blocks writes in the closed range through every path', async () => {
    const s = await setup();
    const old = (await s.tx('2026-03-10')).body;
    const open = (await s.tx('2026-06-01')).body;
    await ts.api('PUT', `${s.H}/rates/EUR/2026-03-01`, { rate: '1.1' }, s.token);
    await ts.api('PUT', `${s.H}/budgets/2026-03/${s.food.id}`, { limit: 500 }, s.token);
    const createdSeq = (await ts.api('GET', `${s.H}/changes`, undefined, s.token)).body.changes.find((x: any) => x.id === old.id).seq;
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-04' }, s.token)).status).toBe(200);
    const code = (r: any) => [r.status, r.body?.error?.code];
    expect(code(await s.tx('2026-04-30'))).toEqual([409, 'PERIOD_CLOSED']);
    expect((await s.tx('2026-05-01')).status).toBe(201);
    expect(code(await ts.api('PATCH', `${s.H}/transactions/${old.id}`, { note: 'x' }, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect(code(await ts.api('PATCH', `${s.H}/transactions/${open.id}`, { date: '2026-01-01' }, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect(code(await ts.api('DELETE', `${s.H}/transactions/${old.id}`, undefined, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    // validation first
    expect((await ts.api('PATCH', `${s.H}/transactions/${old.id}`, { amount: -5 }, s.token)).status).toBe(400);
    expect(code(await ts.api('PUT', `${s.H}/budgets/2026-04/${s.food.id}`, { limit: 5 }, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect(code(await ts.api('DELETE', `${s.H}/budgets/2026-03/${s.food.id}`, undefined, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect((await ts.api('PUT', `${s.H}/budgets/2026-05/${s.food.id}`, { limit: 5 }, s.token)).status).toBe(200);
    expect(code(await ts.api('PUT', `${s.H}/rates/EUR/2026-04-01`, { rate: '1.2' }, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect(code(await ts.api('DELETE', `${s.H}/rates/EUR/2026-03-01`, undefined, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect(code(await ts.api('PATCH', `${s.H}/accounts/${s.a.id}`, { openingBalance: 5 }, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    expect((await ts.api('PATCH', `${s.H}/accounts/${s.a.id}`, { name: 'Wallet' }, s.token)).status).toBe(200);
    // category delete cascading to a closed budget
    const c2 = await s.cat('Fun');
    await ts.api('PUT', `${s.H}/period`, { closedThrough: null }, s.token);
    await ts.api('PUT', `${s.H}/budgets/2026-01/${c2.id}`, { limit: 5 }, s.token);
    await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-04' }, s.token);
    expect(code(await ts.api('DELETE', `${s.H}/categories/${c2.id}`, undefined, s.token))).toEqual([409, 'PERIOD_CLOSED']);
    // sync
    const sy = await ts.api(
      'POST',
      `${s.H}/sync`,
      {
        clientId: 'c1',
        ops: [
          { opId: '1', entity: 'transaction', action: 'update', id: old.id, baseVersion: 1, data: { note: 'y' } },
          { opId: '2', entity: 'transaction', action: 'delete', id: old.id },
        ],
      },
      s.token,
    );
    expect(sy.body.results.map((r: any) => [r.status, r.code])).toEqual([
      ['rejected', 'PERIOD_CLOSED'],
      ['rejected', 'PERIOD_CLOSED'],
    ]);
    // undo of the creation (in closed range)
    const u = await ts.api('POST', `${s.H}/undo`, { seq: createdSeq }, s.token);
    expect(code(u)).toEqual([409, 'PERIOD_CLOSED']);
  });

  it('pending transactions block closing; batch paths skip', async () => {
    const s = await setup();
    writeTx(ts.app.db, () => {
      const c = systemCtx(ts.app, s.hid, 'bank');
      createEntity(c, 'transaction', { type: 'expense', date: '2026-03-05', accountId: s.a.id, amount: 5, splits: [{ categoryId: s.food.id, amount: 5 }], pending: true }, { trusted: true });
    });
    const r = await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-03' }, s.token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PENDING_TRANSACTIONS');
    expect((await ts.api('GET', s.H, undefined, s.token)).body.closedThrough).toBe(null);
    expect((await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-02' }, s.token)).status).toBe(200);
    // recurring: closed dates are skipped and never appear later
    await ts.api('POST', `${s.H}/recurring`, { template: { type: 'expense', accountId: s.a.id, amount: 7, splits: [{ categoryId: s.food.id, amount: 7 }] }, startDate: '2026-01-20', frequency: 'monthly' }, s.token);
    const run = await ts.api('POST', `${s.H}/recurring/run`, { until: '2026-04-30' }, s.token);
    expect(run.body.created.map((t: any) => t.date)).toEqual(['2026-03-20', '2026-04-20']);
    await ts.api('PUT', `${s.H}/period`, { closedThrough: null }, s.token);
    const run2 = await ts.api('POST', `${s.H}/recurring/run`, { until: '2026-04-30' }, s.token);
    expect(run2.body.created).toEqual([]);
    // import
    await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-02' }, s.token);
    const imp = await ts.api(
      'POST',
      `${s.H}/accounts/${s.a.id}/import`,
      { csv: 'date,amount,payee,note\n2026-02-01,-1.00,a,\n2026-03-01,-1.00,b,\n', incomeCategoryId: s.salary.id, expenseCategoryId: s.food.id },
      s.token,
    );
    expect(imp.body.imported).toBe(1);
    expect(imp.body.errors.map((e: any) => e.line)).toEqual([2]);
  });
});

describe('reconciliation', () => {
  it('reconcile flow and RECONCILED guards', async () => {
    const s = await setup();
    const b = await s.acc('Bank', 'USD', 0);
    const t1 = (await s.tx('2026-05-01', 100)).body;
    const tr = (
      await ts.api('POST', `${s.H}/transactions`, { type: 'transfer', date: '2026-05-02', accountId: b.id, toAccountId: s.a.id, amount: 50 }, s.token)
    ).body;
    const ed = await ts.register();
    await ts.api('POST', `${s.H}/members`, { email: ed.user.email, role: 'editor' }, s.token);
    const R = `${s.H}/accounts/${s.a.id}/reconcile`;
    expect((await ts.api('POST', R, { date: '2026-06-16', balance: 950 }, s.token)).status).toBe(400);
    expect((await ts.api('POST', R, { date: '2026-05-10', balance: 1.5 }, s.token)).status).toBe(400);
    const mm = await ts.api('POST', R, { date: '2026-05-10', balance: 900 }, s.token);
    expect(mm.status).toBe(422);
    expect(mm.body.error).toMatchObject({ code: 'RECONCILE_MISMATCH', expected: 950, difference: -50 });
    const ok = await ts.api('POST', R, { date: '2026-05-10', balance: 950 }, ed.token);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ id: s.a.id, reconciledThrough: '2026-05-10', version: 2, balance: 950 });
    expect((await ts.api('POST', R, { date: '2026-05-10', balance: 950 }, s.token)).status).toBe(400);
    expect((await ts.api('PATCH', `${s.H}/accounts/${s.a.id}`, { reconciledThrough: null }, s.token)).body.reconciledThrough).toBe('2026-05-10');
    const code = (r: any) => [r.status, r.body?.error?.code];
    expect(code(await ts.api('PATCH', `${s.H}/transactions/${t1.id}`, { amount: 5, splits: [{ categoryId: s.food.id, amount: 5 }] }, s.token))).toEqual([409, 'RECONCILED']);
    expect((await ts.api('PATCH', `${s.H}/transactions/${t1.id}`, { note: 'ok', tags: ['x'] }, s.token)).status).toBe(200);
    expect(code(await ts.api('DELETE', `${s.H}/transactions/${t1.id}`, undefined, s.token))).toEqual([409, 'RECONCILED']);
    expect(code(await ts.api('DELETE', `${s.H}/transactions/${tr.id}`, undefined, s.token))).toEqual([409, 'RECONCILED']);
    expect(code(await s.tx('2026-05-10'))).toEqual([409, 'RECONCILED']);
    expect((await s.tx('2026-05-11')).status).toBe(201);
    const later = (await s.tx('2026-05-12')).body;
    expect(code(await ts.api('PATCH', `${s.H}/transactions/${later.id}`, { date: '2026-05-09' }, s.token))).toEqual([409, 'RECONCILED']);
    expect(code(await ts.api('PATCH', `${s.H}/accounts/${s.a.id}`, { openingBalance: 1 }, s.token))).toEqual([409, 'RECONCILED']);
    const sy = await ts.api('POST', `${s.H}/sync`, { clientId: 'c', ops: [{ opId: '1', entity: 'transaction', action: 'delete', id: t1.id }] }, s.token);
    expect(sy.body.results[0]).toMatchObject({ status: 'rejected', code: 'RECONCILED' });
    // changes + audit
    const ch = await ts.api('GET', `${s.H}/changes`, undefined, s.token);
    expect(ch.body.changes.find((x: any) => x.id === s.a.id).data.reconciledThrough).toBe('2026-05-10');
    // un-reconcile owner only
    expect((await ts.api('DELETE', R, undefined, ed.token)).status).toBe(403);
    const un = await ts.api('DELETE', R, undefined, s.token);
    expect(un.status).toBe(200);
    expect(un.body.reconciledThrough).toBe(null);
    expect((await ts.api('DELETE', `${s.H}/transactions/${t1.id}`, undefined, s.token)).status).toBe(204);
  });

  it('pending blocks reconcile', async () => {
    const s = await setup();
    writeTx(ts.app.db, () => {
      const c = systemCtx(ts.app, s.hid, 'bank');
      createEntity(c, 'transaction', { type: 'expense', date: '2026-05-05', accountId: s.a.id, amount: 5, splits: [{ categoryId: s.food.id, amount: 5 }], pending: true }, { trusted: true });
    });
    const r = await ts.api('POST', `${s.H}/accounts/${s.a.id}/reconcile`, { date: '2026-05-10', balance: 995 }, s.token);
    expect(r.body.error.code).toBe('PENDING_TRANSACTIONS');
    expect((await ts.api('POST', `${s.H}/accounts/${s.a.id}/reconcile`, { date: '2026-05-01', balance: 1000 }, s.token)).status).toBe(200);
  });
});

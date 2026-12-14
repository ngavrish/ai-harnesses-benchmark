import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

const A1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const C1 = 'cccccccc-0000-4000-8000-000000000001';
const T1 = 'dddddddd-0000-4000-8000-000000000001';

describe('sync', () => {
  it('push create/update/merge/delete, idempotent, changes feed', async () => {
    const { token, H } = await setupHousehold(ts);
    const push = (ops: any[], clientId = 'c1') => ts.api('POST', `${H}/sync`, { clientId, ops }, token);
    const r = await push([
      { opId: '1', entity: 'account', action: 'create', id: A1, data: { name: 'Cash', currency: 'USD', openingBalance: 100 } },
      { opId: '2', entity: 'category', action: 'create', id: C1, data: { name: 'Food', kind: 'expense' } },
      { opId: '3', entity: 'transaction', action: 'create', id: T1, data: { type: 'expense', date: '2026-01-01', accountId: A1, amount: 10, splits: [{ categoryId: C1, amount: 10 }], payee: 'a', note: 'n' } },
      { opId: '4', entity: 'account', action: 'create', id: A1, data: { name: 'Other', currency: 'USD' } },
      { opId: '5', entity: 'budget', action: 'create', id: `2026-01:${C1}`, data: { month: '2026-01', categoryId: C1, limit: 500, rollover: false } },
      { opId: '6', entity: 'nope', action: 'create', id: A1, data: {} },
    ]);
    expect(r.status).toBe(200);
    expect(r.body.results.map((x: any) => [x.opId, x.status, x.code])).toEqual([
      ['1', 'applied', undefined],
      ['2', 'applied', undefined],
      ['3', 'applied', undefined],
      ['4', 'rejected', 'ID_TAKEN'],
      ['5', 'applied', undefined],
      ['6', 'rejected', 'VALIDATION'],
    ]);
    expect(r.body.results[0].entity).toMatchObject({ id: A1, balance: 100, version: 1 });
    expect(r.body.results[3].entity).toMatchObject({ id: A1, name: 'Cash' });
    expect(r.body.cursor).toBe(4);
    // replay
    const again = await push([{ opId: '1', entity: 'account', action: 'create', id: A1, data: { name: 'Cash', currency: 'USD' } }]);
    expect(again.body.results[0]).toEqual(r.body.results[0]);
    // server-side change then stale update → merge
    await ts.api('PATCH', `${H}/transactions/${T1}`, { payee: 'server' }, token);
    const m = await push([{ opId: '7', entity: 'transaction', action: 'update', id: T1, baseVersion: 1, data: { payee: 'client', note: 'client note' } }]);
    expect(m.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['payee'] });
    expect(m.body.results[0].entity).toMatchObject({ payee: 'server', note: 'client note', version: 3 });
    const ap = await push([{ opId: '8', entity: 'transaction', action: 'update', id: T1, baseVersion: 3, data: { payee: 'p3' } }]);
    expect(ap.body.results[0]).toMatchObject({ status: 'applied', entity: { payee: 'p3', version: 4 } });
    expect(ap.body.results[0].conflicts).toBeUndefined();
    const nochange = await push([{ opId: '8b', entity: 'transaction', action: 'update', id: T1, baseVersion: 4, data: { payee: 'p3' } }]);
    expect(nochange.body.results[0].entity.version).toBe(4);
    const future = await push([{ opId: '9', entity: 'transaction', action: 'update', id: T1, baseVersion: 99, data: { payee: 'x' } }]);
    expect(future.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    const invalid = await push([{ opId: '10', entity: 'transaction', action: 'update', id: T1, baseVersion: 4, data: { amount: 99 } }]);
    expect(invalid.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION', entity: { amount: 10 } });
    const inuse = await push([{ opId: '11', entity: 'account', action: 'delete', id: A1, baseVersion: 1 }]);
    expect(inuse.body.results[0]).toMatchObject({ status: 'rejected', code: 'IN_USE' });
    const del = await push([
      { opId: '12', entity: 'transaction', action: 'delete', id: T1, baseVersion: 1 },
      { opId: '13', entity: 'transaction', action: 'delete', id: T1, baseVersion: 1 },
      { opId: '14', entity: 'transaction', action: 'update', id: T1, baseVersion: 4, data: { note: 'x' } },
    ]);
    expect(del.body.results.map((x: any) => [x.status, x.code ?? null, x.entity])).toEqual([
      ['applied', null, null],
      ['applied', null, null],
      ['rejected', 'NOT_FOUND', null],
    ]);
    // changes
    const ch = await ts.api('GET', `${H}/changes?since=0`, undefined, token);
    expect(ch.body.cursor).toBe(ch.body.changes[ch.body.changes.length - 1].seq);
    const t = ch.body.changes.find((c: any) => c.id === T1);
    expect(t).toMatchObject({ entity: 'transaction', deleted: true, data: null });
    expect(ch.body.changes.find((c: any) => c.id === A1)).toMatchObject({ entity: 'account', deleted: false, data: { balance: 100 } });
    const seqs = ch.body.changes.map((c: any) => c.seq);
    expect([...seqs].sort((a: number, b: number) => a - b)).toEqual(seqs);
    const tail = await ts.api('GET', `${H}/changes?since=${ch.body.cursor}`, undefined, token);
    expect(tail.body).toEqual({ cursor: ch.body.cursor, changes: [] });
    expect((await ts.api('GET', `${H}/changes?since=-1`, undefined, token)).status).toBe(400);
  });

  it('viewer rejected FORBIDDEN, limits', async () => {
    const { token, H } = await setupHousehold(ts);
    const v = await ts.register();
    await ts.api('POST', `${H}/members`, { email: v.user.email, role: 'viewer' }, token);
    const r = await ts.api('POST', `${H}/sync`, { clientId: 'v', ops: [{ opId: '1', entity: 'category', action: 'create', data: { name: 'X', kind: 'expense' } }] }, v.token);
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN' });
    const many = Array.from({ length: 501 }, (_, i) => ({ opId: String(i), entity: 'category', action: 'delete', id: 'x' }));
    expect((await ts.api('POST', `${H}/sync`, { clientId: 'c', ops: many }, token)).status).toBe(400);
    expect((await ts.api('POST', `${H}/sync`, { ops: [] }, token)).status).toBe(400);
  });

  it('concurrent pushes keep seq gap-free and apply once', async () => {
    const { token, H } = await setupHousehold(ts);
    const ops = Array.from({ length: 30 }, (_, i) => ({ opId: `o${i}`, entity: 'category', action: 'create', data: { name: `C${i}`, kind: 'expense' } }));
    const rs = await Promise.all([1, 2, 3].map(() => ts.api('POST', `${H}/sync`, { clientId: 'same', ops }, token)));
    for (const r of rs) expect(r.body.results.every((x: any) => x.status === 'applied')).toBe(true);
    const ch = await ts.api('GET', `${H}/changes?since=0`, undefined, token);
    expect(ch.body.changes.map((c: any) => c.seq)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });
});

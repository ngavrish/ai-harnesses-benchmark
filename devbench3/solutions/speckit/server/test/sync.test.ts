import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

describe('members, roles, access', () => {
  it('roles and membership rules', async () => {
    const o = await api.user();
    const e = await api.user();
    const v = await api.user();
    const x = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    expect((await api.call('POST', `${H}/members`, { email: e.email.toUpperCase(), role: 'editor' }, o.token)).status).toBe(201);
    expect((await api.call('POST', `${H}/members`, { email: e.email, role: 'editor' }, o.token)).body.error.code).toBe('ALREADY_MEMBER');
    const lim = await api.call('POST', `${H}/members`, { email: v.email, role: 'viewer' }, o.token);
    expect(lim.status).toBe(402);
    expect(lim.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'members', max: 2 });
    expect((await api.call('GET', H, undefined, x.token)).status).toBe(404);
    expect((await api.call('POST', `${H}/members`, { email: x.email, role: 'viewer' }, e.token)).status).toBe(403);
    expect((await api.call('PATCH', `${H}/members/${o.id}`, { role: 'editor' }, o.token)).status).toBe(400);
    const m = await api.call('GET', `${H}/members`, undefined, e.token);
    expect(m.body.map((r: any) => r.role)).toEqual(['owner', 'editor']);
    expect((await api.call('PATCH', `${H}/members/${e.id}`, { role: 'viewer' }, o.token)).body.role).toBe('viewer');
    const forb = await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, e.token);
    expect(forb.status).toBe(403);
    const me = await api.call('GET', '/api/me', undefined, e.token);
    expect(me.body.households[0]).toMatchObject({ id: hid, role: 'viewer', timezone: 'UTC' });
    expect((await api.call('DELETE', `${H}/members/${e.id}`, undefined, o.token)).status).toBe(204);
    expect((await api.call('GET', H, undefined, e.token)).status).toBe(404);
  });

  it('restricted account access', async () => {
    const o = await api.user();
    const e = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    await api.call('POST', `${H}/members`, { email: e.email, role: 'editor' }, o.token);
    const a1 = (await api.call('POST', `${H}/accounts`, { name: 'A1', currency: 'USD' }, o.token)).body;
    const a2 = (await api.call('POST', `${H}/accounts`, { name: 'A2', currency: 'USD' }, o.token)).body;
    const cat = (await api.call('POST', `${H}/categories`, { name: 'F', kind: 'expense' }, o.token)).body;
    const t2 = (await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-02', accountId: a2.id, amount: 5, splits: [{ categoryId: cat.id, amount: 5 }], payee: 'x' }, o.token)).body;
    const tr = (await api.call('POST', `${H}/transactions`, { type: 'transfer', date: '2026-01-03', accountId: a1.id, toAccountId: a2.id, amount: 7 }, o.token)).body;
    expect(tr.toAmount).toBe(7);
    const ch0 = await api.call('GET', `${H}/changes?since=0`, undefined, e.token);
    const cursor = ch0.body.cursor;
    const acc = await api.call('PUT', `${H}/members/${e.id}/access`, { accounts: [a1.id] }, o.token);
    expect(acc.body).toEqual({ userId: e.id, accounts: [a1.id], entities: 'all' });
    expect((await api.call('GET', `${H}/changes?since=${cursor}`, undefined, e.token)).status).toBe(410);
    const accs = await api.call('GET', `${H}/accounts`, undefined, e.token);
    expect(accs.body.map((a: any) => a.id)).toEqual([a1.id]);
    expect((await api.call('GET', `${H}/transactions/${t2.id}`, undefined, e.token)).status).toBe(404);
    const txs = await api.call('GET', `${H}/transactions`, undefined, e.token);
    expect(txs.body.map((t: any) => t.id)).toEqual([tr.id]);
    expect((await api.call('PATCH', `${H}/transactions/${tr.id}`, { note: 'n' }, e.token)).status).toBe(404);
    const dup = await api.call('POST', `${H}/accounts`, { name: 'a2', currency: 'USD' }, e.token);
    expect(dup.body.error.code).toBe('DUPLICATE_NAME');
    const a3 = await api.call('POST', `${H}/accounts`, { name: 'A3', currency: 'USD' }, e.token);
    expect(a3.status).toBe(201);
    const members = await api.call('GET', `${H}/members`, undefined, o.token);
    expect(members.body[1].accounts.sort()).toEqual([a1.id, a3.body.id].sort());
    expect((await api.call('POST', `${H}/recurring/run`, { until: '2026-01-01' }, e.token)).status).toBe(403);
    const full = await api.call('GET', `${H}/changes?since=0`, undefined, e.token);
    expect(full.status).toBe(200);
    expect(full.body.changes.find((c: any) => c.id === t2.id)).toBeUndefined();
    expect(full.body.changes.some((c: any) => c.entity === 'access')).toBe(true);
  });
});

describe('sync protocol', () => {
  it('push create/update/delete with idempotency and merge', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    const accId = randomUUID();
    const catId = randomUUID();
    const txId = randomUUID();
    const ops = [
      { opId: 'o1', entity: 'account', action: 'create', id: accId, data: { name: 'Cash', currency: 'USD', openingBalance: 100 } },
      { opId: 'o2', entity: 'category', action: 'create', id: catId, data: { name: 'Food', kind: 'expense' } },
      { opId: 'o3', entity: 'transaction', action: 'create', id: txId, data: { type: 'expense', date: '2026-02-01', accountId: accId, amount: 30, splits: [{ categoryId: catId, amount: 30 }], payee: 'A' } },
      { opId: 'o4', entity: 'budget', action: 'create', id: `2026-02:${catId}`, data: { month: '2026-02', categoryId: catId, limit: 100, rollover: false } },
      { opId: 'o5', entity: 'account', action: 'create', id: accId, data: { name: 'Other', currency: 'USD' } },
      { opId: 'o6', entity: 'transaction', action: 'update', id: txId, baseVersion: 5, data: { note: 'x' } },
    ];
    const r = await api.call('POST', `${H}/sync`, { clientId: 'c1', ops }, o.token);
    expect(r.status).toBe(200);
    expect(r.body.results.map((x: any) => x.status)).toEqual(['applied', 'applied', 'applied', 'applied', 'rejected', 'rejected']);
    expect(r.body.results[4].code).toBe('ID_TAKEN');
    expect(r.body.results[5].code).toBe('VALIDATION');
    expect(r.body.results[0].entity.balance).toBe(100);
    const again = await api.call('POST', `${H}/sync`, { clientId: 'c1', ops }, o.token);
    expect(again.body.results).toEqual(r.body.results);
    expect(again.body.cursor).toBe(r.body.cursor);
    // concurrent edits
    await api.call('PATCH', `${H}/transactions/${txId}`, { payee: 'Server' }, o.token);
    const m = await api.call('POST', `${H}/sync`, { clientId: 'c2', ops: [
      { opId: 'u1', entity: 'transaction', action: 'update', id: txId, baseVersion: 1, data: { payee: 'Client', note: 'cn' } },
    ] }, o.token);
    expect(m.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['payee'] });
    expect(m.body.results[0].entity).toMatchObject({ payee: 'Server', note: 'cn', version: 3 });
    const noop = await api.call('POST', `${H}/sync`, { clientId: 'c2', ops: [
      { opId: 'u2', entity: 'transaction', action: 'update', id: txId, baseVersion: 3, data: { note: 'cn' } },
    ] }, o.token);
    expect(noop.body.results[0].entity.version).toBe(3);
    const del = await api.call('POST', `${H}/sync`, { clientId: 'c2', ops: [
      { opId: 'd1', entity: 'transaction', action: 'delete', id: txId, baseVersion: 1 },
      { opId: 'd2', entity: 'transaction', action: 'delete', id: txId, baseVersion: 1 },
      { opId: 'd3', entity: 'transaction', action: 'update', id: txId, baseVersion: 3, data: { note: 'z' } },
      { opId: 'd4', entity: 'account', action: 'delete', id: accId },
    ] }, o.token);
    expect(del.body.results.map((x: any) => [x.status, x.code ?? null, x.entity])).toEqual([
      ['applied', null, null], ['applied', null, null], ['rejected', 'NOT_FOUND', null], ['applied', null, null],
    ]);
    const ch = await api.call('GET', `${H}/changes?since=0`, undefined, o.token);
    const seqs = ch.body.changes.map((c: any) => c.seq);
    expect([...seqs].sort((a: number, b: number) => a - b)).toEqual(seqs);
    expect(ch.body.changes.find((c: any) => c.id === txId)).toMatchObject({ deleted: true, data: null });
    expect(ch.body.cursor).toBe(Math.max(...seqs));
    const tail = await api.call('GET', `${H}/changes?since=${ch.body.cursor}`, undefined, o.token);
    expect(tail.body.changes).toEqual([]);
  });

  it('viewer ops rejected', async () => {
    const o = await api.user();
    const v = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    await api.call('POST', `${H}/members`, { email: v.email, role: 'viewer' }, o.token);
    const r = await api.call('POST', `${H}/sync`, { clientId: 'v', ops: [{ opId: '1', entity: 'category', action: 'create', id: randomUUID(), data: { name: 'X', kind: 'income' } }] }, v.token);
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN' });
  });

  it('plan limit via sync', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    const ops = Array.from({ length: 6 }, (_, i) => ({ opId: `a${i}`, entity: 'account', action: 'create', id: randomUUID(), data: { name: `A${i}`, currency: 'USD' } }));
    const r = await api.call('POST', `${H}/sync`, { clientId: 'c', ops }, o.token);
    expect(r.body.results[5]).toMatchObject({ status: 'rejected', code: 'PLAN_LIMIT' });
  });
});

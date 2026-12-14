import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

describe('audit, snapshot, undo', () => {
  it('chain, snapshot and undo', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    const a = (await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD', openingBalance: 10 }, o.token)).body;
    const c = (await api.call('POST', `${H}/categories`, { name: 'C', kind: 'expense' }, o.token)).body;
    const t = (await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: a.id, amount: 3, splits: [{ categoryId: c.id, amount: 3 }], payee: 'p' }, o.token)).body;
    await api.call('PATCH', `${H}/transactions/${t.id}`, { note: 'n1', payee: 'p2' }, o.token);
    const audit = await api.call('GET', `${H}/audit`, undefined, o.token);
    expect(audit.body.last).toBe(4);
    expect(audit.body.entries[0]).toMatchObject({ n: 1, actor: o.id, source: 'rest', entity: 'account', action: 'create', before: null, prevHash: '0'.repeat(64) });
    expect(audit.body.entries[1].prevHash).toBe(audit.body.entries[0].hash);
    expect((await api.call('GET', `${H}/audit/verify`, undefined, o.token)).body).toEqual({ ok: true, last: 4 });
    const snap = await api.call('GET', `${H}/snapshot?seq=3`, undefined, o.token);
    expect(snap.body.accounts[0].balance).toBe(7);
    expect(snap.body.transactions[0].note).toBe('');
    expect((await api.call('GET', `${H}/snapshot?seq=99`, undefined, o.token)).status).toBe(400);
    expect((await api.call('GET', `${H}/snapshot?seq=0`, undefined, o.token)).body.accounts).toEqual([]);
    // undo update
    const u = await api.call('POST', `${H}/undo`, { seq: 4 }, o.token);
    expect(u.status).toBe(200);
    expect(u.body.reverted[0]).toMatchObject({ note: '', payee: 'p', version: 3 });
    expect((await api.call('POST', `${H}/undo`, { seq: 4 }, o.token)).body.error.code).toBe('ALREADY_UNDONE');
    // redo (undo the undo)
    const redo = await api.call('POST', `${H}/undo`, { seq: u.body.seq }, o.token);
    expect(redo.body.reverted[0]).toMatchObject({ note: 'n1', payee: 'p2' });
    // conflict: undo create of tx after it was changed
    const conf = await api.call('POST', `${H}/undo`, { seq: 3 }, o.token);
    expect(conf.status).toBe(409);
    expect(conf.body.error.code).toBe('UNDO_CONFLICT');
    // delete and restore
    const del = await api.call('DELETE', `${H}/transactions/${t.id}`, undefined, o.token);
    expect(del.status).toBe(204);
    const ch = await api.call('GET', `${H}/changes?since=0`, undefined, o.token);
    const restore = await api.call('POST', `${H}/undo`, { seq: ch.body.cursor }, o.token);
    expect(restore.body.reverted[0]).toMatchObject({ id: t.id, note: 'n1' });
    // undo account create → IN_USE
    const inuse = await api.call('POST', `${H}/undo`, { seq: 1 }, o.token);
    expect(inuse.body.error.code).toBe('IN_USE');
    const audit2 = await api.call('GET', `${H}/audit?after=4&limit=2`, undefined, o.token);
    expect(audit2.body.entries.map((e: any) => e.n)).toEqual([5, 6]);
    expect(audit2.body.entries[0].source).toBe('undo');
  });
});

describe('periods and reconciliation', () => {
  it('closed period blocks writes and reconciliation', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    const a = (await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD', openingBalance: 100 }, o.token)).body;
    const c = (await api.call('POST', `${H}/categories`, { name: 'C', kind: 'expense' }, o.token)).body;
    const t = (await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2025-01-10', accountId: a.id, amount: 30, splits: [{ categoryId: c.id, amount: 30 }], payee: 'p' }, o.token)).body;
    const p = await api.call('PUT', `${H}/period`, { closedThrough: '2025-01' }, o.token);
    expect(p.body).toEqual({ closedThrough: '2025-01' });
    expect((await api.call('GET', H, undefined, o.token)).body.closedThrough).toBe('2025-01');
    expect((await api.call('PATCH', `${H}/transactions/${t.id}`, { note: 'x' }, o.token)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2025-01-31', accountId: a.id, amount: 1, splits: [{ categoryId: c.id, amount: 1 }], payee: 'p' }, o.token)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api.call('PUT', `${H}/rates/EUR/2025-01-01`, { rate: '1.1' }, o.token)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api.call('PUT', `${H}/budgets/2025-01/${c.id}`, { limit: 1 }, o.token)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api.call('PATCH', `${H}/accounts/${a.id}`, { openingBalance: 1 }, o.token)).body.error.code).toBe('PERIOD_CLOSED');
    const imp = await api.call('POST', `${H}/accounts/${a.id}/import`, { csv: 'date,amount,payee,note\n2025-01-05,-1.00,x,\n2025-02-05,-1.00,y,', incomeCategoryId: c.id, expenseCategoryId: c.id }, o.token);
    expect(imp.status).toBe(400);
    expect((await api.call('PUT', `${H}/period`, { closedThrough: '2999-01' }, o.token)).status).toBe(400);
    await api.call('PUT', `${H}/period`, { closedThrough: null }, o.token);
    const mismatch = await api.call('POST', `${H}/accounts/${a.id}/reconcile`, { date: '2025-01-31', balance: 50 }, o.token);
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error).toMatchObject({ code: 'RECONCILE_MISMATCH', expected: 70, difference: -20 });
    const rec = await api.call('POST', `${H}/accounts/${a.id}/reconcile`, { date: '2025-01-31', balance: 70 }, o.token);
    expect(rec.body.reconciledThrough).toBe('2025-01-31');
    expect((await api.call('PATCH', `${H}/transactions/${t.id}`, { amount: 31, splits: [{ categoryId: c.id, amount: 31 }] }, o.token)).body.error.code).toBe('RECONCILED');
    expect((await api.call('PATCH', `${H}/transactions/${t.id}`, { note: 'ok' }, o.token)).status).toBe(200);
    expect((await api.call('DELETE', `${H}/transactions/${t.id}`, undefined, o.token)).body.error.code).toBe('RECONCILED');
    expect((await api.call('DELETE', `${H}/accounts/${a.id}/reconcile`, undefined, o.token)).body.reconciledThrough).toBeNull();
  });
});

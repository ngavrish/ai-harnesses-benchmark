import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditHash, canon, ZERO_HASH } from '../src/core/mutate.js';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

describe('audit', () => {
  it('canon', () => {
    expect(canon({ b: 1, a: [1, { d: null, c: 'x' }], é: true })).toBe('{"a":[1,{"c":"x","d":null}],"b":1,"é":true}');
  });

  it('records chain, verify, owner only, members source', async () => {
    const { token, H, acc, user } = await setupHousehold(ts);
    const ed = await ts.register();
    const a = await acc('A');
    await ts.api('PATCH', `${H}/accounts/${a.id}`, { name: 'B' }, token);
    await ts.api('POST', `${H}/members`, { email: ed.user.email, role: 'editor' }, token);
    await ts.api('DELETE', `${H}/accounts/${a.id}`, undefined, token);
    const r = await ts.api('GET', `${H}/audit`, undefined, token);
    expect(r.status).toBe(200);
    expect(r.body.last).toBe(4);
    const e = r.body.entries;
    expect(e.map((x: any) => [x.n, x.entity, x.action, x.source, x.actor])).toEqual([
      [1, 'account', 'create', 'rest', user.id],
      [2, 'account', 'update', 'rest', user.id],
      [3, 'member', 'create', 'members', user.id],
      [4, 'account', 'delete', 'rest', user.id],
    ]);
    expect(e[0].before).toBeNull();
    expect(e[0].after).toEqual({ id: a.id, name: 'A', currency: 'USD', openingBalance: 0, reconciledThrough: null, entityId: null, version: 1 });
    expect(e[0].prevHash).toBe(ZERO_HASH);
    expect(e[1].prevHash).toBe(e[0].hash);
    expect(e[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const { hash, ...rest } = e[1];
    expect(auditHash(rest)).toBe(hash);
    expect((await ts.api('GET', `${H}/audit?after=2&limit=1`, undefined, token)).body.entries.map((x: any) => x.n)).toEqual([3]);
    expect((await ts.api('GET', `${H}/audit?limit=0`, undefined, token)).status).toBe(400);
    expect((await ts.api('GET', `${H}/audit`, undefined, ed.token)).status).toBe(403);
    expect((await ts.api('GET', `${H}/audit/verify`, undefined, token)).body).toEqual({ ok: true, last: 4 });
    ts.app.db.prepare(`UPDATE audit SET after = '{"x":1}' WHERE n = 2 AND hid = ?`).run(H.split('/').pop()!);
    expect((await ts.api('GET', `${H}/audit/verify`, undefined, token)).body).toEqual({ ok: false, brokenAt: 2 });
  });

  it('snapshot', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A', 'USD', 100); // seq1
    const c = await cat('Food'); // seq2
    const t = (await ts.api('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: a.id, amount: 30, splits: [{ categoryId: c.id, amount: 30 }] }, token)).body; // 3
    await ts.api('PATCH', `${H}/accounts/${a.id}`, { name: 'A2' }, token); // 4
    await ts.api('DELETE', `${H}/transactions/${t.id}`, undefined, token); // 5
    await ts.api('PUT', `${H}/budgets/2026-01/${c.id}`, { limit: 5 }, token); // 6
    const s3 = await ts.api('GET', `${H}/snapshot?seq=3`, undefined, token);
    expect(s3.body).toMatchObject({
      seq: 3,
      accounts: [{ ...a, balance: 70 }],
      categories: [c],
      transactions: [t],
      budgets: [],
      recurring: [],
    });
    const s5 = await ts.api('GET', `${H}/snapshot?seq=5`, undefined, token);
    expect(s5.body.accounts[0]).toMatchObject({ name: 'A2', balance: 100, version: 2 });
    expect(s5.body.transactions).toEqual([]);
    expect((await ts.api('GET', `${H}/snapshot?seq=0`, undefined, token)).body).toMatchObject({ seq: 0, accounts: [], categories: [], transactions: [], budgets: [], recurring: [] });
    expect((await ts.api('GET', `${H}/snapshot?seq=7`, undefined, token)).status).toBe(400);
    expect((await ts.api('GET', `${H}/snapshot?seq=-1`, undefined, token)).status).toBe(400);
  });

  it('undo create/update/delete, conflicts, already undone, redo', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A', 'USD', 100); // 1
    const c = await cat('Food'); // 2
    await ts.api('PATCH', `${H}/accounts/${a.id}`, { name: 'B' }, token); // 3
    await ts.api('PATCH', `${H}/accounts/${a.id}`, { openingBalance: 5 }, token); // 4
    const u = await ts.api('POST', `${H}/undo`, { seq: 3 }, token); // 5: name back to A
    expect(u.status).toBe(200);
    expect(u.body).toEqual({ reverted: [{ ...a, name: 'A', openingBalance: 5, balance: 5, version: 4 }], seq: 5 });
    expect((await ts.api('POST', `${H}/undo`, { seq: 3 }, token)).body.error.code).toBe('ALREADY_UNDONE');
    await ts.api('PATCH', `${H}/accounts/${a.id}`, { openingBalance: 6 }, token); // 6
    const conf = await ts.api('POST', `${H}/undo`, { seq: 4 }, token);
    expect(conf.status).toBe(409);
    expect(conf.body.error).toMatchObject({ code: 'UNDO_CONFLICT', conflicts: ['openingBalance'] });
    // redo (undo of undo)
    const redo = await ts.api('POST', `${H}/undo`, { seq: 5 }, token);
    expect(redo.body.reverted[0].name).toBe('B');
    // delete + undo restores same id
    expect((await ts.api('DELETE', `${H}/categories/${c.id}`, undefined, token)).status).toBe(204); // 8
    const r = await ts.api('POST', `${H}/undo`, { seq: 8 }, token);
    expect(r.body.reverted[0]).toMatchObject({ id: c.id, name: 'Food', version: 2 });
    // undo create of category with a transaction referencing it → IN_USE
    await ts.api('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: a.id, amount: 1, splits: [{ categoryId: c.id, amount: 1 }] }, token);
    expect((await ts.api('POST', `${H}/undo`, { seq: 2 }, token)).body.error.code).toBe('UNDO_CONFLICT');
    const c2 = await cat('Fresh');
    const hist = await ts.api('GET', `${H}/changes?since=0`, undefined, token);
    const seqC2 = hist.body.changes.find((x: any) => x.id === c2.id).seq;
    const del = await ts.api('POST', `${H}/undo`, { seq: seqC2 }, token);
    expect(del.body.reverted).toEqual([null]);
    const aud = await ts.api('GET', `${H}/audit?limit=1000`, undefined, token);
    expect(aud.body.entries.at(-1)).toMatchObject({ source: 'undo', action: 'delete', entity: 'category' });
    expect((await ts.api('POST', `${H}/undo`, { seq: 999 }, token)).status).toBe(400);
    const v = await ts.register();
    await ts.api('POST', `${H}/members`, { email: v.user.email, role: 'viewer' }, token);
    expect((await ts.api('POST', `${H}/undo`, { seq: 1 }, v.token)).status).toBe(403);
  });
});

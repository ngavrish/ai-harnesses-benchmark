import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setFamilyPlan } from './_plan.js';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

async function setup() {
  const s = await setupHousehold(ts);
  setFamilyPlan(ts, s.hid);
  const a = await s.acc('A', 'USD', 100);
  const b = await s.acc('B', 'USD', 200);
  const food = await s.cat('Food');
  const m = await ts.register();
  await ts.api('POST', `${s.H}/members`, { email: m.user.email, role: 'editor' }, s.token);
  const tx = (accountId: string, amount = 10, date = '2026-01-05') =>
    ts.api('POST', `${s.H}/transactions`, { type: 'expense', date, accountId, amount, splits: [{ categoryId: food.id, amount }] }, s.token);
  return { ...s, a, b, food, m, tx };
}

describe('access settings', () => {
  it('PUT access validation, response, members, changes row, 410', async () => {
    const s = await setup();
    const P = `${s.H}/members/${s.m.user.id}/access`;
    expect((await ts.api('PUT', P, { accounts: [s.a.id] }, s.m.token)).status).toBe(403);
    expect((await ts.api('PUT', `${s.H}/members/${s.user.id}/access`, { accounts: [s.a.id] }, s.token)).status).toBe(400);
    expect((await ts.api('PUT', `${s.H}/members/nobody/access`, { accounts: [s.a.id] }, s.token)).status).toBe(404);
    expect((await ts.api('PUT', P, { accounts: ['nope'] }, s.token)).status).toBe(400);
    expect((await ts.api('PUT', P, { accounts: [s.a.id, s.a.id] }, s.token)).status).toBe(400);
    expect((await ts.api('PUT', P, { accounts: 'some' }, s.token)).status).toBe(400);
    expect((await ts.api('PUT', P, { accounts: 'all', entities: ['nope'] }, s.token)).status).toBe(400);
    const before = (await ts.api('GET', `${s.H}/changes`, undefined, s.m.token)).body.cursor;
    const ids = [s.a.id, s.b.id].sort();
    const r = await ts.api('PUT', P, { accounts: [...ids].reverse() }, s.token);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ userId: s.m.user.id, accounts: ids, entities: 'all' });
    const mem = (await ts.api('GET', `${s.H}/members`, undefined, s.token)).body;
    expect(mem[0].accounts).toBe('all');
    expect(mem[1].accounts).toEqual(ids);
    // changes row for everyone, seq +1, no audit
    const ch = await ts.api('GET', `${s.H}/changes?since=${before}`, undefined, s.token);
    expect(ch.body.cursor).toBe(before + 1);
    expect(ch.body.changes).toEqual([
      { seq: before + 1, entity: 'access', id: s.m.user.id, deleted: false, data: { userId: s.m.user.id, accounts: ids, entities: 'all' } },
    ]);
    const audit = (await ts.api('GET', `${s.H}/audit`, undefined, s.token)).body.entries;
    expect(audit.some((e: any) => e.entity === 'access')).toBe(false);
    // the member must resync
    const g = await ts.api('GET', `${s.H}/changes?since=${before}`, undefined, s.m.token);
    expect(g.status).toBe(410);
    expect(g.body.error.code).toBe('RESYNC_REQUIRED');
    expect((await ts.api('GET', `${s.H}/changes?since=0`, undefined, s.m.token)).status).toBe(200);
    expect((await ts.api('GET', `${s.H}/changes?since=${before + 1}`, undefined, s.m.token)).status).toBe(200);
  });
});

describe('restricted member visibility', () => {
  it('invisible = nonexistent across REST, sync, changes, reports', async () => {
    const s = await setup();
    const ta = (await s.tx(s.a.id, 10)).body;
    const tb = (await s.tx(s.b.id, 20)).body;
    const trAB = (await ts.api('POST', `${s.H}/transactions`, { type: 'transfer', date: '2026-01-06', accountId: s.a.id, toAccountId: s.b.id, amount: 5 }, s.token)).body;
    const recB = (
      await ts.api('POST', `${s.H}/recurring`, { template: { type: 'expense', accountId: s.b.id, amount: 1, splits: [{ categoryId: s.food.id, amount: 1 }] }, startDate: '2026-01-01', frequency: 'monthly' }, s.token)
    ).body;
    await ts.api('PUT', `${s.H}/members/${s.m.user.id}/access`, { accounts: [s.a.id] }, s.token);
    const M = s.m.token;
    const accs = (await ts.api('GET', `${s.H}/accounts`, undefined, M)).body;
    expect(accs.map((x: any) => x.id)).toEqual([s.a.id]);
    expect((await ts.api('GET', `${s.H}/accounts/${s.b.id}`, undefined, M)).status).toBe(404);
    expect((await ts.api('GET', `${s.H}/accounts/${s.b.id}/balance`, undefined, M)).status).toBe(404);
    expect((await ts.api('PATCH', `${s.H}/accounts/${s.b.id}`, { name: 'Z' }, M)).status).toBe(404);
    expect((await ts.api('DELETE', `${s.H}/accounts/${s.b.id}`, undefined, M)).status).toBe(404);
    const txs = (await ts.api('GET', `${s.H}/transactions`, undefined, M)).body.map((x: any) => x.id);
    expect(txs.sort()).toEqual([ta.id, trAB.id].sort());
    expect((await ts.api('GET', `${s.H}/transactions/${tb.id}`, undefined, M)).status).toBe(404);
    expect((await ts.api('GET', `${s.H}/transactions/${trAB.id}`, undefined, M)).status).toBe(200);
    // transfer visible via one side only: cannot modify/delete
    expect((await ts.api('PATCH', `${s.H}/transactions/${trAB.id}`, { note: 'x' }, M)).status).toBe(404);
    expect((await ts.api('DELETE', `${s.H}/transactions/${trAB.id}`, undefined, M)).status).toBe(404);
    // reference to invisible account = nonexistent
    const cr = await ts.api('POST', `${s.H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: s.b.id, amount: 1, splits: [{ categoryId: s.food.id, amount: 1 }] }, M);
    expect(cr.status).toBe(404);
    expect((await ts.api('PATCH', `${s.H}/transactions/${ta.id}`, { accountId: s.b.id }, M)).status).toBe(404);
    expect((await ts.api('PATCH', `${s.H}/transactions/${ta.id}`, { note: 'mine' }, M)).status).toBe(200);
    // DUPLICATE_NAME still across whole household
    expect((await ts.api('POST', `${s.H}/accounts`, { name: 'b', currency: 'USD' }, M)).body.error.code).toBe('DUPLICATE_NAME');
    expect((await ts.api('GET', `${s.H}/recurring`, undefined, M)).body).toEqual([]);
    expect((await ts.api('GET', `${s.H}/recurring/${recB.id}`, undefined, M)).status).toBe(404);
    // sync
    const sy = await ts.api(
      'POST',
      `${s.H}/sync`,
      {
        clientId: 'm',
        ops: [
          { opId: '1', entity: 'transaction', action: 'update', id: tb.id, baseVersion: 1, data: { note: 'x' } },
          { opId: '2', entity: 'transaction', action: 'delete', id: tb.id },
          { opId: '3', entity: 'account', action: 'update', id: s.b.id, baseVersion: 1, data: { name: 'q' } },
        ],
      },
      M,
    );
    expect(sy.body.results.map((r: any) => [r.status, r.code, r.entity])).toEqual([
      ['rejected', 'NOT_FOUND', null],
      ['rejected', 'NOT_FOUND', null],
      ['rejected', 'NOT_FOUND', null],
    ]);
    // changes since 0 only visible entities (+ access row)
    const ch = (await ts.api('GET', `${s.H}/changes?since=0`, undefined, M)).body.changes;
    const seen = ch.map((x: any) => x.id);
    expect(seen).not.toContain(s.b.id);
    expect(seen).not.toContain(tb.id);
    expect(seen).not.toContain(recB.id);
    expect(seen).toContain(trAB.id);
    expect(seen).toContain(s.food.id);
    // reports
    const nw = (await ts.api('GET', `${s.H}/reports/networth?from=2026-01&to=2026-01`, undefined, M)).body;
    expect(nw.months[0].value).toBe(100 - 10 - 5);
    const cf = (await ts.api('GET', `${s.H}/reports/cashflow?from=2026-01&to=2026-01`, undefined, M)).body;
    expect(cf.months[0].expense).toBe(10);
    const cats = (await ts.api('GET', `${s.H}/reports/categories?month=2026-01`, undefined, M)).body;
    expect(cats.categories[0].spent).toBe(10);
    await ts.api('PUT', `${s.H}/budgets/2026-01/${s.food.id}`, { limit: 100 }, s.token);
    const bud = (await ts.api('GET', `${s.H}/budgets?month=2026-01`, undefined, M)).body;
    expect(bud[0].spent).toBe(30);
    // forbidden actions
    expect((await ts.api('POST', `${s.H}/recurring/run`, { until: '2026-01-31' }, M)).status).toBe(403);
    expect((await ts.api('GET', `${s.H}/backup`, undefined, M)).status).toBe(403);
    expect((await ts.api('GET', `${s.H}/audit`, undefined, M)).status).toBe(403);
    // undo of invisible entity change
    const chOwner = (await ts.api('GET', `${s.H}/changes?since=0`, undefined, s.token)).body.changes;
    const tbSeq = chOwner.find((x: any) => x.id === tb.id).seq;
    expect((await ts.api('POST', `${s.H}/undo`, { seq: tbSeq }, M)).status).toBe(404);
  });

  it('created account joins the list; deleted account leaves it; transfer-ownership → all', async () => {
    const s = await setup();
    const P = `${s.H}/members/${s.m.user.id}/access`;
    await ts.api('PUT', P, { accounts: [s.a.id] }, s.token);
    const n = (await ts.api('POST', `${s.H}/accounts`, { name: 'Mine', currency: 'USD' }, s.m.token)).body;
    const list = (await ts.api('GET', `${s.H}/accounts`, undefined, s.m.token)).body.map((x: any) => x.id);
    expect(list).toEqual([s.a.id, n.id]);
    const sy = await ts.api('POST', `${s.H}/sync`, { clientId: 'x', ops: [{ opId: '1', entity: 'account', action: 'create', data: { name: 'Synced', currency: 'USD' } }] }, s.m.token);
    const sid = sy.body.results[0].entity.id;
    let mem = (await ts.api('GET', `${s.H}/members`, undefined, s.token)).body[1];
    expect(mem.accounts).toEqual([s.a.id, n.id, sid].sort());
    expect((await ts.api('DELETE', `${s.H}/accounts/${n.id}`, undefined, s.token)).status).toBe(204);
    mem = (await ts.api('GET', `${s.H}/members`, undefined, s.token)).body[1];
    expect(mem.accounts).toEqual([s.a.id, sid].sort());
    const to = await ts.api('POST', `${s.H}/transfer-ownership`, { userId: s.m.user.id }, s.token);
    expect(to.status).toBe(200);
    const ms = (await ts.api('GET', `${s.H}/members`, undefined, s.token)).body;
    expect(ms.map((x: any) => [x.role, x.accounts])).toEqual([
      ['editor', 'all'],
      ['owner', 'all'],
    ]);
  });
});

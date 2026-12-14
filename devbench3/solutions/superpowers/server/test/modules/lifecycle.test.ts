import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setFamilyPlan } from './_plan.js';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00.000Z' });
});
afterAll(async () => ts.close());

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** Replace every UUID by its first-appearance index. */
function normIds(v: unknown): unknown {
  const seen = new Map<string, string>();
  const txt = JSON.stringify(v).replace(UUID, (m) => {
    if (!seen.has(m)) seen.set(m, `#${seen.size}`);
    return seen.get(m)!;
  });
  return JSON.parse(txt);
}

describe('ownership and leave', () => {
  it('transfer-ownership, leave', async () => {
    const s = await setupHousehold(ts);
    const e = await ts.register();
    await ts.api('POST', `${s.H}/members`, { email: e.user.email, role: 'viewer' }, s.token);
    expect((await ts.api('POST', `${s.H}/transfer-ownership`, { userId: e.user.id }, e.token)).status).toBe(403);
    expect((await ts.api('POST', `${s.H}/transfer-ownership`, { userId: 'nobody' }, s.token)).status).toBe(404);
    expect((await ts.api('POST', `${s.H}/leave`, undefined, s.token)).body.error.code).toBe('OWNER_MUST_TRANSFER');
    const r = await ts.api('POST', `${s.H}/transfer-ownership`, { userId: e.user.id }, s.token);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: s.hid, role: 'editor' });
    const ms = (await ts.api('GET', `${s.H}/members`, undefined, e.token)).body;
    expect(ms.map((m: any) => [m.userId, m.role])).toEqual([
      [s.user.id, 'editor'],
      [e.user.id, 'owner'],
    ]);
    const audit = (await ts.api('GET', `${s.H}/audit`, undefined, e.token)).body.entries.filter((x: any) => x.source === 'members');
    expect(audit.slice(-2).map((x: any) => [x.entity, x.id, x.after.role])).toEqual([
      ['member', e.user.id, 'owner'],
      ['member', s.user.id, 'editor'],
    ]);
    expect((await ts.api('POST', `${s.H}/leave`, undefined, s.token)).status).toBe(204);
    expect((await ts.api('GET', s.H, undefined, s.token)).status).toBe(404);
  });
});

describe('export and delete user', () => {
  it('GET /api/me/export', async () => {
    const s = await setupHousehold(ts);
    setFamilyPlan(ts, s.hid);
    const a = await s.acc('A');
    const b = await s.acc('B');
    const food = await s.cat('Food');
    const m = await ts.register();
    await ts.api('POST', `${s.H}/members`, { email: m.user.email, role: 'editor' }, s.token);
    for (const acc of [a, b])
      await ts.api('POST', `${s.H}/transactions`, { type: 'expense', date: '2026-01-05', accountId: acc.id, amount: 5, splits: [{ categoryId: food.id, amount: 5 }] }, s.token);
    await ts.api('PUT', `${s.H}/members/${m.user.id}/access`, { accounts: [a.id] }, s.token);
    const ex = await ts.api('GET', '/api/me/export', undefined, m.token);
    expect(ex.status).toBe(200);
    expect(ex.body.user).toMatchObject({ id: m.user.id, email: m.user.email });
    expect(typeof ex.body.user.createdAt).toBe('string');
    const h = ex.body.households[0];
    expect(h).toMatchObject({ id: s.hid, name: 'Home', role: 'editor', baseCurrency: 'USD', timezone: 'UTC', budgets: [], recurring: [], rules: [], settlements: [], conversations: [] });
    expect(h.accounts.map((x: any) => x.id)).toEqual([a.id]);
    expect(h.transactions.length).toBe(1);
    expect(h.categories.length).toBe(1);
    const own = (await ts.api('GET', '/api/me/export', undefined, s.token)).body.households[0];
    expect(own.transactions.length).toBe(2);
  });

  it('DELETE /api/me', async () => {
    const owner = await setupHousehold(ts);
    const u = await ts.register();
    await ts.api('POST', `${owner.H}/members`, { email: u.user.email, role: 'editor' }, owner.token);
    const solo = await ts.api('POST', '/api/households', { name: 'Solo', baseCurrency: 'EUR' }, u.token);
    const acc = await owner.acc('A');
    const food = await owner.cat('Food');
    await ts.api(
      'POST',
      `${owner.H}/transactions`,
      { type: 'expense', date: '2026-01-05', accountId: acc.id, amount: 10, splits: [{ categoryId: food.id, amount: 10 }], shared: { paidBy: owner.user.id, mode: 'equal', parts: [{ userId: owner.user.id }, { userId: u.user.id }] } },
      owner.token,
    );
    // owner with other members cannot delete
    const blocked = await ts.api('DELETE', '/api/me', { password: 'password123' }, owner.token);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toMatchObject({ code: 'OWNER_MUST_TRANSFER', households: [owner.hid] });
    expect((await ts.api('DELETE', '/api/me', { password: 'wrong-password' }, u.token)).status).toBe(401);
    const del = await ts.api('DELETE', '/api/me', { password: 'password123' }, u.token);
    expect(del.status).toBe(204);
    expect((await ts.api('GET', '/api/me', undefined, u.token)).status).toBe(401);
    const ms = (await ts.api('GET', `${owner.H}/members`, undefined, owner.token)).body;
    expect(ms.map((x: any) => x.userId)).toEqual([owner.user.id]);
    expect(ts.app.db.prepare('SELECT COUNT(*) AS n FROM households WHERE id = ?').get(solo.body.id)).toEqual({ n: 0 });
    expect(ts.app.db.prepare('SELECT COUNT(*) AS n FROM members WHERE hid = ?').get(solo.body.id)).toEqual({ n: 0 });
    // shares stay as they were
    const t = (await ts.api('GET', `${owner.H}/transactions`, undefined, owner.token)).body[0];
    expect(t.shared.parts.map((p: any) => p.userId)).toEqual([owner.user.id, u.user.id]);
    // email is free again → new user id
    const again = await ts.register(u.user.email);
    expect(again.user.id).not.toBe(u.user.id);
    // audit shows deleted-user for the removed member's own actions? (member delete actor is the user)
    const audit = (await ts.api('GET', `${owner.H}/audit`, undefined, owner.token)).body.entries;
    expect(audit[audit.length - 1]).toMatchObject({ entity: 'member', id: u.user.id, action: 'delete', actor: 'deleted-user' });
  });
});

describe('backup and restore', () => {
  it('round trip: backup(restore(backup)) equals backup modulo ids', async () => {
    const s = await setupHousehold(ts);
    setFamilyPlan(ts, s.hid);
    const a = await s.acc('Cash', 'USD', 1000);
    const e = await s.acc('Euro', 'EUR', 50);
    const tmp = await s.acc('Tmp', 'USD', 0);
    await ts.api('DELETE', `${s.H}/accounts/${tmp.id}`, undefined, s.token);
    const food = await s.cat('Food');
    const fun = await s.cat('Fun');
    const sal = await s.cat('Salary', 'income');
    await ts.api('PUT', `${s.H}/rates/EUR/2026-01-01`, { rate: '1.1' }, s.token);
    const T = (body: any) => ts.api('POST', `${s.H}/transactions`, body, s.token);
    await T({ type: 'expense', date: '2026-01-05', accountId: a.id, amount: 300, splits: [{ categoryId: food.id, amount: 200 }, { categoryId: fun.id, amount: 100 }], payee: 'Shop', note: 'n', tags: ['x', 'a'], shared: { paidBy: s.user.id, mode: 'equal', parts: [{ userId: s.user.id }] } });
    await T({ type: 'income', date: '2026-01-06', accountId: e.id, amount: 70, splits: [{ categoryId: sal.id, amount: 70 }] });
    await T({ type: 'transfer', date: '2026-01-07', accountId: a.id, toAccountId: e.id, amount: 110, toAmount: 100 });
    const rec = (await ts.api('POST', `${s.H}/recurring`, { template: { type: 'expense', accountId: a.id, amount: 9, splits: [{ categoryId: fun.id, amount: 9 }], payee: 'Sub' }, startDate: '2026-02-01', frequency: 'monthly', endDate: '2026-03-31' }, s.token)).body;
    await ts.api('POST', `${s.H}/recurring/run`, { until: '2026-03-31' }, s.token);
    const rec2 = (await ts.api('POST', `${s.H}/recurring`, { template: { type: 'expense', accountId: a.id, amount: 1, splits: [{ categoryId: fun.id, amount: 1 }] }, startDate: '2026-04-01', frequency: 'daily', endDate: '2026-04-01' }, s.token)).body;
    await ts.api('POST', `${s.H}/recurring/run`, { until: '2026-04-30' }, s.token);
    await ts.api('DELETE', `${s.H}/recurring/${rec2.id}`, undefined, s.token);
    expect(rec.id).toBeTruthy();
    await ts.api('PUT', `${s.H}/budgets/2026-01/${food.id}`, { limit: 500, rollover: true }, s.token);
    const rule = await ts.api(
      'POST',
      `${s.H}/rules`,
      { name: 'R', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: a.id }], actions: [{ type: 'setCategory', categoryId: food.id }, { type: 'splitPercent', parts: [{ categoryId: food.id, percent: 50 }, { categoryId: fun.id, percent: 50 }] }] },
      s.token,
    );
    expect(rule.status).toBe(201);
    const bal = (await ts.api('GET', `${s.H}/accounts/${a.id}/balance?asOf=2026-01-31`, undefined, s.token)).body.balance;
    expect((await ts.api('POST', `${s.H}/accounts/${a.id}/reconcile`, { date: '2026-01-31', balance: bal }, s.token)).status).toBe(200);
    await ts.api('PUT', `${s.H}/period`, { closedThrough: '2026-01' }, s.token);

    const b1 = await ts.api('GET', `${s.H}/backup`, undefined, s.token);
    expect(b1.status).toBe(200);
    expect(b1.body.format).toBe('fb-backup/1');
    expect(b1.body.household).toEqual({ name: 'Home', baseCurrency: 'USD', timezone: 'UTC' });
    expect(b1.body.closedThrough).toBeUndefined();
    expect(b1.body.accounts.length).toBe(2);
    expect(b1.body.accounts[0].reconciledThrough).toBe('2026-01-31');
    expect(b1.body.rates).toEqual((await ts.api('GET', `${s.H}/rates`, undefined, s.token)).body);
    expect(b1.body.transactions.length).toBe(6);
    expect(b1.body.rules.length).toBe(1);

    const r = await ts.api('POST', '/api/households/restore', b1.body, s.token);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: 'Home', baseCurrency: 'USD', role: 'owner', closedThrough: null });
    expect(r.body.id).not.toBe(s.hid);
    const H2 = `/api/households/${r.body.id}`;
    const b2 = await ts.api('GET', `${H2}/backup`, undefined, s.token);
    expect(normIds(b2.body)).toEqual(normIds(b1.body));
    // fresh ids, version 1
    const accs = (await ts.api('GET', `${H2}/accounts`, undefined, s.token)).body;
    expect(accs.map((x: any) => x.version)).toEqual([1, 1]);
    expect(accs.map((x: any) => x.id)).not.toContain(a.id);
    expect(accs[0].balance).toBe((await ts.api('GET', `${s.H}/accounts/${a.id}`, undefined, s.token)).body.balance);
    // generated occurrences are not re-created
    expect((await ts.api('POST', `${H2}/recurring/run`, { until: '2026-03-31' }, s.token)).body.created).toEqual([]);
    // restore of restore again equal
    const r3 = await ts.api('POST', '/api/households/restore', b2.body, s.token);
    const b3 = await ts.api('GET', `/api/households/${r3.body.id}/backup`, undefined, s.token);
    expect(normIds(b3.body)).toEqual(normIds(b1.body));
  });

  it('restore validation, shared dropped for foreign users, owner-only backup', async () => {
    const s = await setupHousehold(ts);
    const other = await ts.register();
    const v = await ts.register();
    await ts.api('POST', `${s.H}/members`, { email: v.user.email, role: 'viewer' }, s.token);
    expect((await ts.api('GET', `${s.H}/backup`, undefined, v.token)).status).toBe(403);
    const a = await s.acc('A');
    const food = await s.cat('Food');
    await ts.api(
      'POST',
      `${s.H}/transactions`,
      { type: 'expense', date: '2026-01-05', accountId: a.id, amount: 10, splits: [{ categoryId: food.id, amount: 10 }], shared: { paidBy: s.user.id, mode: 'equal', parts: [{ userId: s.user.id }] } },
      s.token,
    );
    const b = (await ts.api('GET', `${s.H}/backup`, undefined, s.token)).body;
    const count = async () => (await ts.api('GET', '/api/me', undefined, other.token)).body.households.length;
    const n0 = await count();
    const bad = [
      { ...b, format: 'x' },
      { ...b, household: { name: '', baseCurrency: 'USD' } },
      { ...b, accounts: 'nope' },
      { ...b, transactions: [{ ...b.transactions[0], accountId: 'missing' }] },
      { ...b, budgets: [{ month: '2026-01', categoryId: 'missing', limit: 5, rollover: false }] },
      { ...b, transactions: [{ ...b.transactions[0], amount: -1 }] },
      { ...b, accounts: [b.accounts[0], b.accounts[0]] },
    ];
    for (const x of bad) {
      const r = await ts.api('POST', '/api/households/restore', x, other.token);
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    expect(await count()).toBe(n0);
    const ok = await ts.api('POST', '/api/households/restore', b, other.token);
    expect(ok.status).toBe(201);
    const t = (await ts.api('GET', `/api/households/${ok.body.id}/transactions`, undefined, other.token)).body[0];
    expect(t.shared).toBe(null);
  });
});

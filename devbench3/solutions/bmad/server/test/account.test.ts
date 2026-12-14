import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;
let paybill: http.Server;
const paybillCalls: { method: string; url: string; body: any }[] = [];

beforeAll(async () => {
  paybill = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      paybillCalls.push({ method: req.method!, url: req.url!, body });
      const m = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(req.url ?? '');
      res.writeHead(m ? 200 : 404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(m ? subscription(decodeURIComponent(m[1]), 'canceled', 2) : { error: 'nope' }));
    });
  });
  await new Promise<void>((r) => paybill.listen(0, '127.0.0.1', () => r()));
  const url = `http://127.0.0.1:${(paybill.address() as AddressInfo).port}`;
  s = await startTestServer({ PAYBILL_URL: url, PAYBILL_KEY: 'k', PAYBILL_WEBHOOK_SECRET: 'w' });
  await client(s.base).put('/api/__test/clock', { now: '2024-06-15T12:00:00Z' });
});
afterAll(async () => {
  await s?.close();
  await new Promise<void>((r) => paybill.close(() => r()));
});

function subscription(id: string, status: string, version: number, reference = 'x') {
  return {
    id, customer: 'cus', plan: 'family', status, currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    cancelAtPeriodEnd: false, pastDueSince: null, reference, version,
  };
}

async function giveSubscription(hid: string, id = `sub_${hid}`) {
  const { db } = await import('../src/db.js');
  db().run("INSERT OR REPLACE INTO kv (hid, k, v) VALUES (?, 'subscription', ?)", hid, JSON.stringify(subscription(id, 'active', 1, hid)));
}

async function withMember(role = 'editor') {
  const h = await newHousehold(s.base);
  const m = await newUser(s.base);
  await h.u.post(`${h.H}/members`, { email: m.email, role });
  return { ...h, m };
}

describe('transfer-ownership and leave', () => {
  it('transfers ownership', async () => {
    const { u, H, m } = await withMember();
    expect((await m.post(`${H}/transfer-ownership`, { userId: u.userId })).status).toBe(403);
    expect((await u.post(`${H}/transfer-ownership`, { userId: 'nobody' })).status).toBe(404);
    expect((await u.post(`${H}/transfer-ownership`, {})).status).toBe(400);
    const r = await u.post(`${H}/transfer-ownership`, { userId: m.userId });
    expect(r.status).toBe(200);
    expect(r.body.role).toBe('editor');
    const members = (await m.get(`${H}/members`)).body;
    expect(members.find((x: any) => x.userId === m.userId).role).toBe('owner');
    expect(members.find((x: any) => x.userId === u.userId).role).toBe('editor');
    const audit = (await m.get(`${H}/audit`)).body.entries;
    expect(audit.slice(-2).every((e: any) => e.source === 'members' && e.entity === 'member')).toBe(true);
    expect((await u.get(`${H}/audit`)).status).toBe(403);
  });

  it('leave', async () => {
    const { u, H, m } = await withMember('viewer');
    const r = await u.post(`${H}/leave`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('OWNER_MUST_TRANSFER');
    expect((await m.post(`${H}/leave`)).status).toBe(204);
    expect((await m.get(H)).status).toBe(404);
    expect((await u.get(`${H}/members`)).body).toHaveLength(1);
  });
});

describe('GET /api/me/export', () => {
  it('exports accessible data only', async () => {
    const { u, H, hid, m } = await withMember();
    const a1 = (await u.post(`${H}/accounts`, { name: 'A1', currency: 'USD' })).body;
    const a2 = (await u.post(`${H}/accounts`, { name: 'A2', currency: 'USD' })).body;
    const cat = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
    const t1 = (await u.post(`${H}/transactions`, { type: 'expense', date: '2024-01-01', accountId: a1.id, amount: 5, splits: [{ categoryId: cat.id, amount: 5 }] })).body;
    const t3 = (await u.post(`${H}/transactions`, { type: 'expense', date: '2024-02-01', accountId: a1.id, amount: 3, splits: [{ categoryId: cat.id, amount: 3 }] })).body;
    await u.post(`${H}/transactions`, { type: 'expense', date: '2024-01-02', accountId: a2.id, amount: 6, splits: [{ categoryId: cat.id, amount: 6 }] });
    await u.post(`${H}/settle/payments`, { from: m.userId, to: u.userId, amount: 1, date: '2024-01-01' });
    await u.put(`${H}/members/${m.userId}/access`, { accounts: [a1.id] });
    const own = await m.post('/api/households', { name: 'Mine', baseCurrency: 'EUR' });
    const r = await m.get('/api/me/export');
    expect(r.status).toBe(200);
    expect(r.body.user).toEqual({ id: m.userId, email: m.email, createdAt: expect.any(String) });
    expect(r.body.households.map((h: any) => h.id)).toEqual([hid, own.body.id]);
    const h = r.body.households[0];
    expect(h).toMatchObject({ name: 'Home', role: 'editor', baseCurrency: 'USD', timezone: 'UTC', conversations: [], rules: [], recurring: [], budgets: [] });
    expect(h.accounts.map((a: any) => a.id)).toEqual([a1.id]);
    expect(h.accounts[0].balance).toBe(-8);
    expect(h.transactions.map((t: any) => t.id)).toEqual([t3.id, t1.id]);
    expect(h.categories).toHaveLength(1);
    expect(h.settlements).toHaveLength(1);
    expect(r.body.households[1]).toMatchObject({ name: 'Mine', role: 'owner', accounts: [] });
  });
});

describe('DELETE /api/me', () => {
  it('checks password and ownership', async () => {
    const { u, H, hid } = await withMember();
    let r = await u.call('DELETE', '/api/me', { password: 'wrong-password' });
    expect(r.status).toBe(401);
    r = await u.call('DELETE', '/api/me', {});
    expect(r.status).toBe(400);
    r = await u.call('DELETE', '/api/me', { password: 'password123' });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'OWNER_MUST_TRANSFER', households: [hid] });
    expect((await u.get(H)).status).toBe(200);
  });

  it('deletes the user, solo households (cancelling PayBill) and memberships', async () => {
    const other = await newHousehold(s.base);
    const me = await newUser(s.base);
    await other.u.post(`${other.H}/members`, { email: me.email, role: 'editor' });
    const acc = (await other.u.post(`${other.H}/accounts`, { name: 'A', currency: 'USD' })).body;
    const cat = (await other.u.post(`${other.H}/categories`, { name: 'C', kind: 'expense' })).body;
    const t = (await other.u.post(`${other.H}/transactions`, {
      type: 'expense', date: '2024-01-01', accountId: acc.id, amount: 10, splits: [{ categoryId: cat.id, amount: 10 }],
      shared: { paidBy: other.u.userId, mode: 'equal', parts: [{ userId: other.u.userId }, { userId: me.userId }] },
    })).body;
    const solo = await me.post('/api/households', { name: 'Solo', baseCurrency: 'USD' });
    await giveSubscription(solo.body.id);
    paybillCalls.length = 0;
    const r = await me.call('DELETE', '/api/me', { password: 'password123' });
    expect(r.status).toBe(204);
    expect(paybillCalls).toEqual([{ method: 'POST', url: `/v1/subscriptions/sub_${solo.body.id}/cancel`, body: { atPeriodEnd: false } }]);
    expect((await me.get('/api/me')).status).toBe(401);
    expect((await other.u.get(`/api/households/${solo.body.id}`)).status).toBe(404);
    const members = (await other.u.get(`${other.H}/members`)).body;
    expect(members.map((x: any) => x.userId)).toEqual([other.u.userId]);
    // shares stay as they are
    expect((await other.u.get(`${other.H}/transactions/${t.id}`)).body.shared.parts[1]).toEqual({ userId: me.userId, share: 5 });
    // audit shows deleted-user for the removed actor
    const audit = (await other.u.get(`${other.H}/audit`)).body.entries;
    expect(audit.at(-1)).toMatchObject({ entity: 'member', action: 'delete', actor: 'deleted-user' });
    // email is free again, new id
    const again = await client(s.base).post('/api/auth/register', { email: me.email, password: 'password123' });
    expect(again.status).toBe(201);
    expect(again.body.user.id).not.toBe(me.userId);
  });
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function canon(b: unknown): unknown {
  const ids = new Map<string, string>();
  const label = (id: string) => {
    if (!ids.has(id)) ids.set(id, `#${ids.size}`);
    return ids.get(id)!;
  };
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) o[k] = walk((v as Record<string, unknown>)[k]);
      return o;
    }
    if (typeof v === 'string' && UUID.test(v)) return label(v);
    if (typeof v === 'string' && /^\d{4}-\d{2}:/.test(v) && UUID.test(v.slice(8))) return v.slice(0, 8) + label(v.slice(8));
    return v;
  };
  return walk(b);
}

async function richHousehold() {
  const { u, H, hid } = await newHousehold(s.base);
  await giveSubscription(hid);
  const usd = (await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 1000 })).body;
  const eur = (await u.post(`${H}/accounts`, { name: 'Euro', currency: 'EUR' })).body;
  const food = (await u.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const fun = (await u.post(`${H}/categories`, { name: 'Fun', kind: 'expense' })).body;
  const sal = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
  await u.put(`${H}/rates/EUR/2024-01-01`, { rate: '1.1' });
  await u.post(`${H}/transactions`, { type: 'income', date: '2024-01-05', accountId: usd.id, amount: 5000, splits: [{ categoryId: sal.id, amount: 5000 }], payee: 'Job' });
  await u.post(`${H}/transactions`, {
    type: 'expense', date: '2024-01-06', accountId: usd.id, amount: 300, tags: ['a'], note: 'n',
    splits: [{ categoryId: food.id, amount: 200 }, { categoryId: fun.id, amount: 100 }],
    shared: { paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }] },
  });
  await u.post(`${H}/transactions`, { type: 'transfer', date: '2024-01-07', accountId: usd.id, toAccountId: eur.id, amount: 1100, toAmount: 1000 });
  await u.put(`${H}/budgets/2024-01/${food.id}`, { limit: 1000, rollover: true });
  const rule = (await u.post(`${H}/recurring`, {
    template: { type: 'expense', accountId: usd.id, amount: 50, splits: [{ categoryId: fun.id, amount: 50 }] },
    startDate: '2024-02-01', frequency: 'monthly',
  })).body;
  const gen = (await u.post(`${H}/recurring/run`, { until: '2024-03-15' })).body.created;
  await u.del(`${H}/transactions/${gen[0].id}`);
  const gone = (await u.post(`${H}/recurring`, {
    template: { type: 'expense', accountId: usd.id, amount: 5, splits: [{ categoryId: fun.id, amount: 5 }] },
    startDate: '2024-02-01', frequency: 'monthly', endDate: '2024-02-01',
  })).body;
  await u.post(`${H}/recurring/run`, { until: '2024-02-01' });
  await u.del(`${H}/recurring/${gone.id}`);
  const bal = (await u.get(`${H}/accounts/${usd.id}/balance?asOf=2024-01-31`)).body.balance;
  await u.post(`${H}/accounts/${usd.id}/reconcile`, { date: '2024-01-31', balance: bal });
  await u.put(`${H}/period`, { closedThrough: '2024-01' });
  return { u, H, hid, usd, eur, food, rule };
}

describe('backup / restore', () => {
  it('round-trips equal up to ids into a new household', async () => {
    const { u, H, usd } = await richHousehold();
    const b1 = await u.get(`${H}/backup`);
    expect(b1.status).toBe(200);
    expect(b1.body.format).toBe('fb-backup/1');
    expect(b1.body.household).toEqual({ name: 'Home', baseCurrency: 'USD', timezone: 'UTC' });
    for (const k of ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'rules', 'rates', 'settlements']) expect(Array.isArray(b1.body[k])).toBe(true);
    expect(b1.body.closedThrough).toBeUndefined();
    expect(b1.body.accounts.find((a: any) => a.id === usd.id).reconciledThrough).toBe('2024-01-31');
    const r = await u.post('/api/households/restore', b1.body);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: 'Home', baseCurrency: 'USD', role: 'owner', closedThrough: null });
    const H2 = `/api/households/${r.body.id}`;
    const b2 = await u.get(`${H2}/backup`);
    expect(canon(b2.body)).toEqual(canon(b1.body));
    const ids1 = new Set(b1.body.accounts.map((a: any) => a.id));
    expect(b2.body.accounts.some((a: any) => ids1.has(a.id))).toBe(false);
    // fresh versions and seq, reconciledThrough kept, data usable
    const ch = (await u.get(`${H2}/changes?since=0`)).body;
    expect(ch.changes.every((c: any) => c.data.version === 1)).toBe(true);
    expect(ch.changes[0].seq).toBe(1);
    const acc = (await u.get(`${H2}/accounts`)).body.find((a: any) => a.name === 'Cash');
    expect(acc.reconciledThrough).toBe('2024-01-31');
    expect((await u.get(`${H2}/budgets?month=2024-01`)).body[0].spent).toBe(200);
    // already generated occurrences are not generated again
    expect((await u.post(`${H2}/recurring/run`, { until: '2024-03-15' })).body.created).toEqual([]);
  });

  it('only owner can back up; shared with foreign users becomes null; free limits not applied', async () => {
    const { u, H, m, hid } = await withMember();
    await giveSubscription(hid);
    expect((await m.get(`${H}/backup`)).status).toBe(403);
    const cat = (await u.post(`${H}/categories`, { name: 'C', kind: 'expense' })).body;
    const accs = [];
    for (let i = 0; i < 6; i++) accs.push((await u.post(`${H}/accounts`, { name: `A${i}`, currency: 'USD' })).body);
    await u.post(`${H}/transactions`, {
      type: 'expense', date: '2024-01-01', accountId: accs[0].id, amount: 10, splits: [{ categoryId: cat.id, amount: 10 }],
      shared: { paidBy: u.userId, mode: 'equal', parts: [{ userId: u.userId }, { userId: m.userId }] },
    });
    await u.post(`${H}/settle/payments`, { from: m.userId, to: u.userId, amount: 3, date: '2024-01-02' });
    const b = (await u.get(`${H}/backup`)).body;
    const r = await m.post('/api/households/restore', b);
    expect(r.status).toBe(201);
    const H2 = `/api/households/${r.body.id}`;
    expect((await m.get(`${H2}/accounts`)).body).toHaveLength(6);
    expect((await m.get(`${H2}/transactions`)).body[0].shared).toBeNull();
    expect((await m.get(`${H2}/settle/payments`)).body).toHaveLength(1);
  });

  it('rejects invalid backups without creating anything', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'A', currency: 'USD' })).body;
    const cat = (await u.post(`${H}/categories`, { name: 'C', kind: 'expense' })).body;
    await u.post(`${H}/transactions`, { type: 'expense', date: '2024-01-01', accountId: acc.id, amount: 10, splits: [{ categoryId: cat.id, amount: 10 }] });
    const b = (await u.get(`${H}/backup`)).body;
    const count = async () => (await u.get('/api/me')).body.households.length;
    const before = await count();
    const bad = async (body: unknown) => {
      const r = await u.post('/api/households/restore', body);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    };
    await bad({ ...b, format: 'other' });
    await bad({ ...b, household: { name: '', baseCurrency: 'USD' } });
    await bad({ ...b, accounts: 'x' });
    await bad({ ...b, accounts: [] });
    await bad({ ...b, transactions: [{ ...b.transactions[0], amount: -1 }] });
    await bad({ ...b, categories: [...b.categories, b.categories[0]] });
    await bad({ ...b, rates: [{ currency: 'EUR', date: '2024-01-01', rate: 'x' }] });
    await bad({ ...b, transactions: [{ ...b.transactions[0], splits: 'x' }] });
    await bad({ ...b, transactions: [{ ...b.transactions[0], splits: [null] }] });
    await bad({ ...b, transactions: [{ ...b.transactions[0], accountId: crypto.randomUUID() }] });
    await bad({ ...b, recurringDone: [{ recurringId: 'nope', date: '2024-01-01' }] });
    expect(await count()).toBe(before);
  });
});

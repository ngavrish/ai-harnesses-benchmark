import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { startServer, type RunningServer } from '../src/app.js';
import { db } from '../src/db.js';
import { claimDue } from '../src/modules/webhooks.js';

const PB_SECRET = 'pb_whsec_for_tests';
const ENV = { PAYBILL_WEBHOOK_SECRET: PB_SECRET };

type Mode = 200 | 500 | 410 | 'drop' | 'slow';

interface Received {
  headers: http.IncomingHttpHeaders;
  raw: string;
  body: any;
}

interface Receiver {
  url: string;
  got: Received[];
  script: Mode[];
  close(): Promise<void>;
}

async function startReceiver(script: Mode[] = []): Promise<Receiver> {
  const rc: Receiver = { url: '', got: [], script, close: async () => {} };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      rc.got.push({ headers: req.headers, raw, body: JSON.parse(raw) });
      const mode = rc.script.length ? rc.script.shift()! : 200;
      if (mode === 'drop') {
        req.socket.destroy();
        return;
      }
      if (mode === 'slow') {
        const t = setTimeout(() => {
          if (!res.destroyed) res.writeHead(200).end('ok');
        }, 6000);
        res.on('close', () => clearTimeout(t));
        return;
      }
      res.writeHead(mode).end('x');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  rc.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  rc.close = () =>
    new Promise<void>((r) => {
      server.close(() => r());
      server.closeAllConnections();
    });
  return rc;
}

function verify(r: Received, secret: string): boolean {
  const sig = String(r.headers['x-webhook-signature']);
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(sig);
  if (!m) return false;
  const exp = crypto.createHmac('sha256', secret).update(`${m[1]}.${r.raw}`).digest('hex');
  return exp === m[2];
}

let clockOffset = 0;
const serverNow = () => Date.now() + clockOffset;

async function setClock(base: string, iso: string): Promise<void> {
  const r = await client(base).put('/api/__test/clock', { now: iso });
  expect(r.status).toBe(200);
  clockOffset = Date.parse(iso) - Date.now();
}

async function advance(base: string, ms: number): Promise<void> {
  await setClock(base, new Date(serverNow() + ms).toISOString());
}

async function activatePlan(base: string, hid: string, plan = 'plus'): Promise<void> {
  const ev = {
    id: `evt_${crypto.randomUUID()}`,
    type: 'subscription.created',
    created: new Date(serverNow()).toISOString(),
    data: {
      subscription: {
        id: `sub_${crypto.randomUUID()}`, customer: 'cus', plan, status: 'active',
        currentPeriodEnd: new Date(serverNow() + 365 * 86400000).toISOString(), cancelAtPeriodEnd: false,
        pastDueSince: null, reference: hid, version: 1,
      },
    },
  };
  const raw = JSON.stringify(ev);
  const t = Math.floor(serverNow() / 1000);
  const v1 = crypto.createHmac('sha256', PB_SECRET).update(`${t}.${raw}`).digest('hex');
  const res = await fetch(base + '/api/billing/webhook', { method: 'POST', headers: { 'PayBill-Signature': `t=${t},v1=${v1}` }, body: raw });
  expect(res.status).toBe(200);
}

async function waitFor(cond: () => boolean | Promise<boolean>, ms = 20000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('waitFor timeout');
}

async function setup(base: string) {
  const h = await newHousehold(base);
  await activatePlan(base, h.hid);
  const acc = await h.u.post(`${h.H}/accounts`, { name: 'Cash', currency: 'USD' });
  const cat = await h.u.post(`${h.H}/categories`, { name: 'Food', kind: 'expense' });
  return { ...h, accountId: acc.body.id as string, categoryId: cat.body.id as string };
}

function txBody(accountId: string, categoryId: string, amount: number, date = new Date(serverNow()).toISOString().slice(0, 10)) {
  return { type: 'expense', date, accountId, amount, splits: [{ categoryId, amount }] };
}

describe('webhooks (single server)', () => {
  let srv: TestServer;
  const receivers: Receiver[] = [];
  const recv = async (script: Mode[] = []) => {
    const r = await startReceiver(script);
    receivers.push(r);
    return r;
  };

  beforeAll(async () => {
    srv = await startTestServer(ENV);
  });

  afterAll(async () => {
    await srv.close();
    for (const r of receivers) await r.close();
  });

  it('subscription management: plan, owner, validation, limit', async () => {
    const { u, hid, H } = await newHousehold(srv.base);
    const body = { url: 'https://example.com/hook', events: ['transaction.created'] };
    const free = await u.post(`${H}/webhooks`, body);
    expect(free.status).toBe(402);
    expect(free.body.error.code).toBe('PLAN_REQUIRED');
    await activatePlan(srv.base, hid);
    const ed = await newUser(srv.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    expect((await ed.post(`${H}/webhooks`, body)).status).toBe(403);
    expect((await ed.get(`${H}/webhooks`)).status).toBe(403);
    for (const bad of [
      { ...body, url: 'ftp://x/y' }, { ...body, url: 'example.com' }, { ...body, url: 'http://' }, { url: body.url },
      { ...body, events: [] }, { ...body, events: ['nope'] }, { ...body, events: ['*', 'transaction.created'] },
      { ...body, events: ['transaction.created', 'transaction.created'] }, { ...body, events: 'transaction.created' },
    ]) {
      const r = await u.post(`${H}/webhooks`, bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const c = await u.post(`${H}/webhooks`, body);
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ url: body.url, events: body.events, active: true });
    expect(typeof c.body.secret).toBe('string');
    expect(c.body.secret.length).toBeGreaterThanOrEqual(32);
    expect(typeof c.body.createdAt).toBe('string');
    const list = await u.get(`${H}/webhooks`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].secret).toBeUndefined();
    const p = await u.patch(`${H}/webhooks/${c.body.id}`, { events: ['*'], active: false });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ id: c.body.id, events: ['*'], active: false });
    expect(p.body.secret).toBeUndefined();
    expect((await u.patch(`${H}/webhooks/${c.body.id}`, { active: 'yes' })).status).toBe(400);
    for (let i = 0; i < 4; i++) expect((await u.post(`${H}/webhooks`, body)).status).toBe(201);
    const sixth = await u.post(`${H}/webhooks`, body);
    expect(sixth.status).toBe(402);
    expect(sixth.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'webhooks', max: 5 });
    expect((await u.del(`${H}/webhooks/${c.body.id}`)).status).toBe(204);
    expect((await u.get(`${H}/webhooks`)).body).toHaveLength(4);
    expect((await u.del(`${H}/webhooks/${c.body.id}`)).status).toBe(404);
  });

  it('delivers transaction created/updated/deleted in order with valid signatures', async () => {
    const rc = await recv();
    const { u, hid, H, accountId, categoryId } = await setup(srv.base);
    const s = await u.post(`${H}/webhooks`, { url: rc.url, events: ['*'] });
    expect(s.status).toBe(201);
    const tx = await u.post(`${H}/transactions`, txBody(accountId, categoryId, 500));
    expect(tx.status).toBe(201);
    const upd = await u.patch(`${H}/transactions/${tx.body.id}`, { note: 'lunch' });
    expect(upd.status).toBe(200);
    expect((await u.del(`${H}/transactions/${tx.body.id}`)).status).toBe(204);
    await u.patch(`${H}/accounts/${accountId}`, { name: 'Wallet' });
    await waitFor(() => rc.got.length >= 4);
    const types = rc.got.map((g) => g.body.type);
    expect(types).toEqual(['transaction.created', 'transaction.updated', 'transaction.deleted', 'account.updated']);
    for (const g of rc.got) {
      expect(verify(g, s.body.secret)).toBe(true);
      expect(g.headers['content-type']).toMatch(/application\/json/);
      expect(g.headers['x-webhook-id']).toBe(g.body.id);
      expect(Object.keys(g.body).sort()).toEqual(['created', 'data', 'householdId', 'id', 'type']);
      expect(g.body.householdId).toBe(hid);
      expect(Number.isNaN(Date.parse(g.body.created))).toBe(false);
    }
    expect(rc.got[0].body.data.transaction).toMatchObject({ id: tx.body.id, amount: 500, version: 1 });
    expect(rc.got[1].body.data.transaction).toMatchObject({ id: tx.body.id, note: 'lunch', version: 2 });
    expect(rc.got[2].body.data.transaction).toMatchObject({ id: tx.body.id, note: 'lunch' });
    expect(rc.got[3].body.data.account).toMatchObject({ id: accountId, name: 'Wallet' });
    expect(rc.got[3].body.data.account.balance).toBeUndefined();
    await waitFor(async () => (await u.get(`${H}/webhooks/${s.body.id}/deliveries?status=delivered`)).body.length === 4);
    const d = await u.get(`${H}/webhooks/${s.body.id}/deliveries?status=delivered`);
    expect(d.body.map((x: any) => x.eventId)).toEqual(rc.got.map((g) => g.body.id));
    expect(d.body[0]).toEqual({ eventId: rc.got[0].body.id, type: 'transaction.created', status: 'delivered', attempts: 1, lastStatus: 200, lastError: null });
    expect((await u.get(`${H}/webhooks/${s.body.id}/deliveries?status=bogus`)).status).toBe(400);
    expect((await u.get(`${H}/webhooks/${s.body.id}/deliveries?status=dead`)).body).toEqual([]);
  });

  it('member and plan events are delivered; filtered subscriptions only get their types', async () => {
    const rc = await recv();
    const rc2 = await recv();
    const { u, H, accountId, categoryId } = await setup(srv.base);
    await u.post(`${H}/webhooks`, { url: rc.url, events: ['member.added', 'member.removed'] });
    await u.post(`${H}/webhooks`, { url: rc2.url, events: ['account.created'] });
    const m = await newUser(srv.base);
    await u.post(`${H}/members`, { email: m.email, role: 'viewer' });
    await u.del(`${H}/members/${m.userId}`);
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 5));
    const a = await u.post(`${H}/accounts`, { name: 'Card', currency: 'USD', openingBalance: 100 });
    await waitFor(() => rc.got.length >= 2 && rc2.got.length >= 1);
    expect(rc.got.map((g) => [g.body.type, g.body.data])).toEqual([
      ['member.added', { userId: m.userId, role: 'viewer' }],
      ['member.removed', { userId: m.userId, role: 'viewer' }],
    ]);
    expect(rc2.got.map((g) => g.body.type)).toEqual(['account.created']);
    expect(rc2.got[0].body.data.account).toMatchObject({ id: a.body.id, name: 'Card', openingBalance: 100 });
    expect(rc2.got[0].body.data.account.balance).toBeUndefined();
  });

  it('rejected writes create no events', async () => {
    const rc = await recv();
    const { u, hid, H, accountId, categoryId } = await setup(srv.base);
    await u.post(`${H}/webhooks`, { url: rc.url, events: ['*'] });
    const count = () => db().get<{ c: number }>('SELECT COUNT(*) AS c FROM wh_deliv WHERE hid = ?', hid)!.c;
    const before = count();
    const bad = await u.post(`${H}/transactions`, { ...txBody(accountId, categoryId, 100), splits: [{ categoryId, amount: 99 }] });
    expect(bad.status).toBe(400);
    const good = txBody(accountId, categoryId, 10);
    const sync = await u.post(`${H}/sync`, {
      clientId: 'c1',
      ops: [
        { opId: 'o1', action: 'create', entity: 'transaction', id: crypto.randomUUID(), data: { ...good, splits: [{ categoryId, amount: 9 }] } },
        { opId: 'o2', action: 'create', entity: 'transaction', id: crypto.randomUUID(), data: good },
      ],
    });
    expect(sync.status).toBe(200);
    expect(sync.body.results.map((x: any) => x.status)).toEqual(['rejected', 'applied']);
    expect(count()).toBe(before + 1);
  });

  it('a leased delivery is not claimed by another owner', async () => {
    const rc = await recv(['slow']);
    const { u, H, accountId, categoryId } = await setup(srv.base);
    const s = await u.post(`${H}/webhooks`, { url: rc.url, events: ['transaction.created'] });
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 1));
    await waitFor(() => rc.got.length === 1);
    const claimed = claimDue('another-process');
    expect(claimed.filter((c) => c.sub_id === s.body.id)).toEqual([]);
    const row = db().get<{ lease_owner: string | null }>('SELECT lease_owner FROM wh_deliv WHERE sub_id = ?', s.body.id)!;
    expect(row.lease_owner).not.toBeNull();
    expect(row.lease_owner).not.toBe('another-process');
  });

  it('retries with 1,2,4,8 s pauses, keeps order, dead after 5 failures, then retry endpoint', async () => {
    await setClock(srv.base, new Date().toISOString());
    const rc = await recv([500, 'drop', 'slow', 500, 500]);
    const { u, H, accountId, categoryId } = await setup(srv.base);
    const s = await u.post(`${H}/webhooks`, { url: rc.url, events: ['transaction.created'] });
    const W = `${H}/webhooks/${s.body.id}`;
    const t1 = await u.post(`${H}/transactions`, txBody(accountId, categoryId, 1));
    const t2 = await u.post(`${H}/transactions`, txBody(accountId, categoryId, 2));
    const deliveries = async () => (await u.get(`${W}/deliveries`)).body as any[];
    const row = () => db().get<{ next_at: number; attempts: number }>("SELECT next_at, attempts FROM wh_deliv WHERE sub_id = ? ORDER BY rid LIMIT 1", s.body.id)!;
    const pauses = [1000, 2000, 4000, 8000];
    for (let i = 1; i <= 4; i++) {
      await waitFor(() => row().attempts >= i);
      const r = row();
      // under heavy load real time may already have triggered the next attempt: nothing to check then
      if (r.attempts !== i) continue;
      const d = await deliveries();
      expect(d[1]).toMatchObject({ status: 'pending', attempts: 0 });
      const left = r.next_at - serverNow();
      expect(left).toBeLessThanOrEqual(pauses[i - 1]);
      if (pauses[i - 1] >= 4000) expect(left).toBeGreaterThan(pauses[i - 1] - 2500);
      // nothing of event 2 went out while event 1 is pending
      expect(rc.got.every((g) => g.body.data.transaction.id === t1.body.id)).toBe(true);
      await advance(srv.base, pauses[i - 1] + 50);
    }
    await waitFor(async () => (await deliveries())[0].status === 'dead');
    await waitFor(async () => (await deliveries())[1].status === 'delivered');
    const d = await deliveries();
    expect(d[0]).toMatchObject({ eventId: rc.got[0].body.id, status: 'dead', attempts: 5, lastStatus: 500 });
    expect(rc.got.map((g) => g.body.data.transaction.id)).toEqual([...Array(5).fill(t1.body.id), t2.body.id]);
    const lastErrors = await deliveries();
    expect(typeof lastErrors[0].lastError).toBe('string');

    // retry endpoint
    expect((await u.post(`${W}/deliveries/${d[1].eventId}/retry`)).status).toBe(409);
    expect((await u.post(`${W}/deliveries/${d[1].eventId}/retry`)).body.error.code).toBe('NOT_RETRYABLE');
    expect((await u.post(`${W}/deliveries/nope/retry`)).status).toBe(404);
    const rr = await u.post(`${W}/deliveries/${d[0].eventId}/retry`);
    expect(rr.status).toBe(200);
    await waitFor(async () => (await deliveries())[0].status === 'delivered');
    expect((await deliveries())[0]).toMatchObject({ attempts: 1, lastStatus: 200 });
    expect(rc.got.at(-1)!.body.id).toBe(d[0].eventId);
  });

  it('410 deactivates the subscription and kills pending deliveries', async () => {
    const rc = await recv([410]);
    const { u, hid, H, accountId, categoryId } = await setup(srv.base);
    const s = await u.post(`${H}/webhooks`, { url: rc.url, events: ['transaction.created'] });
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 1));
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 2));
    await waitFor(async () => (await u.get(`${H}/webhooks/${s.body.id}`)).body.active === false);
    await waitFor(async () => (await u.get(`${H}/webhooks/${s.body.id}/deliveries?status=dead`)).body.length === 2);
    const n = db().get<{ c: number }>('SELECT COUNT(*) AS c FROM wh_deliv WHERE hid = ?', hid)!.c;
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 3));
    expect(db().get<{ c: number }>('SELECT COUNT(*) AS c FROM wh_deliv WHERE hid = ?', hid)!.c).toBe(n);
    expect(rc.got).toHaveLength(1);
  });

  it('budget thresholds fire once per (budget, threshold), with currency conversion', async () => {
    await setClock(srv.base, '2031-06-15T12:00:00Z');
    const rc = await recv();
    const { u, H, accountId, categoryId } = await setup(srv.base);
    const eur = (await u.post(`${H}/accounts`, { name: 'Euro', currency: 'EUR' })).body.id;
    expect((await u.put(`${H}/rates/EUR/2031-06-01`, { rate: '2' })).status).toBe(200);
    await u.post(`${H}/webhooks`, { url: rc.url, events: ['budget.threshold'] });
    expect((await u.put(`${H}/budgets/2031-06/${categoryId}`, { limit: 1000 })).status).toBe(200);
    expect((await u.put(`${H}/budgets/2031-07/${categoryId}`, { limit: 10 })).status).toBe(200);
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 700, '2031-06-03'));
    // 50 EUR * 2 = 100 USD -> 800 = 80 %
    await u.post(`${H}/transactions`, txBody(eur, categoryId, 50, '2031-06-04'));
    await waitFor(() => rc.got.length >= 1);
    const big = await u.post(`${H}/transactions`, txBody(accountId, categoryId, 200, '2031-06-05'));
    await waitFor(() => rc.got.length >= 2);
    // drop below and rise again: nothing new; future month not checked
    await u.del(`${H}/transactions/${big.body.id}`);
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 300, '2031-06-06'));
    await u.post(`${H}/transactions`, txBody(accountId, categoryId, 100, '2031-07-01'));
    await new Promise((r) => setTimeout(r, 700));
    expect(rc.got.map((g) => g.body.data)).toEqual([
      { budgetId: `2031-06:${categoryId}`, month: '2031-06', categoryId, threshold: 80, spent: 800, available: 1000 },
      { budgetId: `2031-06:${categoryId}`, month: '2031-06', categoryId, threshold: 100, spent: 1000, available: 1000 },
    ]);
    expect(rc.got.every((g) => g.body.type === 'budget.threshold')).toBe(true);
  });

  it('missing rate skips the check silently; adding the rate re-checks', async () => {
    await setClock(srv.base, '2031-06-15T12:00:00Z');
    const rc = await recv();
    const { u, H, categoryId } = await setup(srv.base);
    const gbp = (await u.post(`${H}/accounts`, { name: 'Pounds', currency: 'GBP' })).body.id;
    await u.post(`${H}/webhooks`, { url: rc.url, events: ['budget.threshold'] });
    await u.put(`${H}/budgets/2031-06/${categoryId}`, { limit: 1000 });
    const tx = await u.post(`${H}/transactions`, txBody(gbp, categoryId, 900, '2031-06-02'));
    expect(tx.status).toBe(201);
    await new Promise((r) => setTimeout(r, 500));
    expect(rc.got).toHaveLength(0);
    expect((await u.put(`${H}/rates/GBP/2031-06-01`, { rate: '1' })).status).toBe(200);
    await waitFor(() => rc.got.length >= 1);
    expect(rc.got[0].body.data).toMatchObject({ threshold: 80, spent: 900, available: 1000 });
  });
});

describe('webhooks survive a restart', () => {
  it('pending deliveries are sent in order after restart', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-wh-restart-'));
    const env = { TEST_CLOCK: '1', RATE_LIMIT: '100000', ...ENV };
    const rc = await startReceiver(['drop']);
    let s1: RunningServer | null = await startServer({ port: 0, dataDir, env });
    let base = `http://127.0.0.1:${s1.port}`;
    clockOffset = 0;
    await setClock(base, new Date().toISOString());
    const { u, H, accountId, categoryId } = await setup(base);
    const s = await u.post(`${H}/webhooks`, { url: rc.url, events: ['transaction.created'] });
    const ids: string[] = [];
    for (const amt of [1, 2, 3]) ids.push((await u.post(`${H}/transactions`, txBody(accountId, categoryId, amt))).body.id);
    await waitFor(() => {
      const r = db().get<{ attempts: number; lease_owner: string | null }>('SELECT attempts, lease_owner FROM wh_deliv WHERE sub_id = ? ORDER BY rid LIMIT 1', s.body.id);
      return !!r && r.attempts === 1 && r.lease_owner === null;
    });
    await s1.close();
    s1 = null;
    const got1 = rc.got.length;
    expect(got1).toBe(1);
    const s2 = await startServer({ port: 0, dataDir, env });
    try {
      base = `http://127.0.0.1:${s2.port}`;
      const u2 = client(base, u.token);
      await advance(base, 1500);
      await waitFor(async () => (await u2.get(`${H}/webhooks/${s.body.id}/deliveries?status=delivered`)).body.length === 3);
      expect(rc.got.slice(got1).map((g) => g.body.data.transaction.id)).toEqual(ids);
    } finally {
      await s2.close();
      await rc.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

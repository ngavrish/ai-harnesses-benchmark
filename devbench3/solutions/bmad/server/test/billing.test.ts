import http from 'node:http';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { db } from '../src/db.js';
import { cancelSubscriptionNow } from '../src/modules/billing.js';

const SECRET = 'whsec_test_secret';

type FailMode = '500after' | 'dropAfter' | '500';

interface FakePayBill {
  url: string;
  customers: { id: string; email: string; reference: string }[];
  subs: Map<string, any>;
  requests: { method: string; path: string; key: string | undefined; auth: string | undefined; body: any }[];
  failures: { path: RegExp; mode: FailMode; times: number }[];
  close(): Promise<void>;
}

async function startFakePayBill(): Promise<FakePayBill> {
  const idem = new Map<string, { status: number; body: any }>();
  const fake: FakePayBill = {
    url: '',
    customers: [],
    subs: new Map(),
    requests: [],
    failures: [],
    close: async () => {},
  };
  const perform = (method: string, path: string, body: any): { status: number; body: any } => {
    if (method === 'POST' && path === '/v1/customers') {
      const c = { id: `cus_${crypto.randomUUID()}`, email: body.email, reference: body.reference };
      fake.customers.push(c);
      return { status: 200, body: c };
    }
    if (method === 'POST' && path === '/v1/checkout') {
      const id = `cs_${crypto.randomUUID()}`;
      return { status: 200, body: { id, url: `https://pay.example/${id}?plan=${body.plan}&customer=${body.customer}` } };
    }
    let m = /^\/v1\/subscriptions\/([^/]+)$/.exec(path);
    if (method === 'GET' && m) {
      const s = fake.subs.get(decodeURIComponent(m[1]));
      return s ? { status: 200, body: s } : { status: 404, body: { error: 'not found' } };
    }
    m = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(path);
    if (method === 'POST' && m) {
      const s = fake.subs.get(decodeURIComponent(m[1]));
      if (!s) return { status: 404, body: { error: 'not found' } };
      const next = body.atPeriodEnd ? { ...s, cancelAtPeriodEnd: true, version: s.version + 1 } : { ...s, status: 'canceled', version: s.version + 1 };
      fake.subs.set(s.id, next);
      return { status: 200, body: next };
    }
    return { status: 404, body: { error: 'no route' } };
  };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw ? JSON.parse(raw) : undefined;
      const path = req.url ?? '/';
      const key = req.headers['idempotency-key'] as string | undefined;
      fake.requests.push({ method: req.method!, path, key, auth: req.headers.authorization, body });
      const fi = fake.failures.findIndex((f) => f.path.test(path) && f.times > 0);
      const failure = fi >= 0 ? fake.failures[fi] : null;
      if (failure) failure.times--;
      if (failure?.mode === '500') {
        res.writeHead(500).end('{}');
        return;
      }
      let out: { status: number; body: any };
      const ik = key ? `${req.method} ${path} ${key}` : null;
      if (ik && idem.has(ik)) out = idem.get(ik)!;
      else {
        out = perform(req.method!, path, body);
        if (ik) idem.set(ik, out);
      }
      if (failure?.mode === '500after') {
        res.writeHead(500).end('{}');
        return;
      }
      if (failure?.mode === 'dropAfter') {
        req.socket.destroy();
        return;
      }
      res.writeHead(out.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.close = () =>
    new Promise<void>((r) => {
      server.close(() => r());
      server.closeAllConnections();
    });
  return fake;
}

let srv: TestServer;
let pb: FakePayBill;
let clockOffset = 0;

const serverNow = () => Date.now() + clockOffset;

async function setClock(iso: string): Promise<void> {
  const r = await client(srv.base).put('/api/__test/clock', { now: iso });
  expect(r.status).toBe(200);
  clockOffset = Date.parse(iso) - Date.now();
}

function sign(raw: string, t = Math.floor(serverNow() / 1000), secret = SECRET): string {
  const v1 = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

async function sendWebhook(ev: unknown, sig?: string | null) {
  const raw = JSON.stringify(ev);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const s = sig === undefined ? sign(raw) : sig;
  if (s !== null) headers['PayBill-Signature'] = s;
  const res = await fetch(srv.base + '/api/billing/webhook', { method: 'POST', headers, body: raw });
  return { status: res.status, body: await res.json().catch(() => null) };
}

function makeSub(hid: string, over: Record<string, unknown> = {}) {
  return {
    id: `sub_${crypto.randomUUID()}`,
    customer: 'cus_x',
    plan: 'plus',
    status: 'active',
    currentPeriodEnd: new Date(serverNow() + 30 * 86400000).toISOString(),
    cancelAtPeriodEnd: false,
    pastDueSince: null,
    reference: hid,
    version: 1,
    ...over,
  };
}

function event(type: string, sub: unknown, id = `evt_${crypto.randomUUID()}`) {
  return { id, type, created: new Date(serverNow()).toISOString(), data: { subscription: sub } };
}

function billingRev(hid: string): number {
  return db().get<{ r: number }>('SELECT billing_rev AS r FROM households WHERE id = ?', hid)!.r;
}

function whEvents(hid: string, type: string): any[] {
  return db()
    .all<{ body: string }>('SELECT body FROM wh_deliv WHERE hid = ? AND type = ? ORDER BY rid', hid, type)
    .map((r) => JSON.parse(r.body));
}

/** subscribe household to all events (needs plus) so plan_changed events become observable in wh_deliv */
async function subscribeAll(u: ReturnType<typeof client>, H: string) {
  const r = await u.post(`${H}/webhooks`, { url: 'http://127.0.0.1:9/hook', events: ['billing.plan_changed'] });
  expect(r.status).toBe(201);
}

async function waitFor(cond: () => boolean | Promise<boolean>, ms = 10000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timeout');
}

beforeAll(async () => {
  pb = await startFakePayBill();
  srv = await startTestServer({ PAYBILL_URL: pb.url, PAYBILL_KEY: 'pk_test', PAYBILL_WEBHOOK_SECRET: SECRET });
});

afterAll(async () => {
  await srv.close();
  await pb.close();
});

beforeEach(async () => {
  pb.failures = [];
  await client(srv.base).del('/api/__test/clock');
  clockOffset = 0;
});

describe('billing view', () => {
  it('defaults to free with usage and limits', async () => {
    const { u, H } = await newHousehold(srv.base);
    await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD' });
    const r = await u.get(`${H}/billing`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      plan: 'free',
      status: 'none',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      subscriptionId: null,
      usage: { members: 1, accounts: 1, recurring: 0, assistantMessages: 0 },
      limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: 0, importRows: 500 },
    });
  });
});

describe('checkout', () => {
  it('creates the customer once and returns the payment url', async () => {
    const { u, hid, H } = await newHousehold(srv.base);
    const r1 = await u.post(`${H}/billing/checkout`, { plan: 'plus', successUrl: 'https://app/ok', cancelUrl: 'https://app/cancel' });
    expect(r1.status).toBe(200);
    expect(r1.body.url).toMatch(/^https:\/\/pay\.example\//);
    const r2 = await u.post(`${H}/billing/checkout`, { plan: 'family', successUrl: 'https://app/ok', cancelUrl: 'https://app/cancel' });
    expect(r2.status).toBe(200);
    const mine = pb.customers.filter((c) => c.reference === hid);
    expect(mine).toHaveLength(1);
    expect(mine[0].email).toBe(u.email);
    const co = pb.requests.filter((q) => q.path === '/v1/checkout' && q.body.reference === hid);
    expect(co).toHaveLength(2);
    expect(co[0].body).toMatchObject({ customer: mine[0].id, plan: 'plus', successUrl: 'https://app/ok', cancelUrl: 'https://app/cancel' });
    expect(co[0].auth).toBe('Bearer pk_test');
    expect(co[0].key).toBeTruthy();
  });

  it('rejects non-owners and bad input', async () => {
    const { u, H } = await newHousehold(srv.base);
    const other = await newUser(srv.base);
    expect((await u.post(`${H}/members`, { email: other.email, role: 'editor' })).status).toBe(201);
    const body = { plan: 'plus', successUrl: 'https://a/ok', cancelUrl: 'https://a/no' };
    const f = await other.post(`${H}/billing/checkout`, body);
    expect(f.status).toBe(403);
    for (const bad of [{ ...body, plan: 'free' }, { ...body, plan: 'gold' }, { ...body, successUrl: '' }, { ...body, cancelUrl: 'ftp://x' }, { plan: 'plus' }]) {
      const r = await u.post(`${H}/billing/checkout`, bad);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
  });

  it('concurrent checkouts with flaky PayBill create exactly one customer and reuse the Idempotency-Key', async () => {
    const { u, hid, H } = await newHousehold(srv.base);
    pb.failures = [
      { path: /^\/v1\/customers$/, mode: '500after', times: 1 },
      { path: /^\/v1\/customers$/, mode: 'dropAfter', times: 1 },
      { path: /^\/v1\/checkout$/, mode: 'dropAfter', times: 1 },
    ];
    const body = { plan: 'plus', successUrl: 'https://a/ok', cancelUrl: 'https://a/no' };
    const [a, b] = await Promise.all([u.post(`${H}/billing/checkout`, body), u.post(`${H}/billing/checkout`, body)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(pb.customers.filter((c) => c.reference === hid)).toHaveLength(1);
    const keys = new Set(pb.requests.filter((q) => q.path === '/v1/customers' && q.body.reference === hid).map((q) => q.key));
    expect([...keys]).toEqual([`fb-customer-${hid}`]);
    // the dropped checkout was retried with the same key
    const coKeys = pb.requests.filter((q) => q.path === '/v1/checkout' && q.body.reference === hid).map((q) => q.key);
    expect(coKeys.length).toBe(3);
    expect(new Set(coKeys).size).toBe(2);
    const stored = db().get<{ v: string }>("SELECT v FROM kv WHERE hid = ? AND k = 'paybill_customer'", hid)!.v;
    expect(stored).toBe(pb.customers.find((c) => c.reference === hid)!.id);
  });

  it('fails with 502 PAYBILL_ERROR after 3 attempts', async () => {
    const { u, hid, H } = await newHousehold(srv.base);
    pb.failures = [{ path: /^\/v1\/customers$/, mode: '500', times: 100 }];
    const r = await u.post(`${H}/billing/checkout`, { plan: 'plus', successUrl: 'https://a/ok', cancelUrl: 'https://a/no' });
    expect(r.status).toBe(502);
    expect(r.body.error.code).toBe('PAYBILL_ERROR');
    expect(pb.requests.filter((q) => q.path === '/v1/customers' && q.body.reference === hid)).toHaveLength(3);
  });
});

describe('PayBill webhooks', () => {
  it('subscription.created activates the plan with audit, billing_rev and plan_changed event', async () => {
    const { u, hid, H } = await newHousehold(srv.base);
    const rev0 = billingRev(hid);
    const sub = makeSub(hid);
    const r = await sendWebhook(event('subscription.created', sub));
    expect(r.status).toBe(200);
    const v = await u.get(`${H}/billing`);
    expect(v.body).toMatchObject({ plan: 'plus', status: 'active', subscriptionId: sub.id, cancelAtPeriodEnd: false, currentPeriodEnd: sub.currentPeriodEnd });
    expect(v.body.limits).toEqual({ members: 5, accounts: null, recurring: null, assistantMessages: 50, importRows: 10000 });
    expect(billingRev(hid)).toBeGreaterThan(rev0);
    const a = await u.get(`${H}/audit`);
    const entry = a.body.entries.find((e: any) => e.entity === 'subscription');
    expect(entry).toMatchObject({ id: sub.id, action: 'create', source: 'billing', actor: 'system', before: null });
    expect(entry.after).toMatchObject({ id: sub.id, plan: 'plus', status: 'active', version: 1 });
    expect(db().get("SELECT v FROM kv WHERE hid = ? AND k = 'billing_plan'", hid)).toEqual({ v: 'plus' });

    // with a webhook subscription in place, a later change is observable as an event
    await subscribeAll(u, H);
    const r2 = await sendWebhook(event('subscription.updated', { ...sub, plan: 'family', version: 2 }));
    expect(r2.status).toBe(200);
    const evs = whEvents(hid, 'billing.plan_changed');
    expect(evs).toHaveLength(1);
    expect(evs[0]).toMatchObject({ type: 'billing.plan_changed', householdId: hid, data: { from: 'plus', to: 'family' } });
  });

  it('rejects bad signatures without changes', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    const ev = event('subscription.created', makeSub(hid));
    const raw = JSON.stringify(ev);
    const t = Math.floor(serverNow() / 1000);
    const cases: (string | null)[] = [
      null,
      `t=${t},v1=${'0'.repeat(64)}`,
      sign(raw, t, 'other-secret'),
      sign(raw, t - 301),
      sign(raw, t + 400),
      'garbage',
    ];
    for (const sig of cases) {
      const r = await sendWebhook(ev, sig);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('BAD_SIGNATURE');
    }
    expect((await u.get(`${H}/billing`)).body.plan).toBe('free');
    // the event id was not consumed: a valid delivery still works
    expect((await sendWebhook(ev)).status).toBe(200);
    expect((await u.get(`${H}/billing`)).body.plan).toBe('plus');
  });

  it('signature tolerance follows server (test) time', async () => {
    await setClock('2030-01-01T00:00:00Z'); // before login: tokens follow server time
    const { u, H, hid } = await newHousehold(srv.base);
    const ev = event('subscription.created', makeSub(hid));
    const realT = Math.floor(Date.now() / 1000);
    expect((await sendWebhook(ev, sign(JSON.stringify(ev), realT))).status).toBe(400);
    expect((await sendWebhook(ev)).status).toBe(200);
    expect((await u.get(`${H}/billing`)).body.plan).toBe('plus');
  });

  it('ignores duplicates, stale versions, unknown types and unknown households', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    const sub = makeSub(hid, { version: 5 });
    const ev = event('subscription.created', sub);
    expect((await sendWebhook(ev)).status).toBe(200);
    const audit0 = (await u.get(`${H}/audit`)).body.last;
    const rev0 = billingRev(hid);
    // same id again (even with a different payload)
    expect((await sendWebhook({ ...ev, data: { subscription: { ...sub, status: 'canceled', version: 9 } } })).status).toBe(200);
    // stale / equal version
    expect((await sendWebhook(event('subscription.updated', { ...sub, status: 'canceled', version: 4 }))).status).toBe(200);
    expect((await sendWebhook(event('subscription.updated', { ...sub, status: 'canceled', version: 5 }))).status).toBe(200);
    // unknown type
    expect((await sendWebhook(event('invoice.paid', { ...sub, status: 'canceled', version: 10 }))).status).toBe(200);
    // unknown household
    expect((await sendWebhook(event('subscription.updated', { ...sub, reference: 'nope', version: 11 }))).status).toBe(200);
    // missing subscription
    expect((await sendWebhook({ id: 'evt_empty', type: 'subscription.updated', data: {} })).status).toBe(200);
    expect((await u.get(`${H}/billing`)).body).toMatchObject({ plan: 'plus', status: 'active' });
    expect((await u.get(`${H}/audit`)).body.last).toBe(audit0);
    expect(billingRev(hid)).toBe(rev0);
    // invalid JSON with a valid signature
    const raw = '{not json';
    const res = await fetch(srv.base + '/api/billing/webhook', { method: 'POST', headers: { 'PayBill-Signature': sign(raw) }, body: raw });
    expect(res.status).toBe(400);
  });

  it('subscription.deleted cancels; an old canceled subscription does not override a newer one', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    const oldSub = makeSub(hid);
    await sendWebhook(event('subscription.created', oldSub));
    const newSub = makeSub(hid, { plan: 'family' });
    await sendWebhook(event('subscription.created', newSub));
    expect((await u.get(`${H}/billing`)).body).toMatchObject({ plan: 'family', subscriptionId: newSub.id });
    const created = (await u.get(`${H}/audit`)).body.entries.filter((x: any) => x.entity === 'subscription' && x.id === newSub.id);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ action: 'create', before: null });
    await sendWebhook(event('subscription.deleted', { ...oldSub, version: 2 }));
    expect((await u.get(`${H}/billing`)).body).toMatchObject({ plan: 'family', subscriptionId: newSub.id });
    await sendWebhook(event('subscription.deleted', { ...newSub, version: 2 }));
    expect((await u.get(`${H}/billing`)).body).toMatchObject({ plan: 'free', status: 'canceled', subscriptionId: newSub.id });
  });

  it('grace period: past_due keeps the plan for 7 days', async () => {
    await setClock('2030-03-10T12:00:00Z');
    const a = await newHousehold(srv.base);
    const b = await newHousehold(srv.base);
    const day = 86400000;
    await sendWebhook(event('subscription.updated', makeSub(a.hid, { status: 'past_due', pastDueSince: new Date(serverNow() - 7 * day + 60000).toISOString() })));
    await sendWebhook(event('subscription.updated', makeSub(b.hid, { status: 'past_due', pastDueSince: new Date(serverNow() - 8 * day).toISOString() })));
    expect((await a.u.get(`${a.H}/billing`)).body).toMatchObject({ plan: 'plus', status: 'past_due' });
    expect((await b.u.get(`${b.H}/billing`)).body).toMatchObject({ plan: 'free', status: 'past_due' });
    // moving the clock past the grace period downgrades a and the background check notifies
    await subscribeAll(a.u, a.H);
    await setClock(new Date(serverNow() + 2 * day).toISOString());
    expect((await a.u.get(`${a.H}/billing`)).body.plan).toBe('free');
    await waitFor(() => whEvents(a.hid, 'billing.plan_changed').length > 0);
    expect(whEvents(a.hid, 'billing.plan_changed')[0].data).toEqual({ from: 'plus', to: 'free' });
  });

  it('period end with cancelAtPeriodEnd downgrades and emits plan_changed from the background check', async () => {
    await setClock('2030-05-01T00:00:00Z');
    const { u, H, hid } = await newHousehold(srv.base);
    const end = new Date(serverNow() + 5 * 86400000).toISOString();
    await sendWebhook(event('subscription.created', makeSub(hid, { cancelAtPeriodEnd: true, currentPeriodEnd: end })));
    await subscribeAll(u, H);
    expect((await u.get(`${H}/billing`)).body).toMatchObject({ plan: 'plus', cancelAtPeriodEnd: true, currentPeriodEnd: end });
    const rev0 = billingRev(hid);
    await setClock(new Date(Date.parse(end) + 1000).toISOString());
    expect((await u.get(`${H}/billing`)).body.plan).toBe('free');
    await waitFor(() => whEvents(hid, 'billing.plan_changed').length > 0);
    expect(whEvents(hid, 'billing.plan_changed')[0].data).toEqual({ from: 'plus', to: 'free' });
    expect(billingRev(hid)).toBeGreaterThan(rev0);
    expect(db().get("SELECT v FROM kv WHERE hid = ? AND k = 'billing_plan'", hid)).toEqual({ v: 'free' });
  });
});

describe('cancel and refresh', () => {
  it('cancel calls PayBill and applies the returned subscription', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    expect((await u.post(`${H}/billing/cancel`, { atPeriodEnd: true })).status).toBe(404);
    const sub = makeSub(hid);
    pb.subs.set(sub.id, sub);
    await sendWebhook(event('subscription.created', sub));
    const other = await newUser(srv.base);
    await u.post(`${H}/members`, { email: other.email, role: 'editor' });
    expect((await other.post(`${H}/billing/cancel`, { atPeriodEnd: true })).status).toBe(403);
    const r = await u.post(`${H}/billing/cancel`, { atPeriodEnd: true });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ plan: 'plus', status: 'active', cancelAtPeriodEnd: true, subscriptionId: sub.id });
    const req = pb.requests.find((q) => q.path === `/v1/subscriptions/${sub.id}/cancel`)!;
    expect(req.body).toEqual({ atPeriodEnd: true });
    expect(req.key).toBeTruthy();
    const a = await u.get(`${H}/audit`);
    const e = a.body.entries.filter((x: any) => x.entity === 'subscription').pop();
    expect(e).toMatchObject({ action: 'update', source: 'billing', actor: u.userId });
    const now = await u.post(`${H}/billing/cancel`, { atPeriodEnd: false });
    expect(now.body).toMatchObject({ plan: 'free', status: 'canceled' });
  });

  it('refresh=true fetches the subscription from PayBill (lost webhook)', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    const sub = makeSub(hid);
    await sendWebhook(event('subscription.created', sub));
    pb.subs.set(sub.id, { ...sub, plan: 'family', version: 3 });
    expect((await u.get(`${H}/billing`)).body.plan).toBe('plus');
    const r = await u.get(`${H}/billing?refresh=true`);
    expect(r.status).toBe(200);
    expect(r.body.plan).toBe('family');
    // older version from PayBill is ignored
    pb.subs.set(sub.id, { ...sub, plan: 'plus', version: 2 });
    expect((await u.get(`${H}/billing?refresh=true`)).body.plan).toBe('family');
    const e = (await u.get(`${H}/audit`)).body.entries.filter((x: any) => x.entity === 'subscription').pop();
    expect(e).toMatchObject({ source: 'billing', actor: u.userId });
  });

  it('cancelSubscriptionNow cancels immediately via PayBill', async () => {
    const { u, H, hid } = await newHousehold(srv.base);
    await cancelSubscriptionNow(hid); // no subscription: no-op
    const sub = makeSub(hid);
    pb.subs.set(sub.id, sub);
    await sendWebhook(event('subscription.created', sub));
    await cancelSubscriptionNow(hid);
    expect(pb.requests.filter((q) => q.path === `/v1/subscriptions/${sub.id}/cancel`).map((q) => q.body)).toEqual([{ atPeriodEnd: false }]);
    expect((await u.get(`${H}/billing`)).body).toMatchObject({ plan: 'free', status: 'canceled' });
    const e = (await u.get(`${H}/audit`)).body.entries.filter((x: any) => x.entity === 'subscription').pop();
    expect(e).toMatchObject({ source: 'billing', actor: 'system' });
    await cancelSubscriptionNow(hid); // already canceled: no PayBill call
    expect(pb.requests.filter((q) => q.path === `/v1/subscriptions/${sub.id}/cancel`)).toHaveLength(1);
  });
});

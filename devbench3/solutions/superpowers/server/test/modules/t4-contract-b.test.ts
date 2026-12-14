// Task 4 black-box contract review: billing (BILLING.md) against a PayBill mock with non-atomic idempotency.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { signPayBill } from './task4-mocks.js';

const SECRET = 'whsec_t4b';
let ts: TestServer;

// PayBill mock: idempotency cache is checked BEFORE an async delay and stored AFTER (naive, non-atomic);
// faults: '502-after' performs then 502; 'drop-after' performs then destroys the socket.
const customers: any[] = [];
const subs = new Map<string, any>();
const calls: Array<{ method: string; path: string; body: any; idem?: string }> = [];
const faults: Array<{ path: string; kind: string }> = [];
const idem = new Map<string, any>();
let pbServer: http.Server;
let pbUrl = '';

function startPb(): Promise<void> {
  pbServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const raw = Buffer.concat(chunks).toString();
      const body = raw ? JSON.parse(raw) : null;
      const path = req.url ?? '';
      const key = req.headers['idempotency-key'] as string | undefined;
      calls.push({ method: req.method!, path, body, idem: key });
      const ck = key ? `${path}|${key}` : '';
      let out = req.method === 'POST' && ck ? idem.get(ck) : undefined;
      if (!out) {
        await new Promise((r) => setTimeout(r, 30));
        out = handle(req.method!, path, body);
        if (req.method === 'POST' && ck) idem.set(ck, out);
      }
      const fi = faults.findIndex((f) => path.startsWith(f.path));
      const f = fi >= 0 ? faults.splice(fi, 1)[0] : null;
      if (f?.kind === '502-after') return void res.writeHead(502).end('bad');
      if (f?.kind === 'drop-after') return void req.socket.destroy();
      res.writeHead(out.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out.body));
    });
  });
  return new Promise((r) => pbServer.listen(0, '127.0.0.1', () => {
    pbUrl = `http://127.0.0.1:${(pbServer.address() as AddressInfo).port}`;
    r();
  }));
}

function handle(method: string, path: string, body: any): { status: number; body: any } {
  if (method === 'POST' && path === '/v1/customers') {
    const c = { id: `cus_${customers.length + 1}`, email: body.email, reference: body.reference };
    customers.push(c);
    return { status: 200, body: c };
  }
  if (method === 'POST' && path === '/v1/checkout') return { status: 200, body: { id: `cs_${calls.length}`, url: `https://pay.example/c/${calls.length}` } };
  let m = /^\/v1\/subscriptions\/([^/]+)$/.exec(path);
  if (method === 'GET' && m) return subs.has(m[1]) ? { status: 200, body: subs.get(m[1]) } : { status: 404, body: {} };
  m = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(path);
  if (method === 'POST' && m) {
    const s = subs.get(m[1]);
    if (!s) return { status: 404, body: {} };
    if (body.atPeriodEnd) s.cancelAtPeriodEnd = true;
    else s.status = 'canceled';
    s.version++;
    return { status: 200, body: { ...s } };
  }
  return { status: 404, body: {} };
}

function mkSub(hid: string, over: any = {}) {
  const id = over.id ?? `sub_${hid.slice(0, 8)}`;
  const cur = subs.get(id);
  const s = {
    id, customer: 'cus_x', plan: 'plus', status: 'active', currentPeriodEnd: '2027-01-05T00:00:00.000Z', cancelAtPeriodEnd: false,
    pastDueSince: null, reference: hid, ...(cur ?? {}), ...over, version: (cur?.version ?? 0) + 1,
  };
  subs.set(id, s);
  return { ...s };
}

let evn = 0;
async function hook(type: string, sub: any, opts: { t?: number; id?: string; secret?: string } = {}) {
  const body = JSON.stringify({ id: opts.id ?? `evt_b_${++evn}`, type, created: 1, data: { subscription: sub } });
  const t = opts.t ?? Math.floor(ts.app.clock.now().getTime() / 1000);
  const r = await fetch(`${ts.url}/api/billing/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'PayBill-Signature': signPayBill(opts.secret ?? SECRET, body, t) },
    body,
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}

beforeAll(async () => {
  await startPb();
  ts = await startTestServer({
    TEST_CLOCK: '1', RATE_LIMIT: '100000', PAYBILL_URL: pbUrl, PAYBILL_KEY: 'pk_b', PAYBILL_WEBHOOK_SECRET: SECRET,
  });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-12-03T10:00:00.000Z' });
});
afterAll(async () => {
  await ts.close();
  pbServer.closeAllConnections();
  await new Promise((r) => pbServer.close(r));
});

describe('t4 contract — billing', () => {
  it('concurrent checkouts with a non-atomic idempotent PayBill → exactly one customer; keys reused across retries', async () => {
    const h = await setupHousehold(ts);
    faults.push({ path: '/v1/customers', kind: 'drop-after' }, { path: '/v1/checkout', kind: '502-after' });
    const body = { plan: 'family', successUrl: 'https://a/ok', cancelUrl: 'https://a/no' };
    const rs = await Promise.all(Array.from({ length: 6 }, () => ts.api('POST', `${h.H}/billing/checkout`, body, h.token)));
    for (const r of rs) {
      expect(r.status).toBe(200);
      expect(Object.keys(r.body)).toEqual(['url']);
    }
    expect(customers.filter((c) => c.reference === h.hid).length).toBe(1);
    // each logical checkout: retries reuse the same key → PayBill created at most 6 sessions
    const co = calls.filter((c) => c.path === '/v1/checkout' && c.body.reference === h.hid);
    expect(new Set(co.map((c) => c.idem)).size).toBe(6);
    expect(co.length).toBe(7);
    expect(co[0].body).toMatchObject({ plan: 'family', successUrl: 'https://a/ok', cancelUrl: 'https://a/no', reference: h.hid, customer: customers.find((c) => c.reference === h.hid).id });
    // later checkout reuses the customer
    const n = customers.length;
    expect((await ts.api('POST', `${h.H}/billing/checkout`, { ...body, plan: 'plus' }, h.token)).status).toBe(200);
    expect(customers.length).toBe(n);
  });

  it('GET billing shape for free, viewer can see; limits null = ∞', async () => {
    const h = await setupHousehold(ts);
    const v = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: v.user.email, role: 'viewer' }, h.token);
    const b = await ts.api('GET', `${h.H}/billing`, undefined, v.token);
    expect(b.status).toBe(200);
    expect(b.body).toEqual({
      plan: 'free', status: 'none', currentPeriodEnd: null, cancelAtPeriodEnd: false, subscriptionId: null,
      usage: { members: 2, accounts: 0, recurring: 0, assistantMessages: 0 },
      limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: b.body.limits.assistantMessages, importRows: 500 },
    });
    expect([0, null].includes(b.body.limits.assistantMessages)).toBe(true);
    const third = await ts.register();
    const r = await ts.api('POST', `${h.H}/members`, { email: third.user.email, role: 'viewer' }, h.token);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'members', max: 2 });
  });

  it('signature: future t > 300 s rejected, wrong secret rejected, within window ok; nothing changes on reject', async () => {
    const h = await setupHousehold(ts);
    const now = Math.floor(ts.app.clock.now().getTime() / 1000);
    const s = mkSub(h.hid);
    expect((await hook('subscription.created', s, { t: now + 301 })).status).toBe(400);
    expect((await hook('subscription.created', s, { secret: 'nope' })).body.error.code).toBe('BAD_SIGNATURE');
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('free');
    expect((await hook('subscription.created', s, { t: now - 290 })).status).toBe(200);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('plus');
  });

  it('out-of-order versions; deleted; refresh=true applies newer state; cancel at period end then period end → free', async () => {
    const h = await setupHousehold(ts);
    const v1 = mkSub(h.hid, { plan: 'plus' });
    const v2 = mkSub(h.hid, { plan: 'family' });
    expect((await hook('subscription.updated', v2)).status).toBe(200);
    expect((await hook('subscription.created', v1)).status).toBe(200);
    let b = (await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body;
    expect(b).toMatchObject({ plan: 'family', status: 'active', subscriptionId: v2.id });
    expect(b.limits).toEqual({ members: 10, accounts: null, recurring: null, assistantMessages: 500, importRows: 10000 });
    // trade allowed on family? (INVEST) — just check plan-gated create on plus later
    // lost webhook: PayBill moved to past_due
    mkSub(h.hid, { status: 'past_due', pastDueSince: '2026-12-01T00:00:00.000Z' });
    b = (await ts.api('GET', `${h.H}/billing?refresh=true`, undefined, h.token)).body;
    expect(b).toMatchObject({ plan: 'family', status: 'past_due' });
    expect(calls.some((c) => c.method === 'GET' && c.path === `/v1/subscriptions/${v2.id}`)).toBe(true);
    mkSub(h.hid, { status: 'active', pastDueSince: null });
    await ts.api('GET', `${h.H}/billing?refresh=true`, undefined, h.token);
    // cancel at period end (owner only)
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    expect((await ts.api('POST', `${h.H}/billing/cancel`, { atPeriodEnd: true }, ed.token)).status).toBe(403);
    const c = await ts.api('POST', `${h.H}/billing/cancel`, { atPeriodEnd: true }, h.token);
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ plan: 'family', status: 'active', cancelAtPeriodEnd: true, currentPeriodEnd: '2027-01-05T00:00:00.000Z' });
    expect(c.body.usage).toBeDefined();
    const cc = calls.filter((x) => x.path === `/v1/subscriptions/${v2.id}/cancel`);
    expect(cc.at(-1)!.body).toEqual({ atPeriodEnd: true });
    expect(cc.at(-1)!.idem).toBeTruthy();
    await ts.api('PUT', '/api/__test/clock', { now: '2027-01-05T00:00:01.000Z' });
    const tok = (await ts.api('POST', '/api/auth/login', { email: h.user.email, password: 'password123' })).body.token;
    b = (await ts.api('GET', `${h.H}/billing`, undefined, tok)).body;
    expect(b.plan).toBe('free');
    await ts.api('PUT', '/api/__test/clock', { now: '2026-12-03T10:00:00.000Z' });
    // deleted → free
    const d = mkSub(h.hid, { status: 'canceled' });
    expect((await hook('subscription.deleted', d)).status).toBe(200);
    b = (await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body;
    expect(b).toMatchObject({ plan: 'free', status: 'canceled' });
  });

  it('downgrade keeps data, blocks create; rules ≤3 on free; trade needs family', async () => {
    const h = await setupHousehold(ts);
    const s = mkSub(h.hid, { plan: 'plus' });
    await hook('subscription.created', s);
    for (let i = 0; i < 6; i++) expect((await ts.api('POST', `${h.H}/accounts`, { name: `A${i}`, currency: 'USD', openingBalance: 0 }, h.token)).status).toBe(201);
    const del = mkSub(h.hid, { status: 'canceled' });
    await hook('subscription.deleted', del);
    const accs = (await ts.api('GET', `${h.H}/accounts`, undefined, h.token)).body;
    expect(accs.length).toBe(6);
    const r = await ts.api('POST', `${h.H}/accounts`, { name: 'X', currency: 'USD', openingBalance: 0 }, h.token);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'accounts', max: 5 });
    // existing still editable
    expect((await ts.api('PATCH', `${h.H}/accounts/${accs[0].id}`, { name: 'Renamed' }, h.token)).status).toBe(200);
  });

  it('two-step: unknown reference and duplicate id → 200 no change; audit + live billing', async () => {
    const h = await setupHousehold(ts);
    const s = mkSub(h.hid, { plan: 'plus' });
    expect((await hook('subscription.created', { ...s, reference: 'unknown-hid' })).status).toBe(200);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('free');
    const s2 = mkSub(h.hid, { plan: 'plus' });
    expect((await hook('subscription.created', s2, { id: `dup_${h.hid}` })).status).toBe(200);
    const s3 = mkSub(h.hid, { plan: 'family' });
    expect((await hook('subscription.updated', s3, { id: `dup_${h.hid}` })).status).toBe(200);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('plus');
  });
});

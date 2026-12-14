import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, sleep, startTestServer, type TestServer } from '../helpers.js';
import { signPayBill, startPayBill } from './task4-mocks.js';

const SECRET = 'whsec_test';
let ts: TestServer;
let pb: Awaited<ReturnType<typeof startPayBill>>;
let evN = 0;

async function hook(type: string, sub: unknown, opts: { t?: number; id?: string; sig?: string } = {}) {
  const body = JSON.stringify({ id: opts.id ?? `evt_${++evN}`, type, created: 1, data: { subscription: sub } });
  const t = opts.t ?? Math.floor(ts.app.clock.now().getTime() / 1000);
  const res = await fetch(`${ts.url}/api/billing/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'PayBill-Signature': opts.sig ?? signPayBill(SECRET, body, t) },
    body,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function setClock(iso: string, h?: { token: string; user: { email: string } }) {
  await ts.api('PUT', '/api/__test/clock', { now: iso });
  if (h) h.token = (await ts.api('POST', '/api/auth/login', { email: h.user.email, password: 'password123' })).body.token;
}

beforeAll(async () => {
  pb = await startPayBill();
  ts = await startTestServer({ TEST_CLOCK: '1', PAYBILL_URL: pb.url, PAYBILL_KEY: 'pk_test', PAYBILL_WEBHOOK_SECRET: SECRET, RATE_LIMIT: '100000' });
  await setClock('2026-12-03T10:00:00.000Z');
});
afterAll(async () => {
  await ts.close();
  await pb.close();
});

describe('billing — free plan and limits', () => {
  it('new household is free with limits and usage', async () => {
    const h = await setupHousehold(ts);
    const r = await ts.api('GET', `${h.H}/billing`, undefined, h.token);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      plan: 'free',
      status: 'none',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      subscriptionId: null,
      usage: { members: 1, accounts: 0, recurring: 0, assistantMessages: 0 },
      limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: 0, importRows: 500 },
    });
  });

  it('PLAN_LIMIT for accounts, recurring, members, importRows; deleted ones do not count', async () => {
    const h = await setupHousehold(ts);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await h.acc(`A${i}`)).id);
    let r = await ts.api('POST', `${h.H}/accounts`, { name: 'A6', currency: 'USD' }, h.token);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'accounts', max: 5 });
    // via sync too
    r = await ts.api('POST', `${h.H}/sync`, { clientId: 'c1', ops: [{ opId: 'o1', entity: 'account', action: 'create', id: crypto.randomUUID(), data: { name: 'S', currency: 'USD' } }] }, h.token);
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'PLAN_LIMIT' });
    expect((await ts.api('DELETE', `${h.H}/accounts/${ids[4]}`, undefined, h.token)).status).toBe(204);
    expect((await ts.api('POST', `${h.H}/accounts`, { name: 'A7', currency: 'USD' }, h.token)).status).toBe(201);

    const cat = await h.cat('Gym');
    const rec = (n: number) =>
      ts.api('POST', `${h.H}/recurring`, {
        template: { type: 'expense', accountId: ids[0], amount: 100 + n, splits: [{ categoryId: cat.id, amount: 100 + n }], payee: 'G' },
        startDate: '2026-01-01', frequency: 'monthly',
      }, h.token);
    expect((await rec(1)).status).toBe(201);
    expect((await rec(2)).status).toBe(201);
    r = await rec(3);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'recurring', max: 2 });

    const u1 = await ts.register();
    const u2 = await ts.register();
    expect((await ts.api('POST', `${h.H}/members`, { email: u1.user.email, role: 'editor' }, h.token)).status).toBe(201);
    r = await ts.api('POST', `${h.H}/members`, { email: u2.user.email, role: 'viewer' }, h.token);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'members', max: 2 });

    const inc = await h.cat('Salary', 'income');
    const rows = (n: number) => 'date,amount,payee,note\n' + Array.from({ length: n }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')},-${i + 1}.00,P${i},`).join('\n');
    r = await ts.api('POST', `${h.H}/accounts/${ids[0]}/import`, { csv: rows(501), incomeCategoryId: inc.id, expenseCategoryId: cat.id }, h.token);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'importRows', max: 500 });
    r = await ts.api('POST', `${h.H}/accounts/${ids[0]}/import`, { csv: rows(500), incomeCategoryId: inc.id, expenseCategoryId: cat.id }, h.token);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(500);

    const b = await ts.api('GET', `${h.H}/billing`, undefined, h.token);
    expect(b.body.usage).toMatchObject({ members: 2, accounts: 5, recurring: 2 });
  });
});

describe('billing — checkout', () => {
  it('owner only; one PayBill customer under concurrent checkouts with failures', async () => {
    const h = await setupHousehold(ts);
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    const body = { plan: 'plus', successUrl: 'https://app/ok', cancelUrl: 'https://app/cancel' };
    expect((await ts.api('POST', `${h.H}/billing/checkout`, body, ed.token)).status).toBe(403);
    expect((await ts.api('POST', `${h.H}/billing/checkout`, { ...body, plan: 'gold' }, h.token)).status).toBe(400);
    const before = pb.customers.length;
    pb.faults.push({ path: '/v1/customers', kind: '500-after' }, { path: '/v1/customers', kind: 'drop-after' }, { path: '/v1/checkout', kind: '500-after' });
    const rs = await Promise.all(Array.from({ length: 5 }, () => ts.api('POST', `${h.H}/billing/checkout`, body, h.token)));
    for (const r of rs) {
      expect(r.status).toBe(200);
      expect(r.body.url).toMatch(/^https:\/\/pay\.example\/checkout\//);
    }
    const mine = pb.customers.slice(before).filter((c) => c.reference === h.hid);
    expect(mine.length).toBe(1);
    const custCalls = pb.calls.filter((c) => c.path === '/v1/customers' && c.body?.reference === h.hid);
    expect(new Set(custCalls.map((c) => c.idem)).size).toBe(1);
    expect(custCalls[0].auth).toBe('Bearer pk_test');
    const co = pb.calls.filter((c) => c.path === '/v1/checkout' && c.body?.reference === h.hid);
    expect(co[0].body).toMatchObject({ customer: mine[0].id, plan: 'plus', successUrl: 'https://app/ok', cancelUrl: 'https://app/cancel' });
  });
});

describe('billing — webhooks', () => {
  it('signature checks, version rules, dedupe, audit, live, past_due grace, cancel', async () => {
    const h = await setupHousehold(ts);
    const sub = pb.setSub({ id: `sub_${h.hid.slice(0, 8)}`, reference: h.hid, plan: 'plus', currentPeriodEnd: '2027-01-03T10:00:00.000Z' });
    const now = Math.floor(ts.app.clock.now().getTime() / 1000);
    expect((await hook('subscription.created', sub, { sig: 't=1,v1=deadbeef' })).status).toBe(400);
    expect((await hook('subscription.created', sub, { t: now - 400 })).body.error.code).toBe('BAD_SIGNATURE');
    const noSig = await fetch(`${ts.url}/api/billing/webhook`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } });
    expect(noSig.status).toBe(400);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('free');

    expect((await hook('subscription.created', sub, { id: 'evt_dup_' + h.hid })).status).toBe(200);
    let b = (await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body;
    expect(b).toMatchObject({ plan: 'plus', status: 'active', subscriptionId: sub.id, currentPeriodEnd: '2027-01-03T10:00:00.000Z', cancelAtPeriodEnd: false });
    expect(b.limits).toEqual({ members: 5, accounts: null, recurring: null, assistantMessages: 50, importRows: 10000 });

    // audit
    const audit = await ts.api('GET', `${h.H}/audit`, undefined, h.token);
    const ae = audit.body.entries.filter((e: any) => e.entity === 'subscription');
    expect(ae.length).toBe(1);
    expect(ae[0]).toMatchObject({ actor: 'system', source: 'billing', action: 'create' });

    // newer version: past_due; then older event (lower version) ignored; dup id ignored
    const pd = pb.setSub({ id: sub.id, reference: h.hid, status: 'past_due', pastDueSince: ts.app.clock.now().toISOString() });
    expect((await hook('subscription.updated', pd)).status).toBe(200);
    expect((await hook('subscription.updated', sub)).status).toBe(200); // stale version
    expect((await hook('subscription.created', { ...pd, version: 99, status: 'canceled' }, { id: 'evt_dup_' + h.hid })).status).toBe(200);
    b = (await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body;
    expect(b).toMatchObject({ plan: 'plus', status: 'past_due' });
    // unknown type and unknown household
    expect((await hook('invoice.paid', pd)).status).toBe(200);
    expect((await hook('subscription.updated', { ...pd, reference: 'nope', version: 50 })).status).toBe(200);

    // grace period: 7 days
    const t0 = ts.app.clock.now().getTime();
    await setClock(new Date(t0 + 6 * 86400000).toISOString(), h);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('plus');
    await setClock(new Date(t0 + 7 * 86400000 + 60000).toISOString(), h);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('free');

    // active again, cancel at period end
    await setClock('2026-12-03T10:00:00.000Z', h);
    const act = pb.setSub({ id: sub.id, reference: h.hid, status: 'active', pastDueSince: null });
    await hook('subscription.updated', act);
    expect((await ts.api('POST', `${h.H}/billing/cancel`, { atPeriodEnd: 'yes' }, h.token)).status).toBe(400);
    const c = await ts.api('POST', `${h.H}/billing/cancel`, { atPeriodEnd: true }, h.token);
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ plan: 'plus', status: 'active', cancelAtPeriodEnd: true });
    await setClock('2027-01-03T10:00:01.000Z', h);
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('free');
    await setClock('2026-12-03T10:00:00.000Z');
  });

  it('refresh=true pulls the subscription; cancel without subscription → 404; live billing message', async () => {
    const h = await setupHousehold(ts);
    expect((await ts.api('POST', `${h.H}/billing/cancel`, { atPeriodEnd: false }, h.token)).status).toBe(404);
    const sub = pb.setSub({ id: `sub_r_${h.hid.slice(0, 8)}`, reference: h.hid, plan: 'family' });
    await hook('subscription.created', sub);
    const { openWs } = await import('../helpers.js');
    const ws = await openWs(`${ts.url.replace('http', 'ws')}/api/households/${h.hid}/live?token=${h.token}`);
    pb.setSub({ id: sub.id, reference: h.hid, status: 'canceled' }); // webhook lost
    expect((await ts.api('GET', `${h.H}/billing`, undefined, h.token)).body.plan).toBe('family');
    const r = await ts.api('GET', `${h.H}/billing?refresh=true`, undefined, h.token);
    expect(r.body).toMatchObject({ plan: 'free', status: 'canceled' });
    const m = await ws.next((x) => x.type === 'billing', 2000);
    expect(m).toEqual({ type: 'billing' });
    ws.ws.close();
  });

  it('cancel now', async () => {
    const h = await setupHousehold(ts);
    const sub = pb.setSub({ id: `sub_c_${h.hid.slice(0, 8)}`, reference: h.hid, plan: 'plus' });
    await hook('subscription.created', sub);
    const r = await ts.api('POST', `${h.H}/billing/cancel`, { atPeriodEnd: false }, h.token);
    expect(r.body).toMatchObject({ plan: 'free', status: 'canceled' });
    const cancelCalls = pb.calls.filter((c) => c.path === `/v1/subscriptions/${sub.id}/cancel`);
    expect(cancelCalls[0].body).toEqual({ atPeriodEnd: false });
    expect(cancelCalls[0].idem).toBeTruthy();
    await sleep(10);
  });
});

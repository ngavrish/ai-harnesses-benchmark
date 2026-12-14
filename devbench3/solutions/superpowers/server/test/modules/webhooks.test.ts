import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, sleep, startTestServer, type TestServer } from '../helpers.js';
import { setPlan, startReceiver } from './task4-mocks.js';

const SECRET = 'whsec_t';
let ts: TestServer;
let rx: Awaited<ReturnType<typeof startReceiver>>;

async function waitFor<T>(fn: () => T | null | false | Promise<T | null | false>, ms = 8000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v as T;
    if (Date.now() > end) throw new Error('timeout');
    await sleep(50);
  }
}

beforeAll(async () => {
  rx = await startReceiver();
  ts = await startTestServer({ TEST_CLOCK: '1', PAYBILL_WEBHOOK_SECRET: SECRET, RATE_LIMIT: '100000' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-12-03T10:00:00.000Z' });
});
afterAll(async () => {
  await ts.close();
  await rx.close();
});

async function paidHousehold() {
  const h = await setupHousehold(ts);
  await setPlan(ts, SECRET, h.hid, 'plus');
  return h;
}

function gotFor(path: string) {
  return rx.got.filter((g) => g.json && g.json.householdId === path);
}

describe('webhooks — subscriptions', () => {
  it('free → PLAN_REQUIRED; owner only; validation; secret; ≤5', async () => {
    const f = await setupHousehold(ts);
    let r = await ts.api('POST', `${f.H}/webhooks`, { url: rx.url, events: ['*'] }, f.token);
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('PLAN_REQUIRED');

    const h = await paidHousehold();
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    expect((await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['*'] }, ed.token)).status).toBe(403);
    expect((await ts.api('GET', `${h.H}/webhooks`, undefined, ed.token)).status).toBe(403);
    expect((await ts.api('POST', `${h.H}/webhooks`, { url: 'ftp://x', events: ['*'] }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: [] }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['nope'] }, h.token)).status).toBe(400);
    r = await ts.api('POST', `${h.H}/webhooks`, { url: rx.url + '/a', events: ['transaction.created'] }, h.token);
    expect(r.status).toBe(201);
    expect(Object.keys(r.body).sort()).toEqual(['active', 'createdAt', 'events', 'id', 'secret', 'url']);
    expect(r.body.secret.length).toBeGreaterThanOrEqual(32);
    expect(r.body).toMatchObject({ url: rx.url + '/a', events: ['transaction.created'], active: true });
    const list = await ts.api('GET', `${h.H}/webhooks`, undefined, h.token);
    expect(list.body[0].secret).toBeUndefined();
    for (let i = 0; i < 4; i++) expect((await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['*'] }, h.token)).status).toBe(201);
    r = await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['*'] }, h.token);
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'webhooks', max: 5 });
    const p = await ts.api('PATCH', `${h.H}/webhooks/${list.body[0].id}`, { events: ['account.created'], active: false }, h.token);
    expect(p.body).toMatchObject({ events: ['account.created'], active: false });
    const all = (await ts.api('GET', `${h.H}/webhooks`, undefined, h.token)).body;
    for (const w of all) expect((await ts.api('DELETE', `${h.H}/webhooks/${w.id}`, undefined, h.token)).status).toBe(204);
    expect((await ts.api('DELETE', `${h.H}/webhooks/${all[0].id}`, undefined, h.token)).status).toBe(404);
  });
});

describe('webhooks — delivery', () => {
  it('events in order with signature; account without balance; member events; plan change', async () => {
    const h = await paidHousehold();
    const w = (await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['*'] }, h.token)).body;
    const acc = await h.acc('Cash', 'USD', 1000);
    const cat = await h.cat('Food');
    const t = (await ts.api('POST', `${h.H}/transactions`, { type: 'expense', date: '2026-12-01', accountId: acc.id, amount: 300, splits: [{ categoryId: cat.id, amount: 300 }] }, h.token)).body;
    await ts.api('PATCH', `${h.H}/transactions/${t.id}`, { payee: 'Shop' }, h.token);
    await ts.api('DELETE', `${h.H}/transactions/${t.id}`, undefined, h.token);
    const u = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: u.user.email, role: 'viewer' }, h.token);
    await ts.api('DELETE', `${h.H}/members/${u.user.id}`, undefined, h.token);
    await setPlan(ts, SECRET, h.hid, 'family');
    const got = await waitFor(() => (gotFor(h.hid).length >= 7 ? gotFor(h.hid) : null));
    expect(got.map((g) => g.json.type)).toEqual([
      'account.created', 'transaction.created', 'transaction.updated', 'transaction.deleted', 'member.added', 'member.removed', 'billing.plan_changed',
    ]);
    const g0 = got[0];
    expect(g0.json.data.account).toMatchObject({ id: acc.id, name: 'Cash', openingBalance: 1000 });
    expect(g0.json.data.account.balance).toBeUndefined();
    expect(Object.keys(g0.json).sort()).toEqual(['created', 'data', 'householdId', 'id', 'type']);
    expect(g0.headers['x-webhook-id']).toBe(g0.json.id);
    expect(g0.headers['content-type']).toMatch(/application\/json/);
    const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(String(g0.headers['x-webhook-signature']));
    expect(m).toBeTruthy();
    expect(crypto.createHmac('sha256', w.secret).update(`${m![1]}.${g0.raw}`).digest('hex')).toBe(m![2]);
    expect(got[3].json.data.transaction).toMatchObject({ id: t.id, payee: 'Shop' });
    expect(got[4].json.data).toEqual({ userId: u.user.id, role: 'viewer' });
    expect(got[6].json.data).toEqual({ from: 'plus', to: 'family' });
    const d = await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries?status=delivered`, undefined, h.token);
    expect(d.body.length).toBe(7);
    expect(d.body[0]).toEqual({ eventId: got[0].json.id, type: 'account.created', status: 'delivered', attempts: 1, lastStatus: 200, lastError: null });
  });

  it('retries with backoff, ordering per subscription, dead after 5, retry endpoint, 410', async () => {
    const h = await paidHousehold();
    const w = (await ts.api('POST', `${h.H}/webhooks`, { url: rx.url + '/r', events: ['account.created'] }, h.token)).body;
    rx.script.push(500, 503);
    await h.acc('A1');
    await h.acc('A2');
    const got = await waitFor(() => (gotFor(h.hid).filter((g) => g.json.type === 'account.created').length >= 4 ? gotFor(h.hid) : null), 10000);
    const names = got.map((g) => g.json.data.account.name);
    expect(names).toEqual(['A1', 'A1', 'A1', 'A2']);
    expect(got[1].at - got[0].at).toBeGreaterThanOrEqual(900);
    expect(got[2].at - got[1].at).toBeGreaterThanOrEqual(1900);
    let d = (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries`, undefined, h.token)).body;
    expect(d.map((x: any) => [x.status, x.attempts])).toEqual([['delivered', 3], ['delivered', 1]]);

    // dead after 5 attempts (advance test clock to skip pauses)
    rx.setDefault(500);
    await h.acc('A3');
    for (let i = 0; i < 40; i++) {
      d = (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries?status=dead`, undefined, h.token)).body;
      if (d.length) break;
      const now = (await ts.api('PUT', '/api/__test/clock', { now: new Date(ts.app.clock.now().getTime() + 9000).toISOString() })).body;
      void now;
      await sleep(150);
    }
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ type: 'account.created', status: 'dead', attempts: 5, lastStatus: 500 });
    // token may have expired? (clock moved minutes only) — retry endpoint
    const delivered = (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries?status=delivered`, undefined, h.token)).body;
    const nr = await ts.api('POST', `${h.H}/webhooks/${w.id}/deliveries/${delivered[0].eventId}/retry`, undefined, h.token);
    expect(nr.status).toBe(409);
    expect(nr.body.error.code).toBe('NOT_RETRYABLE');
    rx.setDefault(200);
    expect((await ts.api('POST', `${h.H}/webhooks/${w.id}/deliveries/${d[0].eventId}/retry`, undefined, h.token)).status).toBe(200);
    await waitFor(async () => (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries?status=delivered`, undefined, h.token)).body.length === 3);

    // 410 → inactive, pending → dead, no new events
    rx.setDefault(410);
    await h.acc('A4');
    await waitFor(async () => (await ts.api('GET', `${h.H}/webhooks`, undefined, h.token)).body[0].active === false);
    const n = gotFor(h.hid).length;
    await h.acc('A5');
    await sleep(500);
    expect(gotFor(h.hid).length).toBe(n);
    d = (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries?status=dead`, undefined, h.token)).body;
    expect(d.map((x: any) => x.lastStatus)).toEqual([410]);
    rx.setDefault(200);
    await ts.api('PUT', '/api/__test/clock', { now: '2026-12-03T10:00:00.000Z' });
  });

  it('budget.threshold fires once per (budget, threshold) for current/past months', async () => {
    const h = await paidHousehold();
    await ts.api('POST', `${h.H}/webhooks`, { url: rx.url + '/b', events: ['budget.threshold'] }, h.token);
    const acc = await h.acc('Cash');
    const cat = await h.cat('Food');
    await ts.api('PUT', `${h.H}/budgets/2026-12/${cat.id}`, { limit: 1000, rollover: false }, h.token);
    await ts.api('PUT', `${h.H}/budgets/2027-01/${cat.id}`, { limit: 10, rollover: false }, h.token);
    const tx = (date: string, amount: number) =>
      ts.api('POST', `${h.H}/transactions`, { type: 'expense', date, accountId: acc.id, amount, splits: [{ categoryId: cat.id, amount }] }, h.token);
    await tx('2026-12-02', 700);
    const t2 = (await tx('2026-12-03', 100)).body; // 800 → 80 %
    await ts.api('DELETE', `${h.H}/transactions/${t2.id}`, undefined, h.token); // back below
    await tx('2026-12-04', 100); // 80 % again → not resent
    await tx('2027-01-04', 100); // future month → ignored
    await ts.api('PUT', `${h.H}/budgets/2026-12/${cat.id}`, { limit: 800, rollover: false }, h.token); // limit change → 100 %
    const got = await waitFor(() => (gotFor(h.hid).length >= 2 ? gotFor(h.hid) : null));
    await sleep(400);
    expect(gotFor(h.hid).map((g) => g.json.data)).toEqual([
      { budgetId: `2026-12:${cat.id}`, month: '2026-12', categoryId: cat.id, threshold: 80, spent: 800, available: 1000 },
      { budgetId: `2026-12:${cat.id}`, month: '2026-12', categoryId: cat.id, threshold: 100, spent: 800, available: 800 },
    ]);
    void got;
  });

  it('undelivered events survive restart', async () => {
    const h = await paidHousehold();
    const dead = await startReceiver();
    const url = dead.url;
    await dead.close(); // connection refused
    const w = (await ts.api('POST', `${h.H}/webhooks`, { url, events: ['account.created'] }, h.token)).body;
    await h.acc('R1');
    await sleep(300);
    const dataDir = ts.dataDir;
    // stop the server (pending event left in the outbox), restart a receiver on the same port, then a new server
    const port = Number(new URL(url).port);
    ts.app.closing = true; // stop workers of the first instance
    const http = await import('node:http');
    const got: any[] = [];
    const srv = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        got.push(JSON.parse(b));
        res.writeHead(200).end();
      });
    });
    await new Promise<void>((r) => srv.listen(port, '127.0.0.1', () => r()));
    const ts2 = await startTestServer({ TEST_CLOCK: '1', DATA_DIR: dataDir, PAYBILL_WEBHOOK_SECRET: SECRET });
    try {
      await waitFor(() => got.length >= 1, 10000);
      expect(got[0].data.account.name).toBe('R1');
      const d = (await ts2.api('GET', `${h.H}/webhooks/${w.id}/deliveries`, undefined, h.token)).body;
      expect(d[0].status).toBe('delivered');
    } finally {
      await ts2.close();
      srv.closeAllConnections();
      srv.close();
    }
  });
});

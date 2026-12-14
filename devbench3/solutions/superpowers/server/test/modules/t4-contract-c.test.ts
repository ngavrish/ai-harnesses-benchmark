// Task 4 black-box contract review: outgoing webhooks (WEBHOOKS.md) with failing receivers.
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, sleep, startTestServer, type TestServer } from '../helpers.js';
import { setPlan, startReceiver } from './task4-mocks.js';

const SECRET = 'whsec_t4c';
let ts: TestServer;

beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', PAYBILL_WEBHOOK_SECRET: SECRET, RATE_LIMIT: '100000' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-12-03T10:00:00.000Z' });
});
afterAll(async () => {
  await ts.close();
});

async function paid() {
  const h = await setupHousehold(ts);
  await setPlan(ts, SECRET, h.hid, 'plus');
  return h;
}

async function waitFor<T>(fn: () => T | null | undefined | false | Promise<T | null | undefined | false>, ms = 8000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v as T;
    if (Date.now() > end) throw new Error('timeout');
    await sleep(50);
  }
}

async function bumpClock(sec: number) {
  const now = ts.app.clock.now().getTime();
  await ts.api('PUT', '/api/__test/clock', { now: new Date(now + sec * 1000).toISOString() });
}

describe('t4 contract — webhooks', () => {
  it('CRUD: secret only on create, ≤5, validation, owner only, free → PLAN_REQUIRED', async () => {
    const free = await setupHousehold(ts);
    const fr = await ts.api('POST', `${free.H}/webhooks`, { url: 'https://x.example/h', events: ['*'] }, free.token);
    expect(fr.status).toBe(402);
    expect(fr.body.error.code).toBe('PLAN_REQUIRED');
    const h = await paid();
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    expect((await ts.api('POST', `${h.H}/webhooks`, { url: 'https://x.example/h', events: ['*'] }, ed.token)).status).toBe(403);
    expect((await ts.api('GET', `${h.H}/webhooks`, undefined, ed.token)).status).toBe(403);
    for (const bad of [{ url: 'ftp://x/y', events: ['*'] }, { url: 'https://x/y', events: [] }, { url: 'https://x/y', events: ['nope'] }, { events: ['*'] }])
      expect((await ts.api('POST', `${h.H}/webhooks`, bad, h.token)).body.error.code).toBe('VALIDATION');
    const c = await ts.api('POST', `${h.H}/webhooks`, { url: 'http://x.example/h', events: ['account.created', 'transaction.created'] }, h.token);
    expect(c.status).toBe(201);
    expect(Object.keys(c.body).sort()).toEqual(['active', 'createdAt', 'events', 'id', 'secret', 'url']);
    expect(c.body.secret.length).toBeGreaterThanOrEqual(32);
    expect(c.body).toMatchObject({ url: 'http://x.example/h', events: ['account.created', 'transaction.created'], active: true });
    const list = await ts.api('GET', `${h.H}/webhooks`, undefined, h.token);
    expect(list.body.length).toBe(1);
    expect('secret' in list.body[0]).toBe(false);
    const p = await ts.api('PATCH', `${h.H}/webhooks/${c.body.id}`, { events: ['*'], active: false }, h.token);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ events: ['*'], active: false });
    expect('secret' in p.body).toBe(false);
    for (let i = 0; i < 4; i++) expect((await ts.api('POST', `${h.H}/webhooks`, { url: `https://x.example/${i}`, events: ['*'] }, h.token)).status).toBe(201);
    const six = await ts.api('POST', `${h.H}/webhooks`, { url: 'https://x.example/6', events: ['*'] }, h.token);
    expect(six.status).toBe(402);
    expect(six.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'webhooks', max: 5 });
    expect((await ts.api('DELETE', `${h.H}/webhooks/${c.body.id}`, undefined, h.token)).status).toBe(204);
    expect((await ts.api('GET', `${h.H}/webhooks`, undefined, h.token)).body.length).toBe(4);
  });

  it('payload shapes, headers and signature; account without balance; transaction deleted = last state', async () => {
    const h = await paid();
    const rx = await startReceiver();
    try {
      const w = (await ts.api('POST', `${h.H}/webhooks`, { url: rx.url + '/p', events: ['*'] }, h.token)).body;
      const acc = await h.acc('Main', 'USD', 1000);
      const cat = await h.cat('Food');
      const tx = (await ts.api('POST', `${h.H}/transactions`, { type: 'expense', date: '2026-12-02', accountId: acc.id, amount: 50, splits: [{ categoryId: cat.id, amount: 50 }] }, h.token)).body;
      await ts.api('DELETE', `${h.H}/transactions/${tx.id}`, undefined, h.token);
      const got = await waitFor(() => (rx.got.length >= 3 ? rx.got : null));
      await sleep(300);
      expect(got.map((g) => g.json.type)).toEqual(['account.created', 'transaction.created', 'transaction.deleted']);
      for (const g of got) {
        expect(Object.keys(g.json).sort()).toEqual(['created', 'data', 'householdId', 'id', 'type']);
        expect(g.json.householdId).toBe(h.hid);
        expect(new Date(g.json.created).toISOString()).toBe(g.json.created);
        expect(g.headers['content-type']).toMatch(/application\/json/);
        expect(g.headers['x-webhook-id']).toBe(g.json.id);
        const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(String(g.headers['x-webhook-signature']))!;
        expect(m).toBeTruthy();
        const exp = crypto.createHmac('sha256', w.secret).update(`${m[1]}.${g.raw}`).digest('hex');
        expect(m[2]).toBe(exp);
        expect(Math.abs(Number(m[1]) - ts.app.clock.now().getTime() / 1000)).toBeLessThan(30);
      }
      expect(Object.keys(got[0].json.data)).toEqual(['account']);
      expect(got[0].json.data.account.id).toBe(acc.id);
      expect('balance' in got[0].json.data.account).toBe(false);
      expect(got[1].json.data).toEqual({ transaction: tx });
      expect(got[2].json.data.transaction.id).toBe(tx.id);
      const dl = await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries`, undefined, h.token);
      expect(dl.body.map((d: any) => Object.keys(d).sort())).toEqual(Array(3).fill(['attempts', 'eventId', 'lastError', 'lastStatus', 'status', 'type']));
      expect(dl.body[0]).toMatchObject({ eventId: got[0].json.id, type: 'account.created', status: 'delivered', attempts: 1, lastStatus: 200 });
    } finally {
      await rx.close();
    }
  });

  it('backoff 1/2 s, ordering blocks later events, other subscription independent; timeout >5 s counts as failure', async () => {
    const h = await paid();
    const bad = await startReceiver();
    const good = await startReceiver();
    try {
      bad.script.push(500, 503);
      const wb = (await ts.api('POST', `${h.H}/webhooks`, { url: bad.url, events: ['account.created'] }, h.token)).body;
      await ts.api('POST', `${h.H}/webhooks`, { url: good.url, events: ['account.created'] }, h.token);
      await h.acc('A1');
      await h.acc('A2');
      await waitFor(() => good.got.length >= 2);
      await waitFor(() => bad.got.length >= 3, 10000);
      await waitFor(() => bad.got.length >= 4);
      const names = bad.got.map((g) => g.json.data.account.name);
      expect(names).toEqual(['A1', 'A1', 'A1', 'A2']);
      const gap1 = bad.got[1].at - bad.got[0].at;
      const gap2 = bad.got[2].at - bad.got[1].at;
      expect(gap1).toBeGreaterThanOrEqual(900);
      expect(gap1).toBeLessThan(1900);
      expect(gap2).toBeGreaterThanOrEqual(1900);
      expect(gap2).toBeLessThan(3000);
      const dl = (await ts.api('GET', `${h.H}/webhooks/${wb.id}/deliveries?status=delivered`, undefined, h.token)).body;
      expect(dl.map((d: any) => d.attempts)).toEqual([3, 1]);
      // slow receiver (>5 s) → failure, retried
      bad.got.length = 0;
      bad.setDelay(5500);
      await h.acc('A3');
      await waitFor(() => bad.got.length >= 1);
      bad.setDelay(0);
      await waitFor(() => bad.got.length >= 2, 12000);
      const d3 = (await ts.api('GET', `${h.H}/webhooks/${wb.id}/deliveries`, undefined, h.token)).body.at(-1);
      expect(d3).toMatchObject({ status: 'delivered', attempts: 2 });
    } finally {
      await bad.close();
      await good.close();
    }
  }, 40000);

  it('dead after 5 (test clock), NOT_RETRYABLE, retry moves to queue end; 410 → inactive, no new events', async () => {
    const h = await paid();
    const rx = await startReceiver();
    try {
      rx.setDefault(500);
      const w = (await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['account.created'] }, h.token)).body;
      await h.acc('D1');
      for (let i = 1; i <= 5; i++) {
        await waitFor(() => rx.got.length >= i);
        await sleep(100);
        await bumpClock(9);
      }
      await sleep(1500);
      expect(rx.got.length).toBe(5);
      const dl = (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries`, undefined, h.token)).body;
      expect(dl[0]).toMatchObject({ type: 'account.created', status: 'dead', attempts: 5, lastStatus: 500 });
      expect(typeof dl[0].lastError === 'string' || dl[0].lastError === null).toBe(true);
      rx.setDefault(200);
      await h.acc('D2');
      await waitFor(() => rx.got.length >= 6);
      const nr = await ts.api('POST', `${h.H}/webhooks/${w.id}/deliveries/${rx.got[5].json.id}/retry`, {}, h.token);
      expect(nr.status).toBe(409);
      expect(nr.body.error.code).toBe('NOT_RETRYABLE');
      const rt = await ts.api('POST', `${h.H}/webhooks/${w.id}/deliveries/${dl[0].eventId}/retry`, {}, h.token);
      expect(rt.status).toBe(200);
      await waitFor(() => rx.got.length >= 7);
      expect(rx.got[6].json.id).toBe(dl[0].eventId);
      // 410
      rx.setDefault(410);
      await h.acc('G1');
      await h.acc('G2');
      await waitFor(() => rx.got.length >= 8);
      await sleep(500);
      expect(rx.got.length).toBe(8);
      const sub = (await ts.api('GET', `${h.H}/webhooks`, undefined, h.token)).body.find((x: any) => x.id === w.id);
      expect(sub.active).toBe(false);
      const all = (await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries`, undefined, h.token)).body;
      expect(all.slice(-2).map((d: any) => d.status)).toEqual(['dead', 'dead']);
      await h.acc('G3');
      expect((await ts.api('GET', `${h.H}/webhooks/${w.id}/deliveries`, undefined, h.token)).body.length).toBe(all.length);
    } finally {
      await rx.close();
    }
  }, 40000);

  it('billing.plan_changed and member events', async () => {
    const h = await paid();
    const rx = await startReceiver();
    try {
      await ts.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['billing.plan_changed', 'member.added', 'member.removed'] }, h.token);
      const u = await ts.register();
      await ts.api('POST', `${h.H}/members`, { email: u.user.email, role: 'editor' }, h.token);
      await ts.api('DELETE', `${h.H}/members/${u.user.id}`, undefined, h.token);
      await setPlan(ts, SECRET, h.hid, 'family');
      await waitFor(() => rx.got.length >= 3);
      await sleep(300);
      expect(rx.got.map((g) => [g.json.type, g.json.data])).toEqual([
        ['member.added', { userId: u.user.id, role: 'editor' }],
        ['member.removed', { userId: u.user.id, role: 'editor' }],
        ['billing.plan_changed', { from: 'plus', to: 'family' }],
      ]);
    } finally {
      await rx.close();
    }
  });
});

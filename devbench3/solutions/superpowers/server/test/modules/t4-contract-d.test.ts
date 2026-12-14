// Task 4 black-box contract review: two server instances on one DATA_DIR (billing customer, assistant limit, webhooks).
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sleep, startTestServer, type TestServer } from '../helpers.js';
import { say, setPlan, startLlm, startReceiver } from './task4-mocks.js';

const SECRET = 'whsec_t4d';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-t4d-'));
let A: TestServer;
let B: TestServer;
let llm: Awaited<ReturnType<typeof startLlm>>;
let pb: http.Server;
const customers: any[] = [];
const idem = new Map<string, any>();

beforeAll(async () => {
  llm = await startLlm();
  pb = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const body = raw ? JSON.parse(raw) : {};
      const key = `${req.url}|${req.headers['idempotency-key']}`;
      let out = idem.get(key);
      if (!out) {
        await sleep(40);
        if (req.url === '/v1/customers') {
          out = { id: `cus_${customers.length + 1}`, ...body };
          customers.push(out);
        } else out = { id: 'cs', url: 'https://pay.example/x' };
        idem.set(key, out);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
    });
  });
  await new Promise<void>((r) => pb.listen(0, '127.0.0.1', () => r()));
  const env = {
    DATA_DIR: dir, TEST_CLOCK: '1', RATE_LIMIT: '100000', PAYBILL_WEBHOOK_SECRET: SECRET, PAYBILL_KEY: 'k',
    PAYBILL_URL: `http://127.0.0.1:${(pb.address() as AddressInfo).port}`, LLM_BASE_URL: llm.url, LLM_API_KEY: 'x', LLM_MODEL: 'm',
  };
  A = await startTestServer(env);
  B = await startTestServer(env);
});
afterAll(async () => {
  await A.close();
  await B.close();
  await llm.close();
  pb.closeAllConnections();
  await new Promise((r) => pb.close(r));
  fs.rmSync(dir, { recursive: true, force: true });
});

async function household() {
  const { token } = await A.register();
  const hid = (await A.api('POST', '/api/households', { name: 'MP', baseCurrency: 'USD' }, token)).body.id as string;
  return { token, hid, H: `/api/households/${hid}` };
}

describe('t4 contract — two instances, one DATA_DIR', () => {
  it('concurrent checkouts via both instances → one PayBill customer', async () => {
    const h = await household();
    const body = { plan: 'plus', successUrl: 'https://a', cancelUrl: 'https://b' };
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => (i % 2 ? A : B).api('POST', `${h.H}/billing/checkout`, body, h.token)));
    expect(rs.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(customers.filter((c) => c.reference === h.hid).length).toBe(1);
  });

  it('assistant limit holds across instances (49/50, two concurrent messages → one succeeds)', async () => {
    const h = await household();
    await setPlan(A, SECRET, h.hid, 'plus');
    const month = A.app.clock.now().toISOString().slice(0, 7);
    A.app.db.prepare('INSERT INTO asst_usage(hid, month, n) VALUES (?,?,49)').run(h.hid, month);
    const c1 = (await A.api('POST', `${h.H}/assistant/conversations`, {}, h.token)).body.id;
    const c2 = (await B.api('POST', `${h.H}/assistant/conversations`, {}, h.token)).body.id;
    llm.setFallback(say('hi'));
    llm.setDelay(300);
    const [r1, r2] = await Promise.all([
      A.api('POST', `${h.H}/assistant/conversations/${c1}/messages`, { text: 'a' }, h.token),
      B.api('POST', `${h.H}/assistant/conversations/${c2}/messages`, { text: 'b' }, h.token),
    ]);
    llm.setDelay(0);
    expect([r1.status, r2.status].sort()).toEqual([200, 402]);
    expect((await B.api('GET', `${h.H}/billing`, undefined, h.token)).body.usage.assistantMessages).toBe(50);
    // BUSY across instances
    llm.setDelay(300);
    const p = A.api('POST', `${h.H}/assistant/conversations/${c1}/messages`, { text: 'x' }, h.token);
    await sleep(100);
    const busy = await B.api('POST', `${h.H}/assistant/conversations/${c1}/messages`, { text: 'y' }, h.token);
    expect(busy.body.error.code).toMatch(/BUSY|PLAN_LIMIT/);
    await p;
    llm.setDelay(0);
  });

  it('webhook events created alternately via both instances → each delivered exactly once, in order', async () => {
    const h = await household();
    await setPlan(A, SECRET, h.hid, 'family');
    const rx = await startReceiver();
    try {
      rx.setDelay(5);
      await B.api('POST', `${h.H}/webhooks`, { url: rx.url, events: ['account.created'] }, h.token);
      const names: string[] = [];
      for (let i = 0; i < 40; i++) {
        const n = `N${String(i).padStart(2, '0')}`;
        names.push(n);
        expect((await (i % 2 ? A : B).api('POST', `${h.H}/accounts`, { name: n, currency: 'USD' }, h.token)).status).toBe(201);
      }
      for (let i = 0; i < 200 && rx.got.length < 40; i++) await sleep(50);
      await sleep(800);
      expect(rx.got.map((g) => g.json.data.account.name)).toEqual(names);
    } finally {
      await rx.close();
    }
  }, 30000);
});

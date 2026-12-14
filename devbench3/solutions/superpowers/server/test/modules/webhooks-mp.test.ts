import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sleep, spawnServer, type SpawnedServer } from '../helpers.js';
import { setPlan, startReceiver } from './task4-mocks.js';

const SECRET = 'whsec_mp';
let A: SpawnedServer;
let B: SpawnedServer;
let C: SpawnedServer | null = null;
let rx: Awaited<ReturnType<typeof startReceiver>>;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-wh-mp-'));

beforeAll(async () => {
  rx = await startReceiver();
  const env = { PAYBILL_WEBHOOK_SECRET: SECRET, RATE_LIMIT: '100000' };
  [A, B] = await Promise.all([spawnServer({ dataDir: dir, env }), spawnServer({ dataDir: dir, env })]);
}, 30000);
afterAll(async () => {
  await Promise.all([A?.kill(), B?.kill(), C?.kill()]);
  await rx.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('webhooks — multi-process', () => {
  it('each event delivered exactly once, in order, across 2 processes; survives kill -9', async () => {
    const reg = await A.api('POST', '/api/auth/register', { email: `mp${Date.now()}@x.io`, password: 'password123' });
    const token = reg.body.token;
    const hid = (await A.api('POST', '/api/households', { name: 'MP', baseCurrency: 'USD' }, token)).body.id;
    const H = `/api/households/${hid}`;
    await setPlan({ url: B.url, app: { clock: { now: () => new Date() } } }, SECRET, hid, 'family');
    expect((await A.api('GET', `${H}/billing`, undefined, token)).body.plan).toBe('family');
    const w = await B.api('POST', `${H}/webhooks`, { url: rx.url, events: ['account.created'] }, token);
    expect(w.status).toBe(201);
    rx.setDelay(20);
    const names: string[] = [];
    for (let i = 0; i < 30; i++) {
      const s = i % 2 ? A : B;
      const n = `N${String(i).padStart(2, '0')}`;
      names.push(n);
      expect((await s.api('POST', `${H}/accounts`, { name: n, currency: 'USD' }, token)).status).toBe(201);
    }
    const mine = () => rx.got.filter((g) => g.json?.householdId === hid);
    for (let i = 0; i < 200 && mine().length < 30; i++) await sleep(50);
    await sleep(500);
    expect(mine().map((g) => g.json.data.account.name)).toEqual(names);
    expect(new Set(mine().map((g) => g.json.id)).size).toBe(30);

    // kill -9 one process while events are being delivered; restart → the rest arrive in order
    rx.setDelay(100);
    for (let i = 30; i < 45; i++) {
      const n = `N${String(i).padStart(2, '0')}`;
      names.push(n);
      await A.api('POST', `${H}/accounts`, { name: n, currency: 'USD' }, token);
    }
    await sleep(200);
    await A.kill();
    await B.kill();
    C = await spawnServer({ dataDir: dir, env: { PAYBILL_WEBHOOK_SECRET: SECRET } });
    for (let i = 0; i < 300; i++) {
      const uniq = [...new Set(mine().map((g) => g.json.data.account.name))];
      if (uniq.length >= 45) break;
      await sleep(50);
    }
    const seq = mine().map((g) => g.json.data.account.name);
    const uniq = seq.filter((n, i) => seq.indexOf(n) === i);
    expect(uniq).toEqual(names);
    // at most the in-flight event at kill time is repeated
    expect(seq.length - uniq.length).toBeLessThanOrEqual(1);
    let d: any[] = [];
    for (let i = 0; i < 200; i++) {
      d = (await C.api('GET', `${H}/webhooks/${w.body.id}/deliveries?status=delivered`, undefined, token)).body;
      if (d.length >= 45) break;
      await sleep(50);
    }
    expect(d.length).toBe(45);
  }, 60000);
});

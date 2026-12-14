import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWs, spawnServer, type SpawnedServer, perfMs } from './helpers.js';

let A: SpawnedServer;
let B: SpawnedServer;
let dir: string;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mp-'));
  [A, B] = await Promise.all([spawnServer({ dataDir: dir, env: { TEST_CLOCK: '1' } }), spawnServer({ dataDir: dir, env: { TEST_CLOCK: '1' } })]);
});
afterAll(async () => {
  await Promise.all([A?.stop(), B?.stop()]);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('two processes, one DATA_DIR', () => {
  it('live on A notified about change via B; seq gap-free; sync op once; clock shared', async () => {
    const reg = await A.api('POST', '/api/auth/register', { email: 'mp@example.com', password: 'password1' });
    const token = reg.body.token;
    const hid = (await B.api('POST', '/api/households', { name: 'MP', baseCurrency: 'USD' }, token)).body.id;
    const H = `/api/households/${hid}`;
    const live = await openWs(`${A.url.replace('http', 'ws')}${H}/live?token=${token}`);
    const t0 = Date.now();
    await B.api('POST', `${H}/categories`, { name: 'First', kind: 'expense' }, token);
    expect(await live.next((m) => m.type === 'changes')).toEqual({ type: 'changes', cursor: 1 });
    expect(Date.now() - t0).toBeLessThan(perfMs(1000));
    live.ws.close();
    // concurrent writes to both
    const reqs: Array<Promise<unknown>> = [];
    for (let i = 0; i < 40; i++) reqs.push((i % 2 ? A : B).api('POST', `${H}/categories`, { name: `C${i}`, kind: 'expense' }, token));
    const ops = Array.from({ length: 20 }, (_, i) => ({ opId: `op${i}`, entity: 'category', action: 'create', data: { name: `S${i}`, kind: 'income' } }));
    reqs.push(A.api('POST', `${H}/sync`, { clientId: 'cl', ops }, token), B.api('POST', `${H}/sync`, { clientId: 'cl', ops }, token));
    await Promise.all(reqs);
    const ch = await A.api('GET', `${H}/changes?since=0`, undefined, token);
    expect(ch.body.changes.map((c: any) => c.seq)).toEqual(Array.from({ length: 61 }, (_, i) => i + 1));
    // test clock set via A applies to B within 1s
    await A.api('PUT', '/api/__test/clock', { now: '2031-05-05T00:00:00.000Z' });
    await new Promise((r) => setTimeout(r, 600));
    const reg2 = await B.api('POST', '/api/auth/register', { email: 'mp2@example.com', password: 'password1' });
    const audit = await B.api('GET', `${H}/audit?after=60`, undefined, token);
    expect(reg2.status).toBe(201);
    expect(audit.status).toBe(401); // token issued in 2026 expired by 2031
    await A.api('DELETE', '/api/__test/clock');
  });

  it('scheduler runs recurring exactly once across both processes; clock set via either process applies to both', async () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    expect((await B.api('PUT', '/api/__test/clock', { now: '2026-03-10T10:00:00.000Z' })).status).toBe(200);
    await sleep(1100);
    const token = (await A.api('POST', '/api/auth/register', { email: 'mp-sched@example.com', password: 'password1' })).body.token;
    const hid = (await A.api('POST', '/api/households', { name: 'Sched', baseCurrency: 'USD' }, token)).body.id;
    const H = `/api/households/${hid}`;
    const acc = (await B.api('POST', `${H}/accounts`, { name: 'A', currency: 'USD', openingBalance: 0 }, token)).body;
    const cat = (await A.api('POST', `${H}/categories`, { name: 'Daily', kind: 'expense' }, token)).body;
    const rule = await B.api(
      'POST',
      `${H}/recurring`,
      { template: { type: 'expense', accountId: acc.id, amount: 1, splits: [{ categoryId: cat.id, amount: 1 }] }, startDate: '2026-03-01', frequency: 'daily' },
      token,
    );
    expect(rule.status).toBe(201);
    expect((await A.api('PATCH', H, { autoRecurring: true }, token)).body.autoRecurring).toBe(true);
    const dates = async () => ((await (Math.random() < 0.5 ? A : B).api('GET', `${H}/transactions`, undefined, token)).body as any[]).map((t) => t.date).sort();
    const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2026-03-${String(from + i).padStart(2, '0')}`);
    const waitDates = async (n: number) => {
      const end = Date.now() + 8000;
      let d = await dates();
      while (d.length < n && Date.now() < end) {
        await sleep(200);
        d = await dates();
      }
      await sleep(1500); // a duplicate run by the other process would show up here
      return dates();
    };
    expect(await waitDates(10)).toEqual(days(1, 10));
    // move the clock via A: both schedulers see the new day; still exactly one run
    await A.api('PUT', '/api/__test/clock', { now: '2026-03-15T00:00:30.000Z' });
    expect(await waitDates(15)).toEqual(days(1, 15));
    const ch = (await B.api('GET', `${H}/changes?since=0`, undefined, token)).body;
    expect(ch.changes.map((c: any) => c.seq)).toEqual(Array.from({ length: ch.cursor }, (_, i) => i + 1));
    const audit = (await A.api('GET', `${H}/audit?limit=1000`, undefined, token)).body.entries.filter((e: any) => e.source === 'scheduler');
    expect(audit.length).toBe(15);
    await B.api('DELETE', '/api/__test/clock');
  }, 60000);
});

import { afterAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const MAIN = path.resolve(__dirname, '../dist/main.js');
const has = fs.existsSync(MAIN);
const procs: ChildProcess[] = [];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mp-'));

async function launch(port: number): Promise<ChildProcess> {
  const p = spawn(process.execPath, ['--no-warnings', MAIN], { env: { ...process.env, PORT: String(port), DATA_DIR: dir }, stdio: 'ignore' });
  procs.push(p);
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return p;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}

async function call(port: number, method: string, p: string, body?: unknown, token?: string) {
  const h: Record<string, string> = {};
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  return { status: r.status, body: t ? JSON.parse(t) : null };
}

afterAll(() => {
  for (const p of procs) p.kill('SIGKILL');
  fs.rmSync(dir, { recursive: true, force: true });
});

const P1 = 18000 + Math.floor(Math.random() * 1000);
const P2 = P1 + 1000;

describe.skipIf(!has)('two processes on one DATA_DIR', () => {
  it('linearizable writes, shared tokens, cross-process live, kill -9 safety', async () => {
    const a = await launch(P1);
    await launch(P2);
    const reg = await call(P1, 'POST', '/api/auth/register', { email: 'mp@test.io', password: 'password123' });
    const tok = reg.body.token;
    const hid = (await call(P2, 'POST', '/api/households', { name: 'H', baseCurrency: 'USD' }, tok)).body.id;
    const H = `/api/households/${hid}`;
    const acc = (await call(P1, 'POST', `${H}/accounts`, { name: 'A', currency: 'USD', openingBalance: 0 }, tok)).body;
    const cat = (await call(P2, 'POST', `${H}/categories`, { name: 'C', kind: 'expense' }, tok)).body;
    const ws = new WebSocket(`ws://127.0.0.1:${P1}${H}/live?token=${tok}`);
    const msgs: any[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise((r) => ws.on('open', r));
    const N = 60;
    const res = await Promise.all(Array.from({ length: N }, (_, i) =>
      call(i % 2 ? P1 : P2, 'POST', `${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: acc.id, amount: 10, splits: [{ categoryId: cat.id, amount: 10 }] }, tok)));
    expect(res.every((r) => r.status === 201)).toBe(true);
    const ch = (await call(P2, 'GET', `${H}/changes?since=0`, undefined, tok)).body;
    const seqs = ch.changes.map((c: any) => c.seq);
    expect(new Set(seqs).size).toBe(seqs.length);
    expect((await call(P1, 'GET', `${H}/accounts/${acc.id}`, undefined, tok)).body.balance).toBe(-10 * N);
    await new Promise((r) => setTimeout(r, 1200));
    expect(msgs.some((m) => m.type === 'changes' && m.cursor === ch.cursor)).toBe(true);
    ws.close();
    // kill -9 during a large sync batch: batch is all-or-nothing, replay is idempotent
    const ops = Array.from({ length: 500 }, (_, i) => ({ opId: `op${i}`, entity: 'transaction', action: 'create', id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, data: { type: 'expense', date: '2026-01-02', accountId: acc.id, amount: 1, splits: [{ categoryId: cat.id, amount: 1 }] } }));
    const pending = fetch(`http://127.0.0.1:${P1}${H}/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify({ clientId: 'c1', ops }) }).catch(() => null);
    await new Promise((r) => setTimeout(r, 15));
    a.kill('SIGKILL');
    await pending;
    const count1 = (await call(P2, 'GET', `${H}/transactions?limit=1000`, undefined, tok)).body.length;
    expect([N, N + 500]).toContain(count1);
    await launch(P1);
    const replay = await call(P1, 'POST', `${H}/sync`, { clientId: 'c1', ops }, tok);
    expect(replay.status).toBe(200);
    expect(replay.body.results.every((r: any) => r.status === 'applied' || r.status === 'duplicate')).toBe(true);
    const count2 = (await call(P2, 'GET', `${H}/transactions?limit=1000`, undefined, tok)).body.length;
    expect(count2).toBe(N + 500);
    expect((await call(P2, 'GET', `${H}/accounts/${acc.id}`, undefined, tok)).body.balance).toBe(-10 * N - 500);
  }, 60000);

  // CHANGE4 §3: lease routes are linearizable across processes
  it('concurrent lease posting, modification, sync and Idempotency-Key on two processes', async () => {
    const tok = (await call(P1, 'POST', '/api/auth/register', { email: 'mp-lease@test.io', password: 'password123' })).body.token;
    const H = `/api/households/${(await call(P2, 'POST', '/api/households', { name: 'L', baseCurrency: 'RUB' }, tok)).body.id}`;
    const E = (await call(P1, 'POST', `${H}/entities`, { name: 'ООО', type: 'llc', taxId: null }, tok)).body.id;
    expect((await call(P2, 'PUT', `${H}/entities/${E}/books`, { framework: 'ru', currency: 'RUB' }, tok)).status).toBe(200);
    const body = (i: number) => ({ name: `L${i}`, assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 12, payment: 10_000, annualRate: '12' });
    const leases: any[] = [];
    for (let i = 0; i < 4; i++) leases.push((await call(i % 2 ? P1 : P2, 'POST', `${H}/entities/${E}/leases`, body(i), tok)).body);
    // one more via sync, raced on both processes with the same (clientId, opId)
    const sid = '00000000-0000-4000-8000-00000000abcd';
    const op = { opId: 's1', entity: 'lease', action: 'create', id: sid, data: { entityId: E, ...body(9) } };
    const sr = await Promise.all([P1, P2, P1, P2].map((p) => call(p, 'POST', `${H}/sync`, { clientId: 'cl', ops: [op] }, tok)));
    for (const r of sr) expect(r.body.results[0]).toEqual(sr[0].body.results[0]);
    expect(sr[0].body.results[0]).toMatchObject({ status: 'applied', entity: { id: sid, version: 1 } });
    const c0 = (await call(P1, 'GET', `${H}/changes?since=0`, undefined, tok)).body.cursor;
    const throughs = ['2026-03-31', '2026-06-30', '2026-12-31', '2026-02-28', '2026-12-31', '2026-09-30'];
    const posts = await Promise.all(Array.from({ length: 16 }, (_, i) =>
      call(i % 2 ? P1 : P2, 'POST', `${H}/entities/${E}/leases/post`, { through: throughs[i % throughs.length] }, tok)));
    expect(posts.every((r) => r.status === 200)).toBe(true);
    const posted = posts.flatMap((r) => r.body.entries);
    // 5 leases × (recognition + 11 rows through 2026-12-31) — each exactly once
    expect(posted.length).toBe(60);
    expect(new Set(posted.map((e: any) => `${e.label}|${e.date}`)).size).toBe(60);
    const nums = (await call(P2, 'GET', `${H}/entities/${E}/entries`, undefined, tok)).body.map((e: any) => e.number).sort((a: number, b: number) => a - b);
    expect(nums).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    const list = (await call(P1, 'GET', `${H}/entities/${E}/leases`, undefined, tok)).body;
    const changesByPost = list.reduce((s: number, l: any) => s + l.version - 1, 0);
    const c1 = (await call(P2, 'GET', `${H}/changes?since=0`, undefined, tok)).body.cursor;
    expect(c1 - c0).toBe(changesByPost);
    for (const l of list) expect(l.postedThrough).toBe('2026-12-31');
    // concurrent modifications of one lease at d_11: all succeed, none lost
    const L = leases[0].id;
    const v0 = list.find((l: any) => l.id === L).version;
    const mods = await Promise.all(Array.from({ length: 8 }, (_, i) =>
      call(i % 2 ? P1 : P2, 'POST', `${H}/entities/${E}/leases/${L}/modify`, { date: '2026-12-31', payment: 9_000 + i, annualRate: '10', termMonths: 14 }, tok)));
    expect(mods.every((r) => r.status === 200)).toBe(true);
    expect(mods.map((r) => r.body.version).sort((a, b) => a - b)).toEqual(Array.from({ length: 8 }, (_, i) => v0 + 1 + i));
    const after = (await call(P1, 'GET', `${H}/entities/${E}/leases/${L}`, undefined, tok)).body;
    expect(after.modifications.length).toBe(8);
    expect(after.version).toBe(v0 + 8);
    expect((await call(P2, 'GET', `${H}/changes?since=0`, undefined, tok)).body.cursor).toBe(c1 + 8);
    // Idempotency-Key raced across processes
    const idem = (p: number) => fetch(`http://127.0.0.1:${p}${H}/entities/${E}/leases`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, 'Idempotency-Key': 'mp-lease-1' }, body: JSON.stringify(body(7)),
    }).then(async (r) => ({ status: r.status, body: await r.json() }));
    const ir = await Promise.all([idem(P1), idem(P2)]);
    expect(ir.map((r) => r.status)).toEqual([201, 201]);
    expect(ir[1].body).toEqual(ir[0].body);
    expect((await call(P1, 'GET', `${H}/entities/${E}/leases`, undefined, tok)).body.filter((l: any) => l.name === 'L7').length).toBe(1);
    expect((await call(P2, 'GET', `${H}/audit/verify`, undefined, tok)).body.ok).toBe(true);
  }, 60000);
});

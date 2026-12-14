import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { client, newUser } from './helpers.js';

const dist = path.resolve(__dirname, '../dist/index.js');
const hasDist = fs.existsSync(dist);
const procs: ChildProcess[] = [];

async function startProc(dataDir: string, port: number): Promise<ChildProcess> {
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', dist], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, RATE_LIMIT: '100000', TEST_CLOCK: '1' },
    stdio: 'ignore',
  });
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

afterAll(() => {
  for (const p of procs) p.kill('SIGKILL');
});

const port = () => 20000 + Math.floor(Math.random() * 20000);

describe.skipIf(!hasDist)('two processes on one DATA_DIR', () => {
  it('keeps seq gap-free, notifies live across processes, survives kill -9', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mp-'));
    const pa = port(), pb = pa + 1;
    await startProc(dir, pa);
    const B = await startProc(dir, pb);
    const baseA = `http://127.0.0.1:${pa}`, baseB = `http://127.0.0.1:${pb}`;
    const ua = await newUser(baseA);
    const ub = client(baseB, ua.token);
    const h = await ua.post('/api/households', { name: 'MP', baseCurrency: 'USD' });
    const H = `/api/households/${h.body.id}`;
    const cat = (await ub.post(`${H}/categories`, { name: 'Food', kind: 'expense' })).body;
    // live on A, change on B
    const ws = new WebSocket(`ws://127.0.0.1:${pa}/api/households/${h.body.id}/live?token=${ua.token}`);
    const msgs: any[] = [];
    await new Promise<void>((res) => (ws.onopen = () => res()));
    ws.onmessage = (e) => msgs.push(JSON.parse(String(e.data)));
    // concurrent writes through both processes
    const acc = (await ua.post(`${H}/accounts`, { name: 'Cash', currency: 'USD' })).body;
    const writes = [];
    for (let i = 0; i < 40; i++) {
      const c = i % 2 ? ua : ub;
      writes.push(c.post(`${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: acc.id, amount: 1, splits: [{ categoryId: cat.id, amount: 1 }], payee: `p${i}` }));
    }
    const res = await Promise.all(writes);
    expect(res.every((r) => r.status === 201)).toBe(true);
    const ch = await ub.get(`${H}/changes?since=0`);
    const seqs = ch.body.changes.map((c: any) => c.seq);
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));
    expect(ch.body.cursor).toBe(42);
    const t0 = Date.now();
    while (!msgs.some((m) => m.type === 'changes' && m.cursor === 42) && Date.now() - t0 < 2000) await new Promise((r) => setTimeout(r, 50));
    expect(msgs.some((m) => m.type === 'changes' && m.cursor === 42)).toBe(true);
    ws.close();
    // idempotency across processes
    const k = { 'Idempotency-Key': 'mp-key' };
    const i1 = await ua.post(`${H}/accounts`, { name: 'Idem', currency: 'USD' }, k);
    const i2 = await ub.post(`${H}/accounts`, { name: 'Idem', currency: 'USD' }, k);
    expect(i2.body.id).toBe(i1.body.id);
    // kill -9 B mid sync batch, then replay
    const ops = Array.from({ length: 300 }, (_, i) => ({
      opId: `op${i}`, entity: 'transaction', action: 'create', id: crypto.randomUUID(),
      data: { type: 'expense', date: '2026-01-02', accountId: acc.id, amount: 1, splits: [{ categoryId: cat.id, amount: 1 }], payee: 'batch' },
    }));
    const pending = ub.post(`${H}/sync`, { clientId: 'killme', ops }).catch(() => null);
    await new Promise((r) => setTimeout(r, 30));
    B.kill('SIGKILL');
    await pending;
    const replay = await ua.post(`${H}/sync`, { clientId: 'killme', ops });
    expect(replay.body.results.every((r: any) => r.status === 'applied')).toBe(true);
    const list = await ua.get(`${H}/transactions?limit=1000`);
    expect(list.body.filter((t: any) => t.payee === 'batch').length).toBe(300);
    expect((await ua.get(`${H}/audit/verify`)).body.ok).toBe(true);
  });
  it('CHANGE4: concurrent lease post/modify across processes — posted once, all modifications kept, seq/number gap-free', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mp-lease-'));
    const pa = port(), pb = pa + 1;
    await startProc(dir, pa);
    await startProc(dir, pb);
    const ua = await newUser(`http://127.0.0.1:${pa}`);
    const ub = client(`http://127.0.0.1:${pb}`, ua.token);
    const h = await ua.post('/api/households', { name: 'MPL', baseCurrency: 'RUB' });
    const H = `/api/households/${h.body.id}`;
    const ent = await ub.post(`${H}/entities`, { name: 'OOO', type: 'llc', taxId: null });
    expect(ent.status, JSON.stringify(ent.body)).toBe(201);
    const E = `${H}/entities/${ent.body.id}`;
    expect((await ua.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);
    for (const [code, name] of [['76.01', 'Аренда'], ['01.01', 'ППА']]) expect((await ub.post(`${E}/chart`, { code, name })).status).toBe(201);
    const terms = { assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', annualRate: '12' };
    const a = (await ua.post(`${E}/leases`, { ...terms, name: 'A', startDate: '2026-01-31', termMonths: 24, payment: 10000 })).body;
    const b = (await ub.post(`${E}/leases`, { ...terms, name: 'B', startDate: '2026-02-15', termMonths: 12, payment: 3000 })).body;
    const c0 = (await ua.get(`${H}/changes?since=0`)).body.cursor as number;
    const a0 = (await ua.get(`${H}/audit`)).body.last as number;

    // concurrent posts through both processes
    const throughs = ['2026-03-31', '2026-05-31', '2026-02-28', '2026-06-30', '2026-04-30', '2026-06-30', '2026-01-31', '2026-05-31'];
    const ps = await Promise.all(throughs.map((t, i) => (i % 2 ? ua : ub).post(`${E}/leases/post`, { through: t })));
    expect(ps.map((p) => p.status)).toEqual(throughs.map(() => 200));
    // A: recognition + rows 1..5 (to 2026-06-30), B: recognition + rows 1..4 (to 2026-06-15)
    const posted = ps.flatMap((p) => p.body.entries);
    expect(posted.length).toBe(6 + 5);
    expect(new Set(posted.map((e: any) => e.label)).size).toBe(posted.length);
    for (const l of [a, b]) {
      const sched = (await ua.get(`${E}/leases/${l.id}/schedule`)).body;
      const ids = sched.rows.map((r: any) => r.entryId).filter((x: any) => x !== null);
      expect(new Set(ids).size).toBe(ids.length);
    }
    // concurrent modifications of A at d_5 through both processes: each gets its own version, all kept
    const v0 = (await ub.get(`${E}/leases/${a.id}`)).body.version as number;
    const pays = [9000, 8000, 7000, 6000, 5000, 4000];
    const ms = await Promise.all(pays.map((p, i) => (i % 2 ? ua : ub).post(`${E}/leases/${a.id}/modify`, { date: '2026-06-30', payment: p, annualRate: '10', termMonths: 24 })));
    expect(ms.map((m) => m.status)).toEqual(pays.map(() => 200));
    expect(ms.map((m) => m.body.version).sort((x, y) => x - y)).toEqual(pays.map((_, i) => v0 + 1 + i));
    const ga = (await ua.get(`${E}/leases/${a.id}`)).body;
    const gb = (await ub.get(`${E}/leases/${b.id}`)).body;
    expect(ga.version).toBe(v0 + pays.length);
    expect(ga.modifications.map((m: any) => m.payment).sort((x: number, y: number) => y - x)).toEqual(pays);
    // seq: one change per lease change, gap-free; one changes row per lease equal to GET
    const lc = (await ua.get(`${H}/audit?after=${a0}&limit=1000`)).body.entries.filter((e: any) => e.entity === 'lease');
    expect(lc.length).toBe(ga.version - 1 + gb.version - 1);
    const ch = (await ub.get(`${H}/changes?since=${c0}`)).body;
    expect(ch.cursor).toBe(c0 + lc.length);
    const rows = ch.changes.filter((x: any) => x.entity === 'lease').map((x: any) => x.data);
    expect(rows.sort((x: any, y: any) => (x.name < y.name ? -1 : 1))).toEqual([ga, gb]);
    // entry numbers gap-free
    const nums = (await ua.get(`${E}/entries`)).body.map((e: any) => e.number).sort((x: number, y: number) => x - y);
    expect(nums).toEqual(nums.map((_: number, i: number) => i + 1));
    // Idempotency-Key across processes
    const k = { 'Idempotency-Key': 'mp-lease' };
    const i1 = await ua.post(`${E}/leases/${a.id}/modify`, { date: '2026-06-30', payment: 3000, annualRate: '10', termMonths: 24 }, k);
    const i2 = await ub.post(`${E}/leases/${a.id}/modify`, { date: '2026-06-30', payment: 3000, annualRate: '10', termMonths: 24 }, k);
    expect(i1.status).toBe(200);
    expect(i2.body).toEqual(i1.body);
    expect((await ua.get(`${E}/leases/${a.id}`)).body.version).toBe(ga.version + 1);
    // sync create replay across processes
    const op = { opId: 'l1', entity: 'lease', action: 'create', id: crypto.randomUUID(), data: { ...terms, entityId: ent.body.id, name: 'S', startDate: '2026-01-31', termMonths: 6, payment: 1000 } };
    const [r1, r2] = await Promise.all([ua.post(`${H}/sync`, { clientId: 'mp', ops: [op] }), ub.post(`${H}/sync`, { clientId: 'mp', ops: [op] })]);
    expect(r1.body.results).toEqual(r2.body.results);
    expect(r1.body.results[0].status).toBe('applied');
    expect((await ua.get(`${E}/leases`)).body).toHaveLength(3);
    expect((await ub.get(`${H}/audit/verify`)).body.ok).toBe(true);
  });
});

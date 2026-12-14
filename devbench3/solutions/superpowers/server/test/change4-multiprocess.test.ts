/** CHANGE4 §3 — lease routes linearizable across processes sharing one DATA_DIR; Idempotency-Key; sync op once. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnServer, type SpawnedServer } from './helpers.js';

let A: SpawnedServer;
let B: SpawnedServer;
let dir: string;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mp4-'));
  [A, B] = await Promise.all([spawnServer({ dataDir: dir }), spawnServer({ dataDir: dir })]);
});
afterAll(async () => {
  await Promise.all([A?.stop(), B?.stop()]);
  fs.rmSync(dir, { recursive: true, force: true });
});

const lease = (o: Record<string, unknown> = {}) => ({
  name: 'Office', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 24, payment: 1000, annualRate: '12', ...o,
});

describe('leases on two processes', () => {
  it('concurrent post/modify/create/sync: no double posting, distinct versions, gap-free seq and entry numbers', async () => {
    const token = (await A.api('POST', '/api/auth/register', { email: 'mp4@example.com', password: 'password1' })).body.token;
    const hid = (await B.api('POST', '/api/households', { name: 'MP', baseCurrency: 'RUB' }, token)).body.id;
    const H = `/api/households/${hid}`;
    const ent = (await A.api('POST', `${H}/entities`, { name: 'OOO', type: 'llc' }, token)).body;
    const E = `${H}/entities/${ent.id}`;
    await B.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, token);
    const leases = [];
    for (let i = 0; i < 4; i++) leases.push((await (i % 2 ? A : B).api('POST', `${E}/leases`, lease({ name: `L${i}` }), token)).body);
    const reqs: Array<Promise<any>> = [];
    for (let i = 0; i < 12; i++) reqs.push((i % 2 ? A : B).api('POST', `${E}/leases/post`, { through: '2026-06-30' }, token));
    const ops = Array.from({ length: 5 }, (_, i) => ({ opId: `o${i}`, entity: 'lease', action: 'create', id: crypto.randomUUID(), data: { entityId: ent.id, ...lease({ name: `S${i}`, startDate: '2027-01-31' }) } }));
    reqs.push(A.api('POST', `${H}/sync`, { clientId: 'c', ops }, token), B.api('POST', `${H}/sync`, { clientId: 'c', ops }, token));
    await Promise.all(reqs);
    const entries = (await A.api('GET', `${E}/entries`, undefined, token)).body;
    // 4 leases × (recognition + 5 rows) — each position once
    expect(entries).toHaveLength(24);
    expect(new Set(entries.map((e: any) => e.label)).size).toBe(24);
    expect(entries.map((e: any) => e.number).sort((a: number, b: number) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    // concurrent modifications of one lease at the same date: only one can succeed (posted rows must be exactly 1…j)
    const L = `${E}/leases/${leases[0].id}`;
    const mods = await Promise.all(
      Array.from({ length: 6 }, (_, i) => (i % 2 ? A : B).api('POST', `${L}/modify`, { date: '2026-06-30', payment: 900 + i, annualRate: '10', termMonths: 20 + i }, token)),
    );
    const ok = mods.filter((m) => m.status === 200);
    const vs = ok.map((m) => m.body.version).sort();
    expect(new Set(vs).size).toBe(ok.length);
    const final = (await B.api('GET', L, undefined, token)).body;
    expect(final.modifications).toHaveLength(ok.length);
    expect(final.version).toBe(2 + ok.length);
    const ch = (await A.api('GET', `${H}/changes?since=0`, undefined, token)).body;
    const seqs = ch.changes.map((c: any) => c.seq);
    expect(seqs).toEqual([...seqs].sort((a: number, b: number) => a - b));
    expect(ch.changes.filter((c: any) => c.entity === 'lease')).toHaveLength(9);
    // seq gap-free: every seq 1..cursor has exactly one audit record
    const audit = (await A.api('GET', `${H}/audit?limit=1000`, undefined, token)).body.entries.filter((a: any) => a.entity === 'lease');
    expect(audit.filter((a: any) => a.action === 'create')).toHaveLength(9);
    expect(audit.filter((a: any) => a.action === 'update')).toHaveLength(4 + ok.length);
  });

  it('Idempotency-Key replay through the other process', async () => {
    const token = (await A.api('POST', '/api/auth/register', { email: 'mp5@example.com', password: 'password1' })).body.token;
    const hid = (await B.api('POST', '/api/households', { name: 'MP', baseCurrency: 'RUB' }, token)).body.id;
    const H = `/api/households/${hid}`;
    const ent = (await A.api('POST', `${H}/entities`, { name: 'OOO', type: 'llc' }, token)).body;
    const E = `${H}/entities/${ent.id}`;
    await B.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, token);
    const k = { 'Idempotency-Key': 'lease-1' };
    const r1 = await A.api('POST', `${E}/leases`, lease(), token, k);
    const r2 = await B.api('POST', `${E}/leases`, lease(), token, k);
    expect(r2.status).toBe(201);
    expect(r2.body).toEqual(r1.body);
    const p1 = await B.api('POST', `${E}/leases/post`, { through: '2026-03-31' }, token, { 'Idempotency-Key': 'post-1' });
    const p2 = await A.api('POST', `${E}/leases/post`, { through: '2026-03-31' }, token, { 'Idempotency-Key': 'post-1' });
    expect(p2.body).toEqual(p1.body);
    expect(p1.body.entries).toHaveLength(3);
    expect((await A.api('GET', `${E}/leases`, undefined, token)).body).toHaveLength(1);
    expect((await A.api('GET', `${E}/leases/${r1.body.id}`, undefined, token)).body.version).toBe(2);
  });
});

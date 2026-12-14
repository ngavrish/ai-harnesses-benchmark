import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newProcId, PROC_DEAD_MS, procAlive } from '../src/procs.js';
import { bankSync } from '../src/modules/bank/index.js';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

function rawUpgrade(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const s = net.connect(ts.port, '127.0.0.1', () => {
      s.write(
        `GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`,
      );
    });
    let buf = '';
    s.on('data', (d) => (buf += d.toString()));
    s.on('close', () => resolve(buf));
    s.on('error', reject);
  });
}

function startTime(pid: number): string {
  const s = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
  return s.slice(s.lastIndexOf(')') + 2).split(' ')[19];
}

function beat(id: string, ageMs: number): void {
  ts.app.db.prepare('INSERT INTO procs(id, heartbeat) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET heartbeat = excluded.heartbeat').run(id, Date.now() - ageMs);
}

async function deadPid(): Promise<number> {
  const c = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => c.once('exit', r));
  return c.pid!;
}

describe('C1: live upgrade never crashes the process', () => {
  it('malformed URL → 400, vanished household → 404, server keeps serving', async () => {
    expect(await rawUpgrade('//[')).toMatch(/^HTTP\/1.1 400/);
    const { token, hid } = await setupHousehold(ts);
    ts.app.db.prepare('DELETE FROM households WHERE id = ?').run(hid); // member row still there (race simulation)
    expect(await rawUpgrade(`/api/households/${hid}/live?token=${token}`)).toMatch(/^HTTP\/1.1 404/);
    expect((await ts.api('GET', '/api/health')).status).toBe(200);
  });
});

describe.runIf(process.platform === 'linux')('I1: process liveness', () => {
  let child: ChildProcess;
  beforeAll(() => {
    child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  });
  afterAll(() => {
    child.kill('SIGKILL');
  });

  it('a live but stalled process (heartbeat 10 s old) is still alive; stale beyond PROC_DEAD_MS is dead', () => {
    const id = `${child.pid}.${startTime(child.pid!)}@${os.hostname()}/a`;
    beat(id, 10000);
    expect(procAlive(ts.app, id)).toBe(true);
    beat(id, PROC_DEAD_MS + 1000);
    expect(procAlive(ts.app, id)).toBe(false);
  });

  it('a killed process is dead at once despite a fresh heartbeat; pid reuse / own pid detected', async () => {
    const pid = await deadPid();
    const dead = `${pid}.1@${os.hostname()}/b`;
    beat(dead, 0);
    expect(procAlive(ts.app, dead)).toBe(false);
    const reused = `${child.pid}.1@${os.hostname()}/c`; // same pid, different start time
    beat(reused, 0);
    expect(procAlive(ts.app, reused)).toBe(false);
    const prevMe = `${process.pid}.${startTime(process.pid)}@${os.hostname()}/old`;
    beat(prevMe, 0);
    expect(procAlive(ts.app, prevMe)).toBe(false);
    expect(procAlive(ts.app, ts.app.procId)).toBe(true);
    expect(ts.app.procId).toMatch(new RegExp(`^${process.pid}\\.\\d+@`));
    expect(newProcId()).not.toBe(ts.app.procId);
  });

  it('other host: heartbeat only', () => {
    const id = `1.1@other-host-xyz/d`;
    beat(id, 10000);
    expect(procAlive(ts.app, id)).toBe(true);
    expect(procAlive(ts.app, 'unknown-legacy-id')).toBe(false);
  });

  it('idempotency key owned by a crashed process is taken over immediately', async () => {
    const { token, H } = await setupHousehold(ts);
    const pid = await deadPid();
    const dead = `${pid}.1@${os.hostname()}/e`;
    beat(dead, 0);
    const body = { name: 'Idem', kind: 'expense' };
    const r1 = await ts.api('POST', `${H}/categories`, body, token, { 'Idempotency-Key': 'k-crash' });
    expect(r1.status).toBe(201);
    ts.app.db.prepare("UPDATE idem SET status = NULL, owner = ? WHERE key = 'k-crash'").run(dead);
    const r3 = await ts.api('POST', `${H}/categories`, body, token, { 'Idempotency-Key': 'k-crash' });
    expect(r3.body?.error?.code).not.toBe('IDEMPOTENCY_IN_PROGRESS');
  });

  it('C2: bank-sync lease of a crashed process does not block a retry', async () => {
    const { hid } = await setupHousehold(ts);
    const pid = await deadPid();
    const dead = `${pid}.1@${os.hostname()}/f`;
    beat(dead, 0);
    ts.app.db.prepare('INSERT INTO leases(name, owner, until) VALUES (?, ?, ?)').run(`bank:${hid}`, `${dead}|tok`, Date.now() + 45000);
    const t0 = Date.now();
    expect(await bankSync(ts.app, hid)).toEqual({ accounts: [] });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(ts.app.db.prepare('SELECT 1 FROM leases WHERE name = ?').get(`bank:${hid}`)).toBeUndefined();
  });
});

describe('I2 sub-issue: failed idempotency store does not wedge the key', () => {
  it('retry after a failed result save re-executes instead of 409 IN_PROGRESS', async () => {
    const { token, H } = await setupHousehold(ts);
    const db = ts.app.db;
    db.exec("CREATE TRIGGER idem_fail BEFORE UPDATE OF status ON idem WHEN NEW.status IS NOT NULL BEGIN SELECT RAISE(ABORT, 'boom'); END");
    const err = console.error;
    console.error = () => {};
    try {
      const r1 = await ts.api('POST', `${H}/categories`, { name: 'W', kind: 'expense' }, token, { 'Idempotency-Key': 'k-wedge' });
      expect(r1.status).toBe(201);
    } finally {
      console.error = err;
      db.exec('DROP TRIGGER idem_fail');
    }
    const r2 = await ts.api('POST', `${H}/categories`, { name: 'W', kind: 'expense' }, token, { 'Idempotency-Key': 'k-wedge' });
    expect(r2.body?.error?.code).not.toBe('IDEMPOTENCY_IN_PROGRESS');
  });
});

describe('minor fixes', () => {
  it('M6: auth body capped at 64 KB', async () => {
    // oversize bodies are rejected while streaming (400 or connection reset), never buffered/parsed
    const st = await ts
      .api('POST', '/api/auth/login', { email: 'a@b.cd', password: 'x'.repeat(100 * 1024) })
      .then((r) => r.status, () => 'reset');
    expect([400, 'reset']).toContain(st);
    expect((await ts.api('POST', '/api/auth/login', { email: 'a@b.cd', password: 'x'.repeat(1000) })).status).toBe(401);
  });

  it('M1/M8: unknown email and wrong password both 401; limiter still applies', async () => {
    const t = await startTestServer();
    try {
      const { user } = await t.register();
      expect((await t.api('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'whatever1' })).status).toBe(401);
      const rs = await Promise.all(Array.from({ length: 25 }, () => t.api('POST', '/api/auth/login', { email: user.email, password: 'wrongpass1' })));
      expect(rs.filter((r) => r.status === 401).length).toBe(20);
      expect(rs.filter((r) => r.status === 429).length).toBe(5);
      expect((await t.api('POST', '/api/auth/login', { email: user.email, password: 'password123' })).status).toBe(429);
    } finally {
      await t.close();
    }
  });
});

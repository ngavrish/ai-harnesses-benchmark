import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { T } from './test/harness.js';
import { until } from './test/mock.js';
import { compileRegex, regexTest } from './regex.js';
import { localToUtc, utcToLocal, isoWeek, irr, Q, divRound, addMonthsClamp } from './util.js';

const t = new T();
beforeAll(() => t.start({ RATE_LIMIT: '1000' }));
afterAll(() => t.stop());

describe('platform', () => {
  it('idempotency keys', async () => {
    const h = await t.hh();
    const hd = { 'Idempotency-Key': 'k-1' };
    const a = await h.post('/accounts', { name: 'Cash', currency: 'USD' }, hd);
    const b = await h.post('/accounts', { currency: 'USD', name: 'Cash' }, hd);
    expect(b.status).toBe(201);
    expect(b.body.id).toBe(a.body.id);
    expect(b.headers.get('idempotent-replayed')).toBe('true');
    expect((await h.post('/accounts', { name: 'Other', currency: 'USD' }, hd)).body.error.code).toBe('IDEMPOTENCY_MISMATCH');
    const e1 = await h.post('/accounts', { name: 'Cash', currency: 'USD' }, { 'Idempotency-Key': 'k-2' });
    expect(e1.status).toBe(409);
    const e2 = await h.post('/accounts', { name: 'Cash', currency: 'USD' }, { 'Idempotency-Key': 'k-2' });
    expect(e2.headers.get('idempotent-replayed')).toBe('true');
    expect((await h.post('/accounts', {}, { 'Idempotency-Key': '' })).status).toBe(400);
    expect((await h.get('/accounts')).body).toHaveLength(1);
  });

  it('rate limit', async () => {
    const t2 = await new T().start({ RATE_LIMIT: '5' });
    const u = await t2.user();
    const rs = [];
    for (let i = 0; i < 7; i++) rs.push(await t2.req('GET', '/api/me', undefined, u.token));
    expect(rs.slice(0, 5).every((r) => r.status === 200)).toBe(true);
    expect(rs[5].status).toBe(429);
    expect(Number(rs[5].headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(rs[5].body.error.retryAfter).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 20; i++) await t2.req('POST', '/api/auth/login', { email: u.email, password: 'nope-nope' });
    expect((await t2.req('POST', '/api/auth/login', { email: u.email, password: 'password1' })).status).toBe(429);
    await t2.stop();
  });

  it('etag, if-match and cursors', async () => {
    const h = await t.hh();
    const a = await h.account('Cash');
    const one = await h.get(`/accounts/${a.id}`);
    const et = one.headers.get('etag')!;
    expect((await h.get(`/accounts/${a.id}`, { 'If-None-Match': et })).status).toBe(304);
    expect((await h.patch(`/accounts/${a.id}`, { name: 'X' }, { 'If-Match': '"nope"' })).status).toBe(412);
    expect((await h.patch(`/accounts/${a.id}`, { name: 'X' }, { 'If-Match': et })).status).toBe(200);
    const cat = await h.category('Food');
    for (let i = 0; i < 25; i++) await h.tx(a.id, cat.id, 100 + i, `2026-01-${String((i % 20) + 1).padStart(2, '0')}`);
    const seen: string[] = [];
    let cursor: string | null = null;
    let page = 0;
    do {
      const r = await h.get(`/transactions?limit=10${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
      seen.push(...r.body.map((x: any) => x.id));
      cursor = r.headers.get('x-next-cursor');
      if (page++ === 0) await h.tx(a.id, cat.id, 1, '2026-01-30');
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThanOrEqual(25);
    expect((await h.get('/transactions?cursor=abc')).status).toBe(400);
    expect((await h.get('/transactions?cursor=a&offset=1')).status).toBe(400);
  });

  it('timezone, scheduler and test clock', async () => {
    const h = await t.hh();
    expect((await h.patch('', { timezone: 'Mars/Base' })).status).toBe(400);
    expect((await h.patch('', { timezone: 'Europe/Belgrade' })).body.timezone).toBe('Europe/Belgrade');
    const a = await h.account('Cash');
    const c = await h.category('Gym');
    const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    await t.req('PUT', '/api/__test/clock', { now: `${day(1)}T12:00:00Z` });
    await h.post('/recurring', { template: { type: 'expense', accountId: a.id, amount: 100, splits: [{ categoryId: c.id, amount: 100 }], payee: 'G' }, startDate: day(-1), frequency: 'daily' });
    await h.patch('', { autoRecurring: true });
    await until(async () => (await h.get('/transactions')).body.length === 3);
    await t.req('PUT', '/api/__test/clock', { now: `${day(2)}T23:30:00Z` });
    await until(async () => (await h.get('/transactions')).body.length === 5);
    const audit = await h.get('/audit?limit=1000');
    expect(audit.body.entries.some((e: any) => e.source === 'scheduler' && e.actor === 'system')).toBe(true);
    expect((await t.req('DELETE', '/api/__test/clock')).status).toBe(204);
  });

  it('live notifications and member removal', async () => {
    const h = await t.hh();
    h.setPlan('plus');
    const m = await h.member('editor');
    const ws = new WebSocket(`${t.base.replace('http', 'ws')}/api/households/${h.hid}/live?token=${m.token}`);
    const msgs: any[] = [];
    ws.on('message', (x) => msgs.push(JSON.parse(String(x))));
    const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)));
    await new Promise((r) => ws.on('open', r));
    await h.account('Cash');
    await until(() => msgs.find((x) => x.type === 'changes' && x.cursor === 1));
    await h.del(`/members/${m.id}`);
    expect(await closed).toBe(4404);
    const bad = new WebSocket(`${t.base.replace('http', 'ws')}/api/households/${h.hid}/live?token=bad`);
    await new Promise((r) => bad.on('error', r));
  });
});

describe('multi-process and crash safety', () => {
  const procs: ChildProcess[] = [];
  const startProc = async (dir: string, port: number) => {
    const p = spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'src/main.ts'], { env: { ...process.env, DATA_DIR: dir, PORT: String(port), TEST_CLOCK: '1' }, stdio: 'ignore' });
    procs.push(p);
    await until(async () => (await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => null))?.ok, 15000);
    return p;
  };
  afterAll(() => procs.forEach((p) => p.kill('SIGKILL')));

  it('two processes share one DATA_DIR; survives kill -9', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fbmp-'));
    const p1 = 18901 + Math.floor(Math.random() * 500), p2 = p1 + 600;
    const a = await startProc(dir, p1);
    await startProc(dir, p2);
    const call = async (port: number, method: string, path: string, body?: unknown, token?: string) => {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: r.status === 204 ? null : await r.json() };
    };
    const reg = await call(p1, 'POST', '/api/auth/register', { email: 'mp@x.io', password: 'password1' });
    const tok = reg.body.token;
    const hh = await call(p2, 'POST', '/api/households', { name: 'H', baseCurrency: 'USD' }, tok);
    const H = `/api/households/${hh.body.id}`;
    const ws = new WebSocket(`ws://127.0.0.1:${p1}${H}/live?token=${tok}`);
    const msgs: any[] = [];
    ws.on('message', (x) => msgs.push(JSON.parse(String(x))));
    await new Promise((r) => ws.on('open', r));
    const cat = await call(p2, 'POST', H + '/categories', { name: 'Food', kind: 'expense' }, tok);
    const acc = await call(p1, 'POST', H + '/accounts', { name: 'Cash', currency: 'USD' }, tok);
    await Promise.all(Array.from({ length: 30 }, (_, i) => call(i % 2 ? p1 : p2, 'POST', H + '/transactions', { type: 'expense', date: '2026-01-01', accountId: acc.body.id, amount: 100, splits: [{ categoryId: cat.body.id, amount: 100 }], payee: 'x' }, tok)));
    const ch = await call(p2, 'GET', H + '/changes?since=0', undefined, tok);
    expect(ch.body.cursor).toBe(32);
    expect(new Set(ch.body.changes.map((c: any) => c.seq)).size).toBe(32);
    await until(() => msgs.find((m) => m.cursor === 32));
    ws.close();
    a.kill('SIGKILL');
    const sync = await call(p2, 'POST', H + '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'category', action: 'create', id: crypto.randomUUID(), data: { name: 'Fun', kind: 'expense' } }] }, tok);
    expect(sync.body.results[0].status).toBe('applied');
    await startProc(dir, p1);
    const bal = await call(p1, 'GET', H + `/accounts/${acc.body.id}`, undefined, tok);
    expect(bal.body.balance).toBe(-3000);
    const again = await call(p1, 'POST', H + '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'category', action: 'create', id: crypto.randomUUID(), data: { name: 'Fun', kind: 'expense' } }] }, tok);
    expect(again.body.results[0]).toEqual(sync.body.results[0]);
    procs.forEach((p) => p.kill('SIGKILL'));
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('utilities', () => {
  it('regex subset is linear and validated', () => {
    const re = compileRegex('(a+)+$');
    const t0 = Date.now();
    expect(regexTest(re, 'a'.repeat(99) + 'b')).toBe(false);
    expect(regexTest(compileRegex('(a|aa)*b'), 'a'.repeat(100))).toBe(false);
    expect(Date.now() - t0).toBeLessThan(500);
    expect(regexTest(compileRegex('^amz\\d{2,3}[^x]$'), 'AMZ123y')).toBe(true);
    expect(regexTest(compileRegex('(?:foo|bar)\\s+baz'), 'xx BAR  baz')).toBe(true);
    for (const bad of ['a**', '(?=a)', '\\1', 'a{2,1}', 'a{101}', '(a', 'a+?', '[a']) expect(() => compileRegex(bad)).toThrow();
  });
  it('time zones, weeks, rationals, irr', () => {
    expect(new Date(localToUtc('2026-03-29T02:30', 'Europe/Paris')).toISOString()).toBe('2026-03-29T01:30:00.000Z');
    expect(new Date(localToUtc('2026-10-25T02:30', 'Europe/Paris')).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(utcToLocal(Date.parse('2026-06-01T10:00:00Z'), 'Europe/Moscow')).toBe('2026-06-01T13:00');
    expect(isoWeek('2026-01-01')).toBe('2026-W01');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
    expect(new Q(1, 3).toFixed(4)).toBe('0.3333');
    expect(divRound(-5n, 10n)).toBe(-1n);
    expect(addMonthsClamp('2026-01-31', 1)).toBe('2026-02-28');
    expect(irr([{ t: 0, a: -100 }, { t: 365, a: 110 }])).toBe('0.1000');
    expect(irr([{ t: 0, a: 100 }])).toBeNull();
  });
});

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer, perfMs } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

// ---------- mock OpenLedger ----------
type Ev = { kind: 'added' | 'modified' | 'removed'; op: any };
type Fail = { status?: number; body?: unknown; headers?: Record<string, string>; destroy?: boolean };

class MockLedger {
  server!: http.Server;
  url = '';
  links = new Map<string, { linkId: string; accounts: Array<{ id: string; name: string; currency: string }> }>();
  used = new Set<string>();
  journal = new Map<string, Ev[]>();
  fails: Fail[] = [];
  resetCursors = new Set<string>();
  requests: string[] = [];
  auth: string[] = [];
  delayMs = 0;

  async start(): Promise<void> {
    this.server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', async () => {
        this.requests.push(`${req.method} ${req.url}`);
        this.auth.push(String(req.headers.authorization));
        if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
        const f = this.fails.shift();
        if (f) {
          if (f.destroy) {
            req.socket.destroy();
            return;
          }
          res.writeHead(f.status ?? 500, { 'Content-Type': 'application/json', ...(f.headers ?? {}) });
          res.end(JSON.stringify(f.body ?? { error: 'boom' }));
          return;
        }
        const send = (st: number, b: unknown) => {
          res.writeHead(st, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(b));
        };
        const u = new URL(req.url!, 'http://x');
        if (req.method === 'POST' && u.pathname === '/v1/links') {
          const { publicToken } = JSON.parse(body || '{}');
          const l = this.links.get(publicToken);
          if (!l || this.used.has(publicToken)) return send(400, { error: 'INVALID_TOKEN' });
          this.used.add(publicToken);
          return send(200, l);
        }
        const m = /^\/v1\/links\/([^/]+)\/transactions$/.exec(u.pathname);
        if (req.method === 'GET' && m) {
          const ev = this.journal.get(decodeURIComponent(m[1])) ?? [];
          const cursor = u.searchParams.get('cursor');
          if (cursor && this.resetCursors.has(cursor)) {
            this.resetCursors.delete(cursor);
            return send(400, { error: 'CURSOR_RESET' });
          }
          const count = Number(u.searchParams.get('count') ?? 100);
          const start = cursor ? Number(cursor.slice(2)) : 0;
          const slice = ev.slice(start, start + count);
          const end = start + slice.length;
          return send(200, {
            added: slice.filter((e) => e.kind === 'added').map((e) => e.op),
            modified: slice.filter((e) => e.kind === 'modified').map((e) => e.op),
            removed: slice.filter((e) => e.kind === 'removed').map((e) => ({ id: e.op.id })),
            nextCursor: `c-${end}`,
            hasMore: end < ev.length,
          });
        }
        send(404, { error: 'NOT_FOUND' });
      });
    });
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  push(linkId: string, kind: Ev['kind'], op: any): void {
    const a = this.journal.get(linkId) ?? [];
    a.push({ kind, op });
    this.journal.set(linkId, a);
  }
  close(): Promise<void> {
    return new Promise((r) => this.server.close(() => r()));
  }
}

let ts: TestServer;
const ol = new MockLedger();
let tokenN = 0;

beforeAll(async () => {
  await ol.start();
  ts = await startTestServer({ TEST_CLOCK: '1', OPENLEDGER_URL: ol.url, OPENLEDGER_KEY: 'k-secret' });
});
afterAll(async () => {
  await ts.close();
  await ol.close();
});

async function linked(currency = 'USD') {
  const h = await setupHousehold(ts);
  setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown, tok = h.token) => ts.api(m, h.H + p, b, tok);
  const acc = await h.acc('Checking', currency);
  const n = ++tokenN;
  const linkId = `link-${n}`;
  const bacc = `bacc-${n}`;
  ol.links.set(`tok-${n}`, { linkId, accounts: [{ id: bacc, name: 'Chk', currency }, { id: `${bacc}-x`, name: 'Other', currency: 'XXX' }] });
  const r = await api('POST', `/accounts/${acc.id}/bank-link`, { publicToken: `tok-${n}`, bankAccountId: bacc });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const op = (id: string, amount: string, date: string, name = 'Shop', extra: Record<string, unknown> = {}) => ({
    id, accountId: bacc, amount, date, name, pending: false, pendingId: null, ...extra,
  });
  const sync = () => api('POST', '/bank/sync');
  const txns = async () => (await api('GET', '/transactions')).body as any[];
  return { ...h, api, acc, linkId, bacc, op, sync, txns };
}

describe('bank links', () => {
  it('link / get / unlink, errors, plan limit', async () => {
    const h = await setupHousehold(ts);
    const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
    const a = await h.acc('A');
    const b = await h.acc('B');
    const eur = await h.acc('E', 'EUR');
    ol.links.set('t-a', { linkId: 'L-a', accounts: [{ id: 'ba-1', name: 'x', currency: 'USD' }, { id: 'ba-2', name: 'y', currency: 'USD' }] });
    ol.links.set('t-b', { linkId: 'L-b', accounts: [{ id: 'ba-1', name: 'x', currency: 'USD' }, { id: 'ba-3', name: 'z', currency: 'USD' }] });
    ol.links.set('t-e', { linkId: 'L-e', accounts: [{ id: 'ba-e', name: 'x', currency: 'USD' }] });
    expect((await api('POST', `/accounts/${a.id}/bank-link`, { publicToken: 'nope', bankAccountId: 'ba-1' })).body.error.code).toBe('BANK_ERROR');
    expect((await api('POST', `/accounts/${a.id}/bank-link`, { publicToken: 'nope', bankAccountId: 'ba-1' })).status).toBe(400);
    expect((await api('POST', `/accounts/${a.id}/bank-link`, { bankAccountId: 'ba-1' })).status).toBe(400);
    expect((await api('POST', `/accounts/nope/bank-link`, { publicToken: 't-a', bankAccountId: 'ba-1' })).status).toBe(404);
    const e = await api('POST', `/accounts/${eur.id}/bank-link`, { publicToken: 't-e', bankAccountId: 'ba-e' });
    expect(e.status).toBe(400);
    expect(e.body.error.code).toBe('VALIDATION');
    const r = await api('POST', `/accounts/${a.id}/bank-link`, { publicToken: 't-a', bankAccountId: 'ba-1' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ accountId: a.id, linkId: 'L-a', bankAccountId: 'ba-1', status: 'linked' });
    expect((await api('POST', `/accounts/${a.id}/bank-link`, { publicToken: 't-b', bankAccountId: 'ba-3' })).body.error.code).toBe('ALREADY_LINKED');
    expect((await api('POST', `/accounts/${b.id}/bank-link`, { publicToken: 't-b', bankAccountId: 'ba-1' })).status).toBe(409);
    // free plan: max 1 link
    const lim = await api('POST', `/accounts/${b.id}/bank-link`, { publicToken: 't-b', bankAccountId: 'ba-3' });
    expect(lim.status).toBe(402);
    expect(lim.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'bankLinks' });
    const g = await api('GET', `/accounts/${a.id}/bank-link`);
    expect(g.body).toEqual({ accountId: a.id, linkId: 'L-a', bankAccountId: 'ba-1', status: 'linked', lastSyncAt: null, cursorSet: false });
    expect((await api('DELETE', `/accounts/${a.id}/bank-link`)).status).toBe(204);
    expect((await api('GET', `/accounts/${a.id}/bank-link`)).status).toBe(404);
    expect((await api('DELETE', `/accounts/${a.id}/bank-link`)).status).toBe(404);
  });
});

describe('bank sync', () => {
  it('creates, matches, pending replacement, modified with user protection, removed; idempotent re-sync', async () => {
    const s = await linked();
    const food = await s.cat('Food');
    await s.api('POST', '/rules', { name: 'r', priority: 0, conditions: [{ field: 'payee', op: 'contains', value: 'grocer' }], actions: [{ type: 'setCategory', categoryId: food.id }] });
    // manual txn to be matched (2 days apart)
    const manual = await s.api('POST', '/transactions', {
      type: 'expense', date: '2026-03-08', accountId: s.acc.id, amount: 4200, payee: 'Manual', splits: [{ categoryId: food.id, amount: 4200 }],
    });
    ol.push(s.linkId, 'added', s.op('op1', '12.50', '2026-03-01', 'Big Grocer'));
    ol.push(s.linkId, 'added', s.op('op2', '-1000.00', '2026-03-02', 'Employer ' + 'x'.repeat(120)));
    ol.push(s.linkId, 'added', s.op('op3', '42.00', '2026-03-10', 'Card'));
    ol.push(s.linkId, 'added', s.op('p1', '5.00', '2026-03-03', 'Cafe', { pending: true }));
    ol.push(s.linkId, 'added', s.op('p2', '7.00', '2026-03-03', 'Bar', { pending: true }));
    ol.push(s.linkId, 'added', { ...s.op('zz', '1.00', '2026-03-03'), accountId: 'other-bank-acc' });
    ol.push(s.linkId, 'added', s.op('op1', '12.50', '2026-03-01', 'Big Grocer')); // duplicate
    const r1 = await s.sync();
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    expect(r1.body).toEqual({ accounts: [{ accountId: s.acc.id, added: 4, updated: 0, removed: 0, matched: 1 }] });
    let list = await s.txns();
    expect(list.length).toBe(5);
    const byBank = (id: string) => list.find((t) => t.bankId === id);
    expect(byBank('op1')).toMatchObject({ type: 'expense', amount: 1250, payee: 'Big Grocer', note: '', pending: false, splits: [{ categoryId: food.id, amount: 1250 }] });
    const cats = (await s.api('GET', '/categories')).body;
    const unc = cats.filter((c: any) => c.name === 'Uncategorized');
    expect(unc.map((c: any) => c.kind).sort()).toEqual(['expense', 'income']);
    expect(byBank('op2')).toMatchObject({ type: 'income', amount: 100000 });
    expect(byBank('op2').payee.length).toBe(100);
    expect(byBank('op3')).toMatchObject({ id: manual.body.id, payee: 'Manual', version: 2 });
    expect(byBank('p1')).toMatchObject({ pending: true });
    const g = await s.api('GET', `/accounts/${s.acc.id}/bank-link`);
    expect(g.body.cursorSet).toBe(true);
    expect(typeof g.body.lastSyncAt).toBe('string');

    // re-sync with nothing new → no changes
    const seqBefore = (await s.api('GET', '/changes?since=0')).body.cursor;
    const r2 = await s.sync();
    expect(r2.body.accounts[0]).toMatchObject({ added: 0, updated: 0, removed: 0, matched: 0 });
    expect((await s.api('GET', '/changes?since=0')).body.cursor).toBe(seqBefore);

    // user edits payee of op1; bank modifies amount+payee+date → payee protected
    const t1 = byBank('op1');
    await s.api('PATCH', `/transactions/${t1.id}`, { payee: 'My grocer' });
    ol.push(s.linkId, 'modified', s.op('op1', '13.00', '2026-03-02', 'BIG GROCER LTD'));
    // pending p1 posted as op4 (p1 removed)
    ol.push(s.linkId, 'added', s.op('op4', '5.50', '2026-03-04', 'Cafe Posted', { pendingId: 'p1' }));
    ol.push(s.linkId, 'removed', { id: 'p1' });
    // p2 removed while pending → deleted ; op2 removed while posted → tagged
    ol.push(s.linkId, 'removed', { id: 'p2' });
    ol.push(s.linkId, 'removed', { id: 'op2' });
    // modified for an unseen op → treated as added
    ol.push(s.linkId, 'modified', s.op('op5', '3.00', '2026-03-05', 'New'));
    const r3 = await s.sync();
    expect(r3.body.accounts[0]).toEqual({ accountId: s.acc.id, added: 1, updated: 2, removed: 2, matched: 0 });
    list = await s.txns();
    expect(byBank('op1')).toMatchObject({ payee: 'My grocer', amount: 1300, date: '2026-03-02', splits: [{ categoryId: food.id, amount: 1300 }] });
    expect(byBank('p1')).toBeUndefined();
    expect(byBank('op4')).toMatchObject({ pending: false, amount: 550, payee: 'Cafe Posted', date: '2026-03-04' });
    expect(byBank('p2')).toBeUndefined();
    expect(byBank('op2').tags).toEqual(['bank-removed']);
    expect(byBank('op5')).toBeTruthy();
    expect(list.length).toBe(5);
    // audit source bank
    const audit = (await s.api('GET', '/audit?limit=1000')).body.entries;
    expect(audit.some((e: any) => e.source === 'bank')).toBe(true);
    expect(ol.auth.every((a) => a === 'Bearer k-secret')).toBe(true);
  });

  it('retries 429 (Retry-After), 5xx, dropped connections; 502 after 5 failures; CURSOR_RESET without duplicates', async () => {
    const s = await linked();
    for (let i = 0; i < 150; i++) ol.push(s.linkId, 'added', s.op(`r${i}`, `${i + 1}.00`, '2026-04-01'));
    ol.fails.push({ status: 429, headers: { 'Retry-After': '1' } }, { status: 503 }, { destroy: true }, { status: 500 });
    const t0 = Date.now();
    const r = await s.sync();
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
    expect(r.body.accounts[0].added).toBe(150);
    // cursor reset: next request with current cursor → restart from scratch; no dups
    ol.push(s.linkId, 'added', s.op('r-new', '9.99', '2026-04-02'));
    ol.resetCursors.add('c-150');
    const r2 = await s.sync();
    expect(r2.status).toBe(200);
    expect(r2.body.accounts[0].added).toBe(1);
    expect((await s.txns()).length).toBe(151);
    // five 5xx in a row → 502 BANK_ERROR
    ol.fails.push({ status: 500 }, { status: 500 }, { status: 502 }, { status: 500 }, { status: 500 });
    const bad = await s.sync();
    expect(bad.status).toBe(502);
    expect(bad.body.error.code).toBe('BANK_ERROR');
    ol.fails.length = 0;
  });

  it('parallel syncs do not duplicate; restricted member forbidden; viewer forbidden', async () => {
    const s = await linked();
    for (let i = 0; i < 300; i++) ol.push(s.linkId, 'added', s.op(`c${i}`, '1.00', '2026-05-01'));
    ol.delayMs = 5;
    const [a, b] = await Promise.all([s.sync(), s.sync()]);
    ol.delayMs = 0;
    expect([a.status, b.status].every((x) => x === 200 || x === 409)).toBe(true);
    const total = [a, b].filter((x) => x.status === 200).reduce((n, x) => n + x.body.accounts[0].added, 0);
    expect(total).toBe(300);
    expect((await s.txns()).length).toBe(300);
    const other = await ts.register();
    await s.api('POST', '/members', { email: other.user.email, role: 'editor' });
    await s.api('PUT', `/members/${other.user.id}/access`, { accounts: [s.acc.id] });
    expect((await s.api('POST', '/bank/sync', undefined, other.token)).status).toBe(403);
    const v = await ts.register();
    await s.api('POST', '/members', { email: v.user.email, role: 'viewer' });
    expect((await s.api('POST', '/bank/sync', undefined, v.token)).status).toBe(403);
  });

  it('closed period: new ops not created, cursor advances', async () => {
    const s = await linked();
    const cl = await s.api('PUT', '/period', { closedThrough: '2025-12' });
    expect(cl.status, JSON.stringify(cl.body)).toBe(200);
    ol.push(s.linkId, 'added', s.op('old', '1.00', '2025-11-01'));
    ol.push(s.linkId, 'added', s.op('new', '2.00', '2026-01-02'));
    const r = await s.sync();
    expect(r.status).toBe(200);
    expect(r.body.accounts[0].added).toBe(1);
    expect((await s.txns()).map((t) => t.bankId)).toEqual(['new']);
  });

  it('perf: 5000 operations < 10 s', async () => {
    const s = await linked();
    for (let i = 0; i < 5000; i++) ol.push(s.linkId, 'added', s.op(`p${i}`, `${(i % 500) + 1}.${String(i % 100).padStart(2, '0')}`, `2026-0${(i % 9) + 1}-1${i % 10}`, `Payee ${i % 50}`));
    const t0 = performance.now();
    const r = await s.sync();
    const ms = performance.now() - t0;
    console.log('bank 5000 ops', Math.round(ms), 'ms');
    expect(r.status).toBe(200);
    expect(r.body.accounts[0].added).toBe(5000);
    expect(ms).toBeLessThan(perfMs(10000));
  }, 60000);
});

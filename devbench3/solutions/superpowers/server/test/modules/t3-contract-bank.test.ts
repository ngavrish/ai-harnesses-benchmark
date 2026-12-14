import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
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

describe('t3 contract bank', () => {
  it('same bank account id linkable in different households; ALREADY_LINKED only within a household', async () => {
    const h1 = await setupHousehold(ts);
    const h2 = await setupHousehold(ts);
    const a1 = await h1.acc('A');
    const a2 = await h2.acc('A');
    ol.links.set('sx-1', { linkId: 'LS-1', accounts: [{ id: 'shared-bacc', name: 'x', currency: 'USD' }] });
    ol.links.set('sx-2', { linkId: 'LS-2', accounts: [{ id: 'shared-bacc', name: 'x', currency: 'USD' }] });
    const r1 = await ts.api('POST', `${h1.H}/accounts/${a1.id}/bank-link`, { publicToken: 'sx-1', bankAccountId: 'shared-bacc' }, h1.token);
    expect(r1.status).toBe(200);
    const r2 = await ts.api('POST', `${h2.H}/accounts/${a2.id}/bank-link`, { publicToken: 'sx-2', bankAccountId: 'shared-bacc' }, h2.token);
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
  });

  it('replayed added after cursor reset does not change a matched transaction version', async () => {
    const s = await linked();
    const food = await s.cat('Food');
    const m = await s.api('POST', '/transactions', { type: 'expense', date: '2026-03-05', accountId: s.acc.id, amount: 1000, payee: 'Mine', splits: [{ categoryId: food.id, amount: 1000 }] });
    // two candidates: nearest wins; ties → earliest created
    const far = await s.api('POST', '/transactions', { type: 'expense', date: '2026-03-01', accountId: s.acc.id, amount: 2000, payee: 'Far', splits: [{ categoryId: food.id, amount: 2000 }] });
    const t1 = await s.api('POST', '/transactions', { type: 'expense', date: '2026-03-04', accountId: s.acc.id, amount: 2000, payee: 'Tie1', splits: [{ categoryId: food.id, amount: 2000 }] });
    const t2 = await s.api('POST', '/transactions', { type: 'expense', date: '2026-03-06', accountId: s.acc.id, amount: 2000, payee: 'Tie2', splits: [{ categoryId: food.id, amount: 2000 }] });
    ol.push(s.linkId, 'added', s.op('m1', '10.00', '2026-03-07', 'Bank name'));
    ol.push(s.linkId, 'added', s.op('m2', '20.00', '2026-03-05', 'Bank 2'));
    const r = await s.sync();
    expect(r.body.accounts[0]).toMatchObject({ added: 0, matched: 2 });
    let list = await s.txns();
    expect(list.find((t) => t.bankId === 'm1')).toMatchObject({ id: m.body.id, payee: 'Mine', date: '2026-03-05', version: 2 });
    expect(list.find((t) => t.bankId === 'm2')?.id).toBe(t1.body.id);
    expect(far.body && t2.body).toBeTruthy();
    ol.resetCursors.add('c-2');
    ol.push(s.linkId, 'added', s.op('m3', '1.00', '2026-03-09', 'x'));
    const r2 = await s.sync();
    expect(r2.status).toBe(200);
    expect(r2.body.accounts[0]).toMatchObject({ added: 1, updated: 0, matched: 0 });
    list = await s.txns();
    expect(list.find((t) => t.bankId === 'm1')).toMatchObject({ payee: 'Mine', date: '2026-03-05', version: 2 });
  });

  it('sign change ignored; existing uncategorized reused; rules always on bank; removed counts', async () => {
    const s = await linked();
    const unc = await s.cat('uncategorized');
    const fun = await s.cat('Fun');
    await s.api('POST', '/rules', { name: 'r', priority: 1, conditions: [{ field: 'payee', op: 'contains', value: 'cinema' }], actions: [{ type: 'setCategory', categoryId: fun.id }, { type: 'addTag', tag: 'Movies' }] });
    ol.push(s.linkId, 'added', s.op('s1', '10.00', '2026-02-01', 'Shop'));
    ol.push(s.linkId, 'added', s.op('s2', '5.00', '2026-02-01', 'The Cinema'));
    ol.push(s.linkId, 'modified', s.op('s1', '-10.00', '2026-02-01', 'Shop'));
    const r = await s.sync();
    expect(r.body.accounts[0]).toMatchObject({ added: 2, updated: 0 });
    const list = await s.txns();
    expect(list.find((t) => t.bankId === 's1')).toMatchObject({ type: 'expense', amount: 1000, version: 1, splits: [{ categoryId: unc.id, amount: 1000 }] });
    expect(list.find((t) => t.bankId === 's2')).toMatchObject({ tags: ['movies'], splits: [{ categoryId: fun.id, amount: 500 }] });
    const cats = (await s.api('GET', '/categories')).body;
    expect(cats.filter((c: any) => c.name.toLowerCase() === 'uncategorized').length).toBe(1);
  });

  it('pending in closed range → PENDING_TRANSACTIONS; modified/removed in closed range ignored', async () => {
    const s = await linked();
    ol.push(s.linkId, 'added', s.op('pp', '1.00', '2025-11-03', 'P', { pending: true }));
    ol.push(s.linkId, 'added', s.op('qq', '2.00', '2025-11-03', 'Q'));
    await s.sync();
    const c = await s.api('PUT', '/period', { closedThrough: '2025-11' });
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe('PENDING_TRANSACTIONS');
    ol.push(s.linkId, 'removed', { id: 'pp' });
    await s.sync();
    expect((await s.api('PUT', '/period', { closedThrough: '2025-11' })).status).toBe(200);
    ol.push(s.linkId, 'modified', s.op('qq', '3.00', '2025-11-04', 'Q2'));
    ol.push(s.linkId, 'removed', { id: 'qq' });
    const r = await s.sync();
    expect(r.status).toBe(200);
    expect(r.body.accounts[0]).toMatchObject({ added: 0, updated: 0, removed: 0 });
    const t = (await s.txns()).find((x) => x.bankId === 'qq');
    expect(t).toMatchObject({ amount: 200, payee: 'Q', tags: [], version: 1 });
  });

  it('restricted member: link on invisible account → 404; bank fields ignored from client', async () => {
    const s = await linked();
    const b = (await s.api('POST', '/accounts', { name: 'B', currency: 'USD', openingBalance: 0 })).body;
    const other = await ts.register();
    await s.api('POST', '/members', { email: other.user.email, role: 'editor' });
    await s.api('PUT', `/members/${other.user.id}/access`, { accounts: [s.acc.id] });
    ol.links.set('rx', { linkId: 'LR', accounts: [{ id: 'rb', name: 'x', currency: 'USD' }] });
    const r = await s.api('POST', `/accounts/${b.id}/bank-link`, { publicToken: 'rx', bankAccountId: 'rb' }, other.token);
    expect(r.status).toBe(404);
    expect((await s.api('GET', `/accounts/${b.id}/bank-link`, undefined, other.token)).status).toBe(404);
    const cat = await s.cat('C');
    const t = await s.api('POST', '/transactions', { type: 'expense', date: '2026-01-01', accountId: s.acc.id, amount: 5, payee: 'x', splits: [{ categoryId: cat.id, amount: 5 }], bankId: 'evil', pending: true });
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({ bankId: null, pending: false });
  });

  it('exchange 4xx → 400 BANK_ERROR; 5xx after retries on sync → 502', async () => {
    const s = await linked();
    ol.fails.push({ status: 503 }, { destroy: true }, { status: 500 }, { status: 500 }, { status: 500 });
    const bad = await s.sync();
    expect(bad.status).toBe(502);
    expect(bad.body.error.code).toBe('BANK_ERROR');
    ol.fails.length = 0;
    ol.fails.push({ status: 503 }, { status: 503 }, { status: 503 }, { status: 503 });
    expect((await s.sync()).status).toBe(200);
  });
  it('full replay after CURSOR_RESET (pending→posted, removed pending, multi-split pending) is a no-op', async () => {
    const s = await linked();
    const a = await s.cat('A');
    const b = await s.cat('B');
    ol.push(s.linkId, 'added', s.op('pa', '10.00', '2026-04-01', 'Pend A', { pending: true }));
    ol.push(s.linkId, 'added', s.op('pb', '3.00', '2026-04-01', 'Pend B', { pending: true }));
    expect((await s.sync()).body.accounts[0]).toMatchObject({ added: 2 });
    const pa = (await s.txns()).find((t) => t.bankId === 'pa');
    const sp = await s.api('PATCH', `/transactions/${pa.id}`, { splits: [{ categoryId: a.id, amount: 400 }, { categoryId: b.id, amount: 600 }] });
    expect(sp.status, JSON.stringify(sp.body)).toBe(200);
    ol.push(s.linkId, 'added', s.op('xa', '12.00', '2026-04-02', 'Posted A', { pendingId: 'pa' }));
    ol.push(s.linkId, 'removed', { id: 'pa' });
    ol.push(s.linkId, 'removed', { id: 'pb' });
    const r = await s.sync();
    expect(r.body.accounts[0]).toMatchObject({ added: 0, updated: 1, removed: 1 });
    let list = await s.txns();
    expect(list.length).toBe(1);
    const unc = (await s.api('GET', '/categories')).body.find((c: any) => c.name === 'Uncategorized' && c.kind === 'expense');
    expect(list[0]).toMatchObject({ id: pa.id, bankId: 'xa', pending: false, amount: 1200, date: '2026-04-02', payee: 'Posted A', splits: [{ categoryId: unc.id, amount: 1200 }] });
    const v = list[0].version;
    const cur = (await s.api('GET', '/changes?since=0')).body.cursor;
    ol.resetCursors.add('c-5');
    const r2 = await s.sync();
    expect(r2.body.accounts[0]).toMatchObject({ added: 0, updated: 0, removed: 0, matched: 0 });
    list = await s.txns();
    expect(list.length).toBe(1);
    expect(list[0].version).toBe(v);
    expect((await s.api('GET', '/changes?since=0')).body.cursor).toBe(cur);
  });
  it('manual txn in closed period is not a match candidate; op is created instead of being lost', async () => {
    const s = await linked();
    const f = await s.cat('F');
    await s.api('POST', '/transactions', { type: 'expense', date: '2025-11-30', accountId: s.acc.id, amount: 700, payee: 'm', splits: [{ categoryId: f.id, amount: 700 }] });
    expect((await s.api('PUT', '/period', { closedThrough: '2025-11' })).status).toBe(200);
    ol.push(s.linkId, 'added', s.op('cm', '7.00', '2025-12-01', 'x'));
    const r = await s.sync();
    expect(r.body.accounts[0]).toMatchObject({ added: 1, matched: 0 });
  });
});

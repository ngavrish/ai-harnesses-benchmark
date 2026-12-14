import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db.js';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';

// ---------- fake OpenLedger ----------

interface Op {
  id: string;
  accountId: string;
  amount: string;
  date: string;
  name: string;
  pending: boolean;
  pendingId: string | null;
}
type Kind = 'added' | 'modified' | 'removed';
interface FakeLink {
  accounts: { id: string; name: string; currency: string }[];
  log: { kind: Kind; op: Op | { id: string } }[];
}

class FakeOpenLedger {
  server!: http.Server;
  url = '';
  key = 'test-key';
  links = new Map<string, FakeLink>();
  tokens = new Map<string, string>();
  /** per-request fault queue: 'ok' | '429' | '500' | 'drop' */
  fail: string[] = [];
  resetCursors = new Set<string>();
  delayMs = 0;
  requests = 0;
  private n = 0;

  async start(): Promise<void> {
    this.server = http.createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((r) => this.server.close(() => r()));
  }

  reset(): void {
    this.fail = [];
    this.resetCursors.clear();
    this.delayMs = 0;
  }

  /** new link with accounts; returns a single-use public token */
  newToken(accounts: { id: string; currency: string }[]): { token: string; linkId: string } {
    const linkId = `link${++this.n}`;
    this.links.set(linkId, { accounts: accounts.map((a) => ({ ...a, name: `Bank ${a.id}` })), log: [] });
    const token = `tok${this.n}`;
    this.tokens.set(token, linkId);
    return { token, linkId };
  }

  push(linkId: string, kind: Kind, op: Op | { id: string }): void {
    this.links.get(linkId)!.log.push({ kind, op });
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    this.requests++;
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const send = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(body));
    };
    const f = this.fail.shift();
    if (f === '429') return send(429, { error: 'RATE' }, { 'Retry-After': '1' });
    if (f === '500') return send(500, { error: 'BOOM' });
    if (f === 'drop') {
      req.socket.destroy();
      return;
    }
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (req.headers.authorization !== `Bearer ${this.key}`) return send(401, { error: 'AUTH' });
    const url = new URL(req.url ?? '/', 'http://x');
    if (req.method === 'POST' && url.pathname === '/v1/links') {
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
      const linkId = this.tokens.get(body.publicToken);
      if (!linkId) return send(400, { error: 'INVALID_TOKEN' });
      this.tokens.delete(body.publicToken);
      return send(200, { linkId, accounts: this.links.get(linkId)!.accounts });
    }
    const m = /^\/v1\/links\/([^/]+)\/transactions$/.exec(url.pathname);
    if (req.method === 'GET' && m) {
      const linkId = decodeURIComponent(m[1]);
      const link = this.links.get(linkId);
      if (!link) return send(404, { error: 'NO_LINK' });
      const cursor = url.searchParams.get('cursor');
      if (cursor !== null && this.resetCursors.has(linkId)) {
        this.resetCursors.delete(linkId);
        return send(400, { error: 'CURSOR_RESET' });
      }
      const count = Number(url.searchParams.get('count') ?? '100');
      const pos = cursor === null ? 0 : Number(cursor.slice(1));
      const slice = link.log.slice(pos, pos + count);
      const end = pos + slice.length;
      return send(200, {
        added: slice.filter((e) => e.kind === 'added').map((e) => e.op),
        modified: slice.filter((e) => e.kind === 'modified').map((e) => e.op),
        removed: slice.filter((e) => e.kind === 'removed').map((e) => ({ id: e.op.id })),
        nextCursor: `c${end}`,
        hasMore: end < link.log.length,
      });
    }
    return send(404, { error: 'NOT_FOUND' });
  }
}

// ---------- setup ----------

const ol = new FakeOpenLedger();
let ts: TestServer;

beforeAll(async () => {
  await ol.start();
  ts = await startTestServer({ OPENLEDGER_URL: ol.url, OPENLEDGER_KEY: ol.key });
});
afterAll(async () => {
  await ts.close();
  await ol.stop();
});
beforeEach(() => ol.reset());

let opN = 0;
function op(bankAcc: string, amount: string, date: string, extra: Partial<Op> = {}): Op {
  return { id: `op${++opN}`, accountId: bankAcc, amount, date, name: `Shop ${opN}`, pending: false, pendingId: null, ...extra };
}

function setPlan(hid: string, plan: string): void {
  const sub = { id: 's1', customer: 'c1', plan, status: 'active', currentPeriodEnd: '2999-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1 };
  db().immediate(() => db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v", hid, JSON.stringify(sub)));
}

/** household + USD account linked to a fresh bank account */
async function linked(currency = 'USD') {
  const h = await newHousehold(ts.base);
  const acc = await h.u.post(`${h.H}/accounts`, { name: 'Checking', currency });
  expect(acc.status).toBe(201);
  const bankAcc = `ba-${acc.body.id}`;
  const { token, linkId } = ol.newToken([{ id: bankAcc, currency }, { id: `${bankAcc}-other`, currency }]);
  const l = await h.u.post(`${h.H}/accounts/${acc.body.id}/bank-link`, { publicToken: token, bankAccountId: bankAcc });
  expect(l.status).toBe(200);
  return { ...h, accountId: acc.body.id as string, bankAcc, linkId };
}

type Ctx = Awaited<ReturnType<typeof linked>>;

async function sync(c: Ctx) {
  return c.u.post(`${c.H}/bank/sync`, {});
}

async function txs(c: Ctx): Promise<any[]> {
  const r = await c.u.get(`${c.H}/transactions?limit=1000`);
  expect(r.status).toBe(200);
  return r.body;
}

async function txByBank(c: Ctx, bankId: string): Promise<any> {
  return (await txs(c)).find((t) => t.bankId === bankId);
}

// ---------- link ----------

describe('bank link', () => {
  it('links an account and reports state', async () => {
    const h = await newHousehold(ts.base);
    const acc = await h.u.post(`${h.H}/accounts`, { name: 'Checking', currency: 'USD' });
    const { token, linkId } = ol.newToken([{ id: 'b1', currency: 'USD' }]);
    const r = await h.u.post(`${h.H}/accounts/${acc.body.id}/bank-link`, { publicToken: token, bankAccountId: 'b1' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ accountId: acc.body.id, linkId, bankAccountId: 'b1', status: 'linked' });
    const g = await h.u.get(`${h.H}/accounts/${acc.body.id}/bank-link`);
    expect(g.status).toBe(200);
    expect(g.body).toEqual({ accountId: acc.body.id, linkId, bankAccountId: 'b1', status: 'linked', lastSyncAt: null, cursorSet: false });
  });

  it('rejects invalid link requests and stores nothing', async () => {
    const h = await newHousehold(ts.base);
    setPlan(h.hid, 'plus');
    const a1 = (await h.u.post(`${h.H}/accounts`, { name: 'A1', currency: 'USD' })).body.id;
    const a2 = (await h.u.post(`${h.H}/accounts`, { name: 'A2', currency: 'USD' })).body.id;
    const eur = (await h.u.post(`${h.H}/accounts`, { name: 'E', currency: 'EUR' })).body.id;
    const link = (acc: string, token: string, bankAccountId: string, who = h.u) => who.post(`${h.H}/accounts/${acc}/bank-link`, { publicToken: token, bankAccountId });

    // validation
    expect((await h.u.post(`${h.H}/accounts/${a1}/bank-link`, { bankAccountId: 'x' })).status).toBe(400);
    // viewer
    const viewer = await newUser(ts.base);
    await h.u.post(`${h.H}/members`, { email: viewer.email, role: 'viewer' });
    expect((await link(a1, ol.newToken([{ id: 'v1', currency: 'USD' }]).token, 'v1', viewer)).status).toBe(403);
    // restricted editor: invisible account → 404
    const ed = await newUser(ts.base);
    await h.u.post(`${h.H}/members`, { email: ed.email, role: 'editor' });
    db().immediate(() => db().run("UPDATE members SET accounts = '[]' WHERE hid = ? AND user_id = ?", h.hid, ed.userId));
    expect((await link(a1, ol.newToken([{ id: 'r1', currency: 'USD' }]).token, 'r1', ed)).status).toBe(404);
    // missing account
    expect((await link('00000000-0000-4000-8000-000000000000', ol.newToken([{ id: 'm1', currency: 'USD' }]).token, 'm1')).status).toBe(404);
    // currency mismatch
    const cm = await link(eur, ol.newToken([{ id: 'c1', currency: 'USD' }]).token, 'c1');
    expect(cm.status).toBe(400);
    expect(cm.body.error.code).toBe('VALIDATION');
    // unknown bank account id
    expect((await link(a1, ol.newToken([{ id: 'u1', currency: 'USD' }]).token, 'nope')).body.error.code).toBe('VALIDATION');
    // OpenLedger 4xx on exchange (unknown/used token)
    const be = await link(a1, 'bad-token', 'b1');
    expect(be.status).toBe(400);
    expect(be.body.error.code).toBe('BANK_ERROR');
    for (const a of [a1, eur]) expect((await h.u.get(`${h.H}/accounts/${a}/bank-link`)).status).toBe(404);

    // ok, then already linked / bank account linked elsewhere
    const t = ol.newToken([{ id: 'shared', currency: 'USD' }, { id: 'other', currency: 'USD' }]);
    expect((await link(a1, t.token, 'shared')).status).toBe(200);
    const al = await link(a1, ol.newToken([{ id: 'z1', currency: 'USD' }]).token, 'z1');
    expect([al.status, al.body.error.code]).toEqual([409, 'ALREADY_LINKED']);
    const al2 = await link(a2, ol.newToken([{ id: 'shared', currency: 'USD' }]).token, 'shared');
    expect([al2.status, al2.body.error.code]).toEqual([409, 'ALREADY_LINKED']);
    expect((await h.u.get(`${h.H}/accounts/${a2}/bank-link`)).status).toBe(404);
  });

  it('free plan allows one link', async () => {
    const h = await newHousehold(ts.base);
    const a1 = (await h.u.post(`${h.H}/accounts`, { name: 'A1', currency: 'USD' })).body.id;
    const a2 = (await h.u.post(`${h.H}/accounts`, { name: 'A2', currency: 'USD' })).body.id;
    expect((await h.u.post(`${h.H}/accounts/${a1}/bank-link`, { publicToken: ol.newToken([{ id: 'f1', currency: 'USD' }]).token, bankAccountId: 'f1' })).status).toBe(200);
    const r = await h.u.post(`${h.H}/accounts/${a2}/bank-link`, { publicToken: ol.newToken([{ id: 'f2', currency: 'USD' }]).token, bankAccountId: 'f2' });
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'bankLinks' });
    expect((await h.u.get(`${h.H}/accounts/${a2}/bank-link`)).status).toBe(404);
  });

  it('unlink keeps transactions', async () => {
    const c = await linked();
    ol.push(c.linkId, 'added', op(c.bankAcc, '1.00', '2026-11-01'));
    expect((await sync(c)).status).toBe(200);
    expect((await c.u.del(`${c.H}/accounts/${c.accountId}/bank-link`)).status).toBe(204);
    expect((await c.u.get(`${c.H}/accounts/${c.accountId}/bank-link`)).status).toBe(404);
    expect((await c.u.del(`${c.H}/accounts/${c.accountId}/bank-link`)).status).toBe(404);
    expect(await txs(c)).toHaveLength(1);
    expect((await sync(c)).body).toEqual({ accounts: [] });
  });
});

// ---------- sync ----------

describe('bank sync', () => {
  it('creates transactions with Uncategorized splits, bank audit and server fields', async () => {
    const c = await linked();
    const long = 'X'.repeat(150);
    const e = op(c.bankAcc, '12.34', '2026-11-02', { name: long });
    const i = op(c.bankAcc, '-5.00', '2026-11-03');
    const foreign = op('someone-else', '7.00', '2026-11-03');
    ol.push(c.linkId, 'added', e);
    ol.push(c.linkId, 'added', i);
    ol.push(c.linkId, 'added', foreign);
    const r = await sync(c);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ accounts: [{ accountId: c.accountId, added: 2, updated: 0, removed: 0, matched: 0 }] });
    const list = await txs(c);
    expect(list).toHaveLength(2);
    const cats = (await c.u.get(`${c.H}/categories`)).body as any[];
    const te = list.find((t) => t.bankId === e.id);
    expect(te).toMatchObject({ type: 'expense', amount: 1234, payee: 'X'.repeat(100), note: '', pending: false, accountId: c.accountId });
    expect(te.splits).toHaveLength(1);
    expect(cats.find((x) => x.id === te.splits[0].categoryId)).toMatchObject({ name: 'Uncategorized', kind: 'expense' });
    const ti = list.find((t) => t.bankId === i.id);
    expect(ti).toMatchObject({ type: 'income', amount: 500, payee: i.name, pending: false });
    expect(cats.find((x) => x.id === ti.splits[0].categoryId)).toMatchObject({ name: 'Uncategorized', kind: 'income' });

    const ch = await c.u.get(`${c.H}/changes?since=0`);
    const txChange = ch.body.changes.find((x: any) => x.entity === 'transaction' && x.id === te.id);
    expect(txChange.data).toMatchObject({ bankId: e.id, pending: false });
    const au = await c.u.get(`${c.H}/audit?limit=1000`);
    const bankEntries = au.body.entries.filter((x: any) => x.entity === 'transaction' || x.entity === 'category');
    expect(bankEntries.length).toBeGreaterThanOrEqual(4);
    for (const x of bankEntries) expect(x).toMatchObject({ actor: 'system', source: 'bank' });

    const g = await c.u.get(`${c.H}/accounts/${c.accountId}/bank-link`);
    expect(g.body.cursorSet).toBe(true);
    expect(typeof g.body.lastSyncAt).toBe('string');
  });

  it('reuses an existing Uncategorized category (case-insensitive)', async () => {
    const c = await linked();
    const cat = await c.u.post(`${c.H}/categories`, { name: 'uncategorized', kind: 'expense' });
    ol.push(c.linkId, 'added', op(c.bankAcc, '3.00', '2026-11-02'));
    await sync(c);
    expect((await txs(c))[0].splits[0].categoryId).toBe(cat.body.id);
  });

  it('repeated added ops (across pages and after cursor reset) do not duplicate or bump versions', async () => {
    const c = await linked();
    const a = op(c.bankAcc, '9.99', '2026-11-04');
    ol.push(c.linkId, 'added', a);
    for (let k = 0; k < 99; k++) ol.push(c.linkId, 'added', op(c.bankAcc, '1.00', '2026-10-01'));
    ol.push(c.linkId, 'added', a); // second page
    const r = await sync(c);
    expect(r.body.accounts[0].added).toBe(100);
    const t1 = await txByBank(c, a.id);
    const seq1 = (await c.u.get(`${c.H}/changes?since=0`)).body.cursor;

    ol.push(c.linkId, 'added', a);
    ol.resetCursors.add(c.linkId);
    const r2 = await sync(c);
    expect(r2.status).toBe(200);
    expect(r2.body.accounts[0]).toMatchObject({ added: 0, updated: 0, removed: 0, matched: 0 });
    expect(await txs(c)).toHaveLength(100);
    expect((await txByBank(c, a.id)).version).toBe(t1.version);
    expect((await c.u.get(`${c.H}/changes?since=0`)).body.cursor).toBe(seq1);
  });

  it('modified for an unseen op is treated as added', async () => {
    const c = await linked();
    const m = op(c.bankAcc, '4.00', '2026-11-05');
    ol.push(c.linkId, 'modified', m);
    const r = await sync(c);
    expect(r.body.accounts[0].added).toBe(1);
    expect(await txByBank(c, m.id)).toMatchObject({ amount: 400, type: 'expense' });
  });

  it('modified keeps user-edited fields and ignores sign changes', async () => {
    const c = await linked();
    const a = op(c.bankAcc, '10.00', '2026-11-06', { name: 'Bank name' });
    ol.push(c.linkId, 'added', a);
    await sync(c);
    const t = await txByBank(c, a.id);
    expect((await c.u.patch(`${c.H}/transactions/${t.id}`, { payee: 'My payee' })).status).toBe(200);
    ol.push(c.linkId, 'modified', { ...a, amount: '11.50', name: 'Bank renamed', date: '2026-11-07' });
    const r = await sync(c);
    expect(r.body.accounts[0].updated).toBe(1);
    const t2 = await txByBank(c, a.id);
    expect(t2).toMatchObject({ payee: 'My payee', amount: 1150, date: '2026-11-07' });
    expect(t2.splits).toEqual([{ categoryId: t.splits[0].categoryId, amount: 1150 }]);
    // sign change: amount not applied, other fields still follow
    ol.push(c.linkId, 'modified', { ...a, amount: '-3.00', name: 'Bank renamed', date: '2026-11-08' });
    await sync(c);
    expect(await txByBank(c, a.id)).toMatchObject({ type: 'expense', amount: 1150, date: '2026-11-08' });
  });

  it('modified does not change amount of multi-split transactions', async () => {
    const c = await linked();
    const a = op(c.bankAcc, '10.00', '2026-11-06');
    ol.push(c.linkId, 'added', a);
    await sync(c);
    const t = await txByBank(c, a.id);
    const cat2 = (await c.u.post(`${c.H}/categories`, { name: 'Food', kind: 'expense' })).body.id;
    await c.u.patch(`${c.H}/transactions/${t.id}`, { splits: [{ categoryId: t.splits[0].categoryId, amount: 400 }, { categoryId: cat2, amount: 600 }] });
    ol.push(c.linkId, 'modified', { ...a, amount: '20.00', name: 'New' });
    await sync(c);
    expect(await txByBank(c, a.id)).toMatchObject({ amount: 1000, payee: 'New' });
  });

  it('posted op replaces its pending op', async () => {
    const c = await linked();
    const p = op(c.bankAcc, '8.00', '2026-11-08', { pending: true, name: 'Pending shop' });
    ol.push(c.linkId, 'added', p);
    const r1 = await sync(c);
    expect(r1.body.accounts[0].added).toBe(1);
    const tp = await txByBank(c, p.id);
    expect(tp.pending).toBe(true);
    const t = op(c.bankAcc, '8.25', '2026-11-09', { pendingId: p.id, name: 'Posted shop' });
    ol.push(c.linkId, 'added', t);
    ol.push(c.linkId, 'removed', { id: p.id });
    const r2 = await sync(c);
    expect(r2.body.accounts[0]).toMatchObject({ added: 0, updated: 1, removed: 0 });
    const list = await txs(c);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: tp.id, bankId: t.id, pending: false, amount: 825, date: '2026-11-09', payee: 'Posted shop' });
    expect(list[0].splits).toEqual([{ categoryId: tp.splits[0].categoryId, amount: 825 }]);
    // replay everything: nothing changes
    ol.resetCursors.add(c.linkId);
    const r3 = await sync(c);
    expect(r3.body.accounts[0]).toMatchObject({ added: 0, updated: 0, removed: 0, matched: 0 });
    expect((await txs(c))[0].version).toBe(list[0].version);
  });

  it('removed: pending deleted, posted tagged bank-removed', async () => {
    const c = await linked();
    const p = op(c.bankAcc, '2.00', '2026-11-10', { pending: true });
    const q = op(c.bankAcc, '3.00', '2026-11-10');
    ol.push(c.linkId, 'added', p);
    ol.push(c.linkId, 'added', q);
    await sync(c);
    ol.push(c.linkId, 'removed', { id: p.id });
    ol.push(c.linkId, 'removed', { id: q.id });
    const r = await sync(c);
    expect(r.body.accounts[0].removed).toBe(2);
    const list = await txs(c);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ bankId: q.id, tags: ['bank-removed'] });
  });

  it('matches manual transactions: nearest date, then earliest created', async () => {
    const c = await linked();
    const cat = (await c.u.post(`${c.H}/categories`, { name: 'Food', kind: 'expense' })).body.id;
    const mk = async (date: string, amount: number, payee: string) =>
      (await c.u.post(`${c.H}/transactions`, { type: 'expense', date, accountId: c.accountId, amount, splits: [{ categoryId: cat, amount }], payee })).body;
    const far = await mk('2026-11-12', 1500, 'far');
    const tie1 = await mk('2026-11-11', 1500, 'tie1');
    const tie2 = await mk('2026-11-09', 1500, 'tie2');
    const tooFar = await mk('2026-11-14', 1500, 'too far');
    const otherAmount = await mk('2026-11-10', 1501, 'other');
    const o = op(c.bankAcc, '15.00', '2026-11-10', { name: 'Bank' });
    ol.push(c.linkId, 'added', o);
    const r = await sync(c);
    expect(r.body.accounts[0]).toMatchObject({ matched: 1, added: 0 });
    const list = await txs(c);
    expect(list).toHaveLength(5);
    const m = list.find((t) => t.id === tie1.id);
    expect(m).toMatchObject({ bankId: o.id, payee: 'tie1', date: '2026-11-11', amount: 1500, splits: [{ categoryId: cat, amount: 1500 }] });
    for (const x of [far, tie2, tooFar, otherAmount]) expect(list.find((t) => t.id === x.id).bankId).toBeNull();
    // pending ops never match
    const pd = op(c.bankAcc, '15.00', '2026-11-12', { pending: true });
    ol.push(c.linkId, 'added', pd);
    expect((await sync(c)).body.accounts[0]).toMatchObject({ added: 1, matched: 0 });
  });

  it('skips ops in closed periods and on reconciled transactions, cursor advances', async () => {
    const c = await linked();
    const a = op(c.bankAcc, '6.00', '2026-11-15');
    ol.push(c.linkId, 'added', a);
    await sync(c);
    const t = await txByBank(c, a.id);
    // reconcile the account through 2026-11-20
    db().immediate(() =>
      db().run("UPDATE ent SET data = json_set(data, '$.reconciledThrough', '2026-11-20') WHERE hid = ? AND type = 'account' AND id = ?", c.hid, c.accountId),
    );
    ol.push(c.linkId, 'modified', { ...a, amount: '7.00' });
    // close October
    db().immediate(() => db().run("UPDATE households SET closed_through = '2026-10' WHERE id = ?", c.hid));
    const closed = op(c.bankAcc, '1.00', '2026-10-15');
    ol.push(c.linkId, 'added', closed);
    const r = await sync(c);
    expect(r.status).toBe(200);
    expect(r.body.accounts[0]).toMatchObject({ added: 0, updated: 0 });
    expect(await txByBank(c, a.id)).toMatchObject({ amount: 600, version: t.version });
    expect(await txByBank(c, closed.id)).toBeUndefined();
    // cursor moved past them: next sync fetches nothing new
    const before = ol.requests;
    await sync(c);
    expect(ol.requests - before).toBe(1);
    expect((await txs(c))).toHaveLength(1);
  });

  it('a reconciled first op neither blocks later ops nor leaves a dangling Uncategorized category', async () => {
    const c = await linked();
    db().immediate(() =>
      db().run("UPDATE ent SET data = json_set(data, '$.reconciledThrough', '2026-11-05') WHERE hid = ? AND type = 'account' AND id = ?", c.hid, c.accountId),
    );
    const old = op(c.bankAcc, '1.00', '2026-11-01');
    const fresh = op(c.bankAcc, '2.00', '2026-11-12');
    ol.push(c.linkId, 'added', old);
    ol.push(c.linkId, 'added', fresh);
    const r = await sync(c);
    expect(r.body.accounts[0].added).toBe(1);
    expect(await txByBank(c, old.id)).toBeUndefined();
    const t = await txByBank(c, fresh.id);
    const cats = (await c.u.get(`${c.H}/categories`)).body;
    expect(cats.find((k: any) => k.id === t.splits[0].categoryId)?.name).toBe('Uncategorized');
  });

  it('a pending op with pendingId, or a posted op of the other sign, does not replace the pending transaction', async () => {
    const c = await linked();
    const p = op(c.bankAcc, '4.00', '2026-11-08', { pending: true });
    ol.push(c.linkId, 'added', p);
    await sync(c);
    const tp = await txByBank(c, p.id);
    const p2 = op(c.bankAcc, '4.50', '2026-11-08', { pending: true, pendingId: p.id });
    const refund = op(c.bankAcc, '-4.00', '2026-11-09', { pendingId: p.id });
    ol.push(c.linkId, 'added', p2);
    ol.push(c.linkId, 'added', refund);
    await sync(c);
    expect(await txByBank(c, p.id)).toMatchObject({ id: tp.id, type: 'expense', pending: true, version: tp.version });
    expect(await txByBank(c, p2.id)).toMatchObject({ pending: true, amount: 450 });
    expect(await txByBank(c, refund.id)).toMatchObject({ type: 'income', pending: false, amount: 400 });
  });

  it('token exchange transport failure → 502 BANK_ERROR', async () => {
    const h = await newHousehold(ts.base);
    const a = (await h.u.post(`${h.H}/accounts`, { name: 'A', currency: 'USD' })).body.id;
    const { token } = ol.newToken([{ id: 'x1', currency: 'USD' }]);
    ol.fail = ['500', 'drop', '500', '500', '500'];
    const r = await h.u.post(`${h.H}/accounts/${a}/bank-link`, { publicToken: token, bankAccountId: 'x1' });
    expect([r.status, r.body.error.code]).toEqual([502, 'BANK_ERROR']);
    expect((await h.u.get(`${h.H}/accounts/${a}/bank-link`)).status).toBe(404);
  });

  it('survives 429 and up to 4 consecutive transport failures', async () => {
    const c = await linked();
    ol.push(c.linkId, 'added', op(c.bankAcc, '1.00', '2026-11-16'));
    ol.fail = ['429', '500', 'drop', '500', 'drop'];
    const r = await sync(c);
    expect(r.status).toBe(200);
    expect(r.body.accounts[0].added).toBe(1);
  });

  it('5 failures → 502 BANK_ERROR; committed pages are kept and sync resumes after them', async () => {
    const c = await linked();
    for (let k = 0; k < 150; k++) ol.push(c.linkId, 'added', op(c.bankAcc, `${k + 1}.00`, '2026-11-17'));
    ol.fail = ['ok', '500', '500', 'drop', '500', '500'];
    const r = await sync(c);
    expect(r.status).toBe(502);
    expect(r.body.error.code).toBe('BANK_ERROR');
    expect(await txs(c)).toHaveLength(100);
    expect((await c.u.get(`${c.H}/accounts/${c.accountId}/bank-link`)).body.cursorSet).toBe(true);
    const r2 = await sync(c);
    expect(r2.status).toBe(200);
    expect(r2.body.accounts[0].added).toBe(50);
    const list = await txs(c);
    expect(list).toHaveLength(150);
    expect(new Set(list.map((t) => t.bankId)).size).toBe(150);
  });

  it('concurrent syncs do not duplicate', async () => {
    const c = await linked();
    for (let k = 0; k < 30; k++) ol.push(c.linkId, 'added', op(c.bankAcc, '2.00', '2026-11-18'));
    ol.delayMs = 200;
    const [r1, r2] = await Promise.all([sync(c), sync(c)]);
    for (const r of [r1, r2]) expect(r.status === 200 || (r.status === 409 && r.body.error.code === 'BUSY')).toBe(true);
    expect(await txs(c)).toHaveLength(30);
    const total = [r1, r2].filter((r) => r.status === 200).reduce((s, r) => s + r.body.accounts[0].added, 0);
    expect(total).toBe(30);
  });

  it('viewer and restricted members cannot sync', async () => {
    const c = await linked();
    const viewer = await newUser(ts.base);
    await c.u.post(`${c.H}/members`, { email: viewer.email, role: 'viewer' });
    expect((await viewer.post(`${c.H}/bank/sync`, {})).status).toBe(403);
    db().immediate(() => db().run("UPDATE members SET role = 'editor', accounts = '[]' WHERE hid = ? AND user_id = ?", c.hid, viewer.userId));
    const r = await viewer.post(`${c.H}/bank/sync`, {});
    expect([r.status, r.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expect((await viewer.del(`${c.H}/accounts/${c.accountId}/bank-link`)).status).toBe(404);
  });

  it('deleting an account removes its link', async () => {
    const c = await linked();
    expect((await c.u.del(`${c.H}/accounts/${c.accountId}`)).status).toBe(204);
    expect(db().get('SELECT 1 FROM bank_links WHERE hid = ?', c.hid)).toBeUndefined();
  });

  it('applies 5000 ops in under 10 s', async () => {
    const c = await linked();
    for (let k = 0; k < 5000; k++) ol.push(c.linkId, 'added', op(c.bankAcc, `${(k % 500) + 1}.${String(k % 100).padStart(2, '0')}`, `2026-0${(k % 9) + 1}-1${k % 10}`));
    const t0 = Date.now();
    const cpu0 = process.cpuUsage();
    const r = await sync(c);
    const ms = Date.now() - t0;
    const cpu = process.cpuUsage(cpu0);
    const cpuMs = (cpu.user + cpu.system) / 1000;
    expect(r.status).toBe(200);
    expect(r.body.accounts[0].added).toBe(5000);
    // budget: < 10 s. The server, the fake bank and the client share this process, so CPU time is an upper
    // bound of the work done; wall time is only asserted loosely because CI machines may be oversubscribed.
    expect(cpuMs).toBeLessThan(10000);
    expect(ms).toBeLessThan(30000);
    expect(db().get<{ c: number }>("SELECT COUNT(*) AS c FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0", c.hid)!.c).toBe(5000);
  });
});

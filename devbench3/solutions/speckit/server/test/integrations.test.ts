import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import type { Api } from './helpers.js';
import { fakeServer, json, paybillSign, type Fake } from './fakes.js';

let api: Api;
let recv: Fake;
let ol: Fake;
const SECRET = 'whsec_int';
beforeAll(async () => {
  recv = await fakeServer();
  ol = await fakeServer();
  process.env.PAYBILL_WEBHOOK_SECRET = SECRET;
  process.env.OPENLEDGER_URL = ol.url;
  process.env.OPENLEDGER_KEY = 'olk';
  const { startApi } = await import('./helpers.js');
  api = await startApi();
});
afterAll(async () => {
  await api.close();
  await recv.close();
  await ol.close();
});

async function makePaid(hid: string, plan = 'family') {
  const raw = JSON.stringify({ id: `ev-${hid}`, type: 'subscription.created', data: { subscription: { id: `sub-${hid}`, customer: 'c', plan, status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: hid, version: 1 } } });
  const r = await fetch(`${api.base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'PayBill-Signature': paybillSign(SECRET, raw) }, body: raw });
  expect(r.status).toBe(200);
}

async function waitFor(fn: () => boolean | Promise<boolean>, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timeout');
}

describe('integrations', () => {
  it('outgoing webhooks: signature, order, retry, 410', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    expect((await api.call('POST', `${H}/webhooks`, { url: `${recv.url}/h`, events: ['*'] }, o.token)).status).toBe(402);
    await makePaid(hid);
    expect((await api.call('POST', `${H}/webhooks`, { url: 'ftp://x', events: ['*'] }, o.token)).status).toBe(400);
    expect((await api.call('POST', `${H}/webhooks`, { url: `${recv.url}/h`, events: ['nope'] }, o.token)).status).toBe(400);
    const wh = await api.call('POST', `${H}/webhooks`, { url: `${recv.url}/h`, events: ['transaction.created', 'account.created', 'budget.threshold'] }, o.token);
    expect(wh.status).toBe(201);
    expect(wh.body.secret).toBeTruthy();
    let fails = 1;
    recv.handler = (_r, res) => {
      if (fails-- > 0) return json(res, 500, {});
      json(res, 200, {});
    };
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, o.token)).body;
    const cat = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, o.token)).body;
    await api.call('PUT', `${H}/budgets/2026-01/${cat.id}`, { limit: 1000 }, o.token);
    await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-02', accountId: acc.id, amount: 900, splits: [{ categoryId: cat.id, amount: 900 }] }, o.token);
    await waitFor(async () => (await api.call('GET', `${H}/webhooks/${wh.body.id}/deliveries?status=delivered`, undefined, o.token)).body.length >= 3).catch(async (e) => { console.log(JSON.stringify((await api.call('GET', `${H}/webhooks/${wh.body.id}/deliveries`, undefined, o.token)).body)); throw e; });
    const ok = recv.requests;
    const types = [...new Map(ok.map((r) => [r.body.id, r.body.type])).values()];
    expect(types.slice(0, 2)).toEqual(['account.created', 'transaction.created']);
    expect(types).toContain('budget.threshold');
    const first = recv.requests[1];
    const sig = String(first.headers['x-webhook-signature']);
    const t = /t=(\d+)/.exec(sig)![1];
    expect(sig).toBe(`t=${t},v1=${createHmac('sha256', wh.body.secret).update(`${t}.${JSON.stringify(first.body)}`).digest('hex')}`);
    const dl = (await api.call('GET', `${H}/webhooks/${wh.body.id}/deliveries`, undefined, o.token)).body;
    expect(dl[0]).toMatchObject({ type: 'account.created', status: 'delivered', attempts: 2 });
    // 410 deactivates
    recv.handler = (_r, res) => json(res, 410, {});
    await api.call('POST', `${H}/accounts`, { name: 'B', currency: 'USD' }, o.token);
    await waitFor(async () => (await api.call('GET', `${H}/webhooks/${wh.body.id}`, undefined, o.token)).body.active === false);
    const dead = (await api.call('GET', `${H}/webhooks/${wh.body.id}/deliveries?status=dead`, undefined, o.token)).body;
    expect(dead.length).toBe(1);
    const ed = await api.user();
    await api.call('POST', `${H}/members`, { email: ed.email, role: 'editor' }, o.token);
    expect((await api.call('GET', `${H}/webhooks`, undefined, ed.token)).status).toBe(403);
    recv.handler = (_r, res) => json(res, 200, {});
    await api.call('PATCH', `${H}/webhooks/${wh.body.id}`, { active: true }, o.token);
    expect((await api.call('POST', `${H}/webhooks/${wh.body.id}/deliveries/${dead[0].eventId}/retry`, {}, o.token)).body).toEqual({ ok: true });
    await waitFor(async () => (await api.call('GET', `${H}/webhooks/${wh.body.id}/deliveries?status=dead`, undefined, o.token)).body.length === 0);
  });

  it('bank feed: 429/5xx, pending->posted, matching, removed, cursor reset', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    await makePaid(hid);
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'Bank', currency: 'USD' }, o.token)).body;
    const cat = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, o.token)).body;
    const manual = (await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-02-03', accountId: acc.id, amount: 2500, splits: [{ categoryId: cat.id, amount: 2500 }], payee: 'Mine' }, o.token)).body;
    let pages: any[] = [];
    let n429 = 1;
    let n500 = 1;
    let reset = false;
    ol.handler = (r, res) => {
      if (r.path === '/v1/links') return json(res, 200, { linkId: 'L1', accounts: [{ id: 'BA1', currency: 'USD' }, { id: 'BA2', currency: 'EUR' }] });
      if (r.path.startsWith('/v1/links/L1/transactions')) {
        if (n429-- > 0) return json(res, 429, {}, { 'Retry-After': '0' });
        if (n500-- > 0) return json(res, 503, {});
        if (reset) {
          reset = false;
          return json(res, 400, { error: 'CURSOR_RESET' });
        }
        const cur = new URL('http://x' + r.path).searchParams.get('cursor');
        const idx = cur ? Number(cur) : 0;
        const p = pages[idx] ?? { added: [], modified: [], removed: [], hasMore: false };
        return json(res, 200, { ...p, nextCursor: String(idx + 1), hasMore: idx + 1 < pages.length && p.hasMore !== false });
      }
      json(res, 404, {});
    };
    expect((await api.call('POST', `${H}/accounts/${acc.id}/bank-link`, { publicToken: 'pt', bankAccountId: 'BA2' }, o.token)).status).toBe(400);
    const link = await api.call('POST', `${H}/accounts/${acc.id}/bank-link`, { publicToken: 'pt', bankAccountId: 'BA1' }, o.token);
    expect(link.status).toBe(200);
    expect(link.body).toMatchObject({ linkId: 'L1', status: 'linked' });
    pages = [
      { added: [{ id: 'b1', accountId: 'BA1', date: '2026-02-01', amount: '12.50', name: 'Cafe', pending: true }, { id: 'b2', accountId: 'BA1', date: '2026-02-04', amount: '25.00', name: 'Matched', pending: false }], removed: [], modified: [] },
      { added: [{ id: 'b3', accountId: 'BA1', date: '2026-02-05', amount: '-100.00', name: 'Salary', pending: false }, { id: 'bx', accountId: 'OTHER', date: '2026-02-05', amount: '1.00', name: 'x' }], removed: [], modified: [] },
    ];
    let s = await api.call('POST', `${H}/bank/sync`, {}, o.token);
    expect(s.status).toBe(200);
    expect(s.body.accounts[0]).toMatchObject({ accountId: acc.id, added: 2, matched: 1 });
    let txs = (await api.call('GET', `${H}/transactions`, undefined, o.token)).body;
    expect(txs.length).toBe(3);
    expect(txs.find((t: any) => t.id === manual.id).payee).toBe('Mine');
    const pend = txs.find((t: any) => t.payee === 'Cafe');
    expect(pend.pending).toBe(true);
    expect(txs.find((t: any) => t.payee === 'Salary')).toMatchObject({ type: 'income', amount: 10000 });
    // pending -> posted with changed amount; removal of posted
    pages = [{ added: [{ id: 'b1p', accountId: 'BA1', date: '2026-02-02', amount: '13.00', name: 'Cafe Inc', pending: false, pendingId: 'b1' }], removed: [{ id: 'b3' }], modified: [] }];
    // emulate cursor progression: server has cursor "2" now; serve page index 2
    pages = [{}, {}, ...pages];
    s = await api.call('POST', `${H}/bank/sync`, {}, o.token);
    expect(s.body.accounts[0]).toMatchObject({ updated: 1, removed: 1 });
    txs = (await api.call('GET', `${H}/transactions`, undefined, o.token)).body;
    const posted = txs.find((t: any) => t.id === pend.id);
    expect(posted).toMatchObject({ pending: false, amount: 1300, payee: 'Cafe Inc', date: '2026-02-02' });
    expect(txs.find((t: any) => t.payee === 'Salary').tags).toContain('bank-removed');
    // cursor reset → full replay without duplicates
    reset = true;
    s = await api.call('POST', `${H}/bank/sync`, {}, o.token);
    expect(s.status).toBe(200);
    expect((await api.call('GET', `${H}/transactions`, undefined, o.token)).body.length).toBe(3);
    expect((await api.call('GET', `${H}/accounts/${acc.id}/bank-link`, undefined, o.token)).body.cursorSet).toBe(true);
    expect((await api.call('DELETE', `${H}/accounts/${acc.id}/bank-link`, undefined, o.token)).status).toBe(204);
  }, 20000);

  it('bank sync of 5000 operations under 10s', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    await makePaid(hid);
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'Big', currency: 'USD' }, o.token)).body;
    ol.handler = (r, res) => {
      if (r.path === '/v1/links') return json(res, 200, { linkId: 'BIG', accounts: [{ id: 'BB', currency: 'USD' }] });
      const cur = Number(new URL('http://x' + r.path).searchParams.get('cursor') ?? '0');
      const added = Array.from({ length: 100 }, (_, i) => {
        const k = cur * 100 + i;
        return { id: `big${k}`, accountId: 'BB', date: `2026-0${(k % 9) + 1}-1${k % 10}`, amount: `${(k % 300) + 1}.${String(k % 100).padStart(2, '0')}`, name: `Shop ${k}`, pending: false };
      });
      json(res, 200, { added, modified: [], removed: [], nextCursor: String(cur + 1), hasMore: cur + 1 < 50 });
    };
    await api.call('POST', `${H}/accounts/${acc.id}/bank-link`, { publicToken: 'pt', bankAccountId: 'BB' }, o.token);
    const t0 = Date.now();
    const s = await api.call('POST', `${H}/bank/sync`, {}, o.token);
    expect(s.status).toBe(200);
    expect(s.body.accounts[0].added).toBe(5000);
    expect(Date.now() - t0).toBeLessThan(10000);
  }, 30000);

  it('shared expenses and settle up', async () => {
    const a = await api.user();
    const b = await api.user();
    const hid = await api.household(a.token);
    const H = `/api/households/${hid}`;
    await api.call('POST', `${H}/members`, { email: b.email, role: 'editor' }, a.token);
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, a.token)).body;
    const cat = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, a.token)).body;
    const t = await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-02', accountId: acc.id, amount: 1001, splits: [{ categoryId: cat.id, amount: 1001 }], shared: { paidBy: a.id, mode: 'equal', parts: [{ userId: a.id }, { userId: b.id }] } }, a.token);
    expect(t.status).toBe(201);
    const shares = t.body.shared.parts.map((p: any) => p.share);
    expect(shares.reduce((x: number, y: number) => x + y, 0)).toBe(1001);
    let st = (await api.call('GET', `${H}/settle`, undefined, a.token)).body;
    expect(st.transfers).toEqual([{ from: b.id, to: a.id, amount: shares[1] }]);
    const pay = await api.call('POST', `${H}/settle/payments`, { from: b.id, to: a.id, amount: shares[1], date: '2026-01-03' }, b.token);
    expect(pay.status).toBe(201);
    st = (await api.call('GET', `${H}/settle`, undefined, a.token)).body;
    expect(st.transfers).toEqual([]);
    expect((await api.call('DELETE', `${H}/members/${b.id}`, undefined, a.token)).status).toBe(409);
  });

  it('query builder', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, o.token)).body;
    const c1 = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, o.token)).body;
    const c2 = (await api.call('POST', `${H}/categories`, { name: 'Fun', kind: 'expense' }, o.token)).body;
    await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-02', accountId: acc.id, amount: 300, splits: [{ categoryId: c1.id, amount: 100 }, { categoryId: c2.id, amount: 200 }] }, o.token);
    await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-02-02', accountId: acc.id, amount: 50, splits: [{ categoryId: c1.id, amount: 50 }], tags: ['x'] }, o.token);
    const q = await api.call('POST', `${H}/reports/query`, { from: '2026-01-01', to: '2026-12-31', groupBy: ['category'], measures: ['sum', 'count', 'avg'], sort: [{ by: 'sum', dir: 'asc' }] }, o.token);
    expect(q.status).toBe(200);
    expect(q.body.rows).toEqual([
      { keys: { category: c2.id }, sum: -200, count: 1, avg: -200 },
      { keys: { category: c1.id }, sum: -150, count: 2, avg: -75 },
    ]);
    expect(q.body.totals).toEqual({ sum: -350, count: 3, avg: -117 });
    const m = await api.call('POST', `${H}/reports/query`, { from: '2026-01-01', to: '2026-12-31', groupBy: ['month'], measures: ['sum'], filter: 'tag:x' }, o.token);
    expect(m.body.rows).toEqual([{ keys: { month: '2026-02' }, sum: -50 }]);
    expect((await api.call('POST', `${H}/reports/query`, { from: '2026-01-01', to: '2026-12-31', measures: ['sum'], bogus: 1 }, o.token)).status).toBe(400);
    expect((await api.call('POST', `${H}/reports/query`, { from: '2026-01-01', to: '2026-12-31', measures: ['sum'], limit: 1, groupBy: ['category'] }, o.token)).body.truncated).toBe(true);
  });

  it('account lifecycle: export, backup/restore, transfer, leave, delete', async () => {
    const a = await api.user();
    const b = await api.user();
    const hid = await api.household(a.token);
    const H = `/api/households/${hid}`;
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'A', currency: 'USD', openingBalance: 1000 }, a.token)).body;
    const cat = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, a.token)).body;
    await api.call('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-02', accountId: acc.id, amount: 300, splits: [{ categoryId: cat.id, amount: 300 }] }, a.token);
    await api.call('PUT', `${H}/budgets/2026-01/${cat.id}`, { limit: 1000 }, a.token);
    const ex = await api.call('GET', '/api/me/export', undefined, a.token);
    expect(ex.body.households[0].transactions.length).toBe(1);
    const bk = await api.call('GET', `${H}/backup`, undefined, a.token);
    expect(bk.body.format).toBe('fb-backup/1');
    const rs = await api.call('POST', '/api/households/restore', bk.body, b.token);
    expect(rs.status).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const accs2 = (await api.call('GET', `${H2}/accounts`, undefined, b.token)).body;
    expect(accs2.length).toBe(1);
    expect(accs2[0].id).not.toBe(acc.id);
    expect(accs2[0].balance).toBe(700);
    const bk2 = (await api.call('GET', `${H2}/backup`, undefined, b.token)).body;
    expect(bk2.transactions.length).toBe(1);
    expect(bk2.budgets.length).toBe(1);
    await api.call('POST', `${H}/members`, { email: b.email, role: 'viewer' }, a.token);
    const del = await api.call('DELETE', '/api/me', { password: 'password123' }, a.token);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('OWNER_MUST_TRANSFER');
    expect((await api.call('POST', `${H}/transfer-ownership`, { userId: b.id }, a.token)).status).toBe(200);
    expect((await api.call('POST', `${H}/leave`, {}, b.token)).status).toBe(409);
    expect((await api.call('DELETE', '/api/me', { password: 'wrong' }, a.token)).status).toBe(401);
    expect((await api.call('DELETE', '/api/me', { password: 'password123' }, a.token)).status).toBe(204);
    expect((await api.call('GET', '/api/me', undefined, a.token)).status).toBe(401);
    const mem = (await api.call('GET', `${H}/members`, undefined, b.token)).body;
    expect(mem.length).toBe(1);
  });
});

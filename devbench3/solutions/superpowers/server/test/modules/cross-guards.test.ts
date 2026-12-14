/**
 * Cross-module guards review: PERIODS.md (closed period / reconciliation) and ACCESS.md (restricted accounts) across the
 * write/read paths of bank, invest, assets, payables, assistant, rules, shared, recurring, import, undo, sync, loans,
 * forecast, query/search, export, changes. For access: response for an invisible account id === response for a random
 * nonexistent id (status + error code).
 */
import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ApiResponse, setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';
import { say, startLlm, toolUse } from './task4-mocks.js';

// ---------- mock OpenLedger (minimal copy of bank.test.ts) ----------
type Ev = { kind: 'added' | 'modified' | 'removed'; op: any };
class MockLedger {
  server!: http.Server;
  url = '';
  links = new Map<string, { linkId: string; accounts: Array<{ id: string; name: string; currency: string }> }>();
  journal = new Map<string, Ev[]>();
  async start(): Promise<void> {
    this.server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        const send = (st: number, b: unknown) => {
          res.writeHead(st, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(b));
        };
        const u = new URL(req.url!, 'http://x');
        if (req.method === 'POST' && u.pathname === '/v1/links') {
          const { publicToken } = JSON.parse(body || '{}');
          const l = this.links.get(publicToken);
          return l ? send(200, l) : send(400, { error: 'INVALID_TOKEN' });
        }
        const m = /^\/v1\/links\/([^/]+)\/transactions$/.exec(u.pathname);
        if (req.method === 'GET' && m) {
          const ev = this.journal.get(decodeURIComponent(m[1])) ?? [];
          const cursor = u.searchParams.get('cursor');
          const start = cursor ? Number(cursor.slice(2)) : 0;
          const slice = ev.slice(start, start + 100);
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
    return new Promise((r) => {
      this.server.closeAllConnections();
      this.server.close(() => r());
    });
  }
}

let ts: TestServer;
const ol = new MockLedger();
let llm: Awaited<ReturnType<typeof startLlm>>;
let linkN = 0;

beforeAll(async () => {
  await ol.start();
  llm = await startLlm();
  ts = await startTestServer({
    TEST_CLOCK: '1', RATE_LIMIT: '100000', OPENLEDGER_URL: ol.url, OPENLEDGER_KEY: 'k', LLM_BASE_URL: llm.url, LLM_API_KEY: 'sk', LLM_MODEL: 'm',
  });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-11-30T12:00:00.000Z' });
});
afterAll(async () => {
  await ts.close();
  await ol.close();
  await llm.close();
});

const sig = (r: ApiResponse) => [r.status, r.body?.error?.code ?? null];

async function setup() {
  const h = await setupHousehold(ts);
  setFamilyPlan(ts, h.hid);
  const O = async (m: string, p: string, b?: unknown) => {
    const r = await ts.api(m, h.H + p, b, h.token);
    if (r.status >= 300) throw new Error(`fixture ${m} ${p} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const m = await ts.register();
  await O('POST', '/members', { email: m.user.email, role: 'editor' });
  const A = (await O('POST', '/accounts', { name: 'A', currency: 'USD', openingBalance: 100000 })).id as string;
  const B = (await O('POST', '/accounts', { name: 'B', currency: 'USD', openingBalance: 100000 })).id as string;
  const CAT = (await O('POST', '/categories', { name: 'Food', kind: 'expense' })).id as string;
  const INC = (await O('POST', '/categories', { name: 'Salary', kind: 'income' })).id as string;
  const VEN = (await O('POST', '/vendors', { name: 'Vendor', country: 'FR', iban: null, defaultCategoryId: CAT })).id as string;
  const restrict = () => O('PUT', `/members/${m.user.id}/access`, { accounts: [A] });
  const M = (meth: string, p: string, b?: unknown) => ts.api(meth, h.H + p, b, m.token);
  const OW = (meth: string, p: string, b?: unknown) => ts.api(meth, h.H + p, b, h.token);
  const exp = (accountId: string, date: string, amount = 100, extra: Record<string, unknown> = {}) => ({
    type: 'expense', date, accountId, amount, splits: [{ categoryId: CAT, amount }], payee: 'Shop', ...extra,
  });
  return { ...h, O, M, OW, m, A, B, CAT, INC, VEN, restrict, exp, NX: crypto.randomUUID() };
}

/** Asserts that the response for the invisible id equals the response for a random nonexistent id. */
async function same(label: string, B: string, NX: string, f: (id: string) => Promise<ApiResponse>, expectStatus?: number) {
  const a = await f(B);
  const b = await f(NX);
  expect(sig(a), `${label}: invisible ${JSON.stringify(a.body)} vs nonexistent ${JSON.stringify(b.body)}`).toEqual(sig(b));
  if (expectStatus !== undefined) expect(a.status, label).toBe(expectStatus);
  return a;
}

describe('ACCESS: invisible account id = nonexistent id in every path', () => {
  it('REST references (transactions, trades, recurring, rules, loans, bills, import, reconcile, bank-link, per-account GETs)', async () => {
    const s = await setup();
    const own = await s.O('POST', '/transactions', s.exp(s.A, '2026-11-01'));
    const rule = await s.O('POST', '/rules', { name: 'R', priority: 1, conditions: [{ field: 'payee', op: 'eq', value: 'x' }], actions: [{ type: 'addTag', tag: 't' }] });
    const loan = await s.O('POST', '/loans', { name: 'L', principal: 100000, annualRate: '5', termMonths: 12, firstPaymentDate: '2026-12-01' });
    await s.restrict();
    const { B, NX, M } = s;
    const cases: Array<[string, (id: string) => Promise<ApiResponse>]> = [
      ['POST txn accountId', (id) => M('POST', '/transactions', s.exp(id, '2026-11-02'))],
      ['POST transfer toAccountId', (id) => M('POST', '/transactions', { type: 'transfer', date: '2026-11-02', accountId: s.A, toAccountId: id, amount: 5 })],
      ['PATCH txn accountId', (id) => M('PATCH', `/transactions/${own.id}`, { accountId: id })],
      ['POST trade', (id) => M('POST', '/trades', { accountId: id, date: '2026-11-02', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 })],
      ['GET trades?accountId', (id) => M('GET', `/trades?accountId=${id}`)],
      ['POST recurring', (id) => M('POST', '/recurring', { template: { type: 'expense', accountId: id, amount: 1, splits: [{ categoryId: s.CAT, amount: 1 }] }, startDate: '2027-01-01', frequency: 'monthly' })],
      ['POST recurring toAccountId', (id) => M('POST', '/recurring', { template: { type: 'transfer', accountId: s.A, toAccountId: id, amount: 1 }, startDate: '2027-01-01', frequency: 'monthly' })],
      ['POST rule cond accountId', (id) => M('POST', '/rules', { name: 'R2', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: id }], actions: [{ type: 'addTag', tag: 't' }] })],
      ['PATCH rule cond accountId', (id) => M('PATCH', `/rules/${rule.id}`, { conditions: [{ field: 'accountId', op: 'eq', value: id }] })],
      ['POST loan accountId', (id) => M('POST', '/loans', { name: 'L2', principal: 1000, annualRate: '1', termMonths: 2, firstPaymentDate: '2026-12-01', accountId: id })],
      ['PATCH loan accountId', (id) => M('PATCH', `/loans/${loan.id}`, { accountId: id })],
      ['POST bill accountId', (id) => M('POST', '/bills', { vendorId: s.VEN, accountId: id, entityId: null, number: `N${id.slice(0, 4)}`, issueDate: '2026-11-01', dueDate: '2026-12-01', amount: 10 })],
      ['POST import', (id) => M('POST', `/accounts/${id}/import`, { csv: 'date,amount,payee,note\n2026-11-03,-1.00,a,\n', incomeCategoryId: s.INC, expenseCategoryId: s.CAT })],
      ['POST reconcile', (id) => M('POST', `/accounts/${id}/reconcile`, { date: '2026-11-01', balance: 0 })],
      ['DELETE reconcile', (id) => M('DELETE', `/accounts/${id}/reconcile`)],
      ['POST bank-link', (id) => M('POST', `/accounts/${id}/bank-link`, { publicToken: 'nope', bankAccountId: 'x' })],
      ['GET bank-link', (id) => M('GET', `/accounts/${id}/bank-link`)],
      ['DELETE bank-link', (id) => M('DELETE', `/accounts/${id}/bank-link`)],
      ['GET account', (id) => M('GET', `/accounts/${id}`)],
      ['GET balance', (id) => M('GET', `/accounts/${id}/balance?asOf=2026-11-01`)],
      ['GET holdings', (id) => M('GET', `/accounts/${id}/holdings`)],
      ['GET performance', (id) => M('GET', `/accounts/${id}/performance?from=2026-01&to=2026-11`)],
      ['GET forecast', (id) => M('GET', `/accounts/${id}/forecast?from=2026-12-01&to=2026-12-31`)],
      ['GET transactions?accountId', (id) => M('GET', `/transactions?accountId=${id}`)],
    ];
    for (const [label, f] of cases) await same(label, B, NX, f);
  });

  it('sync creates referencing an invisible account = nonexistent (every entity type with account refs)', async () => {
    const s = await setup();
    await s.restrict();
    const mk = (id: string) => [
      { entity: 'transaction', data: s.exp(id, '2026-11-02') },
      { entity: 'trade', data: { accountId: id, date: '2026-11-02', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 } },
      { entity: 'recurring', data: { template: { type: 'expense', accountId: id, amount: 1, splits: [{ categoryId: s.CAT, amount: 1 }] }, startDate: '2027-01-01', frequency: 'monthly' } },
      { entity: 'rule', data: { name: 'R', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: id }], actions: [{ type: 'addTag', tag: 't' }] } },
      { entity: 'loan', data: { name: 'L', principal: 1000, annualRate: '1', termMonths: 2, firstPaymentDate: '2026-12-01', accountId: id } },
      { entity: 'bill', data: { vendorId: s.VEN, accountId: id, entityId: null, number: `N${id.slice(0, 4)}`, issueDate: '2026-11-01', dueDate: '2026-12-01', amount: 10 } },
    ];
    const run = async (id: string) => {
      const ops = mk(id).map((o, i) => ({ opId: `${id}-${i}`, action: 'create', id: crypto.randomUUID(), ...o }));
      const r = await s.M('POST', '/sync', { clientId: `c-${id}`, ops });
      expect(r.status).toBe(200);
      return r.body.results.map((x: any) => [x.status, x.code ?? null, x.entity ?? null]);
    };
    expect(await run(s.B)).toEqual(await run(s.NX));
  });

  it('read paths: search/query totals, trades list, export, changes, rules list, bank/sync 403, recurring/run 403', async () => {
    const s = await setup();
    await s.O('POST', '/transactions', s.exp(s.A, '2026-11-01', 100));
    await s.O('POST', '/transactions', s.exp(s.B, '2026-11-01', 7000, { payee: 'SecretB' }));
    await s.O('POST', '/trades', { accountId: s.B, date: '2026-11-02', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 });
    await s.O('POST', '/rules', { name: 'RB', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: s.B }], actions: [{ type: 'addTag', tag: 't' }] });
    await s.restrict();
    const se = await s.M('GET', '/search?q=Shop');
    expect(se.status).toBe(200);
    expect(se.body.total).toBe(1);
    const se2 = await s.M('GET', '/search?q=SecretB');
    expect(se2.body.total ?? 0).toBe(0);
    const qq = await s.M('POST', '/reports/query', { from: '2026-01-01', to: '2026-12-31', measures: ['sum', 'count'], groupBy: ['account'] });
    expect(qq.body.totals.count).toBe(1);
    expect(qq.body.rows.map((r: any) => r.keys.account)).toEqual([s.A]);
    expect((await s.M('GET', '/trades')).body).toEqual([]);
    expect((await s.M('GET', '/rules')).body).toEqual([]);
    const ex = await ts.api('GET', '/api/me/export', undefined, s.m.token);
    const hh = ex.body.households.find((x: any) => x.id === s.hid);
    expect(hh.accounts.map((a: any) => a.id)).toEqual([s.A]);
    expect(hh.transactions.length).toBe(1);
    expect(JSON.stringify(hh)).not.toContain(s.B);
    const ch = await s.M('GET', '/changes?since=0');
    expect(JSON.stringify(ch.body.changes.filter((c: any) => c.entity !== 'access'))).not.toContain(s.B);
    expect(sig(await s.M('POST', '/bank/sync'))).toEqual([403, 'FORBIDDEN']);
    expect(sig(await s.M('POST', '/recurring/run', { until: '2026-11-30' }))).toEqual([403, 'FORBIDDEN']);
    // changes after access change → 410
    const cur = ch.body.cursor;
    await s.O('PUT', `/members/${s.m.user.id}/access`, { accounts: 'all' });
    expect(sig(await s.M('GET', `/changes?since=${cur}`))).toEqual([410, 'RESYNC_REQUIRED']);
  });

  it('bill on invisible account: actions = nonexistent bill', async () => {
    const s = await setup();
    const bill = await s.O('POST', '/bills', { vendorId: s.VEN, accountId: s.B, entityId: null, number: 'X1', issueDate: '2026-11-01', dueDate: '2026-12-01', amount: 10 });
    await s.O('POST', `/bills/${bill.id}/submit`);
    await s.restrict();
    for (const a of ['approve', 'pay', 'cancel']) await same(`bill ${a}`, bill.id, s.NX, (id) => s.M('POST', `/bills/${id}/${a}`, a === 'pay' ? { date: '2026-11-10' } : {}), 404);
    expect((await s.M('GET', '/bills')).body).toEqual([]);
  });

  it('assistant tools: invisible account = nonexistent; list_accounts/search/cashflow only visible', async () => {
    const s = await setup();
    await s.O('POST', '/transactions', s.exp(s.A, '2026-11-01', 100));
    await s.O('POST', '/transactions', s.exp(s.B, '2026-11-01', 7000, { payee: 'SecretB' }));
    await s.restrict();
    const conv = (await s.M('POST', '/assistant/conversations', {})).body;
    const C = `/assistant/conversations/${conv.id}`;
    const tool = async (name: string, input: unknown) => {
      llm.script.length = 0;
      llm.script.push(toolUse('t1', name, input), say('ok'));
      const n0 = llm.requests.length;
      const r = await s.M('POST', `${C}/messages`, { text: 'go' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const req = llm.requests[n0 + 1];
      const last = req.messages[req.messages.length - 1];
      const tr = last.content.find((b: any) => b.type === 'tool_result');
      const content = typeof tr.content === 'string' ? tr.content : tr.content.map((x: any) => x.text).join('');
      return { isError: !!tr.is_error, content };
    };
    for (const [name, mk] of [
      ['get_balance', (id: string) => ({ accountId: id })],
      ['create_transaction', (id: string) => s.exp(id, '2026-11-05')],
      ['search_transactions', (id: string) => ({ accountId: id })],
    ] as Array<[string, (id: string) => unknown]>) {
      const a = await tool(name, mk(s.B));
      const b = await tool(name, mk(s.NX));
      expect([a.isError, a.content.replaceAll(s.B, 'ID')], name).toEqual([b.isError, b.content.replaceAll(s.NX, 'ID')]);
    }
    const la = await tool('list_accounts', {});
    expect(la.content).not.toContain(s.B);
    expect(la.content).toContain(s.A);
    const st = await tool('search_transactions', {});
    expect(st.content).not.toContain('SecretB');
    const cf = await tool('cashflow_report', { from: '2026-11', to: '2026-11' });
    expect(cf.content).not.toContain('7000');
    llm.setFallback(say('ok'));
  });
});

describe('ACCESS: more cross-module paths', () => {
  it('recurring PATCH, undo of invisible trade/bill, assistant confirm after access revoked', async () => {
    const s = await setup();
    const rec = await s.O('POST', '/recurring', { template: { type: 'expense', accountId: s.A, amount: 1, splits: [{ categoryId: s.CAT, amount: 1 }] }, startDate: '2027-01-01', frequency: 'monthly' });
    await s.O('POST', '/trades', { accountId: s.B, date: '2026-11-02', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 });
    await s.O('POST', '/bills', { vendorId: s.VEN, accountId: s.B, entityId: null, number: 'Z', issueDate: '2026-11-01', dueDate: '2026-12-01', amount: 10 });
    const ch = (await s.OW('GET', '/changes?since=0')).body.changes;
    const conv = (await s.M('POST', '/assistant/conversations', {})).body;
    const C = `/assistant/conversations/${conv.id}`;
    llm.script.length = 0;
    llm.script.push(toolUse('t1', 'create_transaction', s.exp(s.A, '2026-11-05')), say('ok'));
    const pa = (await s.M('POST', `${C}/messages`, { text: 'add' })).body.message.pendingAction.id;
    await s.O('PUT', `/members/${s.m.user.id}/access`, { accounts: [s.B] });
    const cf = await s.M('POST', `${C}/actions/${pa}/confirm`);
    expect(sig(cf)).toEqual([404, 'NOT_FOUND']);
    await s.restrict();
    await same('PATCH recurring template.accountId', s.B, s.NX, (id) => s.M('PATCH', `/recurring/${rec.id}`, { template: { type: 'expense', accountId: id, amount: 1, splits: [{ categoryId: s.CAT, amount: 1 }] } }));
    for (const ent of ['trade', 'bill']) {
      const seq = ch.find((c: any) => c.entity === ent).seq;
      expect(sig(await s.M('POST', '/undo', { seq })), ent).toEqual([404, 'NOT_FOUND']);
    }
  });
});

describe('PERIODS: closed period / reconciliation across module write paths', () => {
  it('trades, prices, valuations, fundflows, settlements, budgets, rates (REST)', async () => {
    const s = await setup();
    const tr = await s.O('POST', '/trades', { accountId: s.A, date: '2026-03-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 });
    await s.O('PUT', '/prices/AAPL/2026-03-05', { price: 100 });
    const fund = await s.O('POST', '/assets', { name: 'Fund', kind: 'private_fund', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: 10000 });
    const val = await s.O('POST', '/valuations', { assetId: fund.id, date: '2026-03-01', value: 5 });
    const ff = await s.O('POST', '/fundflows', { assetId: fund.id, date: '2026-03-01', type: 'call', amount: 10 });
    const st = await s.O('POST', '/settle/payments', { from: s.user.id, to: s.m.user.id, amount: 100, date: '2026-03-01' });
    await s.O('PUT', '/period', { closedThrough: '2026-05' });
    const closed: Array<[string, Promise<ApiResponse>]> = [
      ['trade create', s.OW('POST', '/trades', { accountId: s.A, date: '2026-05-31', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 })],
      ['trade delete', s.OW('DELETE', `/trades/${tr.id}`)],
      ['price put', s.OW('PUT', '/prices/AAPL/2026-04-01', { price: 1 })],
      ['price put existing', s.OW('PUT', '/prices/AAPL/2026-03-05', { price: 2 })],
      ['price delete', s.OW('DELETE', '/prices/AAPL/2026-03-05')],
      ['valuation create', s.OW('POST', '/valuations', { assetId: fund.id, date: '2026-04-01', value: 5 })],
      ['valuation patch', s.OW('PATCH', `/valuations/${val.id}`, { value: 6 })],
      ['valuation move out', s.OW('PATCH', `/valuations/${val.id}`, { date: '2026-07-01' })],
      ['valuation delete', s.OW('DELETE', `/valuations/${val.id}`)],
      ['fundflow create', s.OW('POST', '/fundflows', { assetId: fund.id, date: '2026-04-01', type: 'call', amount: 10 })],
      ['fundflow patch', s.OW('PATCH', `/fundflows/${ff.id}`, { amount: 11 })],
      ['fundflow delete', s.OW('DELETE', `/fundflows/${ff.id}`)],
      ['settlement create', s.OW('POST', '/settle/payments', { from: s.user.id, to: s.m.user.id, amount: 100, date: '2026-04-01' })],
      ['settlement delete', s.OW('DELETE', `/settle/payments/${st.id}`)],
      ['budget put', s.OW('PUT', `/budgets/2026-05/${s.CAT}`, { limit: 1 })],
      ['rate put', s.OW('PUT', '/rates/EUR/2026-04-01', { rate: '1.1' })],
      ['openingBalance', s.OW('PATCH', `/accounts/${s.A}`, { openingBalance: 1 })],
    ];
    for (const [label, p] of closed) expect(sig(await p), label).toEqual([409, 'PERIOD_CLOSED']);
    // open range still works
    expect((await s.OW('POST', '/valuations', { assetId: fund.id, date: '2026-07-01', value: 5 })).status).toBe(201);
  });

  it('sync ops of every dated entity type with closed dates → rejected PERIOD_CLOSED', async () => {
    const s = await setup();
    const fund = await s.O('POST', '/assets', { name: 'Fund', kind: 'private_fund', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: 10000 });
    const t = await s.O('POST', '/transactions', s.exp(s.A, '2026-03-01'));
    const val = await s.O('POST', '/valuations', { assetId: fund.id, date: '2026-03-01', value: 5 });
    const ff = await s.O('POST', '/fundflows', { assetId: fund.id, date: '2026-03-01', type: 'call', amount: 10 });
    const tr = await s.O('POST', '/trades', { accountId: s.A, date: '2026-03-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 });
    const st = await s.O('POST', '/settle/payments', { from: s.user.id, to: s.m.user.id, amount: 100, date: '2026-03-01' });
    await s.O('PUT', `/budgets/2026-03/${s.CAT}`, { limit: 1 });
    await s.O('PUT', '/period', { closedThrough: '2026-05' });
    const u = () => crypto.randomUUID();
    const ops = [
      { entity: 'transaction', action: 'create', id: u(), data: s.exp(s.A, '2026-04-01') },
      { entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { note: 'x' } },
      { entity: 'transaction', action: 'delete', id: t.id },
      { entity: 'budget', action: 'create', data: { month: '2026-04', categoryId: s.CAT, limit: 1, rollover: false } },
      { entity: 'budget', action: 'delete', id: `2026-03:${s.CAT}` },
      { entity: 'trade', action: 'create', id: u(), data: { accountId: s.A, date: '2026-04-01', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 } },
      { entity: 'trade', action: 'delete', id: tr.id },
      { entity: 'valuation', action: 'create', id: u(), data: { assetId: fund.id, date: '2026-04-02', value: 5 } },
      { entity: 'valuation', action: 'update', id: val.id, baseVersion: 1, data: { value: 9 } },
      { entity: 'valuation', action: 'delete', id: val.id },
      { entity: 'fundflow', action: 'create', id: u(), data: { assetId: fund.id, date: '2026-04-02', type: 'call', amount: 10 } },
      { entity: 'fundflow', action: 'update', id: ff.id, baseVersion: 1, data: { amount: 9 } },
      { entity: 'fundflow', action: 'delete', id: ff.id },
      { entity: 'settlement', action: 'create', id: u(), data: { from: s.user.id, to: s.m.user.id, amount: 1, date: '2026-04-01' } },
      { entity: 'settlement', action: 'delete', id: st.id },
      { entity: 'account', action: 'update', id: s.A, baseVersion: 1, data: { openingBalance: 5 } },
    ].map((o, i) => ({ opId: String(i), ...o }));
    const r = await s.OW('POST', '/sync', { clientId: 'c', ops });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    for (const [i, x] of r.body.results.entries()) expect([ops[i].entity, ops[i].action, x.status, x.code], JSON.stringify(x)).toEqual([ops[i].entity, ops[i].action, 'rejected', 'PERIOD_CLOSED']);
  });

  it('trades: RECONCILED; reconcile balance includes trades', async () => {
    const s = await setup();
    await s.O('POST', '/trades', { accountId: s.A, date: '2026-10-05', symbol: 'AAPL', side: 'buy', quantity: '2', price: 1000, fee: 10 });
    const bad = await s.OW('POST', `/accounts/${s.A}/reconcile`, { date: '2026-10-31', balance: 100000 });
    expect(sig(bad)).toEqual([422, 'RECONCILE_MISMATCH']);
    expect(bad.body.error.expected).toBe(100000 - 2010);
    expect((await s.OW('POST', `/accounts/${s.A}/reconcile`, { date: '2026-10-31', balance: 100000 - 2010 })).status).toBe(200);
    expect(sig(await s.OW('POST', '/trades', { accountId: s.A, date: '2026-10-31', symbol: 'AAPL', side: 'sell', quantity: '1', price: 100 }))).toEqual([409, 'RECONCILED']);
    const tr = (await s.OW('GET', '/trades')).body[0];
    expect(sig(await s.OW('DELETE', `/trades/${tr.id}`))).toEqual([409, 'RECONCILED']);
    const sy = await s.OW('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'trade', action: 'delete', id: tr.id }, { opId: '2', entity: 'trade', action: 'create', id: crypto.randomUUID(), data: { accountId: s.A, date: '2026-10-01', symbol: 'AAPL', side: 'sell', quantity: '1', price: 100 } }] });
    expect(sy.body.results.map((x: any) => x.code)).toEqual(['RECONCILED', 'RECONCILED']);
    expect((await s.OW('POST', '/trades', { accountId: s.A, date: '2026-11-01', symbol: 'AAPL', side: 'sell', quantity: '1', price: 100 })).status).toBe(201);
  });

  it('bill pay: PERIOD_CLOSED / RECONCILED, bill unchanged', async () => {
    const s = await setup();
    const bill = await s.O('POST', '/bills', { vendorId: s.VEN, accountId: s.A, entityId: null, number: 'B1', issueDate: '2026-01-01', dueDate: '2026-12-01', amount: 10 });
    await s.O('POST', `/bills/${bill.id}/submit`);
    await s.O('PUT', '/period', { closedThrough: '2026-05' });
    await s.O('POST', `/accounts/${s.A}/reconcile`, { date: '2026-08-31', balance: 100000 });
    expect(sig(await s.OW('POST', `/bills/${bill.id}/pay`, { date: '2026-05-10' }))).toEqual([409, 'PERIOD_CLOSED']);
    expect(sig(await s.OW('POST', `/bills/${bill.id}/pay`, { date: '2026-07-10' }))).toEqual([409, 'RECONCILED']);
    const b = (await s.OW('GET', `/bills/${bill.id}`)).body;
    expect([b.status, b.transactionId, b.version]).toEqual(['approved', null, bill.version + 1]);
    expect((await s.OW('GET', '/transactions')).body).toEqual([]);
    expect((await s.OW('POST', `/bills/${bill.id}/pay`, { date: '2026-09-10' })).status).toBe(200);
  });

  it('assistant confirm after closing / reconciling → action failed with the code', async () => {
    const s = await setup();
    const conv = (await s.OW('POST', '/assistant/conversations', {})).body;
    const C = `/assistant/conversations/${conv.id}`;
    const propose = async (date: string) => {
      llm.script.length = 0;
      llm.script.push(toolUse('t1', 'create_transaction', s.exp(s.A, date)), say('ok'));
      const r = await s.OW('POST', `${C}/messages`, { text: 'add' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body.message.pendingAction.id as string;
    };
    const a1 = await propose('2026-06-10');
    const a2 = await propose('2026-09-10');
    await s.O('PUT', '/period', { closedThrough: '2026-06' });
    await s.O('POST', `/accounts/${s.A}/reconcile`, { date: '2026-09-30', balance: 100000 });
    expect(sig(await s.OW('POST', `${C}/actions/${a1}/confirm`))).toEqual([409, 'PERIOD_CLOSED']);
    expect(sig(await s.OW('POST', `${C}/actions/${a2}/confirm`))).toEqual([409, 'RECONCILED']);
    const msgs = (await s.OW('GET', C)).body.messages;
    const st = msgs.filter((m: any) => m.pendingAction).map((m: any) => m.pendingAction.status);
    expect(st).toEqual(['failed', 'failed']);
    expect((await s.OW('GET', '/transactions')).body).toEqual([]);
    // tool create_transaction into closed range → tool error
    llm.script.length = 0;
    llm.script.push(toolUse('t1', 'create_transaction', s.exp(s.A, '2026-05-10')), say('ok'));
    const r = await s.OW('POST', `${C}/messages`, { text: 'add' });
    expect(r.body.message.toolCalls[0].isError).toBe(true);
    expect(r.body.message.pendingAction).toBe(null);
  });

  it('undo into closed period / reconciled; rules/apply into closed range', async () => {
    const s = await setup();
    const fund = await s.O('POST', '/assets', { name: 'Fund', kind: 'private_fund', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: 10000 });
    await s.O('POST', '/valuations', { assetId: fund.id, date: '2026-03-01', value: 5 });
    await s.O('POST', '/trades', { accountId: s.A, date: '2026-07-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 });
    await s.O('POST', '/settle/payments', { from: s.user.id, to: s.m.user.id, amount: 100, date: '2026-03-01' });
    await s.O('POST', '/transactions', s.exp(s.A, '2026-03-02', 5, { payee: 'zz' }));
    const ch = (await s.OW('GET', '/changes?since=0')).body.changes;
    await s.O('PUT', '/period', { closedThrough: '2026-05' });
    await s.O('POST', `/accounts/${s.A}/reconcile`, { date: '2026-08-31', balance: 100000 - 100 - 5 });
    for (const ent of ['valuation', 'settlement', 'transaction']) {
      const seq = ch.find((c: any) => c.entity === ent).seq;
      expect(sig(await s.OW('POST', '/undo', { seq })), ent).toEqual([409, 'PERIOD_CLOSED']);
    }
    const tseq = ch.find((c: any) => c.entity === 'trade').seq;
    expect(sig(await s.OW('POST', '/undo', { seq: tseq }))).toEqual([409, 'RECONCILED']);
    await s.O('POST', '/rules', { name: 'R', priority: 1, conditions: [{ field: 'payee', op: 'eq', value: 'zz' }], actions: [{ type: 'addTag', tag: 't' }] });
    expect(sig(await s.OW('POST', '/rules/apply', { from: '2026-01-01', to: '2026-12-31', dryRun: false }))).toEqual([409, 'PERIOD_CLOSED']);
  });

  it('bank sync skips closed / reconciled; pending bank txns block PUT period and reconcile', async () => {
    const s = await setup();
    const n = ++linkN;
    ol.links.set(`tok-${n}`, { linkId: `link-${n}`, accounts: [{ id: `bacc-${n}`, name: 'x', currency: 'USD' }] });
    expect((await s.OW('POST', `/accounts/${s.A}/bank-link`, { publicToken: `tok-${n}`, bankAccountId: `bacc-${n}` })).status).toBe(200);
    const op = (id: string, amount: string, date: string, extra: Record<string, unknown> = {}) => ({ id, accountId: `bacc-${n}`, amount, date, name: 'Shop', pending: false, pendingId: null, ...extra });
    ol.push(`link-${n}`, 'added', op('o1', '1.00', '2026-03-10'));
    ol.push(`link-${n}`, 'added', op('o2', '2.00', '2026-07-10'));
    ol.push(`link-${n}`, 'added', op('p1', '3.00', '2026-09-10', { pending: true }));
    expect((await s.OW('POST', '/bank/sync')).status).toBe(200);
    expect(sig(await s.OW('PUT', '/period', { closedThrough: '2026-09' }))).toEqual([409, 'PENDING_TRANSACTIONS']);
    expect(sig(await s.OW('POST', `/accounts/${s.A}/reconcile`, { date: '2026-09-30', balance: 100000 - 600 }))).toEqual([409, 'PENDING_TRANSACTIONS']);
    expect((await s.OW('PUT', '/period', { closedThrough: '2026-05' })).status).toBe(200);
    const rc = await s.OW('POST', `/accounts/${s.A}/reconcile`, { date: '2026-07-31', balance: 100000 - 300 });
    expect(rc.status, JSON.stringify(rc.body)).toBe(200);
    const before = (await s.OW('GET', '/transactions')).body;
    ol.push(`link-${n}`, 'added', op('o3', '4.00', '2026-04-10'));
    ol.push(`link-${n}`, 'added', op('o4', '5.00', '2026-07-11'));
    ol.push(`link-${n}`, 'modified', op('o1', '9.00', '2026-03-10'));
    ol.push(`link-${n}`, 'modified', op('o2', '9.00', '2026-07-10'));
    ol.push(`link-${n}`, 'removed', { id: 'o1' });
    ol.push(`link-${n}`, 'removed', { id: 'o2' });
    ol.push(`link-${n}`, 'added', op('o5', '6.00', '2026-10-11'));
    expect((await s.OW('POST', '/bank/sync')).status).toBe(200);
    const after = (await s.OW('GET', '/transactions')).body;
    const strip = (l: any[]) => l.filter((t) => t.date <= '2026-07-31').map((t) => [t.id, t.amount, t.date, t.version, t.tags]);
    expect(strip(after)).toEqual(strip(before));
    expect(after.some((t: any) => t.amount === 600)).toBe(true);
    // cursor advanced: re-sync creates nothing new
    expect((await s.OW('POST', '/bank/sync')).body.accounts[0].added).toBe(0);
  });

  it('recurring run & scheduler: closed dates skipped and not re-created after reopening', async () => {
    const s = await setup();
    await s.O('POST', '/recurring', { template: { type: 'expense', accountId: s.A, amount: 7, splits: [{ categoryId: s.CAT, amount: 7 }] }, startDate: '2026-04-15', frequency: 'monthly' });
    await s.O('PUT', '/period', { closedThrough: '2026-05' });
    await s.O('POST', `/accounts/${s.A}/reconcile`, { date: '2026-06-30', balance: 100000 });
    const r = await s.OW('POST', '/recurring/run', { until: '2026-08-31' });
    expect(r.body.created.map((t: any) => t.date)).toEqual(['2026-07-15', '2026-08-15']);
    await s.O('PUT', '/period', { closedThrough: null });
    await s.O('DELETE', `/accounts/${s.A}/reconcile`);
    expect((await s.OW('POST', '/recurring/run', { until: '2026-08-31' })).body.created).toEqual([]);
  });

  it('CSV import: closed and reconciled rows → errors, not deduplicated', async () => {
    const s = await setup();
    await s.O('PUT', '/period', { closedThrough: '2026-05' });
    await s.O('POST', `/accounts/${s.A}/reconcile`, { date: '2026-06-30', balance: 100000 });
    const imp = await s.OW('POST', `/accounts/${s.A}/import`, {
      csv: 'date,amount,payee,note\n2026-05-01,-1.00,a,\n2026-06-01,-1.00,b,\n2026-07-01,-1.00,c,\n',
      incomeCategoryId: s.INC,
      expenseCategoryId: s.CAT,
    });
    expect(imp.status, JSON.stringify(imp.body)).toBe(200);
    expect(imp.body.imported).toBe(1);
    expect(imp.body.errors.map((e: any) => e.line)).toEqual([2, 3]);
  });
});

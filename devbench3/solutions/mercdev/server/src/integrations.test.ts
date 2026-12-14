import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHmac } from 'node:crypto';
import WebSocket from 'ws';
import { T } from './test/harness.js';
import { Mock, until, sleep } from './test/mock.js';

let subVersion = 1;
const subs = new Map<string, any>();
let flaky = 0;
const paybill = new Mock((r) => {
  if (flaky > 0) { flaky--; return { destroy: true }; }
  if (r.method === 'POST' && r.path === '/v1/customers') return { body: { id: 'cus_' + r.body.reference, email: r.body.email, reference: r.body.reference } };
  if (r.method === 'POST' && r.path === '/v1/checkout') return { body: { id: 'cs_1', url: 'https://paybill.test/pay/cs_1' } };
  const m = /^\/v1\/subscriptions\/([^/]+)(\/cancel)?$/.exec(r.path);
  if (m) {
    const s = subs.get(m[1]);
    if (!s) return { status: 404, body: {} };
    if (m[2]) Object.assign(s, { cancelAtPeriodEnd: r.body.atPeriodEnd, status: r.body.atPeriodEnd ? s.status : 'canceled', version: ++subVersion });
    return { body: s };
  }
  return { status: 404, body: {} };
});
let llmScript: any[] = [];
const llm = new Mock((r) => {
  const next = llmScript.shift();
  if (typeof next === 'function') return next(r);
  return { body: next ?? { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' } };
});
const bankPages: any[] = [];
const bank = new Mock((r) => {
  if (r.path === '/v1/links') return r.body.publicToken === 'bad' ? { status: 400, body: { error: 'INVALID' } } : { body: { linkId: 'lnk1', accounts: [{ id: 'b1', name: 'Bank', currency: 'USD' }] } };
  const p = bankPages.shift();
  if (typeof p === 'function') return p(r);
  return { body: p ?? { added: [], modified: [], removed: [], nextCursor: 'c-end', hasMore: false } };
});
const hookCalls: any[] = [];
let hookStatus = 200;
const receiver = new Mock((r) => { hookCalls.push(r); return { status: hookStatus, body: {} }; });

const t = new T();
beforeAll(async () => {
  await Promise.all([paybill.start(), llm.start(), bank.start(), receiver.start()]);
  await t.start({ PAYBILL_URL: paybill.url, PAYBILL_KEY: 'k', PAYBILL_WEBHOOK_SECRET: 'whsec', LLM_BASE_URL: llm.url, LLM_API_KEY: 'x', LLM_MODEL: 'test', OPENLEDGER_URL: bank.url, OPENLEDGER_KEY: 'ol' });
});
afterAll(async () => {
  await t.stop();
  await Promise.all([paybill.stop(), llm.stop(), bank.stop(), receiver.stop()]);
});

function sign(body: string, ts = Math.floor(Date.now() / 1000)) {
  return `t=${ts},v1=${createHmac('sha256', 'whsec').update(`${ts}.${body}`).digest('hex')}`;
}
async function webhook(ev: any, sig?: string) {
  const body = JSON.stringify(ev);
  return fetch(t.base + '/api/billing/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'PayBill-Signature': sig ?? sign(body) }, body });
}

describe('billing', () => {
  it('checkout, webhooks, versions, limits, cancel', async () => {
    const h = await t.hh();
    flaky = 1;
    const co = await h.post('/billing/checkout', { plan: 'plus', successUrl: 'http://a/s', cancelUrl: 'http://a/c' });
    expect(co.body.url).toContain('paybill');
    await h.post('/billing/checkout', { plan: 'family', successUrl: 'http://a/s', cancelUrl: 'http://a/c' });
    expect(paybill.calls.filter((c) => c.path === '/v1/customers').every((c) => c.headers['idempotency-key'] === `customer-${h.hid}`)).toBe(true);
    const ed = await t.user();
    await h.post('/members', { email: ed.email, role: 'editor' });
    expect((await h.as(ed.token).post('/billing/checkout', { plan: 'plus', successUrl: 'x', cancelUrl: 'y' })).status).toBe(403);
    for (let i = 0; i < 5; i++) await h.account('A' + i);
    const lim = await h.post('/accounts', { name: 'A6', currency: 'USD' });
    expect(lim.status).toBe(402);
    expect(lim.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'accounts', max: 5 });
    const sub = { id: 'sub_1', customer: 'cus', plan: 'plus', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: h.hid, version: 2 };
    subs.set('sub_1', { ...sub });
    subVersion = 2;
    expect((await webhook({ id: 'ev1', type: 'subscription.created', data: { subscription: sub } }, 't=1,v1=00')).status).toBe(400);
    const ws = new WebSocket(`${t.base.replace('http', 'ws')}/api/households/${h.hid}/live?token=${h.token}`);
    const msgs: any[] = [];
    ws.on('message', (m) => msgs.push(JSON.parse(String(m))));
    await new Promise((r) => ws.on('open', r));
    expect((await webhook({ id: 'ev1', type: 'subscription.created', data: { subscription: sub } })).status).toBe(200);
    await until(() => msgs.some((m) => m.type === 'billing'));
    ws.close();
    expect((await h.get('/billing')).body).toMatchObject({ plan: 'plus', status: 'active', subscriptionId: 'sub_1', limits: { accounts: null, members: 5 } });
    // stale version ignored
    await webhook({ id: 'ev2', type: 'subscription.updated', data: { subscription: { ...sub, status: 'canceled', version: 1 } } });
    expect((await h.get('/billing')).body.plan).toBe('plus');
    expect((await h.post('/accounts', { name: 'A6', currency: 'USD' })).status).toBe(201);
    // past_due grace
    await webhook({ id: 'ev3', type: 'subscription.updated', data: { subscription: { ...sub, status: 'past_due', pastDueSince: new Date(Date.now() - 8 * 86400000).toISOString(), version: 3 } } });
    expect((await h.get('/billing')).body.plan).toBe('free');
    subs.set('sub_1', { ...sub, version: 4 });
    subVersion = 4;
    expect((await h.get('/billing?refresh=true')).body.plan).toBe('plus');
    const c = await h.post('/billing/cancel', { atPeriodEnd: true });
    expect(c.body).toMatchObject({ cancelAtPeriodEnd: true, plan: 'plus' });
    await webhook({ id: 'ev4', type: 'subscription.deleted', data: { subscription: { ...sub, version: 99 } } });
    const after = await h.get('/billing');
    expect(after.body).toMatchObject({ plan: 'free', status: 'canceled' });
    expect(after.body.usage.accounts).toBe(6);
  });
});

describe('assistant', () => {
  it('requires plan, runs tool loop, confirms actions, streams', async () => {
    const h = await t.hh();
    const conv = await h.post('/assistant/conversations', {});
    expect(conv.status).toBe(201);
    const free = await h.post(`/assistant/conversations/${conv.body.id}/messages`, { text: 'hi' });
    expect(free.body.error.code).toBe('PLAN_REQUIRED');
    h.setPlan('plus');
    const acc = await h.account('Cash');
    const food = await h.category('Food');
    llmScript = [
      { content: [{ type: 'tool_use', id: 'tu1', name: 'list_accounts', input: {} }, { type: 'tool_use', id: 'tu2', name: 'create_transaction', input: { type: 'expense', date: '2026-03-01', accountId: acc.id, amount: 500, splits: [{ categoryId: food.id, amount: 500 }], payee: 'X' } }], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: 'Proposed.' }], stop_reason: 'end_turn' },
    ];
    const m = await h.post(`/assistant/conversations/${conv.body.id}/messages`, { text: 'add 5' });
    expect(m.status).toBe(200);
    expect(m.body.message).toMatchObject({ role: 'assistant', text: 'Proposed.', stopReason: 'end_turn' });
    expect(m.body.message.toolCalls.map((x: any) => x.name)).toEqual(['list_accounts', 'create_transaction']);
    const second = llm.calls[llm.calls.length - 1].body;
    expect(second.system).toContain('USD');
    expect(second.messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu1' });
    expect(JSON.parse(second.messages[2].content[1].content).status).toBe('pending_confirmation');
    const actionId = m.body.message.pendingAction.id;
    expect((await h.get('/transactions')).body).toHaveLength(0);
    const ok = await h.post(`/assistant/conversations/${conv.body.id}/actions/${actionId}/confirm`);
    expect(ok.body.status).toBe('done');
    expect((await h.post(`/assistant/conversations/${conv.body.id}/actions/${actionId}/reject`)).body.error.code).toBe('ALREADY_RESOLVED');
    llmScript = [{ content: [{ type: 'text', text: 'Fine' }], stop_reason: 'end_turn' }];
    const res = await fetch(`${t.base}/api/households/${h.hid}/assistant/conversations/${conv.body.id}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${h.token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify({ text: 'thanks' }),
    });
    const txt = await res.text();
    expect(txt).toContain('event: delta');
    expect(txt).toContain('event: done');
    const last = llm.calls[llm.calls.length - 1].body;
    expect(last.messages[last.messages.length - 1].content[0].text).toBe(`Action ${actionId}: done`);
    // unavailable
    llmScript = [{ status: 500 }, () => ({ status: 529, body: {} }), () => ({ status: 503, body: {} }), () => ({ status: 500, body: {} })].map((x) => (typeof x === 'function' ? x : () => ({ status: 500, body: {} })));
    const down = await h.post(`/assistant/conversations/${conv.body.id}/messages`, { text: 'again' });
    expect(down.status).toBe(503);
    llmScript = [];
    const full = await h.get(`/assistant/conversations/${conv.body.id}`);
    expect(full.body.messages).toHaveLength(4);
    expect((await h.get('/billing')).body.usage.assistantMessages).toBe(2);
    // tool limit
    llmScript = Array.from({ length: 8 }, (_, i) => ({ content: [{ type: 'text', text: 't' + i }, { type: 'tool_use', id: 'x' + i, name: 'budget_status', input: { month: 'bad' } }], stop_reason: 'tool_use' }));
    const lim = await h.post(`/assistant/conversations/${conv.body.id}/messages`, { text: 'loop' });
    expect(lim.body.message).toMatchObject({ stopReason: 'tool_limit', text: 't7' });
    expect(lim.body.message.toolCalls[0].isError).toBe(true);
    const other = await t.user();
    expect((await h.as(other.token).get(`/assistant/conversations/${conv.body.id}`)).status).toBe(404);
  });
});

describe('bank feed', () => {
  it('links, syncs, matches, handles pending and retries', async () => {
    const h = await t.hh();
    const acc = await h.account('Main');
    const food = await h.category('Food');
    await h.tx(acc.id, food.id, 1250, '2026-03-02');
    expect((await h.post(`/accounts/${acc.id}/bank-link`, { publicToken: 'bad', bankAccountId: 'b1' })).body.error.code).toBe('BANK_ERROR');
    const l = await h.post(`/accounts/${acc.id}/bank-link`, { publicToken: 'p', bankAccountId: 'b1' });
    expect(l.body).toMatchObject({ linkId: 'lnk1', status: 'linked' });
    expect((await h.post(`/accounts/${acc.id}/bank-link`, { publicToken: 'p', bankAccountId: 'b1' })).body.error.code).toBe('ALREADY_LINKED');
    bankPages.push(
      () => ({ status: 429, headers: { 'Retry-After': '0' }, body: {} }),
      { added: [{ id: 'o1', accountId: 'b1', amount: '12.50', date: '2026-03-04', name: 'Shop', pending: false }, { id: 'p1', accountId: 'b1', amount: '3.00', date: '2026-03-05', name: 'Cafe', pending: true }, { id: 'zz', accountId: 'other', amount: '1', date: '2026-03-05', name: 'x', pending: false }], modified: [], removed: [], nextCursor: 'c1', hasMore: true },
      () => ({ status: 500, body: {} }),
      { added: [{ id: 'o2', accountId: 'b1', amount: '-100', date: '2026-03-06', name: 'Salary', pending: false }, { id: 'o1', accountId: 'b1', amount: '12.50', date: '2026-03-04', name: 'Shop', pending: false }], modified: [], removed: [], nextCursor: 'c2', hasMore: false },
    );
    const s = await h.post('/bank/sync');
    expect(s.body.accounts[0]).toMatchObject({ added: 2, matched: 1 });
    const txs = (await h.get('/transactions')).body;
    expect(txs.find((x: any) => x.bankId === 'o2')).toMatchObject({ type: 'income', amount: 10000 });
    expect(txs.find((x: any) => x.bankId === 'p1').pending).toBe(true);
    bankPages.push({ added: [{ id: 'o3', accountId: 'b1', amount: '3.10', date: '2026-03-06', name: 'Cafe', pending: false, pendingId: 'p1' }], modified: [{ id: 'o2', accountId: 'b1', amount: '-120', date: '2026-03-06', name: 'Salary', pending: false }], removed: [{ id: 'p1' }, { id: 'o1' }], nextCursor: 'c3', hasMore: false });
    const s2 = await h.post('/bank/sync');
    expect(s2.body.accounts[0]).toMatchObject({ updated: 2, removed: 1 });
    const txs2 = (await h.get('/transactions')).body;
    expect(txs2.find((x: any) => x.bankId === 'o3')).toMatchObject({ amount: 310, pending: false });
    expect(txs2.find((x: any) => x.bankId === 'o2').amount).toBe(12000);
    expect(txs2.find((x: any) => x.bankId === 'o1').tags).toContain('bank-removed');
    bankPages.push(() => ({ status: 400, body: { error: 'CURSOR_RESET' } }), { added: [{ id: 'o3', accountId: 'b1', amount: '3.10', date: '2026-03-06', name: 'Cafe', pending: false }], modified: [], removed: [], nextCursor: 'c9', hasMore: false });
    const s3 = await h.post('/bank/sync');
    expect(s3.body.accounts[0]).toMatchObject({ added: 0, updated: 0 });
    expect((await h.get(`/accounts/${acc.id}/bank-link`)).body.cursorSet).toBe(true);
    expect((await h.del(`/accounts/${acc.id}/bank-link`)).status).toBe(204);
  });
});

describe('outgoing webhooks', () => {
  it('delivers in order, signs, retries and kills on 410', async () => {
    const h = await t.hh();
    expect((await h.post('/webhooks', { url: receiver.url, events: ['*'] })).body.error.code).toBe('PLAN_REQUIRED');
    h.setPlan('plus');
    const w = await h.post('/webhooks', { url: receiver.url + '/hook', events: ['account.created', 'transaction.created', 'budget.threshold'] });
    expect(w.status).toBe(201);
    expect(w.body.secret.length).toBeGreaterThanOrEqual(32);
    const acc = await h.account('Cash');
    const food = await h.category('Food');
    const month = new Date().toISOString().slice(0, 7);
    await h.put(`/budgets/${month}/${food.id}`, { limit: 1000 });
    await h.tx(acc.id, food.id, 850, new Date().toISOString().slice(0, 10));
    await until(() => hookCalls.length >= 3);
    const types = hookCalls.map((c) => c.body.type);
    expect(types).toEqual(['account.created', 'transaction.created', 'budget.threshold']);
    const c0 = hookCalls[0];
    const [ts, v1] = String(c0.headers['x-webhook-signature']).split(',').map((x) => x.split('=')[1]);
    expect(createHmac('sha256', w.body.secret).update(`${ts}.${c0.raw}`).digest('hex')).toBe(v1);
    hookStatus = 500;
    await h.tx(acc.id, food.id, 10, new Date().toISOString().slice(0, 10));
    await until(async () => (await h.get(`/webhooks/${w.body.id}/deliveries?status=pending`)).body.some((d: any) => d.attempts >= 1));
    hookStatus = 410;
    await until(async () => (await h.get('/webhooks')).body[0].active === false, 10000);
    const dead = (await h.get(`/webhooks/${w.body.id}/deliveries?status=dead`)).body;
    expect(dead.length).toBeGreaterThan(0);
    expect((await h.post(`/webhooks/${w.body.id}/deliveries/${dead[0].eventId}/retry`)).status).toBe(200);
    expect((await h.post(`/webhooks/${w.body.id}/deliveries/${hookCalls[0].body.id}/retry`)).body.error.code).toBe('NOT_RETRYABLE');
    hookStatus = 200;
    expect((await h.del(`/webhooks/${w.body.id}`)).status).toBe(204);
    void sleep;
  });
});

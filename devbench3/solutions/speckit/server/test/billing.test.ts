import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Api } from './helpers.js';
import { fakeServer, json, paybillSign, type Fake } from './fakes.js';

let api: Api;
let pb: Fake;
let llm: Fake;
const SECRET = 'whsec_test';
beforeAll(async () => {
  pb = await fakeServer();
  llm = await fakeServer();
  process.env.PAYBILL_URL = pb.url;
  process.env.PAYBILL_KEY = 'pk';
  process.env.PAYBILL_WEBHOOK_SECRET = SECRET;
  process.env.LLM_BASE_URL = llm.url;
  process.env.LLM_API_KEY = 'lk';
  process.env.LLM_MODEL = 'test-model';
  const { startApi } = await import('./helpers.js');
  api = await startApi();
});
afterAll(async () => {
  await api.close();
  await pb.close();
  await llm.close();
});

async function webhook(body: any, sig?: string) {
  const raw = JSON.stringify(body);
  const r = await fetch(`${api.base}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'PayBill-Signature': sig ?? paybillSign(SECRET, raw) }, body: raw });
  return r.status;
}

function sub(hid: string, over: any = {}) {
  return { id: 'sub_1', customer: 'cus_1', plan: 'plus', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: hid, version: 1, ...over };
}

describe('billing', () => {
  it('checkout with flaky paybill, webhooks and limits', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    let customerCalls = 0;
    pb.handler = (r, res) => {
      if (r.path === '/v1/customers') {
        customerCalls++;
        if (customerCalls === 1) {
          res.destroy();
          return;
        }
        return json(res, 200, { id: 'cus_1', email: r.body.email, reference: r.body.reference });
      }
      if (r.path === '/v1/checkout') return json(res, 200, { id: 'cs_1', url: 'https://pay.example/cs_1' });
      if (r.path === '/v1/subscriptions/sub_1') return json(res, 200, sub(hid, { version: 5, plan: 'family' }));
      if (r.path === '/v1/subscriptions/sub_1/cancel') return json(res, 200, sub(hid, { version: 6, plan: 'family', cancelAtPeriodEnd: true }));
      json(res, 404, {});
    };
    const co = await api.call('POST', `${H}/billing/checkout`, { plan: 'plus', successUrl: 'http://a/s', cancelUrl: 'http://a/c' }, o.token);
    expect(co.status).toBe(200);
    expect(co.body.url).toBe('https://pay.example/cs_1');
    const custReqs = pb.requests.filter((r) => r.path === '/v1/customers');
    expect(custReqs.length).toBe(2);
    expect(custReqs[0].headers['idempotency-key']).toBe(custReqs[1].headers['idempotency-key']);
    expect(pb.requests.find((r) => r.path === '/v1/checkout')!.body).toMatchObject({ customer: 'cus_1', plan: 'plus', reference: hid });
    let b = await api.call('GET', `${H}/billing`, undefined, o.token);
    expect(b.body).toMatchObject({ plan: 'free', status: 'none', limits: { accounts: 5, members: 2, importRows: 500 } });
    expect(await webhook({ id: 'ev1', type: 'subscription.created', created: 1, data: { subscription: sub(hid) } }, 't=1,v1=00')).toBe(400);
    expect(await webhook({ id: 'ev1', type: 'subscription.created', created: 1, data: { subscription: sub(hid) } })).toBe(200);
    b = await api.call('GET', `${H}/billing`, undefined, o.token);
    expect(b.body).toMatchObject({ plan: 'plus', status: 'active', subscriptionId: 'sub_1', limits: { accounts: null, assistantMessages: 50 } });
    // stale version ignored
    expect(await webhook({ id: 'ev0', type: 'subscription.updated', created: 1, data: { subscription: sub(hid, { status: 'canceled', version: 0 }) } })).toBe(200);
    expect((await api.call('GET', `${H}/billing`, undefined, o.token)).body.plan).toBe('plus');
    expect(await webhook({ id: 'evx', type: 'unknown.type', data: {} })).toBe(200);
    // refresh pulls version 5 (family)
    b = await api.call('GET', `${H}/billing?refresh=true`, undefined, o.token);
    expect(b.body.plan).toBe('family');
    const c = await api.call('POST', `${H}/billing/cancel`, { atPeriodEnd: true }, o.token);
    expect(c.body).toMatchObject({ plan: 'family', cancelAtPeriodEnd: true });
    // past_due grace
    const old = new Date(Date.now() - 8 * 86400000).toISOString();
    await webhook({ id: 'ev9', type: 'subscription.updated', data: { subscription: sub(hid, { status: 'past_due', pastDueSince: old, version: 9 }) } });
    expect((await api.call('GET', `${H}/billing`, undefined, o.token)).body.plan).toBe('free');
    const e = await api.user();
    expect((await api.call('POST', `${H}/billing/checkout`, { plan: 'plus', successUrl: 'x', cancelUrl: 'y' }, e.token)).status).toBe(404);
  });

  it('assistant tool loop with confirmation', async () => {
    const o = await api.user();
    const hid = await api.household(o.token);
    const H = `/api/households/${hid}`;
    const conv = (await api.call('POST', `${H}/assistant/conversations`, {}, o.token)).body;
    const free = await api.call('POST', `${H}/assistant/conversations/${conv.id}/messages`, { text: 'hi' }, o.token);
    expect(free.status).toBe(402);
    expect(free.body.error.code).toBe('PLAN_REQUIRED');
    await webhook({ id: `ev-${hid}`, type: 'subscription.created', data: { subscription: sub(hid, { id: `sub-${hid}` }) } });
    const acc = (await api.call('POST', `${H}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 500 }, o.token)).body;
    const cat = (await api.call('POST', `${H}/categories`, { name: 'Food', kind: 'expense' }, o.token)).body;
    let step = 0;
    llm.requests.length = 0;
    llm.handler = (r, res) => {
      step++;
      if (step === 1) return json(res, 529, { error: 'overloaded' });
      const msgs = r.body.messages;
      const last = msgs[msgs.length - 1];
      if (typeof last.content === 'string' || last.content.every((b: any) => b.type === 'text')) {
        return json(res, 200, { content: [{ type: 'text', text: 'Let me check.' }, { type: 'tool_use', id: 'tu1', name: 'list_accounts', input: {} }, { type: 'tool_use', id: 'tu2', name: 'create_transaction', input: { type: 'expense', date: '2026-01-05', accountId: acc.id, amount: 100, splits: [{ categoryId: cat.id, amount: 100 }], payee: 'Shop' } }], stop_reason: 'tool_use' });
      }
      return json(res, 200, { content: [{ type: 'text', text: 'Please confirm the transaction.' }], stop_reason: 'end_turn' });
    };
    const m = await api.call('POST', `${H}/assistant/conversations/${conv.id}/messages`, { text: 'Add 1 dollar' }, o.token);
    expect(m.status).toBe(200);
    expect(m.body.message).toMatchObject({ role: 'assistant', text: 'Please confirm the transaction.', stopReason: 'end_turn' });
    expect(m.body.message.toolCalls.map((t: any) => t.name)).toEqual(['list_accounts', 'create_transaction']);
    expect(m.body.message.pendingAction.status).toBe('pending');
    const req2 = llm.requests[llm.requests.length - 1].body;
    expect(req2.model).toBe('test-model');
    expect(req2.system).toContain('USD');
    expect(req2.system).toContain('owner');
    expect(req2.tools.map((t: any) => t.name).sort()).toEqual(['budget_status', 'cashflow_report', 'create_transaction', 'get_balance', 'list_accounts', 'search_transactions']);
    const results = req2.messages[2].content;
    expect(results[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'tu1', is_error: false });
    expect(JSON.parse(results[1].content)).toMatchObject({ status: 'pending_confirmation' });
    expect((await api.call('GET', `${H}/transactions`, undefined, o.token)).body.length).toBe(0);
    const actionId = m.body.message.pendingAction.id;
    const conf = await api.call('POST', `${H}/assistant/conversations/${conv.id}/actions/${actionId}/confirm`, {}, o.token);
    expect(conf.body).toMatchObject({ status: 'done', result: { amount: 100, payee: 'Shop' } });
    expect((await api.call('POST', `${H}/assistant/conversations/${conv.id}/actions/${actionId}/reject`, {}, o.token)).body.error.code).toBe('ALREADY_RESOLVED');
    // next message carries action outcome; SSE
    llm.requests.length = 0;
    llm.handler = (_r, res) => json(res, 200, { content: [{ type: 'text', text: 'Done!' }], stop_reason: 'end_turn' });
    const sse = await fetch(`${api.base}${H}/assistant/conversations/${conv.id}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${o.token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify({ text: 'thanks' }) });
    const text = await sse.text();
    expect(text).toContain('event: delta');
    expect(text).toContain('event: done');
    const sent = llm.requests[0].body.messages;
    expect(sent[sent.length - 1].content[0]).toEqual({ type: 'text', text: `Action ${actionId}: done` });
    const full = await api.call('GET', `${H}/assistant/conversations/${conv.id}`, undefined, o.token);
    expect(full.body.messages.map((x: any) => x.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    // unavailable
    llm.handler = (_r, res) => json(res, 500, {});
    const un = await api.call('POST', `${H}/assistant/conversations/${conv.id}/messages`, { text: 'x' }, o.token);
    expect(un.status).toBe(503);
    expect((await api.call('GET', `${H}/billing`, undefined, o.token)).body.usage.assistantMessages).toBe(2);
    // tool limit
    llm.handler = (_r, res) => json(res, 200, { content: [{ type: 'text', text: 'again' }, { type: 'tool_use', id: 'x', name: 'list_accounts', input: {} }], stop_reason: 'tool_use' });
    llm.requests.length = 0;
    const tl = await api.call('POST', `${H}/assistant/conversations/${conv.id}/messages`, { text: 'loop' }, o.token);
    expect(tl.body.message.stopReason).toBe('tool_limit');
    expect(llm.requests.length).toBe(8);
    const other = await api.user();
    expect((await api.call('GET', `${H}/assistant/conversations/${conv.id}`, undefined, other.token)).status).toBe(404);
  });
});

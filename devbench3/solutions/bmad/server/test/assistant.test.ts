import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { client, newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { db } from '../src/db.js';
import { assistantUsage } from '../src/plan.js';
import { deleteUserConversations, exportConversations } from '../src/modules/assistant.js';

// ---------- scripted fake LLM ----------
type Scripted = { status?: number; body: unknown; delayMs?: number } | 'drop';
interface Recorded {
  headers: http.IncomingHttpHeaders;
  path: string;
  body: any;
}

class FakeLlm {
  queue: Scripted[] = [];
  fallback: Scripted | null = null;
  requests: Recorded[] = [];
  server: http.Server;
  url = '';
  constructor() {
    this.server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body: any = raw;
        try {
          body = JSON.parse(raw);
        } catch {}
        this.requests.push({ headers: req.headers, path: req.url ?? '', body });
        const next = this.queue.shift() ?? this.fallback ?? { status: 500, body: { error: 'no script' } };
        if (next === 'drop') {
          req.socket.destroy();
          return;
        }
        const reply = () => {
          const payload = typeof next.body === 'string' ? next.body : JSON.stringify(next.body);
          res.writeHead(next.status ?? 200, { 'content-type': 'application/json' });
          res.end(payload);
        };
        if (next.delayMs) setTimeout(reply, next.delayMs);
        else reply();
      });
    });
  }
  async start(): Promise<void> {
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }
  reset(): void {
    this.queue = [];
    this.fallback = null;
    this.requests = [];
  }
  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((r) => this.server.close(() => r()));
  }
}

const textResp = (text: string, extra: object = {}) => ({
  body: { id: 'msg_x', type: 'message', role: 'assistant', model: 'm', content: [{ type: 'text', text }], stop_reason: 'end_turn', ...extra },
});
let tuN = 0;
const toolResp = (calls: { name: string; input: unknown }[], text?: string) => ({
  body: {
    id: 'msg_t',
    type: 'message',
    role: 'assistant',
    content: [...(text ? [{ type: 'text', text }] : []), ...calls.map((c) => ({ type: 'tool_use', id: `tu_${++tuN}`, name: c.name, input: c.input }))],
    stop_reason: 'tool_use',
  },
});

// ---------- helpers ----------
let ts: TestServer;
const llm = new FakeLlm();

function setPlan(hid: string, plan: 'plus' | 'family'): void {
  const sub = {
    id: 'sub_' + hid,
    customer: 'c',
    plan,
    status: 'active',
    currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    cancelAtPeriodEnd: false,
    pastDueSince: null,
    reference: hid,
    version: 1,
  };
  db().immediate(() =>
    db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v", hid, JSON.stringify(sub)),
  );
}

async function setup(plan: 'plus' | 'free' = 'plus') {
  const h = await newHousehold(ts.base);
  if (plan !== 'free') setPlan(h.hid, plan);
  const acc = (await h.u.post(`${h.H}/accounts`, { name: 'Cash', currency: 'USD', openingBalance: 10000 })).body;
  const cat = (await h.u.post(`${h.H}/categories`, { name: 'Food', kind: 'expense' })).body;
  const conv = (await h.u.post(`${h.H}/assistant/conversations`, {})).body;
  const C = `${h.H}/assistant/conversations/${conv.id}`;
  return { ...h, acc, cat, conv, C };
}

async function addMember(H: string, owner: ReturnType<typeof client>, role: 'editor' | 'viewer') {
  const m = await newUser(ts.base);
  const r = await owner.post(`${H}/members`, { email: m.email, role });
  expect(r.status).toBe(201);
  return m;
}

function txInput(accountId: string, categoryId: string, date = '2026-03-10', amount = 1500) {
  return { type: 'expense', date, accountId, amount, splits: [{ categoryId, amount }], payee: 'Shop', note: '' };
}

async function sse(url: string, token: string, body: unknown): Promise<{ status: number; events: { event: string; data: any }[]; contentType: string | null }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const events = text
    .split('\n\n')
    .filter((b) => b.trim())
    .map((b) => {
      const ev = /^event: (.*)$/m.exec(b)?.[1] ?? '';
      const data = /^data: (.*)$/m.exec(b)?.[1] ?? 'null';
      return { event: ev, data: JSON.parse(data) };
    });
  return { status: res.status, events, contentType: res.headers.get('content-type') };
}

beforeAll(async () => {
  await llm.start();
  ts = await startTestServer({ LLM_BASE_URL: llm.url, LLM_API_KEY: 'test-key', LLM_MODEL: 'claude-test' });
  await client(ts.base).put('/api/__test/clock', { now: '2026-03-15T12:00:00.000Z' });
});

afterAll(async () => {
  await ts.close();
  await llm.close();
});

beforeEach(() => llm.reset());

describe('assistant conversations', () => {
  it('creates, lists newest first, and hides conversations of other users', async () => {
    const s = await setup();
    const c2 = (await s.u.post(`${s.H}/assistant/conversations`, {})).body;
    expect(c2).toEqual({ id: expect.any(String), createdAt: expect.stringMatching(/^2026-03-15T12:00:/) });
    const list = await s.u.get(`${s.H}/assistant/conversations`);
    expect(list.body.map((c: any) => c.id)).toEqual([c2.id, s.conv.id]);
    const g = await s.u.get(s.C);
    expect(g.status).toBe(200);
    expect(g.body).toEqual({ id: s.conv.id, messages: [] });

    const other = await addMember(s.H, s.u, 'editor');
    expect((await other.get(s.C)).status).toBe(404);
    expect((await other.get(`${s.H}/assistant/conversations`)).body).toEqual([]);
    const pm = await other.post(`${s.C}/messages`, { text: 'hi' });
    expect(pm.status).toBe(404);
    expect(pm.body.error.code).toBe('NOT_FOUND');
    const stranger = await newUser(ts.base);
    expect((await stranger.get(s.C)).status).toBe(404);
    expect(llm.requests.length).toBe(0);
  });

  it('runs the tool loop with exact request format and persists both messages', async () => {
    const s = await setup();
    llm.queue.push(toolResp([{ name: 'list_accounts', input: {} }]), textResp('You have one account.'));
    const usage0 = assistantUsage(s.hid);
    const r = await s.u.post(`${s.C}/messages`, { text: 'What accounts do I have?' });
    expect(r.status).toBe(200);
    expect(r.body.message).toEqual({
      id: expect.any(String),
      role: 'assistant',
      text: 'You have one account.',
      toolCalls: [{ name: 'list_accounts', input: {}, isError: false }],
      pendingAction: null,
      stopReason: 'end_turn',
    });
    expect(assistantUsage(s.hid)).toBe(usage0 + 1);

    expect(llm.requests.length).toBe(2);
    const [q1, q2] = llm.requests;
    expect(q1.path).toBe('/v1/messages');
    expect(q1.headers['x-api-key']).toBe('test-key');
    expect(q1.headers['anthropic-version']).toBe('2023-06-01');
    expect(q1.headers['content-type']).toContain('application/json');
    expect(q1.body.model).toBe('claude-test');
    expect(q1.body.max_tokens).toBeGreaterThanOrEqual(512);
    expect('stream' in q1.body).toBe(false);
    expect(typeof q1.body.system).toBe('string');
    expect(q1.body.system).toContain('USD');
    expect(q1.body.system).toContain('2026-03-15');
    expect(q1.body.system).toContain('owner');
    expect(q1.body.system).not.toContain('Cash');
    expect(q1.body.tools.map((t: any) => t.name)).toEqual([
      'list_accounts', 'get_balance', 'search_transactions', 'cashflow_report', 'budget_status', 'create_transaction',
    ]);
    for (const t of q1.body.tools) {
      expect(typeof t.description).toBe('string');
      expect(t.input_schema.type).toBe('object');
    }
    expect(q1.body.messages).toEqual([{ role: 'user', content: 'What accounts do I have?' }]);
    expect(q2.body.messages.length).toBe(3);
    expect(q2.body.messages[1].role).toBe('assistant');
    expect(q2.body.messages[1].content[0].type).toBe('tool_use');
    const tr = q2.body.messages[2];
    expect(tr.role).toBe('user');
    expect(tr.content).toEqual([{ type: 'tool_result', tool_use_id: q2.body.messages[1].content[0].id, content: expect.any(String), is_error: false }]);
    expect(JSON.parse(tr.content[0].content)).toEqual([{ id: s.acc.id, name: 'Cash', currency: 'USD', balance: 10000 }]);

    const g = await s.u.get(s.C);
    expect(g.body.messages).toEqual([
      { id: expect.any(String), role: 'user', text: 'What accounts do I have?', toolCalls: [], pendingAction: null, stopReason: null },
      r.body.message,
    ]);

    // history is replayed on the next message
    llm.queue.push(textResp('Again.'));
    expect((await s.u.post(`${s.C}/messages`, { text: 'And now?' })).status).toBe(200);
    const q3 = llm.requests[2];
    expect(q3.body.messages.length).toBe(5);
    expect(q3.body.messages[3]).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'You have one account.' }] });
    expect(q3.body.messages[4]).toEqual({ role: 'user', content: 'And now?' });
  });

  it('executes several tool calls in order with one tool_result each; errors and validation', async () => {
    const s = await setup();
    await s.u.post(`${s.H}/transactions`, txInput(s.acc.id, s.cat.id, '2026-03-01', 500));
    await s.u.post(`${s.H}/transactions`, { ...txInput(s.acc.id, s.cat.id, '2026-03-02', 700), payee: 'Big MARKET', note: 'weekly' });
    await s.u.post(`${s.H}/transactions`, { ...txInput(s.acc.id, s.cat.id, '2026-03-03', 900), payee: 'Cafe', note: 'Market day' });
    await s.u.put(`${s.H}/budgets/2026-03/${s.cat.id}`, { limit: 5000, rollover: false });
    llm.queue.push(
      toolResp([
        { name: 'get_balance', input: { accountId: s.acc.id } },
        { name: 'get_balance', input: { accountId: s.acc.id, asOf: '2026-03-01' } },
        { name: 'search_transactions', input: { text: 'market' } },
        { name: 'search_transactions', input: { limit: 1 } },
        { name: 'cashflow_report', input: { from: '2026-03-01', to: '2026-03' } },
        { name: 'budget_status', input: { month: '2026-03' } },
        { name: 'get_balance', input: { accountId: 'nope' } },
        { name: 'search_transactions', input: { limit: 51 } },
        { name: 'delete_everything', input: {} },
        { name: 'get_balance', input: { accountId: 5 } },
        { name: 'budget_status', input: 'x' },
      ]),
      textResp('done'),
    );
    const r = await s.u.post(`${s.C}/messages`, { text: 'report' });
    expect(r.status).toBe(200);
    expect(r.body.message.toolCalls.map((c: any) => [c.name, c.isError])).toEqual([
      ['get_balance', false], ['get_balance', false], ['search_transactions', false], ['search_transactions', false],
      ['cashflow_report', false], ['budget_status', false], ['get_balance', true], ['search_transactions', true],
      ['delete_everything', true], ['get_balance', true], ['budget_status', true],
    ]);
    const req = llm.requests[1].body.messages;
    const uses = req[1].content;
    const results = req[2].content;
    expect(results.length).toBe(11);
    results.forEach((x: any, i: number) => expect(x.tool_use_id).toBe(uses[i].id));
    const parsed = results.map((x: any) => JSON.parse(x.content));
    expect(parsed[0]).toEqual({ accountId: s.acc.id, currency: 'USD', balance: 10000 - 2100 });
    expect(parsed[1]).toEqual({ accountId: s.acc.id, currency: 'USD', balance: 9500 });
    expect(parsed[2].map((t: any) => t.date)).toEqual(['2026-03-03', '2026-03-02']);
    expect(parsed[3].map((t: any) => t.date)).toEqual(['2026-03-03']);
    expect(parsed[4]).toEqual([{ month: '2026-03', income: 0, expense: 2100, net: -2100 }]);
    expect(parsed[5][0]).toMatchObject({ categoryId: s.cat.id, limit: 5000, spent: 2100 });
    expect(parsed[6]).toEqual({ error: { code: 'NOT_FOUND' } });
    expect(parsed[7]).toEqual({ error: { code: 'VALIDATION' } });
    expect(parsed[8]).toEqual({ error: { code: 'VALIDATION' } });
    expect(parsed[9]).toEqual({ error: { code: 'VALIDATION' } });
    expect(parsed[10]).toEqual({ error: { code: 'VALIDATION' } });
    expect(results[6].is_error).toBe(true);
  });

  it('stops after 8 LLM calls with stopReason tool_limit', async () => {
    const s = await setup();
    llm.fallback = toolResp([{ name: 'list_accounts', input: {} }], 'Still thinking. ');
    const r = await s.u.post(`${s.C}/messages`, { text: 'loop forever' });
    expect(r.status).toBe(200);
    expect(llm.requests.length).toBe(8);
    expect(r.body.message.stopReason).toBe('tool_limit');
    expect(r.body.message.text).toBe('Still thinking. ');
    expect(r.body.message.toolCalls.length).toBe(7);
    // history stays valid: next request ends with assistant turn without tool_use, then the new user turn
    llm.fallback = null;
    llm.queue.push(textResp('ok'));
    expect((await s.u.post(`${s.C}/messages`, { text: 'next' })).status).toBe(200);
    const msgs = llm.requests[8].body.messages;
    const lastAssistant = msgs[msgs.length - 2];
    expect(lastAssistant.role).toBe('assistant');
    expect(lastAssistant.content.every((b: any) => b.type !== 'tool_use')).toBe(true);
    for (let i = 0; i < msgs.length; i++) {
      if (msgs[i].role === 'assistant' && Array.isArray(msgs[i].content) && msgs[i].content.some((b: any) => b.type === 'tool_use')) {
        expect(msgs[i + 1].content.filter((b: any) => b.type === 'tool_result').length).toBe(msgs[i].content.filter((b: any) => b.type === 'tool_use').length);
      }
    }
  });

  it('validates text', async () => {
    const s = await setup();
    expect((await s.u.post(`${s.C}/messages`, { text: '' })).status).toBe(400);
    expect((await s.u.post(`${s.C}/messages`, { text: 'x'.repeat(4001) })).status).toBe(400);
    expect((await s.u.post(`${s.C}/messages`, { text: 5 })).status).toBe(400);
    expect(llm.requests.length).toBe(0);
  });
});

describe('pending actions', () => {
  it('editor: create_transaction becomes a pending action; confirm creates the tx with audit source assistant', async () => {
    const s = await setup();
    const ed = await addMember(s.H, s.u, 'editor');
    const conv = (await ed.post(`${s.H}/assistant/conversations`, {})).body;
    const C = `${s.H}/assistant/conversations/${conv.id}`;
    const input = txInput(s.acc.id, s.cat.id);
    llm.queue.push(toolResp([{ name: 'create_transaction', input }]), textResp('Please confirm.'));
    const r = await ed.post(`${C}/messages`, { text: 'Add 15 USD at Shop' });
    expect(r.status).toBe(200);
    const tr = llm.requests[1].body.messages[2].content[0];
    expect(tr.is_error).toBe(false);
    const res = JSON.parse(tr.content);
    expect(res).toEqual({ status: 'pending_confirmation', actionId: expect.any(String) });
    expect(r.body.message.pendingAction).toEqual({ id: res.actionId, status: 'pending', input });
    expect((await s.u.get(`${s.H}/transactions`)).body).toEqual([]);

    // other user cannot confirm (conversation is private)
    expect((await s.u.post(`${C}/actions/${res.actionId}/confirm`)).status).toBe(404);
    expect((await ed.post(`${C}/actions/nope/confirm`)).status).toBe(404);

    const c = await ed.post(`${C}/actions/${res.actionId}/confirm`);
    expect(c.status).toBe(200);
    expect(c.body.status).toBe('done');
    expect(c.body.result).toMatchObject({ amount: 1500, accountId: s.acc.id, payee: 'Shop' });
    const txs = (await s.u.get(`${s.H}/transactions`)).body;
    expect(txs.map((t: any) => t.id)).toEqual([c.body.result.id]);
    const entries = db()
      .all<{ entry: string }>('SELECT entry FROM audit WHERE hid = ? ORDER BY n', s.hid)
      .map((e) => JSON.parse(e.entry))
      .filter((e: any) => e.entity === 'transaction');
    expect(entries.length).toBe(1);
    expect(entries[0]).toMatchObject({ source: 'assistant', actor: ed.userId, action: 'create' });

    const again = await ed.post(`${C}/actions/${res.actionId}/confirm`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_RESOLVED');
    expect((await ed.post(`${C}/actions/${res.actionId}/reject`)).body.error.code).toBe('ALREADY_RESOLVED');

    const g = await ed.get(C);
    expect(g.body.messages[1].pendingAction).toEqual({ id: res.actionId, status: 'done', input });

    // outcome reported at the start of the next user turn, exactly once
    llm.queue.push(textResp('Great.'), textResp('Ok.'));
    await ed.post(`${C}/messages`, { text: 'thanks' });
    const turn = llm.requests[2].body.messages.at(-1);
    expect(turn).toEqual({ role: 'user', content: [{ type: 'text', text: `Action ${res.actionId}: done` }, { type: 'text', text: 'thanks' }] });
    await ed.post(`${C}/messages`, { text: 'bye' });
    expect(llm.requests[3].body.messages.at(-1)).toEqual({ role: 'user', content: 'bye' });
  });

  it('reject; invalid proposals are rejected by REST rules without storing an action', async () => {
    const s = await setup();
    const good = txInput(s.acc.id, s.cat.id);
    llm.queue.push(
      toolResp([
        { name: 'create_transaction', input: good },
        { name: 'create_transaction', input: { ...good, accountId: 'missing' } },
        { name: 'create_transaction', input: { ...good, amount: -5 } },
      ]),
      textResp('ok'),
    );
    const r = await s.u.post(`${s.C}/messages`, { text: 'add' });
    const results = llm.requests[1].body.messages[2].content.map((x: any) => [x.is_error, JSON.parse(x.content)]);
    expect(results[0][0]).toBe(false);
    expect(results[1]).toEqual([true, { error: { code: 'NOT_FOUND' } }]);
    expect(results[2]).toEqual([true, { error: { code: 'VALIDATION' } }]);
    const actionId = results[0][1].actionId;
    expect(r.body.message.pendingAction.id).toBe(actionId);
    const rj = await s.u.post(`${s.C}/actions/${actionId}/reject`);
    expect(rj.status).toBe(200);
    expect(rj.body).toEqual({ status: 'rejected' });
    expect((await s.u.post(`${s.C}/actions/${actionId}/confirm`)).status).toBe(409);
    expect((await s.u.get(`${s.H}/transactions`)).body).toEqual([]);
    llm.queue.push(textResp('noted'));
    await s.u.post(`${s.C}/messages`, { text: 'next' });
    expect(llm.requests[2].body.messages.at(-1).content[0]).toEqual({ type: 'text', text: `Action ${actionId}: rejected` });
  });

  it('viewer gets FORBIDDEN from create_transaction and no action is stored', async () => {
    const s = await setup();
    const v = await addMember(s.H, s.u, 'viewer');
    const conv = (await v.post(`${s.H}/assistant/conversations`, {})).body;
    const C = `${s.H}/assistant/conversations/${conv.id}`;
    llm.queue.push(toolResp([{ name: 'create_transaction', input: txInput(s.acc.id, s.cat.id) }]), textResp('cannot'));
    const r = await v.post(`${C}/messages`, { text: 'add' });
    expect(r.status).toBe(200);
    expect(llm.requests[0].body.system).toContain('viewer');
    const tr = llm.requests[1].body.messages[2].content[0];
    expect(tr.is_error).toBe(true);
    expect(JSON.parse(tr.content)).toEqual({ error: { code: 'FORBIDDEN' } });
    expect(r.body.message.pendingAction).toBeNull();
    expect(r.body.message.toolCalls).toEqual([{ name: 'create_transaction', input: txInput(s.acc.id, s.cat.id), isError: true }]);
    expect(db().get<{ c: number }>('SELECT COUNT(*) AS c FROM asst_action WHERE conv_id = ?', conv.id)!.c).toBe(0);
  });

  it('confirm failing REST rules marks the action failed and reports the code (closed period, demoted user)', async () => {
    const s = await setup();
    const ed = await addMember(s.H, s.u, 'editor');
    const conv = (await ed.post(`${s.H}/assistant/conversations`, {})).body;
    const C = `${s.H}/assistant/conversations/${conv.id}`;
    llm.queue.push(
      toolResp([
        { name: 'create_transaction', input: txInput(s.acc.id, s.cat.id, '2026-02-10') },
        { name: 'create_transaction', input: txInput(s.acc.id, s.cat.id, '2026-03-12') },
      ]),
      textResp('confirm both'),
    );
    await ed.post(`${C}/messages`, { text: 'add two' });
    const [a1, a2] = llm.requests[1].body.messages[2].content.map((x: any) => JSON.parse(x.content).actionId);
    db().immediate(() => db().run("UPDATE households SET closed_through = '2026-02' WHERE id = ?", s.hid));
    const f1 = await ed.post(`${C}/actions/${a1}/confirm`);
    expect(f1.status).toBe(409);
    expect(f1.body.error.code).toBe('PERIOD_CLOSED');
    // demoted before confirming the second one -> rights at confirmation time
    expect((await s.u.patch(`${s.H}/members/${ed.userId}`, { role: 'viewer' })).status).toBe(200);
    const f2 = await ed.post(`${C}/actions/${a2}/confirm`);
    expect(f2.status).toBe(403);
    expect(f2.body.error.code).toBe('FORBIDDEN');
    expect((await ed.post(`${C}/actions/${a1}/confirm`)).body.error.code).toBe('ALREADY_RESOLVED');
    const st = db().all<{ id: string; status: string; code: string }>('SELECT id, status, code FROM asst_action WHERE conv_id = ?', conv.id);
    expect(Object.fromEntries(st.map((x) => [x.id, [x.status, x.code]]))).toEqual({ [a1]: ['failed', 'PERIOD_CLOSED'], [a2]: ['failed', 'FORBIDDEN'] });
    const g = await ed.get(C);
    expect(g.body.messages[1].pendingAction).toMatchObject({ id: a2, status: 'failed' });
    expect((await s.u.get(`${s.H}/transactions`)).body).toEqual([]);
    llm.queue.push(textResp('sorry'));
    await ed.post(`${C}/messages`, { text: 'what happened?' });
    expect(llm.requests[2].body.messages.at(-1).content).toEqual([
      { type: 'text', text: `Action ${a1}: failed PERIOD_CLOSED` },
      { type: 'text', text: `Action ${a2}: failed FORBIDDEN` },
      { type: 'text', text: 'what happened?' },
    ]);
  });
});

describe('restricted access', () => {
  it('tools see only visible accounts and transactions', async () => {
    const s = await setup();
    const accB = (await s.u.post(`${s.H}/accounts`, { name: 'Secret', currency: 'USD', openingBalance: 999 })).body;
    await s.u.post(`${s.H}/transactions`, { ...txInput(s.acc.id, s.cat.id, '2026-03-01', 100), payee: 'Visible shop' });
    await s.u.post(`${s.H}/transactions`, { ...txInput(accB.id, s.cat.id, '2026-03-02', 200), payee: 'Hidden shop' });
    const ed = await addMember(s.H, s.u, 'editor');
    db().immediate(() => db().run('UPDATE members SET accounts = ? WHERE hid = ? AND user_id = ?', JSON.stringify([s.acc.id]), s.hid, ed.userId));
    const conv = (await ed.post(`${s.H}/assistant/conversations`, {})).body;
    llm.queue.push(
      toolResp([
        { name: 'list_accounts', input: {} },
        { name: 'get_balance', input: { accountId: accB.id } },
        { name: 'search_transactions', input: { text: 'shop' } },
        { name: 'search_transactions', input: { accountId: accB.id } },
        { name: 'cashflow_report', input: { from: '2026-03', to: '2026-03' } },
        { name: 'create_transaction', input: txInput(accB.id, s.cat.id) },
      ]),
      textResp('ok'),
    );
    const r = await ed.post(`${s.H}/assistant/conversations/${conv.id}/messages`, { text: 'show' });
    expect(r.status).toBe(200);
    const res = llm.requests[1].body.messages[2].content.map((x: any) => JSON.parse(x.content));
    expect(res[0]).toEqual([{ id: s.acc.id, name: 'Cash', currency: 'USD', balance: 9900 }]);
    expect(res[1]).toEqual({ error: { code: 'NOT_FOUND' } });
    expect(res[2].map((t: any) => t.payee)).toEqual(['Visible shop']);
    expect(res[3]).toEqual([]);
    expect(res[4]).toEqual([{ month: '2026-03', income: 0, expense: 100, net: -100 }]);
    expect(res[5]).toEqual({ error: { code: 'NOT_FOUND' } });
  });
});

describe('plan limits, LLM failures, BUSY', () => {
  it('free -> PLAN_REQUIRED; plus at 50 -> PLAN_LIMIT', async () => {
    const f = await setup('free');
    const r = await f.u.post(`${f.C}/messages`, { text: 'hi' });
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('PLAN_REQUIRED');
    const p = await setup();
    const month = '2026-03';
    db().immediate(() => db().run('INSERT INTO assistant_usage (hid, month, count) VALUES (?, ?, 50)', p.hid, month));
    const l = await p.u.post(`${p.C}/messages`, { text: 'hi' });
    expect(l.status).toBe(402);
    expect(l.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'assistantMessages', max: 50 });
    // SSE request gets the same plain HTTP error
    const e = await sse(`${ts.base}${p.C}/messages`, p.u.token!, { text: 'hi' });
    expect(e.status).toBe(402);
    expect(llm.requests.length).toBe(0);
  });

  it('LLM 529/500 three times -> 503, nothing saved, usage unchanged; ≤3 attempts', async () => {
    const s = await setup();
    llm.queue.push({ status: 529, body: { type: 'error' } }, { status: 500, body: {} }, { status: 529, body: {} }, textResp('never'));
    const r = await s.u.post(`${s.C}/messages`, { text: 'hi' });
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('ASSISTANT_UNAVAILABLE');
    expect(llm.requests.length).toBe(3);
    expect(assistantUsage(s.hid)).toBe(0);
    expect((await s.u.get(s.C)).body.messages).toEqual([]);
    // dropped sockets and unparsable bodies too
    llm.reset();
    llm.queue.push('drop', { status: 200, body: 'not json' }, 'drop');
    const d = await s.u.post(`${s.C}/messages`, { text: 'hi' });
    expect(d.status).toBe(503);
    expect(llm.requests.length).toBe(3);
    // lease released after errors: retry succeeds on 2nd attempt
    llm.reset();
    llm.queue.push({ status: 429, body: {} }, textResp('back'));
    const ok2 = await s.u.post(`${s.C}/messages`, { text: 'hi' });
    expect(ok2.status).toBe(200);
    expect(ok2.body.message.text).toBe('back');
    expect(llm.requests.length).toBe(2);
    expect(assistantUsage(s.hid)).toBe(1);
  });

  it('LLM failure in the middle of a tool loop persists nothing (no actions, no outcomes consumed)', async () => {
    const s = await setup();
    llm.queue.push(toolResp([{ name: 'create_transaction', input: txInput(s.acc.id, s.cat.id) }]), 'drop', 'drop', 'drop');
    const r = await s.u.post(`${s.C}/messages`, { text: 'add' });
    expect(r.status).toBe(503);
    expect(db().get<{ c: number }>('SELECT COUNT(*) AS c FROM asst_action WHERE conv_id = ?', s.conv.id)!.c).toBe(0);
    expect(db().get<{ c: number }>('SELECT COUNT(*) AS c FROM asst_api WHERE conv_id = ?', s.conv.id)!.c).toBe(0);
  });

  it('non-retryable LLM 400 fails fast with 503', async () => {
    const s = await setup();
    llm.queue.push({ status: 400, body: { error: 'bad' } });
    const r = await s.u.post(`${s.C}/messages`, { text: 'hi' });
    expect(r.status).toBe(503);
    expect(llm.requests.length).toBe(1);
  });

  it('two concurrent messages in one conversation: one 200, other 409 BUSY', async () => {
    const s = await setup();
    llm.fallback = { ...textResp('slow'), delayMs: 400 };
    const [a, b] = await Promise.all([s.u.post(`${s.C}/messages`, { text: 'one' }), s.u.post(`${s.C}/messages`, { text: 'two' })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect([a, b].find((x) => x.status === 409)!.body.error.code).toBe('BUSY');
    expect(assistantUsage(s.hid)).toBe(1);
    // a different conversation is not blocked
    const c2 = (await s.u.post(`${s.H}/assistant/conversations`, {})).body;
    const [x, y] = await Promise.all([
      s.u.post(`${s.C}/messages`, { text: 'three' }),
      s.u.post(`${s.H}/assistant/conversations/${c2.id}/messages`, { text: 'four' }),
    ]);
    expect([x.status, y.status]).toEqual([200, 200]);
  });
});

describe('SSE', () => {
  it('streams tool, delta and done events', async () => {
    const s = await setup();
    llm.queue.push(toolResp([{ name: 'list_accounts', input: {} }]), textResp('Here you go.'));
    const r = await sse(`${ts.base}${s.C}/messages`, s.u.token!, { text: 'accounts?' });
    expect(r.status).toBe(200);
    expect(r.contentType).toContain('text/event-stream');
    expect(r.events.map((e) => e.event)).toEqual(['tool', 'delta', 'done']);
    expect(r.events[0].data).toEqual({ name: 'list_accounts', input: {}, isError: false });
    expect(r.events[1].data).toEqual({ text: 'Here you go.' });
    expect(r.events[2].data.message).toMatchObject({ role: 'assistant', text: 'Here you go.', stopReason: 'end_turn' });
    expect((await s.u.get(s.C)).body.messages.length).toBe(2);
    expect(assistantUsage(s.hid)).toBe(1);
  });

  it('emits error event on LLM failure and saves nothing', async () => {
    const s = await setup();
    llm.fallback = { status: 503, body: {} };
    const r = await sse(`${ts.base}${s.C}/messages`, s.u.token!, { text: 'hi' });
    expect(r.status).toBe(200);
    expect(r.events).toEqual([{ event: 'error', data: { code: 'ASSISTANT_UNAVAILABLE' } }]);
    expect((await s.u.get(s.C)).body.messages).toEqual([]);
    expect(assistantUsage(s.hid)).toBe(0);
    // lease released
    llm.fallback = null;
    llm.queue.push(textResp('ok'));
    expect((await s.u.post(`${s.C}/messages`, { text: 'hi' })).status).toBe(200);
  });
});

describe('export helpers', () => {
  it('exports conversations oldest first and deletes all of a user', async () => {
    const s = await setup();
    llm.queue.push(textResp('a1'));
    await s.u.post(`${s.C}/messages`, { text: 'q1' });
    const c2 = (await s.u.post(`${s.H}/assistant/conversations`, {})).body;
    const ex = exportConversations(s.hid, s.u.userId);
    expect(ex.map((c) => c.id)).toEqual([s.conv.id, c2.id]);
    expect(ex[0].messages.map((m: any) => [m.role, m.text])).toEqual([['user', 'q1'], ['assistant', 'a1']]);
    db().immediate(() => deleteUserConversations(s.u.userId));
    expect(exportConversations(s.hid, s.u.userId)).toEqual([]);
    expect((await s.u.get(s.C)).status).toBe(404);
    expect(db().get<{ c: number }>('SELECT COUNT(*) AS c FROM asst_msg WHERE conv_id = ?', s.conv.id)!.c).toBe(0);
  });
});

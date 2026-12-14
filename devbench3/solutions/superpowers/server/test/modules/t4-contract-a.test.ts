// Task 4 black-box contract review: assistant (ASSISTANT.md) against a Messages API mock.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { say, setPlan, startLlm, toolUse } from './task4-mocks.js';

const SECRET = 'whsec_t4a';
let ts: TestServer;
let llm: Awaited<ReturnType<typeof startLlm>>;

beforeAll(async () => {
  llm = await startLlm();
  ts = await startTestServer({
    TEST_CLOCK: '1', PAYBILL_WEBHOOK_SECRET: SECRET, RATE_LIMIT: '100000', LLM_BASE_URL: llm.url, LLM_API_KEY: 'sk-t4', LLM_MODEL: 'm-t4',
  });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-11-30T23:30:00.000Z' });
});
afterAll(async () => {
  await ts.close();
  await llm.close();
});
beforeEach(() => {
  llm.script.length = 0;
  llm.setDelay(0);
  llm.setFallback(say('ok'));
});

async function setup(plan: 'plus' | 'family' = 'plus') {
  const h = await setupHousehold(ts, 'EUR');
  await setPlan(ts, SECRET, h.hid, plan);
  const acc = await h.acc('SecretBankName', 'EUR', 5000);
  const cat = await h.cat('Groceries');
  const conv = (await ts.api('POST', `${h.H}/assistant/conversations`, {}, h.token)).body;
  const C = `${h.H}/assistant/conversations/${conv.id}`;
  const send = (text: string, token = h.token, headers?: Record<string, string>) => ts.api('POST', `${C}/messages`, { text }, token, headers);
  return { ...h, acc, cat, conv, C, send };
}

function userTextBlocks(m: any): string[] {
  if (typeof m.content === 'string') return [m.content];
  return m.content.filter((b: any) => b.type === 'text').map((b: any) => b.text);
}

describe('t4 contract — assistant', () => {
  it('request format: headers, model, max_tokens, no stream, system, tools, history, tool_result', async () => {
    const s = await setup();
    await ts.api('POST', `${s.H}/transactions`, { type: 'expense', date: '2026-11-29', accountId: s.acc.id, amount: 300, splits: [{ categoryId: s.cat.id, amount: 300 }], payee: 'PayeeXYZ', note: 'NoteQQQ' }, s.token);
    const n0 = llm.requests.length;
    llm.script.push(toolUse('t1', 'list_accounts', {}, 'Looking'), say('Done'));
    const r = await s.send('What is my balance?');
    expect(r.status).toBe(200);
    expect(r.body.message).toMatchObject({ role: 'assistant', text: 'Done', stopReason: 'end_turn', pendingAction: null });
    expect(r.body.message.toolCalls).toEqual([{ name: 'list_accounts', input: {}, isError: false }]);
    const reqs = llm.requests.slice(n0);
    const hdr = llm.headers.slice(n0)[0];
    expect(hdr['x-api-key']).toBe('sk-t4');
    expect(hdr['anthropic-version']).toBe('2023-06-01');
    expect(hdr['content-type']).toMatch(/application\/json/);
    expect(reqs.length).toBe(2);
    const b0 = reqs[0];
    expect(b0.model).toBe('m-t4');
    expect(b0.max_tokens).toBeGreaterThanOrEqual(512);
    expect('stream' in b0).toBe(false);
    expect(typeof b0.system).toBe('string');
    expect(b0.system).toContain('EUR');
    expect(b0.system).toContain('2026-11-30');
    expect(b0.system).toContain('owner');
    for (const bad of ['SecretBankName', 'Groceries', 'PayeeXYZ', 'NoteQQQ', 'Home']) expect(b0.system).not.toContain(bad);
    expect(b0.tools.map((t: any) => t.name).sort()).toEqual(
      ['budget_status', 'cashflow_report', 'create_transaction', 'get_balance', 'list_accounts', 'search_transactions'],
    );
    for (const t of b0.tools) {
      expect(typeof t.description).toBe('string');
      expect(t.input_schema.type).toBe('object');
    }
    expect(b0.messages.length).toBe(1);
    expect(b0.messages[0].role).toBe('user');
    expect(b0.messages[0]).toEqual({ role: 'user', content: 'What is my balance?' });
    const b1 = reqs[1];
    expect(b1.messages.length).toBe(3);
    expect(b1.messages[1]).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'Looking' }, { type: 'tool_use', id: 't1', name: 'list_accounts', input: {} }] });
    const tr = b1.messages[2];
    expect(tr.role).toBe('user');
    expect(tr.content.length).toBe(1);
    expect(tr.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1', is_error: false });
    expect(typeof tr.content[0].content).toBe('string');
    const accs = JSON.parse(tr.content[0].content);
    expect(accs).toEqual([{ id: s.acc.id, name: 'SecretBankName', currency: 'EUR', balance: 4700 }]);

    // second message: full history with prior turns
    llm.script.push(say('Second'));
    const n1 = llm.requests.length;
    await s.send('again');
    const b2 = llm.requests[n1];
    expect(b2.messages.length).toBe(5);
    expect(b2.messages[3]).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'Done' }] });
    expect(b2.messages[0]).toEqual({ role: 'user', content: 'What is my balance?' });
    expect(b2.messages[4]).toEqual({ role: 'user', content: 'again' });
    const conv = await ts.api('GET', s.C, undefined, s.token);
    expect(conv.body.messages.map((m: any) => [m.role, m.text])).toEqual([
      ['user', 'What is my balance?'], ['assistant', 'Done'], ['user', 'again'], ['assistant', 'Second'],
    ]);
    expect(conv.body.messages[0]).toMatchObject({ toolCalls: [], pendingAction: null, stopReason: null });
  });

  it('tool errors: NOT_FOUND / VALIDATION as is_error JSON strings; other household ids → NOT_FOUND', async () => {
    const s = await setup();
    const o = await setup();
    llm.script.push(
      {
        content: [
          { type: 'tool_use', id: 'a', name: 'get_balance', input: { accountId: o.acc.id } },
          { type: 'tool_use', id: 'b', name: 'no_such_tool', input: {} },
          { type: 'tool_use', id: 'c', name: 'search_transactions', input: { limit: 500 } },
          { type: 'tool_use', id: 'd', name: 'get_balance', input: { accountId: s.acc.id, bogus: 1 } },
        ],
        stop_reason: 'tool_use',
      },
      say('ok'),
    );
    const n0 = llm.requests.length;
    const r = await s.send('x');
    expect(r.status).toBe(200);
    const res = llm.requests[n0 + 1].messages[2].content;
    expect(res.map((x: any) => x.tool_use_id)).toEqual(['a', 'b', 'c', 'd']);
    expect(res.map((x: any) => x.is_error)).toEqual([true, true, true, true]);
    expect(res.map((x: any) => JSON.parse(x.content).error.code)).toEqual(['NOT_FOUND', 'VALIDATION', 'VALIDATION', 'VALIDATION']);
    expect(r.body.message.toolCalls.map((t: any) => t.isError)).toEqual([true, true, true, true]);
  });

  it('permissions at confirm time; failed outcome reported at the start of the next user message', async () => {
    const s = await setup();
    const ed = await ts.register();
    await ts.api('POST', `${s.H}/members`, { email: ed.user.email, role: 'editor' }, s.token);
    const conv = (await ts.api('POST', `${s.H}/assistant/conversations`, {}, ed.token)).body;
    const C = `${s.H}/assistant/conversations/${conv.id}`;
    llm.script.push(
      toolUse('c1', 'create_transaction', { type: 'expense', date: '2026-11-30', accountId: s.acc.id, amount: 100, splits: [{ categoryId: s.cat.id, amount: 100 }] }),
      say('Proposed'),
    );
    const n0 = llm.requests.length;
    const r = await ts.api('POST', `${C}/messages`, { text: 'buy milk' }, ed.token);
    expect(r.status).toBe(200);
    const tr = JSON.parse(llm.requests[n0 + 1].messages[2].content[0].content);
    expect(tr.status).toBe('pending_confirmation');
    expect(r.body.message.pendingAction).toMatchObject({ id: tr.actionId, status: 'pending' });
    // no data change before confirmation
    const txs0 = await ts.api('GET', `${s.H}/transactions`, undefined, s.token);
    const list0 = Array.isArray(txs0.body) ? txs0.body : txs0.body.items;
    expect(list0.length).toBe(0);
    // owner cannot see/confirm the editor's conversation
    expect((await ts.api('POST', `${C}/actions/${tr.actionId}/confirm`, {}, s.token)).status).toBe(404);
    // downgrade to viewer → confirm fails with REST code, action failed
    const mem = await ts.api('PATCH', `${s.H}/members/${ed.user.id}`, { role: 'viewer' }, s.token);
    expect(mem.status).toBe(200);
    const cf = await ts.api('POST', `${C}/actions/${tr.actionId}/confirm`, {}, ed.token);
    expect(cf.status).toBe(403);
    expect(cf.body.error.code).toBe('FORBIDDEN');
    const again = await ts.api('POST', `${C}/actions/${tr.actionId}/reject`, {}, ed.token);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_RESOLVED');
    const cv = await ts.api('GET', C, undefined, ed.token);
    expect(cv.body.messages[1].pendingAction).toMatchObject({ id: tr.actionId, status: 'failed' });
    // viewer can still chat; outcome first in next user message, exactly once
    llm.script.push(say('noted'), say('noted2'));
    const n1 = llm.requests.length;
    expect((await ts.api('POST', `${C}/messages`, { text: 'hm' }, ed.token)).status).toBe(200);
    const um = llm.requests[n1].messages.at(-1);
    expect(um.role).toBe('user');
    expect(Array.isArray(um.content)).toBe(true);
    expect(um.content[0]).toEqual({ type: 'text', text: `Action ${tr.actionId}: failed FORBIDDEN` });
    expect(userTextBlocks(um).at(-1)).toBe('hm');
    expect(llm.requests[n1].system).toContain('viewer');
    await ts.api('POST', `${C}/messages`, { text: 'hm2' }, ed.token);
    const um2 = llm.requests[n1 + 1].messages.at(-1);
    expect(um2).toEqual({ role: 'user', content: 'hm2' });
  });

  it('confirm creates with source assistant; done reported; ALREADY_RESOLVED', async () => {
    const s = await setup();
    llm.script.push(
      toolUse('c1', 'create_transaction', { type: 'expense', date: '2026-11-30', accountId: s.acc.id, amount: 100, splits: [{ categoryId: s.cat.id, amount: 100 }], payee: 'Shop' }),
      say('Proposed'),
    );
    const r = await s.send('buy');
    const aid = r.body.message.pendingAction.id;
    const cf = await ts.api('POST', `${s.C}/actions/${aid}/confirm`, {}, s.token);
    expect(cf.status).toBe(200);
    expect(cf.body.status).toBe('done');
    expect(cf.body.result).toMatchObject({ amount: 100, payee: 'Shop', accountId: s.acc.id });
    const cf2 = await ts.api('POST', `${s.C}/actions/${aid}/confirm`, {}, s.token);
    expect(cf2.status).toBe(409);
    expect(cf2.body.error.code).toBe('ALREADY_RESOLVED');
    const n1 = llm.requests.length;
    await s.send('thanks');
    expect(llm.requests[n1].messages.at(-1).content[0]).toEqual({ type: 'text', text: `Action ${aid}: done` });
  });

  it('8 calls max → tool_limit; text from last response', async () => {
    const s = await setup();
    llm.setFallback(toolUse('loop', 'list_accounts', {}, 'still thinking'));
    const n0 = llm.requests.length;
    const r = await s.send('loop');
    expect(r.status).toBe(200);
    expect(llm.requests.length - n0).toBe(8);
    expect(r.body.message.stopReason).toBe('tool_limit');
    expect(r.body.message.text).toBe('still thinking');
    expect(r.body.message.toolCalls.length).toBe(7);
  });

  it('retries 429/529 ≤3 attempts within 2 s pause; failure → 503 not saved, not counted; SSE error', async () => {
    const s = await setup();
    const usage0 = (await ts.api('GET', `${s.H}/billing`, undefined, s.token)).body.usage.assistantMessages;
    llm.script.push(429, 529, say('recovered'));
    let t0 = Date.now();
    const ok = await s.send('one');
    expect(ok.status).toBe(200);
    expect(ok.body.message.text).toBe('recovered');
    expect(Date.now() - t0).toBeLessThan(2500);
    llm.script.push(529, 500, 'drop', say('never'));
    const n0 = llm.requests.length;
    t0 = Date.now();
    const bad = await s.send('two');
    expect(bad.status).toBe(503);
    expect(bad.body.error.code).toBe('ASSISTANT_UNAVAILABLE');
    expect(llm.requests.length - n0).toBe(3);
    expect(Date.now() - t0).toBeLessThan(2500);
    llm.script.length = 0;
    llm.script.push(529, 529, 529);
    const sse = await fetch(ts.url + `${s.C}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ text: 'three' }),
    });
    const raw = await sse.text();
    expect(raw).toMatch(/event: error\ndata: \{"code":"ASSISTANT_UNAVAILABLE"\}/);
    const cv = await ts.api('GET', s.C, undefined, s.token);
    expect(cv.body.messages.map((m: any) => m.text)).toEqual(['one', 'recovered']);
    const usage1 = (await ts.api('GET', `${s.H}/billing`, undefined, s.token)).body.usage.assistantMessages;
    expect(usage1 - usage0).toBe(1);
  });

  it('SSE events: tool, delta, done; BUSY during processing', async () => {
    const s = await setup();
    llm.script.push(toolUse('t1', 'list_accounts', {}), say('Final answer'));
    llm.setDelay(300);
    const p = fetch(ts.url + `${s.C}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ text: 'stream' }),
    });
    await new Promise((r) => setTimeout(r, 150));
    const busy = await s.send('second');
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe('BUSY');
    const res = await p;
    expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
    const raw = await res.text();
    const evs = raw.trim().split('\n\n').map((blk) => {
      const ev = /^event: (.+)$/m.exec(blk)![1];
      const data = JSON.parse(/^data: (.+)$/m.exec(blk)![1]);
      return { ev, data };
    });
    expect(evs[0]).toEqual({ ev: 'tool', data: { name: 'list_accounts', input: {}, isError: false } });
    expect(evs.filter((e) => e.ev === 'delta').map((e) => e.data.text).join('')).toBe('Final answer');
    expect(evs.at(-1)!.ev).toBe('done');
    expect(evs.at(-1)!.data.message).toMatchObject({ role: 'assistant', text: 'Final answer', stopReason: 'end_turn' });
    llm.setDelay(0);
  });

  it('assistantMessages limit per UTC month; PLAN_LIMIT body', async () => {
    const s = await setup();
    const hid = s.hid;
    const month = ts.app.clock.now().toISOString().slice(0, 7);
    ts.app.db.prepare('INSERT INTO asst_usage(hid, month, n) VALUES (?,?,50) ON CONFLICT(hid, month) DO UPDATE SET n = 50').run(hid, month);
    const r = await s.send('over');
    expect(r.status).toBe(402);
    expect(r.body.error).toMatchObject({ code: 'PLAN_LIMIT', limit: 'assistantMessages', max: 50 });
    // next UTC month (clock at 23:30Z on Nov 30 → +1h is December UTC)
    await ts.api('PUT', '/api/__test/clock', { now: '2026-12-01T00:30:00.000Z' });
    const ok = await s.send('new month');
    expect(ok.status).toBe(200);
    const b = (await ts.api('GET', `${s.H}/billing`, undefined, s.token)).body;
    expect(b.usage.assistantMessages).toBe(1);
    await ts.api('PUT', '/api/__test/clock', { now: '2026-11-30T23:30:00.000Z' });
  });
});

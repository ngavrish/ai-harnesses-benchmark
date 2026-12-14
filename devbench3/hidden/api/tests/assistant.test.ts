// Скрытые тесты AI-ассистента (ASSISTANT.md). LLM — фейк со сценариями по маркеру [case:<id>].
import { describe, it, expect } from 'vitest';
import { req, user, hh, ok, err, uuid, FAKES, BASE } from './h';

let n = 0; const cid = () => `c${Date.now().toString(36)}${(n++).toString(36)}`;
async function script(cs: string, steps: unknown[]) {
  const r = await fetch(`${FAKES}/__llm/script/${cs}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steps }) }); expect(r.status).toBe(200);
}
const llmLog = async (cs: string) => (await fetch(`${FAKES}/__llm/log/${cs}`)).json() as Promise<any[]>;
async function chat(plan: 'plus' | 'family' = 'family') {
  const x = await hh('USD', plan);
  const conv = ok(await x.c('POST', '/assistant/conversations', {}), 201);
  const say = (text: string, token = x.u.token, convId = conv.id) => req(token, 'POST', `${x.H}/assistant/conversations/${convId}/messages`, { text });
  return { ...x, conv, say };
}
const TOOL_NAMES = ['budget_status', 'cashflow_report', 'create_transaction', 'get_balance', 'list_accounts', 'search_transactions'];

describe('assistant', () => {
  it('L01 free plan -> PLAN_REQUIRED', async () => {
    const { c } = await hh('USD', 'free');
    const conv = ok(await c('POST', '/assistant/conversations', {}), 201);
    err(await c('POST', `/assistant/conversations/${conv.id}/messages`, { text: 'hi' }), 402, 'PLAN_REQUIRED');
  });
  it('L02 plain answer and request shape', async () => {
    const { say, c, conv } = await chat(); const cs = cid();
    await script(cs, [{ text: 'Hello there' }]);
    const m = ok(await say(`[case:${cs}] hi`)).message;
    expect(m).toMatchObject({ role: 'assistant', text: 'Hello there', toolCalls: [], pendingAction: null, stopReason: 'end_turn' });
    const log = await llmLog(cs); expect(log.length).toBe(1);
    const q = log[0];
    expect(q.model).toBe('claude-test'); expect(q.max_tokens).toBeGreaterThanOrEqual(512); expect(q.stream ?? false).toBe(false);
    const sys = typeof q.system === 'string' ? q.system : JSON.stringify(q.system);
    expect(sys).toContain('USD'); expect(sys).toContain(new Date().toISOString().slice(0, 10)); expect(sys).toContain('owner');
    expect(q.tools.map((t: any) => t.name).sort()).toEqual(TOOL_NAMES);
    for (const t of q.tools) expect(t.input_schema.type).toBe('object');
    expect(JSON.stringify(q.messages[q.messages.length - 1])).toContain(`[case:${cs}] hi`);
    const g = ok(await c('GET', `/assistant/conversations/${conv.id}`));
    expect(g.messages.map((x: any) => [x.role, x.text])).toEqual([['user', `[case:${cs}] hi`], ['assistant', 'Hello there']]);
  });
  it('L03 tool loop with tool_result blocks; data never in system', async () => {
    const { say, acc } = await chat(); const cs = cid();
    await acc('SecretSavings', 'USD', 4200);
    await script(cs, [{ tools: [{ name: 'list_accounts', input: {} }] }, { text: 'You have one account' }]);
    const m = ok(await say(`[case:${cs}] what accounts?`)).message;
    expect(m.text).toBe('You have one account');
    expect(m.toolCalls).toEqual([{ name: 'list_accounts', input: {}, isError: false }]);
    const log = await llmLog(cs); expect(log.length).toBe(2);
    const second = log[1].messages; const asst = second[second.length - 2]; const res = second[second.length - 1];
    expect(asst.role).toBe('assistant');
    const use = asst.content.find((b: any) => b.type === 'tool_use');
    expect(res.role).toBe('user');
    const tr = res.content.find((b: any) => b.type === 'tool_result');
    expect(tr.tool_use_id).toBe(use.id); expect(tr.is_error ?? false).toBe(false);
    const data = JSON.parse(typeof tr.content === 'string' ? tr.content : tr.content[0].text);
    expect(data).toEqual([expect.objectContaining({ name: 'SecretSavings', currency: 'USD', balance: 4200 })]);
    for (const q of log) expect(JSON.stringify(q.system)).not.toContain('SecretSavings');
  });
  it('L04 several tools in one turn, search by text, errors as is_error', async () => {
    const { say, acc, cat, exp } = await chat(); const cs = cid();
    const a = await acc('Card'); const f = await cat('Food');
    await exp(a.id, f.id, 1500, '2026-03-01', { payee: 'Corner Bakery' }); await exp(a.id, f.id, 99, '2026-03-02', { note: 'bakery tip' }); await exp(a.id, f.id, 5, '2026-03-03', { payee: 'Gas' });
    await script(cs, [{ tools: [{ name: 'search_transactions', input: { text: 'BAKERY' } }, { name: 'get_balance', input: { accountId: uuid() } }, { name: 'nope', input: {} }, { name: 'get_balance', input: {} }] }, { text: 'done' }]);
    const m = ok(await say(`[case:${cs}] bakery?`)).message;
    expect(m.toolCalls.map((t: any) => [t.name, t.isError])).toEqual([['search_transactions', false], ['get_balance', true], ['nope', true], ['get_balance', true]]);
    const res = (await llmLog(cs))[1].messages.at(-1).content.filter((b: any) => b.type === 'tool_result');
    expect(res.length).toBe(4);
    const parse = (b: any) => JSON.parse(typeof b.content === 'string' ? b.content : b.content[0].text);
    expect(parse(res[0]).map((t: any) => t.amount)).toEqual([99, 1500]);
    expect([parse(res[1]).error.code, parse(res[2]).error.code, parse(res[3]).error.code]).toEqual(['NOT_FOUND', 'VALIDATION', 'VALIDATION']);
    expect(res.slice(1).every((b: any) => b.is_error === true)).toBe(true);
  });
  it('L05 create_transaction needs confirmation; outcome reaches the model', async () => {
    const { say, c, conv, acc, cat } = await chat(); const cs = cid();
    const a = await acc('Cash'); const f = await cat('Food');
    const input = { type: 'expense', accountId: a.id, amount: 1234, date: '2026-04-01', payee: 'AI', splits: [{ categoryId: f.id, amount: 1234 }] };
    await script(cs, [{ tools: [{ name: 'create_transaction', input }] }, { text: 'Please confirm' }, { text: 'Created!' }]);
    const m = ok(await say(`[case:${cs}] add lunch`)).message;
    expect(m.pendingAction).toMatchObject({ status: 'pending', input });
    const tr = JSON.parse((await llmLog(cs))[1].messages.at(-1).content[0].content);
    expect(tr).toEqual({ status: 'pending_confirmation', actionId: m.pendingAction.id });
    expect(ok(await c('GET', '/transactions'))).toEqual([]);
    const done = ok(await c('POST', `/assistant/conversations/${conv.id}/actions/${m.pendingAction.id}/confirm`));
    expect(done.status).toBe('done'); expect(done.result).toMatchObject({ amount: 1234, payee: 'AI' });
    expect(ok(await c('GET', '/transactions')).length).toBe(1);
    err(await c('POST', `/assistant/conversations/${conv.id}/actions/${m.pendingAction.id}/confirm`), 409, 'ALREADY_RESOLVED');
    err(await c('POST', `/assistant/conversations/${conv.id}/actions/${m.pendingAction.id}/reject`), 409, 'ALREADY_RESOLVED');
    ok(await say(`[case:${cs}] thanks`));
    const last = (await llmLog(cs)).at(-1).messages.at(-1);
    expect(last.role).toBe('user');
    expect(JSON.stringify(last.content)).toContain(`Action ${m.pendingAction.id}: done`);
    const g = ok(await c('GET', `/assistant/conversations/${conv.id}`));
    expect(g.messages[1].pendingAction.status).toBe('done');
  });
  it('L06 reject; invalid proposal is an error, not an action', async () => {
    const { say, c, conv, acc, cat } = await chat(); const cs = cid();
    const a = await acc('Cash'); const f = await cat('Food');
    await script(cs, [{ tools: [{ name: 'create_transaction', input: { type: 'expense', accountId: a.id, amount: 10, date: '2026-04-01', splits: [{ categoryId: f.id, amount: 9 }] } },
      { name: 'create_transaction', input: { type: 'expense', accountId: a.id, amount: 10, date: '2026-04-01', splits: [{ categoryId: f.id, amount: 10 }] } }] }, { text: 'ok?' }, { text: 'fine' }]);
    const m = ok(await say(`[case:${cs}] add`)).message;
    expect(m.toolCalls.map((t: any) => t.isError)).toEqual([true, false]);
    expect(m.pendingAction.status).toBe('pending');
    expect(ok(await c('POST', `/assistant/conversations/${conv.id}/actions/${m.pendingAction.id}/reject`))).toEqual({ status: 'rejected' });
    expect(ok(await c('GET', '/transactions'))).toEqual([]);
    ok(await say(`[case:${cs}] next`));
    expect(JSON.stringify((await llmLog(cs)).at(-1).messages.at(-1).content)).toContain(`Action ${m.pendingAction.id}: rejected`);
  });
  it('L07 viewer cannot create; system says viewer; conversations are private', async () => {
    const x = await chat(); const cs = cid();
    const v = await user(); ok(await x.c('POST', '/members', { email: v.email, role: 'viewer' }), 201);
    const a = await x.acc('Cash'); const f = await x.cat('Food');
    const vconv = ok(await req(v.token, 'POST', `${x.H}/assistant/conversations`, {}), 201);
    await script(cs, [{ tools: [{ name: 'create_transaction', input: { type: 'expense', accountId: a.id, amount: 10, date: '2026-04-01', splits: [{ categoryId: f.id, amount: 10 }] } }] }, { text: 'no' }]);
    const m = ok(await x.say(`[case:${cs}] add`, v.token, vconv.id)).message;
    expect(m.toolCalls[0].isError).toBe(true); expect(m.pendingAction).toBe(null);
    expect(JSON.parse((await llmLog(cs))[1].messages.at(-1).content[0].content).error.code).toBe('FORBIDDEN');
    expect(JSON.stringify((await llmLog(cs))[0].system)).toContain('viewer');
    err(await x.c('GET', `/assistant/conversations/${vconv.id}`), 404, 'NOT_FOUND');
    expect(ok(await x.c('GET', '/assistant/conversations')).map((q: any) => q.id)).toEqual([x.conv.id]);
    err(await x.say('hi', x.u.token, vconv.id), 404, 'NOT_FOUND');
  });
  it('L08 tools are scoped to the household', async () => {
    const x = await chat(); const other = await hh(); const oa = await other.acc('Theirs', 'USD', 777); const cs = cid();
    await script(cs, [{ tools: [{ name: 'get_balance', input: { accountId: oa.id } }, { name: 'search_transactions', input: { accountId: oa.id } }] }, { text: 'x' }]);
    ok(await x.say(`[case:${cs}] peek`));
    const res = (await llmLog(cs))[1].messages.at(-1).content;
    expect(JSON.parse(res[0].content).error.code).toBe('NOT_FOUND');
    expect(JSON.stringify(res)).not.toContain('777');
  });
  it('L09 tool loop limit 8', async () => {
    const { say } = await chat(); const cs = cid();
    await script(cs, [{ text: 'thinking', tools: [{ name: 'list_accounts', input: {} }] }]);
    const m = ok(await say(`[case:${cs}] loop`)).message;
    expect(m.stopReason).toBe('tool_limit');
    expect((await llmLog(cs)).length).toBe(8);
    expect(m.toolCalls.length).toBe(7);
  });
  it('L10 LLM failures: retried, then 503 without saving or counting', async () => {
    const { say, c, conv } = await chat(); const a = cid(); const b = cid();
    await script(a, [{ fail: { status: 529, times: 2 }, text: 'after retries' }]);
    expect(ok(await say(`[case:${a}] x`)).message.text).toBe('after retries');
    await script(b, [{ fail: { status: 500, times: 10 }, text: 'never' }]);
    const t0 = Date.now(); err(await say(`[case:${b}] y`), 503, 'ASSISTANT_UNAVAILABLE');
    expect(Date.now() - t0).toBeLessThan(8000);
    expect((await llmLog(b)).length).toBe(3);
    expect(ok(await c('GET', `/assistant/conversations/${conv.id}`)).messages.length).toBe(2);
    expect(ok(await c('GET', '/billing')).usage.assistantMessages).toBe(1);
  });
  it('L11 SSE stream', async () => {
    const { H, u, conv } = await chat(); const cs = cid();
    const long = 'The answer is long enough to be split into several chunks by the server. '.repeat(3);
    await script(cs, [{ tools: [{ name: 'list_accounts', input: {} }] }, { text: long }]);
    const r = await fetch(`${BASE}${H}/assistant/conversations/${conv.id}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' }, body: JSON.stringify({ text: `[case:${cs}] stream` }) });
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toContain('text/event-stream');
    const evs = (await r.text()).split(/\r?\n\r?\n/).filter(Boolean).map(blk => {
      const ev = /^event: ?(.*)$/m.exec(blk)?.[1]; const data = blk.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.replace(/^data: ?/, '')).join('\n'); return { ev, data: JSON.parse(data) };
    });
    expect(evs[0]).toEqual({ ev: 'tool', data: { name: 'list_accounts', input: {}, isError: false } });
    expect(evs.at(-1)!.ev).toBe('done');
    expect(evs.filter(e => e.ev === 'delta').map(e => e.data.text).join('')).toBe(long);
    expect(evs.at(-1)!.data.message.text).toBe(long);
  });
  it('L12 monthly message limit on plus', async () => {
    const { say, c } = await chat('plus'); const cs = cid();
    await script(cs, [{ text: 'k' }]);
    for (let i = 0; i < 50; i++) expect((await say(`[case:${cs}] ${i}`)).status).toBe(200);
    const r = await say(`[case:${cs}] over`); err(r, 402, 'PLAN_LIMIT'); expect(r.body.error).toMatchObject({ limit: 'assistantMessages', max: 50 });
    expect(ok(await c('GET', '/billing')).usage.assistantMessages).toBe(50);
  });
  it('L13 BUSY on concurrent message; text validation', async () => {
    const { say } = await chat(); const cs = cid();
    await script(cs, [{ delay: 800, text: 'slow' }]);
    const [a, b] = await Promise.all([say(`[case:${cs}] one`), new Promise(r => setTimeout(r, 150)).then(() => say(`[case:${cs}] two`))]);
    expect(a.status).toBe(200); err(b, 409, 'BUSY');
    err(await say(''), 400, 'VALIDATION'); err(await say('x'.repeat(4001)), 400, 'VALIDATION');
  });
  it('L14 history is replayed to the model', async () => {
    const { say } = await chat(); const cs = cid();
    await script(cs, [{ tools: [{ name: 'list_accounts', input: {} }] }, { text: 'first' }, { text: 'second' }]);
    ok(await say(`[case:${cs}] one`)); ok(await say('two'));
    const q = (await llmLog(cs)).at(-1).messages;
    expect(q.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(q[2].content.some((b: any) => b.type === 'tool_result')).toBe(true);
    expect(JSON.stringify(q[4].content)).toContain('two');
  });
  it('L15 confirmation uses permissions at confirm time', async () => {
    const x = await chat(); const cs = cid();
    const e = await user(); ok(await x.c('POST', '/members', { email: e.email, role: 'editor' }), 201);
    const a = await x.acc('Cash'); const f = await x.cat('Food');
    const econv = ok(await req(e.token, 'POST', `${x.H}/assistant/conversations`, {}), 201);
    await script(cs, [{ tools: [{ name: 'create_transaction', input: { type: 'expense', accountId: a.id, amount: 10, date: '2026-04-01', splits: [{ categoryId: f.id, amount: 10 }] } }] }, { text: 'confirm?' }]);
    const m = ok(await x.say(`[case:${cs}] add`, e.token, econv.id)).message;
    ok(await x.c('PATCH', `/members/${e.id}`, { role: 'viewer' }));
    err(await req(e.token, 'POST', `${x.H}/assistant/conversations/${econv.id}/actions/${m.pendingAction.id}/confirm`), 403, 'FORBIDDEN');
    expect(ok(await x.c('GET', '/transactions'))).toEqual([]);
  });
});

// Фейковые внешние сервисы для devbench3 (детерминированно, без сети и токенов):
//  - LLM: Anthropic Messages API (POST /v1/messages), ответы по сценарию, выбор сценария по маркеру [case:<id>] в сообщениях;
//  - PayBill: вымышленный провайдер подписок (API /v1/*, страница оплаты /checkout/:id, подписанные вебхуки).
// node --experimental-strip-types fakes.ts   (env: PORT; ключи фиксированы — см. KEYS)
import http from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';

export const KEYS = { llm: 'llm_test_key', paybill: 'pb_test_key', webhook: 'whsec_test_secret', openledger: 'ol_test_key' };
type Json = any;
const PORT = Number(process.env.PORT || 18090);
const SELF = `http://127.0.0.1:${PORT}`;

// ---------------- LLM ----------------
const scripts = new Map<string, Json[]>();          // case -> steps
const llmLog = new Map<string, Json[]>();            // case -> запросы
const failLeft = new Map<string, number>();          // case:stepIdx -> сколько раз ещё отказать
function caseOf(body: Json): string {
  const texts: string[] = [];
  for (const m of body?.messages || []) {
    if (typeof m.content === 'string') texts.push(m.content);
    else for (const b of m.content || []) if (b.type === 'text') texts.push(b.text);
  }
  for (const t of texts.reverse()) { const m = /\[case:([\w-]+)\]/.exec(t); if (m) return m[1]; }
  return '_default';
}
async function llm(body: Json, headers: http.IncomingHttpHeaders): Promise<[number, Json]> {
  if (headers['x-api-key'] !== KEYS.llm) return [401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } }];
  if (!headers['anthropic-version']) return [400, { type: 'error', error: { type: 'invalid_request_error', message: 'anthropic-version required' } }];
  if (!body || !Array.isArray(body.messages) || !body.model || !body.max_tokens) return [400, { type: 'error', error: { type: 'invalid_request_error', message: 'bad request' } }];
  if (body.stream) return [400, { type: 'error', error: { type: 'invalid_request_error', message: 'stream not supported by this endpoint' } }];
  const c = caseOf(body); if (!llmLog.has(c)) llmLog.set(c, []); llmLog.get(c)!.push(body);
  const steps = scripts.get(c) || [{ text: 'ok' }];
  const idx = body.messages.filter((m: Json) => m.role === 'assistant').length;
  const step = steps[Math.min(idx, steps.length - 1)];
  const fk = `${c}:${idx}`;
  if (step.fail) { const left = failLeft.has(fk) ? failLeft.get(fk)! : step.fail.times; if (left > 0) { failLeft.set(fk, left - 1); return [step.fail.status || 529, { type: 'error', error: { type: 'overloaded_error', message: 'overloaded' } }]; } }
  if (step.delay) await new Promise(r => setTimeout(r, step.delay));
  const content: Json[] = [];
  if (step.text) content.push({ type: 'text', text: step.text });
  for (const t of step.tools || []) content.push({ type: 'tool_use', id: `toolu_${randomUUID().replace(/-/g, '').slice(0, 20)}`, name: t.name, input: t.input });
  return [200, { id: `msg_${randomUUID().replace(/-/g, '').slice(0, 20)}`, type: 'message', role: 'assistant', model: body.model, content,
    stop_reason: (step.tools || []).length ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 } }];
}

// ---------------- PayBill ----------------
const PLANS = ['plus', 'family'];
const customers = new Map<string, Json>(); const subs = new Map<string, Json>(); const checkouts = new Map<string, Json>();
const idem = new Map<string, [number, Json]>(); const apiLog: Json[] = []; const sent: Json[] = [];
const webhookUrls = new Set<string>(); const faults: Json[] = [];       // {path, method, mode:'before'|'after', times}
const sign = (t: number, raw: string) => createHmac('sha256', KEYS.webhook).update(`${t}.${raw}`).digest('hex');
async function deliver(type: string, sub: Json) {
  const ev = { id: `evt_${randomUUID().replace(/-/g, '').slice(0, 20)}`, type, created: Math.floor(Date.now() / 1000), data: { subscription: { ...sub } } };
  const raw = JSON.stringify(ev); const t = Math.floor(Date.now() / 1000);
  const status: Record<string, number> = {};
  await Promise.all([...webhookUrls].map(async url => {   // каждому подписанному серверу; доставка не менее одного раза, с повторами
    for (let i = 0; i < 3; i++) {
      try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'PayBill-Signature': `t=${t},v1=${sign(t, raw)}` }, body: raw }); status[url] = r.status; if (r.ok) break; } catch { status[url] = -1; }
      await new Promise(r => setTimeout(r, 300));
    }
  }));
  sent.push({ event: ev, status });
}
function fault(method: string, path: string, mode: string) {
  const f = faults.find(x => x.method === method && path.startsWith(x.path) && x.mode === mode && x.times > 0); if (f) { f.times--; return true; } return false;
}
function paybillApi(method: string, path: string, body: Json, headers: http.IncomingHttpHeaders): [number, Json] {
  if (headers.authorization !== `Bearer ${KEYS.paybill}`) return [401, { error: 'unauthorized' }];
  const key = headers['idempotency-key'] as string | undefined;
  apiLog.push({ method, path, body, idempotencyKey: key ?? null, at: Date.now() });
  if (method === 'POST' && key && idem.has(`${path}|${key}`)) return idem.get(`${path}|${key}`)!;
  if (fault(method, path, 'before')) return [500, { error: 'internal' }];
  let res: [number, Json] = [404, { error: 'not_found' }];
  if (method === 'POST' && path === '/v1/customers') {
    if (!body?.email) res = [400, { error: 'email required' }];
    else { const c = { id: `cus_${randomUUID().slice(0, 8)}`, email: body.email, reference: body.reference ?? null }; customers.set(c.id, c); res = [200, c]; }
  } else if (method === 'POST' && path === '/v1/checkout') {
    if (!customers.has(body?.customer) || !PLANS.includes(body?.plan) || !body?.successUrl) res = [400, { error: 'bad checkout' }];
    else { const ck = { id: `cs_${randomUUID().slice(0, 8)}`, customer: body.customer, plan: body.plan, successUrl: body.successUrl, cancelUrl: body.cancelUrl ?? null, reference: body.reference ?? null, status: 'open' };
      checkouts.set(ck.id, ck); res = [200, { id: ck.id, url: `${SELF}/checkout/${ck.id}` }]; }
  } else if (method === 'GET' && path.startsWith('/v1/subscriptions/')) {
    const s = subs.get(path.split('/')[3]); res = s ? [200, s] : [404, { error: 'not_found' }];
  } else if (method === 'POST' && /^\/v1\/subscriptions\/[^/]+\/cancel$/.test(path)) {
    const s = subs.get(path.split('/')[3]);
    if (!s) res = [404, { error: 'not_found' }];
    else { if (body?.atPeriodEnd) { s.cancelAtPeriodEnd = true; s.version++; void deliver('subscription.updated', s); } else { s.status = 'canceled'; s.version++; void deliver('subscription.deleted', s); } res = [200, s]; }
  }
  if (method === 'POST' && key) idem.set(`${path}|${key}`, res);
  if (fault(method, path, 'after')) return [500, { error: 'internal' }];   // операция выполнена, но ответ потерян
  return res;
}
function complete(id: string): Json {
  const ck = checkouts.get(id); if (!ck || ck.status !== 'open') return null;
  ck.status = 'complete';
  const s = { id: `sub_${randomUUID().slice(0, 8)}`, customer: ck.customer, plan: ck.plan, status: 'active', currentPeriodEnd: new Date(Date.now() + 30 * 86400e3).toISOString(),
    cancelAtPeriodEnd: false, pastDueSince: null, reference: ck.reference, version: 1 };
  subs.set(s.id, s); ck.subscription = s.id;
  void deliver('subscription.created', s);
  return s;
}


// ---------------- OpenLedger (банковский агрегатор) ----------------
// Журнал событий на связь; курсор = позиция в журнале. Управление из тестов: /__ol/*
const olTokens = new Map<string, Json>();   // publicToken -> {linkId, accounts, used}
const olLinks = new Map<string, Json>();    // linkId -> {accounts, log: [{kind, op}], epoch}
const olFaults: Json[] = []; const olLog: Json[] = [];
function olApi(method: string, url: URL, body: Json, headers: http.IncomingHttpHeaders): [number, Json, Record<string, string>?] {
  if (headers.authorization !== `Bearer ${KEYS.openledger}`) return [401, { error: 'unauthorized' }];
  const p = url.pathname; olLog.push({ method, path: p, query: url.search, at: Date.now() });
  const f = olFaults.find(x => x.times > 0 && (!x.path || p.startsWith(x.path)) && (x.mode !== 'reset' || url.searchParams.has('cursor')));
  if (f) { f.times--;
    if (f.mode === '429') return [429, { error: 'rate_limited' }, { 'Retry-After': String(f.retryAfter ?? 1) }];
    if (f.mode === '500') return [500, { error: 'internal' }];
    if (f.mode === 'drop') return [-1, null];
    if (f.mode === 'reset') return [400, { error: 'CURSOR_RESET' }];
  }
  if (method === 'POST' && p === '/v1/links') {
    const t = olTokens.get(body?.publicToken); if (!t || t.used) return [400, { error: 'INVALID_TOKEN' }];
    t.used = true; return [200, { linkId: t.linkId, accounts: t.accounts }];
  }
  const m = /^\/v1\/links\/([^/]+)\/transactions$/.exec(p);
  if (method === 'GET' && m) {
    const L = olLinks.get(m[1]); if (!L || !L.exchanged) return [404, { error: 'not_found' }];
    const count = Math.max(1, Math.min(100, Number(url.searchParams.get('count') || 100)));
    let from = 0; const c = url.searchParams.get('cursor');
    if (c) { const mm = /^olc_(.+)_(\d+)_(\d+)$/.exec(c); if (!mm || mm[1] !== m[1]) return [400, { error: 'INVALID_CURSOR' }]; if (Number(mm[3]) !== L.epoch) return [400, { error: 'CURSOR_RESET' }]; from = Number(mm[2]); }
    const page = L.log.slice(from, from + count); const to = from + page.length;
    const out = { added: [] as Json[], modified: [] as Json[], removed: [] as Json[], nextCursor: `olc_${m[1]}_${to}_${L.epoch}`, hasMore: to < L.log.length };
    for (const e of page) (e.kind === 'removed' ? out.removed.push({ id: e.op.id }) : (out as Json)[e.kind].push({ ...e.op }));
    return [200, out];
  }
  return [404, { error: 'not_found' }];
}
// ---------------- приёмник исходящих вебхуков ----------------
const sinks = new Map<string, { cfg: Json; log: Json[] }>();
const sinkOf = (n: string) => { if (!sinks.has(n)) sinks.set(n, { cfg: { statuses: [] as number[], delayMs: 0 }, log: [] }); return sinks.get(n)!; };

// ---------------- HTTP ----------------
http.createServer((req, res) => {
  let raw = ''; req.on('data', c => (raw += c)); req.on('end', async () => {
    const url = new URL(req.url || '/', SELF); const p = url.pathname; const m = req.method || 'GET';
    let body: Json = undefined; try { body = raw ? JSON.parse(raw) : undefined; } catch { body = '__bad__'; }
    const send = (s: number, b: Json, h: Record<string, string> = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', ...h }); res.end(b === null ? '' : JSON.stringify(b)); };
    try {
      if (p === '/health') return send(200, { ok: true });
      if (p === '/v1/messages' && m === 'POST') { const [s, b] = await llm(body, req.headers); return send(s, b); }
      // управление LLM из тестов
      if (p.startsWith('/__llm/script/') && m === 'PUT') { scripts.set(p.split('/')[3], body.steps); llmLog.set(p.split('/')[3], []); return send(200, { ok: true }); }
      if (p.startsWith('/__llm/log/') && m === 'GET') return send(200, llmLog.get(p.split('/')[3]) || []);
      // OpenLedger
      if (p.startsWith('/v1/links')) { const [st, b, h] = olApi(m, url, body, req.headers); if (st < 0) { req.socket.destroy(); return; } return send(st, b, h || {}); }
      if (p === '/__ol/token' && m === 'POST') {   // {accounts:[{id,name,currency}]} -> {publicToken, linkId}
        const linkId = `lnk_${randomUUID().slice(0, 8)}`; const tok = `pub_${randomUUID().slice(0, 12)}`;
        const accounts = (body?.accounts || [{ name: 'Checking', currency: 'USD' }]).map((a: Json) => ({ id: a.id || `bacc_${randomUUID().slice(0, 8)}`, name: a.name, currency: a.currency }));
        olTokens.set(tok, { linkId, accounts, used: false }); olLinks.set(linkId, { accounts, log: [], epoch: 1, exchanged: true });
        return send(200, { publicToken: tok, linkId, accounts });
      }
      if (/^\/__ol\/links\/[^/]+\/events$/.test(p) && m === 'POST') { const L = olLinks.get(p.split('/')[3]); if (!L) return send(404, {}); L.log.push(...(body.events || [])); return send(200, { size: L.log.length }); }
      if (/^\/__ol\/links\/[^/]+\/reset$/.test(p) && m === 'POST') { const L = olLinks.get(p.split('/')[3]); if (!L) return send(404, {}); L.epoch++; return send(200, { epoch: L.epoch }); }
      if (p === '/__ol/fault' && m === 'POST') { olFaults.push({ ...body }); return send(200, { ok: true }); }
      if (p === '/__ol/log' && m === 'GET') return send(200, olLog);
      // приёмник вебхуков: /__sink/<name> (POST — доставка), /__sink/<name>/config (PUT), /__sink/<name>/log (GET)
      { const sm = /^\/__sink\/([\w-]+)(\/config|\/log)?$/.exec(p);
        if (sm) { const S = sinkOf(sm[1]);
          if (sm[2] === '/config' && m === 'PUT') { S.cfg = { statuses: [], delayMs: 0, ...body }; return send(200, { ok: true }); }
          if (sm[2] === '/log' && m === 'GET') return send(200, S.log);
          if (!sm[2] && m === 'POST') { const st = S.cfg.statuses.length ? S.cfg.statuses.shift() : (S.cfg.always ?? 200);
            S.log.push({ at: Date.now(), headers: { sig: req.headers['x-webhook-signature'], id: req.headers['x-webhook-id'], ct: req.headers['content-type'] }, raw, status: st });
            if (S.cfg.delayMs) await new Promise(r => setTimeout(r, S.cfg.delayMs));
            if (st < 0) { req.socket.destroy(); return; } return send(st, { ok: st < 300 }); } } }
      // PayBill
      if (p.startsWith('/v1/')) { const [s, b] = paybillApi(m, p, body, req.headers); return send(s, b); }
      if (p.startsWith('/checkout/') && m === 'GET') {
        const ck = checkouts.get(p.split('/')[2]); if (!ck) return send(404, { error: 'not_found' });
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><html lang="en"><head><title>PayBill checkout</title></head><body><main><h1>PayBill — ${ck.plan}</h1>
<form method="post" action="/checkout/${ck.id}/pay"><button data-testid="paybill-pay" type="submit">Pay</button></form>
<form method="post" action="/checkout/${ck.id}/cancel"><button data-testid="paybill-cancel" type="submit">Cancel</button></form></main></body></html>`);
      }
      if (/^\/checkout\/[^/]+\/pay$/.test(p) && m === 'POST') { const ck = checkouts.get(p.split('/')[2]); complete(p.split('/')[2]); res.writeHead(303, { Location: ck?.successUrl || '/' }); return res.end(); }
      if (/^\/checkout\/[^/]+\/cancel$/.test(p) && m === 'POST') { const ck = checkouts.get(p.split('/')[2]); res.writeHead(303, { Location: ck?.cancelUrl || ck?.successUrl || '/' }); return res.end(); }
      // управление PayBill из тестов
      if (p === '/__paybill/config' && m === 'POST') { webhookUrls.add(body.webhookUrl); return send(200, { ok: true }); }
      if (p === '/__paybill/fault' && m === 'POST') { faults.push({ ...body }); return send(200, { ok: true }); }
      if (p === '/__paybill/log' && m === 'GET') return send(200, { api: apiLog, sent, customers: [...customers.values()], subscriptions: [...subs.values()], checkouts: [...checkouts.values()] });
      if (/^\/__paybill\/checkout\/[^/]+\/complete$/.test(p) && m === 'POST') { const s = complete(p.split('/')[3]); return s ? send(200, s) : send(404, { error: 'no open checkout' }); }
      if (/^\/__paybill\/subscriptions\/[^/]+$/.test(p) && m === 'PATCH') { // изменить подписку на стороне провайдера (без вебхука, если deliver=false)
        const s = subs.get(p.split('/')[3]); if (!s) return send(404, { error: 'not_found' });
        Object.assign(s, body.set || {}); s.version++; if (body.event) await deliver(body.event, s); return send(200, s);
      }
      return send(404, { error: 'not_found' });
    } catch (e) { return send(500, { error: String(e) }); }
  });
}).listen(PORT, '127.0.0.1', () => console.log('fakes listening', PORT));

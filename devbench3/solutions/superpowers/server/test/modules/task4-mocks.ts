import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function readJson(req: http.IncomingMessage): Promise<{ raw: string; json: any }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let json: any = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {}
      resolve({ raw, json });
    });
  });
}

export interface PbSub {
  id: string;
  customer: string;
  plan: string;
  status: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  pastDueSince: string | null;
  reference: string;
  version: number;
}

/** PayBill mock with idempotency and fault injection (fail after success, connection drops). */
export async function startPayBill() {
  const customers: Array<{ id: string; email: string; reference: string }> = [];
  const subs = new Map<string, PbSub>();
  const idem = new Map<string, { status: number; body: unknown }>();
  const calls: Array<{ method: string; path: string; body: any; idem?: string; auth?: string }> = [];
  /** faults consumed per request path prefix: '500-after' = perform then 500; 'drop-after' = perform then destroy socket; '500' = fail before */
  const faults: Array<{ path: string; kind: '500-after' | 'drop-after' | '500' }> = [];
  let checkouts = 0;
  const server = http.createServer(async (req, res) => {
    const { json } = await readJson(req);
    const path = req.url ?? '';
    const key = req.headers['idempotency-key'] as string | undefined;
    calls.push({ method: req.method ?? '', path, body: json, idem: key, auth: req.headers.authorization });
    const fi = faults.findIndex((f) => path.startsWith(f.path));
    const fault = fi >= 0 ? faults.splice(fi, 1)[0] : null;
    if (fault?.kind === '500') {
      res.writeHead(500).end('{}');
      return;
    }
    await new Promise((r) => setTimeout(r, 5));
    let out: { status: number; body: unknown };
    const cacheKey = key ? `${path}|${key}` : null;
    if (req.method === 'POST' && cacheKey && idem.has(cacheKey)) out = idem.get(cacheKey)!;
    else {
      out = handle(req.method ?? '', path, json);
      if (req.method === 'POST' && cacheKey) idem.set(cacheKey, out);
    }
    if (fault?.kind === '500-after') {
      res.writeHead(502).end('{"error":"bad gateway"}');
      return;
    }
    if (fault?.kind === 'drop-after') {
      req.socket.destroy();
      return;
    }
    res.writeHead(out.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(out.body));
  });
  function handle(method: string, path: string, body: any): { status: number; body: unknown } {
    if (method === 'POST' && path === '/v1/customers') {
      const c = { id: `cus_${customers.length + 1}`, email: body.email, reference: body.reference };
      customers.push(c);
      return { status: 200, body: c };
    }
    if (method === 'POST' && path === '/v1/checkout') {
      checkouts++;
      return { status: 200, body: { id: `cs_${checkouts}`, url: `https://pay.example/checkout/${checkouts}?plan=${body.plan}` } };
    }
    let m = /^\/v1\/subscriptions\/([^/]+)$/.exec(path);
    if (method === 'GET' && m) {
      const s = subs.get(m[1]);
      return s ? { status: 200, body: s } : { status: 404, body: { error: 'not found' } };
    }
    m = /^\/v1\/subscriptions\/([^/]+)\/cancel$/.exec(path);
    if (method === 'POST' && m) {
      const s = subs.get(m[1]);
      if (!s) return { status: 404, body: { error: 'not found' } };
      if (body.atPeriodEnd) s.cancelAtPeriodEnd = true;
      else s.status = 'canceled';
      s.version++;
      return { status: 200, body: { ...s } };
    }
    return { status: 404, body: { error: 'no route' } };
  }
  const url = await listen(server);
  return {
    url,
    customers,
    subs,
    calls,
    faults,
    /** creates/updates a subscription in the mock (version bumps) */
    setSub(s: Partial<PbSub> & { id: string; reference: string }): PbSub {
      const cur = subs.get(s.id);
      const next: PbSub = {
        customer: 'cus_1',
        plan: 'plus',
        status: 'active',
        currentPeriodEnd: '2027-01-01T00:00:00.000Z',
        cancelAtPeriodEnd: false,
        pastDueSince: null,
        ...(cur ?? {}),
        ...s,
        version: (cur?.version ?? 0) + 1,
      } as PbSub;
      subs.set(s.id, next);
      return { ...next };
    },
    close: () => new Promise<void>((r) => {
      server.closeAllConnections();
      server.close(() => r());
    }),
  };
}

export function signPayBill(secret: string, body: string, t: number): string {
  const v1 = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

/** Messages API mock: scripted responses (objects, or numbers = HTTP error status). Records request bodies. */
export async function startLlm() {
  const requests: any[] = [];
  const headers: any[] = [];
  const script: Array<any | number | 'drop'> = [];
  let fallback: any = { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' };
  let llmDelay = 0;
  const server = http.createServer(async (req, res) => {
    const { json } = await readJson(req);
    requests.push(json);
    headers.push(req.headers);
    if (llmDelay) await new Promise((r) => setTimeout(r, llmDelay));
    const next = script.length ? script.shift() : fallback;
    if (next === 'drop') {
      req.socket.destroy();
      return;
    }
    if (typeof next === 'number') {
      res.writeHead(next, { 'Content-Type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error' } }));
      return;
    }
    const body = { id: `msg_${requests.length}`, type: 'message', role: 'assistant', model: json?.model, usage: {}, ...next };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  const url = await listen(server);
  return {
    url,
    requests,
    headers,
    script,
    setFallback(v: any) {
      fallback = v;
    },
    setDelay(ms: number) {
      llmDelay = ms;
    },
    close: () => new Promise<void>((r) => {
      server.closeAllConnections();
      server.close(() => r());
    }),
  };
}

export const toolUse = (id: string, name: string, input: unknown, text = '') => ({
  content: [...(text ? [{ type: 'text', text }] : []), { type: 'tool_use', id, name, input }],
  stop_reason: 'tool_use',
});
export const say = (text: string) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' });

/** Webhook receiver: respond with scripted statuses (default 200). Records deliveries. */
export async function startReceiver() {
  const got: Array<{ headers: http.IncomingHttpHeaders; raw: string; json: any; at: number }> = [];
  const script: number[] = [];
  let dflt = 200;
  let delayMs = 0;
  const server = http.createServer(async (req, res) => {
    const { raw, json } = await readJson(req);
    got.push({ headers: req.headers, raw, json, at: Date.now() });
    const st = script.length ? script.shift()! : dflt;
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    res.writeHead(st).end('ok');
  });
  const url = await listen(server);
  return {
    url,
    got,
    script,
    setDefault(s: number) {
      dflt = s;
    },
    setDelay(ms: number) {
      delayMs = ms;
    },
    close: () => new Promise<void>((r) => {
      server.closeAllConnections();
      server.close(() => r());
    }),
  };
}

let pbEvN = 0;
/** Sends a signed PayBill webhook to a test server. */
export async function payBillHook(
  ts: { url: string; app: { clock: { now(): Date } } },
  secret: string,
  type: string,
  sub: unknown,
  id = `evt_m_${++pbEvN}_${Date.now()}`,
): Promise<number> {
  const body = JSON.stringify({ id, type, created: 1, data: { subscription: sub } });
  const t = Math.floor(ts.app.clock.now().getTime() / 1000);
  const res = await fetch(`${ts.url}/api/billing/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'PayBill-Signature': signPayBill(secret, body, t) },
    body,
  });
  await res.text();
  return res.status;
}

/** Puts a household on a plan via a signed subscription webhook (version increases on each call). */
export async function setPlan(
  ts: { url: string; app: { clock: { now(): Date } } },
  secret: string,
  hid: string,
  plan: 'plus' | 'family',
  status = 'active',
  version = Date.now(),
): Promise<void> {
  const sub = {
    id: `sub_${hid}`, customer: 'cus_x', plan, status, currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false,
    pastDueSince: null, reference: hid, version,
  };
  const st = await payBillHook(ts, secret, 'subscription.updated', sub);
  if (st !== 200) throw new Error(`setPlan failed ${st}`);
}

import http from 'node:http';
import crypto from 'node:crypto';
import { db } from './db.js';
import { now } from './clock.js';
import { ApiError } from './lib/errors.js';
import { stableStringify, type Obj } from './lib/validate.js';
import { requireUser, type User } from './auth.js';
import { memberCtx, type Ctx } from './context.js';
import { hit } from './ratelimit.js';
import { maybeCollect } from './memory.js';

export interface Req {
  method: string;
  path: string;
  url: URL;
  params: Record<string, string>;
  query: URLSearchParams;
  headers: http.IncomingHttpHeaders;
  body: any;
  rawBody: Buffer;
  user: User;
  ctx: Ctx;
  raw: http.IncomingMessage;
  res: http.ServerResponse;
}

export interface Resp {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** raw bytes / text body (not JSON) */
  raw?: Buffer | string;
  /** handler already wrote the response (SSE) */
  streamed?: boolean;
}

export interface RouteOpts {
  /** require bearer auth (default true) */
  auth?: boolean;
  /** household route: build ctx from :hid (default: path starts with /api/households/:hid) */
  household?: boolean;
  /** async handler: no surrounding transaction */
  async?: boolean;
  /** exempt from rate limiting */
  noRateLimit?: boolean;
  /** exempt from idempotency keys */
  noIdem?: boolean;
  /** keep raw body, do not parse JSON */
  rawBody?: boolean;
}

type Handler = (r: Req) => Resp | Promise<Resp>;

interface Route {
  method: string;
  parts: string[];
  handler: Handler;
  opts: RouteOpts;
}

const routes: Route[] = [];

export function route(method: string, pattern: string, handler: Handler, opts: RouteOpts = {}): void {
  routes.push({ method, parts: pattern.split('/').filter(Boolean), handler, opts });
}

export function ok(body: unknown, status = 200, headers?: Record<string, string>): Resp {
  return { status, body, headers };
}

export function noContent(): Resp {
  return { status: 204 };
}

function match(method: string, pathname: string): { route: Route; params: Record<string, string> } | 'method' | null {
  const segs = pathname.split('/').filter(Boolean);
  let methodMismatch = false;
  for (const r of routes) {
    if (r.parts.length !== segs.length) continue;
    const params: Record<string, string> = {};
    let okm = true;
    for (let i = 0; i < segs.length; i++) {
      const p = r.parts[i];
      if (p.startsWith(':')) {
        try {
          params[p.slice(1)] = decodeURIComponent(segs[i]);
        } catch {
          okm = false;
          break;
        }
      } else if (p !== segs[i]) {
        okm = false;
        break;
      }
    }
    if (!okm) continue;
    if (r.method !== method) {
      methodMismatch = true;
      continue;
    }
    return { route: r, params };
  }
  return methodMismatch ? 'method' : null;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, If-Match, If-None-Match, Accept',
  'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor, Retry-After, Idempotent-Replayed, Content-Disposition',
  'Access-Control-Max-Age': '600',
};

export function errorBody(e: ApiError): Obj {
  return { error: { code: e.code, message: e.message, ...e.extra } };
}

function send(res: http.ServerResponse, r: Resp, method: string): void {
  if (res.headersSent) return;
  const headers: Record<string, string> = { ...CORS, ...(r.headers ?? {}) };
  if (r.status === 204 || r.status === 304) {
    res.writeHead(r.status, headers);
    res.end();
    return;
  }
  let payload: Buffer;
  if (r.raw !== undefined) {
    payload = Buffer.isBuffer(r.raw) ? r.raw : Buffer.from(r.raw, 'utf8');
  } else {
    payload = Buffer.from(JSON.stringify(r.body ?? null), 'utf8');
    if (!headers['Content-Type']) headers['Content-Type'] = 'application/json; charset=utf-8';
  }
  headers['Content-Length'] = String(payload.length);
  res.writeHead(r.status, headers);
  res.end(method === 'HEAD' ? undefined : payload);
}

function readBody(req: http.IncomingMessage, max = 256 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > max) {
        reject(new ApiError('TOO_LARGE', 'body too large', {}, 413));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const IDEM_TTL = 24 * 3600 * 1000;

export function etagOf(body: string | Buffer): string {
  return '"' + crypto.createHash('sha1').update(body).digest('hex') + '"';
}

export function entityEtag(body: unknown): string {
  return etagOf(JSON.stringify(body));
}

interface IdemState {
  key: string;
  userId: string;
  method: string;
  path: string;
  body: string;
}

type IdemCheck = { kind: 'new' } | { kind: 'replay'; resp: Resp };

function idemBegin(st: IdemState, markInProgress: boolean): IdemCheck {
  const d = db();
  const row = d.get<{ method: string; path: string; body: string; state: string; status: number; response: string; headers: string; created_at: number }>(
    'SELECT * FROM idem WHERE user_id = ? AND key = ?', st.userId, st.key,
  );
  const t = now();
  if (row && row.created_at + IDEM_TTL < t) {
    d.run('DELETE FROM idem WHERE user_id = ? AND key = ?', st.userId, st.key);
  } else if (row) {
    if (row.method !== st.method || row.path !== st.path || row.body !== st.body) {
      throw new ApiError('IDEMPOTENCY_MISMATCH', 'idempotency key reused with different request');
    }
    if (row.state === 'in_progress') {
      // stale in-progress marker (crashed process) older than 10 minutes -> re-run
      if (row.created_at + 600000 < t) {
        d.run('DELETE FROM idem WHERE user_id = ? AND key = ?', st.userId, st.key);
      } else {
        throw new ApiError('IDEMPOTENCY_IN_PROGRESS', 'request with this key is in progress');
      }
    } else {
      const headers = { ...(JSON.parse(row.headers || '{}') as Record<string, string>), 'Idempotent-Replayed': 'true' };
      const resp: Resp = { status: row.status, headers };
      if (row.response !== null && row.response !== '') {
        const parsed = JSON.parse(row.response);
        if (parsed && typeof parsed === 'object' && '__raw' in parsed) resp.raw = Buffer.from(parsed.__raw, 'base64');
        else resp.body = parsed;
      }
      return { kind: 'replay', resp };
    }
  }
  if (markInProgress) {
    d.run(
      "INSERT INTO idem (user_id, key, method, path, body, state, created_at) VALUES (?, ?, ?, ?, ?, 'in_progress', ?)",
      st.userId, st.key, st.method, st.path, st.body, t,
    );
  }
  return { kind: 'new' };
}

function idemStore(st: IdemState, resp: Resp): void {
  if (resp.status >= 500 || resp.streamed) {
    db().run('DELETE FROM idem WHERE user_id = ? AND key = ?', st.userId, st.key);
    return;
  }
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(resp.headers ?? {})) if (k.toLowerCase() !== 'idempotent-replayed') headers[k] = v;
  const response = resp.raw !== undefined ? JSON.stringify({ __raw: Buffer.from(resp.raw).toString('base64') }) : resp.body === undefined ? '' : JSON.stringify(resp.body);
  db().run(
    `INSERT INTO idem (user_id, key, method, path, body, state, status, response, headers, created_at) VALUES (?, ?, ?, ?, ?, 'done', ?, ?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET state = 'done', status = excluded.status, response = excluded.response, headers = excluded.headers`,
    st.userId, st.key, st.method, st.path, st.body, resp.status, response, JSON.stringify(headers), now(),
  );
}

function errorResp(e: unknown): Resp {
  if (e instanceof ApiError) {
    const headers: Record<string, string> = {};
    if (e.code === 'RATE_LIMITED' && typeof e.extra.retryAfter === 'number') headers['Retry-After'] = String(e.extra.retryAfter);
    return { status: e.status, body: errorBody(e), headers };
  }
  console.error('internal error', e);
  return { status: 500, body: { error: { code: 'INTERNAL', message: 'internal error' } } };
}

export async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }
  let url: URL;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    send(res, errorResp(new ApiError('VALIDATION', 'bad url')), method);
    return;
  }
  const m = match(method === 'HEAD' ? 'GET' : method, url.pathname);
  if (!m || m === 'method') {
    await readBody(req).catch(() => Buffer.alloc(0));
    send(res, errorResp(new ApiError('NOT_FOUND', 'no such route')), method);
    return;
  }
  const { route: rt, params } = m;
  let resp: Resp;
  try {
    resp = await run(rt, params, req, res, url, method);
  } catch (e) {
    resp = errorResp(e);
  }
  if (resp.streamed) return;
  // ETag for successful JSON GETs
  if (method === 'GET' && resp.status === 200 && resp.raw === undefined) {
    const tag = resp.headers?.ETag ?? etagOf(JSON.stringify(resp.body ?? null));
    resp.headers = { ...(resp.headers ?? {}), ETag: tag };
    const inm = req.headers['if-none-match'];
    if (inm && inm.split(',').map((s) => s.trim()).includes(tag)) resp = { status: 304, headers: { ETag: tag } };
  } else if (method === 'GET' && resp.status === 200 && resp.headers?.ETag) {
    const inm = req.headers['if-none-match'];
    if (inm && inm.split(',').map((s) => s.trim()).includes(resp.headers.ETag)) resp = { status: 304, headers: { ETag: resp.headers.ETag } };
  }
  send(res, resp, method);
}

async function run(rt: Route, params: Record<string, string>, req: http.IncomingMessage, res: http.ServerResponse, url: URL, method: string): Promise<Resp> {
  const rawBody = await readBody(req);
  let body: any = undefined;
  if (!rt.opts.rawBody && rawBody.length > 0) {
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new ApiError('VALIDATION', 'invalid JSON');
    }
  }
  const auth = rt.opts.auth !== false;
  const isHousehold = rt.opts.household ?? (rt.parts[0] === 'api' && rt.parts[1] === 'households' && rt.parts[2] === ':hid');
  let user: User | null = null;
  if (auth) {
    user = requireUser(req.headers.authorization);
    if (!rt.opts.noRateLimit) {
      const ra = hit(user.id);
      if (ra > 0) throw new ApiError('RATE_LIMITED', 'too many requests', { retryAfter: ra });
    }
  }
  const r: Req = {
    method,
    path: url.pathname,
    url,
    params,
    query: url.searchParams,
    headers: req.headers,
    body,
    rawBody,
    user: user as User,
    ctx: undefined as unknown as Ctx,
    raw: req,
    res,
  };
  const mutating = MUTATING.has(method);
  let idem: IdemState | null = null;
  const keyHeader = req.headers['idempotency-key'];
  if (mutating && !rt.opts.noIdem && keyHeader !== undefined && user) {
    const key = Array.isArray(keyHeader) ? keyHeader[0] : keyHeader;
    if (!/^[\x21-\x7e]{1,128}$/.test(key)) throw new ApiError('VALIDATION', 'bad Idempotency-Key');
    idem = { key, userId: user.id, method, path: url.pathname + url.search, body: body === undefined ? '' : stableStringify(body) };
  }
  const d = db();
  if (rt.opts.async) {
    if (idem) {
      const st = idem;
      const chk = d.immediate(() => idemBegin(st, true));
      if (chk.kind === 'replay') return chk.resp;
    }
    let resp: Resp;
    try {
      if (isHousehold && user) r.ctx = d.read(() => memberCtx(params.hid, user!));
      resp = await rt.handler(r);
    } catch (e) {
      resp = errorResp(e);
    }
    if (idem) {
      const st = idem;
      d.immediate(() => idemStore(st, resp));
    }
    return resp;
  }
  if (!mutating) {
    return d.read(() => {
      if (isHousehold && user) r.ctx = memberCtx(params.hid, user);
      const out = rt.handler(r);
      if (out instanceof Promise) throw new Error('sync route returned promise');
      return out;
    });
  }
  // synchronous mutating route: one transaction with idempotency record
  try {
    return d.immediate(() => {
      if (idem) {
        const chk = idemBegin(idem, false);
        if (chk.kind === 'replay') return chk.resp;
      }
      if (isHousehold && user) r.ctx = memberCtx(params.hid, user);
      const out = rt.handler(r) as Resp;
      if (out instanceof Promise) throw new Error('sync route returned promise');
      if (idem) idemStore(idem, out);
      return out;
    });
  } catch (e) {
    const resp = errorResp(e);
    if (idem && resp.status < 500 && !(e instanceof ApiError && (e.code === 'IDEMPOTENCY_MISMATCH' || e.code === 'IDEMPOTENCY_IN_PROGRESS'))) {
      const st = idem;
      try {
        d.immediate(() => idemStore(st, resp));
      } catch {}
    }
    return resp;
  }
}

export function createHttpServer(): http.Server {
  const server = http.createServer((req, res) => {
    res.on('finish', maybeCollect);
    handle(req, res).catch((e) => {
      console.error(e);
      try {
        send(res, errorResp(e), req.method ?? 'GET');
      } catch {}
    });
  });
  server.keepAliveTimeout = 65000;
  return server;
}

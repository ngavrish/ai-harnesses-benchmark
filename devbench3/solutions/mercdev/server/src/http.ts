import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHmac, scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { App, Ctx, makeCtx, etagOf, now } from './core.js';
import { ApiError, canon, sha256 } from './util.js';

export interface Req {
  app: App;
  method: string;
  path: string;
  url: URL;
  params: Record<string, string>;
  query: Record<string, string>;
  body: any;
  raw: Buffer;
  headers: IncomingMessage['headers'];
  uid: string;
  ip: string;
}
export interface Res {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  raw?: Buffer | string;
  contentType?: string;
  stream?: (res: ServerResponse) => Promise<void>;
}
type Handler = (r: Req) => Res | Promise<Res> | unknown;
interface RouteOpts {
  auth?: boolean;
  async?: boolean;
  raw?: boolean;
  noIdem?: boolean;
  noLimit?: boolean;
}
interface Route {
  method: string;
  re: RegExp;
  keys: string[];
  h: Handler;
  o: RouteOpts;
}
export const routes: Route[] = [];

export function route(method: string, pattern: string, h: Handler, o: RouteOpts = {}): void {
  const keys: string[] = [];
  const re = new RegExp(
    '^' + pattern.replace(/\//g, '\\/').replace(/:(\w+)/g, (_m, k) => {
      keys.push(k);
      return '([^/]+)';
    }) + '$',
  );
  routes.push({ method, re, keys, h, o: { auth: true, ...o } });
}
export const H = '/api/households/:hid';
export const hctx = (r: Req, source = 'rest'): Ctx => makeCtx(r.app, r.params.hid, r.uid, source);

// ---------------- auth ----------------
const b64u = (b: Buffer | string): string => Buffer.from(b).toString('base64url');
export function signToken(app: App, uid: string): string {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const iat = Math.floor(now(app) / 1000);
  const p = b64u(JSON.stringify({ sub: uid, iat, exp: iat + 30 * 86400, jti: randomBytes(6).toString('hex') }));
  const s = createHmac('sha256', app.secret).update(h + '.' + p).digest('base64url');
  return `${h}.${p}.${s}`;
}
export function verifyToken(app: App, tok: string | undefined | null): string | null {
  if (!tok) return null;
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  const s = createHmac('sha256', app.secret).update(parts[0] + '.' + parts[1]).digest('base64url');
  const a = Buffer.from(s), b = Buffer.from(parts[2]);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (typeof p.exp !== 'number' || p.exp * 1000 <= now(app)) return null;
    const u = app.db.get<{ id: string; created_at: string }>('SELECT id, created_at FROM users WHERE id=?', p.sub);
    return u ? u.id : null;
  } catch {
    return null;
  }
}
export function hashPw(pw: string): string {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + scryptSync(pw, salt, 32, { N: 1024 }).toString('hex');
}
export function checkPw(pw: string, stored: string): boolean {
  const [salt, h] = stored.split(':');
  const x = scryptSync(pw, Buffer.from(salt, 'hex'), 32, { N: 1024 });
  return timingSafeEqual(x, Buffer.from(h, 'hex'));
}

// ---------------- rate limiting (shared via DB) ----------------
export function rateCheck(app: App, key: string, limit: number, windowMs: number, record: boolean): number {
  const t = now(app);
  return app.db.write(() => {
    app.db.run('DELETE FROM rl WHERE key=? AND at<=?', key, t - windowMs);
    const r = app.db.get<{ c: number; m: number }>('SELECT COUNT(*) c, MIN(at) m FROM rl WHERE key=?', key)!;
    if (r.c >= limit) return Math.max(1, Math.ceil((r.m + windowMs - t) / 1000));
    if (record) app.db.run('INSERT INTO rl(key, at) VALUES(?,?)', key, t);
    return 0;
  });
}
export function recordHit(app: App, key: string): void {
  app.db.write(() => app.db.run('INSERT INTO rl(key, at) VALUES(?,?)', key, now(app)));
}

// ---------------- dispatch ----------------
function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const h: Record<string, string> = { ...headers };
  let payload: Buffer | string | undefined;
  if (body !== undefined && status !== 204 && status !== 304) {
    if (Buffer.isBuffer(body) || typeof body === 'string') payload = body as any;
    else {
      payload = JSON.stringify(body);
      h['Content-Type'] = h['Content-Type'] ?? 'application/json; charset=utf-8';
    }
  }
  res.writeHead(status, h);
  res.end(payload);
}
const errBody = (e: ApiError) => ({ error: { code: e.code, message: e.message, ...e.extra } });

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, If-Match, If-None-Match, Accept',
  'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor, Idempotent-Replayed, Retry-After, Content-Disposition',
  'Access-Control-Max-Age': '600',
};

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function normalize(out: unknown, method: string): Res {
  if (out && typeof out === 'object' && ('__res' in (out as any))) return (out as any).__res;
  if (out === undefined) return { status: method === 'DELETE' ? 204 : 200 };
  return { status: 200, body: out };
}
export const reply = (status: number, body?: unknown, headers?: Record<string, string>): { __res: Res } => ({ __res: { status, body, headers } });

export async function handle(app: App, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const raw = await readBody(req);
  try {
    let match: { r: Route; params: Record<string, string> } | null = null;
    let pathMatched = false;
    for (const r of routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      match = { r, params };
      break;
    }
    if (!match) throw new ApiError(pathMatched ? 'NOT_FOUND' : 'NOT_FOUND', 'not found');
    const { r, params } = match;
    const query: Record<string, string> = {};
    url.searchParams.forEach((val, k) => (query[k] = val));
    const rq: Req = { app, method, path, url, params, query, body: undefined, raw, headers: req.headers, uid: '', ip: req.socket.remoteAddress ?? '' };
    const extra: Record<string, string> = {};
    if (r.o.auth) {
      const auth = req.headers.authorization;
      const tok = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null;
      const uid = verifyToken(app, tok);
      if (!uid) throw new ApiError('UNAUTHORIZED', 'invalid token');
      rq.uid = uid;
      if (!r.o.noLimit) {
        const ra = rateCheck(app, 'u:' + uid, app.cfg.rateLimit, 10000, true);
        if (ra) {
          send(res, 429, { error: { code: 'RATE_LIMITED', message: 'too many requests', retryAfter: ra } }, { ...CORS, 'Retry-After': String(ra) });
          return;
        }
      }
    }
    if (!r.o.raw && raw.length) {
      try {
        rq.body = JSON.parse(raw.toString('utf8'));
      } catch {
        throw new ApiError('VALIDATION', 'invalid JSON');
      }
    }
    const idemKey = req.headers['idempotency-key'];
    const useIdem = method !== 'GET' && !r.o.noIdem && r.o.auth && idemKey !== undefined;
    let result: Res;
    if (useIdem) {
      const key = String(idemKey);
      if (!/^[\x20-\x7e]{1,128}$/.test(key)) throw new ApiError('VALIDATION', 'invalid Idempotency-Key');
      const fp = sha256(method + ' ' + path + url.search + ' ' + canon(rq.body ?? null));
      result = await withIdem(app, rq.uid, key, fp, () => run(app, r, rq, method), !!r.o.async, r, rq);
      if (result.headers?.['Idempotent-Replayed']) Object.assign(extra, { 'Idempotent-Replayed': 'true' });
    } else {
      result = await run(app, r, rq, method);
    }
    const headers: Record<string, string> = { ...CORS, ...(result.headers ?? {}), ...extra };
    if (result.stream) {
      res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      await result.stream(res);
      res.end();
      return;
    }
    if (result.raw !== undefined) {
      if (result.contentType) headers['Content-Type'] = result.contentType;
      send(res, result.status ?? 200, result.raw, headers);
      return;
    }
    const status = result.status ?? 200;
    if (method === 'GET' && status === 200 && result.body !== undefined) {
      const et = etagOf(result.body);
      headers.ETag = et;
      const inm = req.headers['if-none-match'];
      if (inm && inm.split(',').map((s) => s.trim()).includes(et)) {
        send(res, 304, undefined, headers);
        return;
      }
    }
    send(res, status, result.body, headers);
  } catch (e) {
    if (e instanceof ApiError) {
      const h: Record<string, string> = { ...CORS };
      if (e.code === 'RATE_LIMITED') h['Retry-After'] = String(e.extra.retryAfter);
      send(res, e.status, errBody(e), h);
    } else {
      console.error(e);
      send(res, 500, { error: { code: 'INTERNAL', message: 'internal error' } }, CORS);
    }
  }
}

async function run(app: App, r: Route, rq: Req, method: string): Promise<Res> {
  try {
    if (r.o.async) return normalize(await r.h(rq), method);
    if (method === 'GET') return normalize(app.db.read(() => r.h(rq)), method);
    return normalize(app.db.write(() => r.h(rq)), method);
  } catch (e) {
    if (e instanceof ApiError) return { status: e.status, body: errBody(e), headers: e.code === 'RATE_LIMITED' ? { 'Retry-After': String(e.extra.retryAfter) } : undefined };
    throw e;
  }
}

async function withIdem(app: App, uid: string, key: string, fp: string, exec: () => Promise<Res>, isAsync: boolean, r?: Route, rq?: Req): Promise<Res> {
  const t = now(app);
  const lookup = (): Res | null => {
    app.db.run('DELETE FROM idem WHERE uid=? AND k=? AND (at<? OR (state=? AND at<?))', uid, key, t - 86400000, 'progress', t - 120000);
    const row = app.db.get<any>('SELECT * FROM idem WHERE uid=? AND k=?', uid, key);
    if (!row) return null;
    if (row.fp !== fp) throw new ApiError('IDEMPOTENCY_MISMATCH', 'idempotency key reused with different request');
    if (row.state !== 'done') throw new ApiError('IDEMPOTENCY_IN_PROGRESS', 'request in progress');
    const saved = JSON.parse(row.body);
    return { status: row.status, body: saved.b ?? undefined, headers: { ...(saved.h ?? {}), 'Idempotent-Replayed': 'true' } };
  };
  const store = (result: Res): void => {
    const status = result.status ?? 200;
    if (status >= 500) app.db.run('DELETE FROM idem WHERE uid=? AND k=?', uid, key);
    else
      app.db.run(
        'INSERT INTO idem(uid,k,fp,state,status,body,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(uid,k) DO UPDATE SET state=excluded.state, status=excluded.status, body=excluded.body',
        uid, key, fp, 'done', status, JSON.stringify({ b: result.body ?? null, h: result.headers ?? {} }), t,
      );
  };
  if (!isAsync && r && rq) {
    // one atomic transaction: replay check, handler, stored response
    return app.db.write(() => {
      const prev = lookup();
      if (prev) return prev;
      let result: Res;
      try {
        result = normalize(app.db.savepoint(() => r.h(rq)), rq.method);
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        result = { status: e.status, body: errBody(e) };
      }
      store(result);
      return result;
    });
  }
  const prev = app.db.write(() => {
    const p = lookup();
    if (!p) app.db.run('INSERT INTO idem(uid,k,fp,state,at) VALUES(?,?,?,?,?)', uid, key, fp, 'progress', t);
    return p;
  });
  if (prev) return prev;
  let result: Res;
  try {
    result = await exec();
  } catch (e) {
    app.db.write(() => app.db.run('DELETE FROM idem WHERE uid=? AND k=?', uid, key));
    throw e;
  }
  app.db.write(() => store(result));
  return result;
}

import http from 'node:http';
import { ApiError } from './core/errors.js';
import { errorBody, isRes, matchRoute, type Req, type Res } from './core/http.js';
import { bearer, verifyToken } from './core/auth.js';
import { get, run, writeTx, readTx, savepoint } from './core/db.js';
import { now, refreshClock } from './core/clock.js';
import { canon, sha256 } from './core/util.js';

const RATE_LIMIT = Number(process.env.RATE_LIMIT || 600);
const MAX_BODY = 30 * 1024 * 1024;

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, If-Match, If-None-Match, Accept',
  'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor, Idempotent-Replayed, Retry-After, Content-Disposition',
  'Access-Control-Max-Age': '600',
};

function send(res: http.ServerResponse, r: Res): void {
  const headers: Record<string, string> = { ...CORS, ...(r.headers ?? {}) };
  if (r.raw !== undefined) {
    res.writeHead(r.status, headers);
    res.end(r.raw);
    return;
  }
  if (r.body === undefined || r.status === 204 || r.status === 304) {
    res.writeHead(r.status, headers);
    res.end();
    return;
  }
  const json = JSON.stringify(r.body);
  headers['Content-Type'] = 'application/json; charset=utf-8';
  res.writeHead(r.status, headers);
  res.end(json);
}

function errRes(e: unknown): Res {
  if (e instanceof ApiError) {
    const headers: Record<string, string> = {};
    if (e.code === 'RATE_LIMITED' && e.extra?.retryAfter) headers['Retry-After'] = String(e.extra.retryAfter);
    return { status: e.status, body: errorBody(e), headers };
  }
  console.error(e);
  return { status: 500, body: { error: { code: 'INTERNAL', message: 'internal error' } } };
}

function toRes(v: unknown, method: string, defStatus?: number): Res {
  if (isRes(v)) return v;
  if (v === undefined) return { status: method === 'DELETE' ? 204 : 200 };
  return { status: defStatus ?? 200, body: v };
}

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new ApiError('TOO_LARGE', 'body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function rateLimit(userId: string): void {
  const t = now();
  writeTx(() => {
    const window = t - 10_000;
    const c = get<{ c: number; m: number | null }>('SELECT COUNT(*) c, MIN(ts) m FROM rate_hits WHERE user_id = ? AND ts > ?', userId, window);
    if ((c?.c ?? 0) >= RATE_LIMIT) {
      const retry = Math.max(1, Math.ceil(((c?.m ?? t) + 10_000 - t) / 1000));
      throw new ApiError('RATE_LIMITED', 'too many requests', { retryAfter: retry });
    }
    run('INSERT INTO rate_hits (user_id, ts) VALUES (?, ?)', userId, t);
  });
}

let lastPrune = 0;
function prune(): void {
  const t = Date.now();
  if (t - lastPrune < 30_000) return;
  lastPrune = t;
  try {
    writeTx(() => {
      run('DELETE FROM rate_hits WHERE ts < ?', now() - 60_000);
      run('DELETE FROM login_fail WHERE ts < ?', now() - 120_000);
      run('DELETE FROM idem WHERE created < ?', now() - 24 * 3600 * 1000);
      run('DELETE FROM bus WHERE created < ?', Date.now() - 120_000);
    });
  } catch {}
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }
  let r: Res;
  try {
    r = await processReq(req, res, method);
  } catch (e) {
    r = errRes(e);
  }
  if (r.stream) {
    try {
      res.writeHead(200, { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      await r.stream(res);
    } catch (e) {
      console.error(e);
    }
    res.end();
    return;
  }
  send(res, r);
}

async function processReq(hreq: http.IncomingMessage, hres: http.ServerResponse, method: string): Promise<Res> {
  void hres;
  const url = new URL(hreq.url ?? '/', 'http://localhost');
  const path = url.pathname;
  const m = matchRoute(method, path);
  if (!m) return errRes(new ApiError('NOT_FOUND', 'no such route'));
  const { route, params } = m;
  refreshClock();
  prune();
  const raw = MUTATING.has(method) || method === 'GET' ? await readBody(hreq) : Buffer.alloc(0);
  let body: any = undefined;
  if (raw.length > 0 && path !== '/api/billing/webhook') {
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      return errRes(new ApiError('VALIDATION', 'invalid JSON'));
    }
  }
  const req: Req = {
    method,
    path,
    query: url.searchParams,
    headers: hreq.headers,
    body,
    rawBody: raw,
    params,
    userId: '',
    ip: hreq.socket.remoteAddress ?? '',
  };
  const opts = route.opts;
  if (opts.auth !== false) {
    const uid = verifyToken(bearer(hreq.headers.authorization));
    if (!uid) return errRes(new ApiError('UNAUTHORIZED', 'invalid or missing token'));
    req.userId = uid;
    if (opts.rateLimit !== false) rateLimit(uid);
  }
  const mode = opts.mode ?? (MUTATING.has(method) ? 'tx' : 'read');
  const idemKey = hreq.headers['idempotency-key'];
  const useIdem = MUTATING.has(method) && opts.idempotency !== false && idemKey !== undefined && req.userId;
  if (useIdem) {
    const key = Array.isArray(idemKey) ? idemKey[0] : idemKey;
    if (!/^[\x21-\x7e]{1,128}$/.test(key)) return errRes(new ApiError('VALIDATION', 'invalid Idempotency-Key'));
    const bodyHash = sha256(canon(body ?? null));
    return runIdempotent(req, key, bodyHash, mode, () => route.handler(req), opts.status);
  }
  return runMode(mode, () => route.handler(req), method, opts.status);
}

async function runMode(mode: string, fn: () => unknown, method: string, status?: number): Promise<Res> {
  try {
    if (mode === 'tx') return toRes(writeTx(fn), method, status);
    if (mode === 'read') return toRes(readTx(fn), method, status);
    return toRes(await fn(), method, status);
  } catch (e) {
    return errRes(e);
  }
}

interface IdemRow { method: string; path: string; body_hash: string; state: string; status: number; headers: string; body: string; created: number }

function lookupIdem(req: Req, key: string, bodyHash: string): Res | null {
  const row = get<IdemRow>('SELECT * FROM idem WHERE user_id = ? AND k = ?', req.userId, key);
  if (!row || row.created < now() - 24 * 3600 * 1000) return null;
  if (row.method !== req.method || row.path !== req.path || row.body_hash !== bodyHash) {
    throw new ApiError('IDEMPOTENCY_MISMATCH', 'idempotency key reused with different request');
  }
  if (row.state === 'progress') {
    if (row.created > now() - 120_000) throw new ApiError('IDEMPOTENCY_IN_PROGRESS', 'request in progress');
    return null;
  }
  const headers = { ...JSON.parse(row.headers || '{}'), 'Idempotent-Replayed': 'true' };
  return { status: row.status, body: row.body ? JSON.parse(row.body) : undefined, headers };
}

function storeIdem(req: Req, key: string, bodyHash: string, r: Res): void {
  if (r.status >= 500) {
    run("DELETE FROM idem WHERE user_id = ? AND k = ?", req.userId, key);
    return;
  }
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.headers ?? {})) if (/^(etag|x-next-cursor|retry-after)$/i.test(k)) headers[k] = v;
  run(
    `INSERT INTO idem (user_id, k, method, path, body_hash, state, status, headers, body, created) VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, k) DO UPDATE SET method=excluded.method, path=excluded.path, body_hash=excluded.body_hash, state=excluded.state,
     status=excluded.status, headers=excluded.headers, body=excluded.body, created=excluded.created`,
    req.userId, key, req.method, req.path, bodyHash, 'done', r.status, JSON.stringify(headers), r.body === undefined ? null : JSON.stringify(r.body), now(),
  );
}

async function runIdempotent(req: Req, key: string, bodyHash: string, mode: string, fn: () => unknown, status?: number): Promise<Res> {
  if (mode === 'tx') {
    try {
      return writeTx(() => {
        const prev = lookupIdem(req, key, bodyHash);
        if (prev) return prev;
        let r: Res;
        try {
          r = toRes(savepoint(fn), req.method, status);
        } catch (e) {
          r = errRes(e);
        }
        storeIdem(req, key, bodyHash, r);
        return r;
      });
    } catch (e) {
      return errRes(e);
    }
  }
  // async handlers: mark in progress first
  try {
    const prev = writeTx(() => {
      const p = lookupIdem(req, key, bodyHash);
      if (p) return p;
      run(
        `INSERT INTO idem (user_id, k, method, path, body_hash, state, status, headers, body, created) VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(user_id, k) DO UPDATE SET method=excluded.method, path=excluded.path, body_hash=excluded.body_hash, state='progress', created=excluded.created`,
        req.userId, key, req.method, req.path, bodyHash, 'progress', 0, '{}', null, now(),
      );
      return null;
    });
    if (prev) return prev;
  } catch (e) {
    return errRes(e);
  }
  let r: Res;
  try {
    r = toRes(await fn(), req.method, status);
  } catch (e) {
    r = errRes(e);
  }
  if (r.stream) {
    try {
      writeTx(() => run('DELETE FROM idem WHERE user_id = ? AND k = ?', req.userId, key));
    } catch {}
    return r;
  }
  try {
    writeTx(() => storeIdem(req, key, bodyHash, r));
  } catch {}
  return r;
}

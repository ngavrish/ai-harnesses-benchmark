import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { App } from '../app.js';
import { q, writeTx } from '../db.js';
import { ApiError, validation } from '../errors.js';
import { procAlive } from '../procs.js';
import { canon } from '../core/mutate.js';
import { etagOf } from '../core/store.js';
import { Ctx, loadHousehold, loadMember, roleAtLeast, type UserRow } from './context.js';
import { verifyJwt } from './jwt.js';
import { HANDLED, Reply } from './router.js';

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, If-Match, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor, Idempotent-Replayed, Retry-After, Content-Disposition',
};

const IDEM_TTL = 24 * 3600 * 1000;
const STORED_HEADERS = ['content-type', 'x-next-cursor', 'etag', 'location'];

export function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let n = 0;
    req.on('data', (c: Buffer) => {
      n += c.length;
      if (n > max) {
        reject(validation('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  const h: Record<string, string> = { ...CORS, ...headers };
  if (status === 204 || status === 304 || body === undefined) {
    res.writeHead(status, h);
    res.end();
    return;
  }
  const s = typeof body === 'string' && h['Content-Type'] ? body : JSON.stringify(body);
  if (!h['Content-Type']) h['Content-Type'] = 'application/json; charset=utf-8';
  res.writeHead(status, h);
  res.end(s);
}

/** Authenticates a bearer token: returns the user or null (bad signature, expired, deleted user, stale token_gen). */
export function authenticate(app: App, token: string | undefined): UserRow | null {
  if (!token) return null;
  const p = verifyJwt(token, app.jwtSecret);
  if (!p || typeof p.sub !== 'string' || typeof p.exp !== 'number') return null;
  if (p.exp * 1000 <= app.clock.now().getTime()) return null;
  const u = q(app.db, 'SELECT * FROM users WHERE id = ?').get(p.sub) as UserRow | undefined;
  if (!u || u.token_gen !== p.gen) return null;
  return u;
}

function bearer(ctx: Ctx): string | undefined {
  const h = ctx.header('authorization');
  if (!h) return undefined;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : undefined;
}

/** Sliding-window limiter stored in table rl. Returns retryAfter seconds if limited (attempt not counted), else null (counted). */
export function rateHit(app: App, key: string, limit: number, windowMs: number, count = true): number | null {
  return writeTx(app.db, () => {
    const now = app.clock.now().getTime();
    // rows "from the future" (test clock moved back) would otherwise never age out
    q(app.db, 'DELETE FROM rl WHERE key = ? AND (at <= ? OR at > ?)').run(key, now - windowMs, now);
    const r = q(app.db, 'SELECT COUNT(*) AS n, MIN(at) AS oldest FROM rl WHERE key = ?').get(key) as { n: number; oldest: number | null };
    if (r.n >= limit) return Math.max(1, Math.ceil(((r.oldest ?? now) + windowMs - now) / 1000));
    if (count) q(app.db, 'INSERT INTO rl(key, at) VALUES (?, ?)').run(key, now);
    return null;
  });
}

export function rateLimited(retryAfter: number): ApiError {
  return new ApiError('RATE_LIMITED', 'too many requests', { retryAfter });
}

interface IdemRow {
  method: string;
  path: string;
  body_hash: string;
  status: number | null;
  body: string | null;
  headers: string | null;
  created_at: number;
  owner: string | null;
}

export async function handleRequest(app: App, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    send(res, 204, undefined);
    return;
  }
  const ctx = new Ctx(app, req, res, method, url.pathname);
  for (const [k, v] of url.searchParams) if (!(k in ctx.query)) ctx.query[k] = v;
  let idem: { scope: string; key: string } | null = null;
  try {
    const m = app.router.match(method, url.pathname);
    if (!m) throw new ApiError('NOT_FOUND', 'route not found');
    const { route } = m;
    ctx.params = m.params;
    const isTest = url.pathname.startsWith('/api/__test/');
    // auth
    if (route.opts.auth !== false) {
      const u = authenticate(app, bearer(ctx));
      if (!u) throw new ApiError('UNAUTHORIZED', 'invalid or missing token');
      ctx.user = u;
      if (route.opts.rateLimit !== false && !isTest) {
        const ra = rateHit(app, `u:${u.id}`, app.config.rateLimit, 10000);
        if (ra !== null) {
          send(res, 429, rateLimited(ra).toBody(), { 'Retry-After': String(ra) });
          return;
        }
      }
    }
    // body (an invalid-JSON 400 is raised after the idempotency registration so it is stored under the key)
    ctx.rawBody = await readBody(req, route.opts.maxBody ?? 50 * 1024 * 1024);
    let badJson = false;
    if (ctx.rawBody.length > 0) {
      const ct = ctx.header('content-type') ?? '';
      if (ct === '' || /json/i.test(ct)) {
        try {
          ctx.body = JSON.parse(ctx.rawBody.toString('utf8'));
        } catch {
          badJson = true;
        }
      }
    }
    // idempotency
    const key = ctx.header('idempotency-key');
    if (key !== undefined && method !== 'GET' && route.opts.idempotency !== false && !isTest) {
      if (key.length < 1 || key.length > 128 || !/^[\x20-\x7e]+$/.test(key)) throw validation('invalid Idempotency-Key');
      ctx.idemKey = key;
      const scope = ctx.user ? `u:${ctx.user.id}` : `ip:${ctx.ip}`;
      const bodyHash = badJson
        ? 'raw:' + crypto.createHash('sha256').update(ctx.rawBody).digest('hex')
        : crypto.createHash('sha256').update(canon(ctx.body ?? null)).digest('hex');
      const pathKey = url.pathname + url.search;
      const replay = writeTx(app.db, (): IdemRow | 'go' => {
        const now = app.clock.now().getTime();
        let row = q(app.db, 'SELECT * FROM idem WHERE scope = ? AND key = ?').get(scope, key) as IdemRow | undefined;
        if (row && row.created_at <= now - IDEM_TTL) {
          q(app.db, 'DELETE FROM idem WHERE scope = ? AND key = ?').run(scope, key);
          row = undefined;
        }
        if (row) {
          if (row.method !== method || row.path !== pathKey || row.body_hash !== bodyHash)
            throw new ApiError('IDEMPOTENCY_MISMATCH', 'idempotency key reused with different request');
          if (row.status !== null) return row;
          if (procAlive(app, row.owner)) throw new ApiError('IDEMPOTENCY_IN_PROGRESS', 'request in progress');
          q(app.db, 'UPDATE idem SET owner = ? WHERE scope = ? AND key = ?').run(app.procId, scope, key);
          return 'go';
        }
        q(app.db, 'INSERT INTO idem(scope, key, method, path, body_hash, status, created_at, owner) VALUES (?,?,?,?,?,NULL,?,?)').run(
          scope, key, method, pathKey, bodyHash, now, app.procId,
        );
        return 'go';
      });
      if (replay !== 'go') {
        const headers: Record<string, string> = { ...(JSON.parse(replay.headers ?? '{}') as Record<string, string>), 'Idempotent-Replayed': 'true' };
        send(res, replay.status!, replay.body === null ? undefined : replay.body, { ...headers, 'Content-Type': headers['Content-Type'] ?? 'application/json; charset=utf-8' });
        return;
      }
      idem = { scope, key };
    }
    // household (membership/role checks precede the invalid-JSON 400: non-member → 404, insufficient role → 403)
    if (route.opts.household !== false && 'hid' in ctx.params) {
      const hh = loadHousehold(app, ctx.params.hid);
      const mem = hh && ctx.user ? loadMember(app, hh.id, ctx.user.id) : undefined;
      if (!hh || (route.opts.auth !== false && !mem)) throw new ApiError('NOT_FOUND', 'household not found');
      ctx.hh = hh;
      ctx.member = mem;
      if (route.opts.auth !== false && !roleAtLeast(mem?.role, route.opts.minRole ?? 'viewer')) throw new ApiError('FORBIDDEN', 'insufficient role');
    }
    if (badJson) throw validation('invalid JSON');
    let out = await route.handler(ctx);
    if (out === HANDLED) {
      if (idem) finishIdem(app, idem, 500, undefined, {});
      return;
    }
    if (!(out instanceof Reply)) out = new Reply(200, out);
    const r = out as Reply;
    if (method === 'GET' && r.status === 200 && r.body !== undefined) {
      const tag = etagOf(r.body);
      r.headers.ETag = tag;
      const inm = ctx.header('if-none-match');
      if (inm && inm.split(',').map((s) => s.trim()).includes(tag)) {
        send(res, 304, undefined, { ETag: tag });
        return;
      }
    }
    if (idem) finishIdem(app, idem, r.status, r.body, r.headers);
    send(res, r.status, r.body, r.headers);
  } catch (e) {
    let err: ApiError;
    if (e instanceof ApiError) err = e;
    else {
      console.error(e);
      err = new ApiError('INTERNAL', 'internal error');
    }
    const headers: Record<string, string> = {};
    if (err.code === 'RATE_LIMITED' && err.extra?.retryAfter) headers['Retry-After'] = String(err.extra.retryAfter);
    if (idem) finishIdem(app, idem, err.status, err.toBody(), headers);
    send(res, err.status, err.toBody(), headers);
  }
}

function finishIdem(app: App, idem: { scope: string; key: string }, status: number, body: unknown, headers: Record<string, string>): void {
  try {
    writeTx(app.db, () => {
      if (status >= 500) q(app.db, 'DELETE FROM idem WHERE scope = ? AND key = ?').run(idem.scope, idem.key);
      else {
        const h: Record<string, string> = {};
        for (const [k, v] of Object.entries(headers)) if (STORED_HEADERS.includes(k.toLowerCase())) h[k] = v;
        q(app.db, 'UPDATE idem SET status = ?, body = ?, headers = ?, owner = NULL WHERE scope = ? AND key = ?').run(
          status, body === undefined ? null : JSON.stringify(body), JSON.stringify(h), idem.scope, idem.key,
        );
      }
    });
  } catch (e) {
    console.error('idempotency store failed', e);
    // don't leave the key owned by this (always "alive") process: that would answer 409 IN_PROGRESS for 24 h
    try {
      writeTx(app.db, () => q(app.db, 'DELETE FROM idem WHERE scope = ? AND key = ? AND status IS NULL').run(idem.scope, idem.key));
    } catch {}
  }
}

import crypto from 'node:crypto';
import { db } from './db.js';
import { now } from './clock.js';
import { ApiError } from './lib/errors.js';

let secret = '';

export function initAuth(envSecret: string | undefined): void {
  if (envSecret) {
    secret = envSecret;
    return;
  }
  const d = db();
  secret = d.immediate(() => {
    const row = d.get<{ v: string }>("SELECT v FROM meta WHERE k = 'jwt_secret'");
    if (row) return row.v;
    const s = crypto.randomBytes(32).toString('hex');
    d.run("INSERT INTO meta (k, v) VALUES ('jwt_secret', ?)", s);
    return s;
  });
}

export function serverSecret(): string {
  return secret;
}

function b64url(buf: Buffer | string): string {
  return Buffer.from(buf).toString('base64url');
}

const TOKEN_TTL_S = 400 * 24 * 3600;

export function signToken(userId: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const iat = Math.floor(now() / 1000);
  const payload = b64url(JSON.stringify({ sub: userId, iat, exp: iat + TOKEN_TTL_S, jti: crypto.randomBytes(6).toString('hex') }));
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

/** returns userId or null */
export function verifyToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const sig = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(parts[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof p.sub !== 'string' || typeof p.exp !== 'number') return null;
    if (p.exp * 1000 < now()) return null;
    return p.sub;
  } catch {
    return null;
  }
}

export interface User {
  id: string;
  email: string;
  created_at: string;
}

export function userFromToken(token: string | undefined | null): User | null {
  if (!token) return null;
  const id = verifyToken(token);
  if (!id) return null;
  const u = db().get<User>('SELECT id, email, created_at FROM users WHERE id = ? AND deleted = 0', id);
  return u ?? null;
}

export function requireUser(authHeader: string | undefined): User {
  const m = /^Bearer\s+(.+)$/i.exec(authHeader ?? '');
  const u = userFromToken(m?.[1]);
  if (!u) throw new ApiError('UNAUTHORIZED', 'invalid token');
  return u;
}

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 32, { N: 4096, r: 8, p: 1 });
  return `s1$${salt.toString('hex')}$${h.toString('hex')}`;
}

export function checkPassword(pw: string, stored: string): boolean {
  const [, saltHex, hHex] = stored.split('$');
  const h = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 32, { N: 4096, r: 8, p: 1 });
  const ref = Buffer.from(hHex, 'hex');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}

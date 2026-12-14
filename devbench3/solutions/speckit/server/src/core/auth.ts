import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getMeta, setMeta, writeTx, get } from './db.js';
import { now } from './clock.js';
import { ApiError } from './errors.js';

let secret = '';
const TOKEN_TTL_MS = 365 * 24 * 3600 * 1000;

export function initSecret(): void {
  if (process.env.JWT_SECRET) {
    secret = process.env.JWT_SECRET;
    return;
  }
  writeTx(() => {
    let s = getMeta('jwt_secret');
    if (!s) {
      s = randomBytes(32).toString('hex');
      setMeta('jwt_secret', s);
    }
    secret = s;
  });
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export function signToken(userId: string): string {
  const header = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const iat = Math.floor(now() / 1000);
  const payload = b64u(JSON.stringify({ sub: userId, iat, exp: iat + TOKEN_TTL_MS / 1000, jti: randomBytes(6).toString('hex') }));
  const sig = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function verifyToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const sig = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  let given: Buffer;
  try {
    given = Buffer.from(parts[2], 'base64url');
  } catch {
    return null;
  }
  if (given.length !== sig.length || !timingSafeEqual(given, sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof p.sub !== 'string') return null;
    if (typeof p.exp !== 'number' || p.exp * 1000 < now()) return null;
    const u = get<{ id: string }>('SELECT id FROM users WHERE id = ?', p.sub);
    if (!u) return null;
    return p.sub;
  } catch {
    return null;
  }
}

export function bearer(h: string | undefined): string | null {
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

export function requireUser(authHeader: string | undefined): string {
  const uid = verifyToken(bearer(authHeader));
  if (!uid) throw new ApiError('UNAUTHORIZED', 'invalid or missing token');
  return uid;
}

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const h = scryptSync(pw, salt, 32, { N: 1024 });
  return `${salt.toString('hex')}:${h.toString('hex')}`;
}

export function checkPassword(pw: string, stored: string): boolean {
  const [s, h] = stored.split(':');
  const calc = scryptSync(pw, Buffer.from(s, 'hex'), 32, { N: 1024 });
  return timingSafeEqual(calc, Buffer.from(h, 'hex'));
}

export function mac(s: string): string {
  return createHmac('sha256', secret + ':cursor').update(s).digest('base64url').slice(0, 22);
}

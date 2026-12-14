import crypto from 'node:crypto';
import type { App } from '../app.js';
import { isValidTimezone } from '../clock.js';
import { type Db, q, writeTx } from '../db.js';
import { ApiError, notFound, validation } from '../errors.js';
import { type Ctx, type UserRow } from '../http/context.js';
import { signJwt } from '../http/jwt.js';
import { rateHit, rateLimited } from '../http/pipeline.js';
import { created, noContent, type Router } from '../http/router.js';
import { isDate } from './dates.js';
import { formatRate, parseRate } from './money.js';
import { recordAudit } from './mutate.js';
import {
  type HouseholdRow,
  householdViewHooks,
  type MemberRow,
  memberAddHooks, memberChangedHooks, memberRemoveHooks,
  memberViewHooks,
  type Role,
  writeGuards,
} from './registry.js';
import { isCurrency, isObj, reqBool, reqName, requireObj } from './validate.js';

const TOKEN_TTL_S = 7 * 24 * 3600;

export function normalizeEmail(v: unknown): string {
  if (typeof v !== 'string') throw validation('email must be a string');
  const e = v.trim().toLowerCase();
  const parts = e.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1] || e.length > 254) throw validation('invalid email');
  return e;
}

let dummyPw: string | undefined;

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 32, { N: 4096 });
  return `${salt.toString('hex')}:${h.toString('hex')}`;
}

export function checkPassword(pw: string, stored: string): boolean {
  const [s, h] = stored.split(':');
  const got = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 32, { N: 4096 });
  return crypto.timingSafeEqual(got, Buffer.from(h, 'hex'));
}

export function issueToken(app: App, u: UserRow): string {
  const iat = Math.floor(app.clock.now().getTime() / 1000);
  return signJwt({ sub: u.id, gen: u.token_gen, iat, exp: iat + TOKEN_TTL_S }, app.jwtSecret);
}

export function householdView(db: Db, hh: HouseholdRow, role: Role | null): Record<string, unknown> {
  const v: Record<string, unknown> = {
    id: hh.id,
    name: hh.name,
    baseCurrency: hh.base_currency,
    timezone: hh.timezone,
    autoRecurring: !!hh.auto_recurring,
    closedThrough: hh.closed_through ?? null,
    role,
  };
  for (const h of householdViewHooks) h(db, hh, v);
  return v;
}

export function memberView(db: Db, m: MemberRow): Record<string, unknown> {
  const u = q(db, 'SELECT email FROM users WHERE id = ?').get(m.user_id) as { email: string } | undefined;
  const v: Record<string, unknown> = {
    userId: m.user_id,
    email: u?.email ?? null,
    role: m.role,
    accounts: m.role === 'owner' ? 'all' : JSON.parse(m.accounts),
    entities: m.role === 'owner' ? 'all' : JSON.parse(m.entities),
  };
  for (const h of memberViewHooks) h(db, m, v);
  return v;
}

function memberAuditState(db: Db, m: MemberRow) {
  const u = q(db, 'SELECT email FROM users WHERE id = ?').get(m.user_id) as { email: string } | undefined;
  return { userId: m.user_id, email: u?.email ?? null, role: m.role };
}

export function listMembers(db: Db, hid: string): MemberRow[] {
  return q(db, 'SELECT * FROM members WHERE hid = ? ORDER BY ord').all(hid) as unknown as MemberRow[];
}

function parseRole(v: unknown): 'editor' | 'viewer' {
  if (v !== 'editor' && v !== 'viewer') throw validation('role must be editor or viewer');
  return v;
}

export function registerHouseholdRoutes(r: Router, app: App): void {
  const db = app.db;
  r.get('/api/health', () => ({ ok: true }), { auth: false, rateLimit: false, idempotency: false });

  r.post(
    '/api/auth/register',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const email = normalizeEmail(b.email);
      if (typeof b.password !== 'string' || b.password.length < 8) throw validation('password must be at least 8 characters');
      const pw = hashPassword(b.password);
      const user = writeTx(db, () => {
        if (q(db, 'SELECT 1 AS x FROM users WHERE email = ?').get(email)) throw new ApiError('EMAIL_TAKEN', 'email taken');
        const id = crypto.randomUUID();
        q(db, 'INSERT INTO users(id, email, pw, token_gen, created_at) VALUES (?,?,?,0,?)').run(id, email, pw, app.clock.now().toISOString());
        return q(db, 'SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
      });
      return created({ user: { id: user.id, email: user.email }, token: issueToken(app, user) });
    },
    { auth: false, maxBody: 64 * 1024 },
  );

  r.post(
    '/api/auth/login',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      if (typeof b.email !== 'string' || typeof b.password !== 'string') throw validation('email and password required');
      const email = b.email.trim().toLowerCase();
      const key = `login:${ctx.ip}:${email}`;
      const ra = rateHit(app, key, 20, 60000, false);
      if (ra !== null) throw rateLimited(ra);
      const u = q(db, 'SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
      // unknown email still pays for one scrypt (no timing-based user enumeration)
      const ok = checkPassword(b.password, u?.pw ?? (dummyPw ??= hashPassword(crypto.randomUUID()))) && !!u;
      // re-check the limit and count a failure in one tx (concurrent failures cannot overshoot the limit)
      const ra2 = rateHit(app, key, 20, 60000, !ok);
      if (ra2 !== null) throw rateLimited(ra2);
      if (!ok || !u) throw new ApiError('UNAUTHORIZED', 'invalid email or password');
      return { user: { id: u.id, email: u.email }, token: issueToken(app, u) };
    },
    { auth: false, maxBody: 64 * 1024 },
  );

  r.get('/api/me', (ctx: Ctx) => {
    const u = ctx.user!;
    const rows = q(db, 'SELECT h.*, m.role AS m_role FROM members m JOIN households h ON h.id = m.hid WHERE m.user_id = ? ORDER BY m.ord').all(
      u.id,
    ) as unknown as Array<HouseholdRow & { m_role: Role }>;
    return { user: { id: u.id, email: u.email }, households: rows.map((h) => householdView(db, h, h.m_role)) };
  });

  r.post('/api/households', (ctx: Ctx) => {
    const b = requireObj(ctx.body);
    const name = reqName(b.name, 'name');
    if (!isCurrency(b.baseCurrency)) throw validation('baseCurrency must match ^[A-Z]{3}$');
    const tz = b.timezone === undefined || b.timezone === null ? 'UTC' : b.timezone;
    if (!isValidTimezone(tz)) throw validation('unknown timezone');
    const hh = createHousehold(app, ctx.user!.id, name, b.baseCurrency, tz);
    return created(householdView(db, hh, 'owner'));
  });

  r.get('/api/households/:hid', (ctx: Ctx) => householdView(db, ctx.hh!, ctx.role));

  r.patch(
    '/api/households/:hid',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const name = 'name' in b ? reqName(b.name, 'name') : undefined;
      if ('timezone' in b && !isValidTimezone(b.timezone)) throw validation('unknown timezone');
      const auto = 'autoRecurring' in b ? reqBool(b.autoRecurring, 'autoRecurring') : undefined;
      const hh = ctx.write(() => {
        const sets: string[] = [];
        const vals: Array<string | number> = [];
        if (name !== undefined) {
          sets.push('name = ?');
          vals.push(name);
        }
        if ('timezone' in b) {
          sets.push('timezone = ?');
          vals.push(b.timezone);
        }
        if (auto !== undefined) {
          sets.push('auto_recurring = ?');
          vals.push(auto ? 1 : 0);
          if (auto && !ctx.hh!.auto_recurring) sets.push('last_auto_run = NULL');
        }
        if (sets.length) db.prepare(`UPDATE households SET ${sets.join(', ')} WHERE id = ?`).run(...vals, ctx.hid);
        return q(db, 'SELECT * FROM households WHERE id = ?').get(ctx.hid) as unknown as HouseholdRow;
      });
      return householdView(db, hh, ctx.role);
    },
    { minRole: 'owner' },
  );

  // members
  r.get('/api/households/:hid/members', (ctx: Ctx) => listMembers(db, ctx.hid).map((m) => memberView(db, m)));

  r.post(
    '/api/households/:hid/members',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const email = normalizeEmail(b.email);
      const role = parseRole(b.role);
      const m = ctx.write((c) => {
        const u = q(db, 'SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
        if (!u) throw notFound('user not found');
        if (q(db, 'SELECT 1 AS x FROM members WHERE hid = ? AND user_id = ?').get(c.hid, u.id)) throw new ApiError('ALREADY_MEMBER', 'already a member');
        for (const h of memberAddHooks) h(c, u.id, role);
        q(db, 'INSERT INTO members(hid, user_id, role) VALUES (?,?,?)').run(c.hid, u.id, role);
        const m = q(db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(c.hid, u.id) as unknown as MemberRow;
        recordAudit({ ...c, source: 'members' }, 'member', u.id, 'create', null, memberAuditState(db, m));
        for (const h of memberChangedHooks) h(c, 'added', u.id, role);
        return m;
      });
      return created(memberView(db, m));
    },
    { minRole: 'owner' },
  );

  r.patch(
    '/api/households/:hid/members/:userId',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      if (b.role === 'owner') throw validation('cannot assign owner role');
      const role = parseRole(b.role);
      const m = ctx.write((c) => {
        const cur = q(db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(c.hid, ctx.params.userId) as MemberRow | undefined;
        if (!cur) throw notFound('member not found');
        if (cur.role === 'owner') throw validation('cannot change owner');
        if (cur.role === role) return cur;
        q(db, 'UPDATE members SET role = ? WHERE hid = ? AND user_id = ?').run(role, c.hid, cur.user_id);
        const next = { ...cur, role };
        recordAudit({ ...c, source: 'members' }, 'member', cur.user_id, 'update', memberAuditState(db, cur), memberAuditState(db, next));
        return next;
      });
      return memberView(db, m);
    },
    { minRole: 'owner' },
  );

  r.delete(
    '/api/households/:hid/members/:userId',
    (ctx: Ctx) => {
      ctx.write((c) => removeMember(c, ctx.params.userId));
      app.live.closeMember(ctx.hid, ctx.params.userId);
      return noContent();
    },
    { minRole: 'owner' },
  );

  // rates
  r.put(
    '/api/households/:hid/rates/:currency/:date',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const { currency, date } = ctx.params;
      if (!isCurrency(currency)) throw validation('invalid currency');
      if (!isDate(date)) throw validation('invalid date');
      if (currency === ctx.hh!.base_currency) throw validation('cannot set rate for base currency');
      const micro = parseRate(b.rate);
      if (micro === null) throw validation('rate must be a decimal string > 0 with at most 6 decimals');
      const after = { currency, date, rate: formatRate(micro) };
      ctx.write((c) => {
        const cur = q(db, 'SELECT rate FROM rates WHERE hid = ? AND currency = ? AND date = ?').get(c.hid, currency, date) as { rate: number } | undefined;
        const before = cur ? { currency, date, rate: formatRate(cur.rate) } : null;
        for (const g of writeGuards) g(c, 'rate', before, after);
        q(db, 'INSERT INTO rates(hid, currency, date, rate) VALUES (?,?,?,?) ON CONFLICT(hid, currency, date) DO UPDATE SET rate = excluded.rate').run(
          c.hid, currency, date, micro,
        );
      });
      return after;
    },
    { minRole: 'editor' },
  );

  r.get('/api/households/:hid/rates', (ctx: Ctx) => {
    const rows = q(db, 'SELECT currency, date, rate FROM rates WHERE hid = ? ORDER BY currency, date').all(ctx.hid) as Array<{
      currency: string;
      date: string;
      rate: number;
    }>;
    return rows.map((x) => ({ currency: x.currency, date: x.date, rate: formatRate(x.rate) }));
  });

  r.delete(
    '/api/households/:hid/rates/:currency/:date',
    (ctx: Ctx) => {
      const { currency, date } = ctx.params;
      if (!isCurrency(currency)) throw validation('invalid currency');
      if (!isDate(date)) throw validation('invalid date');
      ctx.write((c) => {
        const cur = q(db, 'SELECT rate FROM rates WHERE hid = ? AND currency = ? AND date = ?').get(c.hid, currency, date) as { rate: number } | undefined;
        if (!cur) throw notFound('rate not found');
        for (const g of writeGuards) g(c, 'rate', { currency, date, rate: formatRate(cur.rate) }, null);
        q(db, 'DELETE FROM rates WHERE hid = ? AND currency = ? AND date = ?').run(c.hid, currency, date);
      });
      return noContent();
    },
    { minRole: 'editor' },
  );

  // test clock
  if (app.config.testClock) {
    const o = { auth: false, rateLimit: false, idempotency: false } as const;
    r.put(
      '/api/__test/clock',
      (ctx: Ctx) => {
        const b = ctx.body;
        if (!isObj(b) || typeof b.now !== 'string' || Number.isNaN(Date.parse(b.now))) throw validation('now must be ISO-8601');
        writeTx(db, () => app.clock.set(new Date(b.now)));
        return { now: app.clock.now().toISOString() };
      },
      o,
    );
    r.delete(
      '/api/__test/clock',
      () => {
        writeTx(db, () => app.clock.set(null));
        return noContent();
      },
      o,
    );
  }
}

/** Creates a household with `userId` as owner (inside its own writeTx unless already in one). */
export function createHousehold(app: App, userId: string, name: string, baseCurrency: string, timezone = 'UTC'): HouseholdRow {
  const db = app.db;
  return writeTx(db, () => {
    const id = crypto.randomUUID();
    q(db, 'INSERT INTO households(id, name, base_currency, timezone, created_at) VALUES (?,?,?,?,?)').run(
      id, name, baseCurrency, timezone, app.clock.now().toISOString(),
    );
    q(db, 'INSERT INTO members(hid, user_id, role) VALUES (?,?,?)').run(id, userId, 'owner');
    return q(db, 'SELECT * FROM households WHERE id = ?').get(id) as unknown as HouseholdRow;
  });
}

/** Removes a member (not owner) with audit (source 'members'). Caller closes live sockets after commit. */
export function removeMember(c: import('./registry.js').WriteCtx, userId: string): void {
  const db = c.db;
  const cur = q(db, 'SELECT * FROM members WHERE hid = ? AND user_id = ?').get(c.hid, userId) as MemberRow | undefined;
  if (!cur) throw notFound('member not found');
  if (cur.role === 'owner') throw validation('cannot remove owner');
  for (const h of memberRemoveHooks) h(c, userId);
  q(db, 'DELETE FROM members WHERE hid = ? AND user_id = ?').run(c.hid, userId);
  recordAudit({ ...c, source: 'members' }, 'member', userId, 'delete', memberAuditState(db, cur), null);
  for (const h of memberChangedHooks) h(c, 'removed', userId, cur.role);
}

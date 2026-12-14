import { db } from '../db.js';
import { route, ok, noContent, type Req } from '../http.js';
import { ApiError, fail, forbidden, invalid, notFound } from '../lib/errors.js';
import { isObj, reqBool, reqCurrency, reqName, uuid, type Obj } from '../lib/validate.js';
import { checkPassword, hashPassword, signToken } from '../auth.js';
import { isValidTimezone, nowIso, setClock, testClockEnabled } from '../clock.js';
import { loginBlocked, loginFailed } from '../ratelimit.js';
import { audit, ZERO_HASH } from '../store.js';
import { requireOwner, type Ctx, type Household, type Member } from '../context.js';
import { checkLimit } from '../plan.js';
import { emitEvent } from '../hooks.js';

export function householdView(h: Household, role: string): Obj {
  return {
    id: h.id,
    name: h.name,
    baseCurrency: h.base_currency,
    role,
    timezone: h.timezone,
    autoRecurring: !!h.auto_recurring,
    closedThrough: h.closed_through ?? null,
  };
}

function normEmail(v: unknown): string {
  if (typeof v !== 'string') invalid('email must be a string');
  const e = v.trim().toLowerCase();
  const parts = e.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) invalid('invalid email');
  return e;
}

export function createHousehold(userId: string, name: string, baseCurrency: string, timezone: string): Household {
  const id = uuid();
  const d = db();
  d.run(
    'INSERT INTO households (id, name, base_currency, timezone, audit_hash, created_at, member_ord) VALUES (?, ?, ?, ?, ?, ?, 1)',
    id, name, baseCurrency, timezone, ZERO_HASH, nowIso(),
  );
  d.run("INSERT INTO members (hid, user_id, role, ord) VALUES (?, ?, 'owner', 1)", id, userId);
  return d.get<Household>('SELECT * FROM households WHERE id = ?', id)!;
}

export function memberView(m: Member, email?: string): Obj {
  const e = email ?? db().get<{ email: string }>('SELECT email FROM users WHERE id = ?', m.user_id)?.email ?? null;
  return {
    userId: m.user_id,
    email: e,
    role: m.role,
    accounts: m.role === 'owner' ? 'all' : JSON.parse(m.accounts),
    entities: m.role === 'owner' ? 'all' : JSON.parse(m.entities),
  };
}

function memberAuditView(m: Member | null): Obj | null {
  if (!m) return null;
  const email = db().get<{ email: string }>('SELECT email FROM users WHERE id = ?', m.user_id)?.email ?? null;
  return { userId: m.user_id, email, role: m.role };
}

export function listMembers(hid: string): Member[] {
  return db().all<Member>('SELECT * FROM members WHERE hid = ? ORDER BY ord', hid);
}

function bumpMemberRev(hid: string): void {
  db().run('UPDATE households SET member_rev = member_rev + 1 WHERE id = ?', hid);
}

export function sharedMentions(hid: string, userId: string): boolean {
  const rows = db().all<{ data: string }>(
    "SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND data LIKE ?",
    hid, `%${userId}%`,
  );
  for (const r of rows) {
    const t = JSON.parse(r.data);
    if (t.shared && (t.shared.paidBy === userId || t.shared.parts.some((p: Obj) => p.userId === userId))) return true;
  }
  return false;
}

/** remove member (used by DELETE member, leave, account deletion) */
export function removeMember(ctx: Ctx, userId: string, checkShared: boolean): void {
  const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', ctx.hid, userId);
  if (!m) notFound('member not found');
  if (m.role === 'owner') invalid('cannot remove owner');
  if (checkShared && sharedMentions(ctx.hid, userId)) fail('IN_USE', 'member is referenced by shared expenses');
  db().run('DELETE FROM members WHERE hid = ? AND user_id = ?', ctx.hid, userId);
  bumpMemberRev(ctx.hid);
  const src = ctx.source;
  ctx.source = 'members';
  audit(ctx, 'member', userId, 'delete', memberAuditView(m), null);
  ctx.source = src;
  emitEvent(ctx, 'member.removed', { userId, role: m.role });
}

export function setMemberRole(ctx: Ctx, userId: string, role: string): Member {
  const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', ctx.hid, userId)!;
  const next = { ...m, role: role as Member['role'] };
  if (role === 'owner' || m.role === 'owner') {
    next.accounts = '"all"';
    next.entities = '"all"';
  }
  db().run('UPDATE members SET role = ?, accounts = ?, entities = ? WHERE hid = ? AND user_id = ?', role, next.accounts, next.entities, ctx.hid, userId);
  const src = ctx.source;
  ctx.source = 'members';
  audit(ctx, 'member', userId, 'update', memberAuditView(m), memberAuditView(next));
  ctx.source = src;
  bumpMemberRev(ctx.hid);
  return next;
}

export function registerHouseholdRoutes(): void {
  route('GET', '/api/health', () => ok({ ok: true }), { auth: false, noRateLimit: true });

  route('POST', '/api/auth/register', (r) => {
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const email = normEmail(b.email);
    if (typeof b.password !== 'string' || b.password.length < 8) invalid('password must be at least 8 characters');
    if (db().get('SELECT 1 FROM users WHERE email = ? AND deleted = 0', email)) fail('EMAIL_TAKEN', 'email taken');
    const id = uuid();
    db().run('INSERT INTO users (id, email, pw, created_at) VALUES (?, ?, ?, ?)', id, email, hashPassword(b.password), nowIso());
    return ok({ user: { id, email }, token: signToken(id) }, 201);
  }, { auth: false });

  route('POST', '/api/auth/login', (r) => {
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    if (typeof b.email !== 'string' || typeof b.password !== 'string') invalid('email and password required');
    const email = b.email.trim().toLowerCase();
    const ra = loginBlocked(email);
    if (ra > 0) throw new ApiError('RATE_LIMITED', 'too many failed logins', { retryAfter: ra });
    const u = db().get<{ id: string; email: string; pw: string }>('SELECT id, email, pw FROM users WHERE email = ? AND deleted = 0', email);
    if (!u || !checkPassword(b.password, u.pw)) {
      loginFailed(email);
      throw new ApiError('UNAUTHORIZED', 'invalid credentials');
    }
    return ok({ user: { id: u.id, email: u.email }, token: signToken(u.id) });
  }, { auth: false, async: true });

  route('GET', '/api/me', (r) => {
    const rows = db().all<Household & { role: string }>(
      `SELECT h.*, m.role AS role FROM members m JOIN households h ON h.id = m.hid
       WHERE m.user_id = ? AND h.deleted = 0 ORDER BY m.rowid`,
      r.user.id,
    );
    return ok({ user: { id: r.user.id, email: r.user.email }, households: rows.map((h) => householdView(h, h.role)) });
  });

  route('POST', '/api/households', (r) => {
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const name = reqName(b.name);
    const cur = reqCurrency(b.baseCurrency, 'baseCurrency');
    const tz = b.timezone === undefined || b.timezone === null ? 'UTC' : b.timezone;
    if (!isValidTimezone(tz)) invalid('unknown timezone');
    const h = createHousehold(r.user.id, name, cur, tz);
    return ok(householdView(h, 'owner'), 201);
  });

  route('GET', '/api/households/:hid', (r) => ok(householdView(r.ctx.hh, r.ctx.role)));

  route('PATCH', '/api/households/:hid', (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const h = ctx.hh;
    let name = h.name, tz = h.timezone, auto = h.auto_recurring;
    if (b.name !== undefined) name = reqName(b.name);
    if (b.timezone !== undefined) {
      if (!isValidTimezone(b.timezone)) invalid('unknown timezone');
      tz = b.timezone;
    }
    if (b.autoRecurring !== undefined) auto = reqBool(b.autoRecurring, 'autoRecurring') ? 1 : 0;
    if (auto && !h.auto_recurring) db().run('UPDATE households SET sched_date = NULL WHERE id = ?', h.id);
    db().run('UPDATE households SET name = ?, timezone = ?, auto_recurring = ? WHERE id = ?', name, tz, auto, h.id);
    const nh = db().get<Household>('SELECT * FROM households WHERE id = ?', h.id)!;
    return ok(householdView(nh, ctx.role));
  });

  route('GET', '/api/households/:hid/members', (r) => {
    return ok(listMembers(r.ctx.hid).map((m) => memberView(m)));
  });

  route('POST', '/api/households/:hid/members', (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const email = normEmail(b.email);
    if (b.role !== 'editor' && b.role !== 'viewer') invalid('role must be editor or viewer');
    const u = db().get<{ id: string; email: string }>('SELECT id, email FROM users WHERE email = ? AND deleted = 0', email);
    if (!u) notFound('user not found');
    if (db().get('SELECT 1 FROM members WHERE hid = ? AND user_id = ?', ctx.hid, u.id)) fail('ALREADY_MEMBER', 'already a member');
    const count = db().get<{ c: number }>('SELECT COUNT(*) AS c FROM members WHERE hid = ?', ctx.hid)!.c;
    checkLimit(ctx, 'members', count);
    const ord = db().get<{ o: number }>('SELECT member_ord + 1 AS o FROM households WHERE id = ?', ctx.hid)!.o;
    db().run('UPDATE households SET member_ord = ? WHERE id = ?', ord, ctx.hid);
    db().run('INSERT INTO members (hid, user_id, role, ord) VALUES (?, ?, ?, ?)', ctx.hid, u.id, b.role, ord);
    const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', ctx.hid, u.id)!;
    const src = ctx.source;
    ctx.source = 'members';
    audit(ctx, 'member', u.id, 'create', null, memberAuditView(m));
    ctx.source = src;
    bumpMemberRev(ctx.hid);
    emitEvent(ctx, 'member.added', { userId: u.id, role: b.role });
    return ok(memberView(m, u.email), 201);
  });

  route('PATCH', '/api/households/:hid/members/:userId', (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', ctx.hid, r.params.userId);
    if (b.role !== 'editor' && b.role !== 'viewer') invalid('role must be editor or viewer');
    if (!m) notFound('member not found');
    if (m.role === 'owner') invalid('cannot change owner');
    const nm = m.role === b.role ? m : setMemberRole(ctx, m.user_id, b.role);
    return ok(memberView(nm));
  });

  route('DELETE', '/api/households/:hid/members/:userId', (r) => {
    const ctx = r.ctx;
    requireOwner(ctx);
    removeMember(ctx, r.params.userId, true);
    return noContent();
  });

  // test clock
  route('PUT', '/api/__test/clock', (r) => {
    if (!testClockEnabled()) notFound('no such route');
    const b = r.body;
    if (!isObj(b) || typeof b.now !== 'string' || Number.isNaN(Date.parse(b.now))) invalid('now must be ISO-8601');
    setClock(b.now);
    return ok({ now: new Date(Date.parse(b.now)).toISOString() });
  }, { auth: false, noIdem: true, async: true, noRateLimit: true });

  route('DELETE', '/api/__test/clock', () => {
    if (!testClockEnabled()) notFound('no such route');
    setClock(null);
    return noContent();
  }, { auth: false, noIdem: true, async: true, noRateLimit: true });
}

export function requireMemberOwnerCheck(r: Req): void {
  if (r.ctx.role !== 'owner') forbidden('owner only');
}

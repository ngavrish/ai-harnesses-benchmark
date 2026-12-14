import { route, type Req, res } from '../core/http.js';
import { all, get, run, writeTx } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { checkPassword, hashPassword, signToken } from '../core/auth.js';
import { now, nowIso } from '../core/clock.js';
import { isCurrency, isObj, uuid } from '../core/util.js';
import { isValidTimezone, isMonth, dateInTz } from '../core/dates.js';
import { loadCtx, requireOwner, requireWriter, type Ctx, type Role } from '../core/ctx.js';
import { audit, commit, getLive, nextSeq } from '../store/store.js';
import { hooks } from '../domain/registry.js';
import { events } from './hooks.js';

export function hctx(req: Req, source: Ctx['source'] = 'rest'): Ctx {
  return loadCtx(req.params.hid, req.userId, source);
}

export function householdJson(h: any, role: string): any {
  return {
    id: h.id,
    name: h.name,
    baseCurrency: h.base,
    role,
    timezone: h.tz,
    closedThrough: h.closed_through ?? null,
    autoRecurring: !!h.auto_recurring,
  };
}

export function todayOf(ctx: Ctx): string {
  return dateInTz(now(), ctx.h.tz);
}

function normEmail(v: unknown): string {
  if (typeof v !== 'string') validation('email required');
  const e = v.trim().toLowerCase();
  const parts = e.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) validation('invalid email');
  return e;
}

// ---------- auth ----------
route('POST', '/api/auth/register', (req) => {
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const email = normEmail(b.email);
  if (typeof b.password !== 'string' || b.password.length < 8) validation('password must be at least 8 characters');
  if (get('SELECT 1 FROM users WHERE email = ?', email)) fail('EMAIL_TAKEN', 'email taken');
  const id = uuid();
  run('INSERT INTO users (id, email, pw, created_at) VALUES (?, ?, ?, ?)', id, email, hashPassword(b.password), nowIso());
  return res(201, { user: { id, email }, token: signToken(id) });
}, { auth: false });

route('POST', '/api/auth/login', (req) => {
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (typeof b.email !== 'string' || typeof b.password !== 'string') validation('email and password required');
  const email = b.email.trim().toLowerCase();
  const t = now();
  const fails = get<{ c: number; m: number | null }>('SELECT COUNT(*) c, MIN(ts) m FROM login_fail WHERE email = ? AND ts > ?', email, t - 60_000);
  if ((fails?.c ?? 0) >= 20) {
    const retry = Math.max(1, Math.ceil(((fails?.m ?? t) + 60_000 - t) / 1000));
    throw new ApiError('RATE_LIMITED', 'too many failed logins', { retryAfter: retry });
  }
  const u = get<{ id: string; email: string; pw: string }>('SELECT id, email, pw FROM users WHERE email = ?', email);
  if (!u || !checkPassword(b.password, u.pw)) {
    run('INSERT INTO login_fail (email, ts) VALUES (?, ?)', email, t);
    return res(401, { error: { code: 'UNAUTHORIZED', message: 'invalid email or password' } });
  }
  return { user: { id: u.id, email: u.email }, token: signToken(u.id) };
}, { auth: false });

route('GET', '/api/me', (req) => {
  const u = get<{ id: string; email: string }>('SELECT id, email FROM users WHERE id = ?', req.userId)!;
  const hs = all(
    'SELECT h.*, m.role FROM members m JOIN households h ON h.id = m.hid WHERE m.user_id = ? ORDER BY m.ord',
    req.userId,
  ).map((h: any) => householdJson(h, h.role));
  return { user: { id: u.id, email: u.email }, households: hs };
});

// ---------- households ----------
export function createHousehold(userId: string, name: string, base: string, tz: string): any {
  const id = uuid();
  run(
    'INSERT INTO households (id, name, base, tz, auto_recurring, closed_through, seq, audit_n, audit_hash, created_at) VALUES (?,?,?,?,0,NULL,0,0,NULL,?)',
    id, name, base, tz, nowIso(),
  );
  addMemberRow(id, userId, 'owner');
  return get('SELECT * FROM households WHERE id = ?', id);
}

function addMemberRow(hid: string, userId: string, role: string): void {
  const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM members')?.m ?? 0) + 1;
  run(`INSERT INTO members (hid, user_id, role, ord, accounts, entities) VALUES (?, ?, ?, ?, '"all"', '"all"')`, hid, userId, role, ord);
}

function parseName(v: unknown): string {
  if (typeof v !== 'string') validation('name required');
  const n = v.trim();
  if (n.length < 1 || n.length > 50) validation('name must be 1-50 characters');
  return n;
}

route('POST', '/api/households', (req) => {
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const name = parseName(b.name);
  if (!isCurrency(b.baseCurrency)) validation('baseCurrency invalid');
  const tz = b.timezone === undefined || b.timezone === null ? 'UTC' : b.timezone;
  if (!isValidTimezone(tz)) validation('unknown timezone');
  const h = createHousehold(req.userId, name, b.baseCurrency, tz);
  return res(201, householdJson(h, 'owner'));
});

route('GET', '/api/households/:hid', (req) => {
  const ctx = hctx(req);
  return householdJson(ctx.h, ctx.role);
});

route('PATCH', '/api/households/:hid', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const name = b.name !== undefined ? parseName(b.name) : ctx.h.name;
  const tz = b.timezone !== undefined ? b.timezone : ctx.h.tz;
  if (!isValidTimezone(tz)) validation('unknown timezone');
  let auto = !!ctx.h.auto_recurring;
  if (b.autoRecurring !== undefined) {
    if (typeof b.autoRecurring !== 'boolean') validation('autoRecurring must be boolean');
    auto = b.autoRecurring;
  }
  run('UPDATE households SET name = ?, tz = ?, auto_recurring = ? WHERE id = ?', name, tz, auto ? 1 : 0, ctx.hid);
  if (auto && !ctx.h.auto_recurring) run('UPDATE households SET last_auto_run = NULL WHERE id = ?', ctx.hid);
  const h = get('SELECT * FROM households WHERE id = ?', ctx.hid);
  return householdJson(h, ctx.role);
});

// ---------- members ----------
export function memberJson(hid: string, userId: string): any {
  const m = get<any>('SELECT m.user_id, m.role, m.accounts, m.entities, u.email FROM members m LEFT JOIN users u ON u.id = m.user_id WHERE m.hid = ? AND m.user_id = ?', hid, userId);
  if (!m) return null;
  return {
    userId: m.user_id,
    email: m.email,
    role: m.role,
    accounts: m.role === 'owner' ? 'all' : JSON.parse(m.accounts),
    entities: m.role === 'owner' ? 'all' : JSON.parse(m.entities),
  };
}

export function listMembers(hid: string): any[] {
  return all<{ user_id: string }>('SELECT user_id FROM members WHERE hid = ? ORDER BY ord', hid).map((m) => memberJson(hid, m.user_id));
}

route('GET', '/api/households/:hid/members', (req) => {
  const ctx = hctx(req);
  return listMembers(ctx.hid);
});

function memberAuditView(m: any): any {
  return m ? { userId: m.userId, email: m.email, role: m.role } : null;
}

route('POST', '/api/households/:hid/members', (req) => {
  const ctx = hctx(req, 'members');
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const email = normEmail(b.email);
  if (b.role !== 'editor' && b.role !== 'viewer') validation('role must be editor or viewer');
  const u = get<{ id: string }>('SELECT id FROM users WHERE email = ?', email);
  if (!u) fail('NOT_FOUND', 'user not found');
  if (get('SELECT 1 FROM members WHERE hid = ? AND user_id = ?', ctx.hid, u.id)) fail('ALREADY_MEMBER', 'already a member');
  const cnt = get<{ c: number }>('SELECT COUNT(*) c FROM members WHERE hid = ?', ctx.hid)!.c;
  hooks.checkLimit(ctx, 'members', cnt);
  addMemberRow(ctx.hid, u.id, b.role);
  const m = memberJson(ctx.hid, u.id);
  audit(ctx, 'member', u.id, 'create', null, memberAuditView(m), null);
  events.emit(ctx, 'member.added', { userId: u.id, role: b.role });
  return res(201, { userId: m.userId, email: m.email, role: m.role, accounts: m.accounts, entities: m.entities });
});

function loadMember(ctx: Ctx, userId: string): any {
  const m = memberJson(ctx.hid, userId);
  if (!m) fail('NOT_FOUND', 'member not found');
  return m;
}

route('PATCH', '/api/households/:hid/members/:userId', (req) => {
  const ctx = hctx(req, 'members');
  requireOwner(ctx);
  const m = loadMember(ctx, req.params.userId);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (m.role === 'owner') validation('cannot change owner');
  if (b.role !== 'editor' && b.role !== 'viewer') validation('role must be editor or viewer');
  if (b.role !== m.role) {
    run('UPDATE members SET role = ? WHERE hid = ? AND user_id = ?', b.role, ctx.hid, m.userId);
    const after = memberJson(ctx.hid, m.userId);
    audit(ctx, 'member', m.userId, 'update', memberAuditView(m), memberAuditView(after), null);
  }
  return memberJson(ctx.hid, m.userId);
});

export function removeMember(ctx: Ctx, userId: string, checkShared: boolean): void {
  const m = loadMember(ctx, userId);
  if (checkShared) {
    const used = get(
      "SELECT 1 FROM txs WHERE hid = ? AND deleted = 0 AND data LIKE ? AND json_extract(data, '$.shared') IS NOT NULL LIMIT 1",
      ctx.hid, `%${userId}%`,
    );
    if (used) {
      const rows = all<{ data: string }>("SELECT data FROM txs WHERE hid = ? AND deleted = 0 AND data LIKE ?", ctx.hid, `%${userId}%`);
      for (const r of rows) {
        const t = JSON.parse(r.data);
        if (t.shared && (t.shared.paidBy === userId || t.shared.parts.some((p: any) => p.userId === userId))) fail('IN_USE', 'member is used in shared expenses');
      }
    }
  }
  run('DELETE FROM members WHERE hid = ? AND user_id = ?', ctx.hid, userId);
  audit(ctx, 'member', userId, 'delete', memberAuditView(m), null, null);
  run('INSERT INTO bus (hid, kind, data, created) VALUES (?, ?, ?, ?)', ctx.hid, 'kick', userId, Date.now());
  events.emit(ctx, 'member.removed', { userId, role: m.role });
}

route('DELETE', '/api/households/:hid/members/:userId', (req) => {
  const ctx = hctx(req, 'members');
  requireOwner(ctx);
  const m = loadMember(ctx, req.params.userId);
  if (m.role === 'owner') validation('cannot remove owner');
  removeMember(ctx, m.userId, true);
});

// ---------- access ----------
function parseAccessList(ctx: Ctx, v: unknown, type: 'account' | 'entity'): 'all' | string[] {
  if (v === 'all') return 'all';
  if (!Array.isArray(v)) validation('must be "all" or a list of ids');
  const seen = new Set<string>();
  for (const id of v) {
    if (typeof id !== 'string') validation('ids must be strings');
    if (seen.has(id)) validation('duplicate id');
    seen.add(id);
    if (!getLive(ctx.hid, type, id)) validation(`${type} does not exist`);
  }
  return [...seen].sort();
}

route('PUT', '/api/households/:hid/members/:userId/access', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const m = loadMember(ctx, req.params.userId);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (m.role === 'owner') validation('owner always has full access');
  if (b.accounts === undefined && b.entities === undefined) validation('accounts required');
  const accounts = b.accounts === undefined ? m.accounts : parseAccessList(ctx, b.accounts, 'account');
  const entities = b.entities === undefined ? m.entities : parseAccessList(ctx, b.entities, 'entity');
  run('UPDATE members SET accounts = ?, entities = ? WHERE hid = ? AND user_id = ?', JSON.stringify(accounts), JSON.stringify(entities), ctx.hid, m.userId);
  const data = { userId: m.userId, accounts, entities };
  commit(ctx, 'access', m.userId, null, data, { audit: false });
  return data;
});

// ---------- ownership / leave ----------
route('POST', '/api/households/:hid/transfer-ownership', (req) => {
  const ctx = hctx(req, 'members');
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b) || typeof b.userId !== 'string') validation('userId required');
  const target = memberJson(ctx.hid, b.userId);
  if (!target) fail('NOT_FOUND', 'member not found');
  if (target.userId === ctx.userId) validation('already owner');
  const me = memberJson(ctx.hid, ctx.userId);
  run(`UPDATE members SET role = 'editor', accounts = '"all"', entities = '"all"' WHERE hid = ? AND user_id = ?`, ctx.hid, ctx.userId);
  run(`UPDATE members SET role = 'owner', accounts = '"all"', entities = '"all"' WHERE hid = ? AND user_id = ?`, ctx.hid, target.userId);
  audit(ctx, 'member', target.userId, 'update', memberAuditView(target), memberAuditView(memberJson(ctx.hid, target.userId)), null);
  audit(ctx, 'member', ctx.userId, 'update', memberAuditView(me), memberAuditView(memberJson(ctx.hid, ctx.userId)), null);
  return householdJson(ctx.h, 'editor');
});

route('POST', '/api/households/:hid/leave', (req) => {
  const ctx = hctx(req, 'members');
  if (ctx.role === 'owner') fail('OWNER_MUST_TRANSFER', 'owner must transfer ownership first');
  removeMember(ctx, ctx.userId, false);
});

// ---------- closed period ----------
route('PUT', '/api/households/:hid/period', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b) || !('closedThrough' in b)) validation('closedThrough required');
  const v = b.closedThrough;
  if (v !== null) {
    if (!isMonth(v)) validation('closedThrough must be YYYY-MM');
    if (v >= todayOf(ctx).slice(0, 7)) validation('closedThrough must be before current month');
    const end = `${v}-31`;
    if (get('SELECT 1 FROM txs WHERE hid = ? AND deleted = 0 AND pending = 1 AND date <= ? LIMIT 1', ctx.hid, end)) {
      fail('PENDING_TRANSACTIONS', 'pending transactions in closed range');
    }
  }
  run('UPDATE households SET closed_through = ? WHERE id = ?', v, ctx.hid);
  return { closedThrough: v };
});

export { requireWriter, nextSeq };
export type { Role };

export function ensureWriteTx<T>(fn: () => T): T {
  return writeTx(fn);
}

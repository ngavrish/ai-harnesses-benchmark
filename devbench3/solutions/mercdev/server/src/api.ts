import {
  App, Ctx, KINDS, kind, getRow, getEnt, mustEnt, listEnt, out, createEnt, updateEnt, deleteEnt, pickFields,
  checkBaseVersion, requireOwner, requireWrite, audit, nowIso, checkLimit, makeCtx, loadHH, restricted, accountVisible,
  resolveId, nextSeq, writeEnt, systemCtx,
} from './core.js';
import { route, H, hctx, signToken, hashPw, checkPw, reply, rateCheck, recordHit, Req } from './http.js';
import {
  fail, v, isObj, isStr, isInt, isDate, isMonth, reqStr, uuid, isValidZone, parseDec, fmtDec, isUuid, canon, deepEqual, ApiError, monthDiff, sha256,
} from './util.js';
import { CUR_RE, budgetsForMonth, runRecurring, balanceOf, guardClosedDate, RateBook } from './ledger.js';
import { emitEvent } from './events.js';
import { createHmac } from 'node:crypto';

const EMAIL_RE = /^[^@\s]+@[^@\s]+$/;
export const normEmail = (e: unknown): string => {
  if (!isStr(e)) return v('email required');
  const s = e.trim().toLowerCase();
  if (!EMAIL_RE.test(s) || s.split('@').length !== 2) v('invalid email');
  return s;
};

export function hhOut(ctx: Ctx): any {
  const h = loadHH(ctx.db, ctx.hh.id)!;
  return { id: h.id, name: h.name, baseCurrency: h.base, timezone: h.tz, role: ctx.role, closedThrough: h.closed_through ?? null, autoRecurring: !!h.auto_recurring };
}

export function membersOut(ctx: Ctx): any[] {
  return ctx.db
    .all<any>('SELECT m.user_id, m.role, m.accounts, m.entities, u.email FROM members m JOIN users u ON u.id=m.user_id WHERE m.hid=? ORDER BY m.ord', ctx.hh.id)
    .map((m) => ({ userId: m.user_id, email: m.email, role: m.role, accounts: JSON.parse(m.accounts), entities: JSON.parse(m.entities) }));
}
export const memberOut = (ctx: Ctx, uid: string): any => membersOut(ctx).find((m) => m.userId === uid);

export function createHousehold(app: App, uid: string, body: any): Ctx {
  if (!isObj(body)) v('body must be an object');
  const name = reqStr(body, 'name', 1, 50);
  if (!isStr(body.baseCurrency) || !CUR_RE.test(body.baseCurrency)) v('baseCurrency invalid');
  const tz = body.timezone ?? 'UTC';
  if (!isValidZone(tz)) v('timezone invalid');
  const id = uuid();
  app.db.run('INSERT INTO households(id,name,base,tz,created_at,ord) VALUES(?,?,?,?,?,?)', id, name, body.baseCurrency, tz, nowIso(app), app.db.counter('hh'));
  app.db.run('INSERT INTO members(hid,user_id,role,ord) VALUES(?,?,?,?)', id, uid, 'owner', app.db.counter('member'));
  return makeCtx(app, id, uid);
}

// ---------------- health & auth ----------------
route('GET', '/api/health', () => ({ ok: true }), { auth: false });

route('POST', '/api/auth/register', (r) => {
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  const email = normEmail(b.email);
  if (!isStr(b.password) || b.password.length < 8) v('password must be at least 8 characters');
  if (r.app.db.get('SELECT 1 FROM users WHERE email=?', email)) fail('EMAIL_TAKEN', 'email already registered');
  const id = uuid();
  r.app.db.run('INSERT INTO users(id,email,pw,created_at) VALUES(?,?,?,?)', id, email, hashPw(b.password), nowIso(r.app));
  return reply(201, { user: { id, email }, token: signToken(r.app, id) });
}, { auth: false });

route('POST', '/api/auth/login', (r) => {
  const b = r.body;
  if (!isObj(b) || !isStr(b.email) || !isStr(b.password)) v('email and password required');
  const email = b.email.trim().toLowerCase();
  const key = 'login:' + email;
  const ra = rateCheck(r.app, key, 20, 60000, false);
  if (ra) fail('RATE_LIMITED', 'too many attempts', { retryAfter: ra });
  const u = r.app.db.get<any>('SELECT * FROM users WHERE email=?', email);
  if (!u || !checkPw(b.password, u.pw)) {
    recordHit(r.app, key);
    fail('UNAUTHORIZED', 'invalid credentials');
  }
  return { user: { id: u.id, email: u.email }, token: signToken(r.app, u.id) };
}, { auth: false, async: true });

route('GET', '/api/me', (r) => {
  const u = r.app.db.get<any>('SELECT id, email FROM users WHERE id=?', r.uid);
  const hs = r.app.db.all<any>('SELECT h.*, m.role FROM members m JOIN households h ON h.id=m.hid WHERE m.user_id=? ORDER BY m.ord', r.uid);
  return {
    user: { id: u.id, email: u.email },
    households: hs.map((h) => ({ id: h.id, name: h.name, baseCurrency: h.base, timezone: h.tz, role: h.role, closedThrough: h.closed_through ?? null, autoRecurring: !!h.auto_recurring })),
  };
});

// ---------------- households ----------------
route('POST', '/api/households', (r) => reply(201, hhOut(createHousehold(r.app, r.uid, r.body))));
route('GET', H, (r) => hhOut(hctx(r)));
route('PATCH', H, (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  const name = 'name' in b ? reqStr(b, 'name', 1, 50) : ctx.hh.name;
  const tz = 'timezone' in b ? b.timezone : ctx.hh.tz;
  if (!isValidZone(tz)) v('timezone invalid');
  let auto = ctx.hh.auto_recurring;
  if ('autoRecurring' in b) {
    if (typeof b.autoRecurring !== 'boolean') v('autoRecurring must be boolean');
    auto = b.autoRecurring ? 1 : 0;
  }
  r.app.db.run('UPDATE households SET name=?, tz=?, auto_recurring=?, sched_date=CASE WHEN ?=1 AND auto_recurring=0 THEN NULL ELSE sched_date END WHERE id=?', name, tz, auto, auto, ctx.hh.id);
  return hhOut(ctx);
});

// ---------------- members ----------------
route('GET', H + '/members', (r) => membersOut(hctx(r)));
route('POST', H + '/members', (r) => {
  const ctx = hctx(r, 'members');
  requireOwner(ctx);
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  const email = normEmail(b.email);
  if (b.role !== 'editor' && b.role !== 'viewer') v('role must be editor or viewer');
  const u = r.app.db.get<any>('SELECT id FROM users WHERE email=?', email);
  if (!u) fail('NOT_FOUND', 'user not found');
  if (r.app.db.get('SELECT 1 FROM members WHERE hid=? AND user_id=?', ctx.hh.id, u.id)) fail('ALREADY_MEMBER', 'already a member');
  const cnt = r.app.db.get<{ c: number }>('SELECT COUNT(*) c FROM members WHERE hid=?', ctx.hh.id)!.c;
  checkLimit(ctx, 'members', cnt);
  r.app.db.run('INSERT INTO members(hid,user_id,role,ord) VALUES(?,?,?,?)', ctx.hh.id, u.id, b.role, r.app.db.counter('member'));
  audit(ctx, 'member', u.id, 'create', null, { userId: u.id, role: b.role });
  emitEvent(ctx, 'member.added', { userId: u.id, role: b.role });
  return reply(201, { userId: u.id, email, role: b.role });
});
function targetMember(ctx: Ctx, uid: string): any {
  const m = ctx.db.get<any>('SELECT * FROM members WHERE hid=? AND user_id=?', ctx.hh.id, uid);
  if (!m) fail('NOT_FOUND', 'member not found');
  return m;
}
route('PATCH', H + '/members/:uid', (r) => {
  const ctx = hctx(r, 'members');
  requireOwner(ctx);
  const b = r.body ?? {};
  if (b.role !== 'editor' && b.role !== 'viewer') v('role must be editor or viewer');
  const m = targetMember(ctx, r.params.uid);
  if (m.role === 'owner') v('cannot change owner');
  if (m.role !== b.role) {
    r.app.db.run('UPDATE members SET role=? WHERE hid=? AND user_id=?', b.role, ctx.hh.id, m.user_id);
    audit(ctx, 'member', m.user_id, 'update', { userId: m.user_id, role: m.role }, { userId: m.user_id, role: b.role });
  }
  const mo = memberOut(ctx, m.user_id);
  return { userId: mo.userId, email: mo.email, role: mo.role, accounts: mo.accounts, entities: mo.entities };
});
export function removeMember(ctx: Ctx, uid: string, checkShared: boolean): void {
  const m = targetMember(ctx, uid);
  if (checkShared && ctx.db.get(`SELECT 1 FROM ent WHERE hid=? AND kind='transaction' AND deleted=0 AND instr(data, ?)>0 AND instr(data, '"shared":{')>0 LIMIT 1`, ctx.hh.id, uid)) {
    const used = listEnt(ctx, 'transaction', true).some((t) => t.shared && (t.shared.paidBy === uid || t.shared.parts.some((p: any) => p.userId === uid)));
    if (used) fail('IN_USE', 'member is referenced by shared expenses');
  }
  ctx.db.run('DELETE FROM members WHERE hid=? AND user_id=?', ctx.hh.id, uid);
  audit(ctx, 'member', uid, 'delete', { userId: uid, role: m.role }, null);
  emitEvent(ctx, 'member.removed', { userId: uid, role: m.role });
  ctx.db.run('UPDATE households SET billing_ver=billing_ver WHERE id=?', ctx.hh.id);
}
route('DELETE', H + '/members/:uid', (r) => {
  const ctx = hctx(r, 'members');
  requireOwner(ctx);
  const m = targetMember(ctx, r.params.uid);
  if (m.role === 'owner') v('cannot remove owner');
  removeMember(ctx, m.user_id, true);
  return reply(204);
});

// ---------------- generic entity REST ----------------
export function restCrud(k: string, base: string, opts: { list?: (ctx: Ctx, r: Req) => any[]; noPatch?: boolean; noGetOne?: boolean; onCreate?: (ctx: Ctx, e: any) => void } = {}): void {
  const def = kind(k);
  route('GET', H + base, (r) => {
    const ctx = hctx(r);
    const items = opts.list ? opts.list(ctx, r) : listEnt(ctx, k);
    return items.map((d) => out(ctx, k, d));
  });
  route('POST', H + base, (r) => {
    const ctx = hctx(r);
    requireWrite(ctx);
    const e = createEnt(ctx, k, r.body);
    opts.onCreate?.(ctx, e);
    return reply(201, out(ctx, k, e));
  });
  if (!opts.noGetOne) route('GET', H + base + '/:id', (r) => {
    const ctx = hctx(r);
    return out(ctx, k, mustEnt(ctx, k, r.params.id));
  });
  if (!opts.noPatch)
    route('PATCH', H + base + '/:id', (r) => {
      const ctx = hctx(r);
      requireWrite(ctx);
      const cur = mustEnt(ctx, k, r.params.id);
      if (!isObj(r.body)) v('body must be an object');
      checkBaseVersion(ctx, k, cur, r.body.baseVersion, r.headers['if-match'] as string | undefined);
      return out(ctx, k, updateEnt(ctx, k, cur, pickFields(def, r.body)));
    });
  route('DELETE', H + base + '/:id', (r) => {
    const ctx = hctx(r);
    requireWrite(ctx);
    const cur = mustEnt(ctx, k, r.params.id);
    checkBaseVersion(ctx, k, cur, r.query.baseVersion, r.headers['if-match'] as string | undefined);
    deleteEnt(ctx, k, cur);
    return reply(204);
  });
}

restCrud('account', '/accounts');
route('GET', H + '/accounts/:id/balance', (r) => {
  const ctx = hctx(r);
  const a = mustEnt(ctx, 'account', r.params.id);
  const asOf = r.query.asOf;
  if (asOf !== undefined && !isDate(asOf)) v('asOf invalid');
  return { accountId: a.id, currency: a.currency, balance: balanceOf(ctx, a, asOf ?? null) };
});
restCrud('category', '/categories');
restCrud('recurring', '/recurring', { noPatch: false });

// ---------------- transactions list ----------------
const curSecret = (app: App): string => app.secret + ':cursor';
export function txWhere(ctx: Ctx, q: Record<string, string>): { where: string[]; params: any[] } {
  const where = ['t.hid=?'];
  const params: any[] = [ctx.hh.id];
  if (q.accountId !== undefined) {
    where.push('(t.account_id=? OR t.to_account_id=?)');
    params.push(q.accountId, q.accountId);
  }
  if (q.from !== undefined) {
    if (!isDate(q.from)) v('from invalid');
    where.push('t.date>=?');
    params.push(q.from);
  }
  if (q.to !== undefined) {
    if (!isDate(q.to)) v('to invalid');
    where.push('t.date<=?');
    params.push(q.to);
  }
  if (q.categoryId !== undefined) {
    where.push('EXISTS (SELECT 1 FROM txsplit s WHERE s.hid=t.hid AND s.tx_id=t.id AND s.category_id=?)');
    params.push(q.categoryId);
  }
  visibilityWhere(ctx, where, params);
  return { where, params };
}
export function visibilityWhere(ctx: Ctx, where: string[], params: any[], alias = 't'): void {
  if (!restricted(ctx)) return;
  const ids = [...ctx.accounts!];
  const ph = ids.map(() => '?').join(',') || 'NULL';
  where.push(`(${alias}.account_id IN (${ph}) OR ${alias}.to_account_id IN (${ph}))`);
  params.push(...ids, ...ids);
}
export function loadTxs(ctx: Ctx, ids: string[]): any[] {
  return ids.map((id) => out(ctx, 'transaction', getRow(ctx, 'transaction', id)!.data));
}
route('GET', H + '/transactions', (r) => {
  const ctx = hctx(r);
  const q = r.query;
  const limit = q.limit === undefined ? 1000 : Number(q.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) v('limit must be 1..1000');
  if (q.cursor !== undefined && q.offset !== undefined) v('cursor and offset are exclusive');
  const offset = q.offset === undefined ? 0 : Number(q.offset);
  if (!Number.isInteger(offset) || offset < 0) v('offset invalid');
  const { where, params } = txWhere(ctx, q);
  if (q.cursor !== undefined) {
    const [payload, sig] = q.cursor.split('.');
    const good = sig && createHmac('sha256', curSecret(r.app)).update(payload).digest('base64url') === sig;
    if (!good) v('invalid cursor');
    let c: any;
    try {
      c = JSON.parse(Buffer.from(payload, 'base64url').toString());
    } catch {
      v('invalid cursor');
    }
    where.push('(t.date<? OR (t.date=? AND t.ord<?))');
    params.push(c.d, c.d, c.o);
  }
  const rows = ctx.db.all<{ id: string; date: string; ord: number }>(
    `SELECT t.id, t.date, t.ord FROM tx t WHERE ${where.join(' AND ')} ORDER BY t.date DESC, t.ord DESC LIMIT ? OFFSET ?`,
    ...params, limit + 1, offset,
  );
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  const headers: Record<string, string> = {};
  if (more && q.offset === undefined) {
    const last = page[page.length - 1];
    const payload = Buffer.from(JSON.stringify({ d: last.date, o: last.ord })).toString('base64url');
    headers['X-Next-Cursor'] = payload + '.' + createHmac('sha256', curSecret(r.app)).update(payload).digest('base64url');
  }
  return reply(200, loadTxs(ctx, page.map((x) => x.id)), headers);
});
restCrud('transaction', '/transactions', { list: () => [] });

// ---------------- rates ----------------
const rateOut = (r: { cur: string; date: string; micro: string }) => ({ currency: r.cur, date: r.date, rate: fmtDec(BigInt(r.micro), 6) });
route('PUT', H + '/rates/:cur/:date', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const { cur, date } = r.params;
  if (!CUR_RE.test(cur)) v('currency invalid');
  if (!isDate(date)) v('date invalid');
  if (cur === ctx.hh.base) v('cannot set rate for base currency');
  const rate = r.body?.rate;
  const micro = isStr(rate) ? parseDec(rate, 6) : null;
  if (micro === null || micro <= 0n) v('rate must be a positive decimal string');
  guardClosedDate(ctx, date);
  r.app.db.run('INSERT INTO rates(hid,cur,date,micro) VALUES(?,?,?,?) ON CONFLICT(hid,cur,date) DO UPDATE SET micro=excluded.micro', ctx.hh.id, cur, date, micro!.toString());
  touch(ctx);
  return rateOut({ cur, date, micro: micro!.toString() });
});
route('GET', H + '/rates', (r) => {
  const ctx = hctx(r);
  return r.app.db.all<any>('SELECT cur, date, micro FROM rates WHERE hid=? ORDER BY cur, date', ctx.hh.id).map(rateOut);
});
route('DELETE', H + '/rates/:cur/:date', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  if (!r.app.db.get('SELECT 1 FROM rates WHERE hid=? AND cur=? AND date=?', ctx.hh.id, r.params.cur, r.params.date)) fail('NOT_FOUND', 'rate not found');
  guardClosedDate(ctx, r.params.date);
  r.app.db.run('DELETE FROM rates WHERE hid=? AND cur=? AND date=?', ctx.hh.id, r.params.cur, r.params.date);
  touch(ctx);
  return reply(204);
});
/** rate changes affect thresholds */
export const touchHooks: ((ctx: Ctx) => void)[] = [];
const touch = (ctx: Ctx): void => touchHooks.forEach((h) => h(ctx));

// ---------------- budgets ----------------
route('PUT', H + '/budgets/:month/:cat', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const { month, cat } = r.params;
  if (!isMonth(month)) v('month invalid');
  const b = isObj(r.body) ? r.body : v('body must be an object');
  const id = `${month}:${cat}`;
  const cur = getEnt(ctx, 'budget', id);
  if (cur) {
    if (b.limit === undefined) v('limit required');
    return out(ctx, 'budget', updateEnt(ctx, 'budget', cur, { limit: b.limit, rollover: b.rollover ?? false }));
  }
  return out(ctx, 'budget', createEnt(ctx, 'budget', { month, categoryId: cat, limit: b.limit, rollover: b.rollover }, id, true));
});
route('DELETE', H + '/budgets/:month/:cat', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const cur = mustEnt(ctx, 'budget', `${r.params.month}:${r.params.cat}`);
  deleteEnt(ctx, 'budget', cur);
  return reply(204);
});
route('GET', H + '/budgets', (r) => {
  const ctx = hctx(r);
  if (!isMonth(r.query.month)) v('month invalid');
  return budgetsForMonth(ctx, r.query.month);
});

// ---------------- recurring run ----------------
route('POST', H + '/recurring/run', (r) => {
  const ctx = hctx(r, 'recurring');
  requireWrite(ctx);
  if (restricted(ctx)) fail('FORBIDDEN', 'restricted members cannot run recurring');
  if (!isDate(r.body?.until)) v('until invalid');
  return { created: runRecurring(ctx, r.body.until).map((t) => out(ctx, 'transaction', t)) };
});

// ---------------- changes & sync ----------------
export const SYNCED = ['account', 'category', 'transaction', 'budget', 'recurring', 'rule', 'settlement', 'trade', 'loan', 'entity', 'ownership', 'asset', 'valuation', 'fundflow', 'vendor', 'bill', 'event', 'lease'];

route('GET', H + '/changes', (r) => {
  const ctx = hctx(r);
  const since = r.query.since === undefined ? 0 : Number(r.query.since);
  if (!Number.isInteger(since) || since < 0) v('since invalid');
  if (since > 0) {
    const acc = r.app.db.get<{ seq: number }>(`SELECT seq FROM ent WHERE hid=? AND kind='access' AND id=?`, ctx.hh.id, r.uid);
    if (acc && acc.seq > since) fail('RESYNC_REQUIRED', 'access changed, resync from 0');
  }
  const rows = r.app.db.all<any>('SELECT kind, id, data, deleted, seq FROM ent WHERE hid=? AND seq>? ORDER BY seq', ctx.hh.id, since);
  const changes: any[] = [];
  for (const row of rows) {
    if (row.deleted) {
      changes.push({ seq: row.seq, entity: row.kind, id: row.id, deleted: true, data: null });
      continue;
    }
    const d = JSON.parse(row.data);
    if (row.kind === 'access') {
      changes.push({ seq: row.seq, entity: 'access', id: row.id, deleted: false, data: d });
      continue;
    }
    const def = KINDS.get(row.kind);
    if (def?.visible && !def.visible(ctx, d)) continue;
    changes.push({ seq: row.seq, entity: row.kind, id: row.id, deleted: false, data: out(ctx, row.kind, d) });
  }
  return { cursor: ctx.hh.seq, changes };
});

function changedFieldsSince(ctx: Ctx, k: string, id: string, base: number): Set<string> | null {
  const rows = ctx.db.all<{ version: number; data: string | null }>('SELECT version, data FROM hist WHERE hid=? AND kind=? AND id=? ORDER BY seq', ctx.hh.id, k, id);
  const idx = rows.findIndex((x) => x.version === base && x.data);
  if (idx < 0) return null;
  const changed = new Set<string>();
  for (let i = idx + 1; i < rows.length; i++) {
    const a = JSON.parse(rows[i - 1].data ?? '{}'), b = JSON.parse(rows[i].data ?? '{}');
    for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) if (f !== 'version' && canon(a[f]) !== canon(b[f])) changed.add(f);
  }
  return changed;
}

export const syncCreateHooks: Record<string, (ctx: Ctx, op: any) => any> = {};

function applyOp(ctx: Ctx, op: any): any {
  const k = op.entity;
  const def = kind(k);
  requireWrite(ctx);
  if (def.syncCreateOnly && op.action !== 'create') v(`${k} can only be created through sync`);
  if (op.action === 'create') {
    const data = isObj(op.data) ? { ...op.data } : v('data required');
    if (k === 'budget') {
      if (op.id !== `${data.month}:${data.categoryId}`) v('budget id must be month:categoryId');
    } else {
      if (!isUuid(op.id)) v('id must be a UUID');
      data.id = op.id;
    }
    const e = syncCreateHooks[k] ? syncCreateHooks[k](ctx, { ...op, data }) : createEnt(ctx, k, data, k === 'budget' ? op.id : String(op.id).toLowerCase());
    return { status: 'applied', entity: out(ctx, k, e) };
  }
  if (op.action === 'update') {
    const row = getRow(ctx, k, op.id);
    if (!row || row.deleted || (def.visible && !def.visible(ctx, row.data))) fail('NOT_FOUND', 'not found');
    const base = op.baseVersion;
    if (!isInt(base)) v('baseVersion required');
    if (base > row.version) v('baseVersion ahead of server');
    if (!isObj(op.data)) v('data required');
    const patch = pickFields(def, op.data);
    const conflicts: string[] = [];
    if (base < row.version) {
      const changed = changedFieldsSince(ctx, k, op.id, base);
      for (const f of Object.keys(patch)) {
        if (!changed || changed.has(f)) {
          conflicts.push(f);
          delete patch[f];
        }
      }
    }
    if (def.noUpdate && Object.keys(patch).length) v(`${k} is immutable`);
    const e = Object.keys(patch).length ? updateEnt(ctx, k, row.data, patch) : row.data;
    return conflicts.length ? { status: 'merged', conflicts, entity: out(ctx, k, e) } : { status: 'applied', entity: out(ctx, k, e) };
  }
  if (op.action === 'delete') {
    const row = getRow(ctx, k, op.id);
    if (!row || row.deleted) return { status: 'applied', entity: null };
    if (def.visible && !def.visible(ctx, row.data)) fail('NOT_FOUND', 'not found');
    deleteEnt(ctx, k, row.data);
    return { status: 'applied', entity: null };
  }
  return v('action invalid');
}

route('POST', H + '/sync', (r) => {
  const ctx = hctx(r, 'sync');
  const b = r.body;
  if (!isObj(b) || !isStr(b.clientId) || !b.clientId || !Array.isArray(b.ops)) v('clientId and ops required');
  if (b.ops.length > 500) v('too many ops');
  for (const op of b.ops) if (!isObj(op) || !isStr(op.opId) || !op.opId) v('each op needs opId');
  const results: any[] = [];
  for (const op of b.ops) {
    const saved = r.app.db.get<{ result: string }>('SELECT result FROM syncops WHERE hid=? AND client=? AND op=?', ctx.hh.id, b.clientId, op.opId);
    if (saved) {
      results.push(JSON.parse(saved.result));
      continue;
    }
    let res: any;
    try {
      if (!SYNCED.includes(op.entity)) v('unknown entity');
      if (!isStr(op.id) || !op.id) v('id required');
      res = r.app.db.savepoint(() => applyOp(ctx, op));
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      let entity = null;
      if (SYNCED.includes(op.entity) && isStr(op.id)) {
        const cur = getEnt(ctx, op.entity, op.id);
        if (cur && e.code !== 'NOT_FOUND') entity = out(ctx, op.entity, cur);
      }
      res = { status: 'rejected', code: e.code, entity, ...(e.code === 'PLAN_LIMIT' ? { limit: e.extra.limit, max: e.extra.max } : {}) };
    }
    res = { opId: op.opId, ...res };
    r.app.db.run('INSERT INTO syncops(hid,client,op,result) VALUES(?,?,?,?)', ctx.hh.id, b.clientId, op.opId, JSON.stringify(res));
    results.push(res);
  }
  return { results, cursor: loadHH(r.app.db, ctx.hh.id)!.seq };
});

// ---------------- test clock ----------------
route('PUT', '/api/__test/clock', (r) => {
  if (!r.app.cfg.testClock) fail('NOT_FOUND', 'not found');
  const t = Date.parse(r.body?.now);
  if (!isStr(r.body?.now) || Number.isNaN(t)) v('now must be ISO-8601');
  r.app.clock.set(t);
  return { now: new Date(r.app.clock.now()).toISOString() };
}, { auth: false, async: true });
route('DELETE', '/api/__test/clock', (r) => {
  if (!r.app.cfg.testClock) fail('NOT_FOUND', 'not found');
  r.app.clock.set(null);
  return reply(204);
}, { auth: false, async: true });

// helpers re-exported for other modules
export { accountVisible, systemCtx, nextSeq, writeEnt, resolveId, monthDiff, sha256, deepEqual, RateBook };

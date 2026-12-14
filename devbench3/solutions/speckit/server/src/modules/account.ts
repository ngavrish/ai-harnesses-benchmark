import { route, res } from '../core/http.js';
import { all, get, run, readTx, writeTx } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { checkPassword } from '../core/auth.js';
import { isDate, isValidTimezone } from '../core/dates.js';
import { isCurrency, isInt, isObj, uuid } from '../core/util.js';
import { loadCtx, requireOwner, requireWriter, type Ctx } from '../core/ctx.js';
import { commit, getLive, listLive, TX } from '../store/store.js';
import { def, defs } from '../domain/registry.js';
import { accountBalance } from '../domain/core.js';
import { getVisible, isVisible, outputOf } from '../domain/ops.js';
import { formatRate, parseRate } from '../domain/rates.js';
import { createHousehold, hctx, householdJson, removeMember, todayOf } from './households.js';
import { backupParts, householdDeleters } from './hooks.js';
import { cancelSubscriptionNow } from './billing.js';
import { pluralOf } from './audit.js';

// ---------- reconciliation (PERIODS.md §2) ----------
route('POST', '/api/households/:hid/accounts/:id/reconcile', (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const a = getVisible(ctx, 'account', req.params.id);
  const b = req.body;
  if (!isObj(b) || !isDate(b.date) || !isInt(b.balance)) validation('date and balance required');
  if (b.date > todayOf(ctx)) validation('date must not be in the future');
  if (a.reconciledThrough && b.date <= a.reconciledThrough) validation('date must be after reconciledThrough');
  if (get('SELECT 1 FROM txs WHERE hid = ? AND deleted = 0 AND pending = 1 AND date <= ? AND (account_id = ? OR to_account_id = ?) LIMIT 1', ctx.hid, b.date, a.id, a.id)) {
    fail('PENDING_TRANSACTIONS', 'pending transactions');
  }
  const expected = accountBalance(ctx.hid, a, b.date);
  if (expected !== b.balance) throw new ApiError('RECONCILE_MISMATCH', 'balance mismatch', { expected, difference: b.balance - expected });
  const { id: _i, version: _v, ...rest } = a;
  const stored = commit(ctx, 'account', a.id, a, { ...rest, reconciledThrough: b.date });
  return outputOf(ctx, 'account', stored);
});

route('DELETE', '/api/households/:hid/accounts/:id/reconcile', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const a = getVisible(ctx, 'account', req.params.id);
  if (a.reconciledThrough === null) return outputOf(ctx, 'account', a);
  const { id: _i, version: _v, ...rest } = a;
  const stored = commit(ctx, 'account', a.id, a, { ...rest, reconciledThrough: null });
  return res(200, outputOf(ctx, 'account', stored));
});

// ---------- export ----------
export const conversationExport: { fn: (hid: string, userId: string) => any[] } = { fn: () => [] };

function visibleList(ctx: Ctx, type: string): any[] {
  if (type === TX) {
    return all<{ data: string }>('SELECT data FROM txs WHERE hid = ? AND deleted = 0 ORDER BY date DESC, ord DESC', ctx.hid)
      .map((r) => JSON.parse(r.data))
      .filter((t) => isVisible(ctx, TX, t));
  }
  return listLive(ctx.hid, type).filter((e) => isVisible(ctx, type, e)).map((e) => outputOf(ctx, type, e));
}

route('GET', '/api/me/export', (req) => {
  const u = get<{ id: string; email: string; created_at: string }>('SELECT id, email, created_at FROM users WHERE id = ?', req.userId)!;
  const hs = all<{ hid: string }>('SELECT hid FROM members WHERE user_id = ? ORDER BY ord', req.userId).map(({ hid }) => {
    const ctx = loadCtx(hid, req.userId);
    return {
      id: hid,
      name: ctx.h.name,
      role: ctx.role,
      baseCurrency: ctx.h.base,
      timezone: ctx.h.tz,
      accounts: visibleList(ctx, 'account'),
      categories: visibleList(ctx, 'category'),
      transactions: visibleList(ctx, TX),
      budgets: listLive(hid, 'budget'),
      recurring: visibleList(ctx, 'recurring'),
      rules: visibleList(ctx, 'rule'),
      settlements: listLive(hid, 'settlement'),
      conversations: conversationExport.fn(hid, req.userId),
    };
  });
  return { user: { id: u.id, email: u.email, createdAt: u.created_at }, households: hs };
});

// ---------- delete user ----------
export function deleteHouseholdData(hid: string): void {
  const tables = all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => t.name);
  for (const t of tables) {
    const cols = all<{ name: string }>(`PRAGMA table_info(${t})`).map((c) => c.name);
    if (cols.includes('hid')) run(`DELETE FROM ${t} WHERE hid = ?`, hid);
  }
  for (const d of householdDeleters) d(hid);
  run('DELETE FROM households WHERE id = ?', hid);
  run('INSERT INTO bus (hid, kind, data, created) VALUES (?, ?, ?, ?)', hid, 'kickhousehold', '', Date.now());
}

export const userDeleters: Array<(userId: string) => void> = [];

route('DELETE', '/api/me', async (req) => {
  const b = req.body;
  if (!isObj(b) || typeof b.password !== 'string') throw new ApiError('UNAUTHORIZED', 'password required');
  const plan = readTx(() => {
    const u = get<{ pw: string }>('SELECT pw FROM users WHERE id = ?', req.userId);
    if (!u || !checkPassword(b.password, u.pw)) throw new ApiError('UNAUTHORIZED', 'wrong password');
    const owned = all<{ hid: string; n: number }>(
      "SELECT m.hid, (SELECT COUNT(*) FROM members x WHERE x.hid = m.hid) n FROM members m WHERE m.user_id = ? AND m.role = 'owner'",
      req.userId,
    );
    const blocked = owned.filter((o) => o.n > 1).map((o) => o.hid);
    if (blocked.length) throw new ApiError('OWNER_MUST_TRANSFER', 'transfer ownership first', { households: blocked });
    return { sole: owned.map((o) => o.hid) };
  });
  for (const hid of plan.sole) await cancelSubscriptionNow(hid);
  writeTx(() => {
    const owned = all<{ hid: string; n: number }>(
      "SELECT m.hid, (SELECT COUNT(*) FROM members x WHERE x.hid = m.hid) n FROM members m WHERE m.user_id = ? AND m.role = 'owner'",
      req.userId,
    );
    const blocked = owned.filter((o) => o.n > 1).map((o) => o.hid);
    if (blocked.length) throw new ApiError('OWNER_MUST_TRANSFER', 'transfer ownership first', { households: blocked });
    for (const o of owned) deleteHouseholdData(o.hid);
    for (const m of all<{ hid: string }>('SELECT hid FROM members WHERE user_id = ?', req.userId)) {
      const ctx = loadCtx(m.hid, req.userId, 'members');
      removeMember(ctx, req.userId, false);
    }
    for (const d of userDeleters) d(req.userId);
    run('DELETE FROM idem WHERE user_id = ?', req.userId);
    run('DELETE FROM users WHERE id = ?', req.userId);
    run("INSERT INTO bus (hid, kind, data, created) VALUES (NULL, 'kickuser', ?, ?)", req.userId, Date.now());
  });
  return res(204);
}, { mode: 'async' });

// ---------- backup / restore ----------
const RESTORE_ORDER = [
  'entity', 'account', 'category', 'vendor', 'asset', 'valuation', 'fundflow', 'loan', 'ownership', 'event',
  'recurring', 'rule', 'transaction', 'budget', 'settlement', 'trade', 'bill',
];

function backupTypes(): string[] {
  const syncable = [...defs.values()].filter((d) => d.syncable).map((d) => d.type);
  const ordered = RESTORE_ORDER.filter((t) => syncable.includes(t));
  for (const t of syncable) if (!ordered.includes(t)) ordered.push(t);
  return ordered;
}

function stripVersion(e: any): any {
  const { version: _v, balance: _b, ...rest } = e;
  return rest;
}

route('GET', '/api/households/:hid/backup', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const out: any = {
    format: 'fb-backup/1',
    household: { name: ctx.h.name, baseCurrency: ctx.h.base, timezone: ctx.h.tz },
  };
  for (const t of backupTypes()) {
    if (t === TX) {
      out.transactions = all<{ data: string }>('SELECT data FROM txs WHERE hid = ? AND deleted = 0 ORDER BY ord', ctx.hid).map((r) => stripVersion(JSON.parse(r.data)));
    } else out[pluralOf(t)] = listLive(ctx.hid, t).map(stripVersion);
  }
  out.rates = all<{ currency: string; date: string; micro: number }>('SELECT currency, date, micro FROM rates WHERE hid = ? ORDER BY currency, date', ctx.hid).map((r) => ({
    currency: r.currency, date: r.date, rate: formatRate(r.micro),
  }));
  for (const p of backupParts) out[p.key] = p.dump(ctx);
  return out;
});

function remap(v: any, map: Map<string, string>): any {
  if (typeof v === 'string') {
    const m = map.get(v);
    if (m) return m;
    const i = v.indexOf(':');
    if (i === 7 && /^\d{4}-\d{2}:/.test(v)) {
      const c = map.get(v.slice(8));
      if (c) return v.slice(0, 8) + c;
    }
    return v;
  }
  if (Array.isArray(v)) return v.map((x) => remap(x, map));
  if (isObj(v)) {
    const o: any = {};
    for (const [k, x] of Object.entries(v)) o[k] = remap(x, map);
    return o;
  }
  return v;
}

route('POST', '/api/households/restore', (req) => {
  const b = req.body;
  if (!isObj(b) || b.format !== 'fb-backup/1' || !isObj(b.household)) validation('invalid backup format');
  const hh = b.household;
  if (typeof hh.name !== 'string' || hh.name.trim().length < 1 || hh.name.trim().length > 50) validation('invalid household name');
  if (!isCurrency(hh.baseCurrency)) validation('invalid baseCurrency');
  const tz = hh.timezone ?? 'UTC';
  if (!isValidTimezone(tz)) validation('invalid timezone');
  const types = backupTypes();
  for (const t of types) {
    const arr = b[pluralOf(t)];
    if (arr !== undefined && !Array.isArray(arr)) validation(`${pluralOf(t)} must be an array`);
    for (const e of arr ?? []) if (!isObj(e) || (t !== 'budget' && typeof e.id !== 'string')) validation('invalid entity');
  }
  if (b.rates !== undefined && !Array.isArray(b.rates)) validation('rates must be an array');
  const map = new Map<string, string>();
  for (const t of types) for (const e of b[pluralOf(t)] ?? []) if (t !== 'budget') map.set(e.id, uuid());
  const data = remap(b, map);
  const h = createHousehold(req.userId, hh.name.trim(), hh.baseCurrency, tz);
  const ctx: Ctx = loadCtx(h.id, req.userId, 'rest');
  (ctx as any).restore = true;
  (ctx as any).system = true;
  const members = new Set([req.userId]);
  const reconciled: Array<{ id: string; date: string }> = [];
  try {
    for (const t of types) {
      const d = def(t);
      for (const raw of data[pluralOf(t)] ?? []) {
        const { id: rawId, version: _v, balance: _b, ...rest } = raw;
        const id = t === 'budget' ? `${rest.month}:${rest.categoryId}` : rawId;
        if (t === TX) {
          if (rest.shared && !(rest.shared.paidBy && members.has(rest.shared.paidBy) && (rest.shared.parts ?? []).every((p: any) => members.has(p.userId)))) rest.shared = null;
          if (rest.recurringId && !getLive(ctx.hid, 'recurring', rest.recurringId)) rest.recurringId = rest.recurringId && map.has(rest.recurringId) ? rest.recurringId : null;
        }
        const norm = d.normalize(ctx, rest, null);
        for (const f of d.serverFields ?? []) if (f in rest) norm[f] = rest[f];
        if (t === 'account' && norm.reconciledThrough) {
          reconciled.push({ id, date: norm.reconciledThrough });
          norm.reconciledThrough = null;
        }
        d.validate?.(ctx, norm, null, id);
        commit(ctx, t, id, null, norm);
      }
    }
    for (const r of data.rates ?? []) {
      const micro = parseRate(r?.rate);
      if (!isObj(r) || !isCurrency(r.currency) || !isDate(r.date) || micro === null || r.currency === hh.baseCurrency) validation('invalid rate');
      run('INSERT OR REPLACE INTO rates (hid, currency, date, micro) VALUES (?, ?, ?, ?)', ctx.hid, r.currency, r.date, micro);
    }
    for (const p of backupParts) if (data[p.key] !== undefined) p.restore(ctx, data[p.key]);
    for (const r of reconciled) {
      const a = getLive(ctx.hid, 'account', r.id);
      const { id: _i, version: _v, ...rest } = a;
      commit(ctx, 'account', r.id, a, { ...rest, reconciledThrough: r.date });
    }
  } catch (e) {
    if (e instanceof ApiError) throw new ApiError('VALIDATION', `invalid backup: ${e.code} ${e.message}`);
    throw e;
  }
  return res(201, householdJson(get('SELECT * FROM households WHERE id = ?', h.id), 'owner'));
});

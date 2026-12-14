import { App, Ctx, KINDS, kind, makeCtx, requireOwner, audit, listEnt, out, writeEnt, getRow } from './core.js';
import { route, H, hctx, reply, checkPw, Req } from './http.js';
import { ApiError, fail, v, isObj, isStr, isUuid, uuid, fmtDec, parseDec } from './util.js';
import { validateTx } from './ledger.js';
import { hhOut, removeMember, createHousehold } from './api.js';
import { convOut } from './assistant.js';
import { cancelSubscriptionNow } from './billing.js';
import { recordAccess } from './periods.js';

route('POST', H + '/transfer-ownership', (r) => {
  const ctx = hctx(r, 'members');
  requireOwner(ctx);
  const uid = r.body?.userId;
  if (!isStr(uid)) v('userId required');
  const m = ctx.db.get<any>('SELECT * FROM members WHERE hid=? AND user_id=?', ctx.hh.id, uid);
  if (!m) fail('NOT_FOUND', 'member not found');
  if (uid === ctx.uid) v('already owner');
  ctx.db.run(`UPDATE members SET role='owner', accounts='"all"', entities='"all"' WHERE hid=? AND user_id=?`, ctx.hh.id, uid);
  ctx.db.run(`UPDATE members SET role='editor', accounts='"all"', entities='"all"' WHERE hid=? AND user_id=?`, ctx.hh.id, ctx.uid);
  audit(ctx, 'member', uid, 'update', { userId: uid, role: m.role }, { userId: uid, role: 'owner' });
  audit(ctx, 'member', ctx.uid, 'update', { userId: ctx.uid, role: 'owner' }, { userId: ctx.uid, role: 'editor' });
  if (m.accounts !== '"all"' || m.entities !== '"all"') recordAccess(ctx, uid, 'all', 'all');
  return hhOut(makeCtx(r.app, ctx.hh.id, ctx.uid));
});

route('POST', H + '/leave', (r) => {
  const ctx = hctx(r, 'members');
  if (ctx.role === 'owner') fail('OWNER_MUST_TRANSFER', 'owner must transfer ownership first');
  removeMember(ctx, ctx.uid, false);
  return reply(204);
});

// ---------------- export ----------------
const BACKUP_KINDS = ['entity', 'ownership', 'account', 'category', 'asset', 'valuation', 'fundflow', 'loan', 'vendor', 'recurring', 'rule', 'transaction', 'budget', 'settlement', 'trade', 'bill', 'event'];
export const sortedList = (ctx: Ctx, k: string): any[] => {
  const def = kind(k);
  let list = listEnt(ctx, k);
  if (k === 'transaction') {
    const ids = new Set(list.map((x) => x.id));
    list = ctx.db.all<{ id: string }>('SELECT id FROM tx WHERE hid=? ORDER BY date DESC, ord DESC', ctx.hh.id).filter((x) => ids.has(x.id)).map((x) => getRow(ctx, 'transaction', x.id)!.data);
  } else if (def.order) list.sort(def.order);
  else if (k === 'rule') list.sort((a, b) => a.priority - b.priority);
  else if (k === 'settlement' || k === 'trade') list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return list;
};

route('GET', '/api/me/export', (r) => {
  const u = r.app.db.get<any>('SELECT id, email, created_at FROM users WHERE id=?', r.uid)!;
  const hs = r.app.db.all<any>('SELECT hid FROM members WHERE user_id=? ORDER BY ord', r.uid);
  return {
    user: { id: u.id, email: u.email, createdAt: u.created_at },
    households: hs.map(({ hid }) => {
      const ctx = makeCtx(r.app, hid, r.uid);
      const list = (k: string) => sortedList(ctx, k).map((d) => out(ctx, k, d));
      const h = hhOut(ctx);
      return {
        id: h.id, name: h.name, role: h.role, baseCurrency: h.baseCurrency, timezone: h.timezone,
        accounts: list('account'), categories: list('category'), transactions: list('transaction'), budgets: list('budget'),
        recurring: list('recurring'), rules: list('rule'), settlements: list('settlement'),
        conversations: ctx.db.all<any>('SELECT * FROM convs WHERE hid=? AND uid=? ORDER BY ord', hid, r.uid).map((c) => convOut(ctx, c)),
      };
    }),
  };
});

// ---------------- delete account ----------------
export function deleteHouseholdData(app: App, hid: string): void {
  const db = app.db;
  for (const t of ['members', 'ent', 'hist', 'tx', 'txsplit', 'txtag', 'bal', 'audit', 'syncops', 'undone', 'rates', 'prices', 'recdone', 'usage', 'banklinks', 'bankops', 'thresholds', 'books', 'chart', 'entries', 'fixed_assets', 'dividends', 'leases', 'lease_base', 'consults', 'docs', 'docver'])
    db.run(`DELETE FROM ${t} WHERE hid=?`, hid);
  for (const h of db.all<{ id: string }>('SELECT id FROM hooks WHERE hid=?', hid)) db.run('DELETE FROM deliveries WHERE hook=?', h.id);
  db.run('DELETE FROM hooks WHERE hid=?', hid);
  for (const c of db.all<{ id: string }>('SELECT id FROM convs WHERE hid=?', hid)) {
    db.run('DELETE FROM msgs WHERE conv=?', c.id);
    db.run('DELETE FROM actions WHERE conv=?', c.id);
  }
  db.run('DELETE FROM convs WHERE hid=?', hid);
  db.run(`UPDATE bookings SET status='canceled' WHERE hid=?`, hid);
  db.run('DELETE FROM households WHERE id=?', hid);
}

route('DELETE', '/api/me', async (r: Req) => {
  const app = r.app;
  const pw = r.body?.password;
  const u = app.db.get<any>('SELECT * FROM users WHERE id=?', r.uid)!;
  if (!isStr(pw) || !checkPw(pw, u.pw)) fail('UNAUTHORIZED', 'wrong password');
  const subsToCancel: any[] = [];
  app.db.write(() => {
    const hs = app.db.all<any>('SELECT m.hid, m.role, (SELECT COUNT(*) FROM members x WHERE x.hid=m.hid) cnt FROM members m WHERE m.user_id=?', r.uid);
    const blocked = hs.filter((h) => h.role === 'owner' && h.cnt > 1).map((h) => h.hid);
    if (blocked.length) throw new ApiError('OWNER_MUST_TRANSFER', 'transfer ownership first', { households: blocked });
    for (const h of hs) {
      if (h.cnt === 1) {
        const sub = app.db.get<{ sub: string | null }>('SELECT sub FROM households WHERE id=?', h.hid)!.sub;
        if (sub) subsToCancel.push(JSON.parse(sub));
        deleteHouseholdData(app, h.hid);
      } else removeMember(makeCtx(app, h.hid, r.uid, 'members'), r.uid, false);
    }
    for (const c of app.db.all<{ id: string }>('SELECT id FROM convs WHERE uid=?', r.uid)) {
      app.db.run('DELETE FROM msgs WHERE conv=?', c.id);
      app.db.run('DELETE FROM actions WHERE conv=?', c.id);
    }
    app.db.run('DELETE FROM convs WHERE uid=?', r.uid);
    app.db.run('DELETE FROM idem WHERE uid=?', r.uid);
    app.db.run('DELETE FROM users WHERE id=?', r.uid);
  });
  for (const s of subsToCancel) await cancelSubscriptionNow(app, s);
  return reply(204);
}, { async: true });

// ---------------- backup / restore ----------------
export const backupHooks: { extra?: (ctx: Ctx) => Record<string, unknown>; restore?: (ctx: Ctx, b: any, map: (x: any) => any) => unknown } = {};
const PLURAL: Record<string, string> = {
  entity: 'entities', ownership: 'ownerships', account: 'accounts', category: 'categories', asset: 'assets', valuation: 'valuations', fundflow: 'fundflows',
  loan: 'loans', vendor: 'vendors', recurring: 'recurring', rule: 'rules', transaction: 'transactions', budget: 'budgets', settlement: 'settlements', trade: 'trades', bill: 'bills', event: 'events',
};
function strip(k: string, d: any): any {
  const x = { ...d };
  delete x.version;
  if (k === 'account') delete x.balance;
  if (k === 'transaction' && x.shared) x.shared = { ...x.shared, parts: x.shared.parts.map((p: any) => { const q = { ...p }; delete q.share; return q; }) };
  return x;
}

route('GET', H + '/backup', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const res: any = { format: 'fb-backup/1', household: { name: ctx.hh.name, baseCurrency: ctx.hh.base, timezone: ctx.hh.tz } };
  for (const k of BACKUP_KINDS) res[PLURAL[k]] = sortedList(ctx, k).map((d) => strip(k, d));
  res.rates = ctx.db.all<any>('SELECT cur, date, micro FROM rates WHERE hid=? ORDER BY cur, date', ctx.hh.id).map((x) => ({ currency: x.cur, date: x.date, rate: fmtDec(BigInt(x.micro), 6) }));
  res.prices = ctx.db.all<any>('SELECT symbol, date, price FROM prices WHERE hid=? ORDER BY symbol, date', ctx.hh.id);
  Object.assign(res, backupHooks.extra?.(ctx) ?? {});
  return res;
});

const SERVER_FIELDS: Record<string, string[]> = {
  transaction: ['recurringId', 'bankId', 'pending'],
  bill: ['status', 'requiredApprovals', 'approvals', 'submittedBy', 'createdBy', 'transactionId', 'rejectReason'],
  settlement: ['createdBy'],
  event: ['completed'],
};

route('POST', '/api/households/restore', (r) => {
  const b = r.body;
  if (!isObj(b) || b.format !== 'fb-backup/1' || !isObj(b.household)) v('invalid backup format');
  for (const k of BACKUP_KINDS) if (b[PLURAL[k]] !== undefined && !Array.isArray(b[PLURAL[k]])) v(`${PLURAL[k]} must be an array`);
  const ids = new Map<string, string>();
  for (const k of BACKUP_KINDS) for (const e of b[PLURAL[k]] ?? []) {
    if (!isObj(e)) v('invalid entity');
    if (k !== 'budget') {
      if (!isUuid(e.id) || ids.has(e.id)) v('invalid or duplicate id');
      ids.set(e.id, uuid());
    }
  }
  const map = (x: any): any => {
    if (typeof x === 'string') {
      if (ids.has(x)) return ids.get(x);
      const m = /^(\d{4}-\d{2}):(.+)$/.exec(x);
      if (m && ids.has(m[2])) return `${m[1]}:${ids.get(m[2])}`;
      return x;
    }
    if (Array.isArray(x)) return x.map(map);
    if (isObj(x)) return Object.fromEntries(Object.entries(x).map(([k, val]) => [k, map(val)]));
    return x;
  };
  const ctx0 = createHousehold(r.app, r.uid, { name: b.household.name, baseCurrency: b.household.baseCurrency, timezone: b.household.timezone ?? 'UTC' });
  const ctx: Ctx = { ...ctx0, source: 'rest' };
  // no plan limits during restore
  const limits = new Map<string, any>();
  for (const [name, def] of KINDS) {
    limits.set(name, def.limit);
    def.limit = undefined;
  }
  const members = new Set([r.uid]);
  try {
    for (const rt of b.rates ?? []) {
      if (!isObj(rt) || !isStr(rt.currency) || !isStr(rt.date) || !isStr(rt.rate)) v('invalid rate');
      const micro = parseDec(rt.rate, 6);
      if (micro === null || micro <= 0n || rt.currency === ctx.hh.base) return v('invalid rate');
      ctx.db.run('INSERT OR REPLACE INTO rates(hid,cur,date,micro) VALUES(?,?,?,?)', ctx.hh.id, rt.currency, rt.date, micro.toString());
    }
    for (const p of b.prices ?? []) {
      if (!isObj(p) || !isStr(p.symbol) || !isStr(p.date) || typeof p.price !== 'number') v('invalid price');
      ctx.db.run('INSERT OR REPLACE INTO prices(hid,symbol,date,price) VALUES(?,?,?,?)', ctx.hh.id, p.symbol, p.date, p.price);
    }
    for (const k of BACKUP_KINDS) {
      let list: any[] = b[PLURAL[k]] ?? [];
      if (k === 'transaction') list = [...list].reverse();
      const def = kind(k);
      for (const raw of list) {
        const e = map(raw);
        if (k === 'transaction' && e.shared) {
          const us = [e.shared.paidBy, ...(e.shared.parts ?? []).map((p: any) => p.userId)];
          if (!us.every((u: string) => members.has(u))) e.shared = null;
        }
        if (k === 'settlement' && (!members.has(e.from) || !members.has(e.to))) continue;
        const id = k === 'budget' ? `${e.month}:${e.categoryId}` : e.id;
        const data = k === 'transaction' ? validateTx(ctx, e) : def.create(ctx, e, id);
        const full: any = { ...data };
        for (const f of SERVER_FIELDS[k] ?? []) if (f in e) full[f] = e[f];
        if (k === 'account') {
          full.reconciledThrough = e.reconciledThrough ?? null;
        }
        if (k === 'transaction') {
          const t = full;
          writeEnt(ctx, k, id, {
            id, type: t.type, date: t.date, accountId: t.accountId, amount: t.amount, splits: t.splits, toAccountId: t.toAccountId, toAmount: t.toAmount,
            payee: t.payee, note: t.note, recurringId: e.recurringId ?? null, tags: t.tags, shared: t.shared, bankId: e.bankId ?? null, pending: !!e.pending,
          });
        } else writeEnt(ctx, k, id, full);
      }
    }
    backupHooks.restore?.(ctx, b, map);
  } catch (e) {
    if (e instanceof ApiError) throw new ApiError('VALIDATION', 'invalid backup: ' + e.message);
    throw e;
  } finally {
    for (const [name, def] of KINDS) def.limit = limits.get(name);
  }
  return reply(201, hhOut(ctx));
});

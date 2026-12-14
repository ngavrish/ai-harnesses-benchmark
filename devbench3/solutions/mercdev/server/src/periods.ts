import { Ctx, requireOwner, requireWrite, mustEnt, writeEnt, out, today, nextSeq, listEnt, getEnt } from './core.js';
import { route, H, hctx } from './http.js';
import { ApiError, fail, v, isObj, isMonth, isDate, isInt, lastDay } from './util.js';
import { balanceOf } from './ledger.js';

route('PUT', H + '/period', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const b = r.body;
  if (!isObj(b) || !('closedThrough' in b)) v('closedThrough required');
  const c = b.closedThrough;
  if (c !== null) {
    if (!isMonth(c)) v('closedThrough must be YYYY-MM or null');
    if (c >= today(ctx).slice(0, 7)) v('closedThrough must be before the current month');
    if (ctx.db.get('SELECT 1 FROM tx WHERE hid=? AND pending=1 AND date<=? LIMIT 1', ctx.hh.id, lastDay(c))) fail('PENDING_TRANSACTIONS', 'pending transactions in closed range');
  }
  ctx.db.run('UPDATE households SET closed_through=? WHERE id=?', c, ctx.hh.id);
  return { closedThrough: c };
});

route('POST', H + '/accounts/:id/reconcile', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const a = mustEnt(ctx, 'account', r.params.id);
  const b = r.body;
  if (!isObj(b) || !isDate(b.date) || !isInt(b.balance)) v('date and balance required');
  if (b.date > today(ctx)) v('date cannot be in the future');
  if (a.reconciledThrough && b.date <= a.reconciledThrough) v('date must be after reconciledThrough');
  if (ctx.db.get('SELECT 1 FROM tx WHERE hid=? AND pending=1 AND date<=? AND (account_id=? OR to_account_id=?) LIMIT 1', ctx.hh.id, b.date, a.id, a.id))
    fail('PENDING_TRANSACTIONS', 'pending transactions');
  const expected = balanceOf(ctx, a, b.date);
  if (expected !== b.balance) throw new ApiError('RECONCILE_MISMATCH', 'balance mismatch', { expected, difference: b.balance - expected });
  const next = { ...a, reconciledThrough: b.date };
  delete next.version;
  return out(ctx, 'account', writeEnt(ctx, 'account', a.id, next));
});

route('DELETE', H + '/accounts/:id/reconcile', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const a = mustEnt(ctx, 'account', r.params.id);
  if (!a.reconciledThrough) return out(ctx, 'account', a);
  const next = { ...a, reconciledThrough: null };
  delete next.version;
  return out(ctx, 'account', writeEnt(ctx, 'account', a.id, next));
});

// ---------------- member access (ACCESS.md, DOCUMENTS.md §4) ----------------
function accessList(ctx: Ctx, x: unknown, k: 'account' | 'entity'): 'all' | string[] {
  if (x === 'all') return 'all';
  if (!Array.isArray(x)) v(`${k} access must be "all" or a list`);
  const seen = new Set<string>();
  for (const id of x as unknown[]) {
    if (typeof id !== 'string' || seen.has(id) || !getEnt({ ...ctx, accounts: null, entities: null }, k, id)) v(`invalid ${k} id`);
    seen.add(id as string);
  }
  return [...seen].sort();
}

route('PUT', H + '/members/:uid/access', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const m = ctx.db.get<any>('SELECT * FROM members WHERE hid=? AND user_id=?', ctx.hh.id, r.params.uid);
  if (!m) fail('NOT_FOUND', 'member not found');
  if (m.role === 'owner') v('owner always has full access');
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  const accounts = 'accounts' in b ? accessList(ctx, b.accounts, 'account') : JSON.parse(m.accounts);
  const entities = 'entities' in b ? accessList(ctx, b.entities, 'entity') : JSON.parse(m.entities);
  ctx.db.run('UPDATE members SET accounts=?, entities=? WHERE hid=? AND user_id=?', JSON.stringify(accounts), JSON.stringify(entities), ctx.hh.id, m.user_id);
  recordAccess(ctx, m.user_id, accounts, entities);
  return { userId: m.user_id, accounts, entities };
});

export function recordAccess(ctx: Ctx, uid: string, accounts: unknown, entities: unknown): void {
  const seq = nextSeq(ctx);
  const data = JSON.stringify({ userId: uid, accounts, entities });
  ctx.db.run(
    `INSERT INTO ent(hid,kind,id,data,version,seq,deleted,ord) VALUES(?,'access',?,?,1,?,0,0)
     ON CONFLICT(hid,kind,id) DO UPDATE SET data=excluded.data, seq=excluded.seq, version=version+1`,
    ctx.hh.id, uid, data, seq,
  );
}

export { listEnt };

/**
 * SHARED.md — shared expenses (`shared` on transactions), settle-up computation, recorded settlements.
 */
import type { App } from '../../app.js';
import { q } from '../../db.js';
import { ApiError, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, noContent, type Router } from '../../http/router.js';
import { isDate } from '../../core/dates.js';
import { RateBook } from '../../core/rates.js';
import { getDef, memberRemoveHooks, type ReadCtx, registerEntity, snapshotHooks, type WriteCtx } from '../../core/registry.js';
import { createEntity, deleteEntity, getVisible, listEntities, toRest } from '../../core/store.js';
import { isObj, requireObj } from '../../core/validate.js';
import type { ServerModule } from '../index.js';

const H = '/api/households/:hid';
const MODES = new Set(['equal', 'exact', 'percent', 'weights']);

function memberRole(c: ReadCtx, userId: string): string | null {
  const r = q(c.db, 'SELECT role FROM members WHERE hid = ? AND user_id = ?').get(c.hid, userId) as { role: string } | undefined;
  return r?.role ?? null;
}

/** percent value → hundredths (integer) or null when not a number with ≤ 2 decimals. */
function hundredths(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const h = Math.round(v * 100);
  if (Math.abs(v * 100 - h) > 1e-6) return null;
  return h;
}

/**
 * Validates and normalizes `shared` for a transaction of `type`/`amount`. checkMembers: verify users are current members
 * (only when `shared` is written by the client).
 */
export function normalizeShared(c: ReadCtx, v: unknown, type: string, amount: number, checkMembers: boolean): any {
  if (v === undefined || v === null) return null;
  if (!isObj(v)) throw validation('shared must be an object or null');
  if (type !== 'expense') throw validation('shared only for expense transactions');
  const { paidBy, mode, parts } = v;
  if (typeof paidBy !== 'string' || paidBy.length === 0) throw validation('shared.paidBy must be a user id');
  if (typeof mode !== 'string' || !MODES.has(mode)) throw validation('shared.mode must be equal, exact, percent or weights');
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 10) throw validation('shared.parts must have 1-10 items');
  const seen = new Set<string>();
  const out: Array<{ userId: string; value?: number }> = [];
  for (const p of parts) {
    if (!isObj(p) || typeof p.userId !== 'string' || p.userId.length === 0) throw validation('shared.parts[].userId required');
    if (seen.has(p.userId)) throw validation('duplicate userId in shared.parts');
    seen.add(p.userId);
    if (mode === 'equal') {
      if (p.value !== undefined && p.value !== null) throw validation('equal mode takes no value');
      out.push({ userId: p.userId });
      continue;
    }
    const val = p.value;
    if (mode === 'exact') {
      if (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0) throw validation('exact value must be an integer >= 0');
    } else if (mode === 'percent') {
      const h = hundredths(val);
      if (h === null || h <= 0) throw validation('percent value must be > 0 with at most 2 decimals');
    } else if (typeof val !== 'number' || !Number.isSafeInteger(val) || val <= 0) throw validation('weights value must be an integer > 0');
    out.push({ userId: p.userId, value: val as number });
  }
  if (mode === 'exact' && out.reduce((s, p) => s + (p.value as number), 0) !== amount) throw validation('exact values must sum to amount');
  if (mode === 'percent' && out.reduce((s, p) => s + (hundredths(p.value) as number), 0) !== 10000) throw validation('percent values must sum to 100');
  if (checkMembers) {
    const pr = memberRole(c, paidBy);
    if (!pr || pr === 'viewer') throw validation('paidBy must be a member (not viewer)');
    for (const p of out) if (!memberRole(c, p.userId)) throw validation('shared users must be members');
  }
  return { paidBy, mode, parts: out };
}

/** Largest-remainder distribution: base[i] = floor(num[i]/den), remainder by descending fraction (ties by order). */
function distribute(amount: number, nums: bigint[], den: bigint): number[] {
  const base = nums.map((n) => n / den);
  const frac = nums.map((n) => n % den);
  let rem = BigInt(amount) - base.reduce((s, x) => s + x, 0n);
  const order = nums.map((_, i) => i).sort((a, b) => (frac[b] > frac[a] ? 1 : frac[b] < frac[a] ? -1 : a - b));
  const out = base.map((x) => Number(x));
  for (let k = 0; rem > 0n; k = (k + 1) % order.length, rem--) out[order[k]] += 1;
  return out;
}

/** Shares (account currency) for parts of a normalized `shared` and amount. */
export function computeShares(shared: any, amount: number): number[] {
  const parts = shared.parts as Array<{ userId: string; value?: number }>;
  const k = parts.length;
  switch (shared.mode) {
    case 'equal': {
      const b = Math.floor(amount / k);
      const r = amount - b * k;
      return parts.map((_, i) => b + (i < r ? 1 : 0));
    }
    case 'exact':
      return parts.map((p) => p.value as number);
    case 'percent':
      return distribute(amount, parts.map((p) => BigInt(amount) * BigInt(hundredths(p.value) as number)), 10000n);
    default: {
      const sw = parts.reduce((s, p) => s + BigInt(p.value as number), 0n);
      return distribute(amount, parts.map((p) => BigInt(amount) * BigInt(p.value as number)), sw);
    }
  }
}

function sharedRest(shared: any, amount: number): any {
  if (!shared) return shared ?? null;
  const shares = computeShares(shared, amount);
  return { ...shared, parts: shared.parts.map((p: any, i: number) => ({ ...p, share: shares[i] })) };
}

/** Settle-up report (SHARED.md §2) over the whole household. */
export function settleReport(c: ReadCtx): { baseCurrency: string; balances: any[]; transfers: any[] } {
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  const curOf = new Map<string, string>();
  for (const a of listEntities(c.db, c.hid, 'account')) curOf.set(a.id, a.currency);
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const rows = q(
    c.db,
    `SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND json_extract(data, '$.shared') IS NOT NULL ORDER BY ord`,
  ).all(c.hid) as Array<{ data: string }>;
  for (const r of rows) {
    const t = JSON.parse(r.data);
    if (!t.shared) continue;
    const cur = curOf.get(t.accountId) ?? book.base;
    const total = book.toBase(t.amount, cur, t.date);
    const shares = computeShares(t.shared, t.amount).map((s) => book.toBase(s, cur, t.date));
    const diff = total - shares.reduce((s, x) => s + x, 0);
    if (diff !== 0 && shares.length) {
      let mi = 0;
      shares.forEach((s, i) => {
        if (s > shares[mi]) mi = i;
      });
      shares[mi] += diff;
    }
    add(paid, t.shared.paidBy, total);
    t.shared.parts.forEach((p: any, i: number) => add(owed, p.userId, shares[i]));
  }
  for (const s of listEntities(c.db, c.hid, 'settlement')) {
    add(paid, s.from, s.amount);
    add(owed, s.to, s.amount);
  }
  book.throwIfMissing();
  const members = q(c.db, 'SELECT user_id FROM members WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ user_id: string }>;
  const balances = members.map((m) => {
    const p = paid.get(m.user_id) ?? 0;
    const o = owed.get(m.user_id) ?? 0;
    return { userId: m.user_id, paid: p, owed: o, net: p - o };
  });
  const net = new Map<string, number>();
  for (const u of new Set([...paid.keys(), ...owed.keys(), ...members.map((m) => m.user_id)])) {
    const v = (paid.get(u) ?? 0) - (owed.get(u) ?? 0);
    if (v !== 0) net.set(u, v);
  }
  const transfers: Array<{ from: string; to: string; amount: number }> = [];
  for (let guard = 0; net.size > 0 && guard < 10000; guard++) {
    let debtor: string | null = null;
    let creditor: string | null = null;
    for (const [u, v] of net) {
      if (v < 0 && (debtor === null || v < net.get(debtor)! || (v === net.get(debtor)! && u < debtor))) debtor = u;
      if (v > 0 && (creditor === null || v > net.get(creditor)! || (v === net.get(creditor)! && u < creditor))) creditor = u;
    }
    if (debtor === null || creditor === null) break;
    const amt = Math.min(-net.get(debtor)!, net.get(creditor)!);
    transfers.push({ from: debtor, to: creditor, amount: amt });
    for (const [u, d] of [
      [debtor, amt],
      [creditor, -amt],
    ] as Array<[string, number]>) {
      const nv = net.get(u)! + d;
      if (nv === 0) net.delete(u);
      else net.set(u, nv);
    }
  }
  return { baseCurrency: c.hh.base_currency, balances, transfers };
}

function settlementOut(s: any): any {
  return { id: s.id, from: s.from, to: s.to, amount: s.amount, date: s.date, createdBy: s.createdBy };
}

/** Normalizes a settlement body. members: validate from/to are current members. */
export function normalizeSettlement(c: WriteCtx, d: any, createdBy: string, checkMembers = true): any {
  if (typeof d.from !== 'string' || d.from.length === 0) throw validation('from must be a user id');
  if (typeof d.to !== 'string' || d.to.length === 0) throw validation('to must be a user id');
  if (d.from === d.to) throw validation('from must differ from to');
  if (typeof d.amount !== 'number' || !Number.isSafeInteger(d.amount) || d.amount <= 0) throw validation('amount must be an integer > 0');
  if (!isDate(d.date)) throw validation('date must be YYYY-MM-DD');
  if (checkMembers && (!memberRole(c, d.from) || !memberRole(c, d.to))) throw validation('from and to must be members');
  return { from: d.from, to: d.to, amount: d.amount, date: d.date, createdBy };
}

/** Set on a WriteCtx to skip the shared IN_USE check (DELETE /api/me). */
export const SKIP_SHARED_CHECK = Symbol('skipSharedCheck');

export const sharedModule: ServerModule = {
  name: 'shared',
  init() {
    const def = getDef('transaction')!;
    const origCreate = def.normalizeCreate.bind(def);
    const origUpdate = def.normalizeUpdate.bind(def);
    def.normalizeCreate = (c, d, id) => {
      const obj = origCreate(c, d, id);
      obj.shared = normalizeShared(c, d.shared, obj.type, obj.amount, true);
      return obj;
    };
    def.normalizeUpdate = (c, cur, p) => {
      const obj = origUpdate(c, cur, p);
      const written = 'shared' in p;
      obj.shared = normalizeShared(c, written ? p.shared : cur.shared ?? null, obj.type, obj.amount, written);
      return obj;
    };
    const prevRest = def.toRest?.bind(def);
    def.toRest = (c, o) => {
      const r = prevRest ? prevRest(c, o) : { ...o };
      if (r && r.shared) r.shared = sharedRest(r.shared, o.amount);
      return r;
    };
    // AUDIT.md §2: snapshot transactions in REST format (computed `share` included, as in GET H/transactions)
    snapshotHooks.push((_c, _seq, snap) => {
      if (Array.isArray(snap.transactions)) snap.transactions = snap.transactions.map((t: any) => (t && t.shared ? { ...t, shared: sharedRest(t.shared, t.amount) } : t));
    });

    registerEntity({
      type: 'settlement',
      syncable: true,
      mergeFields: [],
      serverFields: ['createdBy'],
      normalizeCreate(c, d) {
        return normalizeSettlement(c, d, typeof d.createdBy === 'string' ? d.createdBy : c.actor);
      },
      normalizeUpdate() {
        throw validation('settlements cannot be updated');
      },
      keys(s: any) {
        return { k_date: s.date, k_amount: s.amount };
      },
      toRest(_c, s) {
        return settlementOut(s);
      },
    });

    memberRemoveHooks.push((c, userId) => {
      if ((c as any)[SKIP_SHARED_CHECK]) return;
      const rows = q(c.db, `SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND instr(data, ?) > 0`).all(
        c.hid,
        JSON.stringify(userId),
      ) as Array<{ data: string }>;
      for (const r of rows) {
        const s = JSON.parse(r.data).shared;
        if (s && (s.paidBy === userId || s.parts.some((p: any) => p.userId === userId))) throw new ApiError('IN_USE', 'member is used in shared expenses');
      }
    });
  },
  register(router: Router, _app: App) {
    router.get(`${H}/settle`, (ctx: Ctx) => settleReport(ctx.rc()));
    router.get(`${H}/settle/payments`, (ctx: Ctx) => {
      const c = ctx.rc();
      const list = listEntities(c.db, c.hid, 'settlement');
      list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      return list.map(settlementOut);
    });
    router.post(
      `${H}/settle/payments`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        const obj = ctx.write((c) => createEntity(c, 'settlement', b));
        return created(toRest(ctx.rc(), 'settlement', obj));
      },
      { minRole: 'editor' },
    );
    router.delete(
      `${H}/settle/payments/:id`,
      (ctx: Ctx) => {
        const gone = ctx.write((c) => {
          if (!getVisible(c, 'settlement', ctx.params.id)) throw notFound('settlement not found');
          return deleteEntity(c, 'settlement', ctx.params.id);
        });
        if (!gone) throw notFound('settlement not found');
        return noContent();
      },
      { minRole: 'editor' },
    );
  },
};

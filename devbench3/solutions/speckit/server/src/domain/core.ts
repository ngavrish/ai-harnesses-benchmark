import type { Ctx } from '../core/ctx.js';
import { accountVisible } from '../core/ctx.js';
import { all, get, run, registerSchema } from '../core/db.js';
import { isDate, isMonth } from '../core/dates.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { isCurrency, isInt, isObj, nameKey } from '../core/util.js';
import { commit, getLive, listLive, onChange, TX, countLive } from '../store/store.js';
import { defineEntity, hooks } from './registry.js';
import { assertOpenDate, isClosedMonth, txReconciled } from './periods.js';
import { normalizeShared } from './shared-calc.js';

// ---------------- balances (maintained incrementally) ----------------
registerSchema(`CREATE TABLE IF NOT EXISTS acct_bal (hid TEXT, account_id TEXT, total INTEGER, PRIMARY KEY (hid, account_id));
CREATE TABLE IF NOT EXISTS tx_month (hid TEXT, account_id TEXT, month TEXT, type TEXT, total INTEGER, PRIMARY KEY (hid, account_id, month, type));`);

/** monthly income/expense totals per account (native currency), maintained incrementally for cashflow */
function addMonth(hid: string, t: any, sign: number): void {
  if (!t || (t.type !== 'income' && t.type !== 'expense') || !t.amount) return;
  run(
    'INSERT INTO tx_month (hid, account_id, month, type, total) VALUES (?, ?, ?, ?, ?) ON CONFLICT(hid, account_id, month, type) DO UPDATE SET total = total + excluded.total',
    hid, t.accountId, String(t.date).slice(0, 7), t.type, sign * t.amount,
  );
}

function addBal(hid: string, acc: string | null | undefined, delta: number): void {
  if (!acc || !delta) return;
  run(
    'INSERT INTO acct_bal (hid, account_id, total) VALUES (?, ?, ?) ON CONFLICT(hid, account_id) DO UPDATE SET total = total + excluded.total',
    hid, acc, delta,
  );
}

export function txEffect(t: any, sign: number, apply: (acc: string, delta: number) => void): void {
  if (!t) return;
  if (t.type === 'income') apply(t.accountId, sign * t.amount);
  else if (t.type === 'expense') apply(t.accountId, -sign * t.amount);
  else if (t.type === 'transfer') {
    apply(t.accountId, -sign * t.amount);
    apply(t.toAccountId, sign * t.toAmount);
  }
}

export function tradeCash(t: any): number {
  // cash = quantity × price rounded half away; returns signed effect
  const [ip, fp = ''] = String(t.quantity).split('.');
  const qMicro = BigInt(ip) * 1000000n + BigInt((fp + '000000').slice(0, 6));
  const prod = qMicro * BigInt(t.price);
  const cash = Number((prod * 2n + 1000000n) / 2000000n);
  return cash;
}
export function tradeEffect(t: any): number {
  const cash = tradeCash(t);
  return t.side === 'buy' ? -(cash + (t.fee ?? 0)) : cash - (t.fee ?? 0);
}

onChange((ctx, type, _id, before, after) => {
  if (type === TX) {
    txEffect(before, -1, (a, d) => addBal(ctx.hid, a, d));
    txEffect(after, 1, (a, d) => addBal(ctx.hid, a, d));
    if (before && after && before.type === after.type && before.accountId === after.accountId && before.amount === after.amount && String(before.date).slice(0, 7) === String(after.date).slice(0, 7)) return;
    addMonth(ctx.hid, before, -1);
    addMonth(ctx.hid, after, 1);
  } else if (type === 'trade') {
    if (before) addBal(ctx.hid, before.accountId, -tradeEffect(before));
    if (after) addBal(ctx.hid, after.accountId, tradeEffect(after));
  }
});

export function currentBalances(hid: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of all<{ account_id: string; total: number }>('SELECT account_id, total FROM acct_bal WHERE hid = ?', hid)) m.set(r.account_id, r.total);
  return m;
}

export function accountBalance(hid: string, acc: any, asOf?: string): number {
  if (!asOf) {
    const r = get<{ total: number }>('SELECT total FROM acct_bal WHERE hid = ? AND account_id = ?', hid, acc.id);
    return acc.openingBalance + (r?.total ?? 0);
  }
  const a = get<{ s: number | null }>(
    "SELECT SUM(CASE type WHEN 'income' THEN amount ELSE -amount END) s FROM txs WHERE hid = ? AND account_id = ? AND deleted = 0 AND date <= ?",
    hid, acc.id, asOf,
  );
  const b = get<{ s: number | null }>(
    "SELECT SUM(to_amount) s FROM txs WHERE hid = ? AND to_account_id = ? AND deleted = 0 AND type = 'transfer' AND date <= ?",
    hid, acc.id, asOf,
  );
  let trades = 0;
  for (const t of listLive(hid, 'trade')) if (t.accountId === acc.id && t.date <= asOf) trades += tradeEffect(t);
  return acc.openingBalance + (a?.s ?? 0) + (b?.s ?? 0) + trades;
}

/** balances of all accounts as of a date (one pass) */
export function balancesAsOf(hid: string, asOf: string): Map<string, number> {
  const m = new Map<string, number>();
  const add = (a: string, d: number) => m.set(a, (m.get(a) ?? 0) + d);
  for (const r of all<{ a: string; s: number }>(
    "SELECT account_id a, SUM(CASE type WHEN 'income' THEN amount ELSE -amount END) s FROM txs WHERE hid = ? AND deleted = 0 AND date <= ? GROUP BY account_id",
    hid, asOf,
  )) add(r.a, r.s);
  for (const r of all<{ a: string; s: number }>(
    "SELECT to_account_id a, SUM(to_amount) s FROM txs WHERE hid = ? AND deleted = 0 AND type = 'transfer' AND date <= ? GROUP BY to_account_id",
    hid, asOf,
  )) add(r.a, r.s);
  for (const t of listLive(hid, 'trade')) if (t.date <= asOf) add(t.accountId, tradeEffect(t));
  return m;
}

// ---------------- helpers ----------------
function str(o: any, k: string, min: number, max: number, trim = true): string {
  const v = o[k];
  if (typeof v !== 'string') validation(`${k} must be a string`);
  const s = trim ? v.trim() : v;
  if (s.length < min || s.length > max) validation(`${k} must be ${min}-${max} characters`);
  return s;
}

function nullableId(o: any, k: string): string | null {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !v) validation(`${k} must be a string id`);
  return v;
}

export function liveAccount(ctx: Ctx, id: string, visibleOnly = true): any {
  const a = getLive(ctx.hid, 'account', id);
  if (!a || (visibleOnly && !accountVisible(ctx, id))) throw new ApiError('NOT_FOUND', 'account not found');
  return a;
}

// ---------------- account ----------------
defineEntity({
  type: 'account',
  syncable: true,
  fields: ['name', 'currency', 'openingBalance', 'entityId'],
  immutable: ['currency'],
  serverFields: ['reconciledThrough'],
  normalize(_ctx, o, before) {
    const name = str(o, 'name', 1, 50);
    if (!isCurrency(o.currency)) validation('currency must be ISO code');
    const ob = o.openingBalance === undefined ? 0 : o.openingBalance;
    if (!isInt(ob)) validation('openingBalance must be an integer');
    return {
      name,
      currency: o.currency,
      openingBalance: ob,
      entityId: nullableId(o, 'entityId'),
      reconciledThrough: before ? before.reconciledThrough ?? null : null,
    };
  },
  validate(ctx, o, before, id) {
    if (o.entityId && !getLive(ctx.hid, 'entity', o.entityId)) fail('NOT_FOUND', 'entity not found');
    if (before && before.openingBalance !== o.openingBalance) {
      if (ctx.h.closed_through) fail('PERIOD_CLOSED', 'period is closed');
      if (before.reconciledThrough) fail('RECONCILED', 'account is reconciled');
    }
    const key = nameKey(o.name);
    for (const a of listLive(ctx.hid, 'account')) if (a.id !== id && nameKey(a.name) === key) fail('DUPLICATE_NAME', 'account name taken');
  },
  createLimit(ctx) {
    hooks.checkLimit(ctx, 'accounts', countLive(ctx.hid, 'account'));
  },
  checkDelete(ctx, a) {
    const used =
      get('SELECT 1 FROM txs WHERE hid = ? AND deleted = 0 AND (account_id = ? OR to_account_id = ?) LIMIT 1', ctx.hid, a.id, a.id) ||
      listLive(ctx.hid, 'recurring').some((r) => r.template.accountId === a.id || r.template.toAccountId === a.id) ||
      listLive(ctx.hid, 'rule').some((r) => r.conditions.some((c: any) => c.field === 'accountId' && c.value === a.id)) ||
      listLive(ctx.hid, 'trade').some((t) => t.accountId === a.id) ||
      listLive(ctx.hid, 'bill').some((b) => b.accountId === a.id) ||
      listLive(ctx.hid, 'loan').some((l) => l.accountId === a.id);
    if (used) fail('IN_USE', 'account is in use');
  },
  afterCreate(ctx, a) {
    if (ctx.accounts !== null && !ctx.system) {
      ctx.accounts.add(a.id);
      const ids = [...ctx.accounts].sort();
      run('UPDATE members SET accounts = ? WHERE hid = ? AND user_id = ?', JSON.stringify(ids), ctx.hid, ctx.userId);
    }
  },
  afterDelete(ctx, a) {
    for (const m of all<{ user_id: string; accounts: string }>('SELECT user_id, accounts FROM members WHERE hid = ?', ctx.hid)) {
      const v = JSON.parse(m.accounts);
      if (Array.isArray(v) && v.includes(a.id)) {
        run('UPDATE members SET accounts = ? WHERE hid = ? AND user_id = ?', JSON.stringify(v.filter((x: string) => x !== a.id)), ctx.hid, m.user_id);
      }
    }
    run('DELETE FROM acct_bal WHERE hid = ? AND account_id = ?', ctx.hid, a.id);
  },
  visible: (ctx, a) => accountVisible(ctx, a.id),
  output(ctx, a) {
    return { ...a, balance: accountBalance(ctx.hid, a) };
  },
});

// ---------------- category ----------------
defineEntity({
  type: 'category',
  syncable: true,
  fields: ['name', 'kind'],
  immutable: ['kind'],
  normalize(_ctx, o) {
    const name = str(o, 'name', 1, 50);
    if (o.kind !== 'income' && o.kind !== 'expense') validation('kind must be income or expense');
    return { name, kind: o.kind };
  },
  validate(ctx, o, _before, id) {
    const key = nameKey(o.name);
    for (const c of listLive(ctx.hid, 'category')) if (c.id !== id && c.kind === o.kind && nameKey(c.name) === key) fail('DUPLICATE_NAME', 'category name taken');
  },
  checkDelete(ctx, c) {
    const like = `%,${c.id},%`;
    const used =
      get('SELECT 1 FROM txs WHERE hid = ? AND deleted = 0 AND cats LIKE ? LIMIT 1', ctx.hid, like) ||
      listLive(ctx.hid, 'recurring').some((r) => (r.template.splits ?? []).some((s: any) => s.categoryId === c.id)) ||
      listLive(ctx.hid, 'rule').some((r) =>
        r.actions.some((a: any) => a.categoryId === c.id || (a.parts ?? []).some((p: any) => p.categoryId === c.id)),
      ) ||
      listLive(ctx.hid, 'vendor').some((v) => v.defaultCategoryId === c.id) ||
      listLive(ctx.hid, 'bill').some((b) => b.categoryId === c.id);
    if (used) fail('IN_USE', 'category is in use');
    for (const b of listLive(ctx.hid, 'budget')) if (b.categoryId === c.id && isClosedMonth(ctx, b.month)) fail('PERIOD_CLOSED', 'period is closed');
  },
  afterDelete(ctx, c) {
    for (const b of listLive(ctx.hid, 'budget')) if (b.categoryId === c.id) commit(ctx, 'budget', b.id, b, null);
  },
});

// ---------------- transaction ----------------
const TX_FIELDS = ['type', 'date', 'accountId', 'amount', 'splits', 'toAccountId', 'toAmount', 'payee', 'note', 'tags', 'shared'];

export function normalizeTags(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) validation('tags must be an array');
  if (v.length > 10) validation('too many tags');
  const out = new Set<string>();
  for (const t of v) {
    if (typeof t !== 'string') validation('tag must be a string');
    const s = t.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,29}$/.test(s)) validation('invalid tag');
    out.add(s);
  }
  return [...out].sort();
}

/** format validation of transaction-like data (also recurring templates). Returns normalized copy. */
export function normalizeTxShape(o: any, template: boolean): any {
  if (!['income', 'expense', 'transfer'].includes(o.type)) validation('type must be income, expense or transfer');
  if (!template && !isDate(o.date)) validation('date must be YYYY-MM-DD');
  if (typeof o.accountId !== 'string' || !o.accountId) validation('accountId required');
  if (!isInt(o.amount) || o.amount <= 0) validation('amount must be a positive integer');
  const payee = o.payee === undefined || o.payee === null ? '' : o.payee;
  const note = o.note === undefined || o.note === null ? '' : o.note;
  if (typeof payee !== 'string' || payee.length > 100) validation('payee must be a string up to 100');
  if (typeof note !== 'string' || note.length > 200) validation('note must be a string up to 200');
  const splits: any[] = [];
  let toAccountId: string | null = null;
  let toAmount: number | null = null;
  if (o.type === 'transfer') {
    if (o.splits !== undefined && o.splits !== null) {
      if (!Array.isArray(o.splits) || o.splits.length > 0) validation('transfer must not have splits');
    }
    if (typeof o.toAccountId !== 'string' || !o.toAccountId) validation('toAccountId required for transfer');
    if (o.toAccountId === o.accountId) validation('toAccountId must differ from accountId');
    toAccountId = o.toAccountId;
    if (o.toAmount !== undefined && o.toAmount !== null) {
      if (!isInt(o.toAmount) || o.toAmount <= 0) validation('toAmount must be a positive integer');
      toAmount = o.toAmount;
    }
    if (o.shared !== undefined && o.shared !== null) validation('shared only for expense');
  } else {
    if (!Array.isArray(o.splits)) validation('splits required');
    if (o.splits.length < 1 || o.splits.length > 20) validation('splits must have 1-20 items');
    const seen = new Set<string>();
    let sum = 0;
    for (const s of o.splits) {
      if (!isObj(s)) validation('split must be an object');
      if (typeof s.categoryId !== 'string' || !s.categoryId) validation('split categoryId required');
      if (!isInt(s.amount) || s.amount <= 0) validation('split amount must be positive integer');
      if (seen.has(s.categoryId)) validation('duplicate split category');
      seen.add(s.categoryId);
      sum += s.amount;
      splits.push({ categoryId: s.categoryId, amount: s.amount });
    }
    if (sum !== o.amount) validation('splits must sum to amount');
    if (o.toAccountId !== undefined && o.toAccountId !== null) validation('toAccountId only for transfer');
    if (o.toAmount !== undefined && o.toAmount !== null) validation('toAmount only for transfer');
    if (o.type !== 'expense' && o.shared !== undefined && o.shared !== null) validation('shared only for expense');
  }
  const out: any = {
    type: o.type,
    ...(template ? {} : { date: o.date }),
    accountId: o.accountId,
    amount: o.amount,
    splits,
    toAccountId,
    toAmount,
    payee,
    note,
  };
  return out;
}

/** reference validation (NOT_FOUND / kind mismatch / currency rules) */
export function validateTxRefs(ctx: Ctx, t: any): void {
  const acc = liveAccount(ctx, t.accountId);
  if (t.type === 'transfer') {
    const to = liveAccount(ctx, t.toAccountId);
    if (acc.currency === to.currency) {
      if (t.toAmount === null || t.toAmount === undefined) t.toAmount = t.amount;
      else if (t.toAmount !== t.amount) validation('toAmount must equal amount for same currency');
    } else if (t.toAmount === null || t.toAmount === undefined) validation('toAmount required for different currencies');
  } else {
    const missing = t.splits.find((s: any) => !getLive(ctx.hid, 'category', s.categoryId));
    if (missing) fail('NOT_FOUND', 'category not found');
    for (const s of t.splits) {
      const c = getLive(ctx.hid, 'category', s.categoryId);
      if (c.kind !== t.type) validation('category kind must match transaction type');
    }
  }
}

const BAL_FIELDS = ['type', 'date', 'accountId', 'toAccountId', 'amount', 'toAmount'];

defineEntity({
  type: TX,
  syncable: true,
  fields: TX_FIELDS,
  immutable: ['type'],
  serverFields: ['recurringId', 'bankId', 'pending'],
  normalize(ctx, o, before) {
    const t = normalizeTxShape(o, false);
    t.recurringId = before ? before.recurringId ?? null : o.recurringId ?? null;
    t.tags = normalizeTags(o.tags);
    t.shared = o.shared === undefined || o.shared === null ? null : o.shared;
    t.bankId = before ? before.bankId ?? null : o.bankId ?? null;
    t.pending = before ? !!before.pending : !!o.pending;
    void ctx;
    return t;
  },
  validate(ctx, t, before) {
    validateTxRefs(ctx, t);
    if (t.shared) t.shared = normalizeShared(ctx, t.shared, t);
    // closed period
    assertOpenDate(ctx, t.date, before?.date);
    // reconciliation
    if (!before) {
      if (txReconciled(ctx, t)) fail('RECONCILED', 'transaction would be reconciled');
    } else {
      const balChanged = BAL_FIELDS.some((f) => (before[f] ?? null) !== (t[f] ?? null));
      if (balChanged && (txReconciled(ctx, before) || txReconciled(ctx, t))) fail('RECONCILED', 'transaction is reconciled');
    }
    for (const g of hooks.txGuard) g(ctx, before, t);
  },
  checkDelete(ctx, t) {
    assertOpenDate(ctx, t.date);
    if (txReconciled(ctx, t)) fail('RECONCILED', 'transaction is reconciled');
    for (const g of hooks.txGuard) g(ctx, t, null);
  },
  visible: (ctx, t) => accountVisible(ctx, t.accountId) || (!!t.toAccountId && accountVisible(ctx, t.toAccountId)),
  canModify: (ctx, t) => accountVisible(ctx, t.accountId) && (!t.toAccountId || accountVisible(ctx, t.toAccountId)),
});

// ---------------- budget ----------------
export function budgetId(month: string, categoryId: string): string {
  return `${month}:${categoryId}`;
}

defineEntity({
  type: 'budget',
  syncable: true,
  customId: true,
  fields: ['month', 'categoryId', 'limit', 'rollover'],
  immutable: ['month', 'categoryId'],
  normalize(_ctx, o) {
    if (!isMonth(o.month)) validation('month must be YYYY-MM');
    if (typeof o.categoryId !== 'string' || !o.categoryId) validation('categoryId required');
    if (!isInt(o.limit) || o.limit <= 0) validation('limit must be positive integer');
    const rollover = o.rollover === undefined ? false : o.rollover;
    if (typeof rollover !== 'boolean') validation('rollover must be boolean');
    return { month: o.month, categoryId: o.categoryId, limit: o.limit, rollover };
  },
  validate(ctx, b, _before, id) {
    if (id !== budgetId(b.month, b.categoryId)) validation('budget id must be <month>:<categoryId>');
    const c = getLive(ctx.hid, 'category', b.categoryId);
    if (!c) fail('NOT_FOUND', 'category not found');
    if (c.kind !== 'expense') validation('budget category must be expense');
    if (isClosedMonth(ctx, b.month)) fail('PERIOD_CLOSED', 'period is closed');
  },
  checkDelete(ctx, b) {
    if (isClosedMonth(ctx, b.month)) fail('PERIOD_CLOSED', 'period is closed');
  },
});

// ---------------- recurring ----------------
defineEntity({
  type: 'recurring',
  syncable: true,
  fields: ['template', 'startDate', 'frequency', 'interval', 'endDate'],
  normalize(_ctx, o) {
    if (!isObj(o.template)) validation('template required');
    const t = normalizeTxShape(o.template, true);
    if (o.template.tags !== undefined) t.tags = normalizeTags(o.template.tags);
    if (!isDate(o.startDate)) validation('startDate must be a date');
    if (!['daily', 'weekly', 'monthly'].includes(o.frequency)) validation('frequency invalid');
    const interval = o.interval === undefined ? 1 : o.interval;
    if (!isInt(interval) || interval < 1 || interval > 365) validation('interval must be 1-365');
    const endDate = o.endDate === undefined ? null : o.endDate;
    if (endDate !== null && (!isDate(endDate) || endDate < o.startDate)) validation('endDate invalid');
    return { template: t, startDate: o.startDate, frequency: o.frequency, interval, endDate };
  },
  validate(ctx, r) {
    validateTxRefs(ctx, r.template);
  },
  createLimit(ctx) {
    hooks.checkLimit(ctx, 'recurring', countLive(ctx.hid, 'recurring'));
  },
  visible: (ctx, r) => accountVisible(ctx, r.template.accountId) && (!r.template.toAccountId || accountVisible(ctx, r.template.toAccountId)),
});

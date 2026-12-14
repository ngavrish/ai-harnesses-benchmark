// PAYABLES.md — vendors, bills, approval policy, bill actions.
import { route } from '../core/http.js';
import { get, registerSchema, run } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { isDate } from '../core/dates.js';
import { convert } from '../core/money.js';
import { nowIso } from '../core/clock.js';
import { requireOwner, requireWriter, type Ctx } from '../core/ctx.js';
import { isInt, isObj, nameKey } from '../core/util.js';
import { commit, getLive, listLive } from '../store/store.js';
import { defineEntity, hooks } from '../domain/registry.js';
import { createEntity, getVisible, outputOf } from '../domain/ops.js';
import { liveAccount } from '../domain/core.js';
import { RateTable } from '../domain/rates.js';
import { crud } from './crud.js';
import { hctx, todayOf } from './households.js';
import { householdDeleters } from './hooks.js';

registerSchema(`CREATE TABLE IF NOT EXISTS approval_policy (hid TEXT PRIMARY KEY, rules TEXT);`);

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---------------- IBAN ----------------
export function ibanValid(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const re = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of re) {
    const v = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const dch of v) rem = (rem * 10 + Number(dch)) % 97;
  }
  return rem === 1;
}

// ---------------- vendor ----------------
defineEntity({
  type: 'vendor',
  syncable: true,
  fields: ['name', 'country', 'iban', 'defaultCategoryId'],
  normalize(_ctx, o) {
    if (typeof o.name !== 'string') validation('name must be a string');
    const name = o.name.trim();
    if (name.length < 1 || name.length > 100) validation('name must be 1-100 characters');
    if (typeof o.country !== 'string' || !/^[A-Z]{2}$/.test(o.country)) validation('country must be ISO 3166 alpha-2');
    let iban: string | null = null;
    if (o.iban !== undefined && o.iban !== null) {
      if (typeof o.iban !== 'string') validation('iban must be a string');
      const norm = o.iban.replace(/\s+/g, '').toUpperCase();
      if (!ibanValid(norm)) validation('iban invalid');
      iban = norm;
    }
    const dc = o.defaultCategoryId ?? null;
    if (dc !== null && (typeof dc !== 'string' || !dc)) validation('defaultCategoryId must be a string id');
    return { name, country: o.country, iban, defaultCategoryId: dc };
  },
  validate(ctx, v, _before, id) {
    if (v.defaultCategoryId) {
      const c = getLive(ctx.hid, 'category', v.defaultCategoryId);
      if (!c) fail('NOT_FOUND', 'category not found');
      if (c.kind !== 'expense') validation('defaultCategoryId must be an expense category');
    }
    const key = nameKey(v.name);
    for (const x of listLive(ctx.hid, 'vendor')) if (x.id !== id && nameKey(x.name) === key) fail('DUPLICATE_NAME', 'vendor name taken');
  },
  checkDelete(ctx, v) {
    if (listLive(ctx.hid, 'bill').some((b) => b.vendorId === v.id)) fail('IN_USE', 'vendor has bills');
  },
});

route('GET', '/api/households/:hid/vendors', (req) => {
  const ctx = hctx(req);
  return [...listLive(ctx.hid, 'vendor')].sort((a, b) => cmpStr(a.name.toLowerCase(), b.name.toLowerCase()) || cmpStr(a.id, b.id));
});
crud('/api/households/:hid/vendors', 'vendor');

// ---------------- bill ----------------
const BILL_SERVER = ['status', 'requiredApprovals', 'approvals', 'submittedBy', 'createdBy', 'transactionId', 'rejectReason'];

defineEntity({
  type: 'bill',
  syncable: true,
  fields: ['vendorId', 'accountId', 'entityId', 'number', 'issueDate', 'dueDate', 'amount', 'categoryId'],
  serverFields: BILL_SERVER,
  normalize(ctx, o, before) {
    if (typeof o.vendorId !== 'string' || !o.vendorId) validation('vendorId required');
    if (typeof o.accountId !== 'string' || !o.accountId) validation('accountId required');
    const entityId = o.entityId ?? null;
    if (entityId !== null && (typeof entityId !== 'string' || !entityId)) validation('entityId must be a string id');
    if (typeof o.number !== 'string') validation('number must be a string');
    const number = o.number.trim();
    if (number.length < 1 || number.length > 50) validation('number must be 1-50 characters');
    if (!isDate(o.issueDate)) validation('issueDate must be a date');
    if (!isDate(o.dueDate) || o.dueDate < o.issueDate) validation('dueDate must be a date >= issueDate');
    if (!isInt(o.amount) || o.amount <= 0) validation('amount must be a positive integer');
    const categoryId = o.categoryId ?? null;
    if (categoryId !== null && (typeof categoryId !== 'string' || !categoryId)) validation('categoryId must be a string id');
    return {
      vendorId: o.vendorId,
      accountId: o.accountId,
      entityId,
      number,
      issueDate: o.issueDate,
      dueDate: o.dueDate,
      amount: o.amount,
      categoryId,
      status: before ? before.status : 'draft',
      requiredApprovals: before ? before.requiredApprovals : 0,
      approvals: before ? before.approvals : [],
      submittedBy: before ? before.submittedBy : null,
      createdBy: before ? before.createdBy : ctx.userId,
      transactionId: before ? before.transactionId : null,
      rejectReason: before ? before.rejectReason : null,
    };
  },
  validate(ctx, b, before, id) {
    if (before && before.status !== 'draft') fail('BILL_LOCKED', 'bill is locked');
    const v = getLive(ctx.hid, 'vendor', b.vendorId);
    if (!v) fail('NOT_FOUND', 'vendor not found');
    liveAccount(ctx, b.accountId);
    if (b.entityId && !getLive(ctx.hid, 'entity', b.entityId)) fail('NOT_FOUND', 'entity not found');
    if (b.categoryId === null) b.categoryId = v.defaultCategoryId ?? null;
    if (b.categoryId === null) validation('categoryId required');
    const c = getLive(ctx.hid, 'category', b.categoryId);
    if (!c) fail('NOT_FOUND', 'category not found');
    if (c.kind !== 'expense') validation('categoryId must be an expense category');
    for (const x of listLive(ctx.hid, 'bill')) if (x.id !== id && x.vendorId === b.vendorId && x.number === b.number) fail('DUPLICATE', 'bill number exists for vendor');
  },
  checkDelete(_ctx, b) {
    if (!['draft', 'rejected', 'canceled'].includes(b.status)) fail('BILL_LOCKED', 'bill cannot be deleted in this status');
  },
});

route('GET', '/api/households/:hid/bills', (req) => {
  const ctx = hctx(req);
  const status = req.query.get('status');
  const overdue = req.query.get('overdue') === 'true';
  const today = todayOf(ctx);
  const list = listLive(ctx.hid, 'bill').filter(
    (b) => (status === null || b.status === status) && (!overdue || ((b.status === 'pending' || b.status === 'approved') && b.dueDate < today)),
  );
  return [...list].sort((a, b) => cmpStr(a.dueDate, b.dueDate));
});
crud('/api/households/:hid/bills', 'bill');

// ---------------- approval policy ----------------
function policyOf(hid: string): Array<{ minAmount: number; approvals: number }> {
  const r = get<{ rules: string }>('SELECT rules FROM approval_policy WHERE hid = ?', hid);
  return r ? JSON.parse(r.rules) : [];
}

route('GET', '/api/households/:hid/approval-policy', (req) => {
  const ctx = hctx(req);
  return { rules: policyOf(ctx.hid) };
});

route('PUT', '/api/households/:hid/approval-policy', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b) || !Array.isArray(b.rules)) validation('rules must be an array');
  const seen = new Set<number>();
  const rules = b.rules.map((r: any) => {
    if (!isObj(r) || !isInt(r.minAmount) || r.minAmount < 0) validation('minAmount must be a non-negative integer');
    if (!isInt(r.approvals) || r.approvals < 1 || r.approvals > 5) validation('approvals must be 1-5');
    if (seen.has(r.minAmount)) validation('minAmount must be unique');
    seen.add(r.minAmount);
    return { minAmount: r.minAmount, approvals: r.approvals };
  });
  rules.sort((x: any, y: any) => x.minAmount - y.minAmount);
  run('INSERT INTO approval_policy (hid, rules) VALUES (?, ?) ON CONFLICT(hid) DO UPDATE SET rules = excluded.rules', ctx.hid, JSON.stringify(rules));
  return { rules };
});

householdDeleters.push((hid) => {
  run('DELETE FROM approval_policy WHERE hid = ?', hid);
});

// ---------------- actions ----------------
function strip(b: any): any {
  const { version: _v, ...rest } = b;
  return rest;
}

function requiredApprovals(ctx: Ctx, b: any): number {
  const acc = getLive(ctx.hid, 'account', b.accountId);
  const rates = RateTable.load(ctx.hid, ctx.h.base);
  const cur = acc?.currency ?? ctx.h.base;
  const rate = rates.get(cur, b.issueDate);
  if (rate === null) throw new ApiError('RATE_MISSING', 'exchange rate missing', { currency: cur, date: b.issueDate });
  const base = convert(b.amount, rate);
  let req = 0;
  for (const r of policyOf(ctx.hid)) if (r.minAmount <= base) req = r.approvals;
  return req;
}

function action(name: string, fn: (ctx: Ctx, b: any, body: any) => any): void {
  route('POST', `/api/households/:hid/bills/:id/${name}`, (req) => {
    const ctx = hctx(req);
    requireWriter(ctx);
    const b = getVisible(ctx, 'bill', req.params.id);
    const body = isObj(req.body) ? req.body : {};
    const after = fn(ctx, b, body);
    const stored = commit(ctx, 'bill', b.id, b, strip(after));
    return outputOf(ctx, 'bill', stored);
  });
}

function state(b: any, ...allowed: string[]): void {
  if (!allowed.includes(b.status)) fail('INVALID_STATE', `bill is ${b.status}`);
}

function notSelf(ctx: Ctx, b: any): void {
  if (ctx.userId === b.createdBy || ctx.userId === b.submittedBy) fail('SELF_APPROVAL', 'cannot approve own bill');
}

action('submit', (ctx, b) => {
  state(b, 'draft');
  const n = requiredApprovals(ctx, b);
  return { ...b, status: n === 0 ? 'approved' : 'pending', submittedBy: ctx.userId, requiredApprovals: n };
});

action('approve', (ctx, b) => {
  state(b, 'pending');
  notSelf(ctx, b);
  if (b.approvals.some((a: any) => a.userId === ctx.userId)) fail('ALREADY_APPROVED', 'already approved');
  const approvals = [...b.approvals, { userId: ctx.userId, at: nowIso() }];
  return { ...b, approvals, status: approvals.length >= b.requiredApprovals ? 'approved' : 'pending' };
});

action('reject', (ctx, b, body) => {
  if (typeof body.reason !== 'string' || body.reason.length < 1 || body.reason.length > 200) validation('reason must be 1-200 characters');
  state(b, 'pending');
  notSelf(ctx, b);
  return { ...b, status: 'rejected', rejectReason: body.reason };
});

action('cancel', (_ctx, b) => {
  state(b, 'draft', 'pending', 'approved');
  return { ...b, status: 'canceled' };
});

action('pay', (ctx, b, body) => {
  if (!isDate(body.date)) validation('date must be YYYY-MM-DD');
  state(b, 'approved');
  const v = getLive(ctx.hid, 'vendor', b.vendorId);
  const t = createEntity(
    ctx,
    'transaction',
    { type: 'expense', date: body.date, accountId: b.accountId, amount: b.amount, splits: [{ categoryId: b.categoryId, amount: b.amount }], payee: v?.name ?? '', note: `Bill ${b.number}` },
    { rules: 'never' },
  );
  return { ...b, status: 'paid', transactionId: t.id };
});

// paid bill transaction cannot be deleted / have amount, accountId or type changed
hooks.txGuard.push((ctx, before, after) => {
  if (!before) return;
  const bill = listLive(ctx.hid, 'bill').find((b) => b.status === 'paid' && b.transactionId === before.id);
  if (!bill) return;
  if (!after || after.amount !== before.amount || after.accountId !== before.accountId || after.type !== before.type) fail('IN_USE', 'transaction belongs to a paid bill');
});

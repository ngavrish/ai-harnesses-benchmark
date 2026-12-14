/**
 * PAYABLES.md — vendors, bills, approval policy and bill actions (submit/approve/reject/cancel/pay).
 */
import { db } from '../db.js';
import { route, ok, type Req } from '../http.js';
import { fail, invalid, notFound } from '../lib/errors.js';
import { isInt, isObj, reqDate, reqInt, reqName, reqStr, type Obj } from '../lib/validate.js';
import { convertMicro, rateMissing } from '../lib/money.js';
import { accountVisible, entityVisible, requireOwner, requireWriter, today, type Ctx } from '../context.js';
import { defineEntity, listEnt, loadEnt, writeEnt } from '../store.js';
import { createEnt, defOf, getVisible, listVisible, present } from '../crud.js';
import { restEntity } from '../routes/rest.js';
import { addGuard, addInUse, checkInUse } from '../hooks.js';
import { rateTable } from '../reports.js';
import { nowIso } from '../clock.js';
import { nameKey } from '../entities/account.js';

const IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;
const BILL_STATUSES = ['draft', 'pending', 'approved', 'paid', 'rejected', 'canceled'];
const BILL_SERVER_FIELDS = ['status', 'requiredApprovals', 'approvals', 'submittedBy', 'createdBy', 'transactionId', 'rejectReason'];

/** ISO 13616 mod-97 check of a normalized IBAN */
export function ibanValid(iban: string): boolean {
  if (!IBAN_RE.test(iban)) return false;
  const s = iban.slice(4) + iban.slice(0, 4);
  let rem = 0;
  for (const ch of s) {
    const v = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of v) rem = (rem * 10 + Number(digit)) % 97;
  }
  return rem === 1;
}

function optId(v: unknown, name: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !v) invalid(`${name} must be a string or null`);
  return v;
}

function reqId(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v) invalid(`${name} is required`);
  return v;
}

/** category must exist (NOT_FOUND) and be an expense category (VALIDATION) */
function checkExpenseCategory(ctx: Ctx, id: string): void {
  const c = loadEnt(ctx.hid, 'category', id);
  if (!c) notFound('category not found');
  if (c.kind !== 'expense') invalid('category must be an expense category');
}

function entityRef(ctx: Ctx, id: string | null): void {
  if (id !== null && (!loadEnt(ctx.hid, 'entity', id) || !entityVisible(ctx, id))) notFound('entity not found');
}

export const vendorDef = defineEntity({
  type: 'vendor',
  plural: 'vendors',
  snapshot: true,
  normalize(_ctx, input) {
    const name = reqName(input.name, 'name', 100);
    if (typeof input.country !== 'string' || !/^[A-Z]{2}$/.test(input.country)) invalid('country must match ^[A-Z]{2}$');
    let iban: string | null = null;
    if (input.iban !== undefined && input.iban !== null) {
      if (typeof input.iban !== 'string') invalid('iban must be a string or null');
      iban = input.iban.replace(/\s+/g, '').toUpperCase();
      if (!ibanValid(iban)) invalid('invalid IBAN');
    }
    return { name, country: input.country, iban, defaultCategoryId: optId(input.defaultCategoryId, 'defaultCategoryId') };
  },
  refs(ctx, next) {
    if (next.defaultCategoryId !== null) checkExpenseCategory(ctx, next.defaultCategoryId);
  },
  conflicts(ctx, prev, next) {
    const key = nameKey(next.name);
    for (const v of listEnt(ctx.hid, 'vendor')) {
      if (v.id !== prev?.id && nameKey(v.name) === key) fail('DUPLICATE_NAME', 'vendor name taken');
    }
  },
  canDelete(ctx, prev) {
    checkInUse(ctx, 'vendor', prev.id, prev);
  },
  sort(a, b) {
    const x = a.name.toLowerCase(), y = b.name.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  },
  remapIds(data, map) {
    return { ...data, defaultCategoryId: data.defaultCategoryId ? map(data.defaultCategoryId) : null };
  },
});

export const billDef = defineEntity({
  type: 'bill',
  plural: 'bills',
  snapshot: true,
  serverFields: BILL_SERVER_FIELDS,
  normalize(ctx, input, prev) {
    if (prev && prev.status !== 'draft') fail('BILL_LOCKED', 'bill can only be changed in draft');
    const vendorId = reqId(input.vendorId, 'vendorId');
    const accountId = reqId(input.accountId, 'accountId');
    const entityId = optId(input.entityId, 'entityId');
    const number = reqStr(input.number, 'number', 1, 50);
    const issueDate = reqDate(input.issueDate, 'issueDate');
    const dueDate = reqDate(input.dueDate, 'dueDate');
    if (dueDate < issueDate) invalid('dueDate must be >= issueDate');
    if (!isInt(input.amount) || input.amount <= 0) invalid('amount must be an integer > 0');
    let categoryId = optId(input.categoryId, 'categoryId');
    if (categoryId === null) {
      const vendor = loadEnt(ctx.hid, 'vendor', vendorId);
      if (vendor) {
        if (!vendor.defaultCategoryId) invalid('categoryId required (vendor has no default category)');
        categoryId = vendor.defaultCategoryId as string;
      }
    }
    const server: Obj = prev
      ? Object.fromEntries(BILL_SERVER_FIELDS.map((f) => [f, prev[f]]))
      : { status: 'draft', requiredApprovals: 0, approvals: [], submittedBy: null, createdBy: ctx.actor, transactionId: null, rejectReason: null };
    return { vendorId, accountId, entityId, number, issueDate, dueDate, amount: input.amount, categoryId, ...server };
  },
  refs(ctx, next) {
    const cat = next.categoryId ? loadEnt(ctx.hid, 'category', next.categoryId) : null;
    if (cat && cat.kind !== 'expense') invalid('category must be an expense category');
    if (!loadEnt(ctx.hid, 'vendor', next.vendorId)) notFound('vendor not found');
    if (!loadEnt(ctx.hid, 'account', next.accountId) || !accountVisible(ctx, next.accountId)) notFound('account not found');
    entityRef(ctx, next.entityId);
    if (!cat) notFound('category not found');
  },
  guard(_ctx, prev, next) {
    if (prev && next && prev.status !== 'draft') fail('BILL_LOCKED', 'bill can only be changed in draft');
    if (prev && !next && !['draft', 'rejected', 'canceled'].includes(prev.status)) fail('BILL_LOCKED', 'bill cannot be deleted in this status');
  },
  conflicts(ctx, prev, next) {
    for (const b of listEnt(ctx.hid, 'bill')) {
      if (b.id !== prev?.id && b.vendorId === next.vendorId && b.number === next.number) fail('DUPLICATE', 'bill number already used for this vendor');
    }
  },
  sort(a, b) {
    return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0;
  },
  remapIds(data, map) {
    return {
      ...data,
      vendorId: map(data.vendorId),
      accountId: map(data.accountId),
      entityId: data.entityId ? map(data.entityId) : null,
      categoryId: data.categoryId ? map(data.categoryId) : null,
      transactionId: data.transactionId ? map(data.transactionId) : null,
    };
  },
});

function billUsing(hid: string, field: string, id: string): boolean {
  return !!db().get(
    `SELECT 1 FROM ent WHERE hid = ? AND type = 'bill' AND deleted = 0 AND json_extract(data, '$.${field}') = ? LIMIT 1`,
    hid, id,
  );
}

addInUse('vendor', (ctx, id) => billUsing(ctx.hid, 'vendorId', id));
addInUse('account', (ctx, id) => billUsing(ctx.hid, 'accountId', id));
addInUse('entity', (ctx, id) => billUsing(ctx.hid, 'entityId', id));
addInUse('category', (ctx, id) =>
  billUsing(ctx.hid, 'categoryId', id) ||
  !!db().get(
    "SELECT 1 FROM ent WHERE hid = ? AND type = 'vendor' AND deleted = 0 AND json_extract(data, '$.defaultCategoryId') = ? LIMIT 1",
    ctx.hid, id,
  ),
);

/** transaction of a paid bill: no delete, no change of amount/accountId/type */
addGuard('transaction', (ctx, prev, next) => {
  if (!prev) return;
  const paid = db().get(
    `SELECT 1 FROM ent WHERE hid = ? AND type = 'bill' AND deleted = 0 AND json_extract(data, '$.status') = 'paid'
     AND json_extract(data, '$.transactionId') = ? LIMIT 1`,
    ctx.hid, prev.id,
  );
  if (!paid) return;
  if (!next || next.amount !== prev.amount || next.accountId !== prev.accountId || next.type !== prev.type) {
    fail('IN_USE', 'transaction belongs to a paid bill');
  }
});

// ---- approval policy

interface PolicyRule {
  minAmount: number;
  approvals: number;
}

function getPolicy(hid: string): { rules: PolicyRule[] } {
  const r = db().get<{ v: string }>("SELECT v FROM kv WHERE hid = ? AND k = 'approvalPolicy'", hid);
  return r ? JSON.parse(r.v) : { rules: [] };
}

function putPolicy(ctx: Ctx, body: unknown): { rules: PolicyRule[] } {
  requireOwner(ctx);
  if (!isObj(body) || !Array.isArray(body.rules)) invalid('rules must be an array');
  const seen = new Set<number>();
  const rules = body.rules.map((x: unknown) => {
    if (!isObj(x)) invalid('rule must be an object');
    const minAmount = reqInt(x.minAmount, 'minAmount', 0);
    const approvals = reqInt(x.approvals, 'approvals', 1, 5);
    if (seen.has(minAmount)) invalid('duplicate minAmount');
    seen.add(minAmount);
    return { minAmount, approvals };
  });
  rules.sort((a: PolicyRule, b: PolicyRule) => a.minAmount - b.minAmount);
  const policy = { rules };
  db().run(
    "INSERT INTO kv (hid, k, v) VALUES (?, 'approvalPolicy', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v",
    ctx.hid, JSON.stringify(policy),
  );
  return policy;
}

function requiredApprovals(ctx: Ctx, bill: Obj): number {
  const acc = loadEnt(ctx.hid, 'account', bill.accountId);
  if (!acc) notFound('account not found');
  const micro = rateTable(ctx).get(acc.currency, bill.issueDate);
  if (micro === null) rateMissing(acc.currency, bill.issueDate);
  const base = convertMicro(bill.amount, micro);
  let req = 0;
  for (const r of getPolicy(ctx.hid).rules) if (r.minAmount <= base) req = r.approvals;
  return req;
}

// ---- actions

function saveBill(ctx: Ctx, prev: Obj, changes: Obj): Obj {
  const w = writeEnt(ctx, 'bill', prev.id, { ...prev, ...changes });
  return w ? w.next! : prev;
}

function expectState(bill: Obj, states: string[]): void {
  if (!states.includes(bill.status)) fail('INVALID_STATE', `bill is ${bill.status}`);
}

function selfCheck(ctx: Ctx, bill: Obj): void {
  if (ctx.actor === bill.createdBy || ctx.actor === bill.submittedBy) fail('SELF_APPROVAL', 'creator or submitter cannot approve');
}

export function billAction(ctx: Ctx, id: string, action: string, body: unknown): Obj {
  requireWriter(ctx);
  const bill = getVisible(ctx, 'bill', id);
  const b: Obj = isObj(body) ? body : {};
  switch (action) {
    case 'submit': {
      expectState(bill, ['draft']);
      const req = requiredApprovals(ctx, bill);
      return saveBill(ctx, bill, { status: req === 0 ? 'approved' : 'pending', submittedBy: ctx.actor, requiredApprovals: req, approvals: [] });
    }
    case 'approve': {
      expectState(bill, ['pending']);
      selfCheck(ctx, bill);
      const approvals: Obj[] = bill.approvals ?? [];
      if (approvals.some((a) => a.userId === ctx.actor)) fail('ALREADY_APPROVED', 'already approved by this user');
      const next = [...approvals, { userId: ctx.actor, at: nowIso() }];
      return saveBill(ctx, bill, { approvals: next, status: next.length >= bill.requiredApprovals ? 'approved' : 'pending' });
    }
    case 'reject': {
      expectState(bill, ['pending']);
      selfCheck(ctx, bill);
      const reason = reqStr(b.reason, 'reason', 1, 200);
      return saveBill(ctx, bill, { status: 'rejected', rejectReason: reason });
    }
    case 'cancel':
      expectState(bill, ['draft', 'pending', 'approved']);
      return saveBill(ctx, bill, { status: 'canceled' });
    case 'pay': {
      expectState(bill, ['approved']);
      const date = reqDate(b.date, 'date');
      const vendor = loadEnt(ctx.hid, 'vendor', bill.vendorId);
      if (!vendor) notFound('vendor not found');
      ctx.scratch.set('noRules', true);
      const tx = createEnt(ctx, 'transaction', {
        type: 'expense',
        date,
        accountId: bill.accountId,
        amount: bill.amount,
        splits: [{ categoryId: bill.categoryId, amount: bill.amount }],
        payee: vendor.name,
        note: 'Bill ' + bill.number,
      });
      ctx.scratch.delete('noRules');
      return saveBill(ctx, bill, { status: 'paid', transactionId: tx.id });
    }
    default:
      notFound('no such route');
  }
}

function listBills(r: Req): Obj[] {
  const status = r.query.get('status');
  if (status !== null && !BILL_STATUSES.includes(status)) invalid('bad status');
  const overdue = r.query.get('overdue');
  if (overdue !== null && overdue !== 'true' && overdue !== 'false') invalid('overdue must be true or false');
  let items = listVisible(r.ctx, 'bill');
  if (status !== null) items = items.filter((b) => b.status === status);
  if (overdue === 'true') {
    const t = today(r.ctx);
    items = items.filter((b) => (b.status === 'pending' || b.status === 'approved') && b.dueDate < t);
  }
  return items;
}

export function register(): void {
  const H = '/api/households/:hid';
  restEntity('vendor', 'vendors');
  restEntity('bill', 'bills', { listFn: listBills });
  route('GET', `${H}/approval-policy`, (r) => ok(getPolicy(r.ctx.hid)));
  route('PUT', `${H}/approval-policy`, (r) => ok(putPolicy(r.ctx, r.body)));
  for (const action of ['submit', 'approve', 'reject', 'cancel', 'pay']) {
    route('POST', `${H}/bills/:id/${action}`, (r) => ok(present(r.ctx, defOf('bill'), billAction(r.ctx, r.params.id, action, r.body))));
  }
}

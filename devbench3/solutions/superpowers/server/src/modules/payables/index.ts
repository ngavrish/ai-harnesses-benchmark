/** PAYABLES.md — vendors, bills, approval policy, bill actions (submit/approve/reject/cancel/pay). */
import { q, schemaHooks, hidTables } from '../../db.js';
import { ApiError, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import type { App } from '../../app.js';
import { bindCrud } from '../../core/rest.js';
import { isDate } from '../../core/dates.js';
import { convert } from '../../core/money.js';
import { RateBook, rateMissing } from '../../core/rates.js';
import { recordChange } from '../../core/mutate.js';
import { registerEntity, snapshotHooks, writeGuards, type EntityDef, type ReadCtx, type WriteCtx } from '../../core/registry.js';
import { createEntity, getEntity, getVisible, listEntities, listVisible, toRest } from '../../core/store.js';
import { isObj, reqIdStr, reqInt, reqName, requireObj } from '../../core/validate.js';
import { todayIn } from '../../clock.js';
import { parseIban } from '../../lib/iban.js';
import { entityDeleteChecks } from '../entities/index.js';
import { backupSections } from '../lifecycle/backup.js';
import { dumpObj } from '../lifecycle/sections.js';
import { addFoStatuses, cpLen, findEntity, snapshotEntities } from '../accounting/common.js';
import type { ServerModule } from '../index.js';

export type BillStatus = 'draft' | 'pending' | 'approved' | 'paid' | 'rejected' | 'canceled';
const STATUSES: BillStatus[] = ['draft', 'pending', 'approved', 'paid', 'rejected', 'canceled'];
const SERVER_FIELDS = ['status', 'requiredApprovals', 'approvals', 'submittedBy', 'createdBy', 'transactionId', 'rejectReason'];

// ---------------------------------------------------------------- vendor

function vendorFields(c: WriteCtx, d: Record<string, any>): any {
  const name = reqName(d.name, 'name', 1, 100);
  if (typeof d.country !== 'string' || !/^[A-Z]{2}$/.test(d.country)) throw validation('country must be ^[A-Z]{2}$');
  let iban: string | null = null;
  if (d.iban !== undefined && d.iban !== null) {
    if (typeof d.iban !== 'string') throw validation('iban must be a string or null');
    iban = parseIban(d.iban);
    if (iban === null) throw validation('invalid IBAN');
  }
  let defaultCategoryId: string | null = null;
  if (d.defaultCategoryId !== undefined && d.defaultCategoryId !== null) defaultCategoryId = reqIdStr(d.defaultCategoryId, 'defaultCategoryId');
  if (defaultCategoryId !== null) {
    const cat = getVisible(c, 'category', defaultCategoryId);
    if (!cat) throw notFound('category not found');
    if (cat.kind !== 'expense') throw validation('defaultCategoryId must be an expense category');
  }
  return { name, country: d.country, iban, defaultCategoryId };
}

const vendorDef: EntityDef = {
  type: 'vendor',
  syncable: true,
  mergeFields: ['name', 'country', 'iban', 'defaultCategoryId'],
  normalizeCreate: (c, d) => vendorFields(c, d),
  normalizeUpdate(c, cur, p) {
    return vendorFields(c, { ...cur, ...p });
  },
  checkUnique(c, obj, selfId) {
    const n = obj.name.toLowerCase();
    for (const v of listEntities(c.db, c.hid, 'vendor')) {
      if (v.id !== selfId && String(v.name).toLowerCase() === n) throw new ApiError('DUPLICATE_NAME', 'vendor name taken');
    }
  },
  checkDelete(c, cur) {
    if (listEntities(c.db, c.hid, 'bill').some((b) => b.vendorId === cur.id)) throw new ApiError('IN_USE', 'vendor has bills');
  },
};

// ---------------------------------------------------------------- bill

function billFields(c: WriteCtx, d: Record<string, any>, cur: any | null): any {
  const vendorId = reqIdStr(d.vendorId, 'vendorId');
  const accountId = reqIdStr(d.accountId, 'accountId');
  let entityId: string | null = null;
  if (d.entityId !== undefined && d.entityId !== null) entityId = reqIdStr(d.entityId, 'entityId');
  if (typeof d.number !== 'string' || cpLen(d.number) < 1 || cpLen(d.number) > 50) throw validation('number must be 1-50 characters');
  if (!isDate(d.issueDate)) throw validation('issueDate must be YYYY-MM-DD');
  if (!isDate(d.dueDate)) throw validation('dueDate must be YYYY-MM-DD');
  if (d.dueDate < d.issueDate) throw validation('dueDate must be >= issueDate');
  const amount = reqInt(d.amount, 'amount', 1);
  let categoryId: string | null = null;
  if (d.categoryId !== undefined && d.categoryId !== null) categoryId = reqIdStr(d.categoryId, 'categoryId');
  // references
  const vendor = getVisible(c, 'vendor', vendorId);
  if (!vendor) throw notFound('vendor not found');
  if (!getVisible(c, 'account', accountId)) throw notFound('account not found');
  if (entityId !== null && !findEntity(c, entityId)) throw notFound('entity not found');
  if (categoryId === null) categoryId = vendor.defaultCategoryId ?? null;
  if (categoryId === null) throw validation('categoryId required (vendor has no defaultCategoryId)');
  const cat = getVisible(c, 'category', categoryId);
  if (!cat) throw notFound('category not found');
  if (cat.kind !== 'expense') throw validation('categoryId must be an expense category');
  const src = cur ?? d;
  const status: BillStatus = STATUSES.includes(src.status) ? src.status : 'draft';
  return {
    vendorId,
    accountId,
    entityId,
    number: d.number,
    issueDate: d.issueDate,
    dueDate: d.dueDate,
    amount,
    categoryId,
    status,
    requiredApprovals: Number.isSafeInteger(src.requiredApprovals) ? src.requiredApprovals : 0,
    approvals: Array.isArray(src.approvals) ? src.approvals : [],
    submittedBy: typeof src.submittedBy === 'string' ? src.submittedBy : null,
    createdBy: typeof src.createdBy === 'string' ? src.createdBy : cur ? null : c.actor === 'system' ? null : c.actor,
    transactionId: typeof src.transactionId === 'string' ? src.transactionId : null,
    rejectReason: typeof src.rejectReason === 'string' ? src.rejectReason : null,
  };
}

const billDef: EntityDef = {
  type: 'bill',
  syncable: true,
  mergeFields: ['vendorId', 'accountId', 'entityId', 'number', 'issueDate', 'dueDate', 'amount', 'categoryId'],
  serverFields: SERVER_FIELDS,
  normalizeCreate: (c, d) => billFields(c, d, null),
  normalizeUpdate(c, cur, p) {
    if (cur.status !== 'draft') throw new ApiError('BILL_LOCKED', 'bill can only be changed in draft');
    const merged: Record<string, any> = { ...cur };
    for (const [k, v] of Object.entries(p)) if (!SERVER_FIELDS.includes(k)) merged[k] = v;
    if ('categoryId' in p && (p.categoryId === null || p.categoryId === undefined)) merged.categoryId = null;
    return billFields(c, merged, cur);
  },
  checkUnique(c, obj, selfId) {
    for (const b of listEntities(c.db, c.hid, 'bill')) {
      if (b.id !== selfId && b.vendorId === obj.vendorId && b.number === obj.number) throw new ApiError('DUPLICATE', 'bill number exists for vendor');
    }
  },
  checkDelete(_c, cur) {
    if (!['draft', 'rejected', 'canceled'].includes(cur.status)) throw new ApiError('BILL_LOCKED', `bill in status ${cur.status} cannot be deleted`);
  },
  keys: (b) => ({ k_date: b.dueDate, k_acc: b.accountId }),
  visible: (c, b) => !!getVisible(c, 'account', b.accountId),
};

// ---------------------------------------------------------------- approval policy

interface PolicyRule {
  minAmount: number;
  approvals: number;
}

function getPolicy(c: ReadCtx): PolicyRule[] {
  const r = q(c.db, 'SELECT rules FROM fo_approval_policy WHERE hid = ?').get(c.hid) as { rules: string } | undefined;
  return r ? (JSON.parse(r.rules) as PolicyRule[]) : [];
}

function parsePolicy(b: unknown): PolicyRule[] {
  const o = requireObj(b);
  if (!Array.isArray(o.rules)) throw validation('rules must be an array');
  const seen = new Set<number>();
  const out: PolicyRule[] = [];
  for (const r of o.rules) {
    if (!isObj(r)) throw validation('rule must be an object');
    const minAmount = reqInt(r.minAmount, 'minAmount', 0);
    const approvals = reqInt(r.approvals, 'approvals', 1, 5);
    if (seen.has(minAmount)) throw validation('duplicate minAmount');
    seen.add(minAmount);
    out.push({ minAmount, approvals });
  }
  return out.sort((a, b) => a.minAmount - b.minAmount);
}

function requiredApprovals(c: WriteCtx, bill: any): number {
  const rules = getPolicy(c);
  if (rules.length === 0) return 0;
  const acc = getEntity(c.db, c.hid, 'account', bill.accountId);
  const currency: string = acc?.currency ?? c.hh.base_currency;
  let base = bill.amount;
  if (currency !== c.hh.base_currency) {
    const rate = new RateBook(c.db, c.hid, c.hh.base_currency).rate(currency, bill.issueDate);
    if (rate === null) throw rateMissing(currency, bill.issueDate);
    base = convert(bill.amount, rate);
  }
  let req = 0;
  for (const r of rules) if (r.minAmount <= base) req = r.approvals;
  return req;
}

// ---------------------------------------------------------------- actions

function saveBill(c: WriteCtx, cur: any, changes: Record<string, unknown>): any {
  const next = { ...cur, ...changes, version: cur.version + 1 };
  for (const g of writeGuards) g(c, 'bill', cur, next);
  recordChange(c, 'bill', cur.id, 'update', cur, next);
  return next;
}

function loadBill(c: WriteCtx, id: string): any {
  const b = getVisible(c, 'bill', id);
  if (!b) throw notFound('bill not found');
  return b;
}

const invalidState = (s: string): ApiError => new ApiError('INVALID_STATE', `bill is ${s}`);

function billAction(c: WriteCtx, id: string, action: string, body: Record<string, any>): any {
  const b = loadBill(c, id);
  const me = c.actor;
  switch (action) {
    case 'submit': {
      if (b.status !== 'draft') throw invalidState(b.status);
      const req = requiredApprovals(c, b);
      return saveBill(c, b, { status: req === 0 ? 'approved' : 'pending', submittedBy: me, requiredApprovals: req });
    }
    case 'approve': {
      if (b.status !== 'pending') throw invalidState(b.status);
      if (me === b.createdBy || me === b.submittedBy) throw new ApiError('SELF_APPROVAL', 'creator or submitter cannot approve');
      if (b.approvals.some((a: any) => a.userId === me)) throw new ApiError('ALREADY_APPROVED', 'already approved');
      const approvals = [...b.approvals, { userId: me, at: c.now.toISOString() }];
      return saveBill(c, b, { approvals, status: approvals.length >= b.requiredApprovals ? 'approved' : 'pending' });
    }
    case 'reject': {
      const reason = body.reason;
      if (typeof reason !== 'string' || cpLen(reason) < 1 || cpLen(reason) > 200) throw validation('reason must be 1-200 characters');
      if (b.status !== 'pending') throw invalidState(b.status);
      if (me === b.createdBy || me === b.submittedBy) throw new ApiError('SELF_APPROVAL', 'creator or submitter cannot reject');
      return saveBill(c, b, { status: 'rejected', rejectReason: reason });
    }
    case 'cancel': {
      if (!['draft', 'pending', 'approved'].includes(b.status)) throw invalidState(b.status);
      return saveBill(c, b, { status: 'canceled' });
    }
    case 'pay': {
      if (!isDate(body.date)) throw validation('date must be YYYY-MM-DD');
      if (b.status !== 'approved') throw invalidState(b.status);
      const vendor = getEntity(c.db, c.hid, 'vendor', b.vendorId);
      const txn = createEntity(
        c,
        'transaction',
        {
          type: 'expense',
          date: body.date,
          accountId: b.accountId,
          amount: b.amount,
          splits: [{ categoryId: b.categoryId, amount: b.amount }],
          payee: vendor?.name ?? '',
          note: `Bill ${b.number}`,
        },
        { skipTransforms: true },
      );
      return saveBill(c, b, { status: 'paid', transactionId: txn.id });
    }
    default:
      throw notFound('route not found');
  }
}

function paidBillOf(c: WriteCtx, txnId: string): any | null {
  const row = q(c.db, `SELECT data FROM ent WHERE hid = ? AND type = 'bill' AND deleted = 0 AND instr(data, ?) > 0 LIMIT 1`).get(
    c.hid,
    `"transactionId":${JSON.stringify(txnId)}`,
  ) as { data: string } | undefined;
  if (!row) return null;
  const b = JSON.parse(row.data);
  return b.status === 'paid' && b.transactionId === txnId ? b : null;
}

// ---------------------------------------------------------------- backup

function restoreSimple(type: string, refs: (d: any, idMap: Map<string, string>) => void) {
  return (c: WriteCtx, items: unknown[], idMap: Map<string, string>): void => {
    for (const it of items) {
      if (!isObj(it) || typeof it.id !== 'string') throw validation(`bad ${type} in backup`);
      if (idMap.has(it.id)) throw validation(`duplicate id ${it.id} in backup`);
      const d: Record<string, any> = { ...it };
      const oldId = d.id;
      delete d.id;
      delete d.version;
      refs(d, idMap);
      const obj = createEntity(c, type, d, { trusted: true, skipTransforms: true });
      idMap.set(oldId, obj.id);
    }
  };
}

function mapRef(d: any, field: string, idMap: Map<string, string>, required: boolean): void {
  const v = d[field];
  if (v === null || v === undefined) {
    if (required) throw validation(`missing ${field} in backup`);
    return;
  }
  const n = idMap.get(v);
  if (!n) throw validation(`dangling ${field} in backup`);
  d[field] = n;
}

// ---------------------------------------------------------------- module

export const payablesModule: ServerModule = {
  name: 'payables',
  init() {
    addFoStatuses();
    schemaHooks.push('CREATE TABLE IF NOT EXISTS fo_approval_policy(hid TEXT PRIMARY KEY, rules TEXT NOT NULL)');
    hidTables.push('fo_approval_policy');
    registerEntity(vendorDef);
    registerEntity(billDef);
    writeGuards.push((c, type, before, after) => {
      if (type === 'transaction' && before) {
        const b = paidBillOf(c, before.id);
        if (b && (!after || after.amount !== before.amount || after.accountId !== before.accountId || after.type !== before.type)) {
          throw new ApiError('IN_USE', 'transaction belongs to a paid bill');
        }
      } else if (type === 'category' && before && !after) {
        if (listEntities(c.db, c.hid, 'vendor').some((v) => v.defaultCategoryId === before.id)) throw new ApiError('IN_USE', 'category used by vendor');
        if (listEntities(c.db, c.hid, 'bill').some((b) => b.categoryId === before.id)) throw new ApiError('IN_USE', 'category used by bill');
      } else if (type === 'account' && before && !after) {
        if (listEntities(c.db, c.hid, 'bill').some((b) => b.accountId === before.id)) throw new ApiError('IN_USE', 'account used by bill');
      }
    });
    snapshotHooks.push((c, seq, snap) => {
      const lc = (v: any) => String(v.obj.name).toLowerCase();
      snap.vendors = snapshotEntities(c, seq, 'vendor')
        .sort((a, b) => (lc(a) < lc(b) ? -1 : lc(a) > lc(b) ? 1 : a.ord - b.ord))
        .map((x) => x.obj);
      const accs = Array.isArray(snap.accounts) ? new Set(snap.accounts.map((a: any) => a.id)) : null;
      snap.bills = snapshotEntities(c, seq, 'bill')
        .filter((x) => !c.member || !accs || accs.has(x.obj.accountId))
        .sort((a, b) => (a.obj.dueDate < b.obj.dueDate ? -1 : a.obj.dueDate > b.obj.dueDate ? 1 : a.ord - b.ord))
        .map((x) => x.obj);
    });
    entityDeleteChecks.push((c, entityId) => {
      if (listEntities(c.db, c.hid, 'bill').some((b) => b.entityId === entityId)) throw new ApiError('IN_USE', 'entity has bills');
    });
    backupSections.push(
      {
        name: 'vendors',
        order: 500,
        dump: (c) => listEntities(c.db, c.hid, 'vendor').map(dumpObj),
        restore: restoreSimple('vendor', (d, m) => mapRef(d, 'defaultCategoryId', m, false)),
      },
      {
        name: 'bills',
        order: 510,
        dump: (c) => listEntities(c.db, c.hid, 'bill').map(dumpObj),
        restore: restoreSimple('bill', (d, m) => {
          mapRef(d, 'vendorId', m, true);
          mapRef(d, 'accountId', m, true);
          mapRef(d, 'categoryId', m, false);
          mapRef(d, 'entityId', m, false);
          mapRef(d, 'transactionId', m, false);
        }),
      },
    );
  },
  register(r: Router, _app: App) {
    const H = '/api/households/:hid';
    bindCrud(r, { type: 'vendor', path: `${H}/vendors`, list: false });
    r.get(`${H}/vendors`, (ctx: Ctx) => {
      const c = ctx.rc();
      const list = listVisible(c, 'vendor');
      const key = (v: any) => String(v.name).toLowerCase();
      return list
        .map((v, i) => ({ v, i }))
        .sort((a, b) => (key(a.v) < key(b.v) ? -1 : key(a.v) > key(b.v) ? 1 : a.i - b.i))
        .map((x) => toRest(c, 'vendor', x.v));
    });
    bindCrud(r, { type: 'bill', path: `${H}/bills`, list: false });
    r.get(`${H}/bills`, (ctx: Ctx) => {
      const c = ctx.rc();
      const { status, overdue } = ctx.query;
      if (status !== undefined && !STATUSES.includes(status as BillStatus)) throw validation('invalid status');
      if (overdue !== undefined && overdue !== 'true' && overdue !== 'false') throw validation('overdue must be true or false');
      const today = todayIn(c.hh.timezone, c.now);
      const list = listVisible(c, 'bill').filter(
        (b) =>
          (status === undefined || b.status === status) &&
          (overdue !== 'true' || ((b.status === 'pending' || b.status === 'approved') && b.dueDate < today)),
      );
      return list
        .map((b, i) => ({ b, i }))
        .sort((x, y) => (x.b.dueDate < y.b.dueDate ? -1 : x.b.dueDate > y.b.dueDate ? 1 : x.i - y.i))
        .map((x) => toRest(c, 'bill', x.b));
    });
    for (const action of ['submit', 'approve', 'reject', 'cancel', 'pay']) {
      r.post(
        `${H}/bills/:id/${action}`,
        (ctx: Ctx) => {
          const body = ctx.body === undefined ? {} : requireObj(ctx.body);
          const obj = ctx.write((c) => billAction(c, ctx.params.id, action, body));
          return toRest(ctx.rc(), 'bill', obj);
        },
        { minRole: 'editor' },
      );
    }
    r.get(`${H}/approval-policy`, (ctx: Ctx) => ({ rules: getPolicy(ctx.rc()) }));
    r.put(
      `${H}/approval-policy`,
      (ctx: Ctx) => {
        const rules = parsePolicy(ctx.body);
        ctx.write((c) => {
          q(c.db, 'INSERT INTO fo_approval_policy(hid, rules) VALUES (?, ?) ON CONFLICT(hid) DO UPDATE SET rules = excluded.rules').run(
            c.hid,
            JSON.stringify(rules),
          );
        });
        return { rules };
      },
      { minRole: 'owner' },
    );
  },
};

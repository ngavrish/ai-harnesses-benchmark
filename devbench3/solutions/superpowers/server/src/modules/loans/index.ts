/** LOANS.md (+ ASSETS.md §3 entityId/assetId, FORECAST.md accountId) — loan entity, schedule, balance at date. */
import type { App } from '../../app.js';
import { notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { isDate } from '../../core/dates.js';
import { networthHooks, registerEntity, type EntityDef, type WriteCtx } from '../../core/registry.js';
import { bindCrud } from '../../core/rest.js';
import { getEntity, getVisible, listEntities } from '../../core/store.js';
import { isObj, reqInt, reqName } from '../../core/validate.js';
import { loanBalanceAt, loanSchedule, type LoanScheduleResult } from '../../lib/loanSchedule.js';
import { restoreItems, stripVersion } from '../invest/index.js';
import { backupSections } from '../lifecycle/backup.js';

export interface Loan {
  id: string;
  name: string;
  principal: number;
  annualRate: string;
  termMonths: number;
  firstPaymentDate: string;
  extra: Array<{ date: string; amount: number }>;
  rateChanges: Array<{ date: string; annualRate: string }>;
  entityId: string | null;
  assetId: string | null;
  accountId: string | null;
  version: number;
}

const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;

function reqRate(v: unknown, field: string): string {
  if (typeof v !== 'string' || !RATE_RE.test(v)) throw validation(`${field} must match ^\\d{1,2}(\\.\\d{1,4})?$`);
  return v;
}

function optRef(v: unknown, field: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length === 0 || v.length > 200) throw validation(`${field} must be an id or null`);
  return v;
}

function stableByDate<T extends { date: string }>(a: T[]): T[] {
  return a
    .map((x, i) => ({ x, i }))
    .sort((p, q) => (p.x.date < q.x.date ? -1 : p.x.date > q.x.date ? 1 : p.i - q.i))
    .map((p) => p.x);
}

function normLoan(c: WriteCtx, d: Record<string, any>, cur: Loan | null): Omit<Loan, 'id' | 'version'> {
  const name = reqName(d.name, 'name');
  const principal = reqInt(d.principal, 'principal', 1);
  const annualRate = reqRate(d.annualRate, 'annualRate');
  const termMonths = reqInt(d.termMonths, 'termMonths', 1, 600);
  if (!isDate(d.firstPaymentDate)) throw validation('firstPaymentDate must be YYYY-MM-DD');
  const ex = d.extra === undefined || d.extra === null ? [] : d.extra;
  if (!Array.isArray(ex) || ex.length > 100) throw validation('extra must be an array of at most 100 items');
  const extra = ex.map((e: unknown) => {
    if (!isObj(e) || !isDate(e.date)) throw validation('extra item needs date');
    return { date: e.date, amount: reqInt(e.amount, 'extra.amount', 1) };
  });
  const rc = d.rateChanges === undefined || d.rateChanges === null ? [] : d.rateChanges;
  if (!Array.isArray(rc) || rc.length > 50) throw validation('rateChanges must be an array of at most 50 items');
  const seen = new Set<string>();
  const rateChanges = rc.map((e: unknown) => {
    if (!isObj(e) || !isDate(e.date)) throw validation('rateChanges item needs date');
    if (seen.has(e.date)) throw validation('rateChanges dates must be distinct');
    seen.add(e.date);
    return { date: e.date, annualRate: reqRate(e.annualRate, 'rateChanges.annualRate') };
  });
  const entityId = optRef(d.entityId, 'entityId');
  const assetId = optRef(d.assetId, 'assetId');
  const accountId = optRef(d.accountId, 'accountId');
  if (entityId !== null && entityId !== cur?.entityId && !getEntity(c.db, c.hid, 'entity', entityId)) throw notFound('entity not found');
  if (assetId !== null && assetId !== cur?.assetId && !getEntity(c.db, c.hid, 'asset', assetId)) throw notFound('asset not found');
  if (accountId !== null && accountId !== cur?.accountId && !getVisible(c, 'account', accountId)) throw notFound('account not found');
  return {
    name,
    principal,
    annualRate,
    termMonths,
    firstPaymentDate: d.firstPaymentDate,
    extra: stableByDate(extra),
    rateChanges: stableByDate(rateChanges),
    entityId,
    assetId,
    accountId,
  };
}

export const loanDef: EntityDef<Loan> = {
  type: 'loan',
  syncable: true,
  mergeFields: ['name', 'principal', 'annualRate', 'termMonths', 'firstPaymentDate', 'extra', 'rateChanges', 'entityId', 'assetId', 'accountId'],
  normalizeCreate(c, d) {
    return normLoan(c, d, null) as Loan;
  },
  normalizeUpdate(c, cur, p) {
    const merged: Record<string, any> = { ...cur };
    for (const [k, v] of Object.entries(p)) if (k in merged) merged[k] = v;
    return normLoan(c, merged, cur) as Loan;
  },
  keys(l) {
    return { k_acc: l.accountId, k_acc2: l.entityId, k_text: l.assetId };
  },
};

const scheduleCache = new Map<string, { key: string; s: LoanScheduleResult }>();

/** Memoized schedule (keyed by loan id + version). */
export function scheduleOf(l: Loan): LoanScheduleResult {
  const key = `${l.version}|${l.principal}|${l.annualRate}|${l.termMonths}|${l.firstPaymentDate}|${JSON.stringify(l.extra)}|${JSON.stringify(l.rateChanges)}`;
  const hit = scheduleCache.get(l.id);
  if (hit && hit.key === key) return hit.s;
  const s = loanSchedule(l);
  if (scheduleCache.size > 5000) scheduleCache.clear();
  scheduleCache.set(l.id, { key, s });
  return s;
}

export function loanBalance(l: Loan, date: string): number {
  return loanBalanceAt(l, date, scheduleOf(l));
}

export function initLoans(): void {
  registerEntity(loanDef);
  networthHooks.push((c, ends) => {
    const loans = listEntities(c.db, c.hid, 'loan') as Loan[];
    return ends.map((d) => -loans.reduce((s, l) => s + loanBalance(l, d), 0));
  });
  backupSections.push({
    name: 'loans',
    order: 110,
    dump: (c) => listEntities(c.db, c.hid, 'loan').map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'loan', items, idMap, ['entityId', 'assetId', 'accountId']),
  });
}

export function registerLoans(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  bindCrud(r, { type: 'loan', path: `${H}/loans` });
  r.get(`${H}/loans/:id/schedule`, (ctx: Ctx) => {
    const c = ctx.rc();
    const l = getVisible(c, 'loan', ctx.params.id);
    if (!l) throw notFound('loan not found');
    return scheduleOf(l);
  });
}

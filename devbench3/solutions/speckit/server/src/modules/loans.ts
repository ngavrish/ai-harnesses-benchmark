// LOANS.md (+ ASSETS.md §3, FORECAST.md) — loans and exact amortization schedules.
import { route } from '../core/http.js';
import { fail, validation } from '../core/errors.js';
import { addMonthsClamp, isDate } from '../core/dates.js';
import { Rat } from '../core/money.js';
import { isInt } from '../core/util.js';
import { getLive, listLive } from '../store/store.js';
import { defineEntity } from '../domain/registry.js';
import { getVisible } from '../domain/ops.js';
import { liveAccount } from '../domain/core.js';
import { crud } from './crud.js';
import { hctx } from './households.js';
import { networthRateExtras } from './hooks.js';

const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;

function nullableRef(o: any, k: string): string | null {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !v) validation(`${k} must be a string id`);
  return v;
}

function sortStable<T>(list: T[], key: (x: T) => string): T[] {
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => (key(a.x) < key(b.x) ? -1 : key(a.x) > key(b.x) ? 1 : a.i - b.i))
    .map((e) => e.x);
}

defineEntity({
  type: 'loan',
  syncable: true,
  fields: ['name', 'principal', 'annualRate', 'termMonths', 'firstPaymentDate', 'extra', 'rateChanges', 'entityId', 'assetId', 'accountId'],
  normalize(_ctx, o) {
    if (typeof o.name !== 'string') validation('name must be a string');
    const name = o.name.trim();
    if (name.length < 1 || name.length > 50) validation('name must be 1-50 characters');
    if (!isInt(o.principal) || o.principal <= 0) validation('principal must be a positive integer');
    if (typeof o.annualRate !== 'string' || !RATE_RE.test(o.annualRate)) validation('annualRate invalid');
    if (!isInt(o.termMonths) || o.termMonths < 1 || o.termMonths > 600) validation('termMonths must be 1-600');
    if (!isDate(o.firstPaymentDate)) validation('firstPaymentDate must be a date');
    const extraIn = o.extra === undefined || o.extra === null ? [] : o.extra;
    if (!Array.isArray(extraIn) || extraIn.length > 100) validation('extra must be an array of up to 100 items');
    const extra = extraIn.map((e: any) => {
      if (!e || typeof e !== 'object' || !isDate(e.date) || !isInt(e.amount) || e.amount <= 0) validation('extra item invalid');
      return { date: e.date, amount: e.amount };
    });
    const rcIn = o.rateChanges === undefined || o.rateChanges === null ? [] : o.rateChanges;
    if (!Array.isArray(rcIn) || rcIn.length > 50) validation('rateChanges must be an array of up to 50 items');
    const seen = new Set<string>();
    const rateChanges = rcIn.map((e: any) => {
      if (!e || typeof e !== 'object' || !isDate(e.date) || typeof e.annualRate !== 'string' || !RATE_RE.test(e.annualRate)) validation('rateChanges item invalid');
      if (seen.has(e.date)) validation('rateChanges dates must be distinct');
      seen.add(e.date);
      return { date: e.date, annualRate: e.annualRate };
    });
    return {
      name,
      principal: o.principal,
      annualRate: o.annualRate,
      termMonths: o.termMonths,
      firstPaymentDate: o.firstPaymentDate,
      extra: sortStable(extra, (e: any) => e.date),
      rateChanges: sortStable(rateChanges, (e: any) => e.date),
      entityId: nullableRef(o, 'entityId'),
      assetId: nullableRef(o, 'assetId'),
      accountId: nullableRef(o, 'accountId'),
    };
  },
  validate(ctx, l) {
    if (l.entityId && !getLive(ctx.hid, 'entity', l.entityId)) fail('NOT_FOUND', 'entity not found');
    if (l.assetId && !getLive(ctx.hid, 'asset', l.assetId)) fail('NOT_FOUND', 'asset not found');
    if (l.accountId) liveAccount(ctx, l.accountId);
  },
});

crud('/api/households/:hid/loans', 'loan');

// ---------------- schedule ----------------
export interface ScheduleRow { n: number; date: string; payment: number; interest: number; principal: number; extra: number; balance: number }
export interface Schedule { payment: number; rows: ScheduleRow[]; totalInterest: number; totalPaid: number; payoffDate: string | null }

function monthlyRate(annual: string): Rat {
  return Rat.parse(annual).div(1200);
}

function annuity(B: bigint, r: Rat, m: number): bigint {
  if (r.isZero()) return new Rat(B, BigInt(m)).roundHalfUp();
  const g = r.add(1).pow(m);
  return new Rat(B).mul(r).mul(g).div(g.sub(1)).roundHalfUp();
}

const schedCache = new WeakMap<object, Schedule>();

export function loanSchedule(loan: any): Schedule {
  const cached = schedCache.get(loan);
  if (cached) return cached;
  const term: number = loan.termMonths;
  let r = monthlyRate(loan.annualRate);
  let B = BigInt(loan.principal);
  let A = annuity(B, r, term);
  const payment = Number(A);
  const rows: ScheduleRow[] = [];
  let prev: string | null = null;
  const startDay = Number(loan.firstPaymentDate.slice(8, 10));
  for (let k = 1; k <= term; k++) {
    const d = addMonthsClamp(loan.firstPaymentDate, k - 1, startDay);
    const inWin = (x: string) => x <= d && (prev === null || x > prev);
    const changes = (loan.rateChanges ?? []).filter((c: any) => inWin(c.date));
    if (changes.length) {
      r = monthlyRate(changes[changes.length - 1].annualRate);
      A = annuity(B, r, term - k + 1);
    }
    const I = new Rat(B).mul(r).roundHalfUp();
    let pay: bigint, ex: bigint, bal: bigint;
    if (k === term) {
      pay = B + I;
      ex = 0n;
      bal = 0n;
    } else {
      pay = A < B + I ? A : B + I;
      const B1 = B + I - pay;
      let E = 0n;
      for (const e of loan.extra ?? []) if (inWin(e.date)) E += BigInt(e.amount);
      ex = E < B1 ? E : B1;
      bal = B1 - ex;
    }
    rows.push({ n: k, date: d, payment: Number(pay), interest: Number(I), principal: Number(pay - I), extra: Number(ex), balance: Number(bal) });
    B = bal;
    prev = d;
    if (bal === 0n) break;
  }
  const s: Schedule = {
    payment,
    rows,
    totalInterest: rows.reduce((a, x) => a + x.interest, 0),
    totalPaid: rows.reduce((a, x) => a + x.payment + x.extra, 0),
    payoffDate: rows.length ? rows[rows.length - 1].date : null,
  };
  schedCache.set(loan, s);
  return s;
}

/** outstanding balance on date D (ASSETS.md §3) */
export function loanBalanceOn(loan: any, date: string): number {
  const s = loanSchedule(loan);
  if (!s.rows.length || date < s.rows[0].date) return loan.principal;
  let b = loan.principal;
  for (const r of s.rows) {
    if (r.date > date) break;
    b = r.balance;
  }
  return b;
}

route('GET', '/api/households/:hid/loans/:id/schedule', (req) => {
  const ctx = hctx(req);
  const loan = getVisible(ctx, 'loan', req.params.id);
  return loanSchedule(loan);
});

// networth: − loan balances (loans are in base currency)
networthRateExtras.push((ctx, dates) => {
  const out = new Map<string, number>();
  const loans = listLive(ctx.hid, 'loan');
  for (const d of dates) {
    let v = 0;
    for (const l of loans) v -= loanBalanceOn(l, d);
    if (v) out.set(d, v);
  }
  return out;
});

/** LOANS.md — loans and exact amortization schedules. */
import { route, ok } from '../http.js';
import { invalid, notFound } from '../lib/errors.js';
import { Frac } from '../lib/frac.js';
import { addMonthsClamp, isInt, isObj, parseYmd, reqDate, reqName, type Obj } from '../lib/validate.js';
import { defineEntity, listEnt, loadEnt } from '../store.js';
import { getVisible } from '../crud.js';
import { restEntity } from '../routes/rest.js';
import { requireAccount } from '../entities/account.js';
import { addInUse, runGuards } from '../hooks.js';

const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;

function optRef(v: unknown, name: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') invalid(`${name} must be a string or null`);
  return v;
}

export const loanDef = defineEntity({
  type: 'loan',
  plural: 'loans',
  normalize(_ctx, input) {
    const name = reqName(input.name);
    if (!isInt(input.principal) || input.principal <= 0) invalid('principal must be an integer > 0');
    if (typeof input.annualRate !== 'string' || !RATE_RE.test(input.annualRate)) invalid('annualRate must match ^\\d{1,2}(\\.\\d{1,4})?$');
    if (!isInt(input.termMonths) || input.termMonths < 1 || input.termMonths > 600) invalid('termMonths must be 1..600');
    const firstPaymentDate = reqDate(input.firstPaymentDate, 'firstPaymentDate');
    const extraIn = input.extra === undefined || input.extra === null ? [] : input.extra;
    if (!Array.isArray(extraIn) || extraIn.length > 100) invalid('extra must be an array of at most 100');
    const extra = extraIn.map((e: unknown) => {
      if (!isObj(e)) invalid('extra item must be an object');
      const date = reqDate(e.date, 'extra.date');
      if (!isInt(e.amount) || e.amount <= 0) invalid('extra.amount must be an integer > 0');
      return { date, amount: e.amount };
    });
    extra.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const rcIn = input.rateChanges === undefined || input.rateChanges === null ? [] : input.rateChanges;
    if (!Array.isArray(rcIn) || rcIn.length > 50) invalid('rateChanges must be an array of at most 50');
    const seen = new Set<string>();
    const rateChanges = rcIn.map((e: unknown) => {
      if (!isObj(e)) invalid('rateChanges item must be an object');
      const date = reqDate(e.date, 'rateChanges.date');
      if (typeof e.annualRate !== 'string' || !RATE_RE.test(e.annualRate)) invalid('rateChanges.annualRate invalid');
      if (seen.has(date)) invalid('rateChanges dates must be distinct');
      seen.add(date);
      return { date, annualRate: e.annualRate };
    });
    rateChanges.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return {
      name,
      principal: input.principal,
      annualRate: input.annualRate,
      termMonths: input.termMonths,
      firstPaymentDate,
      extra,
      rateChanges,
      entityId: optRef(input.entityId, 'entityId'),
      assetId: optRef(input.assetId, 'assetId'),
      accountId: optRef(input.accountId, 'accountId'),
    };
  },
  refs(ctx, next) {
    if (next.entityId !== null && !loadEnt(ctx.hid, 'entity', next.entityId)) notFound('entity not found');
    if (next.assetId !== null && !loadEnt(ctx.hid, 'asset', next.assetId)) notFound('asset not found');
    if (next.accountId !== null) requireAccount(ctx, next.accountId);
  },
  guard(ctx, prev, next) {
    runGuards(ctx, 'loan', prev, next);
  },
  remapIds(data, map) {
    return {
      ...data,
      entityId: data.entityId ? map(data.entityId) : null,
      assetId: data.assetId ? map(data.assetId) : null,
      accountId: data.accountId ? map(data.accountId) : null,
    };
  },
});

export interface ScheduleRow {
  n: number;
  date: string;
  payment: number;
  interest: number;
  principal: number;
  extra: number;
  balance: number;
}

export interface Schedule {
  payment: number;
  rows: ScheduleRow[];
  totalInterest: number;
  totalPaid: number;
  payoffDate: string;
}

function monthlyRate(annual: string): Frac {
  return Frac.parse(annual).div(1200);
}

function annuity(b: bigint, r: Frac, m: number): bigint {
  if (r.isZero()) return new Frac(b, BigInt(m)).roundHalfUp();
  const p = r.add(1).pow(m);
  return Frac.of(b).mul(r).mul(p).div(p.sub(1)).roundHalfUp();
}

export function loanSchedule(loan: Obj): Schedule {
  const term = loan.termMonths as number;
  const first = loan.firstPaymentDate as string;
  const anchor = parseYmd(first)[2];
  let r = monthlyRate(loan.annualRate);
  let b = BigInt(loan.principal);
  const payment = annuity(b, r, term);
  let a = payment;
  const rows: ScheduleRow[] = [];
  let prevDate: string | null = null;
  let totalInterest = 0n, totalPaid = 0n;
  for (let k = 1; k <= term; k++) {
    const d = addMonthsClamp(first, k - 1, anchor);
    const inWindow = (x: string) => x <= d && (prevDate === null || x > prevDate);
    const rcs = (loan.rateChanges as Obj[]).filter((c) => inWindow(c.date));
    if (rcs.length) {
      r = monthlyRate(rcs[rcs.length - 1].annualRate);
      a = annuity(b, r, term - k + 1);
    }
    const i = Frac.of(b).mul(r).roundHalfUp();
    let pay: bigint, ex: bigint, bal: bigint;
    if (k === term) {
      pay = b + i;
      ex = 0n;
      bal = 0n;
    } else {
      pay = a < b + i ? a : b + i;
      const b1 = b + i - pay;
      const e = (loan.extra as Obj[]).filter((x) => inWindow(x.date)).reduce((s, x) => s + BigInt(x.amount), 0n);
      ex = e < b1 ? e : b1;
      bal = b1 - ex;
    }
    rows.push({ n: k, date: d, payment: Number(pay), interest: Number(i), principal: Number(pay - i), extra: Number(ex), balance: Number(bal) });
    totalInterest += i;
    totalPaid += pay + ex;
    b = bal;
    prevDate = d;
    if (bal === 0n) break;
  }
  return { payment: Number(payment), rows, totalInterest: Number(totalInterest), totalPaid: Number(totalPaid), payoffDate: rows[rows.length - 1].date };
}

/** ASSETS.md §3: outstanding balance at date D */
export function loanBalanceAt(loan: Obj, date: string, sched?: Schedule): number {
  const s = sched ?? loanSchedule(loan);
  if (date < s.rows[0].date) return loan.principal;
  let bal = loan.principal as number;
  for (const row of s.rows) {
    if (row.date > date) break;
    bal = row.balance;
  }
  return bal;
}

addInUse('account', (ctx, id) => listEnt(ctx.hid, 'loan').some((l) => l.accountId === id));
addInUse('asset', (ctx, id) => listEnt(ctx.hid, 'loan').some((l) => l.assetId === id));
addInUse('entity', (ctx, id) => listEnt(ctx.hid, 'loan').some((l) => l.entityId === id));

export function register(): void {
  restEntity('loan', 'loans');
  route('GET', '/api/households/:hid/loans/:id/schedule', (r) => ok(loanSchedule(getVisible(r.ctx, 'loan', r.params.id))));
}

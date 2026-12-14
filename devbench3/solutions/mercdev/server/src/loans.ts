import { Ctx, defineKind, getEnt, mustEnt } from './core.js';
import { route, H, hctx } from './http.js';
import { fail, v, isObj, isStr, isInt, isDate, reqStr, reqInt, reqDate, addMonthsClamp, Q } from './util.js';
import { restCrud } from './api.js';

const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;

function ref(ctx: Ctx, k: string, id: unknown, name: string): string | null {
  if (id === undefined || id === null) return null;
  if (!isStr(id)) v(`${name} must be a string`);
  if (!getEnt(ctx, k, id)) fail('NOT_FOUND', `${k} not found`);
  return id;
}

function validLoan(ctx: Ctx, d: any): any {
  if (!isObj(d)) v('body must be an object');
  const name = reqStr(d, 'name', 1, 50);
  const principal = reqInt(d, 'principal', 1);
  if (!isStr(d.annualRate) || !RATE_RE.test(d.annualRate)) v('annualRate invalid');
  const termMonths = reqInt(d, 'termMonths', 1, 600);
  const firstPaymentDate = reqDate(d, 'firstPaymentDate');
  const extra = d.extra ?? [];
  if (!Array.isArray(extra) || extra.length > 100) v('extra invalid');
  const ex = extra.map((e: any) => {
    if (!isObj(e) || !isDate(e.date) || !isInt(e.amount) || e.amount <= 0) v('extra item invalid');
    return { date: e.date, amount: e.amount };
  });
  ex.sort((a: any, b: any) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const rc = d.rateChanges ?? [];
  if (!Array.isArray(rc) || rc.length > 50) v('rateChanges invalid');
  const seen = new Set<string>();
  const rates = rc.map((e: any) => {
    if (!isObj(e) || !isDate(e.date) || !isStr(e.annualRate) || !RATE_RE.test(e.annualRate) || seen.has(e.date)) v('rateChanges item invalid');
    seen.add(e.date);
    return { date: e.date, annualRate: e.annualRate };
  });
  rates.sort((a: any, b: any) => (a.date < b.date ? -1 : 1));
  return {
    name, principal, annualRate: d.annualRate, termMonths, firstPaymentDate, extra: ex, rateChanges: rates,
    entityId: ref(ctx, 'entity', d.entityId, 'entityId'), assetId: ref(ctx, 'asset', d.assetId, 'assetId'), accountId: ref(ctx, 'account', d.accountId, 'accountId'),
  };
}

defineKind({
  name: 'loan',
  plural: 'loans',
  fields: ['name', 'principal', 'annualRate', 'termMonths', 'firstPaymentDate', 'extra', 'rateChanges', 'entityId', 'assetId', 'accountId'],
  create: (ctx, inp) => validLoan(ctx, inp),
  update: (ctx, cur, p) => ({ ...cur, ...validLoan(ctx, { ...cur, ...p }) }),
});
restCrud('loan', '/loans');

function annuity(B: bigint, r: Q, m: number): bigint {
  if (r.isZero()) return new Q(B, BigInt(m)).roundUp();
  const p = r.add(1).pow(m);
  return new Q(B).mul(r).mul(p).div(p.sub(1)).roundUp();
}

export interface Row { n: number; date: string; payment: number; interest: number; principal: number; extra: number; balance: number }
const cache = new Map<string, { payment: number; rows: Row[] }>();
export function schedule(loan: any): { payment: number; rows: Row[] } {
  const key = JSON.stringify([loan.principal, loan.annualRate, loan.termMonths, loan.firstPaymentDate, loan.extra, loan.rateChanges]);
  const c = cache.get(key);
  if (c) return c;
  const day = +loan.firstPaymentDate.slice(8, 10);
  let r = Q.dec(loan.annualRate).div(1200);
  let B = BigInt(loan.principal);
  const payment = annuity(B, r, loan.termMonths);
  let A = payment;
  const rows: Row[] = [];
  let prev: string | null = null;
  for (let k = 1; k <= loan.termMonths && B > 0n; k++) {
    const d = addMonthsClamp(loan.firstPaymentDate, k - 1, day);
    const inWin = (x: string) => x <= d && (prev === null || x > prev);
    const ch = loan.rateChanges.filter((x: any) => inWin(x.date));
    if (ch.length) {
      r = Q.dec(ch[ch.length - 1].annualRate).div(1200);
      A = annuity(B, r, loan.termMonths - k + 1);
    }
    const I = new Q(B).mul(r).roundUp();
    let pay: bigint, ex = 0n, bal: bigint;
    if (k === loan.termMonths) {
      pay = B + I;
      bal = 0n;
    } else {
      pay = A < B + I ? A : B + I;
      const B1 = B + I - pay;
      const E = loan.extra.filter((x: any) => inWin(x.date)).reduce((s: bigint, x: any) => s + BigInt(x.amount), 0n);
      ex = E < B1 ? E : B1;
      bal = B1 - ex;
    }
    rows.push({ n: k, date: d, payment: Number(pay), interest: Number(I), principal: Number(pay - I), extra: Number(ex), balance: Number(bal) });
    B = bal;
    prev = d;
  }
  const res = { payment: Number(payment), rows };
  if (cache.size > 500) cache.clear();
  cache.set(key, res);
  return res;
}

export function loanBalanceAt(loan: any, d: string): number {
  const s = schedule(loan);
  if (!s.rows.length || d < s.rows[0].date) return loan.principal;
  let bal = loan.principal;
  for (const row of s.rows) {
    if (row.date > d) break;
    bal = row.balance;
  }
  return bal;
}

route('GET', H + '/loans/:id/schedule', (r) => {
  const ctx = hctx(r);
  const loan = mustEnt(ctx, 'loan', r.params.id);
  const s = schedule(loan);
  return {
    payment: s.payment, rows: s.rows,
    totalInterest: s.rows.reduce((a, x) => a + x.interest, 0),
    totalPaid: s.rows.reduce((a, x) => a + x.payment + x.extra, 0),
    payoffDate: s.rows.length ? s.rows[s.rows.length - 1].date : null,
  };
});

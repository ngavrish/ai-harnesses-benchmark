/** CHANGE3.md — lessee lease arithmetic (ФСБУ 25/2018): PV, schedule with modifications, ROU carrying amount. Pure, exact. */
import { addMonthsClamped } from '../core/dates.js';
import { type Frac, ONE, add, div, frac, mul, parseDecimal, roundHalfAway } from './frac.js';

const R = (f: Frac): number => Number(roundHalfAway(f)) + 0;

/** `r` = annualRate / 1200. */
export function monthlyRate(annualRate: string): Frac {
  return div(parseDecimal(annualRate), frac(1200));
}

/** PV(P, r, m) = Σ_{i=1..m} P / (1 + r)^i (r = 0 → P·m). */
export function presentValue(p: number, r: Frac, m: number): Frac {
  if (r.n === 0n) return frac(BigInt(p) * BigInt(m));
  const a = add(ONE, r);
  const an = a.n ** BigInt(m);
  const ad = a.d ** BigInt(m);
  // (1 − a^−m) / r = (an − ad) / (an · r)
  return mul(frac(p), div(frac(an - ad, an), r));
}

export function initialLiability(payment: number, annualRate: string, n: number): number {
  return R(presentValue(payment, monthlyRate(annualRate), n));
}

/** d_k = startDate + k months (day clamped), k = 1…n. */
export function paymentDates(startDate: string, n: number): string[] {
  const out: string[] = [];
  for (let k = 1; k <= n; k++) out.push(addMonthsClamped(startDate, k));
  return out;
}

export interface LeaseModCalc {
  /** Index of the payment row the modification is dated at (1 ≤ j < n). */
  j: number;
  payment: number;
  annualRate: string;
  termMonths: number;
  /** L' (in V). */
  liability: number;
  /** Δ = L' − closing_j (in V). */
  difference: number;
  /** Δb = R(|Δ| × k(V→B, date)). */
  bookDifference: number;
}

export interface LeaseRow {
  n: number;
  date: string;
  opening: number;
  interest: number;
  payment: number;
  principal: number;
  closing: number;
  depreciation: number;
}

export interface LeaseTerms {
  startDate: string;
  termMonths: number;
  payment: number;
  annualRate: string;
  initialLiability: number;
}

/** Rows `from…n` of a segment: liability from `opening` at rate `r`, payment `p`; depreciation of `ca` over rows `from…n`. */
function segment(startDate: string, from: number, n: number, opening: number, r: Frac, p: number, ca: number): LeaseRow[] {
  const rows: LeaseRow[] = [];
  const m = n - from + 1;
  let open = opening;
  for (let k = from; k <= n; k++) {
    const interest = R(mul(frac(open), r));
    const due = open + interest;
    const payment = k === n ? due : Math.min(p, due);
    const i = k - from + 1;
    const depreciation = R(frac(BigInt(ca) * BigInt(i), m)) - R(frac(BigInt(ca) * BigInt(i - 1), m)) + 0;
    rows.push({ n: k, date: addMonthsClamped(startDate, k), opening: open, interest, payment, principal: payment - interest + 0, closing: due - payment + 0, depreciation });
    open = due - payment;
  }
  return rows;
}

/**
 * Effective schedule (CHANGE3 §2–3). Modifications apply in order: rows 1…j kept, rows j+1…termMonths recomputed from L', r',
 * payment; ROU carrying amount CA = rouCost + Σ earlier asset changes − Σ depreciation 1…j; change = +Δb (Δ > 0) or
 * −min(Δb, CA) (Δ < 0); remaining rows depreciate CA' linearly over m = termMonths − j.
 */
export function leasePlan(l: LeaseTerms, rouCost: number, mods: LeaseModCalc[]): {
  rows: LeaseRow[];
  assetChanges: number[];
  carryingAt(j: number): number;
} {
  let rows = segment(l.startDate, 1, l.termMonths, l.initialLiability, monthlyRate(l.annualRate), l.payment, rouCost);
  const assetChanges: number[] = [];
  let changes = 0;
  const depThrough = (j: number): number => rows.slice(0, j).reduce((s, r) => s + r.depreciation, 0);
  for (const md of mods) {
    const kept = rows.slice(0, md.j);
    const ca = rouCost + changes - depThrough(md.j);
    const change = md.difference > 0 ? md.bookDifference : md.difference < 0 ? -Math.min(md.bookDifference, ca) : 0;
    changes += change;
    assetChanges.push(change + 0);
    rows = [...kept, ...segment(l.startDate, md.j + 1, md.termMonths, md.liability, monthlyRate(md.annualRate), md.payment, ca + change)];
  }
  return { rows, assetChanges, carryingAt: (j: number) => rouCost + changes - depThrough(j) + 0 };
}

/** `GET …/liability?date=D` (CHANGE3 §2). */
export function liabilitySplit(rows: LeaseRow[], initial: number, startDate: string, d: string): { balance: number; shortTerm: number; longTerm: number } {
  let balance = d >= startDate ? initial : 0;
  for (const r of rows) if (r.date <= d) balance = r.closing;
  const until = addMonthsClamped(d, 12);
  let st = 0;
  for (const r of rows) if (r.date > d && r.date <= until) st += r.principal;
  const shortTerm = Math.min(st, balance);
  return { balance, shortTerm, longTerm: balance - shortTerm + 0 };
}


/** Loan amortization schedule (docs/LOANS.md §2) and balance at date (docs/ASSETS.md §3). Exact arithmetic. */
import { Rational, Q } from './rational.js';

export interface LoanInput {
  principal: number; // cents, > 0
  annualRate: string; // percent, e.g. "5.25"
  termMonths: number; // 1..600
  firstPaymentDate: string; // YYYY-MM-DD
  extra?: readonly { date: string; amount: number }[];
  rateChanges?: readonly { date: string; annualRate: string }[];
}

export interface LoanRow {
  n: number;
  date: string;
  payment: number;
  interest: number;
  principal: number;
  extra: number;
  balance: number;
}

export interface LoanScheduleResult {
  payment: number;
  rows: LoanRow[];
  totalInterest: number;
  totalPaid: number;
  payoffDate: string;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** `date` plus `months` months; day kept but clamped to the target month's length. */
export function addMonthsClamped(date: string, months: number): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const nd = Math.min(d, daysInMonth(ny, nm));
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

/** Annuity payment, rounded to cent half up. r = monthly rate. */
export function annuity(B: bigint, r: Rational, m: number): bigint {
  if (r.isZero()) return Q(B).div(m).roundHalfUp();
  const f = r.add(1).pow(m);
  return Q(B).mul(r).mul(f).div(f.sub(1)).roundHalfUp();
}

/** Monthly rate = annualRate / 1200. */
export function monthlyRate(annualRate: string): Rational {
  return Q(annualRate).div(1200);
}

export function loanSchedule(loan: LoanInput): LoanScheduleResult {
  const term = loan.termMonths;
  const extras = [...(loan.extra ?? [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const changes = [...(loan.rateChanges ?? [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  let B = BigInt(loan.principal);
  let r = monthlyRate(loan.annualRate);
  let A = annuity(B, r, term);
  const payment = A;
  const rows: LoanRow[] = [];
  let totalInterest = 0n;
  let totalPaid = 0n;
  let prev: string | null = null;

  for (let k = 1; k <= term; k++) {
    const d = addMonthsClamped(loan.firstPaymentDate, k - 1);
    const inWindow = (date: string) => date <= d && (prev === null || date > prev);

    let latest: { date: string; annualRate: string } | null = null;
    for (const c of changes) if (inWindow(c.date)) latest = c; // sorted → last one is latest
    if (latest) {
      r = monthlyRate(latest.annualRate);
      A = annuity(B, r, term - k + 1);
    }

    const I = Q(B).mul(r).roundHalfUp();
    let pay: bigint;
    let ex = 0n;
    let bal: bigint;
    if (k === term) {
      pay = B + I;
      bal = 0n;
    } else {
      pay = A < B + I ? A : B + I;
      const B1 = B + I - pay;
      let E = 0n;
      for (const e of extras) if (inWindow(e.date)) E += BigInt(e.amount);
      ex = E < B1 ? E : B1;
      bal = B1 - ex;
    }
    rows.push({
      n: k,
      date: d,
      payment: Number(pay),
      interest: Number(I),
      principal: Number(pay - I),
      extra: Number(ex),
      balance: Number(bal),
    });
    totalInterest += I;
    totalPaid += pay + ex;
    B = bal;
    prev = d;
    if (bal === 0n) break;
  }

  return {
    payment: Number(payment),
    rows,
    totalInterest: Number(totalInterest),
    totalPaid: Number(totalPaid),
    payoffDate: rows[rows.length - 1].date,
  };
}

/** Loan balance on date D: principal before first row, else balance of the last row with date ≤ D. */
export function loanBalanceAt(loan: LoanInput, date: string, schedule?: LoanScheduleResult): number {
  const s = schedule ?? loanSchedule(loan);
  let bal = loan.principal;
  for (const row of s.rows) {
    if (row.date > date) break;
    bal = row.balance;
  }
  return bal;
}

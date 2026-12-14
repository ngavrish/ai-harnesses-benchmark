/** CHANGE2.md — cross rates, conversion, currency balances, FX revaluation drafts. Pure, exact (Frac). */
import { LibError } from './errors.js';
import { type Frac, ONE, frac, mul, roundHalfAway } from './frac.js';

/** Rate lookup: micro-units of household base per 1 unit of `currency` on `date` (greatest date ≤ D); base → 1e6; null = missing. */
export type RateFn = (currency: string, date: string) => number | null;

/** `k(X→Y, D)` = rate(X, D) ÷ rate(Y, D); X = Y → 1 without lookup. Missing → RATE_MISSING {currency, date} (X checked first). */
export function crossRate(rate: RateFn, x: string, y: string, date: string): Frac {
  if (x === y) return ONE;
  const rx = rate(x, date);
  if (rx === null) throw new LibError('RATE_MISSING', `no rate for ${x} on ${date}`, { currency: x, date });
  const ry = rate(y, date);
  if (ry === null) throw new LibError('RATE_MISSING', `no rate for ${y} on ${date}`, { currency: y, date });
  return frac(rx, ry);
}

/** `R(amount × k)` — half away from zero. */
export function convertAmount(amount: number, k: Frac): number {
  return Number(roundHalfAway(mul(frac(amount), k))) + 0;
}

export interface FxLine {
  account: string;
  debit: number;
  credit: number;
  currency?: string;
  currencyAmount?: number;
}

export interface CurrencyBalance {
  account: string;
  currency: string;
  currencyBalance: number;
  bookBalance: number;
}

/**
 * `GET …/currency-balances?date=D`: currency subaccounts (`currencyOf`: code → currency) having lines dated ≤ D, by code.
 * currencyBalance = Σ ±currencyAmount (credit lines negative), bookBalance = Σ(debit − credit).
 */
export function currencyBalances(
  entries: Array<{ date: string; lines: FxLine[] }>, currencyOf: Map<string, string>, date: string,
): CurrencyBalance[] {
  const m = new Map<string, CurrencyBalance>();
  for (const e of entries) {
    if (e.date > date) continue;
    for (const l of e.lines) {
      const cur = currencyOf.get(l.account);
      if (cur === undefined) continue;
      const x = m.get(l.account) ?? { account: l.account, currency: cur, currencyBalance: 0, bookBalance: 0 };
      const ca = l.currencyAmount ?? 0;
      x.currencyBalance += l.debit > 0 ? ca : -ca;
      x.bookBalance += l.debit - l.credit;
      m.set(l.account, x);
    }
  }
  return [...m.values()].sort((p, q) => (p.account < q.account ? -1 : p.account > q.account ? 1 : 0))
    .map((x) => ({ ...x, currencyBalance: x.currencyBalance + 0, bookBalance: x.bookBalance + 0 }));
}

export interface RevaluedAccount extends CurrencyBalance {
  revalued: number;
  difference: number;
}

export interface RevaluationLine {
  account: string;
  debit: number;
  credit: number;
  label: string;
  partnerId: null;
  currency: string;
  currencyAmount: number;
}

export interface RevaluationDraft {
  date: string;
  journal: 'OD';
  label: string;
  pieceRef: string;
  lines: RevaluationLine[];
}

const isLeafCode = (fw: 'ru' | 'fr', code: string, all: string[]): boolean =>
  !all.some((c) => (fw === 'ru' ? c.startsWith(code + '.') : c.length > code.length && c.startsWith(code)));

/**
 * CHANGE2 §4 `POST …/fx-revaluation` (date already validated). Check order: fr date ≠ 31.12 → NOT_YEAR_END; rates
 * (accounts by code) → RATE_MISSING; non-leaf account in a future line → ACCOUNT_NOT_LEAF {account}; year of a created
 * entry closed (fr: also the extourne year) → YEAR_CLOSED. Returns account rows and drafts in creation order.
 */
export function revaluation(args: {
  fw: 'ru' | 'fr';
  date: string;
  bookCurrency: string;
  balances: CurrencyBalance[];
  rate: RateFn;
  chartCodes: string[];
  closedYears: number[];
}): { accounts: RevaluedAccount[]; drafts: RevaluationDraft[] } {
  const { fw, date, bookCurrency: bc } = args;
  if (fw === 'fr' && date.slice(5) !== '12-31') throw new LibError('NOT_YEAR_END', 'fr revaluation only on 31 December');
  const accounts: RevaluedAccount[] = args.balances.map((b) => {
    const revalued = convertAmount(b.currencyBalance, crossRate(args.rate, b.currency, bc, date));
    return { ...b, revalued, difference: revalued - b.bookBalance + 0 };
  });
  const pieceRef = `FX${date.replace(/-/g, '')}`;
  const label = fw === 'ru' ? 'Переоценка валютных статей' : 'Écarts de conversion';
  const line = (account: string, debit: number, credit: number, lbl: string, currency: string, ca: number): RevaluationLine =>
    ({ account, debit, credit, label: lbl, partnerId: null, currency, currencyAmount: ca });
  const own = (acc: string, amt: number, lbl: string): RevaluationLine => line(acc, amt, 0, lbl, bc, amt);
  const ownC = (acc: string, amt: number, lbl: string): RevaluationLine => line(acc, 0, amt, lbl, bc, amt);
  const lines: RevaluationLine[] = [];
  const pairs: RevaluationLine[][] = []; // non-512 pairs (fr) for the extourne
  let l476 = 0;
  for (const a of accounts) {
    const d = a.difference;
    if (d === 0) continue;
    const m = Math.abs(d);
    const accD = line(a.account, m, 0, label, a.currency, 0);
    const accC = line(a.account, 0, m, label, a.currency, 0);
    if (fw === 'ru') {
      lines.push(...(d > 0 ? [accD, ownC('91.01', m, label)] : [own('91.02', m, label), accC]));
    } else if (a.account.startsWith('512')) {
      lines.push(...(d > 0 ? [accD, ownC('766', m, label)] : [own('666', m, label), accC]));
    } else {
      const pair = d > 0 ? [accD, ownC('477', m, label)] : [own('476', m, label), accC];
      if (d < 0) l476 += m;
      lines.push(...pair);
      pairs.push(pair);
    }
  }
  if (lines.length === 0) return { accounts, drafts: [] };
  if (l476 > 0) lines.push(own('6865', l476, label), ownC('1515', l476, label));
  const drafts: RevaluationDraft[] = [{ date, journal: 'OD', label, pieceRef, lines }];
  if (pairs.length > 0) {
    const xl = 'Extourne écarts de conversion';
    const next = `${String(Number(date.slice(0, 4)) + 1).padStart(4, '0')}-01-01`;
    drafts.push({
      date: next, journal: 'OD', label: xl, pieceRef,
      lines: pairs.flat().map((l) => ({ ...l, label: xl, debit: l.credit, credit: l.debit })),
    });
  }
  for (const dr of drafts) {
    for (const l of dr.lines) {
      if (!isLeafCode(fw, l.account, args.chartCodes)) throw new LibError('ACCOUNT_NOT_LEAF', `account ${l.account} is not a leaf`, { account: l.account });
    }
  }
  for (const dr of drafts) {
    if (args.closedYears.includes(Number(dr.date.slice(0, 4)))) throw new LibError('YEAR_CLOSED', 'year is closed');
  }
  return { accounts, drafts };
}

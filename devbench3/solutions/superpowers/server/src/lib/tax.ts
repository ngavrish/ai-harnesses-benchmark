/** Tax calculators (docs/TAX.md): Russian NDFL, French IR and IFI. Exact rational arithmetic. */
import { Rational, Q } from './rational.js';
import { LibError } from './libError.js';

export { LibError };

// ---------------- validation helpers ----------------

function vfail(message: string): never {
  throw new LibError('VALIDATION', message);
}

function asObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) vfail('body must be an object');
  return body as Record<string, unknown>;
}

function nonNegInt(o: Record<string, unknown>, key: string): number {
  const v = o[key];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) vfail(`${key} must be an integer >= 0`);
  return v;
}

function bool(o: Record<string, unknown>, key: string): boolean {
  const v = o[key];
  if (typeof v !== 'boolean') vfail(`${key} must be a boolean`);
  return v;
}

function yearOf(o: Record<string, unknown>): number {
  const v = o.year;
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) vfail('year must be an integer');
  return v;
}

function checkYear(year: number, allowed: readonly number[]): void {
  if (!allowed.includes(year)) throw new LibError('UNSUPPORTED_YEAR', `year ${year} is not supported`, { year });
}

interface Bracket {
  upTo: number | null; // inclusive upper bound of bracket (null = infinity)
  rate: Rational; // fraction
}

/** Split base into bracket parts: returns [{bracket, amount}] for non-zero parts, amounts exact. */
function splitBrackets(base: Rational, brackets: readonly Bracket[]): { rate: Rational; amount: Rational }[] {
  const out: { rate: Rational; amount: Rational }[] = [];
  let lower = Q(0);
  for (const b of brackets) {
    const upper = b.upTo === null ? base : Rational.min(base, Q(b.upTo));
    if (upper.gt(lower)) out.push({ rate: b.rate, amount: upper.sub(lower) });
    if (b.upTo === null || base.lte(b.upTo)) break;
    lower = Q(b.upTo);
  }
  return out;
}

function applyBrackets(base: Rational, brackets: readonly Bracket[]): Rational {
  return splitBrackets(base, brackets).reduce((a, p) => a.add(p.amount.mul(p.rate)), Q(0));
}

const pct = (s: string) => Q(s).div(100);

// ---------------- NDFL ----------------

export interface NdflBase {
  base: number;
  tax: number;
  parts: { rate: number; amount: number }[];
}

export interface NdflResult {
  year: number;
  main: NdflBase;
  investment: NdflBase;
  total: number;
  basis: string[];
}

const RUB = 100; // kopecks per ruble
const NDFL_MAIN: Bracket[] = [
  { upTo: 2400000 * RUB, rate: pct('13') },
  { upTo: 5000000 * RUB, rate: pct('15') },
  { upTo: 20000000 * RUB, rate: pct('18') },
  { upTo: 50000000 * RUB, rate: pct('20') },
  { upTo: null, rate: pct('22') },
];
const NDFL_INVEST: Bracket[] = [
  { upTo: 2400000 * RUB, rate: pct('13') },
  { upTo: null, rate: pct('15') },
];
const NDFL_NONRES: Bracket[] = [{ upTo: null, rate: pct('30') }];

function ndflBase(base: number, brackets: readonly Bracket[]): NdflBase {
  const parts = splitBrackets(Q(base), brackets);
  const taxKop = parts.reduce((a, p) => a.add(p.amount.mul(p.rate)), Q(0));
  const taxRub = taxKop.div(RUB).roundHalfUp(); // НК РФ ст. 52 п. 6
  return {
    base,
    tax: Number(taxRub) * RUB,
    parts: parts.map((p) => ({ rate: p.rate.mul(100).toInt(), amount: p.amount.toInt() })),
  };
}

/** POST H/tax/ru/ndfl. Throws LibError VALIDATION | UNSUPPORTED_YEAR | UNSUPPORTED. */
export function ndfl(body: unknown): NdflResult {
  const o = asObject(body);
  const year = yearOf(o);
  const resident = bool(o, 'resident');
  const main = nonNegInt(o, 'main');
  const investment = nonNegInt(o, 'investment');
  checkYear(year, [2025, 2026]);
  if (!resident && investment !== 0) {
    throw new LibError('UNSUPPORTED', 'investment income of non-residents is not supported');
  }
  const m = ndflBase(main, resident ? NDFL_MAIN : NDFL_NONRES);
  const inv = ndflBase(investment, NDFL_INVEST);
  return {
    year,
    main: m,
    investment: inv,
    total: m.tax + inv.tax,
    basis: resident
      ? ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6']
      : ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'],
  };
}

// ---------------- France IR ----------------

export interface FrIrResult {
  year: number;
  income: number;
  parts: string;
  gross: number;
  decote: number;
  net: number;
  capApplied: boolean;
  basis: string[];
}

const IR_2025: Bracket[] = [
  { upTo: 11600, rate: Q(0) },
  { upTo: 29579, rate: pct('11') },
  { upTo: 84577, rate: pct('30') },
  { upTo: 181917, rate: pct('41') },
  { upTo: null, rate: pct('45') },
];
const QF_CAP_PER_HALF_PART = 1807;
const DECOTE_RATE = pct('45.25');

function irAmount(income: number, parts: Rational): Rational {
  return parts.mul(applyBrackets(Q(income).div(parts), IR_2025));
}

/** POST H/tax/fr/ir. Throws LibError VALIDATION | UNSUPPORTED_YEAR. */
export function frIr(body: unknown): FrIrResult {
  const o = asObject(body);
  const year = yearOf(o);
  const income = nonNegInt(o, 'income');
  const situation = o.situation;
  if (situation !== 'single' && situation !== 'couple') vfail('situation must be "single" or "couple"');
  const partsStr = o.parts;
  if (typeof partsStr !== 'string' || !/^\d{1,3}(\.\d{1,6})?$/.test(partsStr)) vfail('parts must be a decimal string');
  const parts = Q(partsStr);
  const baseParts = situation === 'single' ? 1 : 2;
  if (parts.mul(2).den !== 1n || parts.lt(baseParts) || parts.gt(20)) {
    vfail(`parts must be a multiple of 0.5 between ${baseParts} and 20`);
  }
  checkYear(year, [2025]);

  const halfParts = parts.sub(baseParts).mul(2);
  const iParts = irAmount(income, parts);
  const iCapped = irAmount(income, Q(baseParts)).sub(halfParts.mul(QF_CAP_PER_HALF_PART));
  const capApplied = iCapped.gt(iParts);
  const brut = capApplied ? iCapped : iParts;
  const gross = brut.roundHalfUp();
  const F = situation === 'single' ? 897 : 1483;
  let decote = Rational.max(Q(0), Q(F).sub(DECOTE_RATE.mul(gross))).roundHalfUp();
  if (decote > gross) decote = gross;
  return {
    year,
    income,
    parts: partsStr,
    gross: Number(gross),
    decote: Number(decote),
    net: Number(gross - decote),
    capApplied,
    basis: ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'],
  };
}

// ---------------- France IFI ----------------

export interface FrIfiResult {
  year: number;
  netTaxable: number;
  gross: number;
  decote: number;
  tax: number;
  basis: string[];
}

const IFI_BAREME: Bracket[] = [
  { upTo: 800000, rate: Q(0) },
  { upTo: 1300000, rate: pct('0.5') },
  { upTo: 2570000, rate: pct('0.7') },
  { upTo: 5000000, rate: pct('1') },
  { upTo: 10000000, rate: pct('1.25') },
  { upTo: null, rate: pct('1.5') },
];

/** POST H/tax/fr/ifi. Throws LibError VALIDATION | UNSUPPORTED_YEAR. */
export function frIfi(body: unknown): FrIfiResult {
  const o = asObject(body);
  const year = yearOf(o);
  if (!Array.isArray(o.assets)) vfail('assets must be an array');
  let total = Q(0);
  let mainCount = 0;
  for (const a of o.assets as unknown[]) {
    const ao = asObject(a);
    const value = nonNegInt(ao, 'value');
    const main = bool(ao, 'mainResidence');
    if (main) mainCount++;
    total = total.add(main ? Q(value).mul('0.7') : Q(value));
  }
  if (mainCount > 1) vfail('at most one mainResidence');
  const debts = nonNegInt(o, 'debts');
  checkYear(year, [2026]);

  const netTaxableBig = total.sub(debts).floor();
  const netTaxable = netTaxableBig > 0n ? Number(netTaxableBig) : 0;
  const basis = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];
  if (netTaxable <= 1300000) return { year, netTaxable, gross: 0, decote: 0, tax: 0, basis };
  const gross = applyBrackets(Q(netTaxable), IFI_BAREME);
  const decote = netTaxable < 1400000 ? Q(17500).sub(pct('1.25').mul(netTaxable)) : Q(0);
  const tax = gross.sub(decote).roundHalfUp();
  return {
    year,
    netTaxable,
    gross: Number(gross.roundHalfUp()),
    decote: Number(decote.roundHalfUp()),
    tax: tax > 0n ? Number(tax) : 0,
    basis,
  };
}

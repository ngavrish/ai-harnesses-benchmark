/**
 * TAX.md — stateless tax calculators: Russian NDFL, French impôt sur le revenu, French IFI.
 * Exact rational arithmetic (Frac); rounding only where the spec says, half up.
 */
import { route, ok } from '../http.js';
import { fail, invalid } from '../lib/errors.js';
import { Frac, ZERO } from '../lib/frac.js';
import { isObj, reqBool, reqInt, type Obj } from '../lib/validate.js';

/** Progressive scale: rate (per cent, as Frac) applies to the slice between the previous cut and `upTo` (null = no upper bound). */
interface Bracket {
  upTo: bigint | null;
  rate: Frac;
}

interface Slice {
  rate: Frac;
  amount: Frac;
}

function slices(base: Frac, scale: Bracket[]): Slice[] {
  const out: Slice[] = [];
  let lower = ZERO;
  for (const b of scale) {
    if (base.cmp(lower) <= 0) break;
    const top = b.upTo === null || base.cmp(b.upTo) < 0 ? base : new Frac(b.upTo);
    out.push({ rate: b.rate, amount: top.sub(lower) });
    if (b.upTo === null) break;
    lower = new Frac(b.upTo);
  }
  return out;
}

function applyScale(base: Frac, scale: Bracket[]): Frac {
  return slices(base, scale).reduce((acc, s) => acc.add(s.amount.mul(s.rate).div(100)), ZERO);
}

function pct(s: string): Frac {
  return Frac.parse(s);
}

function num(v: bigint): number {
  return Number(v);
}

function checkYear(y: number, allowed: number[]): void {
  if (!allowed.includes(y)) fail('UNSUPPORTED_YEAR', `year must be one of ${allowed.join(', ')}`);
}

// ---------- НДФЛ ----------

const RUB = 100n; // kopecks per ruble
const NDFL_MAIN: Bracket[] = [
  { upTo: 2_400_000n * RUB, rate: pct('13') },
  { upTo: 5_000_000n * RUB, rate: pct('15') },
  { upTo: 20_000_000n * RUB, rate: pct('18') },
  { upTo: 50_000_000n * RUB, rate: pct('20') },
  { upTo: null, rate: pct('22') },
];
const NDFL_INVEST: Bracket[] = [
  { upTo: 2_400_000n * RUB, rate: pct('13') },
  { upTo: null, rate: pct('15') },
];
const NDFL_NONRES: Bracket[] = [{ upTo: null, rate: pct('30') }];

function ndflBlock(base: number, scale: Bracket[]): Obj {
  const b = new Frac(BigInt(base));
  const parts = slices(b, scale);
  const taxKop = applyScale(b, scale);
  const tax = taxKop.div(RUB).roundHalfUp() * RUB;
  return {
    base,
    tax: num(tax),
    parts: parts.map((p) => ({ rate: num(p.rate.floor()), amount: num(p.amount.floor()) })),
  };
}

export function ndfl(body: unknown): Obj {
  if (!isObj(body)) invalid('body must be an object');
  const year = reqInt(body.year, 'year');
  const resident = reqBool(body.resident, 'resident');
  const main = reqInt(body.main, 'main', 0);
  const investment = reqInt(body.investment, 'investment', 0);
  checkYear(year, [2025, 2026]);
  if (!resident && investment !== 0) fail('UNSUPPORTED', 'investment income of non-residents is not supported');
  const mainBlock = ndflBlock(main, resident ? NDFL_MAIN : NDFL_NONRES);
  const invBlock = resident ? ndflBlock(investment, NDFL_INVEST) : { base: 0, tax: 0, parts: [] };
  return {
    year,
    main: mainBlock,
    investment: invBlock,
    total: mainBlock.tax + invBlock.tax,
    basis: resident
      ? ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6']
      : ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'],
  };
}

// ---------- Impôt sur le revenu ----------

const IR_2025: Bracket[] = [
  { upTo: 11_600n, rate: pct('0') },
  { upTo: 29_579n, rate: pct('11') },
  { upTo: 84_577n, rate: pct('30') },
  { upTo: 181_917n, rate: pct('41') },
  { upTo: null, rate: pct('45') },
];
const IR_HALF_PART_CAP = 1807n;
const IR_DECOTE_F = { single: 897n, couple: 1483n } as const;
const IR_DECOTE_RATE = pct('0.4525');
const PARTS_RE = /^\d{1,2}(\.[05])?$/;

function irI(income: Frac, parts: Frac): Frac {
  return parts.mul(applyScale(income.div(parts), IR_2025));
}

export function ir(body: unknown): Obj {
  if (!isObj(body)) invalid('body must be an object');
  const year = reqInt(body.year, 'year');
  const income = reqInt(body.income, 'income', 0);
  const situation: unknown = body.situation;
  if (situation !== 'single' && situation !== 'couple') invalid('situation must be single or couple');
  const partsStr = body.parts;
  if (typeof partsStr !== 'string' || !PARTS_RE.test(partsStr)) invalid('parts must be a multiple of 0.5 as a string');
  const parts = Frac.parse(partsStr);
  const baseParts = new Frac(situation === 'single' ? 1n : 2n);
  if (parts.cmp(baseParts) < 0) invalid(`parts must be >= ${baseParts.n} for ${situation}`);
  if (parts.cmp(20) > 0) invalid('parts must be <= 20');
  checkYear(year, [2025]);

  const inc = new Frac(BigInt(income));
  const extraHalfParts = parts.sub(baseParts).mul(2);
  const iParts = irI(inc, parts);
  const iCapped = irI(inc, baseParts).sub(extraHalfParts.mul(IR_HALF_PART_CAP));
  const capApplied = iCapped.cmp(iParts) > 0;
  const brut = capApplied ? iCapped : iParts;
  const gross = brut.roundHalfUp();
  let decote = new Frac(IR_DECOTE_F[situation]).sub(IR_DECOTE_RATE.mul(gross)).roundHalfUp();
  if (decote < 0n) decote = 0n;
  if (decote > gross) decote = gross;
  return {
    year,
    income,
    parts: partsStr,
    gross: num(gross),
    decote: num(decote),
    net: num(gross - decote),
    capApplied,
    basis: ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'],
  };
}

// ---------- IFI ----------

const IFI: Bracket[] = [
  { upTo: 800_000n, rate: pct('0') },
  { upTo: 1_300_000n, rate: pct('0.5') },
  { upTo: 2_570_000n, rate: pct('0.7') },
  { upTo: 5_000_000n, rate: pct('1') },
  { upTo: 10_000_000n, rate: pct('1.25') },
  { upTo: null, rate: pct('1.5') },
];
const IFI_THRESHOLD = 1_300_000n;
const IFI_DECOTE_LIMIT = 1_400_000n;
const IFI_DECOTE_BASE = 17_500n;
const IFI_DECOTE_RATE = pct('1.25');
const MAIN_RESIDENCE_SHARE = pct('0.7');

export function ifi(body: unknown): Obj {
  if (!isObj(body)) invalid('body must be an object');
  const year = reqInt(body.year, 'year');
  if (!Array.isArray(body.assets)) invalid('assets must be an array');
  let mainCount = 0;
  let total = ZERO;
  body.assets.forEach((a: unknown, i: number) => {
    if (!isObj(a)) invalid(`assets[${i}] must be an object`);
    const value = new Frac(BigInt(reqInt(a.value, `assets[${i}].value`, 0)));
    const main = reqBool(a.mainResidence, `assets[${i}].mainResidence`);
    if (main) mainCount++;
    total = total.add(main ? value.mul(MAIN_RESIDENCE_SHARE) : value);
  });
  if (mainCount > 1) invalid('at most one asset may be the main residence');
  const debts = reqInt(body.debts, 'debts', 0);
  checkYear(year, [2026]);

  let netTaxable = total.sub(debts).floor();
  if (netTaxable < 0n) netTaxable = 0n;
  const basis = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];
  if (netTaxable <= IFI_THRESHOLD) {
    return { year, netTaxable: num(netTaxable), gross: 0, decote: 0, tax: 0, basis };
  }
  const net = new Frac(netTaxable);
  const gross = applyScale(net, IFI);
  const decote = netTaxable < IFI_DECOTE_LIMIT ? new Frac(IFI_DECOTE_BASE).sub(net.mul(IFI_DECOTE_RATE).div(100)) : ZERO;
  let tax = gross.sub(decote).roundHalfUp();
  if (tax < 0n) tax = 0n;
  return {
    year,
    netTaxable: num(netTaxable),
    gross: num(gross.roundHalfUp()),
    decote: num(decote.roundHalfUp()),
    tax: num(tax),
    basis,
  };
}

export function register(): void {
  const H = '/api/households/:hid';
  route('POST', `${H}/tax/ru/ndfl`, (r) => ok(ndfl(r.body)));
  route('POST', `${H}/tax/fr/ir`, (r) => ok(ir(r.body)));
  route('POST', `${H}/tax/fr/ifi`, (r) => ok(ifi(r.body)));
}

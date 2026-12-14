// Tax calculators: Russia NDFL, France IR and IFI (docs/TAX.md). Nothing is stored.
import { route } from '../core/http.js';
import { fail, validation } from '../core/errors.js';
import { Rat } from '../core/money.js';
import { isObj } from '../core/util.js';
import { hctx } from './households.js';

function reqAmount(b: any, k: string): bigint {
  const v = b[k];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) validation(`${k} must be a non-negative integer`);
  return BigInt(v);
}

function reqYear(b: any, allowed: number[]): number {
  const y = b.year;
  if (typeof y !== 'number' || !Number.isSafeInteger(y)) validation('year must be an integer');
  if (!allowed.includes(y)) fail('UNSUPPORTED_YEAR', `year ${y} is not supported`);
  return y;
}

interface Bracket { upTo: bigint | null; rate: Rat }

/** progressive tax on base; returns exact tax and the non-empty parts */
function progressive(base: Rat, brackets: Bracket[]): { tax: Rat; parts: Array<{ rate: Rat; amount: Rat }> } {
  let tax = new Rat(0n);
  const parts: Array<{ rate: Rat; amount: Rat }> = [];
  let lower = new Rat(0n);
  for (const b of brackets) {
    if (base.cmp(lower) <= 0) break;
    const upper = b.upTo === null ? base : base.cmp(b.upTo) < 0 ? base : new Rat(b.upTo);
    const amount = upper.sub(lower);
    if (amount.sign() > 0) {
      parts.push({ rate: b.rate, amount });
      tax = tax.add(amount.mul(b.rate));
    }
    if (b.upTo === null) break;
    lower = new Rat(b.upTo);
  }
  return { tax, parts };
}

const pct = (n: number | string, d = 100): Rat => Rat.of(n).div(d);

// ---------- NDFL ----------
const RUB = 100n; // kopecks per ruble
const NDFL_MAIN: Bracket[] = [
  { upTo: 2_400_000n * RUB, rate: pct(13) },
  { upTo: 5_000_000n * RUB, rate: pct(15) },
  { upTo: 20_000_000n * RUB, rate: pct(18) },
  { upTo: 50_000_000n * RUB, rate: pct(20) },
  { upTo: null, rate: pct(22) },
];
const NDFL_INV: Bracket[] = [
  { upTo: 2_400_000n * RUB, rate: pct(13) },
  { upTo: null, rate: pct(15) },
];

/** exact tax in kopecks → whole rubles (half up), expressed in kopecks */
function roundRubles(taxKop: Rat): number {
  return Number(taxKop.div(100).roundHalfUp() * 100n);
}

function ndflBase(base: bigint, brackets: Bracket[]): any {
  const r = progressive(new Rat(base), brackets);
  return {
    base: Number(base),
    tax: roundRubles(r.tax),
    parts: r.parts.map((p) => ({ rate: Number(p.rate.mul(100).floor()), amount: Number(p.amount.floor()) })),
  };
}

route('POST', '/api/households/:hid/tax/ru/ndfl', (req) => {
  hctx(req);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (typeof b.resident !== 'boolean') validation('resident must be boolean');
  const main = reqAmount(b, 'main');
  const investment = reqAmount(b, 'investment');
  const year = reqYear(b, [2025, 2026]);
  if (b.resident) {
    const m = ndflBase(main, NDFL_MAIN);
    const i = ndflBase(investment, NDFL_INV);
    return { year, main: m, investment: i, total: m.tax + i.tax, basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
  }
  if (investment !== 0n) fail('UNSUPPORTED', 'investment income of non-residents is not supported');
  const m = ndflBase(main, [{ upTo: null, rate: pct(30) }]);
  const i = { base: 0, tax: 0, parts: [] };
  return { year, main: m, investment: i, total: m.tax, basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
}, { mode: 'read' });

// ---------- IR ----------
const IR_2025: Bracket[] = [
  { upTo: 11_600n, rate: pct(0) },
  { upTo: 29_579n, rate: pct(11) },
  { upTo: 84_577n, rate: pct(30) },
  { upTo: 181_917n, rate: pct(41) },
  { upTo: null, rate: pct(45) },
];

function irOf(income: Rat, parts: Rat): Rat {
  return progressive(income.div(parts), IR_2025).tax.mul(parts);
}

route('POST', '/api/households/:hid/tax/fr/ir', (req) => {
  hctx(req);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const income = reqAmount(b, 'income');
  if (b.situation !== 'single' && b.situation !== 'couple') validation('situation must be single or couple');
  if (typeof b.parts !== 'string' || !/^\d{1,3}(\.\d+)?$/.test(b.parts)) validation('parts must be a decimal string');
  const parts = Rat.parse(b.parts);
  const baseParts = new Rat(b.situation === 'single' ? 1n : 2n);
  if (parts.mul(2).d !== 1n) validation('parts must be a multiple of 0.5');
  if (parts.cmp(baseParts) < 0 || parts.cmp(20) > 0) validation('parts out of range');
  const year = reqYear(b, [2025]);
  const inc = new Rat(income);
  const extraHalves = parts.sub(baseParts).mul(2);
  const iParts = irOf(inc, parts);
  const capped = irOf(inc, baseParts).sub(extraHalves.mul(1807));
  const capApplied = capped.cmp(iParts) > 0;
  const brut = capApplied ? capped : iParts;
  const gross = brut.roundHalfUp();
  const F = b.situation === 'single' ? 897n : 1483n;
  let decote = new Rat(F).sub(new Rat(gross).mul(pct('45.25'))).roundHalfUp();
  if (decote < 0n) decote = 0n;
  if (decote > gross) decote = gross;
  const partsStr = parts.d === 1n ? parts.n.toString() : `${parts.floor()}.5`;
  return {
    year,
    income: Number(income),
    parts: partsStr,
    gross: Number(gross),
    decote: Number(decote),
    net: Number(gross - decote),
    capApplied,
    basis: ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'],
  };
}, { mode: 'read' });

// ---------- IFI ----------
const IFI: Bracket[] = [
  { upTo: 800_000n, rate: pct(0) },
  { upTo: 1_300_000n, rate: pct('0.5') },
  { upTo: 2_570_000n, rate: pct('0.7') },
  { upTo: 5_000_000n, rate: pct(1) },
  { upTo: 10_000_000n, rate: pct('1.25') },
  { upTo: null, rate: pct('1.5') },
];

route('POST', '/api/households/:hid/tax/fr/ifi', (req) => {
  hctx(req);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (!Array.isArray(b.assets)) validation('assets must be an array');
  let total = new Rat(0n);
  let mains = 0;
  for (const a of b.assets) {
    if (!isObj(a)) validation('asset must be an object');
    const v = reqAmount(a, 'value');
    if (typeof a.mainResidence !== 'boolean') validation('mainResidence must be boolean');
    if (a.mainResidence) {
      mains++;
      total = total.add(new Rat(v).mul(pct(70)));
    } else total = total.add(new Rat(v));
  }
  if (mains > 1) validation('at most one main residence');
  const debts = reqAmount(b, 'debts');
  const year = reqYear(b, [2026]);
  let net = total.sub(new Rat(debts)).floor();
  if (net < 0n) net = 0n;
  const basis = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];
  if (net <= 1_300_000n) return { year, netTaxable: Number(net), gross: 0, decote: 0, tax: 0, basis };
  const gross = progressive(new Rat(net), IFI).tax;
  const decote = net < 1_400_000n ? new Rat(17_500n).sub(new Rat(net).mul(pct('1.25'))) : new Rat(0n);
  let tax = gross.sub(decote).roundHalfUp();
  if (tax < 0n) tax = 0n;
  return { year, netTaxable: Number(net), gross: Number(gross.roundHalfUp()), decote: Number(decote.roundHalfUp()), tax: Number(tax), basis };
}, { mode: 'read' });

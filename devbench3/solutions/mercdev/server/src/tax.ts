import { route, H, hctx } from './http.js';
import { fail, v, isObj, isInt, isStr, Q } from './util.js';

type Bracket = [number, number | null, number]; // lo, hi (inclusive), rate %

function progressive(base: bigint, brackets: Bracket[], unit: bigint): { tax: Q; parts: { rate: number; amount: number }[] } {
  let tax = new Q(0);
  const parts: { rate: number; amount: number }[] = [];
  for (const [lo, hi, rate] of brackets) {
    const L = BigInt(lo) * unit;
    if (base <= L) break;
    const top = hi === null ? base : base < BigInt(hi) * unit ? base : BigInt(hi) * unit;
    const amt = top - L;
    if (amt <= 0n) continue;
    parts.push({ rate, amount: Number(amt) });
    tax = tax.add(new Q(amt * BigInt(rate), 100n));
  }
  return { tax, parts };
}
const nonNegInt = (x: unknown, name: string): number => {
  if (!isInt(x) || x < 0) v(`${name} must be a non-negative integer`);
  return x as number;
};

const NDFL_MAIN: Bracket[] = [[0, 2400000, 13], [2400000, 5000000, 15], [5000000, 20000000, 18], [20000000, 50000000, 20], [50000000, null, 22]];
const NDFL_INV: Bracket[] = [[0, 2400000, 13], [2400000, null, 15]];

route('POST', H + '/tax/ru/ndfl', (r) => {
  hctx(r);
  const b = r.body;
  if (!isObj(b) || !isInt(b.year) || typeof b.resident !== 'boolean') v('year and resident required');
  const main = nonNegInt(b.main, 'main');
  const inv = nonNegInt(b.investment ?? 0, 'investment');
  if (b.year !== 2025 && b.year !== 2026) fail('UNSUPPORTED_YEAR', 'unsupported year');
  const rub = (t: Q) => Number(t.div(100).roundUp() * 100n);
  if (!b.resident) {
    if (inv !== 0) fail('UNSUPPORTED', 'investment income of non-residents is not supported');
    const t = new Q(BigInt(main) * 30n, 100n);
    const m = { base: main, tax: rub(t), parts: main ? [{ rate: 30, amount: main }] : [] };
    return { year: b.year, main: m, investment: { base: 0, tax: 0, parts: [] }, total: m.tax, basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
  }
  const pm = progressive(BigInt(main), NDFL_MAIN, 100n);
  const pi = progressive(BigInt(inv), NDFL_INV, 100n);
  const m = { base: main, tax: rub(pm.tax), parts: pm.parts };
  const i = { base: inv, tax: rub(pi.tax), parts: pi.parts };
  return { year: b.year, main: m, investment: i, total: m.tax + i.tax, basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
});

const IR_2025: [number, number | null, number][] = [[11600, 29579, 11], [29579, 84577, 30], [84577, 181917, 41], [181917, null, 45]];
function bareme(q: Q): Q {
  let t = new Q(0);
  for (const [lo, hi, rate] of IR_2025) {
    if (q.cmp(lo) <= 0) break;
    const top = hi === null || q.cmp(hi) < 0 ? q : new Q(hi);
    t = t.add(top.sub(lo).mul(rate).div(100));
  }
  return t;
}

route('POST', H + '/tax/fr/ir', (r) => {
  hctx(r);
  const b = r.body;
  if (!isObj(b) || !isInt(b.year)) v('year required');
  const income = nonNegInt(b.income, 'income');
  if (b.situation !== 'single' && b.situation !== 'couple') v('situation invalid');
  if (!isStr(b.parts) || !/^\d{1,2}(\.\d+)?$/.test(b.parts)) v('parts invalid');
  const parts = Q.dec(b.parts);
  const base = b.situation === 'single' ? 1 : 2;
  if (parts.mul(2).d !== 1n || parts.cmp(base) < 0 || parts.cmp(20) > 0) v('parts must be a multiple of 0.5 between base and 20');
  if (b.year !== 2025) fail('UNSUPPORTED_YEAR', 'unsupported year');
  const I = (p: Q) => p.mul(bareme(new Q(income).div(p)));
  const halfParts = parts.sub(base).mul(2);
  const withParts = I(parts);
  const capped = I(new Q(base)).sub(halfParts.mul(1807));
  const capApplied = capped.cmp(withParts) > 0;
  const brut = capApplied ? capped : withParts;
  const gross = Number(brut.roundUp());
  const F = b.situation === 'single' ? 897 : 1483;
  let decote = new Q(F).sub(new Q(gross).mul(4525).div(10000));
  if (decote.cmp(0) < 0) decote = new Q(0);
  let dec = Number(decote.roundUp());
  if (dec > gross) dec = gross;
  return { year: b.year, income, parts: b.parts, gross, decote: dec, net: gross - dec, capApplied, basis: ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'] };
});

const IFI: [number, number | null, number][] = [[800000, 1300000, 5], [1300000, 2570000, 7], [2570000, 5000000, 10], [5000000, 10000000, 12.5], [10000000, null, 15]];
route('POST', H + '/tax/fr/ifi', (r) => {
  hctx(r);
  const b = r.body;
  if (!isObj(b) || !isInt(b.year)) v('year required');
  if (!Array.isArray(b.assets)) v('assets required');
  let mains = 0;
  let sum = new Q(0);
  for (const a of b.assets) {
    if (!isObj(a) || typeof a.mainResidence !== 'boolean') v('invalid asset');
    const val = nonNegInt(a.value, 'value');
    if (a.mainResidence) mains++;
    sum = sum.add(a.mainResidence ? new Q(val * 7, 10) : new Q(val));
  }
  if (mains > 1) v('at most one main residence');
  const debts = nonNegInt(b.debts ?? 0, 'debts');
  if (b.year !== 2026) fail('UNSUPPORTED_YEAR', 'unsupported year');
  let net = Number(sum.sub(debts).floor());
  if (net < 0) net = 0;
  const basis = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];
  if (net <= 1300000) return { year: b.year, netTaxable: net, gross: 0, decote: 0, tax: 0, basis };
  let gross = new Q(0);
  for (const [lo, hi, rate10] of IFI) {
    if (net <= lo) break;
    const top = hi === null || net < hi ? net : hi;
    gross = gross.add(new Q(BigInt(top - lo) * BigInt(Math.round(rate10 * 10)), 10000n));
  }
  const decote = net < 1400000 ? new Q(17500).sub(new Q(net).mul(125).div(10000)) : new Q(0);
  let tax = Number(gross.sub(decote).roundUp());
  if (tax < 0) tax = 0;
  return { year: b.year, netTaxable: net, gross: Number(gross.roundUp()), decote: Number(decote.roundUp()), tax, basis };
});

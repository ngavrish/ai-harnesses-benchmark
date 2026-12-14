// CHANGE3.md: lessee leases (ФСБУ 25/2018) — contracts, schedule, liability, posting, modification, backup.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let t: string;
let H: string;
beforeAll(async () => {
  api = await startApi();
  t = (await api.user()).token;
  H = `/api/households/${await api.household(t, 'RUB')}`;
});
afterAll(async () => {
  await api.close();
});

const call = (m: string, p: string, body?: unknown, tok = t) => api.call(m, `${H}${p}`, body, tok);
function siren(base8: string): string {
  for (let c = 0; c <= 9; c++) {
    const s = base8 + c;
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      let d = Number(s[8 - i]);
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    if (sum % 10 === 0) return s;
  }
  throw new Error('unreachable');
}
async function entity(name: string, fw: 'ru' | 'fr' | null): Promise<string> {
  const r = await call('POST', '/entities', { name, type: 'llc', taxId: fw === 'fr' ? siren('73282932') : null });
  expect(r.status).toBe(201);
  if (fw) expect((await call('PUT', `/entities/${r.body.id}/books`, { framework: fw, currency: fw === 'ru' ? 'RUB' : 'EUR' })).status).toBe(200);
  return r.body.id;
}
const rate = async (cur: string, date: string, r: string) => expect((await call('PUT', `/rates/${cur}/${date}`, { rate: r })).status).toBe(200);

// ---------- independent reference (exact fractions, iterative sum) ----------
interface Frac { n: bigint; d: bigint }
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const fr = (n: bigint, d: bigint): Frac => {
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
};
const add = (a: Frac, b: Frac): Frac => fr(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Frac, b: Frac): Frac => fr(a.n * b.n, a.d * b.d);
const Rf = (x: Frac): number => {
  const neg = x.n < 0n;
  const n = neg ? -x.n : x.n;
  const q = n / x.d;
  const r = n % x.d;
  const v = 2n * r >= x.d ? q + 1n : q;
  return Number(neg ? -v : v);
};
const rateFrac = (s: string): Frac => {
  const [i, f = ''] = s.split('.');
  return fr(BigInt(i + f), 10n ** BigInt(f.length) * 1200n);
};
function refPV(P: number, s: string, m: number): number {
  const r = rateFrac(s);
  const q = add({ n: 1n, d: 1n }, r);
  const inv = fr(q.d, q.n);
  let disc: Frac = { n: 1n, d: 1n };
  let sum: Frac = { n: 0n, d: 1n };
  for (let i = 1; i <= m; i++) {
    disc = mul(disc, inv);
    sum = add(sum, mul(disc, { n: BigInt(P), d: 1n }));
  }
  return Rf(sum);
}
function refRows(L: number, P: number, s: string, n: number) {
  const r = rateFrac(s);
  const out: any[] = [];
  let open = L;
  for (let k = 1; k <= n; k++) {
    const interest = Rf(mul(r, { n: BigInt(open), d: 1n }));
    const payment = k === n ? open + interest : Math.min(P, open + interest);
    out.push({ n: k, opening: open, interest, payment, principal: payment - interest, closing: open + interest - payment });
    open = open + interest - payment;
  }
  return out;
}
const dep = (c: number, k: number, n: number) => Rf(fr(BigInt(c * k), BigInt(n))) - Rf(fr(BigInt(c * (k - 1)), BigInt(n)));

describe('present value', () => {
  it('matches the iterative definition', async () => {
    const E = await entity('ООО PV', 'ru');
    for (const [P, s, m] of [[1_000_000, '12', 12], [1_000_000, '10.5', 3], [12_345, '0', 7], [777_777, '99.9999', 60], [1, '0.0001', 1], [50_000, '7.25', 240]] as Array<[number, string, number]>) {
      const r = await call('POST', `/entities/${E}/leases`, { name: 'L', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: m, payment: P, annualRate: s });
      expect(r.status).toBe(201);
      expect(r.body.initialLiability, `${P} ${s} ${m}`).toBe(refPV(P, s, m));
    }
    expect(refPV(1_000_000, '12', 12)).toBe(11_255_077);
    const long = await call('POST', `/entities/${E}/leases`, { name: 'L', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 600, payment: 777_777, annualRate: '99.9999' });
    expect(long.body.initialLiability).toBe(9_333_333);
    const sch = (await call('GET', `/entities/${E}/leases/${long.body.id}/schedule`)).body;
    expect(sch.rows.length).toBe(600);
    expect(sch.rows[599]).toMatchObject({ date: '2076-01-31', closing: 0 });
    expect(refPV(1_000_000, '10.5', 3)).toBe(2_948_256);
  });
});

describe('ru lease in book currency', () => {
  let E = '';
  let L = '';
  const body = { name: 'Офис', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', startDate: '2026-01-31', termMonths: 12, payment: 1_000_000, annualRate: '12' };
  it('create, validate, list, get', async () => {
    E = await entity('ООО Аренда', 'ru');
    for (const [code, name] of [['01.01', 'ППА'], ['76.01', 'Аренда'], ['52.01', 'USD'], ['76.02', 'USD аренда']]) {
      const cur = code === '52.01' || code === '76.02' ? 'USD' : null;
      expect((await call('POST', `/entities/${E}/chart`, { code, name, currency: cur })).status).toBe(201);
    }
    const ok = await call('POST', `/entities/${E}/leases`, body);
    expect(ok.status).toBe(201);
    L = ok.body.id;
    expect(ok.body).toEqual({ id: L, entityId: E, ...body, currency: 'RUB', initialLiability: 11_255_077, modifications: [], version: 1, postedThrough: null });
    for (const bad of [
      { name: '' }, { name: 'x'.repeat(101) }, { name: 'a|b' }, { assetAccount: '01' }, { assetAccount: '02' }, { liabilityAccount: '60' },
      { liabilityAccount: '76' }, { cashAccount: '50' }, { cashAccount: '52.01' }, { liabilityAccount: '76.02' }, { startDate: '2026-02-30' },
      { termMonths: 0 }, { termMonths: 601 }, { termMonths: 1.5 }, { payment: 0 }, { payment: '1' }, { annualRate: 12 }, { annualRate: '123' },
      { annualRate: '1.23456' }, { annualRate: '.5' }, { annualRate: '5.' }, { startDate: undefined },
    ]) {
      expect((await call('POST', `/entities/${E}/leases`, { ...body, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await call('POST', `/entities/${E}/leases`, null)).status).toBe(400);
    expect((await call('GET', `/entities/${E}/leases`)).body.map((x: any) => x.id)).toEqual([L]);
    expect((await call('GET', `/entities/${E}/leases/${L}`)).body.id).toBe(L);
    expect((await call('GET', `/entities/${E}/leases/nope`)).status).toBe(404);
    // fr → UNSUPPORTED, no books → 404
    const F = await entity('SAS F', 'fr');
    expect((await call('GET', `/entities/${F}/leases`)).status).toBe(422);
    expect((await call('GET', `/entities/${F}/leases`)).body.error.code).toBe('UNSUPPORTED');
    expect((await call('POST', `/entities/${F}/leases/post`, { through: '2026-12-31' })).status).toBe(422);
    const N = await entity('ООО Без книг', null);
    expect((await call('GET', `/entities/${N}/leases`)).status).toBe(404);
    expect((await call('POST', `/entities/${N}/leases`, body)).status).toBe(404);
    // viewer
    const viewer = await api.user();
    await call('POST', '/members', { email: viewer.email, role: 'viewer' });
    expect((await call('POST', `/entities/${E}/leases`, body, viewer.token)).status).toBe(403);
    expect((await call('POST', `/entities/${E}/leases/post`, { through: '2026-12-31' }, viewer.token)).status).toBe(403);
    expect((await call('POST', `/entities/${E}/leases/${L}/modify`, {}, viewer.token)).status).toBe(403);
    expect((await call('GET', `/entities/${E}/leases/${L}/schedule`, undefined, viewer.token)).status).toBe(200);
  });

  it('schedule', async () => {
    const s = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body;
    expect(s.currency).toBe('RUB');
    expect(s.initialLiability).toBe(11_255_077);
    expect(s.rouCost).toBe(11_255_077);
    const ref = refRows(11_255_077, 1_000_000, '12', 12);
    expect(s.rows.map(({ date: _d, depreciation: _x, entryId: _e, ...r }: any) => r)).toEqual(ref);
    expect(s.rows.map((r: any) => r.date)).toEqual([
      '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31', '2026-06-30', '2026-07-31', '2026-08-31', '2026-09-30', '2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31',
    ]);
    expect(s.rows.map((r: any) => r.depreciation)).toEqual(Array.from({ length: 12 }, (_, i) => dep(11_255_077, i + 1, 12)));
    expect(s.rows[11].closing).toBe(0);
    expect(s.rows[0]).toMatchObject({ opening: 11_255_077, interest: 112_551, payment: 1_000_000, principal: 887_449, closing: 10_367_628, entryId: null });
  });

  it('liability', async () => {
    const liab = async (d: string) => (await call('GET', `/entities/${E}/leases/${L}/liability?date=${d}`)).body;
    expect(await liab('2026-01-30')).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
    const s = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body.rows;
    // at start: principal of rows within (D, D+12m] = rows 1..11 (row 12 is 2027-01-31 = D + 12 months → included)
    const at = await liab('2026-01-31');
    expect(at.shortTerm).toBe(11_255_077);
    expect(at.longTerm).toBe(0);
    const mid = await liab('2026-03-15');
    expect(mid.balance).toBe(s[0].closing);
    expect(mid.shortTerm).toBe(s[0].closing);
    expect(await liab('2027-02-01')).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
    expect((await call('GET', `/entities/${E}/leases/${L}/liability`)).status).toBe(400);
    expect((await call('GET', `/entities/${E}/leases/${L}/liability?date=2026-13-01`)).status).toBe(400);
  });

  it('long lease liability split', async () => {
    const r = await call('POST', `/entities/${E}/leases`, { ...body, name: 'Склад', termMonths: 36, startDate: '2026-01-15' });
    const s = (await call('GET', `/entities/${E}/leases/${r.body.id}/schedule`)).body.rows;
    const l = (await call('GET', `/entities/${E}/leases/${r.body.id}/liability?date=2026-06-15`)).body;
    expect(l.balance).toBe(s[4].closing);
    const st = s.slice(5, 17).reduce((a: number, x: any) => a + x.principal, 0);
    expect(l).toEqual({ currency: 'RUB', balance: s[4].closing, shortTerm: st, longTerm: s[4].closing - st });
  });

  it('post', async () => {
    const p1 = await call('POST', `/entities/${E}/leases/post`, { through: '2026-02-28' });
    expect(p1.status).toBe(200);
    const [rec, rec2, row1, row1b] = p1.body.entries;
    expect(p1.body.entries.map((e: any) => [e.date, e.label, e.pieceRef])).toEqual([
      ['2026-01-15', 'Признание аренды Склад', 'LS20260115'],
      ['2026-01-31', 'Признание аренды Офис', 'LS20260131'],
      ['2026-02-15', 'Аренда Склад 1', 'LS20260215'],
      ['2026-02-28', 'Аренда Офис 1', 'LS20260228'],
    ]);
    void rec;
    expect(rec2.journal).toBe('OD');
    expect(rec2.lines).toEqual([
      { account: '01.01', debit: 11_255_077, credit: 0, label: 'Признание аренды Офис', partnerId: null, currency: 'RUB', currencyAmount: 11_255_077 },
      { account: '76.01', debit: 0, credit: 11_255_077, label: 'Признание аренды Офис', partnerId: null, currency: 'RUB', currencyAmount: 11_255_077 },
    ]);
    void row1;
    const d1 = dep(11_255_077, 1, 12);
    expect(row1b.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([
      ['91.02', 112_551, 0], ['76.01', 0, 112_551], ['76.01', 1_000_000, 0], ['51', 0, 1_000_000], ['91.02', d1, 0], ['02', 0, d1],
    ]);
    const s = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body.rows;
    expect(s[0].entryId).toBe(row1b.id);
    expect(s[1].entryId).toBeNull();
    // repeated call posts nothing new
    expect((await call('POST', `/entities/${E}/leases/post`, { through: '2026-02-28' })).body.entries).toEqual([]);
    expect((await call('POST', `/entities/${E}/leases/post`, { through: '2026-02-31' })).status).toBe(400);
    expect((await call('POST', `/entities/${E}/leases/post`, {})).status).toBe(400);
  });

  it('modification: errors, increase, decrease', async () => {
    const mod = (b: any) => call('POST', `/entities/${E}/leases/${L}/modify`, b);
    const base = { date: '2026-02-28', payment: 1_200_000, annualRate: '12', termMonths: 12 };
    for (const bad of [{ date: '2026-02-27' }, { date: '2027-01-31' }, { termMonths: 1 }, { payment: 0 }, { annualRate: 'x' }, { termMonths: 601 }, { date: '2026-01-31' }]) {
      expect((await mod({ ...base, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
    // row 2 not posted for j = 2
    expect((await mod({ ...base, date: '2026-03-31' })).status).toBe(409);
    expect((await mod({ ...base, date: '2026-03-31' })).body.error.code).toBe('LEASE_PERIODS');
    // non-leaf account
    expect((await call('POST', `/entities/${E}/chart`, { code: '91.01.01', name: 'Sub' })).status).toBe(201);
    const s0 = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body;
    const closing1 = s0.rows[0].closing;
    // increase: j = 1, m = 11
    const r = await mod(base);
    expect(r.status).toBe(200);
    const Lp = refPV(1_200_000, '12', 11);
    const diff = Lp - closing1;
    expect(diff).toBeGreaterThan(0);
    expect(r.body.modifications).toEqual([{ date: '2026-02-28', payment: 1_200_000, annualRate: '12', termMonths: 12, liability: Lp, difference: diff, entryId: expect.any(String) }]);
    expect(r.body.payment).toBe(1_000_000);
    const e = (await call('GET', `/entities/${E}/entries/${r.body.modifications[0].entryId}`)).body;
    expect(e).toMatchObject({ date: '2026-02-28', journal: 'OD', label: 'Модификация аренды Офис', pieceRef: 'LM20260228' });
    expect(e.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['01.01', diff, 0], ['76.01', 0, diff]]);
    const s1 = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body;
    expect(s1.rows.length).toBe(12);
    expect(s1.rows[0]).toEqual(s0.rows[0]);
    const ref = refRows(Lp, 1_200_000, '12', 11);
    expect(s1.rows.slice(1).map((x: any) => [x.opening, x.interest, x.payment, x.closing])).toEqual(ref.map((x) => [x.opening, x.interest, x.payment, x.closing]));
    const ca1 = 11_255_077 + diff - s0.rows[0].depreciation;
    expect(s1.rows.slice(1).map((x: any) => x.depreciation)).toEqual(Array.from({ length: 11 }, (_, i) => dep(ca1, i + 1, 11)));
    // post row 2, then decrease to a tiny payment at j = 2 with shorter term → gain beyond CA? (CA large; goes to asset)
    await call('POST', `/entities/${E}/leases/post`, { through: '2026-03-31' });
    const s2 = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body;
    // decrease, but 91.01 is not a leaf now → ACCOUNT_NOT_LEAF only if the 91.01 line is written; reduce massively
    const dec = { date: '2026-03-31', payment: 1, annualRate: '0', termMonths: 3 };
    const Lp2 = 1;
    const diff2 = Lp2 - s2.rows[1].closing;
    const ca2 = ca1 - s2.rows[1].depreciation;
    // |Δ| vs CA: when |Δ| > CA the remainder is booked to 91.01
    if (-diff2 > ca2) {
      const bad = await mod(dec);
      expect(bad.status).toBe(422);
      expect(bad.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.01' });
    }
    const ok = await mod({ ...dec, payment: 9_000_000, termMonths: 4 });
    expect(ok.status).toBe(200);
    const m2 = ok.body.modifications[1];
    const Lp3 = 9_000_000 * 2;
    expect(m2).toMatchObject({ date: '2026-03-31', liability: Lp3, difference: Lp3 - s2.rows[1].closing, termMonths: 4 });
    const s3 = (await call('GET', `/entities/${E}/leases/${L}/schedule`)).body;
    expect(s3.rows.length).toBe(4);
    expect(s3.rows.slice(0, 2)).toEqual(s2.rows.slice(0, 2));
    expect(s3.rows[3].closing).toBe(0);
    const e2 = (await call('GET', `/entities/${E}/entries/${m2.entryId}`)).body;
    const d2 = Lp3 - s2.rows[1].closing;
    if (d2 < 0) {
      expect(e2.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['76.01', -d2, 0], ['01.01', 0, -d2]]);
      expect(s3.rows.slice(2).map((x: any) => x.depreciation)).toEqual([dep(ca2 + d2, 1, 2), dep(ca2 + d2, 2, 2)]);
    }
    // posting after modification uses new terms; then lease is fully posted
    const p = await call('POST', `/entities/${E}/leases/post`, { through: '2026-05-31' });
    expect(p.body.entries.filter((x: any) => x.label.startsWith('Аренда Офис')).map((x: any) => x.label)).toEqual(['Аренда Офис 3', 'Аренда Офис 4']);
    expect((await mod({ date: '2026-04-30', payment: 1, annualRate: '1', termMonths: 5 })).body.error.code).toBe('LEASE_PERIODS');
  });

  it('decrease beyond the carrying amount goes to 91.01; zero difference → no entry', async () => {
    const X = await entity('ООО Убыток', 'ru');
    const b = { name: 'Авто', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-10', termMonths: 4, payment: 100_000, annualRate: '0' };
    const l = (await call('POST', `/entities/${X}/leases`, b)).body;
    expect(l.initialLiability).toBe(400_000);
    await call('POST', `/entities/${X}/leases/post`, { through: '2026-04-10' });
    // j = 3: closing 100 000, CA = 400 000 − 300 000 = 100 000; new liability 0? payment>0 → use rate 0, 1 month, payment 1 → L' = 1
    const zero = await call('POST', `/entities/${X}/leases/${l.id}/modify`, { date: '2026-02-10', payment: 100_000, annualRate: '0', termMonths: 4 });
    expect(zero.body.error.code).toBe('LEASE_PERIODS');
    // rows posted 1..3; modify at j = 3 with the same terms → Δ = 0, no entry
    const same = await call('POST', `/entities/${X}/leases/${l.id}/modify`, { date: '2026-04-10', payment: 100_000, annualRate: '0', termMonths: 4 });
    expect(same.status).toBe(200);
    expect(same.body.modifications[0]).toEqual({ date: '2026-04-10', payment: 100_000, annualRate: '0', termMonths: 4, liability: 100_000, difference: 0, entryId: null });
    // a book entry reducing the ROU carrying amount is irrelevant: CA comes from the schedule. Decrease by more than CA:
    // new term 5 → m = 2 with payment 10 → L' = 20, Δ = −99 980; CA = 100 000 → all to asset
    const dec = await call('POST', `/entities/${X}/leases/${l.id}/modify`, { date: '2026-04-10', payment: 10, annualRate: '0', termMonths: 5 });
    expect(dec.status).toBe(200);
    const e = (await call('GET', `/entities/${X}/entries/${dec.body.modifications[1].entryId}`)).body;
    expect(e.lines.map((x: any) => [x.account, x.debit, x.credit])).toEqual([['76', 99_980, 0], ['01', 0, 99_980]]);
    const s = (await call('GET', `/entities/${X}/leases/${l.id}/schedule`)).body.rows;
    expect(s.slice(3).map((x: any) => [x.opening, x.payment, x.depreciation])).toEqual([[20, 10, 10], [10, 10, 10]]);

    // second lease: CA smaller than |Δ| → remainder to 91.01
    const l2 = (await call('POST', `/entities/${X}/leases`, { ...b, name: 'Грузовик', termMonths: 2, payment: 50_000, startDate: '2026-01-20' })).body;
    await call('POST', `/entities/${X}/leases/post`, { through: '2026-02-20' });
    // j = 1: closing 50 000, CA = 100 000 − 50 000 = 50 000. Raise to 3 months total at 10 000 → L' = 20 000, Δ = −30 000 (to asset)
    const mod1 = await call('POST', `/entities/${X}/leases/${l2.id}/modify`, { date: '2026-02-20', payment: 10_000, annualRate: '0', termMonths: 3 });
    expect(mod1.body.modifications[0].difference).toBe(-30_000);
    // CA' = 20 000 over 2 months → 10 000 each. Post row 2 then modify at j = 2 upward then downward beyond CA
    await call('POST', `/entities/${X}/leases/post`, { through: '2026-03-20' });
    const up = await call('POST', `/entities/${X}/leases/${l2.id}/modify`, { date: '2026-03-20', payment: 5_000, annualRate: '0', termMonths: 3 });
    expect(up.body.modifications[1].difference).toBe(-5_000);
    // CA = 50 000 − 30 000 − 10 000 = 10 000 ≥ 5 000 → asset
    const ent = (await call('GET', `/entities/${X}/entries/${up.body.modifications[1].entryId}`)).body;
    expect(ent.lines.map((x: any) => [x.account, x.debit, x.credit])).toEqual([['76', 5_000, 0], ['01', 0, 5_000]]);
    // high rate: liability declines slower than the straight-line ROU → decrease beyond CA, remainder to 91.01
    const l3 = (await call('POST', `/entities/${X}/leases`, { ...b, name: 'Станок', termMonths: 2, payment: 10_000, annualRate: '99.9999', startDate: '2026-01-05' })).body;
    expect(l3.initialLiability).toBe(refPV(10_000, '99.9999', 2));
    await call('POST', `/entities/${X}/leases/post`, { through: '2026-02-05' });
    const s3 = (await call('GET', `/entities/${X}/leases/${l3.id}/schedule`)).body;
    const ca = s3.rouCost - s3.rows[0].depreciation;
    const L1 = refPV(1, '99.9999', 1);
    const d3 = L1 - s3.rows[0].closing;
    expect(-d3).toBeGreaterThan(ca);
    expect((await call('POST', `/entities/${X}/chart`, { code: '91.01.01', name: 'Sub' })).status).toBe(201);
    const nl = await call('POST', `/entities/${X}/leases/${l3.id}/modify`, { date: '2026-02-05', payment: 1, annualRate: '99.9999', termMonths: 2 });
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.01' });
    // a fresh entity without the sub-account
    const Y = await entity('ООО Прибыль', 'ru');
    const l4 = (await call('POST', `/entities/${Y}/leases`, { ...b, name: 'Станок', termMonths: 2, payment: 10_000, annualRate: '99.9999', startDate: '2026-01-05' })).body;
    await call('POST', `/entities/${Y}/leases/post`, { through: '2026-02-05' });
    const g = await call('POST', `/entities/${Y}/leases/${l4.id}/modify`, { date: '2026-02-05', payment: 1, annualRate: '99.9999', termMonths: 2 });
    expect(g.status).toBe(200);
    expect(g.body.modifications[0]).toMatchObject({ liability: L1, difference: d3 });
    const ge = (await call('GET', `/entities/${Y}/entries/${g.body.modifications[0].entryId}`)).body;
    expect(ge.lines.map((x: any) => [x.account, x.debit, x.credit])).toEqual([['76', -d3, 0], ['01', 0, ca], ['91.01', 0, -d3 - ca]]);
    const s4 = (await call('GET', `/entities/${Y}/leases/${l4.id}/schedule`)).body.rows;
    expect(s4[1]).toMatchObject({ opening: L1, depreciation: 0, closing: 0 });
    // closed year blocks the modification entry
    const l5 = (await call('POST', `/entities/${Y}/leases`, { ...b, name: 'Old', startDate: '2025-10-10', termMonths: 4 })).body;
    await call('POST', `/entities/${Y}/leases/post`, { through: '2025-11-10' });
    expect((await call('POST', `/entities/${Y}/close-year`, { year: 2025 })).status).toBe(200);
    const yc = await call('POST', `/entities/${Y}/leases/${l5.id}/modify`, { date: '2025-11-10', payment: 200_000, annualRate: '0', termMonths: 4 });
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
    expect((await call('GET', `/entities/${Y}/leases/${l5.id}`)).body.modifications).toEqual([]);
  });
});

describe('foreign-currency lease', () => {
  it('USD lease on RUB books', async () => {
    const E = await entity('ООО Валютная аренда', 'ru');
    await call('POST', `/entities/${E}/chart`, { code: '52.01', name: 'USD счёт', currency: 'USD' });
    await call('POST', `/entities/${E}/chart`, { code: '76.01', name: 'Аренда USD', currency: 'USD' });
    const b = { name: 'Dubai', assetAccount: '01', liabilityAccount: '76.01', cashAccount: '52.01', startDate: '2026-03-01', termMonths: 2, payment: 100_000, annualRate: '6' };
    expect((await call('POST', `/entities/${E}/leases`, { ...b, cashAccount: '51' })).status).toBe(400);
    const l = (await call('POST', `/entities/${E}/leases`, b)).body;
    expect(l.currency).toBe('USD');
    const L0 = refPV(100_000, '6', 2);
    expect(l.initialLiability).toBe(L0);
    const miss = await call('GET', `/entities/${E}/leases/${l.id}/schedule`);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-03-01' });
    expect((await call('GET', `/entities/${E}/leases/${l.id}/liability?date=2026-03-01`)).body.error.code).toBe('RATE_MISSING');
    expect((await call('POST', `/entities/${E}/leases/post`, { through: '2026-03-01' })).body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-03-01' });
    await rate('USD', '2026-03-01', '90');
    const s = (await call('GET', `/entities/${E}/leases/${l.id}/schedule`)).body;
    expect(s.rouCost).toBe(L0 * 90);
    // row 1 date has no rate yet (rates apply from their date onward, so 2026-04-01 uses 90 unless set)
    await rate('USD', '2026-04-01', '95.5');
    const p = await call('POST', `/entities/${E}/leases/post`, { through: '2026-04-01' });
    expect(p.status).toBe(200);
    const [rec, row] = p.body.entries;
    expect(rec.lines).toEqual([
      { account: '01', debit: L0 * 90, credit: 0, label: 'Признание аренды Dubai', partnerId: null, currency: 'RUB', currencyAmount: L0 * 90 },
      { account: '76.01', debit: 0, credit: L0 * 90, label: 'Признание аренды Dubai', partnerId: null, currency: 'USD', currencyAmount: L0 },
    ]);
    const r1 = s.rows[0];
    const k = (x: number) => Math.round(x * 95.5);
    expect(row.lines.map((x: any) => [x.account, x.debit, x.credit, x.currency, x.currencyAmount])).toEqual([
      ['91.02', k(r1.interest), 0, 'RUB', k(r1.interest)],
      ['76.01', 0, k(r1.interest), 'USD', r1.interest],
      ['76.01', k(r1.payment), 0, 'USD', r1.payment],
      ['52.01', 0, k(r1.payment), 'USD', r1.payment],
      ['91.02', r1.depreciation, 0, 'RUB', r1.depreciation],
      ['02', 0, r1.depreciation, 'RUB', r1.depreciation],
    ]);
    // closed year blocks posting
    expect((await call('POST', `/entities/${E}/close-year`, { year: 2026 })).status).toBe(200);
    const y = await call('POST', `/entities/${E}/leases/post`, { through: '2026-05-01' });
    expect(y.status).toBe(409);
    expect(y.body.error.code).toBe('YEAR_CLOSED');
  });
});

describe('posting checks and backup', () => {
  it('non-leaf accounts, reversal, backup/restore', async () => {
    const u = await api.user();
    const h = `/api/households/${await api.household(u.token, 'RUB')}`;
    const c = (m: string, p: string, body?: unknown) => api.call(m, `${h}${p}`, body, u.token);
    const E = (await c('POST', '/entities', { name: 'ООО Б', type: 'llc', taxId: null })).body.id;
    await c('PUT', `/entities/${E}/books`, { framework: 'ru', currency: 'RUB' });
    const l = (await c('POST', `/entities/${E}/leases`, { name: 'A', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-01', termMonths: 3, payment: 1_000, annualRate: '5' })).body;
    await c('POST', `/entities/${E}/chart`, { code: '02.01', name: 'Амортизация sub' });
    const nl = await c('POST', `/entities/${E}/leases/post`, { through: '2026-02-01' });
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '02' });
    expect((await c('GET', `/entities/${E}/entries`)).body).toEqual([]);
    // only the recognition can be posted
    const ok = await c('POST', `/entities/${E}/leases/post`, { through: '2026-01-31' });
    expect(ok.body.entries.length).toBe(1);
    // reversal is ordinary and does not affect the schedule
    expect((await c('POST', `/entities/${E}/entries/${ok.body.entries[0].id}/reverse`, { date: '2026-01-15' })).status).toBe(201);
    expect((await c('GET', `/entities/${E}/leases/post`)).status).toBe(404);
    const bk = await c('GET', '/backup');
    expect(bk.body.leases.length).toBe(1);
    expect(bk.body.leases[0].posted).toEqual([{ n: 0, entryId: ok.body.entries[0].id }]);
    const rs = await api.call('POST', '/api/households/restore', bk.body, u.token);
    expect(rs.status).toBe(201);
    const h2 = `/api/households/${rs.body.id}`;
    const E2 = (await api.call('GET', `${h2}/entities`, undefined, u.token)).body.find((e: any) => e.name === 'ООО Б').id;
    const ls = (await api.call('GET', `${h2}/entities/${E2}/leases`, undefined, u.token)).body;
    expect(ls.length).toBe(1);
    // CHANGE4 §4: restored as a new `create` change — version 1, postedThrough as in the copy
    expect(bk.body.leases[0]).toMatchObject({ version: 2, postedThrough: '2026-01-01' });
    expect(ls[0]).toEqual({ ...l, id: ls[0].id, entityId: E2, version: 1, postedThrough: '2026-01-01' });
    const old = { ...bk.body };
    delete old.leases;
    expect((await api.call('POST', '/api/households/restore', old, u.token)).status).toBe(201);
    const broken = { ...bk.body, leases: [{ ...bk.body.leases[0], posted: [{ n: 0, entryId: 'nope' }] }] };
    expect((await api.call('POST', '/api/households/restore', broken, u.token)).status).toBe(400);
  });
});

import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

async function hh() {
  const h = await setupHousehold(ts);
  setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
  return { ...h, api };
}

// ---- independent reference (fractions as [n, d] BigInt) ----
type F = [bigint, bigint];
const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  while (b) [a, b] = [b, a % b];
  return a;
};
const nf = (n: bigint, d: bigint): F => {
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return [n / g, d / g];
};
const fm = (a: F, b: F) => nf(a[0] * b[0], a[1] * b[1]);
const fa = (a: F, b: F) => nf(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const fd = (a: F, b: F) => nf(a[0] * b[1], a[1] * b[0]);
const halfUp = (a: F) => {
  // floor(a + 1/2)
  const n = 2n * a[0] + a[1];
  const d = 2n * a[1];
  return n >= 0n ? n / d : -((-n + d - 1n) / d);
};
const pctRate = (s: string): F => {
  const [i, f = ''] = s.split('.');
  return nf(BigInt(i + f), 10n ** BigInt(f.length) * 1200n);
};
const fpow = (a: F, m: number): F => {
  let r: F = [1n, 1n];
  for (let i = 0; i < m; i++) r = fm(r, a);
  return r;
};
const ann = (B: bigint, r: F, m: number) => {
  if (r[0] === 0n) return halfUp(nf(B, BigInt(m)));
  const f = fpow(fa(r, [1n, 1n]), m);
  return halfUp(fd(fm(fm([B, 1n], r), f), fa(f, [-1n, 1n])));
};
const addM = (date: string, k: number) => {
  const y = +date.slice(0, 4);
  const m = +date.slice(5, 7);
  const d = +date.slice(8, 10);
  const t = y * 12 + m - 1 + k;
  const ny = Math.floor(t / 12);
  const nm = (t % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`;
};
function refSchedule(l: { principal: number; annualRate: string; termMonths: number; firstPaymentDate: string; extra: { date: string; amount: number }[]; rateChanges: { date: string; annualRate: string }[] }) {
  let B = BigInt(l.principal);
  let r = pctRate(l.annualRate);
  let A = ann(B, r, l.termMonths);
  const payment = Number(A);
  const rows: any[] = [];
  let prev: string | null = null;
  let ti = 0n;
  let tp = 0n;
  for (let k = 1; k <= l.termMonths; k++) {
    const d = addM(l.firstPaymentDate, k - 1);
    const inW = (x: string) => x <= d && (prev === null || x > prev);
    const rc = l.rateChanges.filter((c) => inW(c.date)).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (rc.length) {
      r = pctRate(rc[rc.length - 1].annualRate);
      A = ann(B, r, l.termMonths - k + 1);
    }
    const I = halfUp(fm([B, 1n], r));
    let pay: bigint;
    let ex = 0n;
    let bal: bigint;
    if (k === l.termMonths) {
      pay = B + I;
      bal = 0n;
    } else {
      pay = A < B + I ? A : B + I;
      const B1 = B + I - pay;
      const E = l.extra.filter((e) => inW(e.date)).reduce((s, e) => s + BigInt(e.amount), 0n);
      ex = E < B1 ? E : B1;
      bal = B1 - ex;
    }
    rows.push({ n: k, date: d, payment: Number(pay), interest: Number(I), principal: Number(pay - I), extra: Number(ex), balance: Number(bal) });
    ti += I;
    tp += pay + ex;
    B = bal;
    prev = d;
    if (bal === 0n) break;
  }
  return { payment, rows, totalInterest: Number(ti), totalPaid: Number(tp), payoffDate: rows[rows.length - 1].date };
}

const L = (o: Record<string, unknown> = {}) => ({ name: 'Loan', principal: 100000, annualRate: '6', termMonths: 12, firstPaymentDate: '2026-01-31', extra: [], rateChanges: [], ...o });

describe('LOANS contract', () => {
  it('entity shape, annualRate as given, sorting of extra/rateChanges, validation', async () => {
    const { api } = await hh();
    let r = await api('POST', '/loans', L({ annualRate: '5.2500', extra: [{ date: '2026-05-01', amount: 2 }, { date: '2026-03-01', amount: 1 }, { date: '2026-05-01', amount: 3 }], rateChanges: [{ date: '2026-09-01', annualRate: '7' }, { date: '2026-02-01', annualRate: '01.5' }] }));
    expect(r.status).toBe(201);
    expect(r.body.annualRate).toBe('5.2500');
    expect(r.body.extra).toEqual([{ date: '2026-03-01', amount: 1 }, { date: '2026-05-01', amount: 2 }, { date: '2026-05-01', amount: 3 }]);
    expect(r.body.rateChanges).toEqual([{ date: '2026-02-01', annualRate: '01.5' }, { date: '2026-09-01', annualRate: '7' }]);
    expect(Object.keys(r.body).sort()).toEqual(expect.arrayContaining(['id', 'name', 'principal', 'annualRate', 'termMonths', 'firstPaymentDate', 'extra', 'rateChanges', 'version']));
    const bad = [
      { annualRate: '100' },
      { annualRate: '1.23456' },
      { annualRate: '.5' },
      { annualRate: '-1' },
      { principal: 1.5 },
      { termMonths: 1.5 },
      { firstPaymentDate: '2026-02-30' },
      { extra: Array.from({ length: 101 }, () => ({ date: '2026-01-01', amount: 1 })) },
      { rateChanges: Array.from({ length: 51 }, (_, i) => ({ date: addM('2026-01-01', i), annualRate: '1' })) },
      { name: '   ' },
      { name: 'x'.repeat(51) },
    ];
    for (const b of bad) {
      r = await api('POST', '/loans', L(b));
      expect(r.status, JSON.stringify(b).slice(0, 80)).toBe(400);
    }
    expect((await api('POST', '/loans', L({ extra: Array.from({ length: 100 }, () => ({ date: '2026-01-01', amount: 1 })) }))).status).toBe(201);
    expect((await api('GET', `/loans/${crypto.randomUUID()}/schedule`)).status).toBe(404);
  });

  it('annuity hand-computed: 0% rate, half-up rounding, last row k=termMonths', async () => {
    const { api } = await hh();
    // 0%: 1000 / 3 = 333.33 → 333 ; rows 333, 333, last = 334
    let l = (await api('POST', '/loans', L({ principal: 1000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-01-31' }))).body;
    let r = await api('GET', `/loans/${l.id}/schedule`);
    expect(r.body).toEqual({
      payment: 333,
      rows: [
        { n: 1, date: '2026-01-31', payment: 333, interest: 0, principal: 333, extra: 0, balance: 667 },
        { n: 2, date: '2026-02-28', payment: 333, interest: 0, principal: 333, extra: 0, balance: 334 },
        { n: 3, date: '2026-03-31', payment: 334, interest: 0, principal: 334, extra: 0, balance: 0 },
      ],
      totalInterest: 0,
      totalPaid: 1000,
      payoffDate: '2026-03-31',
    });
    // 0%: 1001 / 2 = 500.5 → 501 (half up)
    l = (await api('POST', '/loans', L({ principal: 1001, annualRate: '0', termMonths: 2, firstPaymentDate: '2024-01-30' }))).body;
    r = await api('GET', `/loans/${l.id}/schedule`);
    expect(r.body.payment).toBe(501);
    expect(r.body.rows.map((x: any) => [x.date, x.payment])).toEqual([['2024-01-30', 501], ['2024-02-29', 500]]);
    // single month: pay = B + I ; 12%: I = 100000 * 0.01 = 1000
    l = (await api('POST', '/loans', L({ principal: 100000, annualRate: '12', termMonths: 1 }))).body;
    r = await api('GET', `/loans/${l.id}/schedule`);
    expect(r.body).toMatchObject({ payment: 101000, totalInterest: 1000, totalPaid: 101000 });
    // interest half-up: B=50, r=1%/month → 0.5 → 1
    l = (await api('POST', '/loans', L({ principal: 50, annualRate: '12', termMonths: 1 }))).body;
    r = await api('GET', `/loans/${l.id}/schedule`);
    expect(r.body.rows[0]).toMatchObject({ interest: 1, payment: 51 });
  });

  it('extras window (d_{k-1}, d_k], before first row counts in row 1, payoff early, after last ignored', async () => {
    const { api } = await hh();
    const l = (
      await api(
        'POST',
        '/loans',
        L({
          principal: 1200,
          annualRate: '0',
          termMonths: 12,
          firstPaymentDate: '2026-01-15',
          extra: [
            { date: '2025-12-01', amount: 100 }, // → row1
            { date: '2026-01-15', amount: 50 }, // = d1 → row1
            { date: '2026-01-16', amount: 10 }, // → row2
            { date: '2026-03-15', amount: 5000 }, // → row3, capped to B1 → payoff
            { date: '2026-06-01', amount: 7 }, // after last row → ignored
          ],
        }),
      )
    ).body;
    const r = await api('GET', `/loans/${l.id}/schedule`);
    expect(r.body.rows).toEqual([
      { n: 1, date: '2026-01-15', payment: 100, interest: 0, principal: 100, extra: 150, balance: 950 },
      { n: 2, date: '2026-02-15', payment: 100, interest: 0, principal: 100, extra: 10, balance: 840 },
      { n: 3, date: '2026-03-15', payment: 100, interest: 0, principal: 100, extra: 740, balance: 0 },
    ]);
    expect(r.body).toMatchObject({ payment: 100, totalInterest: 0, totalPaid: 1200, payoffDate: '2026-03-15' });
  });

  it('rate change re-annuitizes with remaining term; latest change in window wins', async () => {
    const { api } = await hh();
    // 0% → 12% at row 3 (window (d2, d3]) : B after 2 rows of 1200/12=100 → 1000; A = annuity(1000, 1%, 10)
    const l = (
      await api(
        'POST',
        '/loans',
        L({
          principal: 1200,
          annualRate: '0',
          termMonths: 12,
          firstPaymentDate: '2026-01-31',
          rateChanges: [
            { date: '2026-03-01', annualRate: '24' },
            { date: '2026-03-31', annualRate: '12' },
          ],
        }),
      )
    ).body;
    const r = await api('GET', `/loans/${l.id}/schedule`);
    // annuity(1000, 0.01, 10) = 105.58 → 106
    expect(r.body.payment).toBe(100);
    expect(r.body.rows[2]).toEqual({ n: 3, date: '2026-03-31', payment: 106, interest: 10, principal: 96, extra: 0, balance: 904 });
    expect(r.body).toEqual(refSchedule({ ...l }));
  });

  it('reference-model comparison on random loans; PATCH whole field; loan balance in networth', async () => {
    const { api } = await hh();
    let seed = 777;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648);
    for (let i = 0; i < 25; i++) {
      const term = 1 + Math.floor(rnd() * 60);
      const day = 1 + Math.floor(rnd() * 31);
      const fpd = `2026-${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(Math.min(day, 28 + (day > 28 ? 0 : 0))).padStart(2, '0')}`;
      const rate = rnd() < 0.15 ? '0' : `${Math.floor(rnd() * 30)}.${String(Math.floor(rnd() * 10000)).padStart(4, '0')}`.replace(/\.?0+$/, '') || '0';
      const extra = Array.from({ length: Math.floor(rnd() * 5) }, () => ({ date: addM('2026-01-01', Math.floor(rnd() * term + 1)).slice(0, 8) + String(1 + Math.floor(rnd() * 28)).padStart(2, '0'), amount: 1 + Math.floor(rnd() * 50000) }));
      const rcDates = new Set<string>();
      const rateChanges = Array.from({ length: Math.floor(rnd() * 4) }, () => ({ date: addM('2026-01-01', Math.floor(rnd() * term + 1)).slice(0, 8) + String(1 + Math.floor(rnd() * 28)).padStart(2, '0'), annualRate: String(Math.floor(rnd() * 25)) })).filter((x) => !rcDates.has(x.date) && rcDates.add(x.date));
      const body = L({ principal: 1 + Math.floor(rnd() * 5000000), annualRate: rate, termMonths: term, firstPaymentDate: fpd, extra, rateChanges });
      const c = await api('POST', '/loans', body);
      expect(c.status, JSON.stringify(body)).toBe(201);
      const r = await api('GET', `/loans/${c.body.id}/schedule`);
      expect(r.body, JSON.stringify(body)).toEqual(refSchedule(c.body));
    }
    // day clamping from firstPaymentDate (not from previous row)
    const l = (await api('POST', '/loans', L({ firstPaymentDate: '2026-01-31', termMonths: 4 }))).body;
    let r = await api('GET', `/loans/${l.id}/schedule`);
    expect(r.body.rows.map((x: any) => x.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    r = await api('PATCH', `/loans/${l.id}`, { extra: [{ date: '2026-02-01', amount: 10 }] });
    expect(r.status).toBe(200);
    r = await api('PATCH', `/loans/${l.id}`, { rateChanges: [{ date: '2026-02-01', annualRate: '3' }] });
    expect(r.body.extra).toEqual([{ date: '2026-02-01', amount: 10 }]);
    expect((await api('GET', `/loans/${l.id}/schedule`)).body).toEqual(refSchedule(r.body));
  });

  it('balance on date for networth: principal before first row, last row balance otherwise', async () => {
    const { api } = await hh();
    await api('POST', '/loans', L({ principal: 3000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-02-15' }));
    const r = await api('GET', '/reports/networth?from=2026-01&to=2026-05');
    expect(r.body.months.map((m: any) => m.value)).toEqual([-3000, -2000, -1000, 0, 0]);
  });

  it('sync of loans: create/update/delete; changes, snapshot, backup', async () => {
    const { api } = await hh();
    const id = crypto.randomUUID();
    let r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'loan', action: 'create', id, data: L({ name: 'S' }) }] });
    expect(r.body.results[0].status).toBe('applied');
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '2', entity: 'loan', action: 'update', id, baseVersion: 1, data: { termMonths: 6 } }] });
    expect(r.body.results[0].status).toBe('applied');
    expect((await api('GET', `/loans/${id}`)).body).toMatchObject({ termMonths: 6, version: 2 });
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '3', entity: 'loan', action: 'update', id, baseVersion: 2, data: { annualRate: '123' } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    const ch = (await api('GET', '/changes?since=0')).body;
    expect(ch.changes.some((c: any) => c.entity === 'loan' && c.id === id)).toBe(true);
    const snap = (await api('GET', `/snapshot?seq=${ch.cursor}`)).body;
    expect(snap.loans.length).toBe(1);
    const b = (await api('GET', '/backup')).body;
    expect(b.loans[0].version).toBeUndefined();
    expect(b.loans[0].name).toBe('S');
  });
});

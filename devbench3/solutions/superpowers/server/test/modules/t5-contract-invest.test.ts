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

async function hh(base = 'USD', family = true) {
  const h = await setupHousehold(ts, base);
  if (family) setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
  return { ...h, api };
}

const T = (accountId: string, date: string, symbol: string, side: 'buy' | 'sell', quantity: string, price: number, fee?: number) => ({
  accountId,
  date,
  symbol,
  side,
  quantity,
  price,
  ...(fee !== undefined ? { fee } : {}),
});

// ---- independent reference model (BigInt micro-units) ----
const MICRO = 1000000n;
const toMicro = (s: string) => {
  const [i, f = ''] = s.split('.');
  return BigInt(i) * MICRO + BigInt(f.padEnd(6, '0'));
};
const fmtQ = (m: bigint) => `${m / MICRO}.${(m % MICRO).toString().padStart(6, '0')}`;
/** round(n/d) half away from zero, n,d > 0 or n<0 */
const rdiv = (n: bigint, d: bigint) => {
  const neg = n < 0n !== d < 0n;
  const a = n < 0n ? -n : n;
  const b = d < 0n ? -d : d;
  const r = (2n * a + b) / (2n * b);
  return neg ? -r : r;
};
const cashOf = (q: string, price: number) => rdiv(toMicro(q) * BigInt(price), MICRO);

function refHoldings(trades: Array<ReturnType<typeof T>>, prices: Array<{ symbol: string; date: string; price: number }>, asOf: string) {
  const order = trades.map((t, i) => ({ t, i })).filter((x) => x.t.date <= asOf).sort((a, b) => (a.t.date < b.t.date ? -1 : a.t.date > b.t.date ? 1 : a.i - b.i));
  const lots = new Map<string, Array<{ date: string; q: bigint; c: bigint }>>();
  let realized = 0n;
  for (const { t } of order) {
    const q = toMicro(t.quantity);
    const c = cashOf(t.quantity, t.price);
    const fee = BigInt(t.fee ?? 0);
    const l = lots.get(t.symbol) ?? [];
    lots.set(t.symbol, l);
    if (t.side === 'buy') l.push({ date: t.date, q, c: c + fee });
    else {
      let rest = q;
      let rem = 0n;
      while (rest > 0n) {
        const lot = l[0];
        const x = rest < lot.q ? rest : lot.q;
        const take = x === lot.q ? lot.c : rdiv(x * lot.c, lot.q);
        rem += take;
        lot.q -= x;
        lot.c -= take;
        rest -= x;
        if (lot.q === 0n) l.shift();
      }
      realized += c - fee - rem;
    }
  }
  const positions = [...lots.keys()]
    .sort()
    .filter((s) => lots.get(s)!.reduce((a, l) => a + l.q, 0n) > 0n)
    .map((s) => {
      const l = lots.get(s)!;
      const qty = l.reduce((a, x) => a + x.q, 0n);
      const cost = l.reduce((a, x) => a + x.c, 0n);
      let pr: number | null = null;
      let pd = '';
      for (const p of prices) if (p.symbol === s && p.date <= asOf && p.date > pd) { pr = p.price; pd = p.date; }
      const mv = pr === null ? null : Number(rdiv(qty * BigInt(pr), MICRO));
      return {
        symbol: s,
        quantity: fmtQ(qty),
        cost: Number(cost),
        price: pr,
        marketValue: mv,
        unrealized: mv === null ? null : mv - Number(cost),
        lots: l.map((x) => ({ date: x.date, quantity: fmtQ(x.q), cost: Number(x.c) })),
      };
    });
  return { asOf, positions, realized: Number(realized) };
}

describe('INVEST contract', () => {
  it('PLAN_REQUIRED on non-family plan', async () => {
    const { acc, api } = await hh('USD', false);
    const a = await acc('B');
    const r = await api('POST', '/trades', T(a.id, '2026-01-01', 'X', 'buy', '1', 100));
    expect(r.status).toBe(402);
    expect(r.body.error.code).toBe('PLAN_REQUIRED');
  });

  it('quantity formatting and cash rounding half away from zero', async () => {
    const { acc, api } = await hh();
    const a = await acc('B', 'USD', 0);
    let r = await api('POST', '/trades', T(a.id, '2026-01-01', 'X', 'buy', '1.5', 333));
    expect(r.status).toBe(201);
    expect(r.body.quantity).toBe('1.500000');
    expect(r.body.fee).toBe(0);
    // 1.5 * 333 = 499.5 → 500
    expect((await api('GET', `/accounts/${a.id}/balance`)).body.balance).toBe(-500);
    r = await api('POST', '/trades', T(a.id, '2026-01-02', 'X', 'sell', '0.000001', 1));
    expect(r.status).toBe(201);
    expect(r.body.quantity).toBe('0.000001');
    // cash 0.000001 → 0; sell with fee 0 → +0
    expect((await api('GET', `/accounts/${a.id}/balance`)).body.balance).toBe(-500);
    r = await api('POST', '/trades', T(a.id, '2026-01-03', 'X', 'sell', '0.5', 3, 2));
    // cash 1.5 → 2; +(2 - 2) = 0
    expect(r.status).toBe(201);
    expect((await api('GET', `/accounts/${a.id}/balance`)).body.balance).toBe(-500);
    r = await api('POST', '/trades', T(a.id, '2026-01-03', 'X', 'sell', '0.25', 1, 5));
    // cash 0.25 → 0; +(0 - 5) = −5
    expect((await api('GET', `/accounts/${a.id}/balance`)).body.balance).toBe(-505);
    for (const q of ['0', '0.0', '0.000000', '-1', '1.', '.5', '1e3', ' 1', '1.0000001']) {
      r = await api('POST', '/trades', T(a.id, '2026-01-05', 'X', 'buy', q, 1));
      expect(r.status, q).toBe(400);
    }
    r = await api('POST', '/trades', T(a.id, '2026-01-05', 'X', 'buy', '007.10', 1));
    expect(r.body.quantity).toBe('7.100000');
    for (const s of ['1A', 'A_B', 'ABCDEFGHIJK', '', 'a']) {
      r = await api('POST', '/trades', T(a.id, '2026-01-05', s, 'buy', '1', 1));
      expect(r.status, s).toBe(400);
    }
    r = await api('POST', '/trades', T(a.id, '2026-01-05', 'A.B9CDEFGH', 'buy', '1', 1));
    expect(r.status).toBe(201);
    expect((await api('POST', '/trades', { ...T(a.id, '2026-01-05', 'X', 'buy', '1', 1), price: 1.5 })).status).toBe(400);
    expect((await api('POST', '/trades', { ...T(a.id, '2026-01-05', 'X', 'buy', '1', 1), fee: 0.5 })).status).toBe(400);
  });

  it('FIFO partial lot cost rounding and realized', async () => {
    const { acc, api } = await hh();
    const a = await acc('B', 'USD', 0);
    // lot1: 3 @ 100 fee 1 → cost 301 ; lot2: 2 @ 150 fee 0 → 300
    await api('POST', '/trades', T(a.id, '2026-01-01', 'X', 'buy', '3', 100, 1));
    await api('POST', '/trades', T(a.id, '2026-01-02', 'X', 'buy', '2', 150));
    // sell 1: x=1 of (3, 301) → 1*301/3 = 100.333 → 100 ; lot (2, 201)
    await api('POST', '/trades', T(a.id, '2026-01-03', 'X', 'sell', '1', 200, 3));
    // sell 2.5: take (2,201) full =201; then 0.5 of (2,300) → 75 ; lot2 (1.5, 225)
    await api('POST', '/trades', T(a.id, '2026-01-04', 'X', 'sell', '2.5', 120));
    let r = await api('GET', `/accounts/${a.id}/holdings?asOf=2026-01-31`);
    expect(r.status).toBe(200);
    // realized: (200-3-100)=97 ; (300-0-276)=24 → 121
    expect(r.body).toEqual({
      asOf: '2026-01-31',
      positions: [{ symbol: 'X', quantity: '1.500000', cost: 225, price: null, marketValue: null, unrealized: null, lots: [{ date: '2026-01-02', quantity: '1.500000', cost: 225 }] }],
      realized: 121,
    });
    // half rounding: lot (3, 301) take 1.5 → 150.5 → 151
    const b = await acc('C', 'USD', 0);
    await api('POST', '/trades', T(b.id, '2026-01-01', 'Y', 'buy', '3', 100, 1));
    await api('POST', '/trades', T(b.id, '2026-01-02', 'Y', 'sell', '1.5', 100));
    r = await api('GET', `/accounts/${b.id}/holdings?asOf=2026-01-02`);
    expect(r.body.positions[0].lots).toEqual([{ date: '2026-01-01', quantity: '1.500000', cost: 150 }]);
    expect(r.body.realized).toBe(150 - 151);
    // asOf filter: realized only counts sales ≤ asOf
    r = await api('GET', `/accounts/${b.id}/holdings?asOf=2026-01-01`);
    expect(r.body.realized).toBe(0);
    expect(r.body.positions[0].quantity).toBe('3.000000');
    // fully sold symbol disappears
    await api('POST', '/trades', T(b.id, '2026-01-03', 'Y', 'sell', '1.5', 100));
    r = await api('GET', `/accounts/${b.id}/holdings?asOf=2026-01-03`);
    expect(r.body.positions).toEqual([]);
  });

  it('same-date ordering by creation; back-dated create/delete INSUFFICIENT_QUANTITY leaves state unchanged', async () => {
    const { acc, api } = await hh();
    const a = await acc('B', 'USD', 0);
    // same date: sell created before buy on same day → sell first → insufficient
    let r = await api('POST', '/trades', T(a.id, '2026-02-01', 'X', 'sell', '1', 1));
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    const b1 = (await api('POST', '/trades', T(a.id, '2026-02-01', 'X', 'buy', '2', 10))).body;
    const s1 = (await api('POST', '/trades', T(a.id, '2026-02-01', 'X', 'sell', '2', 10))).body;
    expect(s1.id).toBeTruthy();
    // a later buy then a back-dated sell before it
    const b2 = (await api('POST', '/trades', T(a.id, '2026-03-01', 'X', 'buy', '1', 10))).body;
    await api('POST', '/trades', T(a.id, '2026-03-02', 'X', 'sell', '1', 10));
    r = await api('POST', '/trades', T(a.id, '2026-02-15', 'X', 'sell', '0.5', 10));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    // delete b2 → the 03-02 sell becomes impossible
    r = await api('DELETE', `/trades/${b2.id}`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    r = await api('DELETE', `/trades/${b1.id}`);
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    r = await api('GET', `/trades?accountId=${a.id}`);
    expect(r.body.length).toBe(4);
    expect(r.body.map((t: any) => t.id).slice(0, 2)).toEqual([b1.id, s1.id]);
    // other symbol independent
    r = await api('POST', '/trades', T(a.id, '2026-01-01', 'Y', 'sell', '1', 1));
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    // GET by id / 404
    expect((await api('GET', `/trades/${b1.id}`)).body).toMatchObject({ id: b1.id, quantity: '2.000000', version: 1 });
    expect((await api('GET', `/trades/${crypto.randomUUID()}`)).status).toBe(404);
    // PATCH even same-valued different field → VALIDATION
    r = await api('PATCH', `/trades/${b1.id}`, { quantity: '3' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
  });

  it('balance asOf includes trades; networth includes market value; PRICE_MISSING precedes RATE_MISSING', async () => {
    const { acc, api } = await hh('USD');
    const e = await acc('EurBroker', 'EUR', 0);
    await api('POST', '/trades', T(e.id, '2026-01-15', 'X', 'buy', '2', 1000, 10));
    await api('POST', '/trades', T(e.id, '2026-02-15', 'Y', 'buy', '1', 500));
    expect((await api('GET', `/accounts/${e.id}/balance?asOf=2026-01-14`)).body.balance).toBe(0);
    expect((await api('GET', `/accounts/${e.id}/balance?asOf=2026-01-15`)).body.balance).toBe(-2010);
    expect((await api('GET', `/accounts/${e.id}/balance?asOf=2026-02-15`)).body.balance).toBe(-2510);
    // no prices, no rates → PRICE_MISSING earliest date first
    let r = await api('GET', '/reports/networth?from=2026-01&to=2026-02');
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'X', date: '2026-01-31' });
    await api('PUT', '/prices/X/2026-01-31', { price: 1100 });
    r = await api('GET', '/reports/networth?from=2026-01&to=2026-02');
    expect(r.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'Y', date: '2026-02-28' });
    await api('PUT', '/prices/Y/2026-02-01', { price: 400 });
    r = await api('GET', '/reports/networth?from=2026-01&to=2026-02');
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR' });
    await api('PUT', '/rates/EUR/2026-01-01', { rate: '1.5' });
    r = await api('GET', '/reports/networth?from=2026-01&to=2026-02');
    expect(r.status).toBe(200);
    // Jan: -2010 + 2200 = 190 EUR → 285 ; Feb: -2510 + 2200 + 400 = 90 → 135
    expect(r.body.months.map((m: any) => m.value)).toEqual([285, 135]);
    // several symbols same date → alphabetical first
    const b = await acc('B2', 'USD', 0);
    await api('POST', '/trades', T(b.id, '2026-03-01', 'ZZ', 'buy', '1', 1));
    await api('POST', '/trades', T(b.id, '2026-03-01', 'AA', 'buy', '1', 1));
    r = await api('GET', '/reports/networth?from=2026-03&to=2026-03');
    expect(r.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'AA', date: '2026-03-31' });
  });

  it('prices CRUD, validation, ordering, period guards, reconciled guard', async () => {
    const { acc, api } = await hh();
    expect((await api('PUT', '/prices/X/2026-01-01', { price: 0 })).status).toBe(400);
    expect((await api('PUT', '/prices/x/2026-01-01', { price: 1 })).status).toBe(400);
    expect((await api('PUT', '/prices/X/2026-13-01', { price: 1 })).status).toBe(400);
    expect((await api('PUT', '/prices/X/2026-01-01', { price: 1.5 })).status).toBe(400);
    await api('PUT', '/prices/B/2026-01-02', { price: 2 });
    await api('PUT', '/prices/A/2026-01-03', { price: 3 });
    await api('PUT', '/prices/A/2026-01-01', { price: 1 });
    let r = await api('PUT', '/prices/A/2026-01-01', { price: 5 });
    expect(r.body).toEqual({ symbol: 'A', date: '2026-01-01', price: 5 });
    r = await api('GET', '/prices');
    expect(r.body).toEqual([
      { symbol: 'A', date: '2026-01-01', price: 5 },
      { symbol: 'A', date: '2026-01-03', price: 3 },
      { symbol: 'B', date: '2026-01-02', price: 2 },
    ]);
    // price on date uses greatest date ≤ D
    const a = await acc('Br', 'USD', 0);
    await api('POST', '/trades', T(a.id, '2026-01-01', 'A', 'buy', '3', 1));
    r = await api('GET', `/accounts/${a.id}/holdings?asOf=2026-01-02`);
    expect(r.body.positions[0]).toMatchObject({ price: 5, marketValue: 15, unrealized: 12 });
    // changes do not include prices
    r = await api('GET', '/changes?since=0');
    expect(r.body.changes.some((c: any) => c.entity === 'price')).toBe(false);
    // period closed
    expect((await api('PUT', '/period', { closedThrough: '2026-01' })).status).toBe(200);
    expect((await api('PUT', '/prices/A/2026-01-05', { price: 1 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('DELETE', '/prices/A/2026-01-03')).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('POST', '/trades', T(a.id, '2026-01-10', 'A', 'buy', '1', 1))).body.error.code).toBe('PERIOD_CLOSED');
    const t1 = (await api('GET', `/trades?accountId=${a.id}`)).body[0];
    expect((await api('DELETE', `/trades/${t1.id}`)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('PUT', '/prices/A/2026-02-05', { price: 1 })).status).toBe(200);
    // reconciled
    await api('PUT', '/period', { closedThrough: null });
    const b = await acc('Rec', 'USD', 0);
    const tb = (await api('POST', '/trades', T(b.id, '2026-02-01', 'A', 'buy', '1', 1))).body;
    const bad = await api('POST', `/accounts/${b.id}/reconcile`, { date: '2026-02-10', balance: 0 });
    expect(bad.status).toBe(422);
    expect(bad.body.error).toMatchObject({ code: 'RECONCILE_MISMATCH', expected: -1, difference: 1 });
    const rr = await api('POST', `/accounts/${b.id}/reconcile`, { date: '2026-02-10', balance: -1 });
    expect(rr.status).toBe(200);
    {
      expect((await api('POST', '/trades', T(b.id, '2026-02-05', 'A', 'buy', '1', 1))).body.error.code).toBe('RECONCILED');
      expect((await api('DELETE', `/trades/${tb.id}`)).body.error.code).toBe('RECONCILED');
      expect((await api('POST', '/trades', T(b.id, '2026-02-11', 'A', 'buy', '1', 1))).status).toBe(201);
    }
  });

  it('sync: create, immutable update rejected VALIDATION, delete; INSUFFICIENT_QUANTITY rejected', async () => {
    const { acc, api } = await hh();
    const a = await acc('B', 'USD', 0);
    const id = crypto.randomUUID();
    let r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'trade', action: 'create', id, data: T(a.id, '2026-01-01', 'X', 'buy', '1.25', 100) }] });
    expect(r.body.results[0].status).toBe('applied');
    expect((await api('GET', `/trades/${id}`)).body.quantity).toBe('1.250000');
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '2', entity: 'trade', action: 'update', id, baseVersion: 1, data: { fee: 1 } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '3', entity: 'trade', action: 'create', id: crypto.randomUUID(), data: T(a.id, '2025-12-01', 'X', 'sell', '1', 100) }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'INSUFFICIENT_QUANTITY' });
    r = await api('GET', '/changes?since=0');
    const ch = r.body.changes.find((c: any) => c.entity === 'trade');
    expect(ch.data).toMatchObject({ id, quantity: '1.250000', price: 100, fee: 0, side: 'buy', symbol: 'X' });
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '4', entity: 'trade', action: 'delete', id, baseVersion: 1 }] });
    expect(r.body.results[0].status).toBe('applied');
    expect((await api('GET', `/trades/${id}`)).status).toBe(404);
  });

  it('reference-model comparison on random scenarios', async () => {
    const { acc, api } = await hh();
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648);
    const prices: Array<{ symbol: string; date: string; price: number }> = [];
    for (let s = 0; s < 4; s++) {
      const a = await acc(`R${s}`, 'USD', 0);
      const accepted: Array<ReturnType<typeof T>> = [];
      for (let i = 0; i < 25; i++) {
        const sym = ['A', 'B'][Math.floor(rnd() * 2)];
        const day = 1 + Math.floor(rnd() * 28);
        const date = `2026-01-${String(day).padStart(2, '0')}`;
        const side = rnd() < 0.55 ? 'buy' : 'sell';
        const qm = 1 + Math.floor(rnd() * 3000000);
        const qty = fmtQ(BigInt(qm)).replace(/0+$/, '').replace(/\.$/, '');
        const t = T(a.id, date, sym, side, qty, 1 + Math.floor(rnd() * 999), Math.floor(rnd() * 3));
        const r = await api('POST', '/trades', t);
        // decide by reference
        let ok = true;
        try {
          refHoldings([...accepted, t].map((x) => x), [], '9999-12-31');
          // check chronology non-negative at every point
          const all = [...accepted, t].map((x, i2) => ({ x, i2 })).sort((p, q) => (p.x.date < q.x.date ? -1 : p.x.date > q.x.date ? 1 : p.i2 - q.i2));
          const held = new Map<string, bigint>();
          for (const { x } of all) {
            const v = (held.get(x.symbol) ?? 0n) + (x.side === 'buy' ? toMicro(x.quantity) : -toMicro(x.quantity));
            if (v < 0n) ok = false;
            held.set(x.symbol, v);
          }
        } catch {
          ok = false;
        }
        expect(r.status, JSON.stringify(t)).toBe(ok ? 201 : 409);
        if (ok) accepted.push(t);
        if (rnd() < 0.3) {
          const p = { symbol: sym, date, price: 1 + Math.floor(rnd() * 999) };
          expect((await api('PUT', `/prices/${p.symbol}/${p.date}`, { price: p.price })).status).toBe(200);
          const k = prices.findIndex((x) => x.symbol === p.symbol && x.date === p.date);
          if (k >= 0) prices[k] = p;
          else prices.push(p);
        }
      }
      for (const asOf of ['2026-01-07', '2026-01-15', '2026-01-28']) {
        const r = await api('GET', `/accounts/${a.id}/holdings?asOf=${asOf}`);
        expect({ r: r.body, p: (await api('GET', '/prices')).body }).toEqual({ r: refHoldings(accepted, prices, asOf), p: [...prices].sort((x, y) => (x.symbol + x.date < y.symbol + y.date ? -1 : 1)) });
        expect(r.body).toEqual(refHoldings(accepted, prices, asOf));
      }
      const bal = accepted.reduce((s2, t) => {
        const c = Number(cashOf(t.quantity, t.price));
        return s2 + (t.side === 'buy' ? -(c + (t.fee ?? 0)) : c - (t.fee ?? 0));
      }, 0);
      expect((await api('GET', `/accounts/${a.id}/balance`)).body.balance).toBe(bal);
    }
  });

  it('backup/snapshot presence', async () => {
    const { acc, api } = await hh();
    const a = await acc('B', 'USD', 0);
    await api('POST', '/trades', T(a.id, '2026-01-01', 'X', 'buy', '1', 100));
    await api('PUT', '/prices/X/2026-01-01', { price: 120 });
    const cur = (await api('GET', '/changes?since=0')).body.cursor;
    const snap = (await api('GET', `/snapshot?seq=${cur}`)).body;
    expect(snap.trades[0]).toMatchObject({ symbol: 'X', quantity: '1.000000', version: 1 });
    const b = (await api('GET', '/backup')).body;
    expect(b.trades[0].version).toBeUndefined();
    expect(b.prices).toEqual([{ symbol: 'X', date: '2026-01-01', price: 120 }]);
  });

  it('backup restore works when creation order differs from chronology', async () => {
    const { acc, api, token } = await hh();
    const a = await acc('B', 'USD', 0);
    const b1 = (await api('POST', '/trades', T(a.id, '2026-01-01', 'X', 'buy', '1', 100))).body;
    await api('POST', '/trades', T(a.id, '2026-01-15', 'X', 'sell', '1', 100));
    await api('POST', '/trades', T(a.id, '2026-01-10', 'X', 'buy', '1', 100));
    expect((await api('DELETE', `/trades/${b1.id}`)).status).toBe(204);
    const b = (await api('GET', '/backup')).body;
    expect(b.trades.map((t: any) => t.date)).toEqual(['2026-01-10', '2026-01-15']);
    const r = await ts.api('POST', '/api/households/restore', b, token);
    expect(r.status).toBe(201);
    const l = await ts.api('GET', `/api/households/${r.body.id}/trades`, undefined, token);
    expect(l.body.map((t: any) => [t.date, t.side])).toEqual([['2026-01-10', 'buy'], ['2026-01-15', 'sell']]);
  });

  it('sync delete / undo of create violating chronology → INSUFFICIENT_QUANTITY', async () => {
    const { acc, api, H, token } = await hh();
    const a = await acc('B', 'USD', 0);
    const b1 = (await api('POST', '/trades', T(a.id, '2026-01-01', 'X', 'buy', '2', 100))).body;
    await api('POST', '/trades', T(a.id, '2026-01-05', 'X', 'sell', '1.5', 100));
    let r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'trade', action: 'delete', id: b1.id, baseVersion: 1 }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'INSUFFICIENT_QUANTITY' });
    const ch = (await api('GET', '/changes?since=0')).body.changes.find((x: any) => x.id === b1.id);
    r = await ts.api('POST', `${H}/undo`, { seq: ch.seq }, token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    expect((await api('GET', `/trades/${b1.id}`)).status).toBe(200);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

/** Puts the household on the family plan (trades require it). */
export function makeFamily(t: TestServer, hid: string): void {
  try {
    t.app.db
      .prepare(
        `INSERT OR REPLACE INTO billing(hid, customer_id, sub_id, plan, status, current_period_end, cancel_at_period_end, eff_plan)
         VALUES (?, 'cus', 'sub', 'family', 'active', '2099-01-01T00:00:00Z', 0, 'family')`,
      )
      .run(hid);
  } catch {
    /* billing module not present */
  }
}

async function hh() {
  const h = await setupHousehold(ts);
  makeFamily(ts, h.hid);
  const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
  return { ...h, api };
}

describe('INVEST trades / holdings / prices', () => {
  it('trades, FIFO, holdings, balance, chronology, immutability, IN_USE', async () => {
    const { acc, api } = await hh();
    const a = await acc('Broker', 'USD', 100000);
    let r = await api('POST', '/trades', { accountId: a.id, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '10', price: 1000, fee: 100 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: r.body.id, accountId: a.id, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '10.000000', price: 1000, fee: 100, version: 1 });
    const t1 = r.body;
    r = await api('POST', '/trades', { accountId: a.id, date: '2026-02-01', symbol: 'AAPL', side: 'buy', quantity: '5', price: 1200 });
    expect(r.body.fee).toBe(0);
    r = await api('POST', '/trades', { accountId: a.id, date: '2026-03-01', symbol: 'AAPL', side: 'sell', quantity: '12', price: 1500, fee: 50 });
    expect(r.status).toBe(201);
    // validation
    for (const bad of [
      { symbol: 'aapl' },
      { quantity: '0' },
      { quantity: 1 },
      { quantity: '1.1234567' },
      { price: 0 },
      { fee: -1 },
      { side: 'hold' },
      { date: '2026-02-30' },
    ]) {
      r = await api('POST', '/trades', { accountId: a.id, date: '2026-03-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 1, ...bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    r = await api('POST', '/trades', { accountId: crypto.randomUUID(), date: '2026-03-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 1 });
    expect(r.status).toBe(404);
    // chronology
    r = await api('POST', '/trades', { accountId: a.id, date: '2026-03-02', symbol: 'AAPL', side: 'sell', quantity: '4', price: 1 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    r = await api('POST', '/trades', { accountId: a.id, date: '2026-01-05', symbol: 'AAPL', side: 'sell', quantity: '1', price: 1 });
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    r = await api('DELETE', `/trades/${t1.id}`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('INSUFFICIENT_QUANTITY');
    // immutable
    r = await api('PATCH', `/trades/${t1.id}`, { fee: 5 });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
    // balance
    r = await api('GET', `/accounts/${a.id}/balance`);
    expect(r.body.balance).toBe(100000 - 10100 - 6000 + 17950);
    r = await api('GET', `/accounts/${a.id}/balance?asOf=2026-01-31`);
    expect(r.body.balance).toBe(100000 - 10100);
    r = await api('GET', `/accounts/${a.id}`);
    expect(r.body.balance).toBe(101850);
    // holdings
    r = await api('PUT', '/prices/AAPL/2026-03-01', { price: 2000 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ symbol: 'AAPL', date: '2026-03-01', price: 2000 });
    r = await api('GET', `/accounts/${a.id}/holdings?asOf=2026-03-31`);
    expect(r.body).toEqual({
      asOf: '2026-03-31',
      positions: [{ symbol: 'AAPL', quantity: '3.000000', cost: 3600, price: 2000, marketValue: 6000, unrealized: 2400, lots: [{ date: '2026-02-01', quantity: '3.000000', cost: 3600 }] }],
      realized: 5450,
    });
    r = await api('GET', `/accounts/${a.id}/holdings?asOf=2026-02-15`);
    expect(r.body.positions[0]).toMatchObject({ quantity: '15.000000', cost: 16100, price: null, marketValue: null, unrealized: null });
    expect(r.body.realized).toBe(0);
    // networth: price missing in January
    r = await api('GET', '/reports/networth?from=2026-01&to=2026-03');
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'AAPL', date: '2026-01-31' });
    await api('PUT', '/prices/AAPL/2026-01-01', { price: 1000 });
    r = await api('GET', '/reports/networth?from=2026-01&to=2026-03');
    expect(r.status).toBe(200);
    expect(r.body.months.map((m: any) => m.value)).toEqual([89900 + 10000, 83900 + 15000, 101850 + 6000]);
    // prices list / delete
    r = await api('GET', '/prices?symbol=AAPL');
    expect(r.body.map((p: any) => p.date)).toEqual(['2026-01-01', '2026-03-01']);
    expect((await api('DELETE', '/prices/AAPL/2026-01-01')).status).toBe(204);
    expect((await api('DELETE', '/prices/AAPL/2026-01-01')).status).toBe(404);
    // list
    r = await api('GET', `/trades?accountId=${a.id}`);
    expect(r.body.map((t: any) => t.date)).toEqual(['2026-01-10', '2026-02-01', '2026-03-01']);
    // account delete IN_USE
    r = await api('DELETE', `/accounts/${a.id}`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('IN_USE');
    // sync update rejected; changes contain trades
    r = await api('POST', '/sync', { clientId: 'c1', ops: [{ opId: '1', entity: 'trade', action: 'update', id: t1.id, baseVersion: 1, data: { price: 5 } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    r = await api('GET', '/changes?since=0');
    expect(r.body.changes.filter((c: any) => c.entity === 'trade').length).toBe(3);
  });

  it('sell then delete latest buy ok when allowed; delete sell ok', async () => {
    const { acc, api } = await hh();
    const a = await acc('B', 'USD', 0);
    const b1 = (await api('POST', '/trades', { accountId: a.id, date: '2026-01-01', symbol: 'X', side: 'buy', quantity: '1.5', price: 333 })).body;
    expect(b1.quantity).toBe('1.500000');
    const s1 = (await api('POST', '/trades', { accountId: a.id, date: '2026-01-02', symbol: 'X', side: 'sell', quantity: '0.5', price: 400 })).body;
    expect((await api('DELETE', `/trades/${s1.id}`)).status).toBe(204);
    expect((await api('DELETE', `/trades/${b1.id}`)).status).toBe(204);
    expect((await api('DELETE', `/accounts/${a.id}`)).status).toBe(204);
  });
});

describe('LOANS', () => {
  it('CRUD and schedule', async () => {
    const { api } = await hh();
    let r = await api('POST', '/loans', {
      name: ' Car ',
      principal: 100000,
      annualRate: '12',
      termMonths: 12,
      firstPaymentDate: '2026-01-31',
      extra: [{ date: '2026-06-01', amount: 5 }, { date: '2026-03-01', amount: 7 }],
      rateChanges: [],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ name: 'Car', annualRate: '12', entityId: null, assetId: null, accountId: null, version: 1 });
    expect(r.body.extra.map((e: any) => e.date)).toEqual(['2026-03-01', '2026-06-01']);
    const loan = r.body;
    r = await api('PATCH', `/loans/${loan.id}`, { extra: [] });
    expect(r.body.version).toBe(2);
    r = await api('GET', `/loans/${loan.id}/schedule`);
    expect(r.body.payment).toBe(8885);
    expect(r.body.rows[0]).toEqual({ n: 1, date: '2026-01-31', payment: 8885, interest: 1000, principal: 7885, extra: 0, balance: 92115 });
    expect(r.body.rows[1].date).toBe('2026-02-28');
    expect(r.body.rows.length).toBe(12);
    expect(r.body.rows[11].balance).toBe(0);
    expect(r.body.payoffDate).toBe('2026-12-31');
    for (const bad of [
      { annualRate: '123' },
      { annualRate: 5 },
      { termMonths: 0 },
      { termMonths: 601 },
      { principal: 0 },
      { rateChanges: [{ date: '2026-01-01', annualRate: '1' }, { date: '2026-01-01', annualRate: '2' }] },
      { extra: [{ date: '2026-01-01', amount: 0 }] },
      { name: '' },
    ]) {
      r = await api('POST', '/loans', { name: 'L', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01', ...bad });
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    r = await api('POST', '/loans', { name: 'L', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01', accountId: crypto.randomUUID() });
    expect(r.status).toBe(404);
    // networth subtracts loan balance
    r = await api('GET', '/reports/networth?from=2025-12&to=2026-01');
    expect(r.body.months.map((m: any) => m.value)).toEqual([-100000, -92115]);
    expect((await api('DELETE', `/loans/${loan.id}`)).status).toBe(204);
  });
});

describe('ENTITIES', () => {
  it('entities, ownership invariants, structure, look-through networth', async () => {
    const { acc, api } = await hh();
    const mk = async (name: string, type: string) => (await api('POST', '/entities', { name, type, taxId: null })).body;
    const A = await mk('Alpha', 'llc');
    const B = await mk('beta', 'llc');
    const C = await mk('Gamma', 'trust');
    const I = await mk('Ivan', 'individual');
    const D = await mk('Delta', 'partnership');
    expect(A).toEqual({ id: A.id, name: 'Alpha', type: 'llc', taxId: null, residence: null, version: 1 });
    expect((await api('POST', '/entities', { name: 'ALPHA', type: 'llc' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await api('POST', '/entities', { name: 'Z', type: 'corp' })).status).toBe(400);
    expect((await api('PATCH', `/entities/${A.id}`, { type: 'trust' })).status).toBe(400);
    const own = (ownerId: string, ownedId: string, percent: string, from = '2025-01-01', to: string | null = null) =>
      api('POST', '/ownerships', { ownerId, ownedId, percent, from, to });
    let r = await own(A.id, B.id, '60.00');
    expect(r.status).toBe(201);
    expect(r.body.percent).toBe('60');
    const ab = r.body;
    r = await own(D.id, B.id, '30.5000');
    expect(r.body.percent).toBe('30.5');
    const cb = r.body;
    expect((await api('PATCH', `/ownerships/${cb.id}`, { percent: '40' })).status).toBe(200);
    r = await own(I.id, B.id, '0.1', '2024-01-01', '2025-01-01');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('OWNERSHIP_EXCEEDS');
    r = await own(I.id, B.id, '0.1', '2024-01-01', '2024-12-31');
    expect(r.status).toBe(201);
    expect((await api('DELETE', `/ownerships/${r.body.id}`)).status).toBe(204);
    r = await own(B.id, C.id, '50');
    expect(r.status).toBe(201);
    r = await own(C.id, A.id, '10');
    expect(r.body.error.code).toBe('OWNERSHIP_CYCLE');
    // non-overlapping in time: no cycle
    r = await own(C.id, A.id, '10', '2020-01-01', '2024-12-31');
    expect(r.status).toBe(201);
    expect((await api('DELETE', `/ownerships/${r.body.id}`)).status).toBe(204);
    expect((await own(A.id, I.id, '10')).status).toBe(400);
    expect((await own(A.id, A.id, '10')).status).toBe(400);
    expect((await own(A.id, B.id, '0')).status).toBe(400);
    expect((await own(A.id, B.id, '100.1')).status).toBe(400);
    expect((await own(A.id, crypto.randomUUID(), '1')).status).toBe(404);
    // sync create violating invariants rejected
    r = await api('POST', '/sync', { clientId: 'x', ops: [{ opId: '1', entity: 'ownership', action: 'create', id: crypto.randomUUID(), data: { ownerId: I.id, ownedId: C.id, percent: '60', from: '2025-01-01', to: null } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'OWNERSHIP_EXCEEDS' });
    // list order
    r = await api('GET', '/ownerships');
    expect(r.body.length).toBe(3);
    // structure
    r = await api('GET', '/structure?asOf=2025-06-01');
    expect(r.body.asOf).toBe('2025-06-01');
    expect(r.body.entities.map((e: any) => e.name)).toEqual(['Alpha', 'beta', 'Delta', 'Gamma', 'Ivan']);
    expect(r.body.entities[1].owners).toEqual([{ ownerId: A.id, percent: '60' }, { ownerId: D.id, percent: '40' }].sort((x, y) => (x.ownerId < y.ownerId ? -1 : 1)));
    // networth: A: account 5000 - loan 1000; B: account 10000; C: asset EUR 1000 @1.1
    const a1 = await acc('A acc', 'USD', 5000);
    expect((await api('PATCH', `/accounts/${a1.id}`, { entityId: A.id })).body.entityId).toBe(A.id);
    expect((await api('PATCH', `/accounts/${a1.id}`, { entityId: crypto.randomUUID() })).status).toBe(404);
    const b1 = await acc('B acc', 'USD', 10000);
    await api('PATCH', `/accounts/${b1.id}`, { entityId: B.id });
    await api('POST', '/loans', { name: 'L', principal: 1000, annualRate: '0', termMonths: 10, firstPaymentDate: '2030-01-01', entityId: A.id });
    r = await api('POST', '/assets', { name: 'Flat', kind: 'real_estate', entityId: C.id, currency: 'EUR', acquiredDate: '2020-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: null });
    expect(r.status).toBe(201);
    r = await api('GET', `/entities/${A.id}/networth?asOf=2025-06-01`);
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2025-06-01' });
    await api('PUT', '/rates/EUR/2025-01-01', { rate: '1.1' });
    r = await api('GET', `/entities/${A.id}/networth?asOf=2025-06-01`);
    expect(r.status).toBe(200);
    // C = 1100; B = 10000 + 50% C = 10550; A = 4000 + 60% B = 4000 + 6330
    const holdings = [
      { entityId: B.id, effectivePercent: '60.000000', value: 6000 },
      { entityId: C.id, effectivePercent: '30.000000', value: 330 },
    ].sort((x, y) => (x.entityId < y.entityId ? -1 : 1));
    expect(r.body).toEqual({ entityId: A.id, asOf: '2025-06-01', direct: 4000, total: 10330, holdings });
    // delete in use
    r = await api('DELETE', `/entities/${C.id}`);
    expect(r.body.error.code).toBe('IN_USE');
    expect((await api('DELETE', `/ownerships/${ab.id}`)).status).toBe(204);
    expect((await api('DELETE', `/entities/${I.id}`)).status).toBe(204);
  });
});

describe('ASSETS', () => {
  it('assets, valuations, value, networth', async () => {
    const { api } = await hh();
    const base = { kind: 'real_estate', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 500000, disposedDate: null, disposalProceeds: null, commitment: null };
    let r = await api('POST', '/assets', { name: 'House', ...base });
    expect(r.status).toBe(201);
    const house = r.body;
    expect((await api('POST', '/assets', { name: 'house', ...base })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await api('POST', '/assets', { name: 'H2', ...base, commitment: 5 })).status).toBe(400);
    expect((await api('POST', '/assets', { name: 'H2', ...base, disposedDate: '2026-01-01' })).status).toBe(400);
    expect((await api('POST', '/assets', { name: 'H2', ...base, disposedDate: '2024-01-01', disposalProceeds: 1 })).status).toBe(400);
    expect((await api('POST', '/assets', { name: 'H2', ...base, kind: 'private_fund' })).status).toBe(400);
    expect((await api('PATCH', `/assets/${house.id}`, { currency: 'EUR' })).status).toBe(400);
    r = await api('POST', '/valuations', { assetId: house.id, date: '2025-06-01', value: 600000 });
    expect(r.status).toBe(201);
    expect(r.body.source).toBe('');
    const val = r.body;
    r = await api('POST', '/valuations', { assetId: house.id, date: '2025-06-01', value: 1 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DUPLICATE');
    expect((await api('PATCH', `/valuations/${val.id}`, { assetId: crypto.randomUUID() })).status).toBe(400);
    r = await api('GET', `/assets/${house.id}/value?asOf=2025-07-01`);
    expect(r.body).toEqual({ assetId: house.id, asOf: '2025-07-01', currency: 'USD', value: 600000, held: true, gain: 100000, realized: null });
    r = await api('GET', `/assets/${house.id}/value?asOf=2025-03-01`);
    expect(r.body.value).toBe(500000);
    r = await api('GET', `/assets/${house.id}/value?asOf=2024-03-01`);
    expect(r.body).toMatchObject({ value: 0, held: false, gain: null, realized: null });
    r = await api('PATCH', `/assets/${house.id}`, { disposedDate: '2026-01-01', disposalProceeds: 700000 });
    expect(r.status).toBe(200);
    r = await api('GET', `/assets/${house.id}/value?asOf=2026-01-01`);
    expect(r.body).toMatchObject({ value: 0, held: false, gain: null, realized: 200000 });
    r = await api('GET', '/reports/networth?from=2025-05&to=2026-01');
    expect(r.body.months.map((m: any) => m.value)).toEqual([500000, 600000, 600000, 600000, 600000, 600000, 600000, 600000, 0]);
    r = await api('DELETE', `/assets/${house.id}`);
    expect(r.body.error.code).toBe('IN_USE');
    r = await api('GET', `/valuations?assetId=${house.id}`);
    expect(r.body.length).toBe(1);
  });

  it('private fund metrics', async () => {
    const { api } = await hh();
    const f = (
      await api('POST', '/assets', { name: 'Fund', kind: 'private_fund', currency: 'USD', acquiredDate: '2024-01-01', acquisitionCost: 0, commitment: 1000000 })
    ).body;
    expect(f.commitment).toBe(1000000);
    for (const [date, type, amount] of [
      ['2024-01-01', 'call', 400000],
      ['2024-01-01', 'fee', 10000],
      ['2025-01-01', 'distribution', 100000],
      ['2025-06-01', 'call', 1],
    ] as const) {
      expect((await api('POST', '/fundflows', { assetId: f.id, date, type, amount })).status).toBe(201);
    }
    await api('POST', '/valuations', { assetId: f.id, date: '2025-01-01', value: 450000 });
    let r = await api('GET', `/assets/${f.id}/fund?asOf=2025-01-01`);
    expect(r.body).toMatchObject({ called: 400000, fees: 10000, paidIn: 410000, distributed: 100000, unfunded: 600000, nav: 450000, dpi: '0.2439', rvpi: '1.0976', tvpi: '1.3415' });
    expect(r.body.irr).toMatch(/^0\.34\d\d$/);
    const other = (await api('POST', '/assets', { name: 'Art', kind: 'art', currency: 'USD', acquiredDate: '2024-01-01', acquisitionCost: 1 })).body;
    expect((await api('POST', '/fundflows', { assetId: other.id, date: '2024-01-01', type: 'call', amount: 1 })).status).toBe(400);
    expect((await api('GET', `/assets/${other.id}/fund`)).status).toBe(400);
    r = await api('GET', `/fundflows?assetId=${f.id}`);
    expect(r.body.map((x: any) => x.type)).toEqual(['call', 'fee', 'distribution', 'call']);
    expect((await api('PATCH', `/fundflows/${r.body[0].id}`, { type: 'fee' })).status).toBe(400);
    expect((await api('PATCH', `/fundflows/${r.body[0].id}`, { amount: 5 })).body.amount).toBe(5);
  });
});

describe('PERFORMANCE', () => {
  it('modified dietz, twr, irr', async () => {
    const { acc, cat, api } = await hh();
    const src = await acc('Src', 'USD', 100000);
    const inv = await acc('Inv', 'USD', 0);
    const inc = await cat('Div', 'income');
    await api('POST', '/transactions', { type: 'transfer', date: '2026-01-01', accountId: src.id, toAccountId: inv.id, amount: 10000 });
    await api('POST', '/transactions', { type: 'income', date: '2026-01-20', accountId: inv.id, amount: 100, splits: [{ categoryId: inc.id, amount: 100 }] });
    let r = await api('GET', `/accounts/${inv.id}/performance?from=2026-01&to=2026-02`);
    expect(r.status).toBe(200);
    expect(r.body.accountId).toBe(inv.id);
    expect(r.body.currency).toBe('USD');
    expect(r.body.months[0]).toEqual({ month: '2026-01', bmv: 0, emv: 10100, flows: 10000, return: '0.010333' });
    expect(r.body.months[1]).toEqual({ month: '2026-02', bmv: 10100, emv: 10100, flows: 0, return: '0.000000' });
    expect(r.body.twr).toBe('0.010333');
    expect(r.body.irr).toBe('0.0646');
    expect((await api('GET', `/accounts/${inv.id}/performance?from=2026-03&to=2026-01`)).status).toBe(400);
    expect((await api('GET', `/accounts/${inv.id}/performance?from=2000-01&to=2026-01`)).status).toBe(400);
    expect((await api('GET', `/accounts/${crypto.randomUUID()}/performance?from=2026-01&to=2026-01`)).status).toBe(404);
    // trades need prices
    await api('POST', '/trades', { accountId: inv.id, date: '2026-02-10', symbol: 'Q', side: 'buy', quantity: '1', price: 100 });
    r = await api('GET', `/accounts/${inv.id}/performance?from=2026-01&to=2026-02`);
    expect(r.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'Q', date: '2026-02-28' });
  });
});

describe('FORECAST', () => {
  it('events, ordering, min, firstNegative', async () => {
    const { acc, cat, api } = await hh();
    const a = await acc('Main', 'USD', 100000);
    const exp = await cat('Rent');
    await api('POST', '/transactions', { type: 'expense', date: '2026-02-05', accountId: a.id, amount: 30000, splits: [{ categoryId: exp.id, amount: 30000 }] });
    const rec = (
      await api('POST', '/recurring', {
        template: { type: 'expense', accountId: a.id, amount: 20000, splits: [{ categoryId: exp.id, amount: 20000 }] },
        startDate: '2026-01-10',
        frequency: 'monthly',
        interval: 1,
        endDate: null,
      })
    ).body;
    const loan = (await api('POST', '/loans', { name: 'L', principal: 120000, annualRate: '0', termMonths: 12, firstPaymentDate: '2026-02-15', accountId: a.id })).body;
    let r = await api('GET', `/accounts/${a.id}/forecast?from=2026-02-01&to=2026-02-28`);
    expect(r.status).toBe(200);
    const tx = (await api('GET', `/transactions?accountId=${a.id}`)).body[0];
    expect(r.body).toEqual({
      accountId: a.id,
      currency: 'USD',
      opening: 100000,
      closing: 40000,
      min: { date: '2026-02-15', balance: 40000 },
      firstNegative: null,
      points: [
        { date: '2026-02-05', balance: 70000, events: [{ source: 'transaction', id: tx.id, amount: -30000 }] },
        { date: '2026-02-10', balance: 50000, events: [{ source: 'recurring', id: rec.id, amount: -20000 }] },
        { date: '2026-02-15', balance: 40000, events: [{ source: 'loan', id: loan.id, amount: -10000 }] },
      ],
    });
    r = await api('GET', `/accounts/${a.id}/forecast?from=2026-02-01&to=2026-06-30`);
    expect(r.body.firstNegative).toBe('2026-04-10');
    expect((await api('GET', `/accounts/${a.id}/forecast?from=2026-01-01&to=2027-01-02`)).status).toBe(400);
    expect((await api('GET', `/accounts/${a.id}/forecast?from=2026-01-01&to=2027-01-01`)).status).toBe(200);
    // run recurring for Feb → no longer a recurring event, now a transaction
    await api('POST', '/recurring/run', { until: '2026-02-10' });
    r = await api('GET', `/accounts/${a.id}/forecast?from=2026-02-01&to=2026-02-28`);
    expect(r.body.points[1].events[0].source).toBe('transaction');
  });
});

describe('BACKUP / ACCESS / UNDO integration', () => {
  it('backup contains task-5 sections and restores them', async () => {
    const { acc, api, token } = await hh();
    const e1 = (await api('POST', '/entities', { name: 'Holding', type: 'llc' })).body;
    const e2 = (await api('POST', '/entities', { name: 'Sub', type: 'llc' })).body;
    await api('POST', '/ownerships', { ownerId: e1.id, ownedId: e2.id, percent: '75', from: '2025-01-01', to: null });
    const a = await acc('Broker', 'USD', 1000);
    await api('PATCH', `/accounts/${a.id}`, { entityId: e1.id });
    await api('POST', '/trades', { accountId: a.id, date: '2026-01-01', symbol: 'AB.C', side: 'buy', quantity: '2.5', price: 100, fee: 3 });
    await api('PUT', '/prices/AB.C/2026-01-01', { price: 120 });
    const f = (await api('POST', '/assets', { name: 'Fund', kind: 'private_fund', entityId: e2.id, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 0, commitment: 10 })).body;
    await api('POST', '/valuations', { assetId: f.id, date: '2025-02-01', value: 7, source: 'GP' });
    await api('POST', '/fundflows', { assetId: f.id, date: '2025-02-01', type: 'call', amount: 5 });
    await api('POST', '/loans', { name: 'Mortgage', principal: 500, annualRate: '3.5', termMonths: 5, firstPaymentDate: '2026-01-01', entityId: e1.id, assetId: f.id, accountId: a.id });
    const cur = (await api('GET', '/changes?since=0')).body.cursor;
    const snap = (await api('GET', `/snapshot?seq=${cur}`)).body;
    expect(snap.accounts[0].balance).toBe(1000 - 253);
    expect(snap.trades.length).toBe(1);
    expect(snap.entities.length).toBe(2);
    expect(snap.loans[0].name).toBe('Mortgage');
    const b = await api('GET', '/backup');
    expect(b.status).toBe(200);
    expect(b.body.trades[0]).toEqual({ id: b.body.trades[0].id, accountId: a.id, date: '2026-01-01', symbol: 'AB.C', side: 'buy', quantity: '2.500000', price: 100, fee: 3 });
    expect(b.body.prices).toEqual([{ symbol: 'AB.C', date: '2026-01-01', price: 120 }]);
    for (const k of ['entities', 'ownerships', 'assets', 'valuations', 'fundflows', 'loans']) expect(b.body[k].length, k).toBe(1 + (k === 'entities' ? 1 : 0));
    const r = await ts.api('POST', '/api/households/restore', b.body, token);
    expect(r.status).toBe(201);
    const b2 = await ts.api('GET', `/api/households/${r.body.id}/backup`, undefined, token);
    const strip = (x: any) => JSON.parse(JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'ID'));
    expect(strip(b2.body)).toEqual(strip(b.body));
    const nw = await ts.api('GET', `/api/households/${r.body.id}/accounts`, undefined, token);
    expect(nw.body[0].balance).toBe(1000 - 253);
  });

  it('restricted member sees only trades of visible accounts; undo of trade delete', async () => {
    const { acc, api, H, token } = await hh();
    const a1 = await acc('A1', 'USD', 0);
    const a2 = await acc('A2', 'USD', 0);
    const t1 = (await api('POST', '/trades', { accountId: a1.id, date: '2026-01-01', symbol: 'X', side: 'buy', quantity: '1', price: 1 })).body;
    await api('POST', '/trades', { accountId: a2.id, date: '2026-01-01', symbol: 'Y', side: 'buy', quantity: '1', price: 1 });
    const other = await ts.register();
    const add = await api('POST', '/members', { email: other.user.email, role: 'editor' });
    expect([200, 201]).toContain(add.status);
    const E1 = (await api('POST', '/entities', { name: 'E1', type: 'llc' })).body;
    const E2 = (await api('POST', '/entities', { name: 'E2', type: 'llc' })).body;
    const acc2 = await api('PUT', `/members/${other.user.id}/access`, { accounts: [a2.id], entities: [E2.id] });
    expect(acc2.status).toBe(200);
    const st = await ts.api('GET', `${H}/structure?asOf=2026-01-01`, undefined, other.token);
    expect(st.body.entities.map((e: any) => e.id)).toEqual([E2.id]);
    expect((await ts.api('GET', `${H}/entities/${E1.id}/networth?asOf=2026-01-01`, undefined, other.token)).status).toBe(404);
    expect((await ts.api('GET', `${H}/entities/${E2.id}/networth?asOf=2026-01-01`, undefined, other.token)).status).toBe(200);
    const ls = await ts.api('GET', `${H}/trades`, undefined, other.token);
    expect(ls.body.map((t: any) => t.symbol)).toEqual(['Y']);
    expect((await ts.api('GET', `${H}/trades/${t1.id}`, undefined, other.token)).status).toBe(404);
    expect((await ts.api('GET', `${H}/accounts/${a1.id}/holdings`, undefined, other.token)).status).toBe(404);
    expect((await ts.api('POST', `${H}/trades`, { accountId: a1.id, date: '2026-01-01', symbol: 'X', side: 'buy', quantity: '1', price: 1 }, other.token)).status).toBe(404);
    // undo
    expect((await api('DELETE', `/trades/${t1.id}`)).status).toBe(204);
    const ch = (await api('GET', '/changes?since=0')).body.changes.find((x: any) => x.id === t1.id);
    expect(ch.deleted).toBe(true);
    const u = await ts.api('POST', `${H}/undo`, { seq: ch.seq }, token);
    expect(u.status).toBe(200);
    expect((await api('GET', `/trades/${t1.id}`)).status).toBe(200);
    // undo of the create of t1 now would be a delete → fine; undo restoring a buy-less sell is refused
    const s1 = (await api('POST', '/trades', { accountId: a1.id, date: '2026-01-02', symbol: 'X', side: 'sell', quantity: '1', price: 1 })).body;
    expect((await api('DELETE', `/trades/${s1.id}`)).status).toBe(204);
    expect((await api('DELETE', `/trades/${t1.id}`)).status).toBe(204);
    const ch2 = (await api('GET', '/changes?since=0')).body.changes.find((x: any) => x.id === s1.id);
    const u2 = await ts.api('POST', `${H}/undo`, { seq: ch2.seq }, token);
    expect(u2.status).toBe(409);
    expect(u2.body.error.code).toBe('INSUFFICIENT_QUANTITY');
  });
});

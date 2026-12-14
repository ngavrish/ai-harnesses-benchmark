import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

async function setup() {
  const u = await api.user();
  const hid = await api.household(u.token, 'USD');
  const H = `/api/households/${hid}`;
  const call = (m: string, p: string, b?: unknown) => api.call(m, H + p, b, u.token);
  return { u, hid, H, call };
}

describe('assets', () => {
  it('asset CRUD, valuations, value endpoint, networth', async () => {
    const { call } = await setup();
    const base = { name: 'Flat', kind: 'real_estate', currency: 'EUR', acquiredDate: '2026-01-10', acquisitionCost: 500000 };
    const a = await call('POST', '/assets', base);
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ entityId: null, disposedDate: null, disposalProceeds: null, commitment: null, version: 1 });
    expect((await call('POST', '/assets', { ...base, name: ' flat ' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await call('POST', '/assets', { ...base, name: 'X', commitment: 5 })).status).toBe(400);
    expect((await call('POST', '/assets', { ...base, name: 'X', kind: 'private_fund' })).status).toBe(400);
    expect((await call('POST', '/assets', { ...base, name: 'X', disposedDate: '2026-02-01' })).status).toBe(400);
    expect((await call('POST', '/assets', { ...base, name: 'X', disposedDate: '2026-01-01', disposalProceeds: 1 })).status).toBe(400);
    expect((await call('PATCH', `/assets/${a.body.id}`, { kind: 'art' })).status).toBe(400);
    await call('POST', '/assets', { ...base, name: 'art', kind: 'art', currency: 'USD', acquisitionCost: 1 });
    expect((await call('GET', '/assets')).body.map((x: any) => x.name)).toEqual(['art', 'Flat']);

    const v1 = await call('POST', '/valuations', { assetId: a.body.id, date: '2026-02-15', value: 600000 });
    expect(v1.status).toBe(201);
    expect(v1.body.source).toBe('');
    expect((await call('POST', '/valuations', { assetId: a.body.id, date: '2026-02-15', value: 1 })).body.error.code).toBe('DUPLICATE');
    // valuation before acquisition is ignored
    await call('POST', '/valuations', { assetId: a.body.id, date: '2026-01-01', value: 1 });
    expect((await call('PATCH', `/valuations/${v1.body.id}`, { assetId: 'x' })).status).toBe(400);
    expect((await call('DELETE', `/assets/${a.body.id}`)).body.error.code).toBe('IN_USE');

    const val = (d: string) => call('GET', `/assets/${a.body.id}/value?asOf=${d}`).then((r) => r.body);
    expect(await val('2026-01-05')).toEqual({ assetId: a.body.id, asOf: '2026-01-05', currency: 'EUR', value: 0, held: false, gain: null, realized: null });
    expect(await val('2026-01-31')).toMatchObject({ value: 500000, held: true, gain: 0, realized: null });
    expect(await val('2026-03-01')).toMatchObject({ value: 600000, held: true, gain: 100000 });
    await call('PATCH', `/assets/${a.body.id}`, { disposedDate: '2026-04-01', disposalProceeds: 650000 });
    expect(await val('2026-03-31')).toMatchObject({ value: 600000, held: true, realized: null });
    expect(await val('2026-04-01')).toMatchObject({ value: 0, held: false, gain: null, realized: 150000 });

    // networth: per-asset conversion with rounding
    const nw0 = await call('GET', '/reports/networth?from=2026-01&to=2026-04');
    expect(nw0.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-01-31' });
    await call('PUT', '/rates/EUR/2026-01-01', { rate: '1.123457' });
    const nw = await call('GET', '/reports/networth?from=2025-12&to=2026-04');
    // 500000 × 1.123457 = 561728.5 → 561729; 600000 × 1.123457 = 674074.2 → 674074; art 1 USD from 2026-01-10
    expect(nw.body.months.map((m: any) => m.value)).toEqual([0, 561729 + 1, 674074 + 1, 674074 + 1, 1]);
  });

  it('private fund flows and metrics', async () => {
    const { call } = await setup();
    const f = (await call('POST', '/assets', { name: 'Fund', kind: 'private_fund', currency: 'USD', acquiredDate: '2020-01-01', acquisitionCost: 0, commitment: 1000000 })).body;
    const flat = (await call('POST', '/assets', { name: 'Flat', kind: 'real_estate', currency: 'USD', acquiredDate: '2020-01-01', acquisitionCost: 0 })).body;
    expect((await call('POST', '/fundflows', { assetId: flat.id, date: '2020-01-01', type: 'call', amount: 1 })).status).toBe(400);
    expect((await call('GET', `/assets/${flat.id}/fund`)).status).toBe(400);
    const fl = async (date: string, type: string, amount: number) => (await call('POST', '/fundflows', { assetId: f.id, date, type, amount })).body;
    await fl('2021-01-01', 'distribution', 100000);
    const c = await fl('2020-01-01', 'call', 400000);
    await fl('2020-01-01', 'fee', 10000);
    expect((await call('PATCH', `/fundflows/${c.id}`, { type: 'fee' })).status).toBe(400);
    expect((await call('GET', `/fundflows?assetId=${f.id}`)).body.map((x: any) => x.type)).toEqual(['call', 'fee', 'distribution']);
    await call('POST', '/valuations', { assetId: f.id, date: '2021-01-01', value: 450000 });
    const m = (await call('GET', `/assets/${f.id}/fund?asOf=2021-01-01`)).body;
    expect(m).toMatchObject({
      called: 400000, fees: 10000, paidIn: 410000, distributed: 100000, unfunded: 600000, nav: 450000,
      dpi: '0.2439', rvpi: '1.0976', tvpi: '1.3415',
      // 410000·(1+r)^(366/365) = 550000 → r = 0.340387…
      irr: '0.3404',
    });
    const early = (await call('GET', `/assets/${f.id}/fund?asOf=2019-12-31`)).body;
    expect(early).toMatchObject({ paidIn: 0, dpi: null, rvpi: null, tvpi: null, irr: null, nav: 0, unfunded: 1000000 });
    // closed period
    await call('PUT', '/period', { closedThrough: '2020-12' });
    expect((await call('POST', '/fundflows', { assetId: f.id, date: '2020-06-01', type: 'call', amount: 1 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await call('PATCH', `/fundflows/${c.id}`, { amount: 5 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await call('POST', '/valuations', { assetId: f.id, date: '2020-06-01', value: 1 })).body.error.code).toBe('PERIOD_CLOSED');
  });
});

describe('entities and ownership', () => {
  it('entity CRUD, invariants, structure, look-through networth', async () => {
    const { call } = await setup();
    const mk = async (name: string, type: string) => (await call('POST', '/entities', { name, type })).body;
    const A = await mk('Alice', 'individual');
    const B = await mk('Bravo LLC', 'llc');
    const C = await mk('Charlie Trust', 'trust');
    const D = await mk('Delta', 'partnership');
    expect(A).toMatchObject({ taxId: null, version: 1 });
    expect((await call('POST', '/entities', { name: 'alice', type: 'llc' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await call('POST', '/entities', { name: 'Z', type: 'corp' })).status).toBe(400);
    expect((await call('PATCH', `/entities/${B.id}`, { type: 'trust' })).status).toBe(400);

    const own = (b: any) => call('POST', '/ownerships', b);
    const ab = await own({ ownerId: A.id, ownedId: B.id, percent: '33.3333', from: '2020-01-01' });
    expect(ab.status).toBe(201);
    expect(ab.body).toMatchObject({ percent: '33.3333', to: null });
    expect((await own({ ownerId: B.id, ownedId: A.id, percent: '1', from: '2020-01-01' })).status).toBe(400); // individual owned
    expect((await own({ ownerId: B.id, ownedId: B.id, percent: '1', from: '2020-01-01' })).status).toBe(400);
    expect((await own({ ownerId: B.id, ownedId: C.id, percent: '0', from: '2020-01-01' })).status).toBe(400);
    expect((await own({ ownerId: B.id, ownedId: C.id, percent: '100.0001', from: '2020-01-01' })).status).toBe(400);
    expect((await own({ ownerId: B.id, ownedId: C.id, percent: '1', from: '2020-01-01', to: '2019-01-01' })).status).toBe(400);
    const bc = await own({ ownerId: B.id, ownedId: C.id, percent: '50.0', from: '2020-01-01', to: '2029-12-31' });
    expect(bc.body.percent).toBe('50');
    await own({ ownerId: A.id, ownedId: C.id, percent: '10', from: '2020-01-01' });
    // cycle B→C→B
    expect((await own({ ownerId: C.id, ownedId: B.id, percent: '5', from: '2025-01-01' })).body.error.code).toBe('OWNERSHIP_CYCLE');
    // ok after B→C ends
    const cb = await own({ ownerId: C.id, ownedId: B.id, percent: '5', from: '2030-01-01' });
    expect(cb.status).toBe(201);
    // exceeds: 33.3333 + 5 + 70 > 100 from 2030
    expect((await own({ ownerId: D.id, ownedId: B.id, percent: '70', from: '2031-01-01' })).body.error.code).toBe('OWNERSHIP_EXCEEDS');
    const db = await own({ ownerId: D.id, ownedId: B.id, percent: '61.6667', from: '2031-01-01' });
    expect(db.status).toBe(201);
    // both violated → cycle
    expect((await call('PATCH', `/ownerships/${cb.body.id}`, { from: '2029-01-01', percent: '90' })).body.error.code).toBe('OWNERSHIP_CYCLE');
    expect((await call('PATCH', `/ownerships/${db.body.id}`, { percent: '61.6668' })).body.error.code).toBe('OWNERSHIP_EXCEEDS');
    // sync path also enforces
    const sync = await call('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'ownership', action: 'create', id: '00000000-0000-4000-8000-000000000001', data: { ownerId: C.id, ownedId: B.id, percent: '1', from: '2026-01-01' } }] });
    expect(sync.body.results[0]).toMatchObject({ status: 'rejected', code: 'OWNERSHIP_CYCLE' });

    const st = (await call('GET', '/structure?asOf=2026-06-01')).body;
    expect(st.entities.map((e: any) => e.name)).toEqual(['Alice', 'Bravo LLC', 'Charlie Trust', 'Delta']);
    expect(st.entities[1].owners).toEqual([{ ownerId: A.id, percent: '33.3333' }]);
    expect(st.entities[2].owners).toEqual([{ ownerId: A.id, percent: '10' }, { ownerId: B.id, percent: '50' }].sort((x, y) => (x.ownerId < y.ownerId ? -1 : 1)));

    // networth: B has USD account 100000, C has EUR account 20000 @1.5 (=30000) and a loan
    await call('POST', '/accounts', { name: 'B acc', currency: 'USD', openingBalance: 100000, entityId: B.id });
    await call('POST', '/accounts', { name: 'C acc', currency: 'EUR', openingBalance: 20001, entityId: C.id });
    const nw0 = await call('GET', `/entities/${A.id}/networth?asOf=2026-06-01`);
    expect(nw0.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-06-01' });
    await call('PUT', '/rates/EUR/2026-01-01', { rate: '1.5' });
    await call('POST', '/loans', { name: 'B loan', principal: 1000, annualRate: '0', termMonths: 10, firstPaymentDate: '2027-01-01', entityId: B.id });
    const nw = (await call('GET', `/entities/${A.id}/networth?asOf=2026-06-01`)).body;
    // direct(B) = 100000 − 1000 = 99000; direct(C) = 20001 × 1.5 = 30001.5
    // eff(B) = 0.333333; eff(C) = 0.333333 × 0.5 + 0.1 = 0.2666665
    const hB = 99000 * 0.333333; // 32999.967
    const hC = 30001.5 * 0.2666665; // 8000.39…
    expect(nw.direct).toBe(0);
    const byId = Object.fromEntries(nw.holdings.map((h: any) => [h.entityId, h]));
    expect(byId[B.id]).toEqual({ entityId: B.id, effectivePercent: '33.333300', value: Math.round(hB) });
    expect(byId[C.id]).toEqual({ entityId: C.id, effectivePercent: '26.666650', value: 8000 });
    expect(nw.holdings.map((h: any) => h.entityId)).toEqual([B.id, C.id].sort());
    // total exact: 32999.967 + 8000.3949975 = 41000.3619975 → 41000
    expect(nw.total).toBe(41000);
    expect(hC).toBeGreaterThan(8000);
    const nc = (await call('GET', `/entities/${C.id}/networth?asOf=2026-06-01`)).body;
    expect(nc).toMatchObject({ direct: 30002, total: 30002, holdings: [] });

    // IN_USE
    expect((await call('DELETE', `/entities/${D.id}`)).body.error.code).toBe('IN_USE');
    await call('DELETE', `/ownerships/${db.body.id}`);
    expect((await call('DELETE', `/entities/${D.id}`)).status).toBe(204);
    expect((await call('DELETE', `/entities/${C.id}`)).body.error.code).toBe('IN_USE');
  });
});

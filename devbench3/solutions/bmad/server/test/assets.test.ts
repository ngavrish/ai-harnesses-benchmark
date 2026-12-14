import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/db.js';
import { client, newHousehold, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;
beforeAll(async () => {
  s = await startTestServer();
  await client(s.base).put('/api/__test/clock', { now: '2026-06-15T12:00:00.000Z' });
});
afterAll(async () => {
  await s.close();
});

const house = { name: 'House', kind: 'real_estate', currency: 'USD', acquiredDate: '2024-01-01', acquisitionCost: 100000 };

describe('assets', () => {
  it('validates fields and uniqueness', async () => {
    const { u, H } = await newHousehold(s.base);
    for (const bad of [
      { kind: 'boat' },
      { currency: 'usd' },
      { acquisitionCost: -1 },
      { disposedDate: '2025-01-01' },
      { disposalProceeds: 5 },
      { disposedDate: '2023-01-01', disposalProceeds: 5 },
      { commitment: 100 },
      { kind: 'private_fund' },
      { entityId: 3 },
    ]) {
      expect((await u.post(`${H}/assets`, { ...house, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await u.post(`${H}/assets`, { ...house, entityId: crypto.randomUUID() })).status).toBe(404);
    const a = await u.post(`${H}/assets`, house);
    expect(a.body).toMatchObject({ ...house, entityId: null, disposedDate: null, disposalProceeds: null, commitment: null, version: 1 });
    expect((await u.post(`${H}/assets`, { ...house, name: 'HOUSE' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await u.patch(`${H}/assets/${a.body.id}`, { kind: 'art' })).status).toBe(400);
    expect((await u.patch(`${H}/assets/${a.body.id}`, { currency: 'EUR' })).status).toBe(400);
    await u.post(`${H}/assets`, { ...house, name: 'art piece', kind: 'art' });
    expect((await u.get(`${H}/assets`)).body.map((x: any) => x.name)).toEqual(['art piece', 'House']);
  });

  it('valuations and value endpoint', async () => {
    const { u, H, hid } = await newHousehold(s.base);
    const a = (await u.post(`${H}/assets`, house)).body;
    const v1 = await u.post(`${H}/valuations`, { assetId: a.id, date: '2024-06-01', value: 120000, source: 'appraisal' });
    expect(v1.status).toBe(201);
    await u.post(`${H}/valuations`, { assetId: a.id, date: '2025-01-01', value: 130000 });
    await u.post(`${H}/valuations`, { assetId: a.id, date: '2023-06-01', value: 1 }); // before acquisition: ignored
    expect((await u.post(`${H}/valuations`, { assetId: a.id, date: '2024-06-01', value: 1 })).body.error.code).toBe('DUPLICATE');
    expect((await u.post(`${H}/valuations`, { assetId: crypto.randomUUID(), date: '2024-06-01', value: 1 })).status).toBe(404);
    expect((await u.post(`${H}/valuations`, { assetId: a.id, date: '2024-07-01', value: -1 })).status).toBe(400);
    const list = (await u.get(`${H}/valuations?assetId=${a.id}`)).body;
    expect(list.map((v: any) => v.date)).toEqual(['2023-06-01', '2024-06-01', '2025-01-01']);
    expect(list[0].source).toBe('');
    expect((await u.patch(`${H}/valuations/${v1.body.id}`, { assetId: crypto.randomUUID() })).status).toBe(400);

    const val = async (d: string) => (await u.get(`${H}/assets/${a.id}/value?asOf=${d}`)).body;
    expect(await val('2023-12-31')).toEqual({ assetId: a.id, asOf: '2023-12-31', currency: 'USD', value: 0, held: false, gain: null, realized: null });
    expect(await val('2024-03-01')).toMatchObject({ value: 100000, held: true, gain: 0, realized: null });
    expect(await val('2024-07-01')).toMatchObject({ value: 120000, gain: 20000 });
    expect(await val('2026-01-01')).toMatchObject({ value: 130000, gain: 30000 });
    await u.patch(`${H}/assets/${a.id}`, { disposedDate: '2025-06-01', disposalProceeds: 150000 });
    expect(await val('2025-06-01')).toMatchObject({ value: 0, held: false, gain: null, realized: 50000 });
    expect(await val('2025-05-31')).toMatchObject({ value: 130000, held: true, realized: null });
    expect((await u.get(`${H}/assets/${a.id}/value`)).body.asOf).toBe('2026-06-15');

    // IN_USE and closed periods
    expect((await u.del(`${H}/assets/${a.id}`)).body.error.code).toBe('IN_USE');
    db().run("UPDATE households SET closed_through = '2024-12' WHERE id = ?", hid);
    expect((await u.patch(`${H}/valuations/${v1.body.id}`, { value: 5 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.post(`${H}/valuations`, { assetId: a.id, date: '2024-12-31', value: 5 })).body.error.code).toBe('PERIOD_CLOSED');
    const v3 = list[2];
    expect((await u.patch(`${H}/valuations/${v3.id}`, { date: '2024-12-01' })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await u.del(`${H}/valuations/${v3.id}`)).status).toBe(204);
  });

  it('entity references block entity deletion', async () => {
    const { u, H } = await newHousehold(s.base);
    const e = await u.post(`${H}/entities`, { name: 'E', type: 'llc' });
    const a = await u.post(`${H}/assets`, { ...house, entityId: e.body.id });
    expect((await u.del(`${H}/entities/${e.body.id}`)).body.error.code).toBe('IN_USE');
    const l = await u.post(`${H}/loans`, { name: 'L', principal: 100, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01', assetId: a.body.id });
    expect(l.status).toBe(201);
    expect((await u.del(`${H}/assets/${a.body.id}`)).body.error.code).toBe('IN_USE');
  });
});

describe('private funds', () => {
  it('flows, multiples and irr', async () => {
    const { u, H } = await newHousehold(s.base);
    const f = (await u.post(`${H}/assets`, { name: 'Fund I', kind: 'private_fund', currency: 'USD', acquiredDate: '2024-01-01', acquisitionCost: 0, commitment: 1000000 })).body;
    const other = (await u.post(`${H}/assets`, house)).body;
    expect((await u.post(`${H}/fundflows`, { assetId: other.id, date: '2024-01-01', type: 'call', amount: 1 })).status).toBe(400);
    expect((await u.get(`${H}/assets/${other.id}/fund`)).status).toBe(400);
    expect((await u.post(`${H}/fundflows`, { assetId: f.id, date: '2024-01-01', type: 'loan', amount: 1 })).status).toBe(400);
    expect((await u.post(`${H}/fundflows`, { assetId: f.id, date: '2024-01-01', type: 'call', amount: 0 })).status).toBe(400);

    const empty = (await u.get(`${H}/assets/${f.id}/fund?asOf=2024-06-01`)).body;
    expect(empty).toMatchObject({ called: 0, fees: 0, paidIn: 0, distributed: 0, unfunded: 1000000, nav: 0, dpi: null, rvpi: null, tvpi: null, irr: null });

    const c = await u.post(`${H}/fundflows`, { assetId: f.id, date: '2024-01-01', type: 'call', amount: 400000 });
    await u.post(`${H}/fundflows`, { assetId: f.id, date: '2024-01-01', type: 'fee', amount: 10000 });
    await u.post(`${H}/fundflows`, { assetId: f.id, date: '2025-01-01', type: 'distribution', amount: 100000 });
    await u.post(`${H}/valuations`, { assetId: f.id, date: '2025-01-01', value: 380000 });
    expect((await u.patch(`${H}/fundflows/${c.body.id}`, { type: 'fee' })).status).toBe(400);
    expect((await u.get(`${H}/fundflows?assetId=${f.id}`)).body.map((x: any) => x.type)).toEqual(['call', 'fee', 'distribution']);

    const r = (await u.get(`${H}/assets/${f.id}/fund?asOf=2025-01-01`)).body;
    // irr: -410000 + 480000 / (1+r)^(366/365) = 0
    expect(r).toEqual({
      assetId: f.id, asOf: '2025-01-01', currency: 'USD', commitment: 1000000,
      called: 400000, fees: 10000, paidIn: 410000, distributed: 100000, unfunded: 600000, nav: 380000,
      dpi: '0.2439', rvpi: '0.9268', tvpi: '1.1707', irr: '0.1702',
    });
    // only outflows (nav = 0) -> same sign at both ends -> irr null
    const early = (await u.get(`${H}/assets/${f.id}/fund?asOf=2024-01-01`)).body;
    expect(early.irr).toBe(null);
    expect(early.dpi).toBe('0.0000');
  });
});

describe('networth with assets and loans', () => {
  it('converts each asset with rounding and subtracts loan balances', async () => {
    const { u, H } = await newHousehold(s.base);
    await u.post(`${H}/assets`, { name: 'Flat', kind: 'real_estate', currency: 'EUR', acquiredDate: '2026-01-01', acquisitionCost: 10001 });
    await u.post(`${H}/loans`, { name: 'L', principal: 5000, annualRate: '0', termMonths: 5, firstPaymentDate: '2026-05-31' });
    const miss = await u.get(`${H}/reports/networth?from=2026-04&to=2026-05`);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-04-30' });
    await u.put(`${H}/rates/EUR/2026-01-01`, { rate: '1.5' });
    const nw = await u.get(`${H}/reports/networth?from=2025-12&to=2026-05`);
    // 10001 * 1.5 = 15001.5 -> 15002; loan: 5000 before first row, 4000 after it
    expect(nw.body.months).toEqual([
      { month: '2025-12', value: -5000 },
      { month: '2026-01', value: 10002 },
      { month: '2026-02', value: 10002 },
      { month: '2026-03', value: 10002 },
      { month: '2026-04', value: 10002 },
      { month: '2026-05', value: 11002 },
    ]);
  });
  it('reports the earliest missing rate across accounts and assets', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = (await u.post(`${H}/accounts`, { name: 'CHF acc', currency: 'CHF' })).body.id;
    const cat = (await u.post(`${H}/categories`, { name: 'Gift', kind: 'income' })).body.id;
    // the account balance is non-zero only from May: its missing rate is CHF/2026-05-31
    await u.post(`${H}/transactions`, { type: 'income', date: '2026-05-10', accountId: acc, amount: 100, splits: [{ categoryId: cat, amount: 100 }] });
    await u.post(`${H}/assets`, { name: 'UK flat', kind: 'real_estate', currency: 'GBP', acquiredDate: '2026-01-01', acquisitionCost: 100 });
    const r = await u.get(`${H}/reports/networth?from=2026-03&to=2026-05`);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'GBP', date: '2026-03-31' });
  });
});

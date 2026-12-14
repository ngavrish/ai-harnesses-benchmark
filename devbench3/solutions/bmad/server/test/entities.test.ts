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

type U = Awaited<ReturnType<typeof newHousehold>>['u'];
async function ent(u: U, H: string, name: string, type: string): Promise<string> {
  const r = await u.post(`${H}/entities`, { name, type });
  expect(r.status).toBe(201);
  return r.body.id;
}

describe('entities', () => {
  it('CRUD, validation, uniqueness, immutability', async () => {
    const { u, H } = await newHousehold(s.base);
    const r = await u.post(`${H}/entities`, { name: ' Family Trust ', type: 'trust', taxId: 'T-1' });
    expect(r.body).toMatchObject({ name: 'Family Trust', type: 'trust', taxId: 'T-1', version: 1 });
    expect((await u.post(`${H}/entities`, { name: 'family trust', type: 'llc' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await u.post(`${H}/entities`, { name: 'X', type: 'corp' })).status).toBe(400);
    expect((await u.post(`${H}/entities`, { name: 'X', type: 'llc', taxId: 'x'.repeat(31) })).status).toBe(400);
    expect((await u.patch(`${H}/entities/${r.body.id}`, { type: 'llc' })).status).toBe(400);
    const p = await u.patch(`${H}/entities/${r.body.id}`, { taxId: null });
    expect(p.body).toMatchObject({ taxId: null, version: 2 });
    expect((await u.get(`${H}/entities`)).body).toHaveLength(1);
    // account linked to entity
    const acc = await u.post(`${H}/accounts`, { name: 'A', currency: 'USD', entityId: r.body.id });
    expect(acc.body.entityId).toBe(r.body.id);
    expect((await u.del(`${H}/entities/${r.body.id}`)).body.error.code).toBe('IN_USE');
    await u.patch(`${H}/accounts/${acc.body.id}`, { entityId: null });
    expect((await u.del(`${H}/entities/${r.body.id}`)).status).toBe(204);
  });
});

describe('ownerships', () => {
  it('validates, normalizes percent and enforces invariants', async () => {
    const { u, H } = await newHousehold(s.base);
    const A = await ent(u, H, 'Alice', 'individual');
    const T = await ent(u, H, 'Trust', 'trust');
    const B = await ent(u, H, 'Bco', 'llc');
    const C = await ent(u, H, 'Cco', 'llc');
    const L = await ent(u, H, 'Lco', 'llc');
    const own = (ownerId: string, ownedId: string, percent: string, from: string, to: string | null = null) =>
      u.post(`${H}/ownerships`, { ownerId, ownedId, percent, from, to });

    expect((await own(T, A, '10', '2026-01-01')).status).toBe(400); // individual owned
    expect((await own(T, T, '10', '2026-01-01')).status).toBe(400);
    expect((await own(A, T, '0', '2026-01-01')).status).toBe(400);
    expect((await own(A, T, '100.5', '2026-01-01')).status).toBe(400);
    expect((await own(A, T, '1.12345', '2026-01-01')).status).toBe(400);
    expect((await own(A, T, '10', '2026-02-01', '2026-01-01')).status).toBe(400);
    expect((await own(A, crypto.randomUUID(), '10', '2026-01-01')).status).toBe(404);

    const o1 = await own(A, T, '60.00', '2026-01-01', '2026-12-31');
    expect(o1.status).toBe(201);
    expect(o1.body.percent).toBe('60');
    const o2 = await own(B, T, '25.50', '2026-01-01');
    expect(o2.body.percent).toBe('25.5');
    expect((await own(C, T, '14.5', '2026-06-01')).status).toBe(201); // exactly 100
    const ex = await own(L, T, '0.0001', '2026-12-31');
    expect(ex.status).toBe(409);
    expect(ex.body.error.code).toBe('OWNERSHIP_EXCEEDS');
    expect((await own(L, T, '50', '2027-01-01')).status).toBe(201); // after A's stake ends: 25.5 + 14.5 + 50
    // patch that exceeds
    expect((await u.patch(`${H}/ownerships/${o2.body.id}`, { percent: '30' })).body.error.code).toBe('OWNERSHIP_EXCEEDS');
    // cycle T -> B (B owns T)
    const cy = await own(T, B, '10', '2026-03-01');
    expect(cy.body.error.code).toBe('OWNERSHIP_CYCLE');
    // cycle that only exists after the stake ends is fine when dates don't overlap
    expect((await own(T, B, '10', '2025-01-01', '2025-12-31')).status).toBe(201);
    // both violated -> cycle
    await own(L, B, '95', '2026-01-01');
    const both = await own(T, B, '10', '2026-02-01');
    expect(both.body.error.code).toBe('OWNERSHIP_CYCLE');
    // sync path
    const sy = await u.post(`${H}/sync`, { clientId: 'c', ops: [{ opId: '1', entity: 'ownership', action: 'create', id: crypto.randomUUID(), data: { ownerId: L, ownedId: T, percent: '60', from: '2026-07-01' } }] });
    expect(sy.body.results[0]).toMatchObject({ status: 'rejected', code: 'OWNERSHIP_EXCEEDS' });
    // undo path: delete C's stake, add L's 14.5%, undo the delete -> exceeds
    const del = await u.del(`${H}/ownerships/${(await u.get(`${H}/ownerships`)).body.find((o: any) => o.ownerId === C).id}`);
    expect(del.status).toBe(204);
    const delSeq = (await u.get(`${H}/changes?since=0`)).body.cursor;
    expect((await own(L, T, '14.5', '2026-06-01', '2026-12-31')).status).toBe(201);
    const un = await u.post(`${H}/undo`, { seq: delSeq });
    expect(un.status).toBe(409);
    expect(un.body.error.code).toBe('OWNERSHIP_EXCEEDS');

    // list order: by ownedId, then from
    const list = (await u.get(`${H}/ownerships`)).body;
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      expect(a.ownedId < b.ownedId || (a.ownedId === b.ownedId && a.from <= b.from)).toBe(true);
    }
    // in use
    expect((await u.del(`${H}/entities/${T}`)).body.error.code).toBe('IN_USE');
  });

  it('structure and look-through networth', async () => {
    const { u, H, hid } = await newHousehold(s.base);
    const P = await ent(u, H, 'Parent', 'individual');
    const Hc = await ent(u, H, 'holding', 'llc');
    const T = await ent(u, H, 'Alpha Trust', 'trust');
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: Hc, percent: '50', from: '2026-01-01' });
    await u.post(`${H}/ownerships`, { ownerId: Hc, ownedId: T, percent: '33.3333', from: '2026-01-01' });
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: T, percent: '10', from: '2027-01-01' });
    await u.post(`${H}/accounts`, { name: 'HC', currency: 'USD', openingBalance: 100000, entityId: Hc });
    await u.post(`${H}/accounts`, { name: 'TE', currency: 'EUR', openingBalance: 10000, entityId: T });
    await u.post(`${H}/assets`, { name: 'House', kind: 'real_estate', entityId: T, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 50000 });
    await u.post(`${H}/loans`, { name: 'Mort', principal: 20000, annualRate: '5', termMonths: 12, firstPaymentDate: '2026-12-01', entityId: T });

    const st = await u.get(`${H}/structure?asOf=2026-06-01`);
    expect(st.body).toEqual({
      asOf: '2026-06-01',
      entities: [
        { id: T, name: 'Alpha Trust', type: 'trust', owners: [{ ownerId: Hc, percent: '33.3333' }] },
        { id: Hc, name: 'holding', type: 'llc', owners: [{ ownerId: P, percent: '50' }] },
        { id: P, name: 'Parent', type: 'individual', owners: [] },
      ],
    });
    expect((await u.get(`${H}/structure`)).body.asOf).toBe('2026-06-15');

    const miss = await u.get(`${H}/entities/${P}/networth?asOf=2026-06-01`);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-06-01' });
    await u.put(`${H}/rates/EUR/2026-01-01`, { rate: '1.123457' });

    // direct(T) = 10000 * 1.123457 + 50000 - 20000 = 41234.57
    const nt = await u.get(`${H}/entities/${T}/networth?asOf=2026-06-01`);
    expect(nt.body).toEqual({ entityId: T, asOf: '2026-06-01', direct: 41235, total: 41235, holdings: [] });
    const nh = await u.get(`${H}/entities/${Hc}/networth?asOf=2026-06-01`);
    expect(nh.body).toEqual({ entityId: Hc, asOf: '2026-06-01', direct: 100000, total: 113745, holdings: [{ entityId: T, effectivePercent: '33.333300', value: 13745 }] });
    const np = await u.get(`${H}/entities/${P}/networth?asOf=2026-06-01`);
    const expHold = [{ entityId: Hc, effectivePercent: '50.000000', value: 50000 }, { entityId: T, effectivePercent: '16.666650', value: 6872 }]
      .sort((a, b) => (a.entityId < b.entityId ? -1 : 1));
    expect(np.body).toEqual({ entityId: P, asOf: '2026-06-01', direct: 0, total: 56872, holdings: expHold });
    expect((await u.get(`${H}/entities/${crypto.randomUUID()}/networth`)).status).toBe(404);
    expect((await u.get(`${H}/entities/${P}/networth?asOf=x`)).status).toBe(400);

    // restricted entity access
    const ed = await newHousehold(s.base);
    await u.post(`${H}/members`, { email: ed.u.email, role: 'viewer' });
    db().run('UPDATE members SET entities = ? WHERE hid = ? AND user_id = ?', JSON.stringify([T]), hid, ed.u.userId);
    const rs = await ed.u.get(`${H}/structure?asOf=2026-06-01`);
    expect(rs.body.entities.map((e: any) => e.id)).toEqual([T]);
    expect((await ed.u.get(`${H}/entities/${P}/networth`)).status).toBe(404);
    expect((await ed.u.get(`${H}/entities/${T}/networth?asOf=2026-06-01`)).body.direct).toBe(41235);
  });
});

describe('backup round trip', () => {
  it('restores family office data with remapped ids', async () => {
    const { u, H, hid } = await newHousehold(s.base);
    db().run(
      "INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?)",
      hid,
      JSON.stringify({ id: 's', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z', cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1 }),
    );
    const P = await ent(u, H, 'Parent', 'individual');
    const T = await ent(u, H, 'Trust', 'trust');
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: T, percent: '40', from: '2026-01-01' });
    const acc = (await u.post(`${H}/accounts`, { name: 'Broker', currency: 'USD', openingBalance: 5000, entityId: T })).body.id;
    await u.post(`${H}/trades`, { accountId: acc, date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '2', price: 1000 });
    await u.put(`${H}/prices/AAPL/2026-01-01`, { price: 1200 });
    const asset = (await u.post(`${H}/assets`, { name: 'Fund', kind: 'private_fund', currency: 'USD', acquiredDate: '2026-01-01', acquisitionCost: 0, commitment: 100, entityId: T })).body.id;
    await u.post(`${H}/fundflows`, { assetId: asset, date: '2026-01-02', type: 'call', amount: 50 });
    await u.post(`${H}/valuations`, { assetId: asset, date: '2026-01-03', value: 70 });
    await u.post(`${H}/loans`, { name: 'L', principal: 1000, annualRate: '0', termMonths: 2, firstPaymentDate: '2026-12-01', entityId: T, assetId: asset, accountId: acc });
    const before = (await u.get(`${H}/entities/${P}/networth?asOf=2026-06-01`)).body;
    const bk = await u.get(`${H}/backup`);
    expect(bk.status).toBe(200);
    expect(bk.body.prices).toEqual([{ symbol: 'AAPL', date: '2026-01-01', price: 1200 }]);
    expect(bk.body.trades[0].version).toBeUndefined();
    const rs = await u.post('/api/households/restore', bk.body);
    expect(rs.status).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const ents = (await u.get(`${H2}/entities`)).body;
    const P2 = ents.find((e: any) => e.name === 'Parent').id;
    expect(P2).not.toBe(P);
    const after = (await u.get(`${H2}/entities/${P2}/networth?asOf=2026-06-01`)).body;
    // P: 40% of T; direct(T) = 5000 - 2000 + 2400 + 70 - 1000 = 4470 -> 1788
    expect(before.total).toBe(1788);
    expect(after.total).toBe(1788);
    expect((await u.get(`${H2}/prices`)).body).toEqual([{ symbol: 'AAPL', date: '2026-01-01', price: 1200 }]);
  });
});

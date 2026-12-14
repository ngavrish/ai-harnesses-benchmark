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

async function hh(base = 'USD') {
  const h = await setupHousehold(ts, base);
  setFamilyPlan(ts, h.hid);
  const api = (m: string, p: string, b?: unknown) => ts.api(m, h.H + p, b, h.token);
  const ent = async (name: string, type = 'llc') => (await api('POST', '/entities', { name, type })).body;
  const own = (ownerId: string, ownedId: string, percent: string, from = '2025-01-01', to: string | null = null) => api('POST', '/ownerships', { ownerId, ownedId, percent, from, to });
  return { ...h, api, ent, own };
}

describe('ENTITIES contract', () => {
  it('entity validation and fields', async () => {
    const { api, ent } = await hh();
    const r = await api('POST', '/entities', { name: '  Acme  ', type: 'trust', taxId: 'X'.repeat(30) });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: r.body.id, name: 'Acme', type: 'trust', taxId: 'X'.repeat(30), residence: null, version: 1 });
    expect((await api('POST', '/entities', { name: 'B', type: 'llc', taxId: 'X'.repeat(31) })).status).toBe(400);
    expect((await api('POST', '/entities', { name: 'acme', type: 'llc' })).body.error.code).toBe('DUPLICATE_NAME');
    const b = await ent('Bee');
    expect((await api('PATCH', `/entities/${b.id}`, { name: 'ACME' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await api('PATCH', `/entities/${b.id}`, { taxId: '123' })).body).toMatchObject({ taxId: '123', version: 2 });
    expect((await api('PATCH', `/entities/${b.id}`, { type: 'llc' })).status).toBe(200);
    for (const t of ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other']) expect((await api('POST', '/entities', { name: `E-${t}`, type: t })).status).toBe(201);
  });

  it('percent normalization', async () => {
    const { ent, own, api } = await hh();
    const A = await ent('A');
    const B = await ent('B');
    const cases: Array<[string, string]> = [
      ['25.50', '25.5'],
      ['10.0', '10'],
      ['0.0001', '0.0001'],
      ['5', '5'],
      ['1.2300', '1.23'],
    ];
    for (const [i, o] of cases) {
      const r = await own(A.id, B.id, i, '2020-01-01', '2020-01-01');
      expect(r.status, i).toBe(201);
      expect(r.body.percent).toBe(o);
      await api('DELETE', `/ownerships/${r.body.id}`);
    }
    let r = await own(A.id, B.id, '100.0');
    expect(r.body.percent).toBe('100');
    await api('DELETE', `/ownerships/${r.body.id}`);
    for (const bad of ['0', '0.0000', '100.0001', '1000', '1.23456', '.5', '5.', 5 as any]) {
      r = await own(A.id, B.id, bad);
      expect(r.status, String(bad)).toBe(400);
    }
    expect((await own(A.id, B.id, '10', '2025-02-01', '2025-01-31')).status).toBe(400);
    expect((await own(A.id, B.id, '10', '2025-02-01', '2025-02-01')).status).toBe(201);
  });

  it('OWNERSHIP_EXCEEDS with date ranges, CYCLE, both → CYCLE, PATCH, undo', async () => {
    const { ent, own, api, H, token } = await hh();
    const A = await ent('A');
    const B = await ent('B');
    const C = await ent('C');
    const D = await ent('D');
    // A owns 60% of B in 2025; C owns 40% always → 100 ok
    const ab = (await own(A.id, B.id, '60', '2025-01-01', '2025-12-31')).body;
    expect((await own(C.id, B.id, '40', '2024-01-01')).status).toBe(201);
    // D 1% overlapping only on 2025-12-31 → exceeds
    let r = await own(D.id, B.id, '1', '2025-12-31');
    expect(r.body.error.code).toBe('OWNERSHIP_EXCEEDS');
    expect((await own(D.id, B.id, '60', '2026-01-01')).status).toBe(201);
    // fractional exactness: 33.3333 + 33.3333 + 33.3334 = 100 ok
    const E = await ent('E');
    expect((await own(A.id, E.id, '33.3333')).status).toBe(201);
    expect((await own(B.id, E.id, '33.3333')).status).toBe(201);
    expect((await own(C.id, E.id, '33.3334')).status).toBe(201);
    expect((await own(D.id, E.id, '0.0001')).body.error.code).toBe('OWNERSHIP_EXCEEDS');
    // cycle: B → A while A → B in 2025
    r = await own(B.id, A.id, '10', '2025-06-01', '2025-06-01');
    expect(r.body.error.code).toBe('OWNERSHIP_CYCLE');
    // both violated → CYCLE : B → A 100% while A already... A owned by nobody; make A owned 100 by D then B→A
    const F = await ent('F');
    expect((await own(F.id, A.id, '100')).status).toBe(201);
    r = await own(B.id, A.id, '50', '2025-03-01', '2025-03-01');
    expect(r.body.error.code).toBe('OWNERSHIP_CYCLE');
    // PATCH ab to overlap more with D (2026) → exceeds
    r = await api('PATCH', `/ownerships/${ab.id}`, { to: '2026-01-01' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('OWNERSHIP_EXCEEDS');
    r = await api('PATCH', `/ownerships/${ab.id}`, { percent: '60.000' });
    expect(r.body.percent).toBe('60');
    // self-ownership through PATCH
    expect((await api('PATCH', `/ownerships/${ab.id}`, { ownerId: B.id })).status).toBe(400);
    // undo of delete that would now exceed
    expect((await api('DELETE', `/ownerships/${ab.id}`)).status).toBe(204);
    const G = await ent('G');
    expect((await own(G.id, B.id, '60', '2025-01-01', '2025-12-31')).status).toBe(201);
    const ch = (await api('GET', '/changes?since=0')).body.changes.find((x: any) => x.id === ab.id && x.deleted);
    const u = await ts.api('POST', `${H}/undo`, { seq: ch.seq }, token);
    expect(u.status).toBe(409);
    expect(u.body.error.code).toBe('OWNERSHIP_EXCEEDS');
    // list ordering ownedId, from, creation
    r = await api('GET', '/ownerships');
    const keys = r.body.map((o: any) => `${o.ownedId}|${o.from}`);
    expect(keys).toEqual([...keys].sort());
    // individual cannot be owned
    const I = await ent('Ivan', 'individual');
    expect((await own(A.id, I.id, '1')).body.error.code).toBe('VALIDATION');
    // structure: owners active on D
    r = await api('GET', '/structure?asOf=2026-06-01');
    const sb = r.body.entities.find((e: any) => e.id === B.id);
    expect(sb.owners).toEqual(
      [
        { ownerId: C.id, percent: '40' },
        { ownerId: D.id, percent: '60' },
      ].sort((x, y) => (x.ownerId < y.ownerId ? -1 : 1)),
    );
    expect(r.body.entities.map((e: any) => e.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Ivan']);
    // delete IN_USE
    expect((await api('DELETE', `/entities/${A.id}`)).body.error.code).toBe('IN_USE');
  });

  it('effectivePercent 6 decimals (diamond + chain), networth direct/total exact with rates and trades', async () => {
    const { ent, own, api, acc } = await hh('USD');
    const A = await ent('A');
    const B = await ent('B');
    const C = await ent('C');
    const X = await ent('X');
    // A→B 33.3333, A→C 50, B→X 33.3333, C→X 10
    await own(A.id, B.id, '33.3333');
    await own(A.id, C.id, '50');
    await own(B.id, X.id, '33.3333');
    await own(C.id, X.id, '10');
    // X direct: EUR account 1001 cents @ 1.234567 = 1235.801567 USD ; plus trades
    const xe = await acc('XE', 'EUR', 1001);
    await api('PATCH', `/accounts/${xe.id}`, { entityId: X.id });
    await api('PUT', '/rates/EUR/2025-01-01', { rate: '1.234567' });
    // B direct: USD account 333
    const bu = await acc('BU', 'USD', 333);
    await api('PATCH', `/accounts/${bu.id}`, { entityId: B.id });
    // A direct: USD account with trade: balance 1000 - (3*10+1)=969, position 3 * 12 = 36 → 1005
    const au = await acc('AU', 'USD', 1000);
    await api('PATCH', `/accounts/${au.id}`, { entityId: A.id });
    await api('POST', '/trades', { accountId: au.id, date: '2025-01-01', symbol: 'S', side: 'buy', quantity: '3', price: 10, fee: 1 });
    let r = await api('GET', `/entities/${A.id}/networth?asOf=2025-06-01`);
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'PRICE_MISSING', symbol: 'S', date: '2025-06-01' });
    await api('PUT', '/prices/S/2025-01-01', { price: 12 });
    r = await api('GET', `/entities/${A.id}/networth?asOf=2025-06-01`);
    expect(r.status).toBe(200);
    // eff X = 0.333333*0.333333 + 0.5*0.1 = 0.11111088889 + 0.05 = 0.16111088889 → 16.111088889% → "16.111089"
    // X value = 0.16111088889 * 1235.801567 = 199.0997... compute exactly below
    const effX = (333333n * 333333n) / 1n; // ×1e-12
    const effXnum = effX + 50n * 10n * 10n ** 8n; // 0.05 = 5e10 ×1e-12
    // X direct exact = 1001 * 1234567 / 1e6
    const xNum = 1001n * 1234567n; // ×1e-6
    const vX = effXnum * xNum; // ×1e-18
    const roundE = (n: bigint, e: bigint) => (2n * n + e) / (2n * e);
    const bVal = roundE(333333n * 333n, 1000000n); // 0.333333*333=110.99989 → 111
    const xVal = roundE(vX, 10n ** 18n);
    const total = roundE(1005n * 10n ** 18n + 333333n * 333n * 10n ** 12n + vX, 10n ** 18n);
    const holdings = [
      { entityId: B.id, effectivePercent: '33.333300', value: Number(bVal) },
      { entityId: C.id, effectivePercent: '50.000000', value: 0 },
      { entityId: X.id, effectivePercent: '16.111089', value: Number(xVal) },
    ].sort((x, y) => (x.entityId < y.entityId ? -1 : 1));
    expect(r.body).toEqual({ entityId: A.id, asOf: '2025-06-01', direct: 1005, total: Number(total), holdings });
    // X networth direct rounding: 1235.801567 → 1236
    r = await api('GET', `/entities/${X.id}/networth?asOf=2025-06-01`);
    expect(r.body).toEqual({ entityId: X.id, asOf: '2025-06-01', direct: 1236, total: 1236, holdings: [] });
    // ownership outside date ignored
    r = await api('GET', `/entities/${A.id}/networth?asOf=2024-06-01`);
    expect(r.body.holdings).toEqual([]);
    expect(r.body.direct).toBe(1000);
  });

  it('PRICE_MISSING precedes RATE_MISSING in entity networth; sync & backup of entity/ownership', async () => {
    const { ent, api, acc } = await hh('USD');
    const A = await ent('A');
    const a = await acc('AE', 'GBP', 100);
    await api('PATCH', `/accounts/${a.id}`, { entityId: A.id });
    await api('POST', '/trades', { accountId: a.id, date: '2025-01-01', symbol: 'Q', side: 'buy', quantity: '1', price: 10 });
    let r = await api('GET', `/entities/${A.id}/networth?asOf=2025-02-01`);
    expect(r.body.error.code).toBe('PRICE_MISSING');
    await api('PUT', '/prices/Q/2025-01-01', { price: 10 });
    r = await api('GET', `/entities/${A.id}/networth?asOf=2025-02-01`);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'GBP', date: '2025-02-01' });
    const id = crypto.randomUUID();
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'entity', action: 'create', id, data: { name: 'Synced', type: 'trust', taxId: null } }] });
    expect(r.body.results[0].status).toBe('applied');
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '2', entity: 'ownership', action: 'create', id: crypto.randomUUID(), data: { ownerId: id, ownedId: id, percent: '1', from: '2025-01-01', to: null } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    const o1 = crypto.randomUUID();
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '3', entity: 'ownership', action: 'create', id: o1, data: { ownerId: A.id, ownedId: id, percent: '50.10', from: '2025-01-01', to: null } }] });
    expect(r.body.results[0].status).toBe('applied');
    expect((await api('GET', `/ownerships/${o1}`)).body.percent).toBe('50.1');
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '4', entity: 'ownership', action: 'create', id: crypto.randomUUID(), data: { ownerId: id, ownedId: A.id, percent: '50', from: '2025-01-01', to: null } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'OWNERSHIP_CYCLE' });
    const b = (await api('GET', '/backup')).body;
    expect(b.entities.length).toBe(2);
    expect(b.ownerships[0]).toMatchObject({ percent: '50.1', to: null });
    expect(b.ownerships[0].version).toBeUndefined();
    const ch = (await api('GET', '/changes?since=0')).body;
    const snap = (await api('GET', `/snapshot?seq=${ch.cursor}`)).body;
    expect(snap.entities.length).toBe(2);
    expect(snap.ownerships.length).toBe(1);
    expect(snap.accounts.find((x: any) => x.id === a.id).entityId).toBe(A.id);
  });

  it('effectivePercent half-away rounding at 6th decimal; value rounding; invalid asOf', async () => {
    const { ent, own, api, acc } = await hh();
    const A = await ent('A');
    const B = await ent('B');
    const C = await ent('C');
    await own(A.id, B.id, '12.5');
    await own(B.id, C.id, '0.0001');
    const c1 = await acc('C1', 'USD', 40000000);
    await api('PATCH', `/accounts/${c1.id}`, { entityId: C.id });
    const r = await api('GET', `/entities/${A.id}/networth?asOf=2025-02-01`);
    // eff C = 0.125 * 0.000001 = 1.25e-7 → 0.0000125 % → "0.000013"; value = 40000000 * 1.25e-7 = 5
    const hC = r.body.holdings.find((h: any) => h.entityId === C.id);
    expect(hC).toEqual({ entityId: C.id, effectivePercent: '0.000013', value: 5 });
    expect(r.body.total).toBe(5);
    expect((await api('GET', `/entities/${A.id}/networth?asOf=2025-02-30`)).status).toBe(400);
    expect((await api('GET', `/entities/${crypto.randomUUID()}/networth`)).status).toBe(404);
    expect((await api('GET', '/structure?asOf=bad')).status).toBe(400);
  });
});

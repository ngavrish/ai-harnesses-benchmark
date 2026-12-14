// ENTITIES.md: юрлица, доли владения (инварианты по датам), структура, капитал насквозь.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, uuid } from './h';

async function fam() {
  const H = await hh('EUR', 'family');
  const ent = async (name: string, type: string) => ok(await H.c('POST', '/entities', { name, type }), 201);
  const own = async (b: any) => ok(await H.c('POST', '/ownerships', { to: null, ...b }), 201);
  const anna = await ent('Anna', 'individual'); const boris = await ent('Boris', 'individual');
  const hold = await ent('Holding SAS', 'llc'); const trust = await ent('Family Trust', 'trust'); const opco = await ent('OpCo', 'llc');
  return { ...H, ent, own, anna, boris, hold, trust, opco };
}

describe('entities and ownership', () => {
  it('E01 entity CRUD, validation, accounts link, IN_USE', async () => {
    const H = await fam();
    for (const b of [{ name: 'X', type: 'company' }, { name: ' ', type: 'llc' }, { name: 'X', type: 'llc', taxId: 'x'.repeat(31) }]) err(await H.c('POST', '/entities', b), 400, 'VALIDATION');
    err(await H.c('POST', '/entities', { name: 'anna', type: 'trust' }), 409, 'DUPLICATE_NAME');
    err(await H.c('PATCH', `/entities/${H.hold.id}`, { type: 'trust' }), 400, 'VALIDATION');
    expect(ok(await H.c('PATCH', `/entities/${H.hold.id}`, { taxId: 'FR123' })).taxId).toBe('FR123');
    err(await H.c('POST', '/accounts', { name: 'A', currency: 'EUR', entityId: uuid() }), 404, 'NOT_FOUND');
    const a = ok(await H.c('POST', '/accounts', { name: 'A', currency: 'EUR', entityId: H.hold.id }), 201); expect(a.entityId).toBe(H.hold.id);
    err(await H.c('DELETE', `/entities/${H.hold.id}`), 409, 'IN_USE');
    ok(await H.c('PATCH', `/accounts/${a.id}`, { entityId: null })); expect((await H.c('DELETE', `/entities/${H.hold.id}`)).status).toBe(204);
  });
  it('E02 ownership validation, normalisation, sum ≤ 100 and acyclicity over time', async () => {
    const H = await fam();
    for (const b of [{ ownerId: H.anna.id, ownedId: H.anna.id, percent: '10', from: '2026-01-01' }, { ownerId: H.hold.id, ownedId: H.anna.id, percent: '10', from: '2026-01-01' },
      { ownerId: H.anna.id, ownedId: H.hold.id, percent: '0', from: '2026-01-01' }, { ownerId: H.anna.id, ownedId: H.hold.id, percent: '100.0001', from: '2026-01-01' },
      { ownerId: H.anna.id, ownedId: H.hold.id, percent: '10.12345', from: '2026-01-01' }, { ownerId: H.anna.id, ownedId: H.hold.id, percent: '10', from: '2026-02-01', to: '2026-01-01' }])
      err(await H.c('POST', '/ownerships', b), 400, 'VALIDATION');
    const o1 = await H.own({ ownerId: H.anna.id, ownedId: H.hold.id, percent: '060.50', from: '2026-01-01', to: '2026-06-30' }); expect(o1.percent).toBe('60.5');
    await H.own({ ownerId: H.boris.id, ownedId: H.hold.id, percent: '39.5', from: '2026-01-01' });
    err(await H.c('POST', '/ownerships', { ownerId: H.trust.id, ownedId: H.hold.id, percent: '0.0001', from: '2026-03-01' }), 409, 'OWNERSHIP_EXCEEDS');
    await H.own({ ownerId: H.trust.id, ownedId: H.hold.id, percent: '60.5', from: '2026-07-01' });               // после ухода Анны — можно
    err(await H.c('PATCH', `/ownerships/${o1.id}`, { to: '2026-07-01' }), 409, 'OWNERSHIP_EXCEEDS');
    await H.own({ ownerId: H.hold.id, ownedId: H.opco.id, percent: '100', from: '2026-01-01' });
    await H.own({ ownerId: H.opco.id, ownedId: H.trust.id, percent: '10', from: '2026-01-01', to: '2026-06-30' });   // trust→hold только с 07-01: цикла нет
    err(await H.c('PATCH', `/ownerships/${o1.id}`, { ownerId: H.trust.id }), 409, 'OWNERSHIP_CYCLE');
    err(await H.c('POST', '/ownerships', { ownerId: H.opco.id, ownedId: H.trust.id, percent: '5', from: '2026-08-01' }), 409, 'OWNERSHIP_CYCLE');
    err(await H.c('POST', '/ownerships', { ownerId: H.opco.id, ownedId: H.hold.id, percent: '50', from: '2026-01-01' }), 409, 'OWNERSHIP_CYCLE');   // и цикл, и >100 → цикл
    const s = ok(await H.c('POST', '/sync', { clientId: 'o', ops: [{ opId: '1', entity: 'ownership', action: 'create', id: uuid(), data: { ownerId: H.hold.id, ownedId: H.opco.id, percent: '1', from: '2026-01-01', to: null } }] }));
    expect([s.results[0].status, s.results[0].code]).toEqual(['rejected', 'OWNERSHIP_EXCEEDS']);
    const st = ok(await H.c('GET', '/structure?asOf=2026-03-01')); const hold = st.entities.find((e: any) => e.id === H.hold.id);
    expect(hold.owners).toEqual([{ ownerId: H.anna.id, percent: '60.5' }, { ownerId: H.boris.id, percent: '39.5' }].sort((a, b) => (a.ownerId < b.ownerId ? -1 : 1)));
    expect(st.entities.map((e: any) => e.name)).toEqual(['Anna', 'Boris', 'Family Trust', 'Holding SAS', 'OpCo']);
    err(await H.c('DELETE', `/entities/${H.opco.id}`), 409, 'IN_USE');
  });
  it('E03 look-through net worth: exact multi-path shares, currency without intermediate rounding', async () => {
    const H = await fam();
    ok(await H.c('PUT', '/rates/USD/2026-01-01', { rate: '0.333333' }));
    await H.own({ ownerId: H.anna.id, ownedId: H.hold.id, percent: '33.3333', from: '2026-01-01' });
    await H.own({ ownerId: H.anna.id, ownedId: H.trust.id, percent: '50', from: '2026-01-01' });
    await H.own({ ownerId: H.trust.id, ownedId: H.hold.id, percent: '33.3333', from: '2026-01-01' });
    await H.own({ ownerId: H.hold.id, ownedId: H.opco.id, percent: '75', from: '2026-01-01' });
    ok(await H.c('POST', '/accounts', { name: 'Anna cash', currency: 'EUR', openingBalance: 1000, entityId: H.anna.id }), 201);
    ok(await H.c('POST', '/accounts', { name: 'Hold USD', currency: 'USD', openingBalance: 1, entityId: H.hold.id }), 201);       // 1 × 0.333333 = 0.333333
    ok(await H.c('POST', '/accounts', { name: 'Hold USD2', currency: 'USD', openingBalance: 1, entityId: H.hold.id }), 201);      // ещё 0.333333 — без округления по счёту
    ok(await H.c('POST', '/accounts', { name: 'OpCo', currency: 'EUR', openingBalance: 1000000, entityId: H.opco.id }), 201);
    ok(await H.c('POST', '/accounts', { name: 'Trust', currency: 'EUR', openingBalance: 300, entityId: H.trust.id }), 201);
    const n = ok(await H.c('GET', `/entities/${H.anna.id}/networth?asOf=2026-02-01`));
    // доля Анны в Holding = 0.333333 + 0.5 × 0.333333 = 0.4999995; в OpCo = 0.4999995 × 0.75 = 0.374999625; в Trust = 0.5
    const order = [H.hold.id, H.opco.id, H.trust.id].sort();
    const exp: Record<string, any> = { [H.hold.id]: { effectivePercent: '49.999950', value: 0 }, [H.opco.id]: { effectivePercent: '37.499963', value: 374999.625 }, [H.trust.id]: { effectivePercent: '50.000000', value: 150 } };
    expect(n.direct).toBe(1000);
    // Holding: 0.666666 × 0.4999995 = 0.333332666667 → 0; OpCo: 1 000 000 × 0.374999625 = 374999.625 → 375000; Trust 150; итого 1000 + 0.3333327 + 374999.625 + 150 = 376149.958 → 376150
    expect(n.holdings).toEqual(order.map(id => ({ entityId: id, effectivePercent: exp[id].effectivePercent, value: id === H.opco.id ? 375000 : exp[id].value })));
    expect(n.total).toBe(376150);
    const tr = ok(await H.c('GET', `/entities/${H.trust.id}/networth?asOf=2026-02-01`)); expect(tr.holdings.map((x: any) => x.effectivePercent).sort()).toEqual(['24.999975', '33.333300'].sort());
    err(await H.c('GET', `/entities/${H.hold.id}/networth?asOf=2025-12-31`), 422, 'RATE_MISSING');   // у Анны в 2025 долей нет, а у Holding — USD-счета
  });
});

// ASSETS.md: активы и оценки, частные фонды (DPI/RVPI/TVPI/IRR), обязательства, капитал.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, uuid } from './h';

describe('assets', () => {
  it('B01 validation, uniqueness, immutability, IN_USE', async () => {
    const H = await hh('USD', 'family'); const base = { name: 'House', kind: 'real_estate', currency: 'EUR', acquiredDate: '2026-01-15', acquisitionCost: 500000 };
    for (const b of [{ ...base, kind: 'boat' }, { ...base, acquisitionCost: -1 }, { ...base, commitment: 5 }, { ...base, kind: 'private_fund' }, { ...base, disposedDate: '2026-02-01' },
      { ...base, disposedDate: '2026-01-01', disposalProceeds: 1 }, { ...base, currency: 'eur' }])
      err(await H.c('POST', '/assets', b), 400, 'VALIDATION');
    err(await H.c('POST', '/assets', { ...base, entityId: uuid() }), 404, 'NOT_FOUND');
    const a = ok(await H.c('POST', '/assets', base), 201); expect(a).toMatchObject({ entityId: null, disposedDate: null, disposalProceeds: null, commitment: null, version: 1 });
    err(await H.c('POST', '/assets', { ...base, name: 'house' }), 409, 'DUPLICATE_NAME');
    err(await H.c('PATCH', `/assets/${a.id}`, { kind: 'art' }), 400, 'VALIDATION'); err(await H.c('PATCH', `/assets/${a.id}`, { currency: 'USD' }), 400, 'VALIDATION');
    const v = ok(await H.c('POST', '/valuations', { assetId: a.id, date: '2026-03-01', value: 600000 }), 201); expect(v.source).toBe('');
    err(await H.c('POST', '/valuations', { assetId: a.id, date: '2026-03-01', value: 1 }), 409, 'DUPLICATE');
    err(await H.c('POST', '/fundflows', { assetId: a.id, date: '2026-03-01', type: 'call', amount: 1 }), 400, 'VALIDATION');
    err(await H.c('DELETE', `/assets/${a.id}`), 409, 'IN_USE');
    err(await H.c('PATCH', `/valuations/${v.id}`, { assetId: uuid() }), 400, 'VALIDATION');
  });
  it('B02 value over time, disposal, networth with assets and loans', async () => {
    const H = await hh('USD', 'family'); ok(await H.c('PUT', '/rates/EUR/2026-01-01', { rate: '1.1' }));
    const a = ok(await H.c('POST', '/assets', { name: 'House', kind: 'real_estate', currency: 'EUR', acquiredDate: '2026-01-15', acquisitionCost: 500000 }), 201);
    ok(await H.c('POST', '/valuations', { assetId: a.id, date: '2026-01-10', value: 1 }), 201);
    ok(await H.c('POST', '/valuations', { assetId: a.id, date: '2026-03-01', value: 600000, source: 'appraisal' }), 201);
    const val = async (d: string) => ok(await H.c('GET', `/assets/${a.id}/value?asOf=${d}`));
    expect(await val('2026-01-14')).toEqual({ assetId: a.id, asOf: '2026-01-14', currency: 'EUR', value: 0, held: false, gain: null, realized: null });
    expect((await val('2026-02-01')).value).toBe(500000); expect((await val('2026-03-31'))).toMatchObject({ value: 600000, gain: 100000, held: true });
    const l = ok(await H.c('POST', '/loans', { name: 'Mortgage', principal: 400000, annualRate: '6', termMonths: 120, firstPaymentDate: '2026-02-28', assetId: a.id }), 201);
    const sch = ok(await H.c('GET', `/loans/${l.id}/schedule`));
    const nw = ok(await H.c('GET', '/reports/networth?from=2026-01&to=2026-03')).months;
    expect(nw).toEqual([{ month: '2026-01', value: 550000 - 400000 }, { month: '2026-02', value: 550000 - sch.rows[0].balance }, { month: '2026-03', value: 660000 - sch.rows[1].balance }]);
    err(await H.c('DELETE', `/assets/${a.id}`), 409, 'IN_USE');
    ok(await H.c('PATCH', `/assets/${a.id}`, { disposedDate: '2026-05-01', disposalProceeds: 650000 }));
    expect(await val('2026-05-01')).toMatchObject({ value: 0, held: false, gain: null, realized: 150000 });
    ok(await H.c('PUT', '/period', { closedThrough: '2026-02' }));
    err(await H.c('POST', '/valuations', { assetId: a.id, date: '2026-02-15', value: 1 }), 409, 'PERIOD_CLOSED');
  });
  it('B03 private fund metrics and IRR', async () => {
    const H = await hh('USD', 'family');
    const f = ok(await H.c('POST', '/assets', { name: 'PE I', kind: 'private_fund', currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 0, commitment: 100000 }), 201);
    const flow = (date: string, type: string, amount: number) => H.c('POST', '/fundflows', { assetId: f.id, date, type, amount });
    for (const [d, t, a] of [['2025-01-01', 'call', 40000], ['2025-01-01', 'fee', 1000], ['2025-07-01', 'call', 30000], ['2026-01-01', 'distribution', 20000]] as const) ok(await flow(d, t, a), 201);
    err(await flow('2026-01-01', 'dividend', 1), 400, 'VALIDATION'); err(await flow('2026-01-01', 'call', 0), 400, 'VALIDATION');
    ok(await H.c('POST', '/valuations', { assetId: f.id, date: '2026-01-01', value: 80000 }), 201);
    const m = ok(await H.c('GET', `/assets/${f.id}/fund?asOf=2026-01-01`));
    expect(m).toMatchObject({ commitment: 100000, called: 70000, fees: 1000, paidIn: 71000, distributed: 20000, unfunded: 30000, nav: 80000, dpi: '0.2817', rvpi: '1.1268', tvpi: '1.4085' });
    expect(m.irr).toMatch(/^0\.\d{4}$/);
    const cfs = [['2025-01-01', -41000], ['2025-07-01', -30000], ['2026-01-01', 20000 + 80000]] as const;
    const npv = (r: number) => cfs.reduce((s, [d, v]) => s + v / Math.pow(1 + r, (Date.parse(d) - Date.parse('2025-01-01')) / 86400e3 / 365), 0);
    const r = Number(m.irr); expect(npv(r - 0.00005) * npv(r + 0.00005)).toBeLessThanOrEqual(0);
    const e = ok(await H.c('GET', `/assets/${f.id}/fund?asOf=2024-12-31`)); expect([e.paidIn, e.dpi, e.irr, e.nav]).toEqual([0, null, null, 0]);
    const art = ok(await H.c('POST', '/assets', { name: 'Art', kind: 'art', currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1 }), 201);
    err(await H.c('GET', `/assets/${art.id}/fund`), 400, 'VALIDATION');
  });
  it('B04 entity look-through includes assets and its loans', async () => {
    const H = await hh('USD', 'family'); const me = ok(await H.c('POST', '/entities', { name: 'Me', type: 'individual' }), 201);
    const sci = ok(await H.c('POST', '/entities', { name: 'SCI', type: 'llc' }), 201);
    ok(await H.c('POST', '/ownerships', { ownerId: me.id, ownedId: sci.id, percent: '50', from: '2026-01-01' }), 201);
    ok(await H.c('PUT', '/rates/EUR/2026-01-01', { rate: '1.000001' }));
    const flat = ok(await H.c('POST', '/assets', { name: 'Flat', kind: 'real_estate', currency: 'EUR', entityId: sci.id, acquiredDate: '2026-01-01', acquisitionCost: 300001 }), 201);
    ok(await H.c('POST', '/loans', { name: 'SCI loan', principal: 100000, annualRate: '0', termMonths: 10, firstPaymentDate: '2026-02-01', entityId: sci.id, assetId: flat.id }), 201);
    const n = ok(await H.c('GET', `/entities/${sci.id}/networth?asOf=2026-03-15`));
    // 300001 × 1.000001 = 300001.300001 − остаток 80000 → 220001.300001 → 220001
    expect([n.direct, n.total]).toEqual([220001, 220001]);
    const p = ok(await H.c('GET', `/entities/${me.id}/networth?asOf=2026-03-15`)); expect(p.holdings[0].value).toBe(110001); expect(p.total).toBe(110001);
    err(await H.c('DELETE', `/entities/${sci.id}`), 409, 'IN_USE');
  });
});

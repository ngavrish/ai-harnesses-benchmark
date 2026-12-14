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
  return { ...h, api };
}
const A = (o: Record<string, unknown> = {}) => ({ name: 'Asset', kind: 'art', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: null, ...o });

/** reference IRR (same algorithm as docs, independent code) */
function refIrr(flows: Array<{ date: string; amount: number }>): string | null {
  const fs = flows.filter((f) => f.amount !== 0);
  if (fs.length < 2) return null;
  const t0 = fs.map((f) => f.date).sort()[0];
  const days = (d: string) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(t0 + 'T00:00:00Z')) / 86400000);
  const npv = (r: number) => fs.reduce((s, f) => s + f.amount / Math.pow(1 + r, days(f.date) / 365), 0);
  let lo = -0.99;
  let hi = 10;
  if (Math.sign(npv(lo)) === Math.sign(npv(hi))) return null;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (npv(m) > 0) lo = m;
    else hi = m;
  }
  const r = (lo + hi) / 2;
  const s = Math.round(Math.abs(r) * 10000) / 10000;
  return (r < 0 && s > 0 ? '-' : '') + s.toFixed(4);
}

describe('ASSETS contract', () => {
  it('asset validation; value/held/gain/realized rules', async () => {
    const { api } = await hh();
    expect((await api('POST', '/assets', A({ kind: 'boat' }))).status).toBe(400);
    expect((await api('POST', '/assets', A({ currency: 'usd' }))).status).toBe(400);
    expect((await api('POST', '/assets', A({ acquisitionCost: -1 }))).status).toBe(400);
    expect((await api('POST', '/assets', A({ disposalProceeds: 5 }))).status).toBe(400);
    expect((await api('POST', '/assets', A({ kind: 'private_fund', commitment: 0 }))).status).toBe(400);
    expect((await api('POST', '/assets', A({ entityId: crypto.randomUUID() }))).status).toBe(404);
    let r = await api('POST', '/assets', A({ disposedDate: '2025-01-01', disposalProceeds: 0, name: 'Same day' }));
    expect(r.status).toBe(201);
    r = await api('GET', `/assets/${r.body.id}/value?asOf=2025-01-01`);
    expect(r.body).toMatchObject({ value: 0, held: false, gain: null, realized: -1000 });
    const a = (await api('POST', '/assets', A({ name: 'Painting' }))).body;
    expect((await api('PATCH', `/assets/${a.id}`, { kind: 'other' })).status).toBe(400);
    // valuation before acquiredDate ignored
    await api('POST', '/valuations', { assetId: a.id, date: '2024-06-01', value: 5 });
    r = await api('GET', `/assets/${a.id}/value?asOf=2025-02-01`);
    expect(r.body).toEqual({ assetId: a.id, asOf: '2025-02-01', currency: 'USD', value: 1000, held: true, gain: 0, realized: null });
    const v2 = (await api('POST', '/valuations', { assetId: a.id, date: '2025-03-01', value: 800, source: 'appraisal' })).body;
    expect(v2).toMatchObject({ assetId: a.id, date: '2025-03-01', value: 800, source: 'appraisal', version: 1 });
    await api('POST', '/valuations', { assetId: a.id, date: '2025-05-01', value: 0 });
    r = await api('GET', `/assets/${a.id}/value?asOf=2025-03-01`);
    expect(r.body).toMatchObject({ value: 800, gain: -200 });
    r = await api('GET', `/assets/${a.id}/value?asOf=2025-05-01`);
    expect(r.body).toMatchObject({ value: 0, held: true, gain: -1000 });
    // PATCH valuation to duplicate date
    r = await api('PATCH', `/valuations/${v2.id}`, { date: '2025-05-01' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DUPLICATE');
    expect((await api('POST', '/valuations', { assetId: a.id, date: '2025-06-01', value: 1, source: 'x'.repeat(101) })).status).toBe(400);
    expect((await api('POST', '/valuations', { assetId: a.id, date: '2025-06-01', value: -1 })).status).toBe(400);
    r = await api('GET', `/valuations?assetId=${a.id}`);
    expect(r.body.map((v: any) => v.date)).toEqual(['2024-06-01', '2025-03-01', '2025-05-01']);
    // disposal
    r = await api('PATCH', `/assets/${a.id}`, { disposedDate: '2025-06-01', disposalProceeds: 1500 });
    expect(r.status).toBe(200);
    r = await api('GET', `/assets/${a.id}/value?asOf=2025-05-31`);
    expect(r.body).toMatchObject({ held: true, realized: null });
    r = await api('GET', `/assets/${a.id}/value?asOf=2025-06-01`);
    expect(r.body).toMatchObject({ value: 0, held: false, gain: null, realized: 500 });
    expect((await api('PATCH', `/assets/${a.id}`, { disposedDate: null })).status).toBe(400);
    expect((await api('PATCH', `/assets/${a.id}`, { disposedDate: null, disposalProceeds: null })).status).toBe(200);
    expect((await api('GET', `/assets/${crypto.randomUUID()}/value`)).status).toBe(404);
  });

  it('networth: assets per-asset conversion rounding, loans subtracted', async () => {
    const { api } = await hh();
    await api('POST', '/assets', A({ name: 'E1', currency: 'EUR', acquisitionCost: 1 }));
    await api('POST', '/assets', A({ name: 'E2', currency: 'EUR', acquisitionCost: 1 }));
    await api('PUT', '/rates/EUR/2025-01-01', { rate: '1.5' });
    // each 1 EUR → 1.5 → round 2 (SPEC rounding per asset) → 4 total (not round(3) = 3)
    const r = await api('GET', '/reports/networth?from=2025-01&to=2025-01');
    expect(r.body.months[0].value).toBe(4);
  });

  it('private fund metrics: ratios, unfunded, nulls, irr reference', async () => {
    const { api } = await hh();
    const f = (await api('POST', '/assets', A({ name: 'F', kind: 'private_fund', acquiredDate: '2024-01-01', acquisitionCost: 0, commitment: 1000 }))).body;
    let r = await api('GET', `/assets/${f.id}/fund?asOf=2024-06-01`);
    expect(r.body).toEqual({ called: 0, fees: 0, paidIn: 0, distributed: 0, unfunded: 1000, nav: 0, dpi: null, rvpi: null, tvpi: null, irr: null });
    await api('POST', '/fundflows', { assetId: f.id, date: '2024-01-01', type: 'call', amount: 1200 });
    r = await api('GET', `/assets/${f.id}/fund?asOf=2024-06-01`);
    // one flow, nav=0 → irr null; unfunded max(0, 1000-1200)=0 ; dpi 0
    expect(r.body).toMatchObject({ called: 1200, paidIn: 1200, unfunded: 0, dpi: '0.0000', rvpi: '0.0000', tvpi: '0.0000', irr: null });
    await api('POST', '/fundflows', { assetId: f.id, date: '2024-01-01', type: 'fee', amount: 3 });
    await api('POST', '/fundflows', { assetId: f.id, date: '2024-07-01', type: 'distribution', amount: 1 });
    await api('POST', '/valuations', { assetId: f.id, date: '2024-12-01', value: 1500 });
    r = await api('GET', `/assets/${f.id}/fund?asOf=2025-01-01`);
    // paidIn 1203 ; dpi 1/1203 = 0.000831 → 0.0008 ; rvpi 1500/1203 = 1.24688 → 1.2469 ; tvpi 1501/1203 = 1.247714 → 1.2477
    expect(r.body).toMatchObject({ paidIn: 1203, distributed: 1, nav: 1500, dpi: '0.0008', rvpi: '1.2469', tvpi: '1.2477' });
    expect(r.body.irr).toBe(
      refIrr([
        { date: '2024-01-01', amount: -1200 },
        { date: '2024-01-01', amount: -3 },
        { date: '2024-07-01', amount: 1 },
        { date: '2025-01-01', amount: 1500 },
      ]),
    );
    // half up at 4 decimals: paidIn 8, distributed 1 → 0.125 → "0.1250"; paidIn 16000 distributed 1 → 0.0000625 → "0.0001"
    const g = (await api('POST', '/assets', A({ name: 'G', kind: 'private_fund', acquiredDate: '2024-01-01', acquisitionCost: 0, commitment: 1 }))).body;
    await api('POST', '/fundflows', { assetId: g.id, date: '2024-01-01', type: 'call', amount: 16000 });
    await api('POST', '/fundflows', { assetId: g.id, date: '2024-02-01', type: 'distribution', amount: 1 });
    await api('POST', '/valuations', { assetId: g.id, date: '2024-01-01', value: 0 });
    r = await api('GET', `/assets/${g.id}/fund?asOf=2024-03-01`);
    expect(r.body).toMatchObject({ dpi: '0.0001', rvpi: '0.0000', tvpi: '0.0001' });
    // all-negative-ish: irr sign same at both ends → null? (-16000, +1) has root near -0.99..? check against reference
    expect(r.body.irr).toBe(refIrr([{ date: '2024-01-01', amount: -16000 }, { date: '2024-02-01', amount: 1 }]));
    // fundflow validations
    expect((await api('POST', '/fundflows', { assetId: g.id, date: '2024-01-01', type: 'call', amount: 0 })).status).toBe(400);
    expect((await api('POST', '/fundflows', { assetId: g.id, date: '2024-01-01', type: 'x', amount: 1 })).status).toBe(400);
    const fl = (await api('GET', `/fundflows?assetId=${g.id}`)).body;
    expect((await api('PATCH', `/fundflows/${fl[0].id}`, { assetId: f.id })).status).toBe(400);
    expect((await api('PATCH', `/fundflows/${fl[0].id}`, { date: '2024-03-01' })).body.date).toBe('2024-03-01');
    r = await api('GET', `/fundflows?assetId=${g.id}`);
    expect(r.body.map((x: any) => x.date)).toEqual(['2024-02-01', '2024-03-01']);
    // IN_USE
    expect((await api('DELETE', `/assets/${g.id}`)).body.error.code).toBe('IN_USE');
  });

  it('PERIOD_CLOSED for valuations and fund flows; sync/changes/backup', async () => {
    const { api } = await hh();
    const f = (await api('POST', '/assets', A({ name: 'F', kind: 'private_fund', acquiredDate: '2024-01-01', acquisitionCost: 0, commitment: 10 }))).body;
    const v = (await api('POST', '/valuations', { assetId: f.id, date: '2024-01-15', value: 1 })).body;
    const fl = (await api('POST', '/fundflows', { assetId: f.id, date: '2024-01-15', type: 'call', amount: 1 })).body;
    expect((await api('PUT', '/period', { closedThrough: '2024-01' })).status).toBe(200);
    expect((await api('POST', '/valuations', { assetId: f.id, date: '2024-01-20', value: 1 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('PATCH', `/valuations/${v.id}`, { value: 2 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('PATCH', `/valuations/${v.id}`, { date: '2024-03-01' })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('DELETE', `/valuations/${v.id}`)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('POST', '/fundflows', { assetId: f.id, date: '2024-01-20', type: 'call', amount: 1 })).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('DELETE', `/fundflows/${fl.id}`)).body.error.code).toBe('PERIOD_CLOSED');
    expect((await api('POST', '/fundflows', { assetId: f.id, date: '2024-02-01', type: 'call', amount: 1 })).status).toBe(201);
    const id = crypto.randomUUID();
    let r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'valuation', action: 'create', id, data: { assetId: f.id, date: '2024-02-01', value: 5 } }] });
    expect(r.body.results[0].status).toBe('applied');
    r = await api('POST', '/sync', { clientId: 'c', ops: [{ opId: '2', entity: 'valuation', action: 'create', id: crypto.randomUUID(), data: { assetId: f.id, date: '2024-02-01', value: 6 } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'DUPLICATE' });
    const ch = (await api('GET', '/changes?since=0')).body;
    for (const e of ['asset', 'valuation', 'fundflow']) expect(ch.changes.some((c: any) => c.entity === e), e).toBe(true);
    const snap = (await api('GET', `/snapshot?seq=${ch.cursor}`)).body;
    expect(snap.assets.length).toBe(1);
    expect(snap.valuations.length).toBe(2);
    expect(snap.fundflows.length).toBe(2);
  });
});

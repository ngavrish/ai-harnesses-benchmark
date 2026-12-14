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

describe('PERFORMANCE contract', () => {
  it('month rows with weighted flows, negative return, twr exact, irr', async () => {
    const { acc, cat, api } = await hh();
    const src = await acc('Src', 'USD', 1000000);
    const inv = await acc('Inv', 'USD', 100000);
    const ex = await cat('Loss');
    // Jan (31 days): flow +31000 on day 10 → W = 31000*21/31 = 21000; withdrawal −3100 on day 31 → W += 0
    await api('POST', '/transactions', { type: 'transfer', date: '2026-01-10', accountId: src.id, toAccountId: inv.id, amount: 31000 });
    await api('POST', '/transactions', { type: 'transfer', date: '2026-01-31', accountId: inv.id, toAccountId: src.id, amount: 3100 });
    // loss 1000 in Jan (expense not a flow)
    await api('POST', '/transactions', { type: 'expense', date: '2026-01-15', accountId: inv.id, amount: 1000, splits: [{ categoryId: ex.id, amount: 1000 }] });
    const r = await api('GET', `/accounts/${inv.id}/performance?from=2026-01&to=2026-02`);
    expect(r.status).toBe(200);
    // BMV 100000 ; EMV = 100000+31000-3100-1000 = 126900 ; CF = 27900 ; R = (126900-100000-27900)/(100000+21000) = -1000/121000
    // = -0.00826446... → "-0.008264"
    expect(r.body.months[0]).toEqual({ month: '2026-01', bmv: 100000, emv: 126900, flows: 27900, return: '-0.008264' });
    expect(r.body.months[1]).toEqual({ month: '2026-02', bmv: 126900, emv: 126900, flows: 0, return: '0.000000' });
    expect(r.body.twr).toBe('-0.008264');
    expect(r.body.irr).toBe(
      refIrr([
        { date: '2025-12-31', amount: -100000 },
        { date: '2026-01-10', amount: -31000 },
        { date: '2026-01-31', amount: 3100 },
        { date: '2026-02-28', amount: 126900 },
      ]),
    );
  });

  it('null return when BMV + W ≤ 0 → twr null; irr null with < 2 non-zero flows', async () => {
    const { acc, api } = await hh();
    const inv = await acc('Inv', 'USD', 0);
    let r = await api('GET', `/accounts/${inv.id}/performance?from=2026-01&to=2026-01`);
    expect(r.body.months[0]).toEqual({ month: '2026-01', bmv: 0, emv: 0, flows: 0, return: null });
    expect(r.body.twr).toBeNull();
    expect(r.body.irr).toBeNull();
    // flow on last day only → W = 0 → null
    const src = await acc('S', 'USD', 1000);
    await api('POST', '/transactions', { type: 'transfer', date: '2026-02-28', accountId: src.id, toAccountId: inv.id, amount: 500 });
    r = await api('GET', `/accounts/${inv.id}/performance?from=2026-02&to=2026-03`);
    expect(r.body.months[0]).toMatchObject({ bmv: 0, emv: 500, flows: 500, return: null });
    expect(r.body.months[1]).toMatchObject({ bmv: 500, emv: 500, return: '0.000000' });
    expect(r.body.twr).toBeNull();
    // irr: −0 ignored, −500 at 02-28 (reversed sign), +500 at 03-31 → 0
    expect(r.body.irr).toBe(refIrr([{ date: '2026-02-28', amount: -500 }, { date: '2026-03-31', amount: 500 }]));
  });

  it('cross-currency transfer uses toAmount; trades part of value; validation', async () => {
    const { acc, api } = await hh();
    const eur = await acc('E', 'EUR', 10000);
    const inv = await acc('Inv', 'USD', 0);
    await api('POST', '/transactions', { type: 'transfer', date: '2026-01-01', accountId: eur.id, toAccountId: inv.id, amount: 1000, toAmount: 1100 });
    await api('POST', '/trades', { accountId: inv.id, date: '2026-01-05', symbol: 'Z', side: 'buy', quantity: '2', price: 500, fee: 10 });
    await api('PUT', '/prices/Z/2026-01-20', { price: 520 });
    let r = await api('GET', `/accounts/${inv.id}/performance?from=2026-01&to=2026-01`);
    // EMV = 1100 - 1010 + 1040 = 1130 ; CF 1100 ; W = 1100*30/31 ; R = 30 / (1100*30/31) = 31/1100 = 0.0281818 → 0.028182
    expect(r.body.months[0]).toEqual({ month: '2026-01', bmv: 0, emv: 1130, flows: 1100, return: '0.028182' });
    r = await api('GET', `/accounts/${eur.id}/performance?from=2026-01&to=2026-01`);
    expect(r.body.months[0]).toMatchObject({ bmv: 10000, emv: 9000, flows: -1000, return: '0.000000' });
    expect(r.body.currency).toBe('EUR');
    for (const q of ['from=2026-1&to=2026-02', 'from=2026-01', 'from=2016-01&to=2026-01', 'from=2026-02&to=2026-01']) {
      expect((await api('GET', `/accounts/${inv.id}/performance?${q}`)).status, q).toBe(400);
    }
    expect((await api('GET', `/accounts/${inv.id}/performance?from=2016-02&to=2026-01`)).status).toBe(200);
  });
});

describe('FORECAST contract', () => {
  it('sources ordering within a day, transfers, trades after transactions, bills, min tie, firstNegative at D1', async () => {
    const { acc, cat, api } = await hh();
    const a = await acc('Main', 'USD', -100);
    const o = await acc('Other', 'EUR', 100000);
    const inc = await cat('Salary', 'income');
    const exp = await cat('Food');
    // same day 2026-03-10: trade (created first), then income txn, then transfer in (EUR→USD toAmount)
    const tr = (await api('POST', '/trades', { accountId: a.id, date: '2026-03-10', symbol: 'X', side: 'buy', quantity: '1', price: 50, fee: 0 })).body;
    const t1 = (await api('POST', '/transactions', { type: 'income', date: '2026-03-10', accountId: a.id, amount: 1000, splits: [{ categoryId: inc.id, amount: 1000 }] })).body;
    const t2 = (await api('POST', '/transactions', { type: 'transfer', date: '2026-03-10', accountId: o.id, toAccountId: a.id, amount: 100, toAmount: 120 })).body;
    // recurring income monthly on 10th, and recurring transfer out
    const rec = (
      await api('POST', '/recurring', { template: { type: 'income', accountId: a.id, amount: 7, splits: [{ categoryId: inc.id, amount: 7 }] }, startDate: '2026-03-10', frequency: 'monthly', interval: 1, endDate: null })
    ).body;
    const rec2 = (
      await api('POST', '/recurring', { template: { type: 'transfer', accountId: o.id, toAccountId: a.id, amount: 3, toAmount: 4 }, startDate: '2026-03-10', frequency: 'monthly', interval: 1, endDate: null })
    ).body;
    const loan = (await api('POST', '/loans', { name: 'L', principal: 200, annualRate: '0', termMonths: 2, firstPaymentDate: '2026-03-10', accountId: a.id, extra: [{ date: '2026-03-01', amount: 10 }] })).body;
    let r = await api('GET', `/accounts/${a.id}/forecast?from=2026-03-01&to=2026-03-31`);
    expect(r.status).toBe(200);
    expect(r.body.opening).toBe(-100);
    expect(r.body.firstNegative).toBe('2026-03-01');
    expect(r.body.min).toEqual({ date: '2026-03-01', balance: -100 });
    expect(r.body.points[0].date).toBe('2026-03-10');
    // loan row1: pay 100 + extra 10
    expect(r.body.points[0].events).toEqual([
      { source: 'transaction', id: t1.id, amount: 1000 },
      { source: 'transaction', id: t2.id, amount: 120 },
      { source: 'transaction', id: tr.id, amount: -50 },
      { source: 'recurring', id: rec.id, amount: 7 },
      { source: 'recurring', id: rec2.id, amount: 4 },
      { source: 'loan', id: loan.id, amount: -110 },
    ]);
    expect(r.body.points[0].balance).toBe(-100 + 1000 + 120 - 50 + 7 + 4 - 110);
    expect(r.body.closing).toBe(871);
    // from the other account's view: transfer out −amount
    r = await api('GET', `/accounts/${o.id}/forecast?from=2026-03-10&to=2026-03-10`);
    expect(r.body.points[0].events).toEqual([
      { source: 'transaction', id: t2.id, amount: -100 },
      { source: 'recurring', id: rec2.id, amount: -3 },
    ]);
    // min tie → earlier date; balances dip
    const b = await acc('Tie', 'USD', 100);
    await api('POST', '/transactions', { type: 'expense', date: '2026-05-02', accountId: b.id, amount: 100, splits: [{ categoryId: exp.id, amount: 100 }] });
    await api('POST', '/transactions', { type: 'income', date: '2026-05-03', accountId: b.id, amount: 50, splits: [{ categoryId: inc.id, amount: 50 }] });
    await api('POST', '/transactions', { type: 'expense', date: '2026-05-04', accountId: b.id, amount: 50, splits: [{ categoryId: exp.id, amount: 50 }] });
    r = await api('GET', `/accounts/${b.id}/forecast?from=2026-05-01&to=2026-05-31`);
    expect(r.body.min).toEqual({ date: '2026-05-02', balance: 0 });
    expect(r.body.firstNegative).toBeNull();
    // opening is balance at D1−1 (transaction on D1 is an event)
    r = await api('GET', `/accounts/${b.id}/forecast?from=2026-05-02&to=2026-05-02`);
    expect(r.body).toMatchObject({ opening: 100, closing: 0, min: { date: '2026-05-02', balance: 0 } });
    // empty range: no points
    r = await api('GET', `/accounts/${b.id}/forecast?from=2026-07-01&to=2026-07-01`);
    expect(r.body).toEqual({ accountId: b.id, currency: 'USD', opening: 0, closing: 0, min: { date: '2026-07-01', balance: 0 }, firstNegative: null, points: [] });
    expect((await api('GET', `/accounts/${b.id}/forecast?from=2026-07-02&to=2026-07-01`)).status).toBe(400);
    expect((await api('GET', `/accounts/${b.id}/forecast?from=2026-07-01`)).status).toBe(400);
    expect((await api('GET', `/accounts/${crypto.randomUUID()}/forecast?from=2026-07-01&to=2026-07-01`)).status).toBe(404);
  });

  it('recurring dates in closed period / reconciled range are skipped; already-created dates skipped', async () => {
    const { acc, cat, api } = await hh();
    const a = await acc('Main', 'USD', 1000);
    const exp = await cat('Rent');
    const rec = (
      await api('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 10, splits: [{ categoryId: exp.id, amount: 10 }] }, startDate: '2026-01-05', frequency: 'monthly', interval: 1, endDate: null })
    ).body;
    let r = await api('GET', `/accounts/${a.id}/forecast?from=2026-01-01&to=2026-04-30`);
    expect(r.body.points.map((p: any) => p.date)).toEqual(['2026-01-05', '2026-02-05', '2026-03-05', '2026-04-05']);
    expect((await api('PUT', '/period', { closedThrough: '2026-01' })).status).toBe(200);
    r = await api('GET', `/accounts/${a.id}/forecast?from=2026-01-01&to=2026-04-30`);
    expect(r.body.points.map((p: any) => p.date)).toEqual(['2026-02-05', '2026-03-05', '2026-04-05']);
    expect((await api('POST', `/accounts/${a.id}/reconcile`, { date: '2026-02-10', balance: 1000 })).status).toBe(200);
    r = await api('GET', `/accounts/${a.id}/forecast?from=2026-01-01&to=2026-04-30`);
    expect(r.body.points.map((p: any) => p.date)).toEqual(['2026-03-05', '2026-04-05']);
    expect(r.body.points[0].events).toEqual([{ source: 'recurring', id: rec.id, amount: -10 }]);
    await api('POST', '/recurring/run', { until: '2026-03-05' });
    r = await api('GET', `/accounts/${a.id}/forecast?from=2026-03-01&to=2026-04-30`);
    expect(r.body.points.map((p: any) => p.events[0].source)).toEqual(['transaction', 'recurring']);
  });
});

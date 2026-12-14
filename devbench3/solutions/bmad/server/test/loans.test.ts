import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, startTestServer, type TestServer } from './helpers.js';

let s: TestServer;
beforeAll(async () => {
  s = await startTestServer();
});
afterAll(async () => {
  await s.close();
});

describe('loans', () => {
  it('validates and normalizes', async () => {
    const { u, H } = await newHousehold(s.base);
    const base = { name: ' Mortgage ', principal: 100000, annualRate: '5.25', termMonths: 12, firstPaymentDate: '2026-01-31' };
    for (const bad of [
      { name: '' },
      { principal: 0 },
      { annualRate: '100' },
      { annualRate: 5 },
      { annualRate: '1.12345' },
      { termMonths: 0 },
      { termMonths: 601 },
      { firstPaymentDate: '2026-13-01' },
      { extra: [{ date: '2026-01-01', amount: 0 }] },
      { extra: Array.from({ length: 101 }, () => ({ date: '2026-01-01', amount: 1 })) },
      { rateChanges: [{ date: '2026-01-01', annualRate: '1' }, { date: '2026-01-01', annualRate: '2' }] },
      { rateChanges: [{ date: '2026-01-01', annualRate: 'x' }] },
      { entityId: 5 },
    ]) {
      expect((await u.post(`${H}/loans`, { ...base, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await u.post(`${H}/loans`, { ...base, entityId: crypto.randomUUID() })).status).toBe(404);
    expect((await u.post(`${H}/loans`, { ...base, assetId: crypto.randomUUID() })).status).toBe(404);
    expect((await u.post(`${H}/loans`, { ...base, accountId: crypto.randomUUID() })).status).toBe(404);
    const r = await u.post(`${H}/loans`, {
      ...base,
      extra: [{ date: '2026-03-01', amount: 5 }, { date: '2026-02-01', amount: 7 }, { date: '2026-03-01', amount: 3 }],
      rateChanges: [{ date: '2026-05-01', annualRate: '4' }, { date: '2026-04-01', annualRate: '4.5' }],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      name: 'Mortgage',
      annualRate: '5.25',
      extra: [{ date: '2026-02-01', amount: 7 }, { date: '2026-03-01', amount: 5 }, { date: '2026-03-01', amount: 3 }],
      rateChanges: [{ date: '2026-04-01', annualRate: '4.5' }, { date: '2026-05-01', annualRate: '4' }],
      entityId: null,
      assetId: null,
      accountId: null,
      version: 1,
    });
    const p = await u.patch(`${H}/loans/${r.body.id}`, { termMonths: 24, extra: [] });
    expect(p.body).toMatchObject({ termMonths: 24, extra: [], version: 2 });
    expect((await u.get(`${H}/loans`)).body).toHaveLength(1);
    expect((await u.del(`${H}/loans/${r.body.id}`)).status).toBe(204);
    expect((await u.get(`${H}/loans/${r.body.id}/schedule`)).status).toBe(404);
  });

  it('computes an exact annuity schedule (half up)', async () => {
    const { u, H } = await newHousehold(s.base);
    const l = await u.post(`${H}/loans`, { name: 'L', principal: 100000, annualRate: '12', termMonths: 3, firstPaymentDate: '2026-01-31' });
    const r = await u.get(`${H}/loans/${l.body.id}/schedule`);
    expect(r.body).toEqual({
      payment: 34002,
      rows: [
        { n: 1, date: '2026-01-31', payment: 34002, interest: 1000, principal: 33002, extra: 0, balance: 66998 },
        { n: 2, date: '2026-02-28', payment: 34002, interest: 670, principal: 33332, extra: 0, balance: 33666 },
        { n: 3, date: '2026-03-31', payment: 34003, interest: 337, principal: 33666, extra: 0, balance: 0 },
      ],
      totalInterest: 2007,
      totalPaid: 102007,
      payoffDate: '2026-03-31',
    });
  });

  it('handles zero rate', async () => {
    const { u, H } = await newHousehold(s.base);
    const l = await u.post(`${H}/loans`, { name: 'Z', principal: 1000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-01-31' });
    const r = await u.get(`${H}/loans/${l.body.id}/schedule`);
    expect(r.body.payment).toBe(333);
    expect(r.body.rows.map((x: any) => [x.payment, x.balance])).toEqual([[333, 667], [333, 334], [334, 0]]);
    expect(r.body.totalPaid).toBe(1000);
  });

  it('applies rate changes and extra payments', async () => {
    const { u, H } = await newHousehold(s.base);
    const l = await u.post(`${H}/loans`, {
      name: 'R', principal: 120000, annualRate: '6', termMonths: 12, firstPaymentDate: '2026-01-15',
      rateChanges: [{ date: '2026-03-01', annualRate: '12' }],
      extra: [{ date: '2026-02-01', amount: 10000 }, { date: '2027-06-01', amount: 500 }],
    });
    const r = await u.get(`${H}/loans/${l.body.id}/schedule`);
    expect(r.body.payment).toBe(10328);
    expect(r.body.rows.slice(0, 3)).toEqual([
      { n: 1, date: '2026-01-15', payment: 10328, interest: 600, principal: 9728, extra: 0, balance: 110272 },
      { n: 2, date: '2026-02-15', payment: 10328, interest: 551, principal: 9777, extra: 10000, balance: 90495 },
      { n: 3, date: '2026-03-15', payment: 9555, interest: 905, principal: 8650, extra: 0, balance: 81845 },
    ]);
    expect(r.body.rows[11]).toEqual({ n: 12, date: '2026-12-15', payment: 9552, interest: 95, principal: 9457, extra: 0, balance: 0 });
    expect(r.body.totalInterest).toBe(6203);
    expect(r.body.totalPaid).toBe(126203);
    expect(r.body.payoffDate).toBe('2026-12-15');
  });

  it('stops early when extra pays the loan off', async () => {
    const { u, H } = await newHousehold(s.base);
    const l = await u.post(`${H}/loans`, {
      name: 'E', principal: 1000, annualRate: '0', termMonths: 10, firstPaymentDate: '2026-01-10',
      extra: [{ date: '2026-02-01', amount: 5000 }],
    });
    const r = await u.get(`${H}/loans/${l.body.id}/schedule`);
    // row 1: pay 100 -> 900; row 2: pay 100 -> 800, extra min(5000, 800) = 800 -> 0
    expect(r.body.rows).toEqual([
      { n: 1, date: '2026-01-10', payment: 100, interest: 0, principal: 100, extra: 0, balance: 900 },
      { n: 2, date: '2026-02-10', payment: 100, interest: 0, principal: 100, extra: 800, balance: 0 },
    ]);
    expect(r.body.totalPaid).toBe(1000);
    expect(r.body.payoffDate).toBe('2026-02-10');
  });

  it('syncs loans and blocks deleting a paying account', async () => {
    const { u, H } = await newHousehold(s.base);
    const acc = await u.post(`${H}/accounts`, { name: 'Cash', currency: 'USD' });
    const id = crypto.randomUUID();
    const sy = await u.post(`${H}/sync`, { clientId: 'c', ops: [{ opId: '1', entity: 'loan', action: 'create', id, data: { name: 'S', principal: 500, annualRate: '1', termMonths: 2, firstPaymentDate: '2026-01-01', accountId: acc.body.id } }] });
    expect(sy.body.results[0].status).toBe('applied');
    const ch = await u.get(`${H}/changes?since=0`);
    expect(ch.body.changes.some((c: any) => c.entity === 'loan' && c.id === id)).toBe(true);
    expect((await u.del(`${H}/accounts/${acc.body.id}`)).body.error.code).toBe('IN_USE');
  });
});

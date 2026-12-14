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

describe('loans', () => {
  it('validates and normalizes', async () => {
    const { call } = await setup();
    const bad = [
      { name: ' ', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01' },
      { name: 'L', principal: 0, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01' },
      { name: 'L', principal: 1, annualRate: '100', termMonths: 1, firstPaymentDate: '2026-01-01' },
      { name: 'L', principal: 1, annualRate: '1.12345', termMonths: 1, firstPaymentDate: '2026-01-01' },
      { name: 'L', principal: 1, annualRate: '1', termMonths: 601, firstPaymentDate: '2026-01-01' },
      { name: 'L', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-02-30' },
      { name: 'L', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01', rateChanges: [{ date: '2026-01-01', annualRate: '1' }, { date: '2026-01-01', annualRate: '2' }] },
      { name: 'L', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01', extra: [{ date: '2026-01-01', amount: 0 }] },
    ];
    for (const b of bad) expect((await call('POST', '/loans', b)).status).toBe(400);
    const r = await call('POST', '/loans', {
      name: ' Car ', principal: 1000, annualRate: '5.25', termMonths: 3, firstPaymentDate: '2026-01-31',
      extra: [{ date: '2026-03-01', amount: 5 }, { date: '2026-02-01', amount: 7 }, { date: '2026-02-01', amount: 3 }],
      rateChanges: [{ date: '2026-05-01', annualRate: '1' }, { date: '2026-04-01', annualRate: '2' }],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      name: 'Car', annualRate: '5.25', entityId: null, assetId: null, accountId: null, version: 1,
      extra: [{ date: '2026-02-01', amount: 7 }, { date: '2026-02-01', amount: 3 }, { date: '2026-03-01', amount: 5 }],
      rateChanges: [{ date: '2026-04-01', annualRate: '2' }, { date: '2026-05-01', annualRate: '1' }],
    });
    expect((await call('POST', '/loans', { name: 'X', principal: 1, annualRate: '1', termMonths: 1, firstPaymentDate: '2026-01-01', accountId: 'nope' })).status).toBe(404);
    const p = await call('PATCH', `/loans/${r.body.id}`, { termMonths: 4 });
    expect(p.body.version).toBe(2);
    expect((await call('GET', '/loans')).body.length).toBe(1);
    expect((await call('DELETE', `/loans/${r.body.id}`)).status).toBe(204);
  });

  it('exact annuity schedule', async () => {
    const { call } = await setup();
    const l = (await call('POST', '/loans', { name: 'A', principal: 100000, annualRate: '12', termMonths: 3, firstPaymentDate: '2026-01-31' })).body;
    const s = await call('GET', `/loans/${l.id}/schedule`);
    // annuity = 100000·0.01·1.01³/(1.01³−1) = 34002.21… → 34002
    expect(s.body).toEqual({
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

  it('extra payments, zero rate, rate changes', async () => {
    const { call } = await setup();
    const l = (await call('POST', '/loans', { name: 'A', principal: 100000, annualRate: '12', termMonths: 3, firstPaymentDate: '2026-01-31', extra: [{ date: '2026-02-10', amount: 10000 }, { date: '2027-01-01', amount: 5 }] })).body;
    const s = (await call('GET', `/loans/${l.id}/schedule`)).body;
    expect(s.rows[1]).toEqual({ n: 2, date: '2026-02-28', payment: 34002, interest: 670, principal: 33332, extra: 10000, balance: 23666 });
    expect(s.rows[2]).toEqual({ n: 3, date: '2026-03-31', payment: 23903, interest: 237, principal: 23666, extra: 0, balance: 0 });
    expect(s.totalInterest).toBe(1907);
    expect(s.totalPaid).toBe(101907);

    const z = (await call('POST', '/loans', { name: 'Z', principal: 1000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-01-15' })).body;
    const zs = (await call('GET', `/loans/${z.id}/schedule`)).body;
    expect(zs.payment).toBe(333);
    expect(zs.rows.map((r: any) => r.payment)).toEqual([333, 333, 334]);
    expect(zs.rows.map((r: any) => r.interest)).toEqual([0, 0, 0]);

    // extra pays the loan off early
    const e = (await call('POST', '/loans', { name: 'E', principal: 1000, annualRate: '0', termMonths: 10, firstPaymentDate: '2026-01-15', extra: [{ date: '2026-01-01', amount: 5000 }] })).body;
    const es = (await call('GET', `/loans/${e.id}/schedule`)).body;
    expect(es.rows).toEqual([{ n: 1, date: '2026-01-15', payment: 100, interest: 0, principal: 100, extra: 900, balance: 0 }]);
    expect(es.payoffDate).toBe('2026-01-15');

    const rc = (await call('POST', '/loans', { name: 'R', principal: 100000, annualRate: '12', termMonths: 4, firstPaymentDate: '2026-01-31', rateChanges: [{ date: '2026-02-15', annualRate: '6' }] })).body;
    const rs = (await call('GET', `/loans/${rc.id}/schedule`)).body;
    expect(rs.payment).toBe(25628);
    expect(rs.rows.map((r: any) => [r.payment, r.interest, r.balance])).toEqual([
      [25628, 1000, 75372],
      [25376, 377, 50373],
      [25376, 252, 25249],
      [25375, 126, 0],
    ]);
  });

  it('day clamping and networth subtracts balances', async () => {
    const { call } = await setup();
    await call('POST', '/accounts', { name: 'Cash', currency: 'USD', openingBalance: 200000 });
    const l = (await call('POST', '/loans', { name: 'A', principal: 100000, annualRate: '12', termMonths: 3, firstPaymentDate: '2026-01-31' })).body;
    const nw = await call('GET', '/reports/networth?from=2025-12&to=2026-04');
    expect(nw.body.months.map((m: any) => m.value)).toEqual([100000, 200000 - 66998, 200000 - 33666, 200000, 200000]);
    void l;
  });
});

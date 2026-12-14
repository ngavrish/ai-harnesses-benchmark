import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeShares } from '../../src/modules/shared/index.js';
import { setFamilyPlan } from './_plan.js';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

async function setup() {
  const s = await setupHousehold(ts);
  setFamilyPlan(ts, s.hid);
  const a = await s.acc('A', 'USD', 0);
  const food = await s.cat('Food');
  const inc = await s.cat('Salary', 'income');
  const u2 = await ts.register();
  const u3 = await ts.register();
  const v = await ts.register();
  await ts.api('POST', `${s.H}/members`, { email: u2.user.email, role: 'editor' }, s.token);
  await ts.api('POST', `${s.H}/members`, { email: u3.user.email, role: 'editor' }, s.token);
  await ts.api('POST', `${s.H}/members`, { email: v.user.email, role: 'viewer' }, s.token);
  const tx = (amount: number, shared: any, extra: any = {}) =>
    ts.api('POST', `${s.H}/transactions`, { type: 'expense', date: '2026-01-05', accountId: a.id, amount, splits: [{ categoryId: food.id, amount }], shared, ...extra }, s.token);
  return { ...s, a, food, inc, u1: s.user.id, u2, u3, v, tx };
}

describe('shares', () => {
  it('computeShares modes', () => {
    expect(computeShares({ mode: 'equal', parts: [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }] }, 100)).toEqual([34, 33, 33]);
    expect(computeShares({ mode: 'exact', parts: [{ userId: 'a', value: 30 }, { userId: 'b', value: 70 }] }, 100)).toEqual([30, 70]);
    // 33.33/33.33/33.34 of 100: floors 33,33,33 frac .33,.33,.34 → third gets +1
    expect(computeShares({ mode: 'percent', parts: [{ userId: 'a', value: 33.33 }, { userId: 'b', value: 33.33 }, { userId: 'c', value: 33.34 }] }, 100)).toEqual([33, 33, 34]);
    expect(computeShares({ mode: 'percent', parts: [{ userId: 'a', value: 50 }, { userId: 'b', value: 50 }] }, 101)).toEqual([51, 50]);
    expect(computeShares({ mode: 'weights', parts: [{ userId: 'a', value: 1 }, { userId: 'b', value: 2 }] }, 100)).toEqual([33, 67]);
  });

  it('validation and REST output with share', async () => {
    const s = await setup();
    const ok = await s.tx(100, { paidBy: s.u1, mode: 'equal', parts: [{ userId: s.u1 }, { userId: s.u2.user.id }, { userId: s.u3.user.id }] });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.shared).toEqual({
      paidBy: s.u1,
      mode: 'equal',
      parts: [
        { userId: s.u1, share: 34 },
        { userId: s.u2.user.id, share: 33 },
        { userId: s.u3.user.id, share: 33 },
      ],
    });
    const bad = [
      { paidBy: s.v.user.id, mode: 'equal', parts: [{ userId: s.u1 }] },
      { paidBy: 'stranger', mode: 'equal', parts: [{ userId: s.u1 }] },
      { paidBy: s.u1, mode: 'equal', parts: [{ userId: 'stranger' }] },
      { paidBy: s.u1, mode: 'equal', parts: [] },
      { paidBy: s.u1, mode: 'equal', parts: [{ userId: s.u1 }, { userId: s.u1 }] },
      { paidBy: s.u1, mode: 'exact', parts: [{ userId: s.u1, value: 50 }] },
      { paidBy: s.u1, mode: 'percent', parts: [{ userId: s.u1, value: 99.999 }, { userId: s.u2.user.id, value: 0.001 }] },
      { paidBy: s.u1, mode: 'percent', parts: [{ userId: s.u1, value: 90 }] },
      { paidBy: s.u1, mode: 'weights', parts: [{ userId: s.u1, value: 0 }] },
      { paidBy: s.u1, mode: 'other', parts: [{ userId: s.u1 }] },
    ];
    for (const b of bad) expect((await s.tx(100, b)).status, JSON.stringify(b)).toBe(400);
    const inc = await ts.api(
      'POST',
      `${s.H}/transactions`,
      { type: 'income', date: '2026-01-05', accountId: s.a.id, amount: 5, splits: [{ categoryId: s.inc.id, amount: 5 }], shared: { paidBy: s.u1, mode: 'equal', parts: [{ userId: s.u1 }] } },
      s.token,
    );
    expect(inc.status).toBe(400);
    // exact must follow amount on update
    const ex = (await s.tx(100, { paidBy: s.u1, mode: 'exact', parts: [{ userId: s.u1, value: 40 }, { userId: s.u2.user.id, value: 60 }] })).body;
    expect((await ts.api('PATCH', `${s.H}/transactions/${ex.id}`, { amount: 90, splits: [{ categoryId: s.food.id, amount: 90 }] }, s.token)).status).toBe(400);
    const p = await ts.api('PATCH', `${s.H}/transactions/${ex.id}`, { shared: { paidBy: s.u2.user.id, mode: 'weights', parts: [{ userId: s.u1, value: 1 }, { userId: s.u2.user.id, value: 3 }] } }, s.token);
    expect(p.body.shared.parts.map((x: any) => x.share)).toEqual([25, 75]);
    expect((await ts.api('PATCH', `${s.H}/transactions/${ex.id}`, { shared: null }, s.token)).body.shared).toBe(null);
  });
});

describe('settle', () => {
  it('balances, transfers, payments, member removal IN_USE', async () => {
    const s = await setup();
    const u2 = s.u2.user.id;
    const u3 = s.u3.user.id;
    await s.tx(300, { paidBy: s.u1, mode: 'equal', parts: [{ userId: s.u1 }, { userId: u2 }, { userId: u3 }] });
    await s.tx(60, { paidBy: u2, mode: 'exact', parts: [{ userId: u3, value: 60 }] });
    let st = (await ts.api('GET', `${s.H}/settle`, undefined, s.v.token)).body;
    expect(st.baseCurrency).toBe('USD');
    expect(st.balances).toEqual([
      { userId: s.u1, paid: 300, owed: 100, net: 200 },
      { userId: u2, paid: 60, owed: 100, net: -40 },
      { userId: u3, paid: 0, owed: 160, net: -160 },
      { userId: s.v.user.id, paid: 0, owed: 0, net: 0 },
    ]);
    expect(st.transfers).toEqual([
      { from: u3, to: s.u1, amount: 160 },
      { from: u2, to: s.u1, amount: 40 },
    ]);
    // payments
    expect((await ts.api('POST', `${s.H}/settle/payments`, { from: u3, to: s.u1, amount: 160, date: '2026-01-10' }, s.v.token)).status).toBe(403);
    expect((await ts.api('POST', `${s.H}/settle/payments`, { from: u3, to: u3, amount: 1, date: '2026-01-10' }, s.token)).status).toBe(400);
    expect((await ts.api('POST', `${s.H}/settle/payments`, { from: u3, to: 'x', amount: 1, date: '2026-01-10' }, s.token)).status).toBe(400);
    expect((await ts.api('POST', `${s.H}/settle/payments`, { from: u3, to: s.u1, amount: 0, date: '2026-01-10' }, s.token)).status).toBe(400);
    const p = await ts.api('POST', `${s.H}/settle/payments`, { from: u3, to: s.u1, amount: 160, date: '2026-01-10' }, s.u2.token);
    expect(p.status).toBe(201);
    expect(p.body).toEqual({ id: p.body.id, from: u3, to: s.u1, amount: 160, date: '2026-01-10', createdBy: u2 });
    const p0 = (await ts.api('POST', `${s.H}/settle/payments`, { from: u2, to: s.u1, amount: 1, date: '2026-01-01' }, s.token)).body;
    const list = (await ts.api('GET', `${s.H}/settle/payments`, undefined, s.token)).body;
    expect(list.map((x: any) => x.id)).toEqual([p0.id, p.body.id]);
    st = (await ts.api('GET', `${s.H}/settle`, undefined, s.token)).body;
    expect(st.balances[2]).toEqual({ userId: u3, paid: 160, owed: 160, net: 0 });
    expect(st.transfers).toEqual([{ from: u2, to: s.u1, amount: 39 }]);
    // sync: settlement create/delete, update rejected
    const sid = '11111111-2222-4333-8444-555555555555';
    const sy = await ts.api(
      'POST',
      `${s.H}/sync`,
      {
        clientId: 'c',
        ops: [
          { opId: '1', entity: 'settlement', action: 'create', id: sid, data: { from: u2, to: s.u1, amount: 39, date: '2026-01-11' } },
          { opId: '2', entity: 'settlement', action: 'update', id: sid, baseVersion: 1, data: { amount: 5 } },
        ],
      },
      s.token,
    );
    expect(sy.body.results[0]).toMatchObject({ status: 'applied', entity: { id: sid, amount: 39, createdBy: s.u1 } });
    expect(sy.body.results[1]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    expect((await ts.api('GET', `${s.H}/settle`, undefined, s.token)).body.transfers).toEqual([]);
    const ch = (await ts.api('GET', `${s.H}/changes`, undefined, s.token)).body.changes;
    expect(ch.find((x: any) => x.id === sid).entity).toBe('settlement');
    expect((await ts.api('DELETE', `${s.H}/settle/payments/${sid}`, undefined, s.token)).status).toBe(204);
    expect((await ts.api('DELETE', `${s.H}/settle/payments/${sid}`, undefined, s.token)).status).toBe(404);
    // member removal
    const rm = await ts.api('DELETE', `${s.H}/members/${u3}`, undefined, s.token);
    expect(rm.status).toBe(409);
    expect(rm.body.error.code).toBe('IN_USE');
    expect((await ts.api('DELETE', `${s.H}/members/${s.v.user.id}`, undefined, s.token)).status).toBe(204);
  });

  it('multi-currency: shares converted separately, remainder to the largest share', async () => {
    const s = await setup();
    const eur = await s.acc('E', 'EUR', 0);
    await ts.api('PUT', `${s.H}/rates/EUR/2026-01-01`, { rate: '1.5' }, s.token);
    // 101 EUR cents equal 2-way: 51, 50 → 76.5→77, 75; total 151.5 → 152; diff 0
    // 3-way 100 → 34,33,33 → 51, 49.5→50, 50 ; total 150 → diff -1 → largest (51 → 50)
    await ts.api(
      'POST',
      `${s.H}/transactions`,
      { type: 'expense', date: '2026-01-05', accountId: eur.id, amount: 100, splits: [{ categoryId: s.food.id, amount: 100 }], shared: { paidBy: s.u1, mode: 'equal', parts: [{ userId: s.u1 }, { userId: s.u2.user.id }, { userId: s.u3.user.id }] } },
      s.token,
    );
    const st = (await ts.api('GET', `${s.H}/settle`, undefined, s.token)).body;
    expect(st.balances.slice(0, 3).map((b: any) => [b.paid, b.owed])).toEqual([
      [150, 50],
      [0, 50],
      [0, 50],
    ]);
  });
});

// SHARED.md: доли в расходах, расчёт долгов, записанные расчёты.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, uuid, req, user } from './h';

async function trio(base = 'USD') {
  const H = await hh(base, 'family'); const b = await member(H, 'editor'); const c3 = await member(H, 'editor'); const v = await member(H, 'viewer');
  const joint = await H.acc('Joint', base); const f = await H.cat('Shared');
  const shx = (amount: number, shared: any, date = '2026-05-05', a = joint) => H.c('POST', '/transactions', { type: 'expense', accountId: a.id, amount, date, splits: [{ categoryId: f.id, amount }], payee: 'x', shared });
  return { ...H, A: H.u.id, B: b.id, C: c3.id, V: v.id, bTok: b.token, joint, f, shx };
}

describe('shares', () => {
  it('S01 equal / exact / percent / weights with deterministic remainders', async () => {
    const T = await trio();
    const e = ok(await T.shx(1000, { paidBy: T.A, mode: 'equal', parts: [{ userId: T.A }, { userId: T.B }, { userId: T.C }] }), 201);
    expect(e.shared.parts.map((p: any) => p.share)).toEqual([334, 333, 333]);
    const x = ok(await T.shx(1000, { paidBy: T.B, mode: 'exact', parts: [{ userId: T.A, value: 0 }, { userId: T.C, value: 1000 }] }), 201);
    expect(x.shared.parts.map((p: any) => p.share)).toEqual([0, 1000]);
    const p = ok(await T.shx(1001, { paidBy: T.A, mode: 'percent', parts: [{ userId: T.A, value: 33.33 }, { userId: T.B, value: 33.33 }, { userId: T.C, value: 33.34 }] }), 201);
    expect(p.shared.parts.map((q: any) => q.share)).toEqual([334, 333, 334]);       // 333.6333, 333.6333, 333.7334 → остаток 2 цента: C (0.7334), затем A (0.6333, раньше B)
    const w = ok(await T.shx(1000, { paidBy: T.C, mode: 'weights', parts: [{ userId: T.A, value: 1 }, { userId: T.B, value: 1 }, { userId: T.C, value: 1 }] }), 201);
    expect(w.shared.parts.map((q: any) => q.share)).toEqual([334, 333, 333]);
    const w2 = ok(await T.shx(100, { paidBy: T.C, mode: 'weights', parts: [{ userId: T.A, value: 2 }, { userId: T.B, value: 5 }] }), 201);
    expect(w2.shared.parts.map((q: any) => q.share)).toEqual([29, 71]);               // 28.57 / 71.43 → остаток к A (0.57 > 0.43)
  });
  it('S02 validation', async () => {
    const T = await trio(); const out = await user();
    const bad = [
      { paidBy: T.V, mode: 'equal', parts: [{ userId: T.A }] }, { paidBy: out.id, mode: 'equal', parts: [{ userId: T.A }] }, { paidBy: T.A, mode: 'equal', parts: [{ userId: out.id }] },
      { paidBy: T.A, mode: 'equal', parts: [] }, { paidBy: T.A, mode: 'equal', parts: [{ userId: T.A }, { userId: T.A }] }, { paidBy: T.A, mode: 'split', parts: [{ userId: T.A }] },
      { paidBy: T.A, mode: 'exact', parts: [{ userId: T.A, value: 500 }, { userId: T.B, value: 499 }] }, { paidBy: T.A, mode: 'exact', parts: [{ userId: T.A, value: -1 }, { userId: T.B, value: 1001 }] },
      { paidBy: T.A, mode: 'percent', parts: [{ userId: T.A, value: 50 }, { userId: T.B, value: 49.99 }] }, { paidBy: T.A, mode: 'percent', parts: [{ userId: T.A, value: 33.333 }, { userId: T.B, value: 66.667 }] },
      { paidBy: T.A, mode: 'weights', parts: [{ userId: T.A, value: 0 }] }, { paidBy: T.A, mode: 'weights', parts: [{ userId: T.A, value: 1.5 }] },
    ];
    for (const s of bad) err(await T.shx(1000, s), 400, 'VALIDATION');
    const inc = await T.cat('In', 'income');
    err(await T.c('POST', '/transactions', { type: 'income', accountId: T.joint.id, amount: 5, date: '2026-01-01', splits: [{ categoryId: inc.id, amount: 5 }], payee: 'x', shared: { paidBy: T.A, mode: 'equal', parts: [{ userId: T.A }] } }), 400, 'VALIDATION');
  });
});

describe('settle', () => {
  it('S03 balances and greedy deterministic transfers', async () => {
    const T = await trio();
    ok(await T.shx(9000, { paidBy: T.A, mode: 'equal', parts: [{ userId: T.A }, { userId: T.B }, { userId: T.C }] }), 201);   // A +6000, B −3000, C −3000
    ok(await T.shx(3000, { paidBy: T.B, mode: 'exact', parts: [{ userId: T.C, value: 3000 }] }), 201);                          // B +3000, C −3000
    const s = ok(await T.c('GET', '/settle'));
    expect(s.baseCurrency).toBe('USD');
    expect(s.balances).toEqual([
      { userId: T.A, paid: 9000, owed: 3000, net: 6000 }, { userId: T.B, paid: 3000, owed: 3000, net: 0 }, { userId: T.C, paid: 0, owed: 6000, net: -6000 }, { userId: T.V, paid: 0, owed: 0, net: 0 }]);
    expect(s.transfers).toEqual([{ from: T.C, to: T.A, amount: 6000 }]);
    ok(await T.shx(1000, { paidBy: T.C, mode: 'exact', parts: [{ userId: T.B, value: 1000 }] }), 201);                          // B −1000, C +1000
    const s2 = ok(await T.c('GET', '/settle'));
    const nets = Object.fromEntries(s2.balances.map((b: any) => [b.userId, b.net])); expect([nets[T.A], nets[T.B], nets[T.C]]).toEqual([6000, -1000, -5000]);
    expect(s2.transfers).toEqual([{ from: T.C, to: T.A, amount: 5000 }, { from: T.B, to: T.A, amount: 1000 }]);
    const sum = s2.transfers.reduce((a: number, t: any) => a + t.amount, 0); expect(sum).toBe(6000);
  });
  it('S04 multi-currency: shares converted separately, rounding remainder to the largest share', async () => {
    const T = await trio('USD'); const eur = await T.acc('Euro', 'EUR');
    ok(await T.c('PUT', '/rates/EUR/2026-01-01', { rate: '1.333333' }));
    ok(await T.shx(1000, { paidBy: T.A, mode: 'equal', parts: [{ userId: T.A }, { userId: T.B }, { userId: T.C }] }, '2026-02-01', eur), 201);
    // 1000 EUR-центов → 1333.333 → 1333; доли 334/333/333 → 445.33→445, 443.99→444, 444 → сумма 1333 (остаток 0)
    const s = ok(await T.c('GET', '/settle'));
    const by = Object.fromEntries(s.balances.map((b: any) => [b.userId, b]));
    expect([by[T.A].paid, by[T.A].owed, by[T.B].owed, by[T.C].owed]).toEqual([1333, 445, 444, 444]);
    ok(await T.c('PUT', '/rates/EUR/2026-01-01', { rate: '1.000999' }));
    // 1000 → 1001 (1000.999); доли 334→334.33→334, 333→333.33→333, 333→333 → сумма 1000, остаток 1 → к наибольшей (A)
    const s2 = ok(await T.c('GET', '/settle')); const b2 = Object.fromEntries(s2.balances.map((b: any) => [b.userId, b]));
    expect([b2[T.A].paid, b2[T.A].owed, b2[T.B].owed, b2[T.C].owed]).toEqual([1001, 335, 333, 333]);
    expect((await T.c('DELETE', '/rates/EUR/2026-01-01')).status).toBe(204);
    const r = await T.c('GET', '/settle'); err(r, 422, 'RATE_MISSING');
  });
  it('S05 recorded settlements; synced entity; member removal blocked by shares', async () => {
    const T = await trio();
    ok(await T.shx(2000, { paidBy: T.A, mode: 'exact', parts: [{ userId: T.B, value: 2000 }] }), 201);
    const p = ok(await req(T.bTok, 'POST', `${T.H}/settle/payments`, { from: T.B, to: T.A, amount: 1500, date: '2026-05-06' }), 201);
    expect(p).toMatchObject({ from: T.B, to: T.A, amount: 1500, createdBy: T.B });
    const s = ok(await T.c('GET', '/settle')); expect(s.transfers).toEqual([{ from: T.B, to: T.A, amount: 500 }]);
    err(await T.c('POST', '/settle/payments', { from: T.A, to: T.A, amount: 1, date: '2026-01-01' }), 400, 'VALIDATION');
    const ch = ok(await T.c('GET', '/changes?since=0')).changes.find((x: any) => x.id === p.id); expect(ch.entity).toBe('settlement');
    const sid = uuid();
    const sy = ok(await T.c('POST', '/sync', { clientId: 's', ops: [{ opId: '1', entity: 'settlement', action: 'create', id: sid, data: { from: T.B, to: T.A, amount: 500, date: '2026-05-07' } },
      { opId: '2', entity: 'settlement', action: 'update', id: sid, baseVersion: 1, data: { amount: 1 } }] }));
    expect(sy.results.map((r: any) => r.status)).toEqual(['applied', 'rejected']); expect(sy.results[1].code).toBe('VALIDATION');
    expect(ok(await T.c('GET', '/settle')).transfers).toEqual([]);
    expect(ok(await T.c('GET', '/settle/payments')).map((x: any) => x.amount)).toEqual([1500, 500]);
    err(await T.c('DELETE', `/members/${T.B}`), 409, 'IN_USE');
    expect((await T.c('DELETE', `/members/${T.V}`)).status).toBe(204);
    expect((await T.c('DELETE', `/settle/payments/${sid}`)).status).toBe(204);
    expect(ok(await T.c('GET', '/settle')).transfers).toEqual([{ from: T.B, to: T.A, amount: 500 }]);
  });
  it('S06 shared is one field in sync merge', async () => {
    const T = await trio();
    const t = ok(await T.shx(600, { paidBy: T.A, mode: 'equal', parts: [{ userId: T.A }, { userId: T.B }] }), 201);
    ok(await T.c('PATCH', `/transactions/${t.id}`, { shared: { paidBy: T.B, mode: 'equal', parts: [{ userId: T.A }, { userId: T.B }] } }));
    const s = ok(await T.c('POST', '/sync', { clientId: 'm', ops: [{ opId: '1', entity: 'transaction', action: 'update', id: t.id, baseVersion: 1, data: { shared: null, note: 'n' } }] }));
    expect(s.results[0]).toMatchObject({ status: 'merged', conflicts: ['shared'] }); expect(s.results[0].entity.shared.paidBy).toBe(T.B); expect(s.results[0].entity.note).toBe('n');
    expect(s.results[0].entity.shared.parts.map((p: any) => p.share)).toEqual([300, 300]);
  });
});

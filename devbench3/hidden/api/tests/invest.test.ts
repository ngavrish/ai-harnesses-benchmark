// INVEST.md + LOANS.md: сделки, FIFO-лоты, позиции, капитал; кредиты с точным графиком.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req, user, uuid } from './h';

async function broker() {
  const H = await hh('USD', 'family'); const a = await H.acc('Broker', 'USD', 100000);
  const tr = async (b: any) => ok(await H.c('POST', '/trades', { accountId: a.id, fee: 0, ...b }), 201);
  const t1 = await tr({ date: '2026-01-10', symbol: 'AAPL', side: 'buy', quantity: '10', price: 1500, fee: 100 });
  const t2 = await tr({ date: '2026-02-10', symbol: 'AAPL', side: 'buy', quantity: '5.5', price: 2000 });
  const t3 = await tr({ date: '2026-03-10', symbol: 'AAPL', side: 'sell', quantity: '12', price: 2500, fee: 50 });
  const t4 = await tr({ date: '2026-03-15', symbol: 'MSFT', side: 'buy', quantity: '0.333333', price: 30000, fee: 1 });
  ok(await H.c('PUT', '/prices/AAPL/2026-03-01', { price: 2400 }));
  return { ...H, a, tr, t1, t2, t3, t4 };
}

describe('trades', () => {
  it('I01 validation, plan, rights, immutability', async () => {
    const P = await hh('USD', 'plus'); const pa = await P.acc('B');
    err(await P.c('POST', '/trades', { accountId: pa.id, date: '2026-01-01', symbol: 'AAPL', side: 'buy', quantity: '1', price: 1 }), 402, 'PLAN_REQUIRED');
    const H = await broker(); const v = await member(H, 'viewer');
    const ok1 = { accountId: H.a.id, date: '2026-04-01', symbol: 'AAPL', side: 'buy', quantity: '1', price: 1 };
    for (const b of [{ ...ok1, symbol: 'aapl' }, { ...ok1, symbol: 'TOOLONGSYMB' }, { ...ok1, side: 'hold' }, { ...ok1, quantity: '0' }, { ...ok1, quantity: '1.1234567' }, { ...ok1, quantity: 1 },
      { ...ok1, price: 0 }, { ...ok1, price: 1.5 }, { ...ok1, fee: -1 }, { ...ok1, date: '2026-02-30' }])
      err(await H.c('POST', '/trades', b), 400, 'VALIDATION');
    err(await H.c('POST', '/trades', { ...ok1, accountId: uuid() }), 404, 'NOT_FOUND');
    err(await req(v.token, 'POST', H.H + '/trades', ok1), 403, 'FORBIDDEN');
    expect(H.t2).toMatchObject({ quantity: '5.500000', fee: 0, version: 1 }); expect(H.t4.quantity).toBe('0.333333');
    err(await H.c('PATCH', `/trades/${H.t2.id}`, { quantity: '6' }), 400, 'VALIDATION');
    err(await H.c('PATCH', `/trades/${H.t2.id}`, { price: 1 }), 400, 'VALIDATION');
    expect(ok(await H.c('GET', `/trades?accountId=${H.a.id}`)).map((t: any) => t.id)).toEqual([H.t1.id, H.t2.id, H.t3.id, H.t4.id]);
    err(await H.c('DELETE', `/accounts/${H.a.id}`), 409, 'IN_USE');
  });
  it('I02 cash effect on balance and FIFO holdings', async () => {
    const H = await broker();
    expect(await H.bal(H.a.id, '2026-03-31')).toBe(100000 - 15100 - 11000 + 29950 - 10001);
    expect(await H.bal(H.a.id, '2026-02-28')).toBe(100000 - 15100 - 11000);
    const h = ok(await H.c('GET', `/accounts/${H.a.id}/holdings?asOf=2026-03-31`));
    expect(h).toEqual({ asOf: '2026-03-31', realized: 10850, positions: [
      { symbol: 'AAPL', quantity: '3.500000', cost: 7000, price: 2400, marketValue: 8400, unrealized: 1400, lots: [{ date: '2026-02-10', quantity: '3.500000', cost: 7000 }] },
      { symbol: 'MSFT', quantity: '0.333333', cost: 10001, price: null, marketValue: null, unrealized: null, lots: [{ date: '2026-03-15', quantity: '0.333333', cost: 10001 }] }] });
    const e = ok(await H.c('GET', `/accounts/${H.a.id}/holdings?asOf=2026-02-28`));
    expect(e.realized).toBe(0); expect(e.positions).toEqual([{ symbol: 'AAPL', quantity: '15.500000', cost: 26100, price: null, marketValue: null, unrealized: null,
      lots: [{ date: '2026-01-10', quantity: '10.000000', cost: 15100 }, { date: '2026-02-10', quantity: '5.500000', cost: 11000 }] }]);
    // частичное снятие с округлением: 3 из 3.5 по стоимости 7000 → 6000; 0.1 из 0.5 → 1400·0.1/0.5 = 280
    await H.tr({ date: '2026-04-01', symbol: 'AAPL', side: 'sell', quantity: '0.333333', price: 3000 });
    const f = ok(await H.c('GET', `/accounts/${H.a.id}/holdings?asOf=2026-04-01`));
    // 7000·0.333333/3.5 = 666.666 → 667; proceeds round(999.999) = 1000 → realized 333
    expect(f.realized).toBe(10850 + 333); expect(f.positions[0]).toMatchObject({ quantity: '3.166667', cost: 6333 });
  });
  it('I03 timeline: back-dated sells and deleting buys cannot make a position negative', async () => {
    const H = await broker();
    err(await H.c('POST', '/trades', { accountId: H.a.id, date: '2026-01-15', symbol: 'AAPL', side: 'sell', quantity: '11', price: 1 }), 409, 'INSUFFICIENT_QUANTITY');
    err(await H.c('POST', '/trades', { accountId: H.a.id, date: '2026-02-15', symbol: 'AAPL', side: 'sell', quantity: '4', price: 1 }), 409, 'INSUFFICIENT_QUANTITY');
    err(await H.c('POST', '/trades', { accountId: H.a.id, date: '2026-03-15', symbol: 'GOOG', side: 'sell', quantity: '1', price: 1 }), 409, 'INSUFFICIENT_QUANTITY');
    ok(await H.c('POST', '/trades', { accountId: H.a.id, date: '2026-02-15', symbol: 'AAPL', side: 'sell', quantity: '3.5', price: 1 }), 201);
    err(await H.c('DELETE', `/trades/${H.t2.id}`), 409, 'INSUFFICIENT_QUANTITY');
    expect((await H.c('DELETE', `/trades/${H.t4.id}`)).status).toBe(204);
    const s = ok(await H.c('POST', '/sync', { clientId: 't', ops: [
      { opId: '1', entity: 'trade', action: 'create', id: uuid(), data: { accountId: H.a.id, date: '2026-01-11', symbol: 'AAPL', side: 'buy', quantity: '1', price: 1 } },
      { opId: '2', entity: 'trade', action: 'delete', id: H.t1.id, baseVersion: 1 },
      { opId: '3', entity: 'trade', action: 'update', id: H.t3.id, baseVersion: 1, data: { fee: 0 } }] }));
    expect(s.results.map((r: any) => [r.status, r.code ?? null])).toEqual([['applied', null], ['rejected', 'INSUFFICIENT_QUANTITY'], ['rejected', 'VALIDATION']]);
    const ch = ok(await H.c('GET', '/changes?since=0')).changes; expect(ch.filter((c: any) => c.entity === 'trade').length).toBe(6);
  });
  it('I04 networth includes market value; PRICE_MISSING; periods and reconciliation', async () => {
    const H = await broker();
    const r = await H.c('GET', '/reports/networth?from=2026-03&to=2026-03'); err(r, 422, 'PRICE_MISSING'); expect([r.body.error.symbol, r.body.error.date]).toEqual(['MSFT', '2026-03-31']);
    ok(await H.c('PUT', '/prices/MSFT/2026-03-20', { price: 31000 }));
    expect(ok(await H.c('GET', '/reports/networth?from=2026-03&to=2026-03')).months).toEqual([{ month: '2026-03', value: 93849 + 8400 + 10333 }]);
    expect(ok(await H.c('GET', '/prices?symbol=MSFT'))).toEqual([{ symbol: 'MSFT', date: '2026-03-20', price: 31000 }]);
    ok(await H.c('PUT', '/period', { closedThrough: '2026-01' }));
    err(await H.c('DELETE', `/trades/${H.t1.id}`), 409, 'PERIOD_CLOSED');
    err(await H.c('PUT', '/prices/AAPL/2026-01-31', { price: 1 }), 409, 'PERIOD_CLOSED');
    ok(await H.c('POST', `/accounts/${H.a.id}/reconcile`, { date: '2026-03-12', balance: 100000 - 15100 - 11000 + 29950 }));
    err(await H.c('POST', '/trades', { accountId: H.a.id, date: '2026-03-12', symbol: 'MSFT', side: 'buy', quantity: '1', price: 1 }), 409, 'RECONCILED');
    ok(await H.c('POST', '/trades', { accountId: H.a.id, date: '2026-03-13', symbol: 'MSFT', side: 'buy', quantity: '1', price: 1 }), 201);
  });
  it('I05 backup and restore keep trades and prices', async () => {
    const H = await broker(); const b = ok(await H.c('GET', '/backup'));
    expect(b.trades.length).toBe(4); expect(b.prices).toEqual([{ symbol: 'AAPL', date: '2026-03-01', price: 2400 }]);
    const o = await user(); const r = ok(await req(o.token, 'POST', '/api/households/restore', b), 201);
    const acc = ok(await req(o.token, 'GET', `/api/households/${r.id}/accounts`))[0];
    expect(ok(await req(o.token, 'GET', `/api/households/${r.id}/accounts/${acc.id}/holdings?asOf=2026-03-31`)).realized).toBe(10850);
    expect(acc.balance).toBe(93849);
  });
});

describe('loans', () => {
  const L0 = { name: 'Home', principal: 10000000, annualRate: '6', termMonths: 360, firstPaymentDate: '2026-01-31' };
  it('L01 validation and CRUD', async () => {
    const H = await hh('USD', 'free'); const v = await member(H, 'viewer');
    for (const b of [{ ...L0, principal: 0 }, { ...L0, annualRate: '6.12345' }, { ...L0, annualRate: '100' }, { ...L0, annualRate: 6 }, { ...L0, termMonths: 601 }, { ...L0, firstPaymentDate: 'x' },
      { ...L0, extra: [{ date: '2026-01-01', amount: 0 }] }, { ...L0, rateChanges: [{ date: '2026-01-01', annualRate: '5' }, { date: '2026-01-01', annualRate: '4' }] }, { ...L0, name: ' ' }])
      err(await H.c('POST', '/loans', b), 400, 'VALIDATION');
    err(await req(v.token, 'POST', H.H + '/loans', L0), 403, 'FORBIDDEN');
    const l = ok(await H.c('POST', '/loans', { ...L0, extra: [{ date: '2026-05-01', amount: 2 }, { date: '2026-03-01', amount: 1 }] }), 201);
    expect(l).toMatchObject({ annualRate: '6', extra: [{ date: '2026-03-01', amount: 1 }, { date: '2026-05-01', amount: 2 }], rateChanges: [], version: 1 });
    expect(ok(await H.c('PATCH', `/loans/${l.id}`, { termMonths: 12 })).version).toBe(2);
    expect(ok(await req(v.token, 'GET', H.H + '/loans')).length).toBe(1);
  });
  it('L02 classic annuity and zero rate', async () => {
    const H = await hh('USD', 'free');
    const l = ok(await H.c('POST', '/loans', L0), 201); const s = ok(await H.c('GET', `/loans/${l.id}/schedule`));
    expect(s.payment).toBe(59955); expect(s.rows.length).toBe(360);
    expect(s.rows[0]).toEqual({ n: 1, date: '2026-01-31', payment: 59955, interest: 50000, principal: 9955, extra: 0, balance: 9990045 });
    expect(s.rows[1].date).toBe('2026-02-28'); expect(s.rows[2].date).toBe('2026-03-31');
    expect(s.rows[359].balance).toBe(0); expect(s.payoffDate).toBe('2055-12-31');
    expect(s.totalPaid - s.totalInterest).toBe(10000000);
    const z = ok(await H.c('POST', '/loans', { name: 'Zero', principal: 1000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-01-15' }), 201);
    expect(ok(await H.c('GET', `/loans/${z.id}/schedule`)).rows.map((r: any) => [r.payment, r.balance])).toEqual([[333, 667], [333, 334], [334, 0]]);
  });
  it('L03 extra payments shorten the term; rate changes re-amortise; exact rounding', async () => {
    const H = await hh('USD', 'free');
    const l = ok(await H.c('POST', '/loans', { name: 'Car', principal: 1200000, annualRate: '12', termMonths: 12, firstPaymentDate: '2026-01-10',
      extra: [{ date: '2026-02-10', amount: 500000 }, { date: '2026-02-01', amount: 1 }, { date: '2099-01-01', amount: 5 }] }), 201);
    const s = ok(await H.c('GET', `/loans/${l.id}/schedule`));
    expect(s.payment).toBe(106619);                                     // 1 200 000 × 0.01 × 1.01^12 / (1.01^12 − 1) = 106618.55…
    expect(s.rows[0]).toEqual({ n: 1, date: '2026-01-10', payment: 106619, interest: 12000, principal: 94619, extra: 0, balance: 1105381 });
    expect(s.rows[1]).toEqual({ n: 2, date: '2026-02-10', payment: 106619, interest: 11054, principal: 95565, extra: 500001, balance: 509815 });
    expect(s.rows.length).toBeLessThan(12); expect(s.rows[s.rows.length - 1].balance).toBe(0);
    const paid = s.rows.reduce((a: number, r: any) => a + r.principal + r.extra, 0); expect(paid).toBe(1200000);
    expect(s.totalPaid).toBe(1200000 + s.totalInterest);
    ok(await H.c('PATCH', `/loans/${l.id}`, { extra: [], rateChanges: [{ date: '2026-03-10', annualRate: '6.5' }] }));
    const r = ok(await H.c('GET', `/loans/${l.id}/schedule`));
    expect(r.rows[2].interest).toBe(Math.round(r.rows[1].balance * 0.065 / 12));
    expect(r.rows.length).toBe(12); expect(r.rows[11].balance).toBe(0);
    expect(r.rows[2].payment).not.toBe(r.rows[1].payment); expect(r.rows[3].payment).toBe(r.rows[2].payment);
  });
});

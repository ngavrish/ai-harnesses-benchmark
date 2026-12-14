// FORECAST.md: прогноз остатка — транзакции, регулярные, кредиты, счета к оплате.
import { describe, it, expect } from 'vitest';
import { ok, err, hh } from './h';

describe('forecast', () => {
  it('K01 merges all sources in order, min and first negative', async () => {
    const H = await hh('USD', 'family'); const ops = await H.acc('Ops', 'USD', 10000); const sav = await H.acc('Savings', 'USD', 0);
    const f = await H.cat('Food'); const sal = await H.cat('Salary', 'income');
    const t = await H.exp(ops.id, f.id, 3000, '2026-03-05');
    const r1 = ok(await H.c('POST', '/recurring', { template: { type: 'income', accountId: ops.id, amount: 5000, payee: 'Job', splits: [{ categoryId: sal.id, amount: 5000 }] }, startDate: '2026-03-10', frequency: 'monthly' }), 201);
    const r2 = ok(await H.c('POST', '/recurring', { template: { type: 'transfer', accountId: ops.id, toAccountId: sav.id, amount: 1000 }, startDate: '2026-03-15', frequency: 'monthly' }), 201);
    const gen = ok(await H.c('POST', '/recurring/run', { until: '2026-03-10' })).created[0];
    const l = ok(await H.c('POST', '/loans', { name: 'L', principal: 3000, annualRate: '0', termMonths: 3, firstPaymentDate: '2026-03-20', accountId: ops.id }), 201);
    const ven = ok(await H.c('POST', '/vendors', { name: 'V', country: 'FR', defaultCategoryId: f.id }), 201);
    const b = ok(await H.c('POST', '/bills', { vendorId: ven.id, accountId: ops.id, number: '1', issueDate: '2026-02-01', dueDate: '2026-02-25', amount: 15000 }), 201);
    ok(await H.c('POST', `/bills/${b.id}/submit`, {}));
    const fc = ok(await H.c('GET', `/accounts/${ops.id}/forecast?from=2026-03-01&to=2026-04-30`));
    expect([fc.opening, fc.closing, fc.min, fc.firstNegative]).toEqual([10000, -2000, { date: '2026-03-05', balance: -8000 }, '2026-03-01']);
    expect(fc.points).toEqual([
      { date: '2026-03-01', balance: -5000, events: [{ source: 'bill', id: b.id, amount: -15000 }] },
      { date: '2026-03-05', balance: -8000, events: [{ source: 'transaction', id: t.id, amount: -3000 }] },
      { date: '2026-03-10', balance: -3000, events: [{ source: 'transaction', id: gen.id, amount: 5000 }] },
      { date: '2026-03-15', balance: -4000, events: [{ source: 'recurring', id: r2.id, amount: -1000 }] },
      { date: '2026-03-20', balance: -5000, events: [{ source: 'loan', id: l.id, amount: -1000 }] },
      { date: '2026-04-10', balance: 0, events: [{ source: 'recurring', id: r1.id, amount: 5000 }] },
      { date: '2026-04-15', balance: -1000, events: [{ source: 'recurring', id: r2.id, amount: -1000 }] },
      { date: '2026-04-20', balance: -2000, events: [{ source: 'loan', id: l.id, amount: -1000 }] }]);
    const sv = ok(await H.c('GET', `/accounts/${sav.id}/forecast?from=2026-03-01&to=2026-03-31`));
    expect(sv.points).toEqual([{ date: '2026-03-15', balance: 1000, events: [{ source: 'recurring', id: r2.id, amount: 1000 }] }]); expect(sv.firstNegative).toBe(null);
    for (const qs of ['from=2026-03-02&to=2026-03-01', 'from=2026-01-01&to=2027-01-02', 'from=x&to=2026-01-01']) err(await H.c('GET', `/accounts/${ops.id}/forecast?${qs}`), 400, 'VALIDATION');
  });
});

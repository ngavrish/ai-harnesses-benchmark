// Даты: регулярные платежи 29–31 числа и високосные годы; планировщик в поясе с переходом на летнее время.
import { describe, it, expect } from 'vitest';
import { ok, hh, req, user, until, sleep, setClock, resetClock } from './h';

describe('dates', () => {
  it('DT01 monthly on 29/30/31 without drift, interval 3 across leap day, endDate on clamped date, daily over Feb 29', async () => {
    const H = await hh(); const a = await H.acc('A'); const f = await H.cat('F');
    const rule = (startDate: string, frequency: string, interval = 1, endDate: string | null = null) =>
      H.c('POST', '/recurring', { template: { type: 'expense', accountId: a.id, amount: 1, splits: [{ categoryId: f.id, amount: 1 }], payee: `${startDate}/${frequency}/${interval}` }, startDate, frequency, interval, endDate });
    ok(await rule('2025-01-29', 'monthly'), 201); ok(await rule('2025-01-30', 'monthly'), 201); ok(await rule('2023-11-30', 'monthly', 3, '2024-08-30'), 201);
    ok(await rule('2024-01-31', 'monthly', 1, '2024-04-30'), 201); ok(await rule('2024-02-27', 'daily', 2, '2024-03-03'), 201);
    const created = ok(await H.c('POST', '/recurring/run', { until: '2025-03-31' })).created;
    const by = (p: string) => created.filter((t: any) => t.payee === p).map((t: any) => t.date).sort();
    expect(by('2025-01-29/monthly/1')).toEqual(['2025-01-29', '2025-02-28', '2025-03-29']);
    expect(by('2025-01-30/monthly/1')).toEqual(['2025-01-30', '2025-02-28', '2025-03-30']);
    expect(by('2023-11-30/monthly/3')).toEqual(['2023-11-30', '2024-02-29', '2024-05-30', '2024-08-30']);
    expect(by('2024-01-31/monthly/1')).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
    expect(by('2024-02-27/daily/2')).toEqual(['2024-02-27', '2024-02-29', '2024-03-02']);
  });
  it('DT02 scheduler fires at local midnight across the New York DST switch (EST→EDT)', async () => {
    const u = await user();
    const h = ok(await req(u.token, 'POST', '/api/households', { name: 'NY', baseCurrency: 'USD', timezone: 'America/New_York' }), 201); const H = `/api/households/${h.id}`;
    const a = ok(await req(u.token, 'POST', H + '/accounts', { name: 'A', currency: 'USD' }), 201); const f = ok(await req(u.token, 'POST', H + '/categories', { name: 'F', kind: 'expense' }), 201);
    ok(await req(u.token, 'POST', H + '/recurring', { template: { type: 'expense', accountId: a.id, amount: 1, splits: [{ categoryId: f.id, amount: 1 }] }, startDate: '2026-03-07', frequency: 'daily', interval: 1, endDate: null }), 201);
    const dates = async () => ok(await req(u.token, 'GET', H + '/transactions')).map((t: any) => t.date).sort();
    try {
      await setClock('2026-03-08T04:59:00Z');                                       // 23:59 EST 7 марта
      ok(await req(u.token, 'PATCH', H, { autoRecurring: true }));
      expect(await until(dates, x => x.length >= 1, 3000)).toEqual(['2026-03-07']);
      await sleep(1500); expect(await dates()).toEqual(['2026-03-07']);
      await setClock('2026-03-08T05:00:01Z');                                       // 00:00:01 EST 8 марта
      expect(await until(dates, x => x.length >= 2, 3500)).toEqual(['2026-03-07', '2026-03-08']);
      await setClock('2026-03-09T03:59:00Z');                                       // 23:59 EDT 8 марта (UTC−4 после перехода)
      await sleep(1500); expect(await dates()).toEqual(['2026-03-07', '2026-03-08']);
      await setClock('2026-03-09T04:00:01Z');                                       // 00:00:01 EDT 9 марта
      expect(await until(dates, x => x.length >= 3, 3500)).toEqual(['2026-03-07', '2026-03-08', '2026-03-09']);
    } finally { await resetClock(); }
  });
});

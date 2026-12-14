// PERFORMANCE.md: Modified Dietz по месяцам, TWR, IRR счёта.
import { describe, it, expect } from 'vitest';
import { ok, err, hh } from './h';

async function setup() {
  const H = await hh('USD', 'family'); const bank = await H.acc('Bank', 'USD', 100000); const br = await H.acc('Broker', 'USD', 0); const div = await H.cat('Dividends', 'income');
  await H.tx({ type: 'transfer', accountId: bank.id, toAccountId: br.id, amount: 10000, date: '2026-01-01' });
  ok(await H.c('POST', '/trades', { accountId: br.id, date: '2026-01-02', symbol: 'AAPL', side: 'buy', quantity: '10', price: 900 }), 201);
  ok(await H.c('PUT', '/prices/AAPL/2026-01-31', { price: 1000 }));
  await H.inc(br.id, div.id, 100, '2026-02-15');
  await H.tx({ type: 'transfer', accountId: br.id, toAccountId: bank.id, amount: 2000, date: '2026-02-20' });
  ok(await H.c('PUT', '/prices/AAPL/2026-02-28', { price: 1100 }));
  return { ...H, bank, br };
}

describe('performance', () => {
  it('F01 monthly Modified Dietz, linked TWR, IRR', async () => {
    const H = await setup(); const p = ok(await H.c('GET', `/accounts/${H.br.id}/performance?from=2026-01&to=2026-02`));
    expect(p.months).toEqual([
      { month: '2026-01', bmv: 0, emv: 11000, flows: 10000, return: '0.103333' },        // 1000 / (10000·30/31) = 31/300
      { month: '2026-02', bmv: 11000, emv: 10100, flows: -2000, return: '0.105479' }]);   // 1100 / (11000 − 2000·8/28) = 7700/73000
    expect(p.twr).toBe('0.219712'); expect(p.currency).toBe('USD');
    const cfs = [['2025-12-31', 0], ['2026-01-01', -10000], ['2026-02-20', 2000], ['2026-02-28', 10100]] as const;
    const npv = (r: number) => cfs.filter(c => c[1]).reduce((s, [d, v]) => s + v / Math.pow(1 + r, (Date.parse(d) - Date.parse('2026-01-01')) / 86400e3 / 365), 0);
    const r = Number(p.irr); expect(r).toBeGreaterThan(1); expect(npv(r - 0.00005) * npv(r + 0.00005)).toBeLessThanOrEqual(0);
  });
  it('F02 null months, missing prices, validation', async () => {
    const H = await setup();
    const p = ok(await H.c('GET', `/accounts/${H.br.id}/performance?from=2025-12&to=2026-01`)); expect(p.months[0].return).toBe(null); expect(p.twr).toBe(null);
    ok(await H.c('POST', '/trades', { accountId: H.br.id, date: '2026-03-03', symbol: 'MSFT', side: 'buy', quantity: '1', price: 1 }), 201);
    const r = await H.c('GET', `/accounts/${H.br.id}/performance?from=2026-01&to=2026-03`); err(r, 422, 'PRICE_MISSING'); expect([r.body.error.symbol, r.body.error.date]).toEqual(['MSFT', '2026-03-31']);
    for (const qs of ['from=2026-03&to=2026-01', 'from=2016-01&to=2026-01', 'from=2026-1&to=2026-02']) err(await H.c('GET', `/accounts/${H.br.id}/performance?${qs}`), 400, 'VALIDATION');
  });
});

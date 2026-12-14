import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer, perfMs } from '../helpers.js';
import { seedTxns, settle } from './_seed.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

describe('t3 contract perf', () => {
  it('search: every query form < 500 ms at 50k (owner and restricted)', async () => {
    const h = await setupHousehold(ts);
    const a1 = await h.acc('Main');
    const a2 = await h.acc('Second');
    const e1 = await h.cat('Groceries');
    const e2 = await h.cat('Travel');
    const i1 = await h.cat('Wages', 'income');
    seedTxns(ts.app, h.hid, 50000, { accounts: [a1.id, a2.id], expenseCats: [e1.id, e2.id], incomeCats: [i1.id] });
    await settle(ts.url);
    const m = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: m.user.email, role: 'viewer' }, h.token);
    await ts.api('PUT', `${h.H}/members/${m.user.id}/access`, { accounts: [a2.id] }, h.token);
    const qs = ['lidl', '"gift for mom"', 'payee:uber', 'note:weekly', 'tag:food', 'type:income', 'account:second', 'category:travel', 'amount:12.50',
      'amount:>500', 'amount:10..20', 'date:2020-05', 'date:2020-01-01..2020-12-31', 'date:2025-01-01..', '-lidl', 'lidl OR uber', '(lidl OR uber) -tag:food amount:>=100',
      'zzzznotfound', 'payee:"rent co" note:trip', '-tag:food -tag:trip'];
    let worst = 0;
    for (const tok of [h.token, m.token]) {
      for (const q of qs) {
        const t0 = performance.now();
        const r = await ts.api('GET', `${h.H}/search?q=${encodeURIComponent(q)}&limit=50`, undefined, tok);
        const ms = performance.now() - t0;
        worst = Math.max(worst, ms);
        if (ms > 200) console.log('slow search', q, tok === m.token ? 'restricted' : 'owner', Math.round(ms));
        expect(r.status, q).toBe(200);
        expect(ms, q).toBeLessThan(perfMs(500));
      }
    }
    console.log('search worst', Math.round(worst));
    for (const body of [
      { groupBy: ['tag', 'payee'], filter: 'amount:>10', measures: ['sum', 'count', 'avg', 'min', 'max'] },
      { groupBy: ['category', 'week'], filter: '-lidl', measures: ['sum', 'avg'] },
    ]) {
      for (const tok of [h.token, m.token]) {
        const t0 = performance.now();
        const r = await ts.api('POST', `${h.H}/reports/query`, { from: '2017-01-01', to: '2026-12-31', ...body }, tok);
        const ms = performance.now() - t0;
        console.log('query', JSON.stringify(body.groupBy), tok === m.token ? 'restricted' : 'owner', Math.round(ms));
        expect(r.status).toBe(200);
        expect(ms).toBeLessThan(perfMs(1000));
      }
    }
  }, 180000);
});

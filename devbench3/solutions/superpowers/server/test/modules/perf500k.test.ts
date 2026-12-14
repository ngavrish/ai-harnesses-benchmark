/**
 * 500k-transaction perf checks for search and reports/query (slow: seeding takes minutes).
 * Runs only with PERF_500K=1. PERF_DIR keeps the seeded DATA_DIR between runs.
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer } from '../helpers.js';
import { seedTxns, settle } from './_seed.js';

describe.skipIf(!process.env.PERF_500K)('perf at 500k', () => {
  it('search < 500 ms, query month+type sum+count < 1.5 s', async () => {
    const dir = process.env.PERF_DIR;
    const infoPath = dir ? `${dir}.json` : null;
    let info: { hid: string; token: string } | null = infoPath && fs.existsSync(infoPath) ? JSON.parse(fs.readFileSync(infoPath, 'utf8')) : null;
    const ts = await startTestServer(dir ? { DATA_DIR: dir } : {});
    try {
      if (!info) {
        const h = await setupHousehold(ts);
        const a1 = await h.acc('Main');
        const a2 = await h.acc('Second');
        const e1 = await h.cat('Groceries');
        const e2 = await h.cat('Travel');
        const i1 = await h.cat('Wages', 'income');
        seedTxns(ts.app, h.hid, 500000, { accounts: [a1.id, a2.id], expenseCats: [e1.id, e2.id], incomeCats: [i1.id] });
        info = { hid: h.hid, token: h.token };
        if (infoPath) fs.writeFileSync(infoPath, JSON.stringify(info));
      }
      await settle(ts.url);
      const H = `/api/households/${info.hid}`;
      const fails: string[] = [];
      const timeIt = async (label: string, f: () => Promise<{ status: number; body: any }>, max: number) => {
        await f(); // warm
        const t0 = performance.now();
        const r = await f();
        const ms = Math.round(performance.now() - t0);
        console.log(label, ms, r.status, JSON.stringify(r.body).slice(0, 120));
        expect(r.status, label).toBe(200);
        if (ms >= max) fails.push(`${label}: ${ms} ms`);
      };
      for (const q of ['lidl', 'payee:uber', 'note:trip', 'tag:food', '-tag:food', 'type:income', 'account:main', 'category:travel', 'amount:>500', 'amount:10..20', 'date:2021-03', '"gift for" OR shell', '(lidl OR aldi) -tag:food category:groceries', 'zzzznotfound'])
        await timeIt(`search ${q}`, () => ts.api('GET', `${H}/search?q=${encodeURIComponent(q)}`, undefined, info!.token), 500);
      await timeIt(
        'query month+type',
        () => ts.api('POST', `${H}/reports/query`, { from: '2017-01-01', to: '2026-12-31', groupBy: ['month', 'type'], measures: ['sum', 'count'] }, info!.token),
        1500,
      );
      expect(fails).toEqual([]);
    } finally {
      await ts.close();
    }
  }, 1200000);
});

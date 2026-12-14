import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { occurrences } from '../src/core/recurring-run.js';
import { parseCsv } from '../src/core/import.js';
import { grantPlan, setupHousehold, startTestServer, type TestServer, perfMs } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

describe('recurring', () => {
  it('occurrences', () => {
    expect(occurrences({ startDate: '2026-01-31', frequency: 'monthly', interval: 1, endDate: null }, '2026-04-30')).toEqual([
      '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30',
    ]);
    expect(occurrences({ startDate: '2024-01-31', frequency: 'monthly', interval: 1, endDate: '2024-03-01' }, '2024-12-31')).toEqual(['2024-01-31', '2024-02-29']);
    expect(occurrences({ startDate: '2026-01-01', frequency: 'weekly', interval: 2, endDate: null }, '2026-01-29')).toEqual(['2026-01-01', '2026-01-15', '2026-01-29']);
    expect(occurrences({ startDate: '2026-01-01', frequency: 'daily', interval: 3, endDate: null }, '2026-01-07')).toEqual(['2026-01-01', '2026-01-04', '2026-01-07']);
  });

  it('run is idempotent, ordered, does not recreate deleted', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A');
    const gym = await cat('Gym');
    const tpl = (amount: number) => ({ type: 'expense', accountId: a.id, amount, splits: [{ categoryId: gym.id, amount }], payee: 'P' });
    const r1 = (await ts.api('POST', `${H}/recurring`, { template: tpl(100), startDate: '2026-01-31', frequency: 'monthly' }, token)).body;
    const r2 = (await ts.api('POST', `${H}/recurring`, { template: tpl(7), startDate: '2026-02-28', frequency: 'weekly' }, token)).body;
    const run = await ts.api('POST', `${H}/recurring/run`, { until: '2026-03-07' }, token);
    expect(run.status).toBe(200);
    expect(run.body.created.map((t: any) => [t.date, t.recurringId])).toEqual([
      ['2026-01-31', r1.id],
      ['2026-02-28', r1.id],
      ['2026-02-28', r2.id],
      ['2026-03-07', r2.id],
    ]);
    expect((await ts.api('POST', `${H}/recurring/run`, { until: '2026-03-07' }, token)).body.created).toEqual([]);
    await ts.api('DELETE', `${H}/transactions/${run.body.created[0].id}`, undefined, token);
    const again = await ts.api('POST', `${H}/recurring/run`, { until: '2026-03-31' }, token);
    expect(again.body.created.map((t: any) => t.date)).toEqual(['2026-03-14', '2026-03-21', '2026-03-28', '2026-03-31']);
    expect((await ts.api('POST', `${H}/recurring/run`, { until: 'x' }, token)).status).toBe(400);
    await ts.api('DELETE', `${H}/recurring/${r1.id}`, undefined, token);
    expect((await ts.api('GET', `${H}/transactions`, undefined, token)).body.length).toBe(7);
  });
});

describe('csv import', () => {
  it('parser', () => {
    const recs = parseCsv('a,b\r\n"x ""q""","multi\nline"\n\n1,2');
    expect(recs).toEqual([
      { line: 1, fields: ['a', 'b'], error: undefined },
      { line: 2, fields: ['x "q"', 'multi\nline'], error: undefined },
      { line: 5, fields: ['1', '2'], error: undefined },
    ]);
    expect(parseCsv('"abc')[0].error).toBe('unterminated quote');
    expect(parseCsv('"a"b,c')[0].error).toBe('invalid quoting');
  });

  it('import with errors and duplicates', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A');
    const b = await acc('B');
    const inc = await cat('In', 'income');
    const exp = await cat('Out');
    await ts.api('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: a.id, amount: 1050, splits: [{ categoryId: exp.id, amount: 1050 }], payee: ' shop ' }, token);
    await ts.api('POST', `${H}/transactions`, { type: 'expense', date: '2026-01-01', accountId: b.id, amount: 1050, splits: [{ categoryId: exp.id, amount: 1050 }], payee: 'Shop' }, token);
    const csv = [
      'Date,Amount,Payee,Note',
      '2026-01-01,-10.50,SHOP,dup1',
      '2026-01-01,-10.5,Shop,second',
      '2026-01-02,25,"Big, Co","multi',
      'line note"',
      '',
      '2026-13-01,1,x,y',
      '2026-01-03,0,x,y',
      '2026-01-03,1.234,x,y',
      '2026-01-03,1,x',
    ].join('\r\n');
    const r = await ts.api('POST', `${H}/accounts/${a.id}/import`, { csv, incomeCategoryId: inc.id, expenseCategoryId: exp.id }, token);
    expect(r.status).toBe(200);
    expect(r.body.imported).toBe(2);
    expect(r.body.duplicates).toBe(1);
    expect(r.body.errors.map((e: any) => e.line)).toEqual([7, 8, 9, 10]);
    const list = (await ts.api('GET', `${H}/transactions?accountId=${a.id}`, undefined, token)).body;
    expect(list[0]).toMatchObject({ type: 'income', amount: 2500, payee: 'Big, Co', note: 'multi\r\nline note', splits: [{ categoryId: inc.id, amount: 2500 }] });
    const v = (body: any) => ts.api('POST', `${H}/accounts/${a.id}/import`, body, token);
    // L1: header exact (case-insensitive, no trimming); no trimming of amount/date
    expect((await v({ csv: ' date,amount,payee,note\n', incomeCategoryId: inc.id, expenseCategoryId: exp.id })).status).toBe(400);
    const ws = await v({ csv: 'DATE,Amount,payee,NOTE\n2026-02-01, 1,x,y\n 2026-02-01,1,x,y\n', incomeCategoryId: inc.id, expenseCategoryId: exp.id });
    expect(ws.body.errors.map((e: any) => e.line)).toEqual([2, 3]);
    expect((await v({ csv: 'date,amount,payee\n', incomeCategoryId: inc.id, expenseCategoryId: exp.id })).status).toBe(400);
    expect((await v({ csv: 'date,amount,payee,note\n', incomeCategoryId: exp.id, expenseCategoryId: exp.id })).status).toBe(400);
    expect((await v({ csv: 'date,amount,payee,note\n', incomeCategoryId: 'x', expenseCategoryId: exp.id })).status).toBe(404);
    expect((await ts.api('POST', `${H}/accounts/nope/import`, { csv: 'date,amount,payee,note\n', incomeCategoryId: inc.id, expenseCategoryId: exp.id }, token)).status).toBe(404);
    const big = ['date,amount,payee,note', ...Array.from({ length: 10001 }, () => '2026-01-01,1,x,y')].join('\n');
    expect((await v({ csv: big, incomeCategoryId: inc.id, expenseCategoryId: exp.id })).status).toBe(400);
  });

  it('10 000 rows < 5 s', async () => {
    const { token, H, hid, acc, cat } = await setupHousehold(ts);
    grantPlan(ts, hid);
    const a = await acc('A');
    const inc = await cat('In', 'income');
    const exp = await cat('Out');
    const rows = Array.from({ length: 10000 }, (_, i) => `2025-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')},${i % 2 ? '-' : ''}${i + 1}.25,Payee ${i},note`);
    const t0 = Date.now();
    const r = await ts.api('POST', `${H}/accounts/${a.id}/import`, { csv: ['date,amount,payee,note', ...rows].join('\n'), incomeCategoryId: inc.id, expenseCategoryId: exp.id }, token);
    const dt = Date.now() - t0;
    expect(r.body.imported, JSON.stringify(r.body).slice(0, 300)).toBe(10000);
    expect(dt).toBeLessThan(perfMs(5000));
    const t1 = Date.now();
    const cf = await ts.api('GET', `${H}/reports/cashflow?from=2016-01&to=2025-12`, undefined, token);
    expect(cf.status).toBe(200);
    expect(Date.now() - t1).toBeLessThan(perfMs(1000));
    const ch = await ts.api('GET', `${H}/changes?since=0`, undefined, token);
    expect(ch.body.changes.length).toBe(10003);
  });
});

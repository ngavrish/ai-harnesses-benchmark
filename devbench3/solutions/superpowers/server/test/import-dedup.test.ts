/** Import duplicate detection reads the payee from the covering index (k_text) unless newlines make it ambiguous. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

describe('import duplicates', () => {
  it('re-importing the same file (payees/notes with newlines, case, spaces) reports every row as duplicate', async () => {
    const { token, H, acc, cat } = await setupHousehold(ts);
    const a = await acc('A');
    const inc = await cat('In', 'income');
    const exp = await cat('Out');
    const csv = [
      'date,amount,payee,note',
      '2026-01-05,-10.00,Shop,plain',
      '2026-01-05,-10.00,"Multi\nLine",note',
      '2026-01-05,-10.00,Other,"note\nwith\nlines"',
      '2026-01-05,-10.00,"A\nB","c\nd"',
      '2026-01-05,-10.00,  Spaced  ,',
      '2026-01-05,-10.00,Shop,second same key',
      '2026-01-06,5.00,Shop,income',
    ].join('\n');
    const body = { csv, incomeCategoryId: inc.id, expenseCategoryId: exp.id };
    const r1 = await ts.api('POST', `${H}/accounts/${a.id}/import`, body, token);
    expect(r1.body).toEqual({ imported: 7, duplicates: 0, errors: [] });
    const r2 = await ts.api('POST', `${H}/accounts/${a.id}/import`, body, token);
    expect(r2.body).toEqual({ imported: 0, duplicates: 7, errors: [] });
    const changed = csv.replace('Multi\nLine', 'multi\nline').replace('  Spaced  ', 'SPACED').replace('2026-01-06,5.00,Shop', '2026-01-06,5.00,Shop2');
    const r3 = await ts.api('POST', `${H}/accounts/${a.id}/import`, { ...body, csv: changed }, token);
    expect(r3.body).toEqual({ imported: 1, duplicates: 6, errors: [] });
  });
});

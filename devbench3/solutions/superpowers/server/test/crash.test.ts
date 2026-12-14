import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { sleep, spawnServer } from './helpers.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-crash-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('kill -9 during a 500-op sync batch', () => {
  it('keeps a prefix and replay completes without duplicates', async () => {
    let s = await spawnServer({ dataDir: dir });
    const token = (await s.api('POST', '/api/auth/register', { email: 'crash@example.com', password: 'password1' })).body.token;
    const hid = (await s.api('POST', '/api/households', { name: 'C', baseCurrency: 'USD' }, token)).body.id;
    const H = `/api/households/${hid}`;
    const acc = (await s.api('POST', `${H}/accounts`, { name: 'A', currency: 'USD' }, token)).body;
    const cat = (await s.api('POST', `${H}/categories`, { name: 'F', kind: 'expense' }, token)).body;
    const ids = Array.from({ length: 500 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const ops = ids.map((id, i) => ({
      opId: `op-${i}`,
      entity: 'transaction',
      action: 'create',
      id,
      data: { type: 'expense', date: '2026-01-01', accountId: acc.id, amount: i + 1, splits: [{ categoryId: cat.id, amount: i + 1 }] },
    }));
    const pending = s.api('POST', `${H}/sync`, { clientId: 'crash', ops }, token).catch(() => null);
    await sleep(60);
    await s.kill();
    await pending;
    s = await spawnServer({ dataDir: dir });
    const before = (await s.api('GET', `${H}/changes?since=0`, undefined, token)).body.changes.filter((c: any) => c.entity === 'transaction');
    const got = before.map((c: any) => c.id);
    console.log(`crash: ${got.length} of 500 ops survived`);
    expect(got).toEqual(ids.slice(0, got.length)); // prefix
    const replay = await s.api('POST', `${H}/sync`, { clientId: 'crash', ops }, token);
    expect(replay.status).toBe(200);
    expect(replay.body.results.every((r: any) => r.status === 'applied')).toBe(true);
    const after = (await s.api('GET', `${H}/changes?since=0`, undefined, token)).body.changes.filter((c: any) => c.entity === 'transaction');
    expect(after.map((c: any) => c.id)).toEqual(ids);
    expect((await s.api('GET', `${H}/audit/verify`, undefined, token)).body).toEqual({ ok: true, last: 502 });
    await s.stop();
  });
});

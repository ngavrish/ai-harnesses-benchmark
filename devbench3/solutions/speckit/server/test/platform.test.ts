import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  process.env.RATE_LIMIT = '40';
  process.env.TEST_CLOCK = '1';
  const { startApi } = await import('./helpers.js');
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('platform', () => {
  it('cors preflight', async () => {
    const r = await fetch(`${api.base}/api/me`, { method: 'OPTIONS', headers: { Origin: 'http://x', 'Access-Control-Request-Method': 'POST' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-headers')).toContain('Authorization');
  });

  it('idempotency keys', async () => {
    const u = await api.user();
    const hid = await api.household(u.token);
    const H = `/api/households/${hid}`;
    const body = { name: 'Idem', currency: 'USD' };
    const r1 = await api.call('POST', `${H}/accounts`, body, u.token, { 'Idempotency-Key': 'k1' });
    const r2 = await api.call('POST', `${H}/accounts`, { currency: 'USD', name: 'Idem' }, u.token, { 'Idempotency-Key': 'k1' });
    expect(r2.status).toBe(201);
    expect(r2.body).toEqual(r1.body);
    expect(r2.headers.get('idempotent-replayed')).toBe('true');
    const r3 = await api.call('POST', `${H}/accounts`, { name: 'Other', currency: 'USD' }, u.token, { 'Idempotency-Key': 'k1' });
    expect(r3.status).toBe(422);
    expect(r3.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
    const e1 = await api.call('POST', `${H}/accounts`, { name: '', currency: 'USD' }, u.token, { 'Idempotency-Key': 'k2' });
    const e2 = await api.call('POST', `${H}/accounts`, { name: '', currency: 'USD' }, u.token, { 'Idempotency-Key': 'k2' });
    expect(e1.status).toBe(400);
    expect(e2.status).toBe(400);
    expect(e2.headers.get('idempotent-replayed')).toBe('true');
    expect((await api.call('POST', `${H}/accounts`, body, u.token, { 'Idempotency-Key': 'é' })).status).toBe(400);
    const list = await api.call('GET', `${H}/accounts`, undefined, u.token);
    expect(list.body.length).toBe(1);
  });

  it('etag and if-match', async () => {
    const u = await api.user();
    const hid = await api.household(u.token);
    const H = `/api/households/${hid}`;
    const a = await api.call('POST', `${H}/accounts`, { name: 'E', currency: 'USD' }, u.token);
    const g = await api.call('GET', `${H}/accounts/${a.body.id}`, undefined, u.token);
    const tag = g.headers.get('etag')!;
    expect(tag).toMatch(/^".+"$/);
    expect((await api.call('GET', `${H}/accounts/${a.body.id}`, undefined, u.token, { 'If-None-Match': tag })).status).toBe(304);
    expect((await api.call('PATCH', `${H}/accounts/${a.body.id}`, { name: 'E2' }, u.token, { 'If-Match': '"nope"' })).status).toBe(412);
    expect((await api.call('PATCH', `${H}/accounts/${a.body.id}`, { name: 'E2' }, u.token, { 'If-Match': tag })).status).toBe(200);
  });

  it('transaction cursor pagination', async () => {
    const u = await api.user();
    const hid = await api.household(u.token);
    const H = `/api/households/${hid}`;
    const a = (await api.call('POST', `${H}/accounts`, { name: 'P', currency: 'USD' }, u.token)).body;
    const c = (await api.call('POST', `${H}/categories`, { name: 'C', kind: 'income' }, u.token)).body;
    const csv = ['date,amount,payee,note', ...Array.from({ length: 25 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')},${i + 1}.00,p${i},`)].join('\n');
    const imp = await api.call('POST', `${H}/accounts/${a.id}/import`, { csv, incomeCategoryId: c.id, expenseCategoryId: c.id }, u.token);
    expect(imp.status).toBe(400); // expense category kind mismatch
    const e = (await api.call('POST', `${H}/categories`, { name: 'E', kind: 'expense' }, u.token)).body;
    const imp2 = await api.call('POST', `${H}/accounts/${a.id}/import`, { csv, incomeCategoryId: c.id, expenseCategoryId: e.id }, u.token);
    expect(imp2.body).toEqual({ imported: 25, duplicates: 0, errors: [] });
    const imp3 = await api.call('POST', `${H}/accounts/${a.id}/import`, { csv: csv + '\n2026-01-01,1.00,P0,\n2026-02-30,1,x,\nbad', incomeCategoryId: c.id, expenseCategoryId: e.id }, u.token);
    expect(imp3.body.imported).toBe(1);
    expect(imp3.body.duplicates).toBe(25);
    expect(imp3.body.errors.map((x: any) => x.line)).toEqual([28, 29]);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const r: any = await api.call('GET', `${H}/transactions?limit=10${cursor ? `&cursor=${cursor}` : ''}`, undefined, u.token);
      seen.push(...r.body.map((t: any) => t.id));
      if (i === 0) await api.call('POST', `${H}/transactions`, { type: 'income', date: '2026-01-15', accountId: a.id, amount: 1, splits: [{ categoryId: c.id, amount: 1 }], payee: 'new' }, u.token);
      cursor = r.headers.get('x-next-cursor');
      if (!cursor) break;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThanOrEqual(26);
    expect((await api.call('GET', `${H}/transactions?cursor=abc`, undefined, u.token)).status).toBe(400);
    expect((await api.call('GET', `${H}/transactions?cursor=abc&offset=1`, undefined, u.token)).status).toBe(400);
  });

  it('timezone, test clock and scheduler', async () => {
    const u = await api.user();
    const bad = await api.call('POST', '/api/households', { name: 'T', baseCurrency: 'USD', timezone: 'Mars/Base' }, u.token);
    expect(bad.status).toBe(400);
    const h = await api.call('POST', '/api/households', { name: 'T', baseCurrency: 'USD', timezone: 'Europe/Belgrade' }, u.token);
    expect(h.body.timezone).toBe('Europe/Belgrade');
    const H = `/api/households/${h.body.id}`;
    const clk = await api.call('PUT', '/api/__test/clock', { now: '2026-03-10T22:30:00Z' });
    expect(clk.status).toBe(200);
    const a = (await api.call('POST', `${H}/accounts`, { name: 'S', currency: 'USD' }, u.token)).body;
    const c = (await api.call('POST', `${H}/categories`, { name: 'Rent', kind: 'expense' }, u.token)).body;
    const r = await api.call('POST', `${H}/recurring`, { template: { type: 'expense', accountId: a.id, amount: 100, splits: [{ categoryId: c.id, amount: 100 }], payee: 'Rent' }, startDate: '2026-03-09', frequency: 'daily' }, u.token);
    expect(r.status).toBe(201);
    const p = await api.call('PATCH', H, { autoRecurring: true }, u.token);
    expect(p.body.autoRecurring).toBe(true);
    await sleep(1800);
    let txs = await api.call('GET', `${H}/transactions`, undefined, u.token);
    expect(txs.body.map((t: any) => t.date)).toEqual(['2026-03-10', '2026-03-09']);
    await api.call('PUT', '/api/__test/clock', { now: '2026-03-10T23:30:00Z' }); // already 11th in Belgrade
    await sleep(1800);
    txs = await api.call('GET', `${H}/transactions`, undefined, u.token);
    expect(txs.body.length).toBe(3);
    const audit = await api.call('GET', `${H}/audit?after=0&limit=1000`, undefined, u.token);
    expect(audit.body.entries.filter((e: any) => e.source === 'scheduler' && e.actor === 'system').length).toBe(3);
    // recurring run idempotent and monthly clamp
    const r2 = await api.call('POST', `${H}/recurring`, { template: { type: 'expense', accountId: a.id, amount: 5, splits: [{ categoryId: c.id, amount: 5 }], payee: 'M' }, startDate: '2026-01-31', frequency: 'monthly', endDate: '2026-04-30' }, u.token);
    expect(r2.status).toBe(201);
    const run1 = await api.call('POST', `${H}/recurring/run`, { until: '2026-12-31' }, u.token);
    expect(run1.body.created.filter((t: any) => t.payee === 'M').map((t: any) => t.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect((await api.call('POST', `${H}/recurring/run`, { until: '2026-12-31' }, u.token)).body.created.length).toBe(0);
    expect((await api.call('DELETE', '/api/__test/clock')).status).toBe(204);
  });

  it('rate limit', async () => {
    const u = await api.user();
    let limited: any = null;
    for (let i = 0; i < 45; i++) {
      const r = await api.call('GET', '/api/me', undefined, u.token);
      if (r.status === 429) {
        limited = r;
        break;
      }
    }
    expect(limited).not.toBeNull();
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(limited.body.error.retryAfter).toBe(Number(limited.headers.get('retry-after')));
    // failed logins
    const v = await api.user();
    for (let i = 0; i < 20; i++) expect((await api.call('POST', '/api/auth/login', { email: v.email, password: 'wrongwrong' })).status).toBe(401);
    expect((await api.call('POST', '/api/auth/login', { email: v.email, password: 'password123' })).status).toBe(429);
  });
});

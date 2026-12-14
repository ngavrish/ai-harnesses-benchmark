import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, sleep, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '1000' });
});
afterAll(async () => {
  await ts.api('DELETE', '/api/__test/clock');
  await ts.close();
});

describe('idempotency', () => {
  it('replays stored response, mismatch, validation', async () => {
    const { token, H } = await setupHousehold(ts);
    const k = { 'Idempotency-Key': 'key-1' };
    const r1 = await ts.api('POST', `${H}/categories`, { name: 'A', kind: 'expense' }, token, k);
    expect(r1.status).toBe(201);
    const r2 = await ts.api('POST', `${H}/categories`, { kind: 'expense', name: 'A' }, token, k);
    expect(r2.status).toBe(201);
    expect(r2.body).toEqual(r1.body);
    expect(r2.headers.get('idempotent-replayed')).toBe('true');
    expect(r1.headers.get('idempotent-replayed')).toBeNull();
    expect((await ts.api('GET', `${H}/categories`, undefined, token)).body).toHaveLength(1);
    const mm = await ts.api('POST', `${H}/categories`, { name: 'B', kind: 'expense' }, token, k);
    expect(mm.status).toBe(422);
    expect(mm.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
    // 4xx also stored
    const e1 = await ts.api('POST', `${H}/categories`, { name: '', kind: 'expense' }, token, { 'Idempotency-Key': 'key-2' });
    const e2 = await ts.api('POST', `${H}/categories`, { name: '', kind: 'expense' }, token, { 'Idempotency-Key': 'key-2' });
    expect(e1.status).toBe(400);
    expect(e2.status).toBe(400);
    expect(e2.headers.get('idempotent-replayed')).toBe('true');
    expect((await ts.api('POST', `${H}/categories`, { name: 'C', kind: 'expense' }, token, { 'Idempotency-Key': 'x'.repeat(129) })).status).toBe(400);
    expect((await ts.api('POST', `${H}/categories`, { name: 'C', kind: 'expense' }, token, { 'Idempotency-Key': '' })).status).toBe(400);
    // per user scope
    const other = await ts.register();
    const o = await ts.api('POST', '/api/households', { name: 'O', baseCurrency: 'USD' }, other.token, k);
    expect(o.status).toBe(201);
    // delete with key replays 204
    const d1 = await ts.api('DELETE', `${H}/categories/${r1.body.id}`, undefined, token, { 'Idempotency-Key': 'del' });
    const d2 = await ts.api('DELETE', `${H}/categories/${r1.body.id}`, undefined, token, { 'Idempotency-Key': 'del' });
    expect([d1.status, d2.status]).toEqual([204, 204]);
  });

  it('expires after 24h of server time', async () => {
    const { token, H } = await setupHousehold(ts);
    const k = { 'Idempotency-Key': 'exp' };
    await ts.api('POST', `${H}/categories`, { name: 'A', kind: 'expense' }, token, k);
    const now = Date.now();
    await ts.api('PUT', '/api/__test/clock', { now: new Date(now + 25 * 3600 * 1000).toISOString() });
    const login = await ts.register();
    expect(login.token).toBeTruthy();
    const r = await ts.api('POST', `${H}/categories`, { name: 'B', kind: 'expense' }, token, k);
    // token issued 25h ago (valid 7d) → still fine; key expired → new execution
    expect(r.status).toBe(201);
    await ts.api('DELETE', '/api/__test/clock');
  });
});

describe('test clock and tokens', () => {
  it('PUT/DELETE clock; token expiry after 7 days', async () => {
    const { token } = await ts.register();
    const r = await ts.api('PUT', '/api/__test/clock', { now: '2030-01-01T00:00:00.000Z' });
    expect(r.status).toBe(200);
    expect(r.body.now.startsWith('2030-01-01T00:00:0')).toBe(true);
    expect((await ts.api('PUT', '/api/__test/clock', { now: 'garbage' })).status).toBe(400);
    expect((await ts.api('GET', '/api/me', undefined, token)).status).toBe(401);
    expect((await ts.api('DELETE', '/api/__test/clock')).status).toBe(204);
    expect((await ts.api('GET', '/api/me', undefined, token)).status).toBe(200);
  });

  it('__test routes 404 without TEST_CLOCK', async () => {
    const plain = await startTestServer();
    expect((await plain.api('PUT', '/api/__test/clock', { now: '2030-01-01T00:00:00Z' })).status).toBe(404);
    await plain.close();
  });
});

describe('rate limits', () => {
  it('per-user window with Retry-After', async () => {
    const small = await startTestServer({ RATE_LIMIT: '5' });
    const { token } = await small.register();
    for (let i = 0; i < 5; i++) expect((await small.api('GET', '/api/me', undefined, token)).status).toBe(200);
    const r = await small.api('GET', '/api/me', undefined, token);
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
    expect(r.body.error.retryAfter).toBeGreaterThanOrEqual(1);
    expect(r.headers.get('retry-after')).toBe(String(r.body.error.retryAfter));
    expect((await small.api('GET', '/api/health')).status).toBe(200);
    const other = await small.register();
    expect((await small.api('GET', '/api/me', undefined, other.token)).status).toBe(200);
    await small.close();
  });

  it('login failures per email: 21st attempt 429', async () => {
    const { user } = await ts.register(undefined, 'rightpassword');
    for (let i = 0; i < 20; i++) expect((await ts.api('POST', '/api/auth/login', { email: user.email, password: 'wrong-pass' })).status).toBe(401);
    const r = await ts.api('POST', '/api/auth/login', { email: user.email, password: 'rightpassword' });
    expect(r.status).toBe(429);
    expect(r.body.error.retryAfter).toBeGreaterThanOrEqual(1);
  });
});

describe('scheduler', () => {
  it('autoRecurring runs up to household today, at midnight, and after enabling', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-10T22:30:00.000Z' });
    const { token, H, acc, cat } = await setupHousehold(ts);
    await ts.api('PATCH', H, { timezone: 'Europe/Belgrade' }, token); // local 23:30 on 03-10
    const a = await acc('A');
    const c = await cat('Daily');
    await ts.api('POST', `${H}/recurring`, { template: { type: 'expense', accountId: a.id, amount: 1, splits: [{ categoryId: c.id, amount: 1 }] }, startDate: '2026-03-08', frequency: 'daily' }, token);
    expect((await ts.api('PATCH', H, { autoRecurring: true }, token)).body.autoRecurring).toBe(true);
    await sleep(1500);
    let list = (await ts.api('GET', `${H}/transactions`, undefined, token)).body;
    expect(list.map((t: any) => t.date)).toEqual(['2026-03-10', '2026-03-09', '2026-03-08']);
    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-10T23:00:30.000Z' }); // local 00:00:30 on 03-11
    await sleep(1500);
    list = (await ts.api('GET', `${H}/transactions`, undefined, token)).body;
    expect(list[0].date).toBe('2026-03-11');
    const audit = (await ts.api('GET', `${H}/audit?limit=1000`, undefined, token)).body.entries;
    expect(audit.at(-1)).toMatchObject({ actor: 'system', source: 'scheduler' });
    await ts.api('DELETE', '/api/__test/clock');
  });
});

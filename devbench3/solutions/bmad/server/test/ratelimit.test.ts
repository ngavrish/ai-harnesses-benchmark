import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, newUser, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ RATE_LIMIT: '5' });
});
afterAll(async () => {
  await ts.close();
});

describe('rate limiting', () => {
  it('limits per user in a sliding window', async () => {
    const u = await newUser(ts.base);
    for (let i = 0; i < 5; i++) expect((await u.get('/api/me')).status).toBe(200);
    const r = await u.get('/api/me');
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(r.body.error.retryAfter).toBe(Number(r.headers.get('retry-after')));
    expect((await client(ts.base).get('/api/health')).status).toBe(200);
    // other user unaffected
    const v = await newUser(ts.base);
    expect((await v.get('/api/me')).status).toBe(200);
    // window slides with the (test) clock
    await client(ts.base).put('/api/__test/clock', { now: new Date(Date.now() + 11000).toISOString() });
    await new Promise((res) => setTimeout(res, 300));
    expect((await u.get('/api/me')).status).toBe(200);
    await client(ts.base).del('/api/__test/clock');
  });

  it('limits failed logins per email', async () => {
    const u = await newUser(ts.base);
    const c = client(ts.base);
    for (let i = 0; i < 20; i++) expect((await c.post('/api/auth/login', { email: u.email, password: 'wrongpass1' })).status).toBe(401);
    const r = await c.post('/api/auth/login', { email: u.email, password: 'password123' });
    expect(r.status).toBe(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
  });
});

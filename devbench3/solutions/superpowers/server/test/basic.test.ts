import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { grantPlan, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => ts.close());

describe('health, CORS, auth', () => {
  it('health', async () => {
    const r = await ts.api('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
  });
  it('CORS preflight', async () => {
    const r = await fetch(ts.url + '/api/households', { method: 'OPTIONS', headers: { Origin: 'http://x' } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-headers')).toMatch(/Authorization/);
    expect(r.headers.get('access-control-allow-methods')).toMatch(/PATCH/);
  });
  it('register/login/me', async () => {
    const r = await ts.api('POST', '/api/auth/register', { email: '  Alice@Example.COM ', password: 'password1' });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe('alice@example.com');
    expect(typeof r.body.token).toBe('string');
    const dup = await ts.api('POST', '/api/auth/register', { email: 'alice@example.com', password: 'password1' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
    for (const bad of [{ email: 'a@@b', password: 'password1' }, { email: 'ab', password: 'password1' }, { email: '@b', password: 'password1' }, { email: 'a@b', password: 'short' }, {}]) {
      const x = await ts.api('POST', '/api/auth/register', bad);
      expect(x.status).toBe(400);
      expect(x.body.error.code).toBe('VALIDATION');
    }
    const l = await ts.api('POST', '/api/auth/login', { email: 'ALICE@example.com', password: 'password1' });
    expect(l.status).toBe(200);
    expect(l.body.user).toEqual(r.body.user);
    const bad = await ts.api('POST', '/api/auth/login', { email: 'alice@example.com', password: 'nope-nope' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('UNAUTHORIZED');
    const me = await ts.api('GET', '/api/me', undefined, l.body.token);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ user: r.body.user, households: [] });
    expect((await ts.api('GET', '/api/me')).status).toBe(401);
    expect((await ts.api('GET', '/api/me', undefined, 'garbage')).status).toBe(401);
  });
  it('invalid JSON → 400', async () => {
    const r = await fetch(ts.url + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe('VALIDATION');
  });
  it('unknown route → 404', async () => {
    const { token } = await ts.register();
    expect((await ts.api('GET', '/api/nope', undefined, token)).status).toBe(404);
  });
});

describe('households and members', () => {
  it('create, get, me order, members management', async () => {
    const owner = await ts.register();
    const ed = await ts.register();
    const vw = await ts.register();
    const bad = await ts.api('POST', '/api/households', { name: ' ', baseCurrency: 'USD' }, owner.token);
    expect(bad.status).toBe(400);
    expect((await ts.api('POST', '/api/households', { name: 'X', baseCurrency: 'usd' }, owner.token)).status).toBe(400);
    expect((await ts.api('POST', '/api/households', { name: 'X', baseCurrency: 'USD', timezone: 'Mars/Base' }, owner.token)).status).toBe(400);
    const h = await ts.api('POST', '/api/households', { name: ' Home ', baseCurrency: 'EUR' }, owner.token);
    expect(h.status).toBe(201);
    expect(h.body).toMatchObject({ name: 'Home', baseCurrency: 'EUR', role: 'owner', timezone: 'UTC', closedThrough: null, autoRecurring: false });
    const H = `/api/households/${h.body.id}`;
    grantPlan(ts, h.body.id);
    expect((await ts.api('GET', H, undefined, ed.token)).status).toBe(404);
    // add members
    const add = await ts.api('POST', `${H}/members`, { email: ed.user.email, role: 'editor' }, owner.token);
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ userId: ed.user.id, email: ed.user.email, role: 'editor' });
    expect((await ts.api('POST', `${H}/members`, { email: ed.user.email, role: 'viewer' }, owner.token)).body.error.code).toBe('ALREADY_MEMBER');
    expect((await ts.api('POST', `${H}/members`, { email: 'nobody@x.y', role: 'viewer' }, owner.token)).status).toBe(404);
    expect((await ts.api('POST', `${H}/members`, { email: vw.user.email, role: 'owner' }, owner.token)).status).toBe(400);
    expect((await ts.api('POST', `${H}/members`, { email: vw.user.email, role: 'viewer' }, ed.token)).status).toBe(403);
    await ts.api('POST', `${H}/members`, { email: vw.user.email, role: 'viewer' }, owner.token);
    const ms = await ts.api('GET', `${H}/members`, undefined, vw.token);
    expect(ms.body.map((m: any) => [m.userId, m.role])).toEqual([
      [owner.user.id, 'owner'],
      [ed.user.id, 'editor'],
      [vw.user.id, 'viewer'],
    ]);
    expect((await ts.api('GET', H, undefined, vw.token)).body.role).toBe('viewer');
    // role changes
    expect((await ts.api('PATCH', `${H}/members/${owner.user.id}`, { role: 'editor' }, owner.token)).status).toBe(400);
    expect((await ts.api('PATCH', `${H}/members/${vw.user.id}`, { role: 'owner' }, owner.token)).status).toBe(400);
    const p = await ts.api('PATCH', `${H}/members/${vw.user.id}`, { role: 'editor' }, owner.token);
    expect(p.status).toBe(200);
    expect(p.body.role).toBe('editor');
    expect((await ts.api('DELETE', `${H}/members/${owner.user.id}`, undefined, owner.token)).status).toBe(400);
    expect((await ts.api('DELETE', `${H}/members/${vw.user.id}`, undefined, ed.token)).status).toBe(403);
    expect((await ts.api('DELETE', `${H}/members/${vw.user.id}`, undefined, owner.token)).status).toBe(204);
    expect((await ts.api('GET', H, undefined, vw.token)).status).toBe(404);
    // me lists households in join order
    const h2 = await ts.api('POST', '/api/households', { name: 'Second', baseCurrency: 'USD' }, ed.token);
    const me = await ts.api('GET', '/api/me', undefined, ed.token);
    expect(me.body.households.map((x: any) => [x.id, x.role])).toEqual([
      [h.body.id, 'editor'],
      [h2.body.id, 'owner'],
    ]);
    // PATCH household
    expect((await ts.api('PATCH', H, { name: 'New' }, ed.token)).status).toBe(403);
    expect((await ts.api('PATCH', H, { timezone: 'Nope/Zone' }, owner.token)).status).toBe(400);
    const ph = await ts.api('PATCH', H, { name: 'New', timezone: 'Europe/Belgrade', autoRecurring: true }, owner.token);
    expect(ph.body).toMatchObject({ name: 'New', timezone: 'Europe/Belgrade', autoRecurring: true, role: 'owner' });
  });

  it('rates', async () => {
    const { token } = await ts.register();
    const H = `/api/households/${(await ts.api('POST', '/api/households', { name: 'R', baseCurrency: 'USD' }, token)).body.id}`;
    const r = await ts.api('PUT', `${H}/rates/EUR/2026-01-01`, { rate: '1.1' }, token);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ currency: 'EUR', date: '2026-01-01', rate: '1.100000' });
    await ts.api('PUT', `${H}/rates/EUR/2026-01-01`, { rate: '1.2' }, token);
    await ts.api('PUT', `${H}/rates/AUD/2026-02-01`, { rate: '0.650001' }, token);
    for (const [p, b] of [
      ['USD/2026-01-01', { rate: '1' }],
      ['EUR/2026-02-30', { rate: '1' }],
      ['EUR/2026-01-01', { rate: '0' }],
      ['EUR/2026-01-01', { rate: '1.1234567' }],
      ['EUR/2026-01-01', { rate: 1.1 }],
      ['eu/2026-01-01', { rate: '1' }],
    ] as const) {
      expect((await ts.api('PUT', `${H}/rates/${p}`, b, token)).status).toBe(400);
    }
    const list = await ts.api('GET', `${H}/rates`, undefined, token);
    expect(list.body).toEqual([
      { currency: 'AUD', date: '2026-02-01', rate: '0.650001' },
      { currency: 'EUR', date: '2026-01-01', rate: '1.200000' },
    ]);
    expect((await ts.api('DELETE', `${H}/rates/EUR/2026-01-01`, undefined, token)).status).toBe(204);
    expect((await ts.api('DELETE', `${H}/rates/EUR/2026-01-01`, undefined, token)).status).toBe(404);
  });
});

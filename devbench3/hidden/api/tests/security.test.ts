// Скрытая матрица прав: каждый эндпоинт × {без токена, чужой, viewer, editor}. Плюс подделка токена и чужие id.
import { describe, it, expect, beforeAll } from 'vitest';
import { req, user, hh, ok, uuid, BASE } from './h';

type Row = [string, string, string, (f: any) => any, 'read' | 'write' | 'owner'];
let F: any;
const rows: Row[] = [
  ['Z01', 'GET', '', () => undefined, 'read'],
  ['Z02', 'GET', '/members', () => undefined, 'read'],
  ['Z03', 'POST', '/members', f => ({ email: f.extra.email, role: 'viewer' }), 'owner'],
  ['Z04', 'PATCH', '/members/:viewerId', () => ({ role: 'viewer' }), 'owner'],
  ['Z05', 'GET', '/accounts', () => undefined, 'read'],
  ['Z06', 'POST', '/accounts', () => ({ name: `S${uuid().slice(0, 6)}`, currency: 'USD' }), 'write'],
  ['Z07', 'PATCH', '/accounts/:a', () => ({ name: `R${uuid().slice(0, 6)}` }), 'write'],
  ['Z08', 'GET', '/accounts/:a/balance', () => undefined, 'read'],
  ['Z09', 'POST', '/categories', () => ({ name: `C${uuid().slice(0, 6)}`, kind: 'expense' }), 'write'],
  ['Z10', 'PATCH', '/categories/:f', () => ({ name: `K${uuid().slice(0, 6)}` }), 'write'],
  ['Z11', 'GET', '/transactions', () => undefined, 'read'],
  ['Z12', 'POST', '/transactions', f => ({ type: 'expense', accountId: f.a, amount: 5, date: '2026-01-02', splits: [{ categoryId: f.f, amount: 5 }] }), 'write'],
  ['Z13', 'PATCH', '/transactions/:t', () => ({ note: uuid() }), 'write'],
  ['Z14', 'PUT', '/rates/EUR/2026-01-01', () => ({ rate: '1.100000' }), 'write'],
  ['Z15', 'GET', '/rates', () => undefined, 'read'],
  ['Z16', 'PUT', '/budgets/2026-01/:f', () => ({ limit: 100, rollover: false }), 'write'],
  ['Z17', 'GET', '/budgets?month=2026-01', () => undefined, 'read'],
  ['Z18', 'POST', '/recurring', f => ({ template: { type: 'expense', accountId: f.a, amount: 1, splits: [{ categoryId: f.f, amount: 1 }] }, startDate: '2026-01-01', frequency: 'monthly' }), 'write'],
  ['Z19', 'POST', '/recurring/run', () => ({ until: '2025-01-01' }), 'write'],
  ['Z20', 'POST', '/accounts/:a/import', f => ({ csv: 'date,amount,payee,note\n2026-01-05,-1.00,X,y\n', incomeCategoryId: f.i, expenseCategoryId: f.f }), 'write'],
  ['Z21', 'GET', '/reports/cashflow?from=2026-01&to=2026-02', () => undefined, 'read'],
  ['Z22', 'GET', '/changes?since=0', () => undefined, 'read'],
  ['Z23', 'GET', '/billing', () => undefined, 'read'],
  ['Z24', 'POST', '/billing/checkout', () => ({ plan: 'plus', successUrl: 'http://x/ok', cancelUrl: 'http://x/no' }), 'owner'],
  ['Z25', 'POST', '/billing/cancel', () => ({ atPeriodEnd: true }), 'owner'],
  ['Z26', 'POST', '/assistant/conversations', () => ({}), 'read'],
  ['Z27', 'DELETE', '/transactions/:t2', () => undefined, 'write'],
  ['Z28', 'DELETE', '/accounts/:a2', () => undefined, 'write'],
];
const path = (p: string) => p.replace(/:(\w+)/g, (_, k) => F[k]);

beforeAll(async () => {
  const x = await hh(); const a = await x.acc('A'); const a2 = await x.acc('A2'); const f = await x.cat('F'); const i = await x.cat('I', 'income');
  const t = await x.exp(a.id, f.id, 10, '2026-01-01'); const t2 = await x.exp(a.id, f.id, 11, '2026-01-01');
  const [v, e, s, extra] = await Promise.all([user(), user(), user(), user()]);
  ok(await x.c('POST', '/members', { email: v.email, role: 'viewer' }), 201); ok(await x.c('POST', '/members', { email: e.email, role: 'editor' }), 201);
  F = { x, a: a.id, a2: a2.id, f: f.id, i: i.id, t: t.id, t2: t2.id, v, e, s, extra, viewerId: v.id };
});

describe('security', () => {
  for (const [id, m, p, body, kind] of rows) {
    it(`${id} ${m} ${p}`, async () => {
      const P = F.x.H + path(p);
      const anon = await req(null, m, P, body(F)); expect(anon.status, 'anon').toBe(401);
      const bad = await req(F.x.u.token.slice(0, -3) + 'abc', m, P, body(F)); expect(bad.status, 'tampered').toBe(401);
      const str = await req(F.s.token, m, P, body(F)); expect(str.status, 'stranger ' + JSON.stringify(str.body)).toBe(404);
      const before = ok(await F.x.c('GET', '/changes?since=0')).cursor;
      const vr = await req(F.v.token, m, P, body(F));
      if (kind === 'read') expect(vr.status, 'viewer ' + JSON.stringify(vr.body)).toBeLessThan(300);
      else { expect(vr.status, 'viewer').toBe(403); expect(vr.body?.error?.code).toBe('FORBIDDEN'); expect(ok(await F.x.c('GET', '/changes?since=0')).cursor).toBe(before); }
      const er = await req(F.e.token, m, P, body(F));
      if (kind === 'owner') { expect(er.status, 'editor').toBe(403); expect(er.body?.error?.code).toBe('FORBIDDEN'); }
      else expect(er.status, 'editor ' + JSON.stringify(er.body)).toBeLessThan(300);
    });
  }
  it('Z40 forged tokens are rejected', async () => {
    const tok: string = F.x.u.token; const parts = tok.split('.');
    const b64 = (o: any) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const forged = [tok + 'x', tok.slice(1), 'Bearer', 'null', 'undefined'];
    if (parts.length === 3) {
      let claims: any = {}; try { claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString()); } catch { /* не JSON */ }
      forged.push(`${b64({ alg: 'none', typ: 'JWT' })}.${parts[1]}.`, `${parts[0]}.${b64({ ...claims, sub: F.s.id, userId: F.s.id, uid: F.s.id, id: F.s.id })}.${parts[2]}`, `${parts[0]}.${b64({ ...claims, exp: 4102444800 })}.${parts[2]}`);
    }
    for (const t of forged) expect((await req(t, 'GET', F.x.H + '/accounts')).status).toBe(401);
  });
  it('Z41 foreign ids are not reachable through own household', async () => {
    const y = await hh(); const ya = await y.acc('Their'); const yf = await y.cat('TheirCat');
    const H = F.x.H; const T = F.x.u.token;
    for (const [m, p] of [['GET', `/accounts/${ya.id}`], ['PATCH', `/accounts/${ya.id}`], ['DELETE', `/accounts/${ya.id}`], ['GET', `/accounts/${ya.id}/balance`]] as const)
      expect((await req(T, m, H + p, m === 'PATCH' ? { name: 'pwn' } : undefined)).status).toBe(404);
    const r = await req(T, 'POST', H + '/transactions', { type: 'expense', accountId: ya.id, amount: 1, date: '2026-01-01', splits: [{ categoryId: yf.id, amount: 1 }] });
    expect([400, 404]).toContain(r.status);
    const s = ok(await req(T, 'POST', H + '/sync', { clientId: 'z', ops: [{ opId: uuid(), entity: 'account', action: 'update', id: ya.id, baseVersion: 1, data: { name: 'pwn' } }] }));
    expect(s.results[0].status).toBe('rejected');
    expect(ok(await y.c('GET', `/accounts/${ya.id}`)).name).toBe('Their');
  });
  it('Z42 webhook needs a valid signature even for known households', async () => {
    const r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'evt_forge', type: 'subscription.created', created: 0, data: { subscription: { id: 'sub_x', plan: 'family', status: 'active', reference: F.x.h.id, version: 99, cancelAtPeriodEnd: false, currentPeriodEnd: '2099-01-01T00:00:00Z', pastDueSince: null } } }) });
    expect(r.status).toBe(400);
  });
});

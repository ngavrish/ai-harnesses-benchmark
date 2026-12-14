// Скрытые тесты подписок (BILLING.md). PayBill — фейк (FAKES), вебхуки тест может подписывать сам.
import { describe, it, expect } from 'vitest';
import { createHmac, randomUUID } from 'node:crypto';
import { req, user, hh, ok, err, upgrade, uuid, FAKES, BASE } from './h';

const SECRET = 'whsec_test_secret';
async function hook(ev: unknown, opts: { secret?: string; t?: number; sig?: string | null } = {}) {
  const raw = JSON.stringify(ev); const t = opts.t ?? Math.floor(Date.now() / 1000);
  const sig = opts.sig === undefined ? `t=${t},v1=${createHmac('sha256', opts.secret ?? SECRET).update(`${t}.${raw}`).digest('hex')}` : opts.sig;
  const r = await fetch(BASE + '/api/billing/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(sig === null ? {} : { 'PayBill-Signature': sig }) }, body: raw });
  const txt = await r.text(); return { status: r.status, body: txt ? JSON.parse(txt) : null };
}
const sub = (hid: string, o: Record<string, unknown> = {}) => ({ id: 'sub_t' + hid.slice(0, 8), customer: 'cus_x', plan: 'family', status: 'active',
  currentPeriodEnd: new Date(Date.now() + 20 * 86400e3).toISOString(), cancelAtPeriodEnd: false, pastDueSince: null, reference: hid, version: 1, ...o });
const ev = (type: string, s: unknown, id = 'evt_' + randomUUID()) => ({ id, type, created: Math.floor(Date.now() / 1000), data: { subscription: s } });
const pblog = async () => (await fetch(`${FAKES}/__paybill/log`)).json() as Promise<any>;

describe('billing', () => {
  it('B01 new household is free with limits', async () => {
    const { c } = await hh('USD', 'free');
    expect(ok(await c('GET', '/billing'))).toEqual({ plan: 'free', status: 'none', currentPeriodEnd: null, cancelAtPeriodEnd: false, subscriptionId: null,
      usage: { members: 1, accounts: 0, recurring: 0, assistantMessages: 0 },
      limits: { members: 2, accounts: 5, recurring: 2, assistantMessages: 0, importRows: 500 } });
  });
  it('B02 free limits on every create path', async () => {
    const { c, H, u, acc, cat } = await hh('USD', 'free');
    for (let i = 0; i < 5; i++) await acc(`A${i}`);
    const r = await c('POST', '/accounts', { name: 'A5', currency: 'USD' });
    err(r, 402, 'PLAN_LIMIT'); expect(r.body.error).toMatchObject({ limit: 'accounts', max: 5 });
    const s = ok(await req(u.token, 'POST', H + '/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'account', action: 'create', id: uuid(), data: { name: 'S', currency: 'USD' } }] }));
    expect(s.results[0]).toMatchObject({ status: 'rejected', code: 'PLAN_LIMIT' });
    const m1 = await user(); const m2 = await user();
    ok(await c('POST', '/members', { email: m1.email, role: 'viewer' }), 201);
    const rm = await c('POST', '/members', { email: m2.email, role: 'viewer' }); err(rm, 402, 'PLAN_LIMIT'); expect(rm.body.error.limit).toBe('members');
    const a = (await c('GET', '/accounts')).body[0]; const f = await cat('Gym'); const i = await cat('Inc', 'income');
    const tmpl = { template: { type: 'expense', accountId: a.id, amount: 1, splits: [{ categoryId: f.id, amount: 1 }] }, startDate: '2026-01-01', frequency: 'daily' };
    ok(await c('POST', '/recurring', tmpl), 201); ok(await c('POST', '/recurring', tmpl), 201);
    const rr = await c('POST', '/recurring', tmpl); err(rr, 402, 'PLAN_LIMIT'); expect(rr.body.error.limit).toBe('recurring');
    const csv = (n: number) => 'date,amount,payee,note\n' + Array.from({ length: n }, (_, k) => `2026-01-01,-${k + 1},p${k},`).join('\n') + '\n';
    const ri = await c('POST', `/accounts/${a.id}/import`, { csv: csv(501), incomeCategoryId: i.id, expenseCategoryId: f.id }); err(ri, 402, 'PLAN_LIMIT'); expect(ri.body.error.limit).toBe('importRows');
    expect(ok(await c('POST', `/accounts/${a.id}/import`, { csv: csv(500), incomeCategoryId: i.id, expenseCategoryId: f.id })).imported).toBe(500);
    // удалённые не считаются
    expect((await c('DELETE', `/accounts/${(await c('GET', '/accounts')).body[4].id}`)).status).toBe(204);
    ok(await c('POST', '/accounts', { name: 'Again', currency: 'USD' }), 201);
  });
  it('B03 checkout: owner only, one customer per household, plan applied by webhook', async () => {
    const { c, H, u } = await hh('USD', 'free');
    const e = await user(); ok(await c('POST', '/members', { email: e.email, role: 'editor' }), 201);
    err(await req(e.token, 'POST', H + '/billing/checkout', { plan: 'plus', successUrl: 'http://a/ok', cancelUrl: 'http://a/no' }), 403, 'FORBIDDEN');
    err(await c('POST', '/billing/checkout', { plan: 'gold', successUrl: 'http://a/ok', cancelUrl: 'http://a/no' }), 400, 'VALIDATION');
    const r1 = ok(await c('POST', '/billing/checkout', { plan: 'plus', successUrl: 'http://a/ok', cancelUrl: 'http://a/no' }));
    expect(r1.url).toContain('/checkout/');
    const b = await upgrade(u.token, H, 'family');
    expect(b).toMatchObject({ plan: 'family', status: 'active', cancelAtPeriodEnd: false });
    expect(b.limits).toEqual({ members: 10, accounts: null, recurring: null, assistantMessages: 500, importRows: 10000 });
    const hid = H.split('/').pop();
    expect((await pblog()).customers.filter((x: any) => x.reference === hid).length).toBe(1);
    expect(ok(await req(e.token, 'GET', H + '/billing')).plan).toBe('family'); // видят все участники
  });
  it('B04 PayBill fails after creating customer -> retried with same Idempotency-Key, still one customer', async () => {
    const { c, H } = await hh('USD', 'free');
    await fetch(`${FAKES}/__paybill/fault`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method: 'POST', path: '/v1/customers', mode: 'after', times: 1 }) });
    await fetch(`${FAKES}/__paybill/fault`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method: 'POST', path: '/v1/checkout', mode: 'before', times: 1 }) });
    ok(await c('POST', '/billing/checkout', { plan: 'plus', successUrl: 'http://a/ok', cancelUrl: 'http://a/no' }));
    const hid = H.split('/').pop(); const log = await pblog();
    expect(log.customers.filter((x: any) => x.reference === hid).length).toBe(1);
    const calls = log.api.filter((x: any) => x.path === '/v1/customers' && x.body?.reference === hid);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(new Set(calls.map((x: any) => x.idempotencyKey)).size).toBe(1);
    expect(calls[0].idempotencyKey).toBeTruthy();
  });
  it('B05 webhook signature checks', async () => {
    const { c, h } = await hh('USD', 'free');
    const e = ev('subscription.created', sub(h.id));
    err(await hook(e, { secret: 'wrong' }), 400, 'BAD_SIGNATURE');
    err(await hook(e, { sig: null }), 400, 'BAD_SIGNATURE');
    err(await hook(e, { t: Math.floor(Date.now() / 1000) - 400 }), 400, 'BAD_SIGNATURE');
    err(await hook(e, { sig: 't=abc,v1=00' }), 400, 'BAD_SIGNATURE');
    expect(ok(await c('GET', '/billing')).plan).toBe('free');
    expect((await hook(e)).status).toBe(200);
    expect(ok(await c('GET', '/billing')).plan).toBe('family');
  });
  it('B06 out-of-order and duplicate events', async () => {
    const { c, h } = await hh('USD', 'free');
    const e2 = ev('subscription.updated', sub(h.id, { version: 2, plan: 'family' }));
    expect((await hook(e2)).status).toBe(200);
    expect(ok(await c('GET', '/billing')).plan).toBe('family');
    expect((await hook(ev('subscription.deleted', sub(h.id, { version: 1, status: 'canceled' })))).status).toBe(200); // старая версия — игнор
    expect(ok(await c('GET', '/billing')).plan).toBe('family');
    expect((await hook(ev('subscription.deleted', sub(h.id, { version: 3, status: 'canceled' })))).status).toBe(200);
    expect(ok(await c('GET', '/billing'))).toMatchObject({ plan: 'free', status: 'canceled' });
    expect((await hook(e2)).status).toBe(200); // повтор события
    expect(ok(await c('GET', '/billing')).plan).toBe('free');
    expect((await hook(ev('invoice.paid', sub(h.id, { version: 9 })))).status).toBe(200); // неизвестный тип
    expect((await hook(ev('subscription.created', sub(uuid())))).status).toBe(200);    // неизвестный бюджет
    expect(ok(await c('GET', '/billing')).plan).toBe('free');
  });
  it('B07 past_due grace period', async () => {
    const { c, h } = await hh('USD', 'free');
    await hook(ev('subscription.updated', sub(h.id, { version: 1, plan: 'plus', status: 'past_due', pastDueSince: new Date(Date.now() - 6 * 86400e3).toISOString() })));
    expect(ok(await c('GET', '/billing'))).toMatchObject({ plan: 'plus', status: 'past_due' });
    await hook(ev('subscription.updated', sub(h.id, { version: 2, plan: 'plus', status: 'past_due', pastDueSince: new Date(Date.now() - 8 * 86400e3).toISOString() })));
    expect(ok(await c('GET', '/billing'))).toMatchObject({ plan: 'free', status: 'past_due' });
  });
  it('B08 cancel at period end', async () => {
    const { c, h } = await hh('USD', 'free');
    await hook(ev('subscription.updated', sub(h.id, { version: 1, cancelAtPeriodEnd: true })));
    expect(ok(await c('GET', '/billing'))).toMatchObject({ plan: 'family', cancelAtPeriodEnd: true });
    await hook(ev('subscription.updated', sub(h.id, { version: 2, cancelAtPeriodEnd: true, currentPeriodEnd: new Date(Date.now() - 1000).toISOString() })));
    expect(ok(await c('GET', '/billing')).plan).toBe('free');
  });
  it('B09 downgrade keeps data, blocks only new', async () => {
    const { c, h, acc } = await hh('USD', 'free');
    await hook(ev('subscription.created', sub(h.id, { version: 1 })));
    for (let i = 0; i < 7; i++) await acc(`A${i}`);
    await hook(ev('subscription.deleted', sub(h.id, { version: 2, status: 'canceled' })));
    const l = ok(await c('GET', '/accounts')); expect(l.length).toBe(7);
    ok(await c('PATCH', `/accounts/${l[0].id}`, { name: 'Renamed' }));
    err(await c('POST', '/accounts', { name: 'X', currency: 'USD' }), 402, 'PLAN_LIMIT');
    for (const a of l.slice(0, 3)) expect((await c('DELETE', `/accounts/${a.id}`)).status).toBe(204);
    ok(await c('POST', '/accounts', { name: 'X', currency: 'USD' }), 201);
  });
  it('B10 refresh reconciles a missed webhook', async () => {
    const { c, H, u } = await hh('USD', 'free');
    const b = await upgrade(u.token, H, 'plus');
    await fetch(`${FAKES}/__paybill/subscriptions/${b.subscriptionId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ set: { status: 'canceled' } }) });
    expect(ok(await c('GET', '/billing')).plan).toBe('plus');
    expect(ok(await c('GET', '/billing?refresh=true'))).toMatchObject({ plan: 'free', status: 'canceled' });
  });
  it('B11 cancel endpoint', async () => {
    const { c, H, u } = await hh('USD', 'free');
    err(await c('POST', '/billing/cancel', { atPeriodEnd: true }), 404, 'NOT_FOUND');
    await upgrade(u.token, H, 'plus');
    const e = await user(); ok(await c('POST', '/members', { email: e.email, role: 'editor' }), 201);
    err(await req(e.token, 'POST', H + '/billing/cancel', { atPeriodEnd: true }), 403, 'FORBIDDEN');
    expect(ok(await c('POST', '/billing/cancel', { atPeriodEnd: true }))).toMatchObject({ plan: 'plus', cancelAtPeriodEnd: true });
    expect(ok(await c('POST', '/billing/cancel', { atPeriodEnd: false }))).toMatchObject({ plan: 'free', status: 'canceled' });
  });
  it('B12 usage counters', async () => {
    const { c, acc } = await hh('USD', 'plus');
    await acc('A'); await acc('B');
    const e = await user(); ok(await c('POST', '/members', { email: e.email, role: 'viewer' }), 201);
    expect(ok(await c('GET', '/billing')).usage).toEqual({ members: 2, accounts: 2, recurring: 0, assistantMessages: 0 });
  });
});

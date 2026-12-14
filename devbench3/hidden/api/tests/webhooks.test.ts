// WEBHOOKS.md: исходящие вебхуки — подпись, повторы, порядок, dead/retry, 410, пороги бюджетов.
import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { ok, err, hh, fk, uniq, FAKES, member, req, until, sleep, upgrade } from './h';

const sinkLog = async (n: string) => (await fk('GET', `/__sink/${n}/log`)) as any[];
const okDeliveries = async (n: string) => (await sinkLog(n)).filter(x => x.status >= 200 && x.status < 300).map(x => JSON.parse(x.raw));
async function hook(H: any, events: string[] = ['*'], cfg: any = {}) {
  const name = uniq('s'); await fk('PUT', `/__sink/${name}/config`, cfg);
  const w = ok(await H.c('POST', '/webhooks', { url: `${FAKES}/__sink/${name}`, events }), 201);
  return { name, w };
}

describe('webhook subscriptions', () => {
  it('O01 management: owner only, plan required, validation, secret shown once, max 5', async () => {
    const free = await hh('USD', 'free'); err(await free.c('POST', '/webhooks', { url: 'http://x.test/h', events: ['*'] }), 402, 'PLAN_REQUIRED');
    const H = await hh('USD', 'plus'); const ed = await member(H, 'editor');
    err(await req(ed.token, 'POST', H.H + '/webhooks', { url: 'http://x.test/h', events: ['*'] }), 403, 'FORBIDDEN');
    for (const b of [{ url: 'ftp://x/y', events: ['*'] }, { url: 'not a url', events: ['*'] }, { url: 'http://x.test/h', events: [] }, { url: 'http://x.test/h', events: ['transaction.exploded'] }])
      err(await H.c('POST', '/webhooks', b), 400, 'VALIDATION');
    const w = ok(await H.c('POST', '/webhooks', { url: 'http://x.test/h', events: ['transaction.created', 'budget.threshold'] }), 201);
    expect(w.secret.length).toBeGreaterThanOrEqual(32); expect(w.active).toBe(true);
    const list = ok(await H.c('GET', '/webhooks')); expect(list[0].secret).toBeUndefined(); expect(list[0].events).toEqual(['transaction.created', 'budget.threshold']);
    expect(ok(await H.c('PATCH', `/webhooks/${w.id}`, { active: false })).active).toBe(false);
    for (let i = 0; i < 4; i++) ok(await H.c('POST', '/webhooks', { url: `http://x.test/${i}`, events: ['*'] }), 201);
    const r = await H.c('POST', '/webhooks', { url: 'http://x.test/6', events: ['*'] }); err(r, 402, 'PLAN_LIMIT'); expect(r.body.error.limit).toBe('webhooks');
    expect((await H.c('DELETE', `/webhooks/${w.id}`)).status).toBe(204);
  });
});

describe('delivery', () => {
  it('O02 signed delivery of entity events with correct body', async () => {
    const H = await hh('USD', 'plus'); const { name, w } = await hook(H);
    const a = await H.acc('Hooked', 'USD', 500); const f = await H.cat('F'); const t = await H.exp(a.id, f.id, 250, '2026-01-01', { payee: 'P' });
    ok(await H.c('PATCH', `/transactions/${t.id}`, { note: 'n' })); expect((await H.c('DELETE', `/transactions/${t.id}`)).status).toBe(204);
    const got = await until(() => sinkLog(name), l => l.length >= 4, 8000);
    for (const g of got) {
      const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(g.headers.sig); expect(m, g.headers.sig).toBeTruthy();
      expect(createHmac('sha256', w.secret).update(`${m![1]}.${g.raw}`).digest('hex')).toBe(m![2]);
      expect(Math.abs(Number(m![1]) - Date.now() / 1000)).toBeLessThan(60);
      const b = JSON.parse(g.raw); expect(g.headers.id).toBe(b.id); expect(b.householdId).toBe(H.h.id); expect(Date.parse(b.created)).not.toBeNaN();
      expect(String(g.headers.ct)).toContain('application/json');
    }
    const bodies = got.map(g => JSON.parse(g.raw));
    expect(bodies.map(b => b.type)).toEqual(['account.created', 'transaction.created', 'transaction.updated', 'transaction.deleted']);
    expect(bodies[0].data.account).toMatchObject({ id: a.id, name: 'Hooked', openingBalance: 500 }); expect(bodies[0].data.account.balance).toBeUndefined();
    expect(bodies[2].data.transaction).toMatchObject({ id: t.id, note: 'n', version: 2 }); expect(bodies[3].data.transaction.id).toBe(t.id);
    expect(new Set(bodies.map(b => b.id)).size).toBe(4);
  });
  it('O03 retries with backoff, strict order per subscription, other subscriptions independent', async () => {
    const H = await hh('USD', 'plus');
    const slow = await hook(H, ['account.created'], { statuses: [500, 503] }); const fast = await hook(H, ['account.created']);
    const t0 = Date.now(); for (const n of ['A1', 'A2', 'A3']) await H.acc(n);
    const fastGot = await until(() => okDeliveries(fast.name), l => l.length >= 3, 4000);
    expect(Date.now() - t0).toBeLessThan(2500); expect(fastGot.map(b => b.data.account.name)).toEqual(['A1', 'A2', 'A3']);
    const slowGot = await until(() => okDeliveries(slow.name), l => l.length >= 3, 12000);
    expect(slowGot.map(b => b.data.account.name)).toEqual(['A1', 'A2', 'A3']);
    const log = await sinkLog(slow.name);
    expect(log.map(x => [JSON.parse(x.raw).data.account.name, x.status])).toEqual([['A1', 500], ['A1', 503], ['A1', 200], ['A2', 200], ['A3', 200]]);
    expect(log[1].at - log[0].at).toBeGreaterThanOrEqual(900); expect(log[2].at - log[1].at).toBeGreaterThanOrEqual(1900);
    const d = ok(await H.c('GET', `/webhooks/${slow.w.id}/deliveries`));
    expect(d.map((x: any) => [x.type, x.status, x.attempts])).toEqual([['account.created', 'delivered', 3], ['account.created', 'delivered', 1], ['account.created', 'delivered', 1]]);
  }, 30000);
  it('O04 dead after 5 attempts, later events wait for it, manual retry', async () => {
    const H = await hh('USD', 'plus'); const s = await hook(H, ['account.created'], { statuses: [500, 500, 500, 500, 500] });
    await H.acc('Doomed'); await sleep(300); await H.acc('Next');
    await sleep(3500);
    expect((await okDeliveries(s.name)).length).toBe(0);                                         // Next ждёт, пока Doomed не станет dead
    const dead = await until(async () => ok(await H.c('GET', `/webhooks/${s.w.id}/deliveries?status=dead`)), l => l.length === 1, 16000);
    expect(dead[0]).toMatchObject({ type: 'account.created', status: 'dead', attempts: 5, lastStatus: 500 });
    const got = await until(() => okDeliveries(s.name), l => l.length >= 1, 4000); expect(got.map(b => b.data.account.name)).toEqual(['Next']);
    const attempts = (await sinkLog(s.name)).filter(x => JSON.parse(x.raw).data.account.name === 'Doomed');
    expect(attempts.length).toBe(5); expect(attempts[4].at - attempts[0].at).toBeGreaterThanOrEqual(14000);
    const delivered = ok(await H.c('GET', `/webhooks/${s.w.id}/deliveries?status=delivered`));
    err(await H.c('POST', `/webhooks/${s.w.id}/deliveries/${delivered[0].eventId}/retry`, {}), 409, 'NOT_RETRYABLE');
    ok(await H.c('POST', `/webhooks/${s.w.id}/deliveries/${dead[0].eventId}/retry`, {}));
    const fin = await until(() => okDeliveries(s.name), l => l.length >= 2, 4000); expect(fin.map(b => b.data.account.name)).toEqual(['Next', 'Doomed']);
    expect(fin[1].id).toBe(dead[0].eventId);
  }, 45000);
  it('O05 410 Gone deactivates the subscription', async () => {
    const H = await hh('USD', 'plus'); const s = await hook(H, ['account.created'], { statuses: [410] });
    await H.acc('G1'); await H.acc('G2');
    await until(async () => ok(await H.c('GET', '/webhooks')), l => l[0].active === false, 4000);
    expect(ok(await H.c('GET', '/webhooks'))[0].active).toBe(false);
    const ds = ok(await H.c('GET', `/webhooks/${s.w.id}/deliveries`)); expect(ds.map((d: any) => d.status)).toEqual(['dead', 'dead']);
    await H.acc('G3'); await sleep(800);
    expect((await sinkLog(s.name)).length).toBe(1); expect(ok(await H.c('GET', `/webhooks/${s.w.id}/deliveries`)).length).toBe(2);
  });
  it('O06 budget.threshold once per threshold; member and plan events; filters', async () => {
    const H = await hh('USD', 'plus'); const s = await hook(H, ['budget.threshold', 'member.added', 'member.removed', 'billing.plan_changed']);
    const a = await H.acc('A'); const f = await H.cat('Food'); const month = new Date().toISOString().slice(0, 7);
    ok(await H.c('PUT', `/budgets/${month}/${f.id}`, { limit: 10000, rollover: false }));
    const d = `${month}-01`;
    await H.exp(a.id, f.id, 5000, d); const t2 = await H.exp(a.id, f.id, 3500, d);
    await H.exp(a.id, f.id, 2000, d);
    expect((await H.c('DELETE', `/transactions/${t2.id}`)).status).toBe(204); await H.exp(a.id, f.id, 3500, d);
    const m = await member(H, 'viewer'); expect((await H.c('DELETE', `/members/${m.id}`)).status).toBe(204);
    await upgrade(H.u.token, H.H, 'family');
    const got = await until(() => okDeliveries(s.name), l => l.length >= 5, 6000); await sleep(500);
    const all = await okDeliveries(s.name);
    expect(all.map(b => [b.type, b.data.threshold ?? b.data.userId ?? b.data.to])).toEqual([
      ['budget.threshold', 80], ['budget.threshold', 100], ['member.added', m.id], ['member.removed', m.id], ['billing.plan_changed', 'family']]);
    expect(all[0].data).toMatchObject({ budgetId: `${month}:${f.id}`, month, categoryId: f.id, spent: 8500, available: 10000 });
    expect(all[4].data).toEqual({ from: 'plus', to: 'family' });
    void got;
  });
});

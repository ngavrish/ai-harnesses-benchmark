import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  process.env.PAYBILL_WEBHOOK_SECRET = 'whsec_test';
  api = await startApi();
});

async function makeFamily(hid: string): Promise<void> {
  const body = JSON.stringify({
    id: `ev_${hid}`,
    type: 'subscription.created',
    data: { subscription: { id: `sub_${hid}`, reference: hid, plan: 'family', status: 'active', version: 1, currentPeriodEnd: '2099-01-01T00:00:00Z' } },
  });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_test').update(`${t}.`).update(body).digest('hex');
  const r = await api.call('POST', '/api/billing/webhook', body, undefined, { 'Content-Type': 'application/json', 'Paybill-Signature': `t=${t},v1=${sig}` });
  if (r.status !== 200) throw new Error('webhook failed');
}
afterAll(async () => {
  await api.close();
});

async function setup() {
  const u = await api.user();
  const hid = await api.household(u.token, 'USD');
  const H = `/api/households/${hid}`;
  const call = (m: string, p: string, b?: unknown, tok = u.token) => api.call(m, H + p, b, tok);
  return { u, hid, H, call };
}

describe('payables', () => {
  it('vendors with IBAN validation', async () => {
    const { call } = await setup();
    const cat = (await call('POST', '/categories', { name: 'Services', kind: 'expense' })).body;
    const inc = (await call('POST', '/categories', { name: 'Salary', kind: 'income' })).body;
    const v = await call('POST', '/vendors', { name: 'Acme', country: 'DE', iban: 'de89 3704 0044 0532 0130 00', defaultCategoryId: cat.id });
    expect(v.status).toBe(201);
    expect(v.body).toMatchObject({ iban: 'DE89370400440532013000', country: 'DE', defaultCategoryId: cat.id });
    expect((await call('POST', '/vendors', { name: 'B', country: 'DE', iban: 'DE89370400440532013001' })).status).toBe(400);
    expect((await call('POST', '/vendors', { name: 'B', country: 'de' })).status).toBe(400);
    expect((await call('POST', '/vendors', { name: 'B', country: 'GB', defaultCategoryId: inc.id })).status).toBe(400);
    expect((await call('POST', '/vendors', { name: 'B', country: 'GB', defaultCategoryId: 'nope' })).status).toBe(404);
    expect((await call('POST', '/vendors', { name: 'ACME', country: 'GB' })).body.error.code).toBe('DUPLICATE_NAME');
    const g = await call('POST', '/vendors', { name: 'brit', country: 'GB', iban: 'GB82WEST12345698765432' });
    expect(g.body.iban).toBe('GB82WEST12345698765432');
    expect((await call('GET', '/vendors')).body.map((x: any) => x.name)).toEqual(['Acme', 'brit']);
  });

  it('approval workflow and payment', async () => {
    const { call, H, u, hid } = await setup();
    await makeFamily(hid);
    const e1 = await api.user();
    const e2 = await api.user();
    await call('POST', '/members', { email: e1.email, role: 'editor' });
    await call('POST', '/members', { email: e2.email, role: 'editor' });
    const acc = (await call('POST', '/accounts', { name: 'Ops', currency: 'USD', openingBalance: 1000000 })).body;
    const cat = (await call('POST', '/categories', { name: 'Services', kind: 'expense' })).body;
    const v = (await call('POST', '/vendors', { name: 'Acme', country: 'DE', defaultCategoryId: cat.id })).body;
    const nocat = (await call('POST', '/vendors', { name: 'NoCat', country: 'DE' })).body;
    expect((await call('PUT', '/approval-policy', { rules: [{ minAmount: 1, approvals: 1 }, { minAmount: 1, approvals: 2 }] })).status).toBe(400);
    expect((await call('PUT', '/approval-policy', { rules: [{ minAmount: 1, approvals: 6 }] })).status).toBe(400);
    expect((await call('PUT', '/approval-policy', { rules: [] }, e1.token)).status).toBe(403);
    expect((await call('GET', '/approval-policy')).body).toEqual({ rules: [] });
    const pol = await call('PUT', '/approval-policy', { rules: [{ minAmount: 100000, approvals: 2 }, { minAmount: 1000, approvals: 1 }] });
    expect(pol.body).toEqual({ rules: [{ minAmount: 1000, approvals: 1 }, { minAmount: 100000, approvals: 2 }] });

    const bill = { vendorId: v.id, accountId: acc.id, number: 'INV-1', issueDate: '2026-01-01', dueDate: '2026-01-31', amount: 150000 };
    expect((await call('POST', '/bills', { ...bill, vendorId: nocat.id })).status).toBe(400);
    expect((await call('POST', '/bills', { ...bill, dueDate: '2025-12-31' })).status).toBe(400);
    const b = await call('POST', '/bills', bill);
    expect(b.status).toBe(201);
    expect(b.body).toMatchObject({
      categoryId: cat.id, entityId: null, status: 'draft', requiredApprovals: 0, approvals: [], submittedBy: null,
      createdBy: u.id, transactionId: null, rejectReason: null, version: 1,
    });
    expect((await call('POST', '/bills', { ...bill, status: 'paid' })).body.error.code).toBe('DUPLICATE');
    const id = b.body.id;
    expect((await call('POST', `/bills/${id}/approve`)).body.error.code).toBe('INVALID_STATE');
    const sub = await call('POST', `/bills/${id}/submit`);
    expect(sub.body).toMatchObject({ status: 'pending', requiredApprovals: 2, submittedBy: u.id, version: 2 });
    expect((await call('PATCH', `/bills/${id}`, { amount: 1 })).body.error.code).toBe('BILL_LOCKED');
    expect((await call('DELETE', `/bills/${id}`)).status).toBe(409);
    expect((await call('POST', `/bills/${id}/approve`)).body.error.code).toBe('SELF_APPROVAL');
    const a1 = await call('POST', `/bills/${id}/approve`, {}, e1.token);
    expect(a1.body).toMatchObject({ status: 'pending', version: 3 });
    expect(a1.body.approvals[0].userId).toBe(e1.id);
    expect((await call('POST', `/bills/${id}/approve`, {}, e1.token)).body.error.code).toBe('ALREADY_APPROVED');
    const a2 = await call('POST', `/bills/${id}/approve`, {}, e2.token);
    expect(a2.body.status).toBe('approved');
    expect(a2.body.approvals.map((x: any) => x.userId)).toEqual([e1.id, e2.id]);
    // policy changes do not affect submitted bills
    await call('PUT', '/approval-policy', { rules: [] });
    expect((await call('POST', `/bills/${id}/pay`, { date: 'x' })).status).toBe(400);
    const paid = await call('POST', `/bills/${id}/pay`, { date: '2026-02-01' });
    expect(paid.body.status).toBe('paid');
    const tx = (await call('GET', `/transactions/${paid.body.transactionId}`)).body;
    expect(tx).toMatchObject({ type: 'expense', date: '2026-02-01', accountId: acc.id, amount: 150000, splits: [{ categoryId: cat.id, amount: 150000 }], payee: 'Acme', note: 'Bill INV-1' });
    expect((await call('DELETE', `/transactions/${tx.id}`)).body.error.code).toBe('IN_USE');
    expect((await call('PATCH', `/transactions/${tx.id}`, { amount: 1, splits: [{ categoryId: cat.id, amount: 1 }] })).body.error.code).toBe('IN_USE');
    expect((await call('PATCH', `/transactions/${tx.id}`, { note: 'ok' })).status).toBe(200);
    expect((await call('POST', `/bills/${id}/cancel`)).body.error.code).toBe('INVALID_STATE');

    // zero required approvals → approved immediately; reject/cancel paths
    const small = (await call('POST', '/bills', { ...bill, number: 'INV-2', amount: 10, issueDate: '2020-06-01', dueDate: '2020-06-01' })).body;
    expect((await call('POST', `/bills/${small.id}/submit`)).body).toMatchObject({ status: 'approved', requiredApprovals: 0 });
    await call('PUT', '/approval-policy', { rules: [{ minAmount: 0, approvals: 1 }] });
    const r = (await call('POST', '/bills', { ...bill, number: 'INV-3', dueDate: '2020-01-01', issueDate: '2020-01-01' }, e1.token)).body;
    await call('POST', `/bills/${r.id}/submit`, {}, e1.token);
    expect((await call('POST', `/bills/${r.id}/reject`, { reason: 'no' }, e1.token)).body.error.code).toBe('SELF_APPROVAL');
    expect((await call('POST', `/bills/${r.id}/reject`, { reason: '' }, e2.token)).status).toBe(400);
    const overdue = (await call('GET', '/bills?overdue=true')).body;
    expect(overdue.map((x: any) => x.id)).toEqual([r.id, small.id]);
    const rj = await call('POST', `/bills/${r.id}/reject`, { reason: 'wrong amount' }, e2.token);
    expect(rj.body).toMatchObject({ status: 'rejected', rejectReason: 'wrong amount' });
    expect((await call('DELETE', `/bills/${r.id}`)).status).toBe(204);
    expect((await call('POST', `/bills/${small.id}/cancel`)).body.status).toBe('canceled');
    expect((await call('GET', '/bills?status=paid')).body.map((x: any) => x.id)).toEqual([id]);
    expect((await call('DELETE', `/vendors/${v.id}`)).body.error.code).toBe('IN_USE');
    void H;
  });

  it('submit needs a rate for foreign-currency accounts; pay errors keep the bill', async () => {
    const { call } = await setup();
    const acc = (await call('POST', '/accounts', { name: 'EUR', currency: 'EUR' })).body;
    const cat = (await call('POST', '/categories', { name: 'S', kind: 'expense' })).body;
    const v = (await call('POST', '/vendors', { name: 'V', country: 'FR' })).body;
    const b = (await call('POST', '/bills', { vendorId: v.id, accountId: acc.id, number: '1', issueDate: '2026-01-05', dueDate: '2026-01-05', amount: 100, categoryId: cat.id })).body;
    const s = await call('POST', `/bills/${b.id}/submit`);
    expect(s.status).toBe(422);
    expect(s.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-01-05' });
    await call('PUT', '/rates/EUR/2026-01-01', { rate: '1.1' });
    expect((await call('POST', `/bills/${b.id}/submit`)).body.status).toBe('approved');
    await call('PUT', '/period', { closedThrough: '2026-01' });
    const p = await call('POST', `/bills/${b.id}/pay`, { date: '2026-01-10' });
    expect(p.body.error.code).toBe('PERIOD_CLOSED');
    expect((await call('GET', `/bills/${b.id}`)).body).toMatchObject({ status: 'approved', transactionId: null });
  });
});

describe('calendar', () => {
  it('validation and DST conversion', async () => {
    const { call } = await setup();
    const ev = (b: any) => call('POST', '/events', { title: 'T', kind: 'meeting', timezone: 'Europe/Paris', ...b });
    expect((await ev({ start: '2026-03-29T24:00' })).status).toBe(400);
    expect((await ev({ start: '2026-02-30T10:00' })).status).toBe(400);
    expect((await ev({ start: '2026-03-29T10:00', timezone: 'Mars/Base' })).status).toBe(400);
    expect((await ev({ start: '2026-03-29T10:00', kind: 'deadline', durationMinutes: 5 })).status).toBe(400);
    expect((await ev({ start: '2026-03-29T10:00', recurrence: { freq: 'weekly', interval: 1, until: '2026-05-01', count: 2 } })).status).toBe(400);
    expect((await ev({ start: '2026-03-29T10:00', recurrence: { freq: 'weekly', interval: 13 } })).status).toBe(400);
    expect((await ev({ start: '2026-03-29T10:00', reminders: [5, 5] })).status).toBe(400);
    expect((await ev({ start: '2026-03-29T10:00', entityId: 'nope' })).status).toBe(404);
    const gap = await ev({ start: '2026-03-29T02:30', durationMinutes: 30, reminders: [10, 60, 0] });
    expect(gap.status).toBe(201);
    expect(gap.body).toMatchObject({ reminders: [60, 10, 0], completed: [], recurrence: null, entityId: null });
    const overlap = await ev({ start: '2026-10-25T02:30' });
    const feed = (await call('GET', '/calendar?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z')).body;
    expect(feed).toEqual([
      { source: 'event', id: gap.body.id, title: 'T', kind: 'meeting', occurrence: 0, localStart: '2026-03-29T02:30', timezone: 'Europe/Paris', startUtc: '2026-03-29T01:30:00.000Z', endUtc: '2026-03-29T02:00:00.000Z', done: false },
      { source: 'event', id: overlap.body.id, title: 'T', kind: 'meeting', occurrence: 0, localStart: '2026-10-25T02:30', timezone: 'Europe/Paris', startUtc: '2026-10-25T00:30:00.000Z', endUtc: '2026-10-25T00:30:00.000Z', done: false },
    ]);
    expect((await call('GET', '/calendar?from=2026-01-01T00:00:00Z&to=2027-01-03T00:00:00Z')).status).toBe(400);
    expect((await call('GET', '/calendar?from=2026-01-02T00:00:00Z&to=2026-01-01T00:00:00Z')).status).toBe(400);
    const rem = (await call('GET', '/reminders?from=2026-03-29T00:00:00Z&to=2026-03-30T00:00:00Z')).body;
    expect(rem).toEqual([
      { eventId: gap.body.id, occurrence: 0, minutesBefore: 60, fireAt: '2026-03-29T00:30:00.000Z' },
      { eventId: gap.body.id, occurrence: 0, minutesBefore: 10, fireAt: '2026-03-29T01:20:00.000Z' },
      { eventId: gap.body.id, occurrence: 0, minutesBefore: 0, fireAt: '2026-03-29T01:30:00.000Z' },
    ]);
  });

  it('recurrences, complete/reopen, bills in feed', async () => {
    const { call } = await setup();
    const w = (await call('POST', '/events', { title: 'W', kind: 'task', start: '2026-03-22T10:00', timezone: 'Europe/Paris', recurrence: { freq: 'weekly', interval: 1, count: 3 }, reminders: [30] })).body;
    const m = (await call('POST', '/events', { title: 'M', kind: 'deadline', start: '2026-01-31T09:00', timezone: 'UTC', recurrence: { freq: 'monthly', interval: 1, until: '2026-04-30' } })).body;
    const y = (await call('POST', '/events', { title: 'Y', kind: 'deadline', start: '2028-02-29T12:00', timezone: 'UTC', recurrence: { freq: 'yearly', interval: 1, count: null, until: null } })).body;
    const feed = (await call('GET', '/calendar?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z')).body;
    expect(feed.filter((f: any) => f.id === w.id).map((f: any) => f.startUtc)).toEqual(['2026-03-22T09:00:00.000Z', '2026-03-29T08:00:00.000Z', '2026-04-05T08:00:00.000Z']);
    expect(feed.filter((f: any) => f.id === m.id).map((f: any) => f.localStart)).toEqual(['2026-01-31T09:00', '2026-02-28T09:00', '2026-03-31T09:00', '2026-04-30T09:00']);
    const yf = (await call('GET', '/calendar?from=2028-01-01T00:00:00Z&to=2028-12-31T00:00:00Z')).body;
    expect(yf.map((f: any) => f.localStart)).toEqual(['2028-02-29T12:00']);
    const yf2 = (await call('GET', '/calendar?from=2029-01-01T00:00:00Z&to=2029-12-31T00:00:00Z')).body;
    expect(yf2.map((f: any) => [f.localStart, f.occurrence])).toEqual([['2029-02-28T12:00', 1]]);
    void y;

    expect((await call('POST', `/events/${w.id}/complete`, { occurrence: 3 })).status).toBe(400);
    const c1 = await call('POST', `/events/${w.id}/complete`, { occurrence: 1 });
    expect(c1.body).toMatchObject({ completed: [1], version: 2 });
    const c2 = await call('POST', `/events/${w.id}/complete`, { occurrence: 1 });
    expect(c2.body.version).toBe(2);
    await call('POST', `/events/${w.id}/complete`, { occurrence: 0 });
    expect((await call('GET', `/events/${w.id}`)).body.completed).toEqual([0, 1]);
    const rem = (await call('GET', '/reminders?from=2026-03-01T00:00:00Z&to=2026-05-01T00:00:00Z')).body;
    expect(rem).toEqual([{ eventId: w.id, occurrence: 2, minutesBefore: 30, fireAt: '2026-04-05T07:30:00.000Z' }]);
    const ro = await call('POST', `/events/${w.id}/reopen`, { occurrence: 0 });
    expect(ro.body).toMatchObject({ completed: [1], version: 4 });
    const f2 = (await call('GET', '/calendar?from=2026-03-01T00:00:00Z&to=2026-05-01T00:00:00Z')).body;
    expect(f2.filter((f: any) => f.id === w.id).map((f: any) => f.done)).toEqual([false, true, false]);

    // bills
    const acc = (await call('POST', '/accounts', { name: 'A', currency: 'USD' })).body;
    const cat = (await call('POST', '/categories', { name: 'S', kind: 'expense' })).body;
    const v = (await call('POST', '/vendors', { name: 'V', country: 'FR' })).body;
    const b = (await call('POST', '/bills', { vendorId: v.id, accountId: acc.id, number: 'N7', issueDate: '2026-01-05', dueDate: '2026-01-31', amount: 100, categoryId: cat.id })).body;
    const f3 = (await call('GET', '/calendar?from=2026-01-31T00:00:00Z&to=2026-02-01T00:00:00Z')).body;
    expect(f3.map((f: any) => f.source)).toEqual(['event']);
    await call('POST', `/bills/${b.id}/submit`);
    const f4 = (await call('GET', '/calendar?from=2026-01-31T00:00:00Z&to=2026-02-01T00:00:00Z')).body;
    expect(f4).toEqual([
      { source: 'event', id: m.id, title: 'M', kind: 'deadline', occurrence: 0, localStart: '2026-01-31T09:00', timezone: 'UTC', startUtc: '2026-01-31T09:00:00.000Z', endUtc: '2026-01-31T09:00:00.000Z', done: false },
      { source: 'bill', id: b.id, title: 'Bill N7', kind: 'deadline', occurrence: 0, localStart: '2026-01-31T09:00', timezone: 'UTC', startUtc: '2026-01-31T09:00:00.000Z', endUtc: '2026-01-31T09:00:00.000Z', done: false },
    ]);
    // entity referenced by an event cannot be deleted
    const ent = (await call('POST', '/entities', { name: 'E', type: 'llc' })).body;
    await call('POST', '/events', { title: 'E', kind: 'task', start: '2026-01-01T10:00', timezone: 'UTC', entityId: ent.id });
    expect((await call('DELETE', `/entities/${ent.id}`)).body.error.code).toBe('IN_USE');
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '100000' });
});
afterAll(async () => {
  await ts.close();
});
const L = (account: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => ({ account, debit, credit, ...extra });

describe('T6 integration: sync, audit, changes, snapshot, backup, periods', () => {
  it('bill via sync ignores server fields; actions audited as rest; changes', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-02-10T12:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    const cat = await h.cat('S');
    const acc = await h.acc('A', 'EUR');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    const sync = await ts.api('POST', `${h.H}/sync`, {
      clientId: 'c1',
      ops: [{ opId: 'o1', entity: 'bill', action: 'create', id: '6b1f3c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', baseVersion: 0, data: { vendorId: v.id, accountId: acc.id, entityId: null, number: 'S1', issueDate: '2026-01-01', dueDate: '2026-01-05', amount: 10, status: 'approved', requiredApprovals: 4, transactionId: 'x' } }],
    }, h.token);
    expect(sync.body.results[0], JSON.stringify(sync.body)).toMatchObject({ status: 'applied' });
    expect(sync.body.results[0].entity).toMatchObject({ status: 'draft', requiredApprovals: 0, transactionId: null, createdBy: h.user.id, categoryId: cat.id });
    const id = sync.body.results[0].entity.id;
    // sync update cannot change status; locked after submit
    await ts.api('POST', `${h.H}/bills/${id}/submit`, {}, h.token);
    const s2 = await ts.api('POST', `${h.H}/sync`, { clientId: 'c1', ops: [{ opId: 'o2', entity: 'bill', action: 'update', id, baseVersion: 2, data: { amount: 99 } }] }, h.token);
    expect(s2.body.results[0].status).toBe('rejected');
    expect(s2.body.results[0].code).toBe('BILL_LOCKED');
    const audit = await ts.api('GET', `${h.H}/audit?limit=1000`, undefined, h.token);
    const last = audit.body.entries.filter((e: any) => e.entity === 'bill').pop();
    expect(last).toMatchObject({ source: 'rest', action: 'update', id });
    expect(last.after.status).toBe('approved');
    const ch = await ts.api('GET', `${h.H}/changes?since=0`, undefined, h.token);
    expect(JSON.stringify(ch.body)).toContain(id);
  });

  it('snapshot contains vendors/bills/events', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const cat = await h.cat('S');
    await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token);
    const e = await ts.api('POST', `${h.H}/events`, { title: 'E', kind: 'task', start: '2026-01-01T10:00', timezone: 'UTC' }, h.token);
    expect(e.status).toBe(201);
    const ch = await ts.api('GET', `${h.H}/changes?since=0`, undefined, h.token);
    const seq = ch.body.cursor ?? ch.body.seq ?? ch.body.changes?.at(-1)?.seq;
    const snap = await ts.api('GET', `${h.H}/snapshot?seq=${seq}`, undefined, h.token);
    expect(snap.status).toBe(200);
    expect(snap.body.vendors?.map((x: any) => x.name)).toEqual(['V']);
    expect(snap.body.events?.map((x: any) => x.title)).toEqual(['E']);
    expect(snap.body.bills).toEqual([]);
  });

  it('pay into closed period → error, bill unchanged', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-02-10T12:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    const cat = await h.cat('S');
    const acc = await h.acc('A', 'EUR');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    const b = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: null, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-05', amount: 10 }, h.token)).body;
    await ts.api('POST', `${h.H}/bills/${b.id}/submit`, {}, h.token);
    expect((await ts.api('PUT', `${h.H}/period`, { closedThrough: '2026-01' }, h.token)).status).toBe(200);
    const p = await ts.api('POST', `${h.H}/bills/${b.id}/pay`, { date: '2026-01-15' }, h.token);
    expect(p.status).toBeGreaterThanOrEqual(400);
    const after = (await ts.api('GET', `${h.H}/bills/${b.id}`, undefined, h.token)).body;
    expect(after).toMatchObject({ status: 'approved', transactionId: null, version: 2 });
    const ok = await ts.api('POST', `${h.H}/bills/${b.id}/pay`, { date: '2026-02-01' }, h.token);
    expect(ok.body.status).toBe('paid');
  });

  it('backup/restore carries vendors, bills, events, books, entries (numbers + validDate); not documents', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
    const h = await setupHousehold(ts, 'RUB');
    setFamilyPlan(ts, h.hid);
    const cat = await h.cat('S');
    const acc = await h.acc('A', 'RUB');
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'OOO', type: 'llc' }, h.token)).body;
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'RU', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: ent.id, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-05', amount: 10 }, h.token);
    await ts.api('POST', `${h.H}/events`, { title: 'E', kind: 'task', start: '2026-01-01T10:00', timezone: 'UTC', entityId: ent.id }, h.token);
    await ts.api('PUT', `${h.H}/entities/${ent.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token);
    await ts.api('POST', `${h.H}/entities/${ent.id}/entries`, { date: '2026-02-01', journal: 'OD', label: 'x', pieceRef: 'p', lines: [L('51', 5, 0), L('80', 0, 5)] }, h.token);
    await ts.api('POST', `${h.H}/documents`, { name: 'd', mime: 'text/plain', content: Buffer.from('x').toString('base64') }, h.token);
    const bk = await ts.api('GET', `${h.H}/backup`, undefined, h.token);
    expect(bk.status).toBe(200);
    expect(bk.body.books).toEqual([expect.objectContaining({ entityId: ent.id, framework: 'ru', currency: 'RUB' })]);
    expect(bk.body.entries).toHaveLength(1);
    expect(bk.body.vendors).toHaveLength(1);
    expect(bk.body.bills).toHaveLength(1);
    expect(bk.body.events).toHaveLength(1);
    expect(bk.body.documents).toBeUndefined();
    await ts.api('PUT', '/api/__test/clock', { now: '2026-07-01T12:00:00Z' });
    const lg = await ts.api('POST', '/api/auth/login', { email: h.user.email, password: 'password123' });
    const tok = lg.body.token ?? h.token;
    const rs = await ts.api('POST', '/api/households/restore', bk.body, tok);
    expect(rs.status).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const entsR = await ts.api('GET', `${H2}/entities`, undefined, tok);
    const ents = entsR.body;
    expect(ents, JSON.stringify(entsR.body)).toBeInstanceOf(Array);
    expect(ents).toHaveLength(1);
    const e2 = ents[0].id;
    expect(e2).not.toBe(ent.id);
    const entries = (await ts.api('GET', `${H2}/entities/${e2}/entries`, undefined, tok)).body;
    expect(entries).toEqual([expect.objectContaining({ entityId: e2, number: 1, validDate: '2026-06-15', date: '2026-02-01' })]);
    const bills = (await ts.api('GET', `${H2}/bills`, undefined, tok)).body;
    expect(bills[0].entityId).toBe(e2);
    expect((await ts.api('GET', `${H2}/documents`, undefined, tok)).body).toEqual([]);
  });
});

describe('T6 misc server-only fields and DST in other zones', () => {
  it('event completed is server-only (POST/PATCH/sync); NY DST', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const e = await ts.api('POST', `${h.H}/events`, { title: 'E', kind: 'task', start: '2026-03-08T02:30', timezone: 'America/New_York', completed: [0], recurrence: { freq: 'weekly', interval: 1, until: null, count: 2 } }, h.token);
    expect(e.status).toBe(201);
    expect(e.body.completed).toEqual([]);
    const p = await ts.api('PATCH', `${h.H}/events/${e.body.id}`, { completed: [1], title: 'E2' }, h.token);
    expect(p.body).toMatchObject({ completed: [], title: 'E2' });
    const s = await ts.api('POST', `${h.H}/sync`, { clientId: 'c', ops: [{ opId: '1', entity: 'event', action: 'create', id: '0b1f3c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', baseVersion: 0, data: { title: 'S', kind: 'task', start: '2026-11-01T01:30', timezone: 'America/New_York', completed: [0] } }] }, h.token);
    expect(s.body.results[0].entity.completed).toEqual([]);
    const f = await ts.api('GET', `${h.H}/calendar?from=2026-03-01T00:00:00Z&to=2026-12-01T00:00:00Z`, undefined, h.token);
    expect(f.body.map((x: any) => [x.title, x.localStart, x.startUtc])).toEqual([
      ['E2', '2026-03-08T02:30', '2026-03-08T07:30:00.000Z'],
      ['E2', '2026-03-15T02:30', '2026-03-15T06:30:00.000Z'],
      ['S', '2026-11-01T01:30', '2026-11-01T05:30:00.000Z'],
    ]);
  });
});

describe('T6 boundary validations', () => {
  it('payables/calendar/documents/legal boundaries', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-03-02T08:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    const cat = await h.cat('S');
    const acc = await h.acc('A', 'EUR');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    const v2 = (await ts.api('POST', `${h.H}/vendors`, { name: 'W', country: 'FR', iban: null }, h.token)).body;
    expect((await ts.api('PATCH', `${h.H}/vendors/${v2.id}`, { name: 'v' }, h.token)).body.error.code).toBe('DUPLICATE_NAME');
    expect((await ts.api('PATCH', `${h.H}/vendors/${v2.id}`, { iban: 'GB82 WEST 1234 5698 7654 32' }, h.token)).body.iban).toBe('GB82WEST12345698765432');
    const bill = (b: Record<string, unknown>) => ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: null, number: 'N', issueDate: '2026-01-01', dueDate: '2026-01-01', amount: 1, ...b }, h.token);
    expect((await bill({ amount: 0 })).status).toBe(400);
    expect((await bill({ number: 'x'.repeat(51) })).status).toBe(400);
    expect((await bill({ number: '' })).status).toBe(400);
    expect((await bill({ vendorId: '6b1f3c2e-1a2b-4c3d-8e9f-0a1b2c3d4e5f' })).status).toBe(404);
    const b1 = await bill({ number: 'x'.repeat(50) });
    expect(b1.status).toBe(201);
    expect((await bill({ number: 'x'.repeat(50), vendorId: v2.id, categoryId: cat.id })).status).toBe(201); // other vendor ok
    expect((await ts.api('PATCH', `${h.H}/bills/${b1.body.id}`, { status: 'approved', amount: 7 }, h.token)).body).toMatchObject({ status: 'draft', amount: 7, version: 2 });
    for (const rules of [[{ minAmount: -1, approvals: 1 }], [{ minAmount: 0, approvals: 0 }], 'x', [{ minAmount: 1.5, approvals: 1 }]]) {
      expect((await ts.api('PUT', `${h.H}/approval-policy`, { rules }, h.token)).status).toBe(400);
    }
    const ev = (b: Record<string, unknown>) => ts.api('POST', `${h.H}/events`, { title: 'T', kind: 'meeting', start: '2026-03-03T10:00', timezone: 'UTC', ...b }, h.token);
    expect((await ev({ title: '' })).status).toBe(400);
    expect((await ev({ title: 'x'.repeat(201) })).status).toBe(400);
    expect((await ev({ kind: 'call' })).status).toBe(400);
    expect((await ev({ start: '2026-03-03 10:00' })).status).toBe(400);
    expect((await ev({ recurrence: { freq: 'monthly', interval: 1, until: null, count: 501 } })).status).toBe(400);
    expect((await ev({ reminders: [0, 43200, 5, 6, 7] })).body.reminders).toEqual([43200, 7, 6, 5, 0]);
    expect((await ts.api('GET', `${h.H}/calendar?from=2026-01-01T00:00:00Z&to=2027-01-02T00:00:00Z`, undefined, h.token)).status).toBe(200); // 366 days
    const D = `${h.H}/documents`;
    const d1 = (await ts.api('POST', D, { name: 'a', folder: '/x', mime: 'text/plain', content: 'YQ==' }, h.token)).body;
    await ts.api('POST', D, { name: 'A', folder: '/y', mime: 'text/plain', content: 'YQ==' }, h.token);
    expect((await ts.api('PATCH', `${D}/${d1.id}`, { folder: '/y' }, h.token)).body.error.code).toBe('DUPLICATE_NAME');
    expect((await ts.api('POST', D, { name: 'b', folder: '/' + 'x'.repeat(51), mime: 'text/plain', content: 'YQ==' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', D, { name: 'c\u0001', mime: 'text/plain', content: 'YQ==' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', D, { name: 'x'.repeat(201), mime: 'text/plain', content: 'YQ==' }, h.token)).status).toBe(400);
    expect((await ts.api('GET', `${h.H}/legal/lawyers/paris-1/slots?date=2026-02-30`, undefined, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/legal/consultations`, { question: 'x'.repeat(2001), jurisdiction: 'ru' }, h.token)).status).toBe(400);
    const late = await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-03-04T16:30:00Z', durationMinutes: 30, consultationId: null }, h.token);
    expect(late.status).toBe(201); // 17:30–18:00 local
    expect((await ts.api('POST', `${h.H}/legal/bookings`, { lawyerId: 'paris-1', start: '2026-03-04T17:00:00Z', durationMinutes: 30, consultationId: null }, h.token)).body.error.code).toBe('OUTSIDE_HOURS');
    expect((await ts.api('POST', `${h.H}/tax/fr/ir`, { year: 2025, income: 1 }, h.token)).status).toBe(400);
  });
});

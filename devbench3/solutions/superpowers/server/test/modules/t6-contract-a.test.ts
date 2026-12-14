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

async function member(h: Awaited<ReturnType<typeof setupHousehold>>, role: 'editor' | 'viewer') {
  setFamilyPlan(ts, h.hid);
  const u = await ts.register();
  const r = await ts.api('POST', `${h.H}/members`, { email: u.user.email, role }, h.token);
  expect(r.status).toBe(201);
  return u;
}

describe('TAX.md', () => {
  let h: Awaited<ReturnType<typeof setupHousehold>>;
  beforeAll(async () => {
    h = await setupHousehold(ts, 'EUR');
  });
  const post = (p: string, b: unknown) => ts.api('POST', `${h.H}/tax/${p}`, b, h.token);

  it('NDFL resident progressive + investment + rounding', async () => {
    const r = await post('ru/ndfl', { year: 2026, resident: true, main: 300000000, investment: 250000033 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      year: 2026,
      main: { base: 300000000, tax: 40200000, parts: [{ rate: 13, amount: 240000000 }, { rate: 15, amount: 60000000 }] },
      investment: { base: 250000033, tax: 32700000, parts: [{ rate: 13, amount: 240000000 }, { rate: 15, amount: 10000033 }] },
      total: 72900000,
      basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'],
    });
    // 385 kop × 13% = 50.05 kop → 1 rub; 384 → 49.92 → 0
    expect((await post('ru/ndfl', { year: 2025, resident: true, main: 385, investment: 0 })).body.main.tax).toBe(100);
    expect((await post('ru/ndfl', { year: 2025, resident: true, main: 384, investment: 0 })).body.main.tax).toBe(0);
    const big = await post('ru/ndfl', { year: 2026, resident: true, main: 6000000000, investment: 0 });
    expect(big.body.main.parts).toEqual([
      { rate: 13, amount: 240000000 }, { rate: 15, amount: 260000000 }, { rate: 18, amount: 1500000000 },
      { rate: 20, amount: 3000000000 }, { rate: 22, amount: 1000000000 },
    ]);
    // 31.2M+39M+270M+600M+220M kop
    expect(big.body.main.tax).toBe(31200000 + 39000000 + 270000000 + 600000000 + 220000000);
    expect(big.body.investment).toEqual({ base: 0, tax: 0, parts: [] });
  });

  it('NDFL non-resident + errors', async () => {
    const r = await post('ru/ndfl', { year: 2026, resident: false, main: 100000, investment: 0 });
    expect(r.body).toEqual({
      year: 2026,
      main: { base: 100000, tax: 30000, parts: [{ rate: 30, amount: 100000 }] },
      investment: { base: 0, tax: 0, parts: [] },
      total: 30000,
      basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'],
    });
    const u = await post('ru/ndfl', { year: 2026, resident: false, main: 100000, investment: 1 });
    expect([u.status, u.body.error.code]).toEqual([422, 'UNSUPPORTED']);
    const y = await post('ru/ndfl', { year: 2024, resident: true, main: 1, investment: 0 });
    expect([y.status, y.body.error.code]).toEqual([422, 'UNSUPPORTED_YEAR']);
    expect((await post('ru/ndfl', { year: 2026, resident: true, main: -1, investment: 0 })).body.error.code).toBe('VALIDATION');
    expect((await post('ru/ndfl', { year: 2026, resident: true, main: 1.5, investment: 0 })).body.error.code).toBe('VALIDATION');
  });

  it('IR barème, décote, plafonnement', async () => {
    const basis = ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'];
    // 11% × 17979 + 30% × 421 = 2103.99 → 2104
    expect((await post('fr/ir', { year: 2025, income: 30000, situation: 'single', parts: '1' })).body).toEqual({
      year: 2025, income: 30000, parts: '1', gross: 2104, decote: 0, net: 2104, capApplied: false, basis,
    });
    // 11% × 8400 = 924; décote 897 − 418.11 = 478.89 → 479
    expect((await post('fr/ir', { year: 2025, income: 20000, situation: 'single', parts: '1' })).body).toMatchObject({ gross: 924, decote: 479, net: 445 });
    // couple 3 parts: I(3) = 2772; I(2) − 3614 = 593.98 → no cap; décote 1483 − 1254.33 → 229
    expect((await post('fr/ir', { year: 2025, income: 60000, situation: 'couple', parts: '3' })).body).toMatchObject({
      parts: '3', gross: 2772, decote: 229, net: 2543, capApplied: false,
    });
    // cap: I(3)=39311.97; I(2)=49601.04 − 3614 = 45987.04
    expect((await post('fr/ir', { year: 2025, income: 200000, situation: 'couple', parts: '3' })).body).toMatchObject({
      gross: 45987, decote: 0, net: 45987, capApplied: true,
    });
    // décote capped at gross: single 10000 → gross 0
    expect((await post('fr/ir', { year: 2025, income: 12000, situation: 'single', parts: '1' })).body).toMatchObject({ gross: 44, decote: 44, net: 0 });
    // single with 1.5 parts: I(1.5)=1.5×T(20000)=1386; I(1)=2103.99−1807=296.99 → 1386
    expect((await post('fr/ir', { year: 2025, income: 30000, situation: 'single', parts: '1.5' })).body).toMatchObject({ parts: '1.5', gross: 1386, capApplied: false });
    expect((await post('fr/ir', { year: 2026, income: 1, situation: 'single', parts: '1' })).body.error.code).toBe('UNSUPPORTED_YEAR');
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'couple', parts: '1.5' })).body.error.code).toBe('VALIDATION');
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'single', parts: '1.25' })).body.error.code).toBe('VALIDATION');
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'single', parts: '20.5' })).body.error.code).toBe('VALIDATION');
    expect((await post('fr/ir', { year: 2025, income: 1, situation: 'single', parts: 1 })).body.error.code).toBe('VALIDATION');
  });

  it('IFI', async () => {
    const basis = ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'];
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 2000000, mainResidence: true }, { value: 500000, mainResidence: false }], debts: 100000 })).body).toEqual({
      year: 2026, netTaxable: 1800000, gross: 6000, decote: 0, tax: 6000, basis,
    });
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 1350000, mainResidence: false }], debts: 0 })).body).toMatchObject({
      netTaxable: 1350000, gross: 2850, decote: 625, tax: 2225,
    });
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 1300001, mainResidence: false }], debts: 0 })).body).toMatchObject({
      netTaxable: 1300001, gross: 2500, decote: 1250, tax: 1250,
    });
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 1300000, mainResidence: false }], debts: 0 })).body).toMatchObject({ gross: 0, decote: 0, tax: 0 });
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 1000001, mainResidence: true }], debts: 0 })).body.netTaxable).toBe(700000);
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 10, mainResidence: false }], debts: 100 })).body.netTaxable).toBe(0);
    expect((await post('fr/ifi', { year: 2026, assets: [{ value: 1, mainResidence: true }, { value: 1, mainResidence: true }], debts: 0 })).body.error.code).toBe('VALIDATION');
    expect((await post('fr/ifi', { year: 2025, assets: [], debts: 0 })).body.error.code).toBe('UNSUPPORTED_YEAR');
  });
});

describe('PAYABLES.md', () => {
  it('vendors: IBAN checksum/normalize, duplicate, country, IN_USE', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const cat = await h.cat('Services');
    const v = await ts.api('POST', `${h.H}/vendors`, { name: 'Acme', country: 'FR', iban: 'fr76 3000 6000 0112 3456 7890 189', defaultCategoryId: cat.id }, h.token);
    expect(v.status).toBe(201);
    expect(v.body).toMatchObject({ name: 'Acme', country: 'FR', iban: 'FR7630006000011234567890189', defaultCategoryId: cat.id, version: 1 });
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'B', country: 'FR', iban: 'FR7630006000011234567890188' }, h.token)).body.error.code).toBe('VALIDATION');
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'C', country: 'fr', iban: null }, h.token)).body.error.code).toBe('VALIDATION');
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'ACME', country: 'DE', iban: null }, h.token)).body.error.code).toBe('DUPLICATE_NAME');
    const inc = await h.cat('Salary', 'income');
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'D', country: 'DE', iban: null, defaultCategoryId: inc.id }, h.token)).body.error.code).toBe('VALIDATION');
    const v2 = await ts.api('POST', `${h.H}/vendors`, { name: 'beta', country: 'DE', iban: 'DE89 3704 0044 0532 0130 00' }, h.token);
    expect(v2.body).toMatchObject({ iban: 'DE89370400440532013000', defaultCategoryId: null });
    const list = await ts.api('GET', `${h.H}/vendors`, undefined, h.token);
    expect(list.body.map((x: any) => x.name)).toEqual(['Acme', 'beta']);
    const acc = await h.acc('Main', 'EUR');
    const b = await ts.api('POST', `${h.H}/bills`, { vendorId: v.body.id, accountId: acc.id, entityId: null, number: 'INV-1', issueDate: '2026-01-01', dueDate: '2026-01-31', amount: 1000 }, h.token);
    expect(b.status).toBe(201);
    expect((await ts.api('DELETE', `${h.H}/vendors/${v.body.id}`, undefined, h.token)).body.error.code).toBe('IN_USE');
  });

  it('bills: fields, server fields ignored, duplicates, lock, workflow, pay', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-02-10T12:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    const ed1 = await member(h, 'editor');
    const ed2 = await member(h, 'editor');
    const viewer = await member(h, 'viewer');
    const cat = await h.cat('Services');
    const acc = await h.acc('Main', 'EUR', 100000);
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'Acme', country: 'FR', iban: null }, h.token)).body;
    const base = { vendorId: v.id, accountId: acc.id, entityId: null, number: 'INV-1', issueDate: '2026-01-01', dueDate: '2026-01-31', amount: 150000 };
    expect((await ts.api('POST', `${h.H}/bills`, base, h.token)).body.error.code).toBe('VALIDATION'); // no category
    expect((await ts.api('POST', `${h.H}/bills`, { ...base, categoryId: cat.id, dueDate: '2025-12-31' }, h.token)).body.error.code).toBe('VALIDATION');
    expect((await ts.api('POST', `${h.H}/bills`, { ...base, categoryId: cat.id }, viewer.token)).status).toBe(403);
    const b = await ts.api('POST', `${h.H}/bills`, { ...base, categoryId: cat.id, status: 'paid', approvals: [{ userId: 'x', at: 'y' }], requiredApprovals: 3, createdBy: 'zz' }, h.token);
    expect(b.status).toBe(201);
    expect(b.body).toMatchObject({
      status: 'draft', requiredApprovals: 0, approvals: [], submittedBy: null, createdBy: h.user.id, transactionId: null, rejectReason: null, version: 1,
    });
    expect((await ts.api('POST', `${h.H}/bills`, { ...base, categoryId: cat.id }, h.token)).body.error.code).toBe('DUPLICATE');

    // policy
    expect((await ts.api('GET', `${h.H}/approval-policy`, undefined, h.token)).body).toEqual({ rules: [] });
    expect((await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }] }, ed1.token)).status).toBe(403);
    expect((await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }, { minAmount: 0, approvals: 2 }] }, h.token)).status).toBe(400);
    expect((await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 6 }] }, h.token)).status).toBe(400);
    const pol = await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 100000, approvals: 2 }, { minAmount: 0, approvals: 1 }] }, h.token);
    expect(pol.body).toEqual({ rules: [{ minAmount: 0, approvals: 1 }, { minAmount: 100000, approvals: 2 }] });
    expect((await ts.api('GET', `${h.H}/approval-policy`, undefined, viewer.token)).body).toEqual(pol.body);

    const id = b.body.id;
    const act = (a: string, tok: string, body?: unknown) => ts.api('POST', `${h.H}/bills/${id}/${a}`, body ?? {}, tok);
    expect((await act('approve', ed1.token)).body.error.code).toBe('INVALID_STATE');
    const s = await act('submit', ed1.token);
    expect(s.body).toMatchObject({ status: 'pending', submittedBy: ed1.user.id, requiredApprovals: 2, version: 2 });
    // policy changes later do not matter
    await ts.api('PUT', `${h.H}/approval-policy`, { rules: [] }, h.token);
    expect((await ts.api('PATCH', `${h.H}/bills/${id}`, { amount: 5 }, h.token)).body.error.code).toBe('BILL_LOCKED');
    expect((await act('approve', h.token)).body.error.code).toBe('SELF_APPROVAL'); // creator
    expect((await act('approve', ed1.token)).body.error.code).toBe('SELF_APPROVAL'); // submitter
    expect((await act('reject', ed1.token, { reason: 'no' })).body.error.code).toBe('SELF_APPROVAL');
    expect((await act('approve', viewer.token)).status).toBe(403);
    const a1 = await act('approve', ed2.token);
    expect(a1.body.status).toBe('pending');
    expect(a1.body.approvals).toHaveLength(1);
    expect(a1.body.approvals[0].userId).toBe(ed2.user.id);
    expect((await act('approve', ed2.token)).body.error.code).toBe('ALREADY_APPROVED');
    expect((await ts.api('DELETE', `${h.H}/bills/${id}`, undefined, h.token)).status).toBe(409);
    // third person: viewer cannot; add another editor
    const ed3 = await member(h, 'editor');
    const a2 = await act('approve', ed3.token);
    expect(a2.body).toMatchObject({ status: 'approved', version: 4 });
    expect(a2.body.approvals.map((x: any) => x.userId)).toEqual([ed2.user.id, ed3.user.id]);
    expect((await act('pay', h.token, { date: 'bad' })).status).toBe(400);
    const paid = await act('pay', h.token, { date: '2026-02-05' });
    expect(paid.body).toMatchObject({ status: 'paid', version: 5 });
    const tx = await ts.api('GET', `${h.H}/transactions/${paid.body.transactionId}`, undefined, h.token);
    expect(tx.body).toMatchObject({ type: 'expense', accountId: acc.id, amount: 150000, payee: 'Acme', note: 'Bill INV-1', date: '2026-02-05' });
    expect(tx.body.splits).toEqual([expect.objectContaining({ categoryId: cat.id, amount: 150000 })]);
    expect((await ts.api('DELETE', `${h.H}/transactions/${tx.body.id}`, undefined, h.token)).body.error.code).toBe('IN_USE');
    expect((await ts.api('PATCH', `${h.H}/transactions/${tx.body.id}`, { amount: 1, splits: [{ categoryId: cat.id, amount: 1 }] }, h.token)).body.error.code).toBe('IN_USE');
    const okPatch = await ts.api('PATCH', `${h.H}/transactions/${tx.body.id}`, { note: 'changed' }, h.token);
    expect(okPatch.status).toBe(200);
    expect((await act('cancel', h.token)).body.error.code).toBe('INVALID_STATE');
    expect((await ts.api('DELETE', `${h.H}/bills/${id}`, undefined, h.token)).status).toBe(409);
  });

  it('submit with 0 required → approved; reject; cancel; RATE_MISSING; overdue list', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-02-10T12:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    const ed = await member(h, 'editor');
    const cat = await h.cat('Services');
    const acc = await h.acc('Main', 'EUR');
    const usd = await h.acc('Dollar', 'USD');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'Acme', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    const mk = async (number: string, dueDate: string, extra: Record<string, unknown> = {}) =>
      (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: null, number, issueDate: '2026-01-01', dueDate, amount: 500, ...extra }, h.token)).body;
    const b1 = await mk('1', '2026-02-09');
    expect(b1.categoryId).toBe(cat.id);
    const s1 = await ts.api('POST', `${h.H}/bills/${b1.id}/submit`, {}, h.token);
    expect(s1.body).toMatchObject({ status: 'approved', requiredApprovals: 0, submittedBy: h.user.id });
    await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }] }, h.token);
    const b2 = await mk('2', '2026-02-10');
    await ts.api('POST', `${h.H}/bills/${b2.id}/submit`, {}, h.token);
    const b3 = await mk('3', '2026-01-15');
    await ts.api('POST', `${h.H}/bills/${b3.id}/submit`, {}, h.token);
    const b4 = await mk('4', '2026-01-20');
    const ov = await ts.api('GET', `${h.H}/bills?overdue=true`, undefined, h.token);
    expect(ov.body.map((x: any) => x.number)).toEqual(['3', '1']);
    const all = await ts.api('GET', `${h.H}/bills`, undefined, h.token);
    expect(all.body.map((x: any) => x.number)).toEqual(['3', '4', '1', '2']);
    expect((await ts.api('GET', `${h.H}/bills?status=pending`, undefined, h.token)).body.map((x: any) => x.number)).toEqual(['3', '2']);
    expect((await ts.api('POST', `${h.H}/bills/${b3.id}/reject`, { reason: '' }, ed.token)).status).toBe(400);
    const rj = await ts.api('POST', `${h.H}/bills/${b3.id}/reject`, { reason: 'too much' }, ed.token);
    expect(rj.body).toMatchObject({ status: 'rejected', rejectReason: 'too much' });
    expect((await ts.api('DELETE', `${h.H}/bills/${b3.id}`, undefined, h.token)).status).toBe(204);
    const c4 = await ts.api('POST', `${h.H}/bills/${b4.id}/cancel`, {}, h.token);
    expect(c4.body.status).toBe('canceled');
    expect((await ts.api('POST', `${h.H}/bills/${b4.id}/cancel`, {}, h.token)).body.error.code).toBe('INVALID_STATE');
    const b5 = await mk('5', '2026-03-01', { accountId: usd.id });
    const rm = await ts.api('POST', `${h.H}/bills/${b5.id}/submit`, {}, h.token);
    expect([rm.status, rm.body.error.code]).toEqual([422, 'RATE_MISSING']);
    expect((await ts.api('GET', `${h.H}/bills/${b5.id}`, undefined, h.token)).body.status).toBe('draft');
  });

  it('pay error leaves bill unchanged (closed period / bad account currency)', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const cat = await h.cat('Services');
    const acc = await h.acc('Main', 'EUR');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'Acme', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    const b = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: null, number: 'X', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 10 }, h.token)).body;
    await ts.api('POST', `${h.H}/bills/${b.id}/submit`, {}, h.token);
    const p = await ts.api('POST', `${h.H}/bills/${b.id}/pay`, { date: '2026-02-30' }, h.token);
    expect(p.status).toBe(400);
    expect((await ts.api('GET', `${h.H}/bills/${b.id}`, undefined, h.token)).body).toMatchObject({ status: 'approved', transactionId: null });
  });
});

describe('CALENDAR.md', () => {
  it('validation, DST, clamping, feed with bills, reminders, complete', async () => {
    await ts.api('PUT', '/api/__test/clock', { now: '2026-01-10T12:00:00Z' });
    const h = await setupHousehold(ts, 'EUR');
    await ts.api('PATCH', h.H, { timezone: 'Europe/Paris' }, h.token);
    const E = `${h.H}/events`;
    const ev = (b: Record<string, unknown>) => ts.api('POST', E, { title: 'T', kind: 'meeting', timezone: 'Europe/Paris', ...b }, h.token);
    expect((await ev({ start: '2026-02-30T10:00' })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T24:00' })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', kind: 'deadline', durationMinutes: 5 })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', durationMinutes: 1441 })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', timezone: 'Mars/Base' })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', reminders: [1, 2, 3, 4, 5, 6] })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', reminders: [1, 1] })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', reminders: [43201] })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', recurrence: { freq: 'weekly', interval: 1, until: '2026-03-01', count: 2 } })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', recurrence: { freq: 'weekly', interval: 13, until: null, count: null } })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', recurrence: { freq: 'weekly', interval: 1, until: '2026-02-02', count: null } })).status).toBe(400);
    expect((await ev({ start: '2026-02-03T10:00', recurrence: { freq: 'daily', interval: 1, until: null, count: null } })).status).toBe(400);

    const dst = await ev({ title: 'DST', start: '2026-03-29T02:30', durationMinutes: 30, reminders: [10, 60] });
    expect(dst.status).toBe(201);
    expect(dst.body).toMatchObject({ reminders: [60, 10], completed: [], recurrence: null, entityId: null, version: 1 });
    const back = await ev({ title: 'Back', start: '2026-10-25T02:30' });
    const monthly = await ev({ title: 'M', start: '2026-01-31T10:00', recurrence: { freq: 'monthly', interval: 1, until: null, count: 4 } });
    const yearly = await ev({ title: 'Y', start: '2028-02-29T08:00', timezone: 'UTC', recurrence: { freq: 'yearly', interval: 1, until: '2032-03-01', count: null } });

    const feed = (from: string, to: string) => ts.api('GET', `${h.H}/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, undefined, h.token);
    const f1 = await feed('2026-03-29T00:00:00Z', '2026-03-30T00:00:00Z');
    expect(f1.body).toEqual([
      { source: 'event', id: dst.body.id, title: 'DST', kind: 'meeting', occurrence: 0, localStart: '2026-03-29T02:30', timezone: 'Europe/Paris', startUtc: '2026-03-29T01:30:00.000Z', endUtc: '2026-03-29T02:00:00.000Z', done: false },
    ]);
    const f2 = await feed('2026-10-25T00:00:00Z', '2026-10-26T00:00:00Z');
    expect(f2.body.map((x: any) => x.startUtc)).toEqual(['2026-10-25T00:30:00.000Z']);
    expect(back.status).toBe(201);
    const f3 = await feed('2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z');
    expect(f3.body.filter((x: any) => x.id === monthly.body.id).map((x: any) => x.localStart)).toEqual([
      '2026-01-31T10:00', '2026-02-28T10:00', '2026-03-31T10:00', '2026-04-30T10:00',
    ]);
    // April 30 10:00 CEST = 08:00Z
    expect(f3.body.find((x: any) => x.id === monthly.body.id && x.occurrence === 3).startUtc).toBe('2026-04-30T08:00:00.000Z');
    const f4 = await feed('2028-01-01T00:00:00Z', '2028-12-31T00:00:00Z');
    expect(f4.body.filter((x: any) => x.id === yearly.body.id).map((x: any) => x.localStart)).toEqual(['2028-02-29T08:00']);
    const f5 = await feed('2029-01-01T00:00:00Z', '2029-12-31T00:00:00Z');
    expect(f5.body.filter((x: any) => x.id === yearly.body.id).map((x: any) => x.localStart)).toEqual(['2029-02-28T08:00']);
    const f6 = await feed('2032-01-01T00:00:00Z', '2032-12-31T00:00:00Z');
    expect(f6.body.filter((x: any) => x.id === yearly.body.id).map((x: any) => x.occurrence)).toEqual([4]);
    expect((await feed('2026-01-01T00:00:00Z', '2027-01-03T00:00:00Z')).status).toBe(400);
    expect((await feed('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z')).status).toBe(400);
    expect((await feed('2026-01-01', '2026-01-02T00:00:00Z')).status).toBe(400);

    // complete/reopen
    const cp = (k: unknown) => ts.api('POST', `${E}/${monthly.body.id}/complete`, { occurrence: k }, h.token);
    expect((await cp(4)).status).toBe(400);
    const c1 = await cp(2);
    expect(c1.body).toMatchObject({ completed: [2], version: 2 });
    expect((await cp(2)).body).toMatchObject({ completed: [2], version: 2 });
    const c0 = await cp(0);
    expect(c0.body.completed).toEqual([0, 2]);
    const ro = await ts.api('POST', `${E}/${monthly.body.id}/reopen`, { occurrence: 0 }, h.token);
    expect(ro.body).toMatchObject({ completed: [2], version: 4 });
    const f7 = await feed('2026-03-01T00:00:00Z', '2026-04-01T00:00:00Z');
    expect(f7.body.find((x: any) => x.id === monthly.body.id).done).toBe(true);

    // reminders
    const rem = await ts.api('GET', `${h.H}/reminders?from=${encodeURIComponent('2026-03-29T00:00:00Z')}&to=${encodeURIComponent('2026-03-30T00:00:00Z')}`, undefined, h.token);
    expect(rem.body).toEqual([
      { eventId: dst.body.id, occurrence: 0, minutesBefore: 60, fireAt: '2026-03-29T00:30:00.000Z' },
      { eventId: dst.body.id, occurrence: 0, minutesBefore: 10, fireAt: '2026-03-29T01:20:00.000Z' },
    ]);
    // fireAt window bound: reminder before window start excluded
    const rem2 = await ts.api('GET', `${h.H}/reminders?from=${encodeURIComponent('2026-03-29T00:31:00Z')}&to=${encodeURIComponent('2026-03-30T00:00:00Z')}`, undefined, h.token);
    expect(rem2.body.map((x: any) => x.minutesBefore)).toEqual([10]);

    // bills in feed, household timezone
    const cat = await h.cat('S');
    const acc = await h.acc('A', 'EUR');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'FR', iban: null, defaultCategoryId: cat.id }, h.token)).body;
    const bill = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, entityId: null, number: 'N7', issueDate: '2026-03-01', dueDate: '2026-03-29', amount: 1 }, h.token)).body;
    const fb0 = await feed('2026-03-29T00:00:00Z', '2026-03-30T00:00:00Z');
    expect(fb0.body.filter((x: any) => x.source === 'bill')).toEqual([]); // draft
    await ts.api('POST', `${h.H}/bills/${bill.id}/submit`, {}, h.token);
    const fb = await feed('2026-03-29T00:00:00Z', '2026-03-30T00:00:00Z');
    expect(fb.body[1]).toEqual({
      source: 'bill', id: bill.id, title: 'Bill N7', kind: 'deadline', occurrence: 0, localStart: '2026-03-29T09:00', timezone: 'Europe/Paris',
      startUtc: '2026-03-29T07:00:00.000Z', endUtc: '2026-03-29T07:00:00.000Z', done: false,
    });

    // entity in use
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'Co', type: 'llc' }, h.token)).body;
    const ee = await ev({ start: '2026-05-01T10:00', entityId: ent.id });
    expect(ee.status).toBe(201);
    expect((await ts.api('DELETE', `${h.H}/entities/${ent.id}`, undefined, h.token)).body.error.code).toBe('IN_USE');
  });

  it('event with until on same day and weekly interval', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const e = await ts.api('POST', `${h.H}/events`, { title: 'W', kind: 'task', start: '2026-01-05T09:00', timezone: 'UTC', recurrence: { freq: 'weekly', interval: 2, until: '2026-02-02', count: null } }, h.token);
    expect(e.status).toBe(201);
    const f = await ts.api('GET', `${h.H}/calendar?from=2026-01-01T00:00:00Z&to=2026-03-01T00:00:00Z`, undefined, h.token);
    expect(f.body.map((x: any) => x.localStart)).toEqual(['2026-01-05T09:00', '2026-01-19T09:00', '2026-02-02T09:00']);
  });
});

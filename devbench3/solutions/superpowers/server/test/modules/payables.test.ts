import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
});
afterAll(async () => {
  await ts.close();
});

async function addMember(h: Awaited<ReturnType<typeof setupHousehold>>, role: 'editor' | 'viewer') {
  ts.app.db
    .prepare(`INSERT INTO billing(hid, sub_id, plan, status) VALUES (?, 'sub-test', 'family', 'active') ON CONFLICT(hid) DO UPDATE SET plan = 'family', status = 'active', sub_id = 'sub-test'`)
    .run(h.hid);
  const email = `m${Math.random().toString(16).slice(2)}@example.com`;
  const u = await ts.register(email);
  const r = await ts.api('POST', `${h.H}/members`, { email, role }, h.token);
  expect(r.status).toBe(201);
  return u;
}

describe('vendors', () => {
  it('validates, normalizes IBAN, unique names, list order', async () => {
    const h = await setupHousehold(ts);
    const food = await h.cat('Food');
    const salary = await h.cat('Salary', 'income');
    const ok = await ts.api('POST', `${h.H}/vendors`, { name: 'Zeta', country: 'FR', iban: 'fr76 3000 6000 0112 3456 7890 189', defaultCategoryId: food.id }, h.token);
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual({ id: ok.body.id, name: 'Zeta', country: 'FR', iban: 'FR7630006000011234567890189', defaultCategoryId: food.id, version: 1 });
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'Bad', country: 'FR', iban: 'FR7630006000011234567890188' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'Bad', country: 'fr' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${h.H}/vendors`, { name: 'Bad', country: 'FR', defaultCategoryId: salary.id }, h.token)).status).toBe(400);
    const dup = await ts.api('POST', `${h.H}/vendors`, { name: 'zeta', country: 'DE' }, h.token);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_NAME');
    await ts.api('POST', `${h.H}/vendors`, { name: 'alpha', country: 'DE', iban: null }, h.token);
    const list = await ts.api('GET', `${h.H}/vendors`, undefined, h.token);
    expect(list.body.map((v: any) => v.name)).toEqual(['alpha', 'Zeta']);
  });
});

describe('bills', () => {
  it('full lifecycle with approval policy, self-approval, pay, protected transaction', async () => {
    const h = await setupHousehold(ts);
    const food = await h.cat('Food');
    const acc = await h.acc('Main', 'USD', 100000);
    const ed = await addMember(h, 'editor');
    const ed2 = await addMember(h, 'editor');
    const viewer = await addMember(h, 'viewer');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'ACME', country: 'US', defaultCategoryId: food.id }, h.token)).body;

    // policy
    expect((await ts.api('GET', `${h.H}/approval-policy`, undefined, h.token)).body).toEqual({ rules: [] });
    expect((await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }] }, ed.token)).status).toBe(403);
    expect((await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }, { minAmount: 0, approvals: 2 }] }, h.token)).status).toBe(400);
    const pol = await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 50000, approvals: 2 }, { minAmount: 1000, approvals: 1 }] }, h.token);
    expect(pol.body).toEqual({ rules: [{ minAmount: 1000, approvals: 1 }, { minAmount: 50000, approvals: 2 }] });

    // create
    const bad = await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'X', issueDate: '2026-05-02', dueDate: '2026-05-01', amount: 1 }, h.token);
    expect(bad.status).toBe(400);
    expect((await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'X', issueDate: '2026-05-01', dueDate: '2026-05-01', amount: 1 }, viewer.token)).status).toBe(403);
    const b1 = await ts.api(
      'POST',
      `${h.H}/bills`,
      { vendorId: v.id, accountId: acc.id, number: 'INV-1', issueDate: '2026-05-01', dueDate: '2026-05-20', amount: 60000, status: 'paid', approvals: [{ userId: 'x' }] },
      ed.token,
    );
    expect(b1.status).toBe(201);
    expect(b1.body).toMatchObject({
      vendorId: v.id, accountId: acc.id, entityId: null, number: 'INV-1', amount: 60000, categoryId: food.id, status: 'draft',
      requiredApprovals: 0, approvals: [], submittedBy: null, createdBy: ed.user.id, transactionId: null, rejectReason: null, version: 1,
    });
    const dup = await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'INV-1', issueDate: '2026-05-01', dueDate: '2026-05-20', amount: 5 }, h.token);
    expect(dup.body.error.code).toBe('DUPLICATE');
    const B = `${h.H}/bills/${b1.body.id}`;

    // patch in draft
    const p = await ts.api('PATCH', B, { amount: 70000 }, ed.token);
    expect(p.body.amount).toBe(70000);
    expect(p.body.version).toBe(2);

    // wrong state actions
    expect((await ts.api('POST', `${B}/approve`, {}, h.token)).body.error.code).toBe('INVALID_STATE');
    // submit by ed2 (creator is ed)
    const s = await ts.api('POST', `${B}/submit`, {}, ed2.token);
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ status: 'pending', submittedBy: ed2.user.id, requiredApprovals: 2, version: 3 });
    // locked
    expect((await ts.api('PATCH', B, { amount: 1 }, ed.token)).body.error.code).toBe('BILL_LOCKED');
    expect((await ts.api('DELETE', B, undefined, ed.token)).body.error.code).toBe('BILL_LOCKED');
    // self approval
    const sa = await ts.api('POST', `${B}/approve`, {}, ed.token);
    expect(sa.status).toBe(403);
    expect(sa.body.error.code).toBe('SELF_APPROVAL');
    expect((await ts.api('POST', `${B}/approve`, {}, ed2.token)).body.error.code).toBe('SELF_APPROVAL');
    expect((await ts.api('POST', `${B}/reject`, { reason: 'no' }, ed2.token)).body.error.code).toBe('SELF_APPROVAL');
    const a1 = await ts.api('POST', `${B}/approve`, {}, h.token);
    expect(a1.body.status).toBe('pending');
    expect(a1.body.approvals).toEqual([{ userId: h.user.id, at: expect.any(String) }]);
    expect((await ts.api('POST', `${B}/approve`, {}, h.token)).body.error.code).toBe('ALREADY_APPROVED');
    // second approver: register another editor
    const ed3 = await addMember(h, 'editor');
    const a2 = await ts.api('POST', `${B}/approve`, {}, ed3.token);
    expect(a2.body.status).toBe('approved');

    // overdue
    await ts.api('PUT', '/api/__test/clock', { now: '2026-06-01T12:00:00Z' });
    const od = await ts.api('GET', `${h.H}/bills?overdue=true`, undefined, h.token);
    expect(od.body.map((x: any) => x.id)).toEqual([b1.body.id]);
    expect((await ts.api('GET', `${h.H}/bills?status=draft`, undefined, h.token)).body).toEqual([]);

    // pay
    expect((await ts.api('POST', `${B}/pay`, { date: 'bad' }, h.token)).status).toBe(400);
    const paid = await ts.api('POST', `${B}/pay`, { date: '2026-05-25' }, h.token);
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('paid');
    const txn = await ts.api('GET', `${h.H}/transactions/${paid.body.transactionId}`, undefined, h.token);
    expect(txn.body).toMatchObject({
      type: 'expense', date: '2026-05-25', accountId: acc.id, amount: 70000, splits: [{ categoryId: food.id, amount: 70000 }], payee: 'ACME', note: 'Bill INV-1',
    });
    const T = `${h.H}/transactions/${paid.body.transactionId}`;
    expect((await ts.api('DELETE', T, undefined, h.token)).body.error.code).toBe('IN_USE');
    expect((await ts.api('PATCH', T, { amount: 5, splits: [{ categoryId: food.id, amount: 5 }] }, h.token)).body.error.code).toBe('IN_USE');
    expect((await ts.api('PATCH', T, { note: 'ok' }, h.token)).status).toBe(200);
    expect((await ts.api('POST', `${B}/cancel`, {}, h.token)).body.error.code).toBe('INVALID_STATE');
    // vendor in use
    expect((await ts.api('DELETE', `${h.H}/vendors/${v.id}`, undefined, h.token)).body.error.code).toBe('IN_USE');
    await ts.api('DELETE', '/api/__test/clock');
  });

  it('zero approvals → approved on submit; reject & cancel; RATE_MISSING; default category required', async () => {
    const h = await setupHousehold(ts);
    const food = await h.cat('Food');
    const usd = await h.acc('Main');
    const eur = await h.acc('Euro', 'EUR');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'NoCat', country: 'US' }, h.token)).body;
    const nocat = await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: usd.id, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 100 }, h.token);
    expect(nocat.status).toBe(400);
    const b = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: usd.id, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 100, categoryId: food.id }, h.token)).body;
    const s = await ts.api('POST', `${h.H}/bills/${b.id}/submit`, {}, h.token);
    expect(s.body).toMatchObject({ status: 'approved', requiredApprovals: 0 });
    const c = await ts.api('POST', `${h.H}/bills/${b.id}/cancel`, {}, h.token);
    expect(c.body.status).toBe('canceled');
    expect((await ts.api('DELETE', `${h.H}/bills/${b.id}`, undefined, h.token)).status).toBe(204);

    await ts.api('PUT', `${h.H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }] }, h.token);
    const e = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: eur.id, number: '2', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 100, categoryId: food.id }, h.token)).body;
    const rm = await ts.api('POST', `${h.H}/bills/${e.id}/submit`, {}, h.token);
    expect(rm.status).toBe(422);
    expect(rm.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-01-01' });
    const ed = await addMember(h, 'editor');
    const ed2 = await addMember(h, 'editor');
    const x = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: usd.id, number: '3', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 100, categoryId: food.id }, ed.token)).body;
    await ts.api('POST', `${h.H}/bills/${x.id}/submit`, {}, ed.token);
    expect((await ts.api('POST', `${h.H}/bills/${x.id}/reject`, { reason: '' }, ed2.token)).status).toBe(400);
    const rj = await ts.api('POST', `${h.H}/bills/${x.id}/reject`, { reason: 'too much' }, ed2.token);
    expect(rj.body).toMatchObject({ status: 'rejected', rejectReason: 'too much' });
  });

  it('bills sync and appear in changes; pay respects closed period', async () => {
    const h = await setupHousehold(ts);
    const food = await h.cat('Food');
    const acc = await h.acc('Main');
    const v = (await ts.api('POST', `${h.H}/vendors`, { name: 'V', country: 'US', defaultCategoryId: food.id }, h.token)).body;
    const b = (await ts.api('POST', `${h.H}/bills`, { vendorId: v.id, accountId: acc.id, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-02', amount: 100 }, h.token)).body;
    const ch = await ts.api('GET', `${h.H}/changes?since=0`, undefined, h.token);
    const ents = ch.body.changes.map((x: any) => x.entity);
    expect(ents).toContain('vendor');
    expect(ents).toContain('bill');
    await ts.api('POST', `${h.H}/bills/${b.id}/submit`, {}, h.token);
    const cl = await ts.api('PUT', `${h.H}/period`, { closedThrough: '2026-01' }, h.token);
    expect(cl.status).toBe(200);
    {
      const r = await ts.api('POST', `${h.H}/bills/${b.id}/pay`, { date: '2026-01-15' }, h.token);
      expect(r.body.error.code).toBe('PERIOD_CLOSED');
      expect((await ts.api('GET', `${h.H}/bills/${b.id}`, undefined, h.token)).body.status).toBe('approved');
    }
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, newHousehold, newUser, client, type TestServer } from './helpers.js';
import { db } from '../src/db.js';

let ts: TestServer;

beforeAll(async () => {
  ts = await startTestServer();
  await client(ts.base).put('/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
});
afterAll(async () => {
  await ts.close();
});

function familyPlan(hid: string): void {
  const sub = {
    id: 'sub_1', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1,
  };
  db().immediate(() => db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v", hid, JSON.stringify(sub)));
}

async function setup(currency = 'USD') {
  const { u, hid, H } = await newHousehold(ts.base, currency);
  familyPlan(hid);
  const members: Awaited<ReturnType<typeof newUser>>[] = [];
  for (const role of ['editor', 'editor', 'viewer']) {
    const m = await newUser(ts.base);
    expect((await u.post(`${H}/members`, { email: m.email, role })).status).toBe(201);
    members.push(m);
  }
  const acc = (await u.post(`${H}/accounts`, { name: 'Main', currency })).body;
  const cat = (await u.post(`${H}/categories`, { name: 'Services', kind: 'expense' })).body;
  const inc = (await u.post(`${H}/categories`, { name: 'Salary', kind: 'income' })).body;
  const [ed1, ed2, viewer] = members;
  return { u, hid, H, ed1, ed2, viewer, acc, cat, inc };
}

describe('vendors', () => {
  it('normalizes IBAN, validates checksum, names unique, viewer read-only', async () => {
    const { u, H, cat, inc, viewer } = await setup();
    const v = await u.post(`${H}/vendors`, { name: 'Acme', country: 'GB', iban: 'gb82 west 1234 5698 7654 32', defaultCategoryId: cat.id });
    expect(v.status).toBe(201);
    expect(v.body).toMatchObject({ name: 'Acme', country: 'GB', iban: 'GB82WEST12345698765432', defaultCategoryId: cat.id, version: 1 });
    // checksum off by one digit
    expect((await u.post(`${H}/vendors`, { name: 'B', country: 'GB', iban: 'GB82WEST12345698765433' })).body.error.code).toBe('VALIDATION');
    expect((await u.post(`${H}/vendors`, { name: 'B', country: 'gb', iban: null })).status).toBe(400);
    expect((await u.post(`${H}/vendors`, { name: 'acme', country: 'FR' })).body.error.code).toBe('DUPLICATE_NAME');
    expect((await u.post(`${H}/vendors`, { name: 'Inc', country: 'FR', defaultCategoryId: inc.id })).status).toBe(400);
    expect((await u.post(`${H}/vendors`, { name: 'Missing', country: 'FR', defaultCategoryId: crypto.randomUUID() })).status).toBe(404);
    expect((await viewer.post(`${H}/vendors`, { name: 'Viewer', country: 'FR' })).status).toBe(403);
    await u.post(`${H}/vendors`, { name: 'beta', country: 'FR' });
    await u.post(`${H}/vendors`, { name: 'Alpha', country: 'FR' });
    const list = (await viewer.get(`${H}/vendors`)).body;
    expect(list.map((x: any) => x.name)).toEqual(['Acme', 'Alpha', 'beta']);
    // default category in use by vendor
    expect((await u.del(`${H}/categories/${cat.id}`)).body.error.code).toBe('IN_USE');
  });
});

describe('bills', () => {
  it('creates with vendor default category, validates, ignores server fields, locks after submit', async () => {
    const { u, H, acc, cat, inc, viewer } = await setup();
    const v = (await u.post(`${H}/vendors`, { name: 'Acme', country: 'FR', defaultCategoryId: cat.id })).body;
    const v2 = (await u.post(`${H}/vendors`, { name: 'NoCat', country: 'FR' })).body;
    const base = { vendorId: v.id, accountId: acc.id, number: 'INV-1', issueDate: '2026-06-01', dueDate: '2026-06-30', amount: 5000 };
    const b = await u.post(`${H}/bills`, { ...base, status: 'paid', approvals: [{ userId: 'x', at: 'y' }], transactionId: 'zz' });
    expect(b.status).toBe(201);
    expect(b.body).toMatchObject({
      categoryId: cat.id, entityId: null, status: 'draft', requiredApprovals: 0, approvals: [], submittedBy: null,
      createdBy: u.userId, transactionId: null, rejectReason: null, version: 1,
    });
    expect((await u.post(`${H}/bills`, { ...base, vendorId: v2.id, number: 'X' })).status).toBe(400);
    expect((await u.post(`${H}/bills`, { ...base, number: 'INV-1' })).body.error.code).toBe('DUPLICATE');
    expect((await u.post(`${H}/bills`, { ...base, vendorId: v2.id, number: 'INV-1', categoryId: cat.id })).status).toBe(201);
    expect((await u.post(`${H}/bills`, { ...base, number: 'D', dueDate: '2026-05-01' })).status).toBe(400);
    expect((await u.post(`${H}/bills`, { ...base, number: 'D', amount: 0 })).status).toBe(400);
    expect((await u.post(`${H}/bills`, { ...base, number: 'D', number2: 1, categoryId: inc.id })).status).toBe(400);
    expect((await u.post(`${H}/bills`, { ...base, number: 'D', accountId: crypto.randomUUID() })).status).toBe(404);
    expect((await u.post(`${H}/bills`, { ...base, number: 'D', entityId: crypto.randomUUID() })).status).toBe(404);
    expect((await viewer.post(`${H}/bills`, { ...base, number: 'V' })).status).toBe(403);
    // draft edit ok, server fields ignored
    const p = await u.patch(`${H}/bills/${b.body.id}`, { amount: 6000, status: 'approved' });
    expect(p.body).toMatchObject({ amount: 6000, status: 'draft', version: 2 });
    // submit (no policy -> 0 approvals -> approved immediately)
    const s = await u.post(`${H}/bills/${b.body.id}/submit`);
    expect(s.body).toMatchObject({ status: 'approved', requiredApprovals: 0, submittedBy: u.userId, version: 3 });
    expect((await u.patch(`${H}/bills/${b.body.id}`, { amount: 1 })).body.error.code).toBe('BILL_LOCKED');
    expect((await u.patch(`${H}/bills/${b.body.id}`, { amount: 0 })).body.error.code).toBe('BILL_LOCKED');
    expect((await u.del(`${H}/bills/${b.body.id}`)).body.error.code).toBe('BILL_LOCKED');
    expect((await u.post(`${H}/bills/${b.body.id}/submit`)).body.error.code).toBe('INVALID_STATE');
    // in use
    expect((await u.del(`${H}/vendors/${v.id}`)).body.error.code).toBe('IN_USE');
    expect((await u.del(`${H}/accounts/${acc.id}`)).body.error.code).toBe('IN_USE');
    // cancel -> deletable
    expect((await u.post(`${H}/bills/${b.body.id}/cancel`)).body.status).toBe('canceled');
    expect((await u.post(`${H}/bills/${b.body.id}/cancel`)).body.error.code).toBe('INVALID_STATE');
    expect((await u.del(`${H}/bills/${b.body.id}`)).status).toBe(204);
  });

  it('approval policy and approve/reject flow', async () => {
    const { u, H, acc, cat, ed1, ed2, viewer } = await setup();
    expect((await u.get(`${H}/approval-policy`)).body).toEqual({ rules: [] });
    expect((await ed1.put(`${H}/approval-policy`, { rules: [] })).status).toBe(403);
    expect((await u.put(`${H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }, { minAmount: 0, approvals: 2 }] })).status).toBe(400);
    expect((await u.put(`${H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 6 }] })).status).toBe(400);
    const pol = await u.put(`${H}/approval-policy`, { rules: [{ minAmount: 100000, approvals: 2 }, { minAmount: 0, approvals: 1 }] });
    expect(pol.body).toEqual({ rules: [{ minAmount: 0, approvals: 1 }, { minAmount: 100000, approvals: 2 }] });
    expect((await viewer.get(`${H}/approval-policy`)).body.rules).toHaveLength(2);

    const v = (await u.post(`${H}/vendors`, { name: 'Acme', country: 'FR', defaultCategoryId: cat.id })).body;
    const bill = (await u.post(`${H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'B1', issueDate: '2026-06-01', dueDate: '2026-06-10', amount: 150000 })).body;
    expect((await ed1.post(`${H}/bills/${bill.id}/approve`)).body.error.code).toBe('INVALID_STATE');
    const s = (await u.post(`${H}/bills/${bill.id}/submit`)).body;
    expect(s).toMatchObject({ status: 'pending', requiredApprovals: 2, submittedBy: u.userId });
    // creator / submitter cannot approve or reject
    expect((await u.post(`${H}/bills/${bill.id}/approve`)).body.error.code).toBe('SELF_APPROVAL');
    expect((await u.post(`${H}/bills/${bill.id}/reject`, { reason: 'no' })).status).toBe(403);
    expect((await viewer.post(`${H}/bills/${bill.id}/approve`)).status).toBe(403);
    const a1 = (await ed1.post(`${H}/bills/${bill.id}/approve`)).body;
    expect(a1.status).toBe('pending');
    expect(a1.approvals.map((x: any) => x.userId)).toEqual([ed1.userId]);
    expect((await ed1.post(`${H}/bills/${bill.id}/approve`)).body.error.code).toBe('ALREADY_APPROVED');
    // policy change after submit does not matter
    await u.put(`${H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 5 }] });
    const a2 = (await ed2.post(`${H}/bills/${bill.id}/approve`)).body;
    expect(a2).toMatchObject({ status: 'approved', requiredApprovals: 2 });
    expect(a2.approvals.map((x: any) => x.userId)).toEqual([ed1.userId, ed2.userId]);
    expect(a2.approvals[0].at.startsWith('2026-06-15T12:0')).toBe(true);

    // reject flow
    await u.put(`${H}/approval-policy`, { rules: [{ minAmount: 0, approvals: 1 }] });
    const b2 = (await ed1.post(`${H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'B2', issueDate: '2026-06-01', dueDate: '2026-06-10', amount: 10 })).body;
    await u.post(`${H}/bills/${b2.id}/submit`);
    expect((await ed1.post(`${H}/bills/${b2.id}/reject`, { reason: 'mine' })).body.error.code).toBe('SELF_APPROVAL');
    expect((await ed2.post(`${H}/bills/${b2.id}/reject`, { reason: '' })).status).toBe(400);
    const rj = (await ed2.post(`${H}/bills/${b2.id}/reject`, { reason: 'Wrong amount' })).body;
    expect(rj).toMatchObject({ status: 'rejected', rejectReason: 'Wrong amount' });
    expect((await u.del(`${H}/bills/${b2.id}`)).status).toBe(204);
  });

  it('required approvals use base-currency amount at issueDate rate', async () => {
    const { u, H, cat } = await setup('USD');
    const eur = (await u.post(`${H}/accounts`, { name: 'EUR acc', currency: 'EUR' })).body;
    await u.put(`${H}/approval-policy`, { rules: [{ minAmount: 1, approvals: 1 }, { minAmount: 100000, approvals: 3 }] });
    const v = (await u.post(`${H}/vendors`, { name: 'Acme', country: 'FR', defaultCategoryId: cat.id })).body;
    const bill = (await u.post(`${H}/bills`, { vendorId: v.id, accountId: eur.id, number: 'E1', issueDate: '2026-06-01', dueDate: '2026-06-10', amount: 90000 })).body;
    const miss = await u.post(`${H}/bills/${bill.id}/submit`);
    expect(miss.status).toBe(422);
    expect(miss.body.error.code).toBe('RATE_MISSING');
    expect((await u.get(`${H}/bills/${bill.id}`)).body.status).toBe('draft');
    await u.put(`${H}/rates/EUR/2026-05-01`, { rate: '1.2' });
    // 90000 EUR * 1.2 = 108000 USD >= 100000 -> 3 approvals
    expect((await u.post(`${H}/bills/${bill.id}/submit`)).body).toMatchObject({ status: 'pending', requiredApprovals: 3 });
  });

  it('pay creates expense transaction; closed period rolls back; paid tx protected', async () => {
    const { u, hid, H, acc, cat, ed1 } = await setup();
    // a rule that would change the note if rules were applied
    const rule = await u.post(`${H}/rules`, { name: 'r', priority: 1, conditions: [{ field: 'payee', op: 'contains', value: 'Acme' }], actions: [{ type: 'appendNote', text: ' RULED' }] });
    expect(rule.status).toBe(201);
    const v = (await u.post(`${H}/vendors`, { name: 'Acme Corp', country: 'FR', defaultCategoryId: cat.id })).body;
    const bill = (await u.post(`${H}/bills`, { vendorId: v.id, accountId: acc.id, number: 'P-7', issueDate: '2026-01-01', dueDate: '2026-02-01', amount: 4200 })).body;
    expect((await u.post(`${H}/bills/${bill.id}/pay`, { date: '2026-06-01' })).body.error.code).toBe('INVALID_STATE');
    await u.post(`${H}/bills/${bill.id}/submit`);
    db().immediate(() => db().run("UPDATE households SET closed_through = '2026-01' WHERE id = ?", hid));
    const closed = await ed1.post(`${H}/bills/${bill.id}/pay`, { date: '2026-01-20' });
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('PERIOD_CLOSED');
    const still = (await u.get(`${H}/bills/${bill.id}`)).body;
    expect(still).toMatchObject({ status: 'approved', transactionId: null, version: 2 });
    expect((await u.get(`${H}/transactions`)).body).toHaveLength(0);
    expect((await ed1.post(`${H}/bills/${bill.id}/pay`, { date: 'bad' })).status).toBe(400);

    const paid = (await ed1.post(`${H}/bills/${bill.id}/pay`, { date: '2026-06-01' })).body;
    expect(paid).toMatchObject({ status: 'paid', version: 3 });
    const tx = (await u.get(`${H}/transactions/${paid.transactionId}`)).body;
    expect(tx).toMatchObject({
      type: 'expense', date: '2026-06-01', accountId: acc.id, amount: 4200, splits: [{ categoryId: cat.id, amount: 4200 }],
      payee: 'Acme Corp', note: 'Bill P-7',
    });
    expect((await u.del(`${H}/transactions/${tx.id}`)).body.error.code).toBe('IN_USE');
    expect((await u.patch(`${H}/transactions/${tx.id}`, { amount: 1, splits: [{ categoryId: cat.id, amount: 1 }] })).body.error.code).toBe('IN_USE');
    const acc2 = (await u.post(`${H}/accounts`, { name: 'Other', currency: 'USD' })).body;
    expect((await u.patch(`${H}/transactions/${tx.id}`, { accountId: acc2.id })).body.error.code).toBe('IN_USE');
    expect((await u.patch(`${H}/transactions/${tx.id}`, { note: 'edited' })).status).toBe(200);
    expect((await u.post(`${H}/bills/${bill.id}/cancel`)).body.error.code).toBe('INVALID_STATE');
    expect((await u.del(`${H}/bills/${bill.id}`)).body.error.code).toBe('BILL_LOCKED');
    expect((await u.del(`${H}/categories/${cat.id}`)).body.error.code).toBe('IN_USE');

    // audit: actions are bill updates with source rest
    const audit = (await u.get(`${H}/audit?limit=1000`)).body.entries.filter((e: any) => e.entity === 'bill');
    expect(audit.map((e: any) => [e.action, e.source, e.after?.status])).toEqual([
      ['create', 'rest', 'draft'], ['update', 'rest', 'approved'], ['update', 'rest', 'paid'],
    ]);
    const changes = (await u.get(`${H}/changes?since=0`)).body.changes;
    expect(changes.some((c: any) => c.entity === 'bill' && c.id === bill.id && c.data.status === 'paid')).toBe(true);
    expect(changes.some((c: any) => c.entity === 'vendor' && c.id === v.id)).toBe(true);
  });

  it('list filters status and overdue, ordered by dueDate then creation; entity IN_USE', async () => {
    const { u, H, acc, cat } = await setup();
    const v = (await u.post(`${H}/vendors`, { name: 'Acme', country: 'FR', defaultCategoryId: cat.id })).body;
    const ent = (await u.post(`${H}/entities`, { name: 'Holding', type: 'llc', taxId: null })).body;
    const mk = async (number: string, dueDate: string, submit: boolean, entityId: string | null = null) => {
      const b = (await u.post(`${H}/bills`, { vendorId: v.id, accountId: acc.id, entityId, number, issueDate: '2026-01-01', dueDate, amount: 100 })).body;
      if (submit) await u.post(`${H}/bills/${b.id}/submit`);
      return b;
    };
    await mk('late', '2026-06-10', true, ent.id);
    await mk('draft-late', '2026-06-01', false);
    await mk('future', '2026-07-01', true);
    await mk('late2', '2026-06-10', true);
    const all = (await u.get(`${H}/bills`)).body.map((b: any) => b.number);
    expect(all).toEqual(['draft-late', 'late', 'late2', 'future']);
    expect((await u.get(`${H}/bills?overdue=true`)).body.map((b: any) => b.number)).toEqual(['late', 'late2']);
    expect((await u.get(`${H}/bills?status=draft`)).body.map((b: any) => b.number)).toEqual(['draft-late']);
    expect((await u.get(`${H}/bills?status=nope`)).status).toBe(400);
    const del = await u.del(`${H}/entities/${ent.id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('IN_USE');
  });
});

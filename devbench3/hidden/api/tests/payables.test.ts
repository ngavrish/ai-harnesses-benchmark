// PAYABLES.md: контрагенты (IBAN), счета к оплате, политика согласования, оплата.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req, user } from './h';

async function setup() {
  const H = await hh('USD', 'family'); const e1 = await member(H, 'editor'); const e2 = await member(H, 'editor'); const v = await member(H, 'viewer');
  const acc = await H.acc('Ops', 'USD', 1000000); const eur = await H.acc('Euro', 'EUR', 1000000); const cat = await H.cat('Services');
  const ven = ok(await H.c('POST', '/vendors', { name: 'Notaire', country: 'FR', iban: 'fr14 2004 1010 0505 0001 3m02 606', defaultCategoryId: cat.id }), 201);
  ok(await H.c('PUT', '/approval-policy', { rules: [{ minAmount: 100000, approvals: 2 }, { minAmount: 0, approvals: 1 }] }));
  const bill = (b: any, tok = H.u.token) => req(tok, 'POST', H.H + '/bills', { vendorId: ven.id, accountId: acc.id, issueDate: '2026-01-10', dueDate: '2026-02-10', ...b });
  const act = (id: string, a: string, tok: string, b: any = {}) => req(tok, 'POST', `${H.H}/bills/${id}/${a}`, b);
  return { ...H, e1, e2, v, acc, eur, cat, ven, bill, act };
}

describe('vendors', () => {
  it('P01 IBAN checksum and normalisation, uniqueness', async () => {
    const H = await setup(); expect(H.ven.iban).toBe('FR1420041010050500013M02606');
    for (const iban of ['DE89370400440532013001', 'DE8937040044', 'XX00 0000']) err(await H.c('POST', '/vendors', { name: 'B', country: 'DE', iban }), 400, 'VALIDATION');
    ok(await H.c('POST', '/vendors', { name: 'Bank', country: 'DE', iban: 'DE89370400440532013000' }), 201);
    err(await H.c('POST', '/vendors', { name: 'notaire', country: 'FR' }), 409, 'DUPLICATE_NAME');
    err(await H.c('POST', '/vendors', { name: 'X', country: 'fr' }), 400, 'VALIDATION');
    expect((await H.c('DELETE', `/vendors/${H.ven.id}`)).status).toBe(204);
  });
});

describe('bills', () => {
  it('P02 maker–checker: required approvals by base amount, self-approval, duplicates, payment', async () => {
    const H = await setup();
    const b = ok(await H.bill({ number: 'F-1', amount: 150000 }), 201);
    expect(b).toMatchObject({ status: 'draft', categoryId: H.cat.id, createdBy: H.u.id, approvals: [], requiredApprovals: 0, transactionId: null });
    err(await H.bill({ number: 'F-1', amount: 1 }), 409, 'DUPLICATE');
    err(await H.act(b.id, 'approve', H.e1.token), 409, 'INVALID_STATE');
    const s = ok(await H.act(b.id, 'submit', H.e2.token)); expect(s).toMatchObject({ status: 'pending', requiredApprovals: 2, submittedBy: H.e2.id });
    err(await H.c('PATCH', `/bills/${b.id}`, { amount: 1 }), 409, 'BILL_LOCKED');
    ok(await H.c('PUT', '/approval-policy', { rules: [] }));
    err(await H.act(b.id, 'approve', H.u.token), 403, 'SELF_APPROVAL'); err(await H.act(b.id, 'approve', H.e2.token), 403, 'SELF_APPROVAL');
    err(await H.act(b.id, 'approve', H.v.token), 403, 'FORBIDDEN');
    expect(ok(await H.act(b.id, 'approve', H.e1.token)).status).toBe('pending');
    err(await H.act(b.id, 'approve', H.e1.token), 409, 'ALREADY_APPROVED');
    err(await H.act(b.id, 'pay', H.e1.token, { date: '2026-01-20' }), 409, 'INVALID_STATE');
    const o = await user(); ok(await H.c('POST', '/members', { email: o.email, role: 'editor' }), 201);
    const ap = ok(await H.act(b.id, 'approve', o.token)); expect(ap.status).toBe('approved'); expect(ap.approvals.map((x: any) => x.userId)).toEqual([H.e1.id, o.id]);
    const paid = ok(await H.act(b.id, 'pay', H.e1.token, { date: '2026-01-20' })); expect(paid.status).toBe('paid');
    const t = ok(await H.c('GET', `/transactions/${paid.transactionId}`));
    expect(t).toMatchObject({ type: 'expense', accountId: H.acc.id, amount: 150000, payee: 'Notaire', note: 'Bill F-1', date: '2026-01-20', splits: [{ categoryId: H.cat.id, amount: 150000 }] });
    err(await H.c('DELETE', `/transactions/${t.id}`), 409, 'IN_USE'); err(await H.c('PATCH', `/transactions/${t.id}`, { amount: 1, splits: [{ categoryId: H.cat.id, amount: 1 }] }), 409, 'IN_USE');
    ok(await H.c('PATCH', `/transactions/${t.id}`, { note: 'paid by wire' }));
    err(await H.c('DELETE', `/bills/${b.id}`), 409, 'BILL_LOCKED');
    err(await H.c('DELETE', `/vendors/${H.ven.id}`), 409, 'IN_USE');
  });
  it('P03 currency conversion for policy, zero-approval, reject, cancel, closed period on pay, overdue', async () => {
    const H = await setup(); ok(await H.c('PUT', '/rates/EUR/2026-01-01', { rate: '2' }));
    const eb = ok(await H.bill({ number: 'E-1', amount: 60000, accountId: H.eur.id }), 201);
    expect(ok(await H.act(eb.id, 'submit', H.u.token)).requiredApprovals).toBe(2);              // 60000 EUR = 120000 USD
    const r = await H.act(eb.id, 'reject', H.e1.token, { reason: '' }); err(r, 400, 'VALIDATION');
    expect(ok(await H.act(eb.id, 'reject', H.e1.token, { reason: 'wrong amount' }))).toMatchObject({ status: 'rejected', rejectReason: 'wrong amount' });
    expect((await H.c('DELETE', `/bills/${eb.id}`)).status).toBe(204);
    ok(await H.c('PUT', '/approval-policy', { rules: [{ minAmount: 1000, approvals: 1 }] }));
    const small = ok(await H.bill({ number: 'S-1', amount: 999 }), 201); expect(ok(await H.act(small.id, 'submit', H.e1.token)).status).toBe('approved');
    ok(await H.c('PUT', '/period', { closedThrough: '2026-01' }));
    err(await H.act(small.id, 'pay', H.e1.token, { date: '2026-01-31' }), 409, 'PERIOD_CLOSED'); expect(ok(await H.c('GET', `/bills/${small.id}`)).status).toBe('approved');
    const c = ok(await H.bill({ number: 'C-1', amount: 5000 }), 201); ok(await H.act(c.id, 'submit', H.e1.token));
    expect(ok(await H.c('GET', '/bills?overdue=true')).map((x: any) => x.number)).toEqual(['S-1', 'C-1']);
    expect(ok(await H.act(c.id, 'cancel', H.e1.token)).status).toBe('canceled'); err(await H.act(c.id, 'cancel', H.e1.token), 409, 'INVALID_STATE');
    expect(ok(await H.c('GET', '/bills?status=approved')).map((x: any) => x.number)).toEqual(['S-1']);
    const nocat = ok(await H.c('POST', '/vendors', { name: 'NoCat', country: 'RU' }), 201);
    err(await H.c('POST', '/bills', { vendorId: nocat.id, accountId: H.acc.id, number: '1', issueDate: '2026-01-01', dueDate: '2026-01-01', amount: 1 }), 400, 'VALIDATION');
  });
  it('P04 sync ignores server fields; backup round-trips bills', async () => {
    const H = await setup(); const b = ok(await H.bill({ number: 'Y-1', amount: 10 }), 201);
    const s = ok(await H.c('POST', '/sync', { clientId: 'b', ops: [{ opId: '1', entity: 'bill', action: 'update', id: b.id, baseVersion: 1, data: { status: 'paid', amount: 11 } }] }));
    expect(s.results[0].entity).toMatchObject({ status: 'draft', amount: 11 });
    ok(await H.act(b.id, 'submit', H.e1.token));
    const bk = ok(await H.c('GET', '/backup')); expect(bk.bills[0]).toMatchObject({ number: 'Y-1', status: 'pending', requiredApprovals: 1 }); expect(bk.approvalPolicy.length).toBe(2);
    const o = await user(); const r = ok(await req(o.token, 'POST', '/api/households/restore', bk), 201);
    expect(ok(await req(o.token, 'GET', `/api/households/${r.id}/bills`))[0]).toMatchObject({ number: 'Y-1', status: 'pending', amount: 11, requiredApprovals: 1 });
  });
});

// ACCESS.md: доступ участника к отдельным счетам — во всех путях чтения и записи.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req, uuid } from './h';

async function setup() {
  const H = await hh('USD', 'family'); const e = await member(H, 'editor');
  const a = await H.acc('Visible', 'USD', 1000); const b = await H.acc('Hidden', 'USD', 5000);
  const f = await H.cat('Food'); const sal = await H.cat('Salary', 'income');
  const ta = await H.exp(a.id, f.id, 100, '2026-01-05', { payee: 'seen' }); const tb = await H.exp(b.id, f.id, 700, '2026-01-06', { payee: 'secret' });
  const ab = await H.tx({ type: 'transfer', accountId: a.id, toAccountId: b.id, amount: 50, date: '2026-01-07' });
  const ba = await H.tx({ type: 'transfer', accountId: b.id, toAccountId: a.id, amount: 30, date: '2026-01-08' });
  const E = (m: string, p: string, body?: unknown) => req(e.token, m, H.H + p, body);
  return { ...H, e, E, a, b, f, sal, ta, tb, ab, ba };
}
const restrict = async (S: any, ids: string[]) => ok(await S.c('PUT', `/members/${S.e.id}/access`, { accounts: ids }));

describe('access configuration', () => {
  it('A01 owner only, validation, members view', async () => {
    const S = await setup(); const v = await member(S, 'viewer');
    err(await S.E('PUT', `/members/${v.id}/access`, { accounts: 'all' }), 403, 'FORBIDDEN');
    err(await S.c('PUT', `/members/${uuid()}/access`, { accounts: 'all' }), 404, 'NOT_FOUND');
    for (const b of [{ accounts: [uuid()] }, { accounts: [S.a.id, S.a.id] }, { accounts: 'some' }, {}, { accounts: [S.f.id] }]) err(await S.c('PUT', `/members/${S.e.id}/access`, b), 400, 'VALIDATION');
    err(await S.c('PUT', `/members/${S.u.id}/access`, { accounts: [S.a.id] }), 400, 'VALIDATION');
    expect(await restrict(S, [S.b.id, S.a.id])).toEqual({ userId: S.e.id, accounts: [S.a.id, S.b.id].sort(), entities: 'all' });
    const m = ok(await S.c('GET', '/members')); expect(m.map((x: any) => x.accounts)).toEqual(['all', [S.a.id, S.b.id].sort(), 'all']);
    expect(ok(await S.c('PUT', `/members/${S.e.id}/access`, { accounts: 'all' })).accounts).toBe('all');
  });
});

describe('restricted member', () => {
  it('A02 reads: lists, get by id, search, reports, budgets stay household-wide', async () => {
    const S = await setup(); await restrict(S, [S.a.id]);
    expect(ok(await S.E('GET', '/accounts')).map((x: any) => x.name)).toEqual(['Visible']);
    err(await S.E('GET', `/accounts/${S.b.id}`), 404, 'NOT_FOUND'); err(await S.E('GET', `/accounts/${S.b.id}/balance`), 404, 'NOT_FOUND');
    expect(ok(await S.E('GET', '/transactions')).map((t: any) => t.id)).toEqual([S.ba.id, S.ab.id, S.ta.id]);
    err(await S.E('GET', `/transactions/${S.tb.id}`), 404, 'NOT_FOUND');
    const sr = ok(await S.E('GET', '/search?q=' + encodeURIComponent('date:2026-01'))); expect(sr.total).toBe(3);
    expect(ok(await S.E('GET', '/search?q=secret')).total).toBe(0);
    expect(ok(await S.E('GET', '/reports/cashflow?from=2026-01&to=2026-01')).months[0]).toEqual({ month: '2026-01', income: 0, expense: 100, net: -100 });
    expect(ok(await S.E('GET', '/reports/networth?from=2026-01&to=2026-01')).months[0].value).toBe(1000 - 100 - 50 + 30);
    expect(ok(await S.E('GET', '/reports/categories?month=2026-01')).categories.map((c: any) => c.spent)).toEqual([100]);
    expect(ok(await S.E('POST', '/reports/query', { from: '2026-01-01', to: '2026-01-31', measures: ['sum', 'count'] })).totals).toEqual({ sum: -100, count: 1 });
    ok(await S.c('PUT', `/budgets/2026-01/${S.f.id}`, { limit: 10000, rollover: false }));
    expect(ok(await S.E('GET', '/budgets?month=2026-01'))[0].spent).toBe(800);
    const x = ok(await req(S.e.token, 'GET', '/api/me/export')).households[0];
    expect([x.accounts.length, x.transactions.length]).toEqual([1, 3]);
  });
  it('A03 writes: every involved account must be visible', async () => {
    const S = await setup(); await restrict(S, [S.a.id]);
    err(await S.E('POST', '/transactions', { type: 'expense', accountId: S.b.id, amount: 1, date: '2026-01-09', splits: [{ categoryId: S.f.id, amount: 1 }] }), 404, 'NOT_FOUND');
    err(await S.E('POST', '/transactions', { type: 'transfer', accountId: S.a.id, toAccountId: S.b.id, amount: 1, date: '2026-01-09' }), 404, 'NOT_FOUND');
    err(await S.E('PATCH', `/transactions/${S.ab.id}`, { note: 'x' }), 404, 'NOT_FOUND');
    err(await S.E('DELETE', `/transactions/${S.ba.id}`), 404, 'NOT_FOUND');
    err(await S.E('PATCH', `/transactions/${S.tb.id}`, { note: 'x' }), 404, 'NOT_FOUND');
    err(await S.E('PATCH', `/transactions/${S.ta.id}`, { accountId: S.b.id }), 404, 'NOT_FOUND');
    ok(await S.E('PATCH', `/transactions/${S.ta.id}`, { note: 'mine' }));
    err(await S.E('POST', '/rules', { name: 'r', priority: 1, conditions: [{ field: 'accountId', op: 'eq', value: S.b.id }], actions: [{ type: 'addTag', tag: 'x' }] }), 400, 'VALIDATION');   // как несуществующий счёт в правиле
    err(await S.E('POST', `/accounts/${S.b.id}/import`, { csv: 'date,amount,payee,note\n2026-01-01,-1,x,\n', incomeCategoryId: S.sal.id, expenseCategoryId: S.f.id }), 404, 'NOT_FOUND');
    err(await S.E('POST', `/accounts/${S.b.id}/reconcile`, { date: '2026-01-31', balance: 0 }), 404, 'NOT_FOUND');
    err(await S.E('POST', '/accounts', { name: 'hidden', currency: 'USD' }), 409, 'DUPLICATE_NAME');
    const mine = ok(await S.E('POST', '/accounts', { name: 'Mine', currency: 'USD' }), 201);
    expect(ok(await S.c('GET', '/members')).find((m: any) => m.userId === S.e.id).accounts).toEqual([S.a.id, mine.id].sort());
    ok(await S.E('POST', '/transactions', { type: 'transfer', accountId: S.a.id, toAccountId: mine.id, amount: 1, date: '2026-01-09' }), 201);
    err(await S.E('POST', '/recurring/run', { until: '2026-01-31' }), 403, 'FORBIDDEN');
    const ch = ok(await S.c('GET', '/changes?since=0')).changes.filter((c: any) => c.id === S.tb.id);
    const seqB = ch[0].seq; err(await S.E('POST', '/undo', { seq: seqB }), 404, 'NOT_FOUND');
    expect((await S.c('DELETE', `/transactions/${S.ab.id}`)).status).toBe(204);
  });
  it('A04 sync and changes feed; access change forces resync', async () => {
    const S = await setup(); const v = await member(S, 'viewer');
    const before = ok(await S.E('GET', '/changes?since=0')).cursor;
    const r = await restrict(S, [S.a.id]); void r;
    const all = ok(await S.c('GET', `/changes?since=${before}`)); expect(all.changes).toEqual([{ seq: before + 1, entity: 'access', id: S.e.id, deleted: false, data: { userId: S.e.id, accounts: [S.a.id], entities: 'all' } }]);
    expect(ok(await req(v.token, 'GET', `${S.H}/changes?since=${before}`)).changes.length).toBe(1);
    err(await S.E('GET', `/changes?since=${before}`), 410, 'RESYNC_REQUIRED');
    const full = ok(await S.E('GET', '/changes?since=0'));
    expect(full.changes.filter((c: any) => c.entity === 'account').map((c: any) => c.id)).toEqual([S.a.id]);
    expect(full.changes.some((c: any) => c.id === S.tb.id)).toBe(false); expect(full.cursor).toBe(before + 1);
    ok(await S.E('GET', `/changes?since=${full.cursor}`));
    const s = ok(await S.E('POST', '/sync', { clientId: 'e', ops: [
      { opId: '1', entity: 'transaction', action: 'update', id: S.tb.id, baseVersion: 1, data: { note: 'x' } },
      { opId: '2', entity: 'account', action: 'delete', id: S.b.id, baseVersion: 1 },
      { opId: '3', entity: 'transaction', action: 'update', id: S.ta.id, baseVersion: 1, data: { note: 'ok' } }] }));
    expect(s.results.map((x: any) => [x.status, x.code ?? null, x.entity === null])).toEqual([['rejected', 'NOT_FOUND', true], ['rejected', 'NOT_FOUND', true], ['applied', null, false]]);
    ok(await S.c('DELETE', `/transactions/${S.tb.id}`), 204);
    const d = ok(await S.E('GET', `/changes?since=${full.cursor}`)); expect(d.changes.find((c: any) => c.id === S.tb.id)).toMatchObject({ deleted: true, data: null });
  });
  it('A05 ownership transfer resets access to all', async () => {
    const S = await setup(); await restrict(S, [S.a.id]);
    ok(await S.c('POST', '/transfer-ownership', { userId: S.e.id }));
    expect(ok(await S.E('GET', '/accounts')).length).toBe(2); expect(ok(await S.c('GET', '/accounts')).length).toBe(2);
    expect(ok(await S.E('GET', '/members')).map((m: any) => m.accounts)).toEqual(['all', 'all']);
  });
});

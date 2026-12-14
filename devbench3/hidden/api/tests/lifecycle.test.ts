// ACCOUNT.md: передача владения, выход, экспорт, удаление пользователя, резервные копии.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req, user, fk, uuid } from './h';

describe('ownership', () => {
  it('Y01 transfer ownership and leave', async () => {
    const H = await hh('USD', 'plus'); const e = await member(H, 'editor'); const v = await member(H, 'viewer');
    err(await req(e.token, 'POST', H.H + '/transfer-ownership', { userId: e.id }), 403, 'FORBIDDEN');
    err(await H.c('POST', '/transfer-ownership', { userId: uuid() }), 404, 'NOT_FOUND');
    const r = ok(await H.c('POST', '/transfer-ownership', { userId: e.id })); expect(r.role).toBe('editor');
    const mem = ok(await H.c('GET', '/members')); expect(mem[0]).toMatchObject({ userId: e.id, role: 'owner' });
    expect(mem.find((m: any) => m.userId === H.u.id).role).toBe('editor');
    expect(ok(await req(e.token, 'GET', H.H + '/billing')).plan).toBe('plus');
    err(await req(e.token, 'POST', H.H + '/leave'), 409, 'OWNER_MUST_TRANSFER');
    expect((await req(v.token, 'POST', H.H + '/leave')).status).toBe(204); err(await req(v.token, 'GET', H.H), 404, 'NOT_FOUND');
    expect((await H.c('POST', '/leave')).status).toBe(204);
    expect(ok(await req(e.token, 'GET', H.H + '/members')).map((m: any) => m.userId)).toEqual([e.id]);
  });
});

describe('export and deletion', () => {
  it('Y02 export contains own data and only own conversations', async () => {
    const H = await hh('USD', 'plus'); const e = await member(H, 'editor'); const a = await H.acc('Exp'); const f = await H.cat('F'); await H.exp(a.id, f.id, 10, '2026-01-01');
    const mine = ok(await H.c('POST', '/assistant/conversations', {}), 201); ok(await H.c('POST', `/assistant/conversations/${mine.id}/messages`, { text: 'hi' }));
    const theirs = ok(await req(e.token, 'POST', H.H + '/assistant/conversations', {}), 201);
    const x = ok(await req(H.u.token, 'GET', '/api/me/export'));
    expect(x.user).toMatchObject({ id: H.u.id, email: H.u.email }); expect(Date.parse(x.user.createdAt)).not.toBeNaN();
    const hx = x.households.find((q: any) => q.id === H.h.id);
    expect(hx).toMatchObject({ name: 'Home', role: 'owner', baseCurrency: 'USD', timezone: 'UTC' });
    expect(hx.accounts.map((q: any) => q.name)).toEqual(['Exp']); expect(hx.transactions.length).toBe(1);
    expect(hx.conversations.map((q: any) => q.id)).toEqual([mine.id]); expect(hx.conversations[0].messages.length).toBe(2);
    expect(JSON.stringify(x)).not.toContain(theirs.id); expect(hx.audit).toBeUndefined();
  });
  it('Y03 delete user: password, owner must transfer, sole households removed, tokens revoked, email reusable', async () => {
    const shared = await hh('USD', 'free'); const u = await member(shared, 'editor');
    const own = ok(await req(u.token, 'POST', '/api/households', { name: 'Solo', baseCurrency: 'USD' }), 201);
    const team = ok(await req(u.token, 'POST', '/api/households', { name: 'Team', baseCurrency: 'USD' }), 201);
    const mate = await user(); ok(await req(u.token, 'POST', `/api/households/${team.id}/members`, { email: mate.email, role: 'viewer' }), 201);
    err(await req(u.token, 'DELETE', '/api/me', { password: 'nope-nope' }), 401, 'UNAUTHORIZED');
    const r = await req(u.token, 'DELETE', '/api/me', { password: 'password123' }); err(r, 409, 'OWNER_MUST_TRANSFER'); expect(r.body.error.households).toEqual([team.id]);
    ok(await req(u.token, 'POST', `/api/households/${team.id}/transfer-ownership`, { userId: mate.id }));
    ok(await shared.c('POST', '/accounts', { name: 'ByOwner', currency: 'USD' }), 201);
    ok(await req(u.token, 'POST', `${shared.H}/accounts`, { name: 'ByDeleted', currency: 'USD' }), 201);
    expect((await req(u.token, 'DELETE', '/api/me', { password: 'password123' })).status).toBe(204);
    err(await req(u.token, 'GET', '/api/me'), 401, 'UNAUTHORIZED');
    err(await req(null, 'POST', '/api/auth/login', { email: u.email, password: 'password123' }), 401, 'UNAUTHORIZED');
    expect(ok(await shared.c('GET', '/members')).map((m: any) => m.userId)).toEqual([shared.u.id]);
    expect(ok(await req(mate.token, 'GET', `/api/households/${team.id}/members`)).map((m: any) => m.userId)).toEqual([mate.id]);
    const again = ok(await req(null, 'POST', '/api/auth/register', { email: u.email, password: 'password123' }), 201);
    expect(again.user.id).not.toBe(u.id); err(await req(again.token, 'GET', `/api/households/${own.id}`), 404, 'NOT_FOUND');
    const au = ok(await shared.c('GET', '/audit?limit=1000')).entries;
    expect(au.find((e: any) => e.after?.name === 'ByDeleted').actor).toBe('deleted-user');
    expect(ok(await shared.c('GET', '/audit/verify')).ok).toBe(true);
    expect(ok(await shared.c('GET', '/accounts')).map((a: any) => a.name)).toEqual(['ByOwner', 'ByDeleted']);
  });
  it('Y04 deleting the only member of a paid household cancels the subscription immediately', async () => {
    const H = await hh('USD', 'plus'); const sid = ok(await H.c('GET', '/billing')).subscriptionId;
    expect((await req(H.u.token, 'DELETE', '/api/me', { password: 'password123' })).status).toBe(204);
    const log = await fk('GET', '/__paybill/log');
    const call = log.api.find((x: any) => x.path === `/v1/subscriptions/${sid}/cancel`); expect(call?.body).toEqual({ atPeriodEnd: false });
    expect(log.subscriptions.find((s: any) => s.id === sid).status).toBe('canceled');
  });
});

describe('backup', () => {
  async function rich() {
    const H = await hh('EUR', 'family'); const b = await member(H, 'editor');
    const cash = await H.acc('Cash', 'EUR', 1000); const usd = await H.acc('Dollars', 'USD', 500);
    for (let i = 0; i < 5; i++) await H.acc('Extra' + i);
    const food = await H.cat('Food'); const sal = await H.cat('Salary', 'income');
    ok(await H.c('PUT', '/rates/USD/2026-01-01', { rate: '0.920000' }));
    ok(await H.c('POST', '/rules', { name: 'pizza', priority: 3, conditions: [{ field: 'accountId', op: 'eq', value: cash.id }, { field: 'payee', op: 'contains', value: 'pizza' }], actions: [{ type: 'splitPercent', parts: [{ categoryId: food.id, percent: 100 }] }, { type: 'addTag', tag: 'pz' }] }), 201);
    const rr = ok(await H.c('POST', '/recurring', { template: { type: 'income', accountId: cash.id, amount: 300000, payee: 'Job', splits: [{ categoryId: sal.id, amount: 300000 }] }, startDate: '2026-01-25', frequency: 'monthly' }), 201);
    ok(await H.c('POST', '/recurring/run', { until: '2026-02-28' }));
    await H.exp(cash.id, food.id, 1250, '2026-02-02', { payee: 'Pizza', note: 'friday', tags: ['fun'], shared: { paidBy: H.u.id, mode: 'equal', parts: [{ userId: H.u.id }, { userId: b.id }] } });
    ok(await H.c('POST', '/transactions', { type: 'transfer', accountId: usd.id, toAccountId: cash.id, amount: 100, toAmount: 92, date: '2026-02-03' }), 201);
    ok(await H.c('PUT', `/budgets/2026-02/${food.id}`, { limit: 50000, rollover: true }));
    ok(await H.c('POST', '/settle/payments', { from: b.id, to: H.u.id, amount: 100, date: '2026-02-04' }), 201);
    void rr; return H;
  }
  function normalize(b: any) {
    const ids = new Map<string, string>(); let n = 0;
    const walk = (x: any): any => { if (Array.isArray(x)) return x.map(walk); if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
      if (typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(x)) { if (!ids.has(x)) ids.set(x, `#${n++}`); return ids.get(x); }
      if (typeof x === 'string' && /^\d{4}-\d{2}:[0-9a-f]{8}-/.test(x)) { const [m, id] = [x.slice(0, 7), x.slice(8)]; if (!ids.has(id)) ids.set(id, `#${n++}`); return `${m}:${ids.get(id)}`; }
      return x; };
    return walk(b);
  }
  it('Y05 backup → restore → backup round trip; free plan limits ignored on restore; ids are new', async () => {
    const H = await rich(); const b1 = ok(await H.c('GET', '/backup'));
    expect(b1.format).toBe('fb-backup/1'); expect(b1.household).toEqual({ name: 'Home', baseCurrency: 'EUR', timezone: 'UTC' });
    expect(b1.accounts.length).toBe(7); expect(b1.members).toBeUndefined();
    const other = await user();
    const r = ok(await req(other.token, 'POST', '/api/households/restore', b1), 201); expect(r.role).toBe('owner');
    const R = `/api/households/${r.id}`;
    expect(ok(await req(other.token, 'GET', R + '/billing')).plan).toBe('free');
    const accs = ok(await req(other.token, 'GET', R + '/accounts')); expect(accs.length).toBe(7);
    expect(accs.every((a: any) => !b1.accounts.some((o: any) => o.id === a.id) && a.version === 1)).toBe(true);
    expect(accs.find((a: any) => a.name === 'Cash').balance).toBe(1000 + 600000 - 1250 + 92);
    const b2 = ok(await req(other.token, 'GET', R + '/backup'));
    const e1 = JSON.parse(JSON.stringify(b1));
    for (const t of e1.transactions) if (t.shared) t.shared = null;           // участника B в новом бюджете нет → shared сброшен
    e1.settlements = [];
    const n1 = normalize(e1), n2 = normalize(b2);
    expect(n2).toEqual(n1);
    expect(ok(await req(other.token, 'POST', R + '/recurring/run', { until: '2026-02-28' })).created).toEqual([]);
    expect(ok(await req(other.token, 'GET', R + '/changes?since=0')).cursor).toBe(b2.accounts.length + b2.categories.length + b2.rules.length + b2.recurring.length + b2.transactions.length + b2.budgets.length + b2.settlements.length);
  });
  it('Y06 restore validates; nothing is created on error; backup is owner-only', async () => {
    const H = await rich(); const b = ok(await H.c('GET', '/backup')); const other = await user();
    const before = ok(await req(other.token, 'GET', '/api/me')).households.length;
    const broken = JSON.parse(JSON.stringify(b)); broken.transactions[0].accountId = uuid();
    for (const bad of [broken, { ...b, format: 'fb-backup/9' }, { ...b, accounts: 'x' }, { format: 'fb-backup/1' }]) err(await req(other.token, 'POST', '/api/households/restore', bad), 400, 'VALIDATION');
    expect(ok(await req(other.token, 'GET', '/api/me')).households.length).toBe(before);
    const ed = await member(H, 'editor'); err(await req(ed.token, 'GET', H.H + '/backup'), 403, 'FORBIDDEN');
  });
});

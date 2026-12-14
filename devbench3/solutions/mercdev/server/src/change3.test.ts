import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { T, HHApi } from './test/harness.js';

let t: T;
beforeAll(async () => {
  t = await new T().start();
});
afterAll(() => t.stop());

const withBooks = async (h: HHApi, name: string, framework: string, currency: string, taxId: string | null = null) => {
  const r = await h.post('/entities', { name, type: 'llc', taxId, residence: null });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  const b = await h.put(`/entities/${r.body.id}/books`, { framework, currency });
  if (b.status !== 200) throw new Error(JSON.stringify(b.body));
  return r.body.id as string;
};
const rate = (h: HHApi, cur: string, date: string, r: string) => h.put(`/rates/${cur}/${date}`, { rate: r });
const lease = (h: HHApi, e: string, extra: Record<string, unknown> = {}) =>
  h.post(`/entities/${e}/leases`, { name: 'Office', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 3, payment: 10000, annualRate: '12', ...extra });
const lines = (e: any) => e.lines.map((l: any) => [l.account, l.debit, l.credit, l.currency, l.currencyAmount]);

describe('CHANGE3.md: leases in the books currency', () => {
  it('recognises, schedules, posts and modifies a lease', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'Lessee', 'ru', 'RUB');
    const created = await lease(h, e);
    expect(created.status).toBe(201);
    const l = created.body;
    expect(l).toMatchObject({ entityId: e, currency: 'RUB', termMonths: 3, payment: 10000, annualRate: '12', initialLiability: 29410, modifications: [] });
    expect((await h.get(`/entities/${e}/leases`)).body).toEqual([l]);
    expect((await h.get(`/entities/${e}/leases/${l.id}`)).body).toEqual(l);

    const s = (await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body;
    expect(s).toMatchObject({ currency: 'RUB', initialLiability: 29410, rouCost: 29410 });
    expect(s.rows).toEqual([
      { n: 1, date: '2026-02-28', opening: 29410, interest: 294, payment: 10000, principal: 9706, closing: 19704, depreciation: 9803, entryId: null },
      { n: 2, date: '2026-03-31', opening: 19704, interest: 197, payment: 10000, principal: 9803, closing: 9901, depreciation: 9804, entryId: null },
      { n: 3, date: '2026-04-30', opening: 9901, interest: 99, payment: 10000, principal: 9901, closing: 0, depreciation: 9803, entryId: null },
    ]);
    const liab = async (d: string) => (await h.get(`/entities/${e}/leases/${l.id}/liability?date=${d}`)).body;
    expect(await liab('2026-01-15')).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
    expect(await liab('2026-01-31')).toEqual({ currency: 'RUB', balance: 29410, shortTerm: 29410, longTerm: 0 });
    expect(await liab('2026-03-01')).toEqual({ currency: 'RUB', balance: 19704, shortTerm: 19704, longTerm: 0 });
    expect((await h.get(`/entities/${e}/leases/${l.id}/liability`)).status).toBe(400);

    // modification needs exactly the elapsed periods posted
    const mod = { date: '2026-02-28', payment: 8000, annualRate: '12', termMonths: 4 };
    expect((await h.post(`/entities/${e}/leases/${l.id}/modify`, mod)).body.error.code).toBe('LEASE_PERIODS');
    expect((await h.post(`/entities/${e}/leases/${l.id}/modify`, { ...mod, date: '2026-03-01' })).status).toBe(400);
    expect((await h.post(`/entities/${e}/leases/${l.id}/modify`, { ...mod, termMonths: 1 })).status).toBe(400);

    expect((await h.post(`/entities/${e}/leases/post`, { through: 'x' })).status).toBe(400);
    const posted = (await h.post(`/entities/${e}/leases/post`, { through: '2026-02-28' })).body.entries;
    expect(posted.map((x: any) => [x.date, x.journal, x.label, x.pieceRef])).toEqual([
      ['2026-01-31', 'OD', 'Признание аренды Office', 'LS20260131'],
      ['2026-02-28', 'OD', 'Аренда Office 1', 'LS20260228'],
    ]);
    expect(lines(posted[0])).toEqual([['01', 29410, 0, 'RUB', 29410], ['76', 0, 29410, 'RUB', 29410]]);
    expect(lines(posted[1])).toEqual([
      ['91.02', 294, 0, 'RUB', 294], ['76', 0, 294, 'RUB', 294],
      ['76', 10000, 0, 'RUB', 10000], ['51', 0, 10000, 'RUB', 10000],
      ['91.02', 9803, 0, 'RUB', 9803], ['02', 0, 9803, 'RUB', 9803],
    ]);
    expect(posted[1].lines.every((x: any) => x.partnerId === null && x.label === 'Аренда Office 1')).toBe(true);
    expect((await h.post(`/entities/${e}/leases/post`, { through: '2026-02-28' })).body.entries).toEqual([]);

    const m = await h.post(`/entities/${e}/leases/${l.id}/modify`, mod);
    expect(m.status).toBe(200);
    expect(m.body.termMonths).toBe(3);
    expect(m.body.modifications).toEqual([{ ...mod, liability: 23528, difference: 3824, entryId: expect.any(String) }]);
    const me = (await h.get(`/entities/${e}/entries?from=2026-02-28&to=2026-02-28`)).body.find((x: any) => x.id === m.body.modifications[0].entryId);
    expect(me).toMatchObject({ label: 'Модификация аренды Office', pieceRef: 'LM20260228', journal: 'OD' });
    expect(lines(me)).toEqual([['01', 3824, 0, 'RUB', 3824], ['76', 0, 3824, 'RUB', 3824]]);

    const s2 = (await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body.rows;
    expect(s2[0]).toEqual({ ...s.rows[0], entryId: posted[1].id });
    expect(s2.slice(1).map((x: any) => [x.n, x.opening, x.interest, x.payment, x.principal, x.closing, x.depreciation])).toEqual([
      [2, 23528, 235, 8000, 7765, 15763, 7810],
      [3, 15763, 158, 8000, 7842, 7921, 7811],
      [4, 7921, 79, 8000, 7921, 0, 7810],
    ]);
    expect((await h.post(`/entities/${e}/leases/${l.id}/modify`, { ...mod, date: '2026-01-31' })).status).toBe(400);

    const all = (await h.post(`/entities/${e}/leases/post`, { through: '2026-12-31' })).body.entries;
    expect(all.map((x: any) => x.label)).toEqual(['Аренда Office 2', 'Аренда Office 3', 'Аренда Office 4']);
    const tb = (await h.get(`/entities/${e}/trial-balance?from=2026-01-01&to=2026-12-31`)).body.rows;
    expect(tb.find((x: any) => x.code === '76')).toMatchObject({ closingDebit: 0, closingCredit: 0 });
    // asset fully depreciated: 01 debit equals 02 credit
    expect(tb.find((x: any) => x.code === '01').closingDebit).toBe(tb.find((x: any) => x.code === '02').closingCredit);

    // backup / restore keeps leases, modifications and posted entry references
    const b1 = (await h.get('/backup')).body;
    expect(b1.leases).toHaveLength(1);
    const res = await t.req('POST', '/api/households/restore', b1, h.token);
    expect(res.status).toBe(201);
    const h2 = new HHApi(t, h.token, res.body.id, h.user);
    const e2 = (await h2.get('/entities')).body[0].id;
    const [l2] = (await h2.get(`/entities/${e2}/leases`)).body;
    const s3 = (await h2.get(`/entities/${e2}/leases/${l2.id}/schedule`)).body.rows;
    const ids = new Set((await h2.get(`/entities/${e2}/entries`)).body.map((x: any) => x.id));
    expect(s3.map(({ entryId: _id, ...x }: any) => x)).toEqual((await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body.rows.map(({ entryId: _id, ...x }: any) => x));
    expect(s3.every((x: any) => ids.has(x.entryId))).toBe(true);
    expect(ids.has(l2.modifications[0].entryId)).toBe(true);
    const b2 = (await h2.get('/backup')).body;
    // restored leases start at version 1 (CHANGE4.md §4)
    expect(b2.leases.map(({ id: _i, entityId: _e, posted: _p, version: _v, modifications: m2, ...x }: any) => ({ ...x, m: m2.map(({ entryId: _x, ...y }: any) => y) })))
      .toEqual(b1.leases.map(({ id: _i, entityId: _e, posted: _p, version: _v, modifications: m1, ...x }: any) => ({ ...x, m: m1.map(({ entryId: _x, ...y }: any) => y) })));
    expect((await t.req('POST', '/api/households/restore', { ...b1, leases: {} }, h.token)).status).toBe(400);
  });
});

describe('CHANGE3.md: foreign-currency lease', () => {
  it('posts currency lines and derecognises on a negative modification', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'L', 'ru', 'RUB');
    await h.post(`/entities/${e}/chart`, { code: '76.01', name: 'Lease USD', currency: 'USD' });
    await h.post(`/entities/${e}/chart`, { code: '52.01', name: 'Bank USD', currency: 'USD' });
    await h.post(`/entities/${e}/chart`, { code: '52.02', name: 'Bank EUR', currency: 'EUR' });
    expect((await lease(h, e, { liabilityAccount: '76.01', cashAccount: '51' })).status).toBe(400);
    expect((await lease(h, e, { liabilityAccount: '76.01', cashAccount: '52.02' })).status).toBe(400);
    const l = (await lease(h, e, { liabilityAccount: '76.01', cashAccount: '52.01', startDate: '2026-01-10', termMonths: 2, payment: 1000, annualRate: '0' })).body;
    expect(l).toMatchObject({ currency: 'USD', initialLiability: 2000 });
    expect((await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-10' });
    expect((await h.get(`/entities/${e}/leases/${l.id}/liability?date=2026-02-01`)).body.error.code).toBe('RATE_MISSING');
    expect((await h.post(`/entities/${e}/leases/post`, { through: '2026-02-10' })).body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-10' });
    await rate(h, 'USD', '2026-01-01', '90');
    expect((await h.post(`/entities/${e}/leases/post`, { through: '2026-02-10' })).status).toBe(200);
    await rate(h, 'USD', '2026-02-01', '91');
    expect((await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body.rouCost).toBe(180000);

    // Earlier call succeeded with the January rate only: rows already posted are not reposted
    const ent = (await h.get(`/entities/${e}/entries`)).body;
    expect(lines(ent[0])).toEqual([['01', 180000, 0, 'RUB', 180000], ['76.01', 0, 180000, 'USD', 2000]]);
    expect(lines(ent[1])).toEqual([['76.01', 90000, 0, 'USD', 1000], ['52.01', 0, 90000, 'USD', 1000], ['91.02', 90000, 0, 'RUB', 90000], ['02', 0, 90000, 'RUB', 90000]]);

    const m = await h.post(`/entities/${e}/leases/${l.id}/modify`, { date: '2026-02-10', payment: 1, annualRate: '0', termMonths: 2 });
    expect(m.body.modifications[0]).toMatchObject({ liability: 1, difference: -999 });
    const me = (await h.get(`/entities/${e}/entries`)).body.find((x: any) => x.id === m.body.modifications[0].entryId);
    // Δb = R(999 × 91) = 90909 > CA = 90000 → the excess goes to 91.01
    expect(lines(me)).toEqual([['76.01', 90909, 0, 'USD', 999], ['01', 0, 90000, 'RUB', 90000], ['91.01', 0, 909, 'RUB', 909]]);
    const rows = (await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body.rows;
    expect(rows[1]).toMatchObject({ opening: 1, payment: 1, closing: 0, depreciation: 0 });
    const last = (await h.post(`/entities/${e}/leases/post`, { through: '2026-03-31' })).body.entries;
    expect(lines(last[0])).toEqual([['76.01', 91, 0, 'USD', 1], ['52.01', 0, 91, 'USD', 1]]);
  });
});

describe('CHANGE3.md: access and checks', () => {
  it('rejects fr books, missing books, viewers, non-leaf accounts and closed years', async () => {
    const h = await t.hh('RUB');
    const fr = await withBooks(h, 'F', 'fr', 'EUR', '443061841');
    expect((await h.get(`/entities/${fr}/leases`)).body.error.code).toBe('UNSUPPORTED');
    expect((await h.post(`/entities/${fr}/leases/post`, { through: '2026-01-01' })).status).toBe(422);
    const bare = (await h.post('/entities', { name: 'Bare', type: 'llc', taxId: null, residence: null })).body.id;
    expect((await h.get(`/entities/${bare}/leases`)).status).toBe(404);

    const e = await withBooks(h, 'R', 'ru', 'RUB');
    for (const bad of [{ name: '' }, { assetAccount: '02' }, { liabilityAccount: '60' }, { cashAccount: '50' }, { termMonths: 0 }, { termMonths: 601 }, { payment: 0 }, { annualRate: '5.12345' }, { annualRate: 5 }, { startDate: '2026-02-30' }])
      expect((await lease(h, e, bad)).status).toBe(400);
    await h.post(`/entities/${e}/chart`, { code: '01.01', name: 'ROU' });
    expect((await lease(h, e)).status).toBe(400);
    expect((await h.get(`/entities/${e}/leases/00000000-0000-4000-8000-000000000000`)).status).toBe(404);
    const v = await t.user();
    await h.post('/members', { email: v.email, role: 'viewer' });
    expect((await lease(h.as(v.token), e, { assetAccount: '01.01' })).status).toBe(403);

    const l = (await lease(h, e, { assetAccount: '01.01', startDate: '2025-06-15' })).body;
    await h.post(`/entities/${e}/chart`, { code: '02.01', name: 'Dep' });
    expect((await h.post(`/entities/${e}/leases/post`, { through: '2026-12-31' })).body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '02' });
    expect((await h.post(`/entities/${e}/leases/post`, { through: '2026-12-31' })).status).toBe(422);
    const e2 = await withBooks(h, 'R2', 'ru', 'RUB');
    await lease(h, e2, { startDate: '2025-06-15' });
    await h.post(`/entities/${e2}/close-year`, { year: 2025 });
    expect((await h.post(`/entities/${e2}/leases/post`, { through: '2026-12-31' })).body.error.code).toBe('YEAR_CLOSED');
    expect((await h.get(`/entities/${e}/entries`)).body).toEqual([]);
    expect((await h.get(`/entities/${e}/leases/${l.id}/schedule`)).body.rows.every((x: any) => x.entryId === null)).toBe(true);
  });
});

describe('CHANGE3.md: migration', () => {
  it('starts on a previous-version DATA_DIR without changing its data', async () => {
    const t2 = await new T().start();
    const h = await t2.hh('RUB');
    const e = await withBooks(h, 'R', 'ru', 'RUB');
    await h.post(`/entities/${e}/chart`, { code: '52.01', name: 'USD', currency: 'USD' });
    await rate(h, 'USD', '2026-01-01', '90');
    await h.post(`/entities/${e}/entries`, { date: '2026-01-10', journal: 'OD', label: 'x', pieceRef: 'x', lines: [{ account: '52.01', debit: 100, credit: 0 }, { account: '80', debit: 0, credit: 9000 }] });
    t2.run.app.db.db.exec('DROP TABLE leases');
    const snap = async (x: HHApi) => ({
      entries: (await x.get(`/entities/${e}/entries`)).body,
      chart: (await x.get(`/entities/${e}/chart`)).body,
      tb: (await x.get(`/entities/${e}/trial-balance?from=2026-01-01&to=2026-12-31`)).body,
      cursor: (await x.get('/changes?since=0')).body.cursor,
      audit: (await x.get('/audit/verify')).body,
    });
    const before = await snap(h);
    const dir = t2.dir;
    await t2.stop(true);
    const t3 = await new T().start({}, dir);
    const h3 = new HHApi(t3, h.token, h.hid, h.user);
    expect(await snap(h3)).toEqual(before);
    expect((await h3.get(`/entities/${e}/leases`)).body).toEqual([]);
    expect((await lease(h3, e)).status).toBe(201);
    await t3.stop();
  });
});

describe('entity deletion keeps accounting data consistent', () => {
  it('refuses to delete an entity with books or referenced as an entry partner', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'Books', 'ru', 'RUB');
    const p = (await h.post('/entities', { name: 'Partner', type: 'llc', taxId: null, residence: null })).body.id;
    await h.post(`/entities/${e}/entries`, { date: '2026-01-10', journal: 'OD', label: 'x', pieceRef: 'x', lines: [{ account: '62', debit: 100, credit: 0, partnerId: p }, { account: '90.01', debit: 0, credit: 100 }] });
    expect((await h.del(`/entities/${e}`)).body.error.code).toBe('IN_USE');
    expect((await h.del(`/entities/${p}`)).body.error.code).toBe('IN_USE');
    const free = (await h.post('/entities', { name: 'Free', type: 'llc', taxId: null, residence: null })).body.id;
    expect((await h.del(`/entities/${free}`)).status).toBe(204);
    const sync = await h.post('/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'entity', action: 'delete', id: e, baseVersion: 1 }] });
    expect(sync.body.results[0]).toMatchObject({ status: 'rejected', code: 'IN_USE' });
    const b = (await h.get('/backup')).body;
    expect((await t.req('POST', '/api/households/restore', b, h.token)).status).toBe(201);
  });
});

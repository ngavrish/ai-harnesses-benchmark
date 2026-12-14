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

type U = Awaited<ReturnType<typeof newUser>>;

function familyPlan(hid: string): void {
  const sub = {
    id: 'sub_1', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1,
  };
  db().immediate(() => db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v", hid, JSON.stringify(sub)));
}

async function setup() {
  const r = await newHousehold(ts.base, 'RUB');
  familyPlan(r.hid);
  return r;
}

async function entity(u: U, H: string, name: string, taxId: string | null = null): Promise<string> {
  const r = await u.post(`${H}/entities`, { name, type: 'llc', taxId });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

// ------------------------------------------------------------------ independent exact arithmetic (BigInt)

/** R(n/d): half away from zero */
function rq(n: bigint, d: bigint): number {
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const a = n < 0n ? -n : n;
  const q = (2n * a + d) / (2n * d);
  return Number(n < 0n ? -q : q);
}

/** monthly rate as N / Dn */
function rateParts(rate: string): [bigint, bigint] {
  const [i, f = ''] = rate.split('.');
  return [BigInt(i + f), 1200n * 10n ** BigInt(f.length)];
}

/** R(Σ_{i=1..m} P / (1 + r)^i) by summation over a common denominator */
function pvSum(P: number, rate: string, m: number): number {
  const [N, Dn] = rateParts(rate);
  const A = Dn + N;
  let num = 0n;
  for (let i = 1; i <= m; i++) num += BigInt(P) * Dn ** BigInt(i) * A ** BigInt(m - i);
  return rq(num, A ** BigInt(m));
}

function addM(date: string, k: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  const ny = Math.floor(t / 12), nm = t % 12;
  const dim = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${String(ny).padStart(4, '0')}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, dim)).padStart(2, '0')}`;
}

interface XRow { n: number; date: string; opening: number; interest: number; payment: number; principal: number; closing: number; depreciation: number }

function seg(start: string, from: number, T: number, opening: number, rate: string, P: number): XRow[] {
  const [N, Dn] = rateParts(rate);
  const out: XRow[] = [];
  for (let k = from + 1; k <= T; k++) {
    const interest = rq(BigInt(opening) * N, Dn);
    const payment = k === T ? opening + interest : Math.min(P, opening + interest);
    const closing = opening + interest - payment;
    out.push({ n: k, date: addM(start, k), opening, interest, payment, principal: payment - interest, closing, depreciation: 0 });
    opening = closing;
  }
  return out;
}

const lin = (base: number, i: number, m: number): number => rq(BigInt(base) * BigInt(i), BigInt(m)) - rq(BigInt(base) * BigInt(i - 1), BigInt(m));
const withDep = (rows: XRow[], base: number): XRow[] => rows.map((r, i) => ({ ...r, depreciation: lin(base, i + 1, rows.length) }));
const sum = (xs: number[]): number => xs.reduce((s, x) => s + x, 0);

const L = (account: string, debit: number, credit: number, label: string, currency = 'RUB', currencyAmount = debit + credit) =>
  ({ account, debit, credit, label, partnerId: null, currency, currencyAmount });

const countEntries = (hid: string): number => db().get<{ c: number }>('SELECT COUNT(*) AS c FROM acc_entries WHERE hid = ?', hid)!.c;
const leaseState = (hid: string) => ({
  leases: db().all('SELECT * FROM fo_leases WHERE hid = ? ORDER BY ord', hid),
  posted: db().all('SELECT * FROM fo_lease_posted WHERE hid = ? ORDER BY lease_id, n', hid),
  entries: countEntries(hid),
});

// ------------------------------------------------------------------ tests

describe('leases (ru, RUB)', () => {
  it('create, validate, access, schedule, liability, post, modify (Δ>0, Δ<0), backup/restore', async () => {
    const { u, H, hid } = await setup();
    const ru = await entity(u, H, 'OOO');
    const E = `${H}/entities/${ru}`;
    expect((await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);
    for (const [code, name] of [['76.01', 'Аренда'], ['01.01', 'ППА']]) expect((await u.post(`${E}/chart`, { code, name })).status).toBe(201);

    // matrix example: 10000 at 12 % for 12 months → R(PV) = 112551
    expect(pvSum(10000, '12', 12)).toBe(112551);

    const A = { name: 'Office', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', startDate: '2026-01-31', termMonths: 24, payment: 10000, annualRate: '12' };
    // validation
    const bads: unknown[] = [
      [], { ...A, name: '' }, { ...A, name: 'x'.repeat(101) }, { ...A, name: 'a|b' },
      { ...A, assetAccount: '01' }, { ...A, assetAccount: '51' }, { ...A, assetAccount: '01.99' }, { ...A, liabilityAccount: '76' },
      { ...A, liabilityAccount: '60' }, { ...A, cashAccount: '50' }, { ...A, cashAccount: 51 },
      { ...A, startDate: '2026-02-30' }, { ...A, startDate: null },
      { ...A, termMonths: 0 }, { ...A, termMonths: 601 }, { ...A, termMonths: 1.5 }, { ...A, termMonths: '12' },
      { ...A, payment: 0 }, { ...A, payment: -5 }, { ...A, payment: 1.5 },
      { ...A, annualRate: '1.23456' }, { ...A, annualRate: '123' }, { ...A, annualRate: 12 }, { ...A, annualRate: '12.' }, { ...A, annualRate: '-1' },
    ];
    for (const b of bads) expect((await u.post(`${E}/leases`, b)).status, JSON.stringify(b)).toBe(400);
    expect((await u.post(`${E}/leases`, { ...A, name: 'x'.repeat(100) })).status).toBe(201); // boundary ok
    // (that lease is removed again to keep the scenario focused)
    db().immediate(() => {
      db().run('DELETE FROM fo_leases WHERE hid = ?', hid);
      db().run("DELETE FROM ent WHERE hid = ? AND type = 'lease'", hid);
    });

    const ca = await u.post(`${E}/leases`, A);
    expect(ca.status, JSON.stringify(ca.body)).toBe(201);
    const IL = pvSum(10000, '12', 24);
    expect(ca.body).toEqual({ id: ca.body.id, entityId: ru, ...A, currency: 'RUB', initialLiability: IL, modifications: [], postedThrough: null, version: 1 });
    expect(Object.keys(ca.body)).toEqual([
      'id', 'entityId', 'name', 'assetAccount', 'liabilityAccount', 'cashAccount', 'currency', 'startDate', 'termMonths', 'payment', 'annualRate',
      'initialLiability', 'modifications', 'postedThrough', 'version',
    ]);
    const aid = ca.body.id as string;
    const B = { name: 'Car', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', startDate: '2026-02-28', termMonths: 3, payment: 5000, annualRate: '0' };
    const cb = await u.post(`${E}/leases`, B);
    expect(cb.body.initialLiability).toBe(15000);
    const bid = cb.body.id as string;
    expect((await u.get(`${E}/leases`)).body).toEqual([ca.body, cb.body]);
    expect((await u.get(`${E}/leases/${aid}`)).body).toEqual(ca.body);
    expect((await u.get(`${E}/leases/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await u.get(`${E}/leases/${crypto.randomUUID()}/schedule`)).status).toBe(404);

    // access: viewer reads, cannot write
    const viewer = await newUser(ts.base);
    await u.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    expect((await viewer.get(`${E}/leases`)).status).toBe(200);
    expect((await viewer.post(`${E}/leases`, A)).status).toBe(403);
    expect((await viewer.post(`${E}/leases/post`, { through: '2026-12-31' })).status).toBe(403);
    expect((await viewer.post(`${E}/leases/${aid}/modify`, {})).status).toBe(403);
    // unknown entity / no books → 404
    expect((await u.get(`${H}/entities/${crypto.randomUUID()}/leases`)).status).toBe(404);
    const nob = await entity(u, H, 'No books');
    expect((await u.get(`${H}/entities/${nob}/leases`)).status).toBe(404);
    expect((await u.post(`${H}/entities/${nob}/leases`, A)).status).toBe(404);
    // books IN_USE
    expect((await u.put(`${E}/books`, { framework: 'ru', currency: 'USD' })).status).toBe(409);

    // schedule
    const rowsA = withDep(seg(A.startDate, 0, 24, IL, '12', 10000), IL);
    const s1 = await u.get(`${E}/leases/${aid}/schedule`);
    expect(s1.status).toBe(200);
    expect(s1.body).toEqual({ currency: 'RUB', initialLiability: IL, rouCost: IL, rows: rowsA.map((r) => ({ ...r, entryId: null })) });
    expect(s1.body.rows[0].date).toBe('2026-02-28');
    expect(s1.body.rows[1].date).toBe('2026-03-31');
    expect(s1.body.rows[23].closing).toBe(0);
    expect(sum(s1.body.rows.map((r: XRow) => r.depreciation))).toBe(IL);
    expect(Object.keys(s1.body.rows[0])).toEqual(['n', 'date', 'opening', 'interest', 'payment', 'principal', 'closing', 'depreciation', 'entryId']);
    const rowsB = withDep(seg(B.startDate, 0, 3, 15000, '0', 5000), 15000);
    expect(rowsB.map((r) => [r.interest, r.payment, r.depreciation])).toEqual([[0, 5000, 5000], [0, 5000, 5000], [0, 5000, 5000]]);
    expect((await u.get(`${E}/leases/${bid}/schedule`)).body.rows).toEqual(rowsB.map((r) => ({ ...r, entryId: null })));

    // liability
    const liab = (d?: string) => u.get(`${E}/leases/${aid}/liability${d === undefined ? '' : `?date=${d}`}`);
    expect((await liab()).status).toBe(400);
    expect((await liab('2026-13-01')).status).toBe(400);
    expect((await liab('2026-01-30')).body).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
    const shortOf = (d: string) => sum(rowsA.filter((r) => r.date > d && r.date <= addM(d, 12)).map((r) => r.principal));
    {
      const st = Math.min(IL, shortOf('2026-01-31'));
      expect((await liab('2026-01-31')).body).toEqual({ currency: 'RUB', balance: IL, shortTerm: st, longTerm: IL - st });
      expect(IL - st).toBeGreaterThan(0);
    }
    {
      const bal = rowsA[0].closing;
      const st = Math.min(bal, shortOf('2026-03-15'));
      expect(st).toBe(sum(rowsA.slice(1, 13).map((r) => r.principal)));
      expect((await liab('2026-03-15')).body).toEqual({ currency: 'RUB', balance: bal, shortTerm: st, longTerm: bal - st });
    }
    expect((await liab('2028-02-01')).body).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });

    // post: validation, then through 2026-04-30
    expect((await u.post(`${E}/leases/post`, { through: '2026-04-31' })).status).toBe(400);
    expect((await u.post(`${E}/leases/post`, {})).status).toBe(400);
    const p1 = await u.post(`${E}/leases/post`, { through: '2026-04-30' });
    expect(p1.status, JSON.stringify(p1.body)).toBe(200);
    const got = p1.body.entries.map((e: any) => [e.pieceRef, e.label]);
    expect(got).toEqual([
      ['LS20260131', 'Признание аренды Office'],
      ['LS20260228', 'Аренда Office 1'],
      ['LS20260228', 'Признание аренды Car'],
      ['LS20260328', 'Аренда Car 1'],
      ['LS20260331', 'Аренда Office 2'],
      ['LS20260428', 'Аренда Car 2'],
      ['LS20260430', 'Аренда Office 3'],
    ]);
    for (const e of p1.body.entries) expect(e).toMatchObject({ journal: 'OD', reversalOf: null, entityId: ru });
    {
      const lb = 'Признание аренды Office';
      expect(p1.body.entries[0].lines).toEqual([L('01.01', IL, 0, lb), L('76.01', 0, IL, lb)]);
      expect(p1.body.entries[0].date).toBe('2026-01-31');
      const r1 = rowsA[0], l1 = 'Аренда Office 1';
      expect(p1.body.entries[1].lines).toEqual([
        L('91.02', r1.interest, 0, l1), L('76.01', 0, r1.interest, l1),
        L('76.01', r1.payment, 0, l1), L('51', 0, r1.payment, l1),
        L('91.02', r1.depreciation, 0, l1), L('02', 0, r1.depreciation, l1),
      ]);
      // zero interest pair omitted
      const lc = 'Аренда Car 1';
      expect(p1.body.entries[3].lines).toEqual([L('76.01', 5000, 0, lc), L('51', 0, 5000, lc), L('91.02', 5000, 0, lc), L('02', 0, 5000, lc)]);
    }
    const sched = async () => (await u.get(`${E}/leases/${aid}/schedule`)).body;
    const s2 = await sched();
    expect(s2.rows.slice(0, 3).map((r: any) => r.entryId)).toEqual([p1.body.entries[1].id, p1.body.entries[4].id, p1.body.entries[6].id]);
    expect(s2.rows[3].entryId).toBeNull();
    // repeat → nothing new, ids unchanged
    expect((await u.post(`${E}/leases/post`, { through: '2026-04-30' })).body).toEqual({ entries: [] });
    expect(await sched()).toEqual(s2);

    // modify: checks in order, nothing written on errors
    const before = leaseState(hid);
    const M = { date: '2026-04-30', payment: 12000, annualRate: '10', termMonths: 30 };
    for (const b of [
      [], { ...M, date: '2026-04-15' }, { ...M, date: '2026-01-31' }, { ...M, date: '2028-01-31' }, { ...M, termMonths: 3 },
      { ...M, termMonths: 601 }, { ...M, payment: 0 }, { ...M, annualRate: '1.23456' }, { ...M, date: undefined },
    ]) expect((await u.post(`${E}/leases/${aid}/modify`, b)).status, JSON.stringify(b)).toBe(400);
    // d_2 / d_4 are schedule dates but rows posted ≠ 1..j
    expect((await u.post(`${E}/leases/${aid}/modify`, { ...M, date: '2026-03-31' })).status).toBe(409);
    const lp = await u.post(`${E}/leases/${aid}/modify`, { ...M, date: '2026-05-31' });
    expect(lp.status).toBe(409);
    expect(lp.body.error.code).toBe('LEASE_PERIODS');
    expect((await u.post(`${E}/leases/${crypto.randomUUID()}/modify`, M)).status).toBe(404);
    expect(leaseState(hid)).toEqual(before);

    // Δ > 0 at j = 3
    const j1 = 3, m1 = 27;
    const L1 = pvSum(12000, '10', m1);
    const d1 = L1 - rowsA[j1 - 1].closing;
    expect(d1).toBeGreaterThan(0);
    const mod1 = await u.post(`${E}/leases/${aid}/modify`, M);
    expect(mod1.status, JSON.stringify(mod1.body)).toBe(200);
    expect(mod1.body.modifications).toEqual([{ ...M, liability: L1, difference: d1, entryId: expect.any(String) }]);
    expect(Object.keys(mod1.body.modifications[0])).toEqual(['date', 'payment', 'annualRate', 'termMonths', 'liability', 'difference', 'entryId']);
    expect(mod1.body).toEqual({ ...ca.body, modifications: mod1.body.modifications, postedThrough: '2026-04-30', version: 3 });
    expect((await u.get(`${E}/leases/${aid}`)).body).toEqual(mod1.body);
    const e1 = (await u.get(`${E}/entries/${mod1.body.modifications[0].entryId}`)).body;
    const lm1 = 'Модификация аренды Office';
    expect(e1).toMatchObject({ journal: 'OD', date: '2026-04-30', label: lm1, pieceRef: 'LM20260430' });
    expect(e1.lines).toEqual([L('01.01', d1, 0, lm1), L('76.01', 0, d1, lm1)]);
    const CA1 = IL - sum(rowsA.slice(0, j1).map((r) => r.depreciation));
    const CA1p = CA1 + d1;
    const rowsA2 = [...rowsA.slice(0, j1), ...withDep(seg(A.startDate, j1, 30, L1, '10', 12000), CA1p)];
    const s3 = await sched();
    expect(s3.rows.map(({ entryId: _e, ...r }: any) => r)).toEqual(rowsA2);
    expect(s3.rows.slice(0, 3)).toEqual(s2.rows.slice(0, 3));
    expect(s3.rows).toHaveLength(30);
    expect(s3.rows[29].closing).toBe(0);
    expect(s3.rows[3].opening).toBe(L1);

    // backup while the modified lease still has unposted rows (4..30); restored below
    const backup = (await u.get(`${H}/backup`)).body;
    const midLeases = (await u.get(`${E}/leases`)).body;
    const midSched = [s3, (await u.get(`${E}/leases/${bid}/schedule`)).body];
    expect(backup.leases).toHaveLength(2);
    expect(backup.leases[0]).toEqual({
      ...midLeases[0], posted: [{ n: 0, entryId: p1.body.entries[0].id }, ...s3.rows.slice(0, 3).map((r: any) => ({ n: r.n, entryId: r.entryId }))],
    });

    // post rows 4..5 (and Car row 3), then Δ < 0 at j = 5 with overflow to 91.01
    const p2 = await u.post(`${E}/leases/post`, { through: '2026-06-30' });
    expect(p2.body.entries.map((e: any) => e.label)).toEqual(['Аренда Car 3', 'Аренда Office 4', 'Аренда Office 5']);
    const j2 = 5;
    const L2 = pvSum(1, '0', 1);
    expect(L2).toBe(1);
    const d2 = L2 - rowsA2[j2 - 1].closing;
    const CA2 = IL + d1 - sum(rowsA2.slice(0, j2).map((r) => r.depreciation));
    const db2 = -d2;
    expect(db2).toBeGreaterThan(CA2); // overflow beyond the carrying amount
    const mod2 = await u.post(`${E}/leases/${aid}/modify`, { date: '2026-06-30', payment: 1, annualRate: '0', termMonths: 6 });
    expect(mod2.status, JSON.stringify(mod2.body)).toBe(200);
    expect(mod2.body.modifications[1]).toEqual({ date: '2026-06-30', payment: 1, annualRate: '0', termMonths: 6, liability: 1, difference: d2, entryId: expect.any(String) });
    const e2 = (await u.get(`${E}/entries/${mod2.body.modifications[1].entryId}`)).body;
    expect(e2.pieceRef).toBe('LM20260630');
    expect(e2.lines).toEqual([L('76.01', db2, 0, lm1), L('01.01', 0, CA2, lm1), L('91.01', 0, db2 - CA2, lm1)]);
    const s4 = await sched();
    expect(s4.rows).toHaveLength(6);
    expect(s4.rows.slice(0, 5)).toEqual(s3.rows.slice(0, 5).map((r: any, i: number) => ({ ...r, entryId: s4.rows[i].entryId })));
    expect(s4.rows[5]).toEqual({ n: 6, date: '2026-07-31', opening: 1, interest: 0, payment: 1, principal: 1, closing: 0, depreciation: 0, entryId: null });
    // a third modification on the last row is not possible (j < n)
    expect((await u.post(`${E}/leases/${aid}/modify`, { date: '2026-07-31', payment: 1, annualRate: '0', termMonths: 7 })).status).toBe(400);
    const p3 = await u.post(`${E}/leases/post`, { through: '2026-12-31' });
    expect(p3.body.entries).toHaveLength(1);
    expect(p3.body.entries[0].lines).toEqual([L('76.01', 1, 0, 'Аренда Office 6'), L('51', 0, 1, 'Аренда Office 6')]);

    // restore the backup taken after the first modification
    const restored = await u.post('/api/households/restore', backup);
    expect(restored.status, JSON.stringify(restored.body)).toBe(201);
    const H2 = `/api/households/${restored.body.id}`;
    const ru2 = (await u.get(`${H2}/entities`)).body.find((x: any) => x.name === 'OOO').id;
    const E2 = `${H2}/entities/${ru2}`;
    const tag = async (base: string) => new Map<string, string>((await u.get(`${base}/entries`)).body.map((e: any) => [e.id, `${e.pieceRef}|${e.label}`]));
    const t1 = await tag(E), t2 = await tag(E2);
    const norm = (t: Map<string, string>, x: any): any =>
      JSON.parse(JSON.stringify(x), (k, v) => (k === 'entryId' && v !== null ? t.get(v) : k === 'id' || k === 'entityId' || k === 'version' ? undefined : v));
    const leases2 = (await u.get(`${E2}/leases`)).body;
    expect(leases2.map((l: any) => l.entityId)).toEqual([ru2, ru2]);
    expect(leases2.map((l: any) => l.id)).not.toContain(aid);
    expect(leases2.map((l: any) => [l.version, l.postedThrough])).toEqual([[1, '2026-04-30'], [1, '2026-04-28']]);
    expect(norm(t2, leases2)).toEqual(norm(t1, midLeases));
    expect(norm(t2, leases2)[0].modifications.map((m: any) => m.entryId)).toEqual(['LM20260430|Модификация аренды Office']);
    const sched2 = [
      (await u.get(`${E2}/leases/${leases2[0].id}/schedule`)).body,
      (await u.get(`${E2}/leases/${leases2[1].id}/schedule`)).body,
    ];
    for (let i = 0; i < 2; i++) expect(norm(t2, sched2[i])).toEqual(norm(t1, midSched[i]));
    expect(sched2[0].rows.slice(0, 3).every((r: any) => r.entryId !== null)).toBe(true);
    expect(sched2[0].rows.slice(3).every((r: any) => r.entryId === null)).toBe(true);
    expect(sched2[1].rows.map((r: any) => r.entryId === null)).toEqual([false, false, true]);
    // posting on the restored household posts the unposted rows with the same amounts as the original (p2)
    const shape = (es: any[]) => es.map((e: any) => ({ date: e.date, journal: e.journal, label: e.label, pieceRef: e.pieceRef, lines: e.lines }));
    const rp = await u.post(`${E2}/leases/post`, { through: '2026-06-30' });
    expect(rp.status, JSON.stringify(rp.body)).toBe(200);
    expect(shape(rp.body.entries)).toEqual(shape(p2.body.entries));
    const sched2b = (await u.get(`${E2}/leases/${leases2[0].id}/schedule`)).body;
    expect(sched2b.rows.slice(3, 5).map((r: any) => r.entryId)).toEqual(rp.body.entries.slice(1).map((e: any) => e.id));
    expect((await u.post(`${E2}/leases/post`, { through: '2026-06-30' })).body).toEqual({ entries: [] });
  });
});

describe('leases in a foreign currency', () => {
  it('USD lease on currency sub-accounts: RATE_MISSING, posting with rates, modification Δ<0', async () => {
    const { u, H, hid } = await setup();
    const ru = await entity(u, H, 'OOO');
    const E = `${H}/entities/${ru}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    expect((await u.post(`${E}/chart`, { code: '76.02', name: 'Lease USD', currency: 'USD' })).status).toBe(201);
    expect((await u.post(`${E}/chart`, { code: '52.01', name: 'Bank USD', currency: 'USD' })).status).toBe(201);
    const A = { name: 'Flat', assetAccount: '01', liabilityAccount: '76.02', cashAccount: '51', startDate: '2026-01-31', termMonths: 12, payment: 10000, annualRate: '12' };
    expect((await u.post(`${E}/leases`, A)).status).toBe(400); // cash currency RUB ≠ USD
    expect((await u.post(`${E}/leases`, { ...A, liabilityAccount: '76', cashAccount: '52.01' })).status).toBe(400); // RUB ≠ USD
    const c = await u.post(`${E}/leases`, { ...A, cashAccount: '52.01' });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ currency: 'USD', initialLiability: 112551 });
    const lid = c.body.id as string;

    // no USD rate
    const sm = await u.get(`${E}/leases/${lid}/schedule`);
    expect(sm.status).toBe(422);
    expect(sm.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-31' });
    expect((await u.get(`${E}/leases/${lid}/liability`)).status).toBe(400); // date validated first
    expect((await u.get(`${E}/leases/${lid}/liability?date=2026-05-01`)).status).toBe(422);
    const before = leaseState(hid);
    const pm = await u.post(`${E}/leases/post`, { through: '2026-03-31' });
    expect(pm.status).toBe(422);
    expect(pm.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-31' });
    expect(leaseState(hid)).toEqual(before);

    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '90' });
    await u.put(`${H}/rates/USD/2026-03-01`, { rate: '91.5' });
    const rou = 112551 * 90;
    const rows = withDep(seg('2026-01-31', 0, 12, 112551, '12', 10000), rou);
    const s = (await u.get(`${E}/leases/${lid}/schedule`)).body;
    expect(s).toEqual({ currency: 'USD', initialLiability: 112551, rouCost: rou, rows: rows.map((r) => ({ ...r, entryId: null })) });
    expect((await u.get(`${E}/leases/${lid}/liability?date=2026-02-28`)).body).toEqual({ currency: 'USD', balance: rows[0].closing, shortTerm: rows[0].closing, longTerm: 0 });

    const p = await u.post(`${E}/leases/post`, { through: '2026-03-31' });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.entries).toHaveLength(3);
    const lr = 'Признание аренды Flat';
    expect(p.body.entries[0].lines).toEqual([L('01', rou, 0, lr), L('76.02', 0, rou, lr, 'USD', 112551)]);
    const k = [90, 91.5];
    for (const i of [0, 1]) {
      const r = rows[i], lb = `Аренда Flat ${i + 1}`;
      const conv = (x: number) => rq(BigInt(x) * BigInt(k[i] * 10), 10n);
      expect(p.body.entries[i + 1].lines).toEqual([
        L('91.02', conv(r.interest), 0, lb), L('76.02', 0, conv(r.interest), lb, 'USD', r.interest),
        L('76.02', conv(r.payment), 0, lb, 'USD', r.payment), L('52.01', 0, conv(r.payment), lb, 'USD', r.payment),
        L('91.02', r.depreciation, 0, lb), L('02', 0, r.depreciation, lb),
      ]);
    }

    // modify RATE_MISSING: rates are looked up on-or-before, so a missing rate at the modification date implies one at
    // startDate too — the first missing lookup (rouCost, startDate) is reported; nothing is written
    expect((await u.del(`${H}/rates/USD/2026-01-01`)).status).toBeLessThan(300);
    const beforeRm = leaseState(hid);
    const rm = await u.post(`${E}/leases/${lid}/modify`, { date: '2026-03-31', payment: 9000, annualRate: '12', termMonths: 12 });
    expect(rm.status).toBe(422);
    expect(rm.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-31' });
    expect(leaseState(hid)).toEqual(beforeRm);
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '90' });

    // modification at j = 2 with a lower payment: Δ < 0, within the carrying amount (91.01 line dropped)
    await u.put(`${H}/rates/USD/2026-03-20`, { rate: '92' });
    const L2 = pvSum(9000, '12', 10);
    const d = L2 - rows[1].closing;
    expect(d).toBeLessThan(0);
    const dbv = -d * 92;
    const CA = rou - rows[0].depreciation - rows[1].depreciation;
    expect(dbv).toBeLessThan(CA);
    const m = await u.post(`${E}/leases/${lid}/modify`, { date: '2026-03-31', payment: 9000, annualRate: '12', termMonths: 12 });
    expect(m.status, JSON.stringify(m.body)).toBe(200);
    expect(m.body.modifications[0]).toMatchObject({ liability: L2, difference: d });
    const e = (await u.get(`${E}/entries/${m.body.modifications[0].entryId}`)).body;
    const lm = 'Модификация аренды Flat';
    expect(e.lines).toEqual([L('76.02', dbv, 0, lm, 'USD', -d), L('01', 0, dbv, lm)]);
    const s2 = (await u.get(`${E}/leases/${lid}/schedule`)).body;
    const exp = [...rows.slice(0, 2), ...withDep(seg('2026-01-31', 2, 12, L2, '12', 9000), CA - dbv)];
    expect(s2.rows.map(({ entryId: _e, ...r }: any) => r)).toEqual(exp);
  });
});

describe('lease guards', () => {
  it('fr → UNSUPPORTED; ACCOUNT_NOT_LEAF and YEAR_CLOSED write nothing', async () => {
    const { u, H, hid } = await setup();
    const fr = await entity(u, H, 'SAS', '443061841');
    const F = `${H}/entities/${fr}`;
    expect((await u.put(`${F}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    const lid = crypto.randomUUID();
    const A = { name: 'X', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2025-12-31', termMonths: 3, payment: 1000, annualRate: '0' };
    for (const r of [
      await u.post(`${F}/leases`, A), await u.get(`${F}/leases`), await u.get(`${F}/leases/${lid}`), await u.get(`${F}/leases/${lid}/schedule`),
      await u.get(`${F}/leases/${lid}/liability?date=2026-01-01`), await u.post(`${F}/leases/${lid}/modify`, {}), await u.post(`${F}/leases/post`, {}),
    ]) {
      expect(r.status).toBe(422);
      expect(r.body.error.code).toBe('UNSUPPORTED');
    }

    // ACCOUNT_NOT_LEAF: 02 has a sub-account
    const ru = await entity(u, H, 'Leaf');
    const E = `${H}/entities/${ru}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    const l1 = (await u.post(`${E}/leases`, A)).body;
    expect((await u.post(`${E}/chart`, { code: '02.01', name: 'Sub' })).status).toBe(201);
    let before = leaseState(hid);
    const nl = await u.post(`${E}/leases/post`, { through: '2026-03-31' });
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '02' });
    expect(leaseState(hid)).toEqual(before);
    // only the recognition (no depreciation lines) → fine
    expect((await u.post(`${E}/leases/post`, { through: '2025-12-31' })).body.entries).toHaveLength(1);
    expect((await u.get(`${E}/leases/${l1.id}/schedule`)).body.rows.every((r: any) => r.entryId === null)).toBe(true);

    // YEAR_CLOSED
    const rc = await entity(u, H, 'Closed');
    const C = `${H}/entities/${rc}`;
    await u.put(`${C}/books`, { framework: 'ru', currency: 'RUB' });
    expect((await u.post(`${C}/close-year`, { year: 2025 })).status).toBe(200);
    await u.post(`${C}/leases`, A);
    before = leaseState(hid);
    const yc = await u.post(`${C}/leases/post`, { through: '2026-03-31' });
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
    expect(leaseState(hid)).toEqual(before);

    // modify: ACCOUNT_NOT_LEAF (91.01 overflow line) is checked before YEAR_CLOSED; both write nothing
    const rm = await entity(u, H, 'Mod');
    const Mo = `${H}/entities/${rm}`;
    await u.put(`${Mo}/books`, { framework: 'ru', currency: 'RUB' });
    expect((await u.post(`${Mo}/chart`, { code: '91.01.01', name: 'Sub' })).status).toBe(201);
    const T = { name: 'T', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2025-10-31', termMonths: 3, payment: 1000, annualRate: '24' };
    const t1 = (await u.post(`${Mo}/leases`, T)).body;
    const t2 = (await u.post(`${Mo}/leases`, { ...T, name: 'T2' })).body;
    expect((await u.post(`${Mo}/leases/post`, { through: '2025-11-30' })).body.entries).toHaveLength(4);
    expect((await u.post(`${Mo}/close-year`, { year: 2025 })).status).toBe(200);
    // t1: Δ < 0 beyond the carrying amount → a 91.01 line (non-leaf)
    const IL = pvSum(1000, '24', 3);
    const tr = withDep(seg(T.startDate, 0, 3, IL, '24', 1000), IL);
    expect(-(1 - tr[0].closing)).toBeGreaterThan(IL - tr[0].depreciation);
    before = leaseState(hid);
    const nlm = await u.post(`${Mo}/leases/${t1.id}/modify`, { date: '2025-11-30', payment: 1, annualRate: '0', termMonths: 2 });
    expect(nlm.status).toBe(422);
    expect(nlm.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.01' });
    expect(leaseState(hid)).toEqual(before);
    // t2: Δ > 0 (asset / liability lines only) dated in the closed year 2025
    const ycm = await u.post(`${Mo}/leases/${t2.id}/modify`, { date: '2025-11-30', payment: 5000, annualRate: '24', termMonths: 3 });
    expect(ycm.status).toBe(409);
    expect(ycm.body.error.code).toBe('YEAR_CLOSED');
    expect(leaseState(hid)).toEqual(before);
    expect((await u.get(`${Mo}/leases/${t2.id}`)).body.modifications).toEqual([]);
  });

  it('modify with Δ = 0: no entry, entryId null, allowed in a closed year', async () => {
    const { u, H, hid } = await setup();
    const id = await entity(u, H, 'Zero');
    const E = `${H}/entities/${id}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    const l = (await u.post(`${E}/leases`, { name: 'Z', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2025-10-31', termMonths: 3, payment: 5000, annualRate: '0' })).body;
    expect(l.initialLiability).toBe(15000);
    expect((await u.post(`${E}/leases/post`, { through: '2025-11-30' })).status).toBe(200);
    expect((await u.post(`${E}/close-year`, { year: 2025 })).status).toBe(200);
    const n0 = countEntries(hid);
    const m = await u.post(`${E}/leases/${l.id}/modify`, { date: '2025-11-30', payment: 5000, annualRate: '0', termMonths: 3 });
    expect(m.status, JSON.stringify(m.body)).toBe(200);
    expect(m.body.modifications).toEqual([{ date: '2025-11-30', payment: 5000, annualRate: '0', termMonths: 3, liability: 10000, difference: 0, entryId: null }]);
    expect(countEntries(hid)).toBe(n0);
  });
});

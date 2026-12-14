/** CHANGE4.md — lease contracts as a synchronizable entity `lease` (changes, audit, snapshot, undo, sync, backup). */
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

async function entity(u: U, H: string, name: string, taxId: string | null = null): Promise<string> {
  const r = await u.post(`${H}/entities`, { name, type: 'llc', taxId });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

/** household with a ru entity with books and the lease sub-accounts */
async function setup() {
  const h = await newHousehold(ts.base, 'RUB');
  familyPlan(h.hid);
  const ru = await entity(h.u, h.H, 'OOO');
  const E = `${h.H}/entities/${ru}`;
  expect((await h.u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);
  for (const [code, name] of [['76.01', 'Аренда'], ['01.01', 'ППА']]) expect((await h.u.post(`${E}/chart`, { code, name })).status).toBe(201);
  return { ...h, ru, E };
}

const A = { name: 'Office', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', startDate: '2026-01-31', termMonths: 12, payment: 10000, annualRate: '12' };
const B = { name: 'Car', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', startDate: '2026-02-28', termMonths: 3, payment: 5000, annualRate: '0' };

const cursor = async (u: U, H: string): Promise<number> => (await u.get(`${H}/changes?since=0`)).body.cursor;
const auditLast = async (u: U, H: string): Promise<number> => (await u.get(`${H}/audit`)).body.last;
const auditAfter = async (u: U, H: string, n: number): Promise<any[]> => (await u.get(`${H}/audit?after=${n}`)).body.entries;
const leaseChanges = async (u: U, H: string, since = 0): Promise<any[]> =>
  (await u.get(`${H}/changes?since=${since}`)).body.changes.filter((c: any) => c.entity === 'lease');

describe('lease change stream (CHANGE4 §1)', () => {
  it('create / post / modify are changes with seq, changes, audit; errors and empty posts write nothing; snapshot; undo → 400', async () => {
    const { u, H, E } = await setup();
    const s0 = await cursor(u, H);
    const a0 = await auditLast(u, H);

    // REST create → version 1, postedThrough null, one change, audit create/rest/before null
    const ca = await u.post(`${E}/leases`, A);
    expect(ca.status, JSON.stringify(ca.body)).toBe(201);
    expect(ca.body).toMatchObject({ version: 1, postedThrough: null });
    const aid = ca.body.id as string;
    expect(await cursor(u, H)).toBe(s0 + 1);
    expect(await leaseChanges(u, H, s0)).toEqual([{ seq: s0 + 1, entity: 'lease', id: aid, deleted: false, data: ca.body }]);
    const [au1] = await auditAfter(u, H, a0);
    expect(au1).toMatchObject({ entity: 'lease', id: aid, action: 'create', source: 'rest', before: null, after: ca.body, actor: u.userId });

    // errors: nothing written
    expect((await u.post(`${E}/leases`, { ...A, payment: 0 })).status).toBe(400);
    expect((await u.post(`${E}/leases/${aid}/modify`, { date: '2026-02-28', payment: 1, annualRate: '0', termMonths: 6 })).status).toBe(409);
    expect((await u.post(`${E}/leases/post`, { through: 'x' })).status).toBe(400);
    expect(await cursor(u, H)).toBe(s0 + 1);
    expect(await auditLast(u, H)).toBe(a0 + 1);

    const cb = await u.post(`${E}/leases`, B);
    const bid = cb.body.id as string;
    expect(cb.body).toMatchObject({ version: 1, postedThrough: null });
    const sB = s0 + 2;

    // nothing to post → no seq, no audit
    expect((await u.post(`${E}/leases/post`, { through: '2026-01-30' })).body).toEqual({ entries: [] });
    expect(await cursor(u, H)).toBe(sB);
    expect(await auditLast(u, H)).toBe(a0 + 2);

    // post covering both: one update change per lease, in creation order, after the entries
    const p1 = await u.post(`${E}/leases/post`, { through: '2026-03-31' });
    expect(p1.status, JSON.stringify(p1.body)).toBe(200);
    expect(p1.body.entries.length).toBe(5);
    const gA = (await u.get(`${E}/leases/${aid}`)).body;
    const gB = (await u.get(`${E}/leases/${bid}`)).body;
    expect(gA).toMatchObject({ version: 2, postedThrough: '2026-03-31' });
    expect(gB).toMatchObject({ version: 2, postedThrough: '2026-03-28' });
    expect(await cursor(u, H)).toBe(sB + 2);
    expect(await leaseChanges(u, H, sB)).toEqual([
      { seq: sB + 1, entity: 'lease', id: aid, deleted: false, data: gA },
      { seq: sB + 2, entity: 'lease', id: bid, deleted: false, data: gB },
    ]);
    const posts = await auditAfter(u, H, a0 + 2);
    expect(posts.map((e: any) => [e.entity, e.id, e.action, e.source])).toEqual([['lease', aid, 'update', 'rest'], ['lease', bid, 'update', 'rest']]);
    expect(posts[0].before).toEqual(ca.body);
    expect(posts[0].after).toEqual(gA);
    expect(posts[1].before).toEqual(cb.body);
    // repeat → nothing new
    expect((await u.post(`${E}/leases/post`, { through: '2026-03-31' })).body).toEqual({ entries: [] });
    expect(await cursor(u, H)).toBe(sB + 2);
    // a post touching only B → only B changes
    expect((await u.post(`${E}/leases/post`, { through: '2026-04-28' })).body.entries.length).toBe(1);
    const gB3 = (await u.get(`${E}/leases/${bid}`)).body;
    expect(gB3).toMatchObject({ version: 3, postedThrough: '2026-04-28' });
    expect(await leaseChanges(u, H, sB + 2)).toEqual([{ seq: sB + 3, entity: 'lease', id: bid, deleted: false, data: gB3 }]);

    // modify then post: exactly one lease row per lease, equal to GET
    const mod = await u.post(`${E}/leases/${aid}/modify`, { date: '2026-03-31', payment: 9000, annualRate: '10', termMonths: 12 });
    expect(mod.status, JSON.stringify(mod.body)).toBe(200);
    expect(mod.body).toMatchObject({ version: 3, postedThrough: '2026-03-31' });
    expect(mod.body.modifications).toHaveLength(1);
    const am = (await auditAfter(u, H, (await auditLast(u, H)) - 1))[0];
    expect(am).toMatchObject({ entity: 'lease', id: aid, action: 'update', before: gA, after: mod.body });
    const p2 = await u.post(`${E}/leases/post`, { through: '2026-04-30' });
    expect(p2.body.entries.length).toBe(1);
    const gA4 = (await u.get(`${E}/leases/${aid}`)).body;
    expect(gA4).toMatchObject({ version: 4, postedThrough: '2026-04-30' });
    const all = await leaseChanges(u, H);
    expect(all.filter((c) => c.id === aid)).toEqual([{ seq: await cursor(u, H), entity: 'lease', id: aid, deleted: false, data: gA4 }]);
    expect(all.filter((c) => c.id === bid).map((c) => c.data)).toEqual([gB3]);
    expect((await u.get(`${E}/leases`)).body).toEqual([gA4, gB3]);
    expect((await u.get(`${H}/audit/verify`)).body.ok).toBe(true);

    // snapshot: leases as of seq N in creation order
    const snap = async (n: number) => (await u.get(`${H}/snapshot?seq=${n}`)).body.leases;
    expect(await snap(s0)).toEqual([]);
    expect(await snap(s0 + 1)).toEqual([ca.body]);
    expect(await snap(sB)).toEqual([ca.body, cb.body]);
    expect(await snap(sB + 1)).toEqual([gA, cb.body]);
    expect(await snap(sB + 2)).toEqual([gA, gB]);
    expect(await snap(await cursor(u, H))).toEqual([gA4, gB3]);

    // undo of a lease change → 400 VALIDATION, nothing changes
    const cur = await cursor(u, H);
    for (const seq of [s0 + 1, sB + 1, cur]) {
      const un = await u.post(`${H}/undo`, { seq });
      expect(un.status).toBe(400);
      expect(un.body.error.code).toBe('VALIDATION');
    }
    expect(await cursor(u, H)).toBe(cur);
    expect((await u.get(`${E}/leases`)).body).toEqual([gA4, gB3]);

    // no generic REST routes for leases
    expect((await u.get(`${H}/leases`)).status).toBe(404);
  });

  it('restricted member does not see changes of leases of an invisible entity', async () => {
    const { u, H, E, ru } = await setup();
    const other = await entity(u, H, 'Other');
    const ed = await newUser(ts.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    expect((await u.put(`${H}/members/${ed.userId}/access`, { accounts: 'all', entities: [other] })).status).toBe(200);
    const l = (await u.post(`${E}/leases`, A)).body;
    expect((await u.post(`${E}/leases/post`, { through: '2026-02-28' })).status).toBe(200);
    expect((await leaseChanges(u, H)).map((c) => c.id)).toEqual([l.id]);
    expect(await leaseChanges(ed, H)).toEqual([]);
    expect((await ed.get(`${H}/changes?since=0`)).body.cursor).toBe(await cursor(u, H));
    expect((await ed.get(`${E}/leases`)).status).toBe(404);
    // the editor cannot create one through sync either
    const r = await ed.post(`${H}/sync`, { clientId: 'ed', ops: [{ opId: '1', entity: 'lease', action: 'create', id: crypto.randomUUID(), data: { ...A, entityId: ru } }] });
    expect(r.body.results[0]).toMatchObject({ status: 'rejected', code: 'NOT_FOUND', entity: null });
    // and update of a lease it cannot see → VALIDATION with entity null
    const r2 = await ed.post(`${H}/sync`, { clientId: 'ed', ops: [{ opId: '2', entity: 'lease', action: 'update', id: l.id, baseVersion: 1, data: {} }] });
    expect(r2.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION', entity: null });
  });
});

describe('lease sync create (CHANGE4 §2)', () => {
  it('applies, rejects with REST codes, is idempotent', async () => {
    const { u, H, E, ru } = await setup();
    const sync = (ops: unknown[], c: U = u, clientId = 'c1') => c.post(`${H}/sync`, { clientId, ops });
    const id = crypto.randomUUID();
    const s0 = await cursor(u, H);
    const a0 = await auditLast(u, H);
    const r = await sync([{ opId: 'o1', entity: 'lease', action: 'create', id, data: { ...A, entityId: ru } }]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const res = r.body.results[0];
    expect(res.status).toBe('applied');
    const g = (await u.get(`${E}/leases/${id}`)).body;
    expect(res.entity).toEqual(g);
    expect(g).toMatchObject({ id, entityId: ru, version: 1, postedThrough: null, initialLiability: 112551 });
    expect(r.body.cursor).toBe(s0 + 1);
    expect(await leaseChanges(u, H, s0)).toEqual([{ seq: s0 + 1, entity: 'lease', id, deleted: false, data: g }]);
    expect((await auditAfter(u, H, a0))[0]).toMatchObject({ entity: 'lease', id, action: 'create', source: 'sync', before: null, after: g });

    // repeat: stored result, nothing changes
    const again = await sync([{ opId: 'o1', entity: 'lease', action: 'create', id, data: { ...A, entityId: ru, name: 'Other' } }]);
    expect(again.body.results[0]).toEqual(res);
    expect(await cursor(u, H)).toBe(s0 + 1);

    // rejections
    const noBooks = await entity(u, H, 'No books');
    const fr = await entity(u, H, 'SAS', '443061841');
    expect((await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    const s1 = await cursor(u, H);
    const a1 = await auditLast(u, H);
    const cases: [unknown, string, unknown][] = [
      [{ ...A }, 'NOT_FOUND', null],
      [{ ...A, entityId: crypto.randomUUID() }, 'NOT_FOUND', null],
      [{ ...A, entityId: noBooks }, 'NOT_FOUND', null],
      [{ ...A, entityId: fr }, 'UNSUPPORTED', null],
      [{ ...A, entityId: ru, payment: 0 }, 'VALIDATION', null],
      [{ ...A, entityId: ru, liabilityAccount: '60' }, 'VALIDATION', null],
      ['x', 'VALIDATION', null],
    ];
    let k = 0;
    for (const [data, code] of cases) {
      const x = await sync([{ opId: `r${k++}`, entity: 'lease', action: 'create', id: crypto.randomUUID(), data }]);
      expect(x.body.results[0], JSON.stringify(data)).toMatchObject({ status: 'rejected', code, entity: null });
    }
    // fr precedes field validation; field validation precedes the id checks
    expect((await sync([{ opId: 'q1', entity: 'lease', action: 'create', id: 'nope', data: { ...A, entityId: fr, payment: 0 } }])).body.results[0].code).toBe('UNSUPPORTED');
    expect((await sync([{ opId: 'q2', entity: 'lease', action: 'create', id: id, data: { ...A, entityId: ru, payment: 0 } }])).body.results[0].code).toBe('VALIDATION');
    // bad id, taken ids (by a lease, by another entity)
    expect((await sync([{ opId: 'i1', entity: 'lease', action: 'create', id: 'not-a-uuid', data: { ...A, entityId: ru } }])).body.results[0])
      .toMatchObject({ status: 'rejected', code: 'VALIDATION', entity: null });
    expect((await sync([{ opId: 'i2', entity: 'lease', action: 'create', id, data: { ...A, entityId: ru } }])).body.results[0])
      .toEqual({ opId: 'i2', status: 'rejected', code: 'ID_TAKEN', entity: g });
    expect((await sync([{ opId: 'i3', entity: 'lease', action: 'create', id: ru, data: { ...A, entityId: ru } }])).body.results[0])
      .toMatchObject({ status: 'rejected', code: 'ID_TAKEN', entity: null });
    // update / delete → VALIDATION with the current lease (or null)
    expect((await sync([{ opId: 'u1', entity: 'lease', action: 'update', id, baseVersion: 1, data: { name: 'X' } }])).body.results[0])
      .toEqual({ opId: 'u1', status: 'rejected', code: 'VALIDATION', entity: g });
    expect((await sync([{ opId: 'u2', entity: 'lease', action: 'delete', id }])).body.results[0]).toEqual({ opId: 'u2', status: 'rejected', code: 'VALIDATION', entity: g });
    expect((await sync([{ opId: 'u3', entity: 'lease', action: 'delete', id: crypto.randomUUID() }])).body.results[0]).toMatchObject({ code: 'VALIDATION', entity: null });
    expect(await cursor(u, H)).toBe(s1);
    expect(await auditLast(u, H)).toBe(a1);
    // viewer → FORBIDDEN
    const viewer = await newUser(ts.base);
    await u.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    const s2 = await cursor(u, H);
    const a2 = await auditLast(u, H);
    expect((await sync([{ opId: 'v1', entity: 'lease', action: 'create', id: crypto.randomUUID(), data: { ...A, entityId: ru } }], viewer, 'v')).body.results[0])
      .toMatchObject({ status: 'rejected', code: 'FORBIDDEN' });
    expect(await cursor(u, H)).toBe(s2);
    expect(await auditLast(u, H)).toBe(a2);
    expect((await u.get(`${E}/leases`)).body).toEqual([g]);
    expect(await leaseChanges(u, H)).toHaveLength(1);
    // the synced lease behaves like a REST one
    expect((await u.post(`${E}/leases/post`, { through: '2026-01-31' })).status).toBe(200);
    expect((await u.get(`${E}/leases/${id}`)).body).toMatchObject({ version: 2, postedThrough: '2026-01-31' });
  });
});

describe('lease backup/restore (CHANGE4 §4)', () => {
  it('backup has version/postedThrough; restore creates each lease as one create change with version 1', async () => {
    const { u, H, E } = await setup();
    const a = (await u.post(`${E}/leases`, A)).body;
    await u.post(`${E}/leases`, B);
    await u.post(`${E}/leases/post`, { through: '2026-02-28' });
    await u.post(`${E}/leases/${a.id}/modify`, { date: '2026-02-28', payment: 9000, annualRate: '10', termMonths: 12 });
    const cur = (await u.get(`${E}/leases`)).body;
    expect(cur.map((l: any) => [l.version, l.postedThrough])).toEqual([[3, '2026-02-28'], [2, '2026-02-28']]);
    const backup = (await u.get(`${H}/backup`)).body;
    expect(backup.leases.map((l: any) => [l.version, l.postedThrough])).toEqual([[3, '2026-02-28'], [2, '2026-02-28']]);
    const { posted: _p, ...b0 } = backup.leases[0];
    expect(b0).toEqual(cur[0]);

    const restored = await u.post('/api/households/restore', backup);
    expect(restored.status, JSON.stringify(restored.body)).toBe(201);
    const H2 = `/api/households/${restored.body.id}`;
    const ru2 = (await u.get(`${H2}/entities`)).body.find((x: any) => x.name === 'OOO').id;
    const leases2 = (await u.get(`${H2}/entities/${ru2}/leases`)).body;
    expect(leases2.map((l: any) => [l.name, l.version, l.postedThrough])).toEqual([['Office', 1, '2026-02-28'], ['Car', 1, '2026-02-28']]);
    const ch = await leaseChanges(u, H2);
    expect(ch.map((c) => c.data)).toEqual(leases2);
    expect(ch[1].seq).toBe(ch[0].seq + 1);
    const au = (await u.get(`${H2}/audit?limit=1000`)).body.entries.filter((e: any) => e.entity === 'lease');
    expect(au.map((e: any) => [e.action, e.before, e.after])).toEqual(leases2.map((l: any) => ['create', null, l]));
    expect((await u.get(`${H2}/snapshot?seq=${ch[1].seq}`)).body.leases).toEqual(leases2);
    expect((await u.get(`${H2}/audit/verify`)).body.ok).toBe(true);
  });
});

describe('lease concurrency (in-process)', () => {
  it('parallel post and modify: posted once, all modifications kept, seq gap-free', async () => {
    const { u, H, E, hid } = await setup();
    const a = (await u.post(`${E}/leases`, A)).body;
    const b = (await u.post(`${E}/leases`, B)).body;
    const s0 = await cursor(u, H);
    const a0 = await auditLast(u, H);
    const throughs = ['2026-02-28', '2026-03-31', '2026-02-28', '2026-03-31', '2026-01-31', '2026-03-31'];
    const ps = await Promise.all(throughs.map((t) => u.post(`${E}/leases/post`, { through: t })));
    expect(ps.every((p) => p.status === 200)).toBe(true);
    // A: recognition + rows 1..2; B: recognition + row 1 — each exactly once
    expect(ps.flatMap((p) => p.body.entries).length).toBe(5);
    const posted = db().all<{ lease_id: string; n: number }>('SELECT lease_id, n FROM fo_lease_posted WHERE hid = ? ORDER BY lease_id, n', hid);
    expect(posted.length).toBe(5);
    const v0 = (await u.get(`${E}/leases/${a.id}`)).body.version as number;
    const mods = await Promise.all([9000, 8000, 7000].map((p) => u.post(`${E}/leases/${a.id}/modify`, { date: '2026-03-31', payment: p, annualRate: '10', termMonths: 12 })));
    expect(mods.every((m) => m.status === 200)).toBe(true);
    expect(mods.map((m) => m.body.version).sort()).toEqual([v0 + 1, v0 + 2, v0 + 3]);
    const ga = (await u.get(`${E}/leases/${a.id}`)).body;
    expect(ga.modifications.map((m: any) => m.payment).sort()).toEqual([7000, 8000, 9000]);
    const gb = (await u.get(`${E}/leases/${b.id}`)).body;
    const changes = (await auditAfter(u, H, a0)).filter((e: any) => e.entity === 'lease');
    expect(await cursor(u, H)).toBe(s0 + changes.length);
    expect(changes.length).toBe(ga.version - 1 + gb.version - 1);
    const nums = (await u.get(`${E}/entries`)).body.map((e: any) => e.number).sort((x: number, y: number) => x - y);
    expect(nums).toEqual(Array.from({ length: nums.length }, (_, i) => i + 1));
  });
});

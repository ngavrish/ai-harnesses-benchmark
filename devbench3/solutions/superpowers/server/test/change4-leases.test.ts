/** CHANGE4.md — leases as a synchronizable entity: version, postedThrough, changes/audit, sync create, snapshot, undo. */
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
});
afterAll(async () => {
  await ts.close();
});

type H = Awaited<ReturnType<typeof setupHousehold>>;
async function books(h: H, fw: 'ru' | 'fr' = 'ru', currency = 'RUB', name = 'OOO') {
  const body: any = { name, type: 'llc' };
  if (fw === 'fr') body.taxId = '732829320';
  const ent = (await ts.api('POST', `${h.H}/entities`, body, h.token)).body;
  const E = `${h.H}/entities/${ent.id}`;
  expect((await ts.api('PUT', `${E}/books`, { framework: fw, currency }, h.token)).status).toBe(200);
  return { ent, E };
}
const lease = (o: Record<string, unknown> = {}) => ({
  name: 'Office', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 3, payment: 1000, annualRate: '12', ...o,
});
const seqOf = async (h: H) => (await ts.api('GET', `${h.H}/changes?since=0`, undefined, h.token)).body.cursor as number;
const changes = async (h: H, since = 0, token = h.token) => (await ts.api('GET', `${h.H}/changes?since=${since}`, undefined, token)).body;
const audit = async (h: H) => (await ts.api('GET', `${h.H}/audit?limit=1000`, undefined, h.token)).body.entries as any[];

describe('lease changes (CHANGE4 §1)', () => {
  it('create: version 1, postedThrough null, change + audit', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    const s0 = await seqOf(h);
    const r = await ts.api('POST', `${E}/leases`, lease(), h.token);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ version: 1, postedThrough: null });
    expect((await ts.api('GET', `${E}/leases/${r.body.id}`, undefined, h.token)).body).toEqual(r.body);
    const ch = await changes(h, s0);
    expect(ch.cursor).toBe(s0 + 1);
    expect(ch.changes).toEqual([{ seq: s0 + 1, entity: 'lease', id: r.body.id, deleted: false, data: r.body }]);
    const a = (await audit(h)).at(-1);
    expect(a).toMatchObject({ entity: 'lease', id: r.body.id, action: 'create', source: 'rest', before: null, after: r.body });
  });

  it('post: one update per changed lease in creation order, after entries; no-op/error no seq', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    const a = (await ts.api('POST', `${E}/leases`, lease({ name: 'A', startDate: '2026-03-10' }), h.token)).body;
    const b = (await ts.api('POST', `${E}/leases`, lease({ name: 'B', startDate: '2026-01-31' }), h.token)).body;
    const c = (await ts.api('POST', `${E}/leases`, lease({ name: 'C', startDate: '2026-09-01' }), h.token)).body;
    const s0 = await seqOf(h);
    const p = await ts.api('POST', `${E}/leases/post`, { through: '2026-03-31' }, h.token);
    expect(p.status).toBe(200);
    expect(p.body.entries.length).toBeGreaterThan(0);
    const ch = await changes(h, s0);
    expect(ch.changes.map((x: any) => [x.seq, x.id])).toEqual([[s0 + 1, a.id], [s0 + 2, b.id]]);
    const A = ch.changes[0].data;
    const B = ch.changes[1].data;
    expect(A).toMatchObject({ version: 2, postedThrough: '2026-03-10' });
    expect(B).toMatchObject({ version: 2, postedThrough: '2026-03-31' }); // rows 2026-02-28, 2026-03-31
    expect((await ts.api('GET', `${E}/leases/${c.id}`, undefined, h.token)).body).toMatchObject({ version: 1, postedThrough: null });
    const au = (await audit(h)).slice(-2);
    expect(au.map((x) => [x.entity, x.action, x.id, x.before.version, x.after.version])).toEqual([
      ['lease', 'update', a.id, 1, 2],
      ['lease', 'update', b.id, 1, 2],
    ]);
    // nothing new → no seq
    expect((await ts.api('POST', `${E}/leases/post`, { through: '2026-03-31' }, h.token)).body.entries).toEqual([]);
    expect(await seqOf(h)).toBe(s0 + 2);
    // validation error → no seq
    expect((await ts.api('POST', `${E}/leases/post`, { through: 'x' }, h.token)).status).toBe(400);
    expect(await seqOf(h)).toBe(s0 + 2);
  });

  it('posting without entry still advances postedThrough and version', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    // payment 1 at 0% → liability 1; recognition has an entry, depreciation rounds
    const l = (await ts.api('POST', `${E}/leases`, lease({ payment: 1, annualRate: '0', termMonths: 1 }), h.token)).body;
    await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token);
    expect((await ts.api('GET', `${E}/leases/${l.id}`, undefined, h.token)).body).toMatchObject({ version: 2, postedThrough: '2026-02-28' });
  });

  it('modify: version +1, update change; errors leave no seq', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    const l = (await ts.api('POST', `${E}/leases`, lease({ termMonths: 6 }), h.token)).body;
    const L = `${E}/leases/${l.id}`;
    const mod = { date: '2026-02-28', payment: 500, annualRate: '10', termMonths: 8 };
    const s0 = await seqOf(h);
    expect((await ts.api('POST', `${L}/modify`, mod, h.token)).body.error.code).toBe('LEASE_PERIODS');
    expect(await seqOf(h)).toBe(s0);
    await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token);
    const m = await ts.api('POST', `${L}/modify`, mod, h.token);
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ version: 3, postedThrough: '2026-02-28' });
    const ch = await changes(h, s0);
    expect(ch.changes).toEqual([{ seq: s0 + 2, entity: 'lease', id: l.id, deleted: false, data: m.body }]);
    expect((await audit(h)).at(-1)).toMatchObject({ entity: 'lease', action: 'update', before: { version: 2 }, after: m.body });
  });

  it('undo of a lease change → 400 VALIDATION; snapshot has leases as of seq', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    const s0 = await seqOf(h);
    const l = (await ts.api('POST', `${E}/leases`, lease(), h.token)).body;
    await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token);
    const u = await ts.api('POST', `${h.H}/undo`, { seq: s0 + 1 }, h.token);
    expect(u.status).toBe(400);
    expect(u.body.error.code).toBe('VALIDATION');
    expect(await seqOf(h)).toBe(s0 + 2);
    const snap = async (n: number) => (await ts.api('GET', `${h.H}/snapshot?seq=${n}`, undefined, h.token)).body.leases;
    expect(await snap(s0)).toEqual([]);
    expect(await snap(s0 + 1)).toEqual([l]);
    expect(await snap(s0 + 2)).toEqual([(await ts.api('GET', `${E}/leases/${l.id}`, undefined, h.token)).body]);
  });

  it('restricted member does not see changes of hidden entity leases', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h, 'ru', 'RUB', 'A');
    const { ent: ent2, E: E2 } = await books(h, 'ru', 'RUB', 'B');
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    expect((await ts.api('PUT', `${h.H}/members/${ed.user.id}/access`, { entities: [ent2.id] }, h.token)).status).toBe(200);
    const s0 = await seqOf(h);
    const hidden = (await ts.api('POST', `${E}/leases`, lease(), h.token)).body;
    const seen = (await ts.api('POST', `${E2}/leases`, lease(), h.token)).body;
    const ids = (await changes(h, s0, ed.token)).changes.map((x: any) => x.id);
    expect(ids).toContain(seen.id);
    expect(ids).not.toContain(hidden.id);
  });
});

describe('lease sync (CHANGE4 §2)', () => {
  const data = (entityId: string, o: Record<string, unknown> = {}) => ({ entityId, ...lease(o) });
  const sync = (h: H, ops: any[], token = h.token, clientId = 'c1') => ts.api('POST', `${h.H}/sync`, { clientId, ops }, token);

  it('create applied with client id, source sync, idempotent replay', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent, E } = await books(h);
    const id = crypto.randomUUID();
    const s0 = await seqOf(h);
    const op = { opId: 'o1', entity: 'lease', action: 'create', id, data: data(ent.id) };
    const r = await sync(h, [op]);
    expect(r.status).toBe(200);
    const got = (await ts.api('GET', `${E}/leases/${id}`, undefined, h.token)).body;
    expect(got).toMatchObject({ id, version: 1, postedThrough: null, initialLiability: 2941 });
    expect(r.body.results).toEqual([{ opId: 'o1', status: 'applied', entity: got }]);
    expect(r.body.cursor).toBe(s0 + 1);
    expect((await audit(h)).at(-1)).toMatchObject({ entity: 'lease', action: 'create', source: 'sync', id });
    const again = await sync(h, [op]);
    expect(again.body.results).toEqual(r.body.results);
    expect(await seqOf(h)).toBe(s0 + 1);
    expect((await ts.api('GET', `${E}/leases`, undefined, h.token)).body).toHaveLength(1);
  });

  it('rejections: FORBIDDEN, NOT_FOUND, UNSUPPORTED, VALIDATION, ID_TAKEN; update/delete VALIDATION', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent, E } = await books(h);
    const { ent: fr } = await books(h, 'fr', 'EUR', 'SAS');
    const nob = (await ts.api('POST', `${h.H}/entities`, { name: 'NoBooks', type: 'llc' }, h.token)).body;
    const acc = await h.acc('Cash');
    const existing = (await ts.api('POST', `${E}/leases`, lease(), h.token)).body;
    const s0 = await seqOf(h);
    const op = (opId: string, o: Record<string, any>) => ({ opId, entity: 'lease', action: 'create', id: crypto.randomUUID(), data: data(ent.id), ...o });
    const r = await sync(h, [
      op('a', { data: data(crypto.randomUUID()) }),
      op('b', { data: data(nob.id) }),
      op('c', { data: data(fr.id) }),
      op('d', { id: 'not-a-uuid' }),
      op('e', { data: data(ent.id, { termMonths: 0 }) }),
      op('f', { id: existing.id }),
      op('g', { id: acc.id }),
      { opId: 'h', entity: 'lease', action: 'update', id: existing.id, baseVersion: 1, data: { name: 'X' } },
      { opId: 'i', entity: 'lease', action: 'delete', id: existing.id },
      { opId: 'j', entity: 'lease', action: 'delete', id: crypto.randomUUID() },
    ]);
    expect(r.body.results.map((x: any) => [x.opId, x.status, x.code])).toEqual([
      ['a', 'rejected', 'NOT_FOUND'], ['b', 'rejected', 'NOT_FOUND'], ['c', 'rejected', 'UNSUPPORTED'], ['d', 'rejected', 'VALIDATION'],
      ['e', 'rejected', 'VALIDATION'], ['f', 'rejected', 'ID_TAKEN'], ['g', 'rejected', 'ID_TAKEN'], ['h', 'rejected', 'VALIDATION'],
      ['i', 'rejected', 'VALIDATION'], ['j', 'rejected', 'VALIDATION'],
    ]);
    expect(r.body.results[7].entity).toEqual(existing);
    expect(r.body.results[8].entity).toEqual(existing);
    expect(r.body.results[9].entity).toBeNull();
    expect(await seqOf(h)).toBe(s0);
    // id of a lease in another household
    const h2 = await setupHousehold(ts, 'RUB');
    const { ent: e2 } = await books(h2);
    const r2 = await sync(h2, [{ opId: 'x', entity: 'lease', action: 'create', id: existing.id, data: data(e2.id) }]);
    expect(r2.body.results[0]).toMatchObject({ status: 'rejected', code: 'ID_TAKEN' });
    // viewer
    const v = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: v.user.email, role: 'viewer' }, h.token);
    const rv = await sync(h, [op('v', {})], v.token, 'cv');
    expect(rv.body.results[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN' });
  });

  it('restricted member: sync create for hidden entity → NOT_FOUND', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent } = await books(h, 'ru', 'RUB', 'A');
    const { ent: ent2 } = await books(h, 'ru', 'RUB', 'B');
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    await ts.api('PUT', `${h.H}/members/${ed.user.id}/access`, { entities: [ent2.id] }, h.token);
    const r = await sync(h, [
      { opId: '1', entity: 'lease', action: 'create', id: crypto.randomUUID(), data: data(ent.id) },
      { opId: '2', entity: 'lease', action: 'create', id: crypto.randomUUID(), data: data(ent2.id) },
    ], ed.token, 'ed');
    expect(r.body.results.map((x: any) => x.code ?? x.status)).toEqual(['NOT_FOUND', 'applied']);
  });
});

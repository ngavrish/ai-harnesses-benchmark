import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setFamilyPlan } from './_plan.js';
import { setupHousehold, startTestServer, type TestServer } from '../helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
});
afterAll(async () => {
  await ts.close();
});

const asset = (o: Record<string, unknown> = {}) => ({ name: 'Car', account: '01', cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3, ...o });

async function ruEntity(h: Awaited<ReturnType<typeof setupHousehold>>, name = 'OOO') {
  const ent = (await ts.api('POST', `${h.H}/entities`, { name, type: 'llc' }, h.token)).body;
  const E = `${h.H}/entities/${ent.id}`;
  expect((await ts.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).status).toBe(200);
  return { ent, E };
}

describe('fixed assets + depreciation (CHANGE.md §4)', () => {
  it('ru flow: create, validate, schedule, depreciation, idempotent repeat', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent, E } = await ruEntity(h);
    const a = await ts.api('POST', `${E}/fixed-assets`, asset(), h.token);
    expect(a.status).toBe(201);
    expect(a.body).toEqual({ id: a.body.id, entityId: ent.id, name: 'Car', account: '01', cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 });
    expect(Object.keys(a.body).sort()).toEqual(['account', 'cost', 'entityId', 'id', 'inServiceDate', 'name', 'usefulLifeMonths']);

    for (const bad of [
      asset({ account: '51' }),
      asset({ account: '99999' }),
      asset({ name: '' }),
      asset({ name: 'a|b' }),
      asset({ name: 'a\nb' }),
      asset({ name: 'x'.repeat(101) }),
      asset({ cost: 0 }),
      asset({ cost: 1.5 }),
      asset({ cost: '100' }),
      asset({ usefulLifeMonths: 0 }),
      asset({ usefulLifeMonths: 1201 }),
      asset({ inServiceDate: '2026-02-30' }),
    ]) {
      const r = await ts.api('POST', `${E}/fixed-assets`, bad, h.token);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    expect((await ts.api('POST', `${E}/fixed-assets`, asset({ name: 'я'.repeat(100), usefulLifeMonths: 1200, inServiceDate: '2030-01-01' }), h.token)).status).toBe(201);

    const sch0 = await ts.api('GET', `${E}/fixed-assets/${a.body.id}/schedule`, undefined, h.token);
    expect(sch0.status).toBe(200);
    expect(sch0.body).toEqual([
      { period: '2026-02', date: '2026-02-28', amount: 333, cumulative: 333, netBookValue: 667, entryId: null },
      { period: '2026-03', date: '2026-03-31', amount: 334, cumulative: 667, netBookValue: 333, entryId: null },
      { period: '2026-04', date: '2026-04-30', amount: 333, cumulative: 1000, netBookValue: 0, entryId: null },
    ]);
    expect((await ts.api('GET', `${E}/fixed-assets/nope/schedule`, undefined, h.token)).status).toBe(404);

    const list = await ts.api('GET', `${E}/fixed-assets`, undefined, h.token);
    expect(list.status).toBe(200);
    expect(list.body.map((x: any) => x.name)).toEqual(['Car', 'я'.repeat(100)]);
    expect(list.body[0]).toEqual(a.body);

    expect((await ts.api('POST', `${E}/depreciation`, { through: 'x' }, h.token)).status).toBe(400);
    expect((await ts.api('POST', `${E}/depreciation`, {}, h.token)).status).toBe(400);

    const d1 = await ts.api('POST', `${E}/depreciation`, { through: '2026-03-31' }, h.token);
    expect(d1.status).toBe(200);
    expect(d1.body.entries).toHaveLength(2);
    const [e1, e2] = d1.body.entries;
    expect(e1).toMatchObject({ entityId: ent.id, date: '2026-02-28', journal: 'OD', label: 'Амортизация Car 2026-02', pieceRef: 'AM202602', reversalOf: null });
    expect(e1.lines).toEqual([
      { account: '91.02', debit: 333, credit: 0, label: 'Амортизация Car 2026-02', partnerId: null, currency: 'RUB', currencyAmount: 333 },
      { account: '02', debit: 0, credit: 333, label: 'Амортизация Car 2026-02', partnerId: null, currency: 'RUB', currencyAmount: 333 },
    ]);
    expect(e2).toMatchObject({ date: '2026-03-31', label: 'Амортизация Car 2026-03', pieceRef: 'AM202603' });
    expect(e2.lines[0]).toMatchObject({ account: '91.02', debit: 334 });

    const again = await ts.api('POST', `${E}/depreciation`, { through: '2026-03-31' }, h.token);
    expect(again.body).toEqual({ entries: [] });

    const d2 = await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, h.token);
    expect(d2.body.entries.map((e: any) => e.pieceRef)).toEqual(['AM202604']);

    const sch = (await ts.api('GET', `${E}/fixed-assets/${a.body.id}/schedule`, undefined, h.token)).body;
    expect(sch.map((p: any) => p.entryId)).toEqual([e1.id, e2.id, d2.body.entries[0].id]);
    const entries = (await ts.api('GET', `${E}/entries`, undefined, h.token)).body;
    expect(entries).toHaveLength(3);
  });

  it('ru: account must be a leaf under 01', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await ruEntity(h);
    expect((await ts.api('POST', `${E}/chart`, { code: '01.01', name: 'Здания' }, h.token)).status).toBe(201);
    const r = await ts.api('POST', `${E}/fixed-assets`, asset(), h.token);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
    expect((await ts.api('POST', `${E}/fixed-assets`, asset({ account: '01.01' }), h.token)).status).toBe(201);
  });

  it('sorting by date then creation order across assets', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await ruEntity(h);
    await ts.api('POST', `${E}/fixed-assets`, asset({ name: 'B', inServiceDate: '2026-01-20', usefulLifeMonths: 2 }), h.token);
    await ts.api('POST', `${E}/fixed-assets`, asset({ name: 'A', inServiceDate: '2025-12-31', usefulLifeMonths: 3 }), h.token);
    const d = await ts.api('POST', `${E}/depreciation`, { through: '2026-03-31' }, h.token);
    expect(d.body.entries.map((e: any) => e.label)).toEqual([
      'Амортизация A 2026-01',
      'Амортизация B 2026-02',
      'Амортизация A 2026-02',
      'Амортизация B 2026-03',
      'Амортизация A 2026-03',
    ]);
  });

  it('zero-amount period is posted without an entry', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await ruEntity(h);
    const a = (await ts.api('POST', `${E}/fixed-assets`, asset({ cost: 1, usefulLifeMonths: 3 }), h.token)).body;
    const d = await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, h.token);
    expect(d.body.entries.map((e: any) => e.lines[0].debit)).toEqual([1]);
    const sch = (await ts.api('GET', `${E}/fixed-assets/${a.id}/schedule`, undefined, h.token)).body;
    expect(sch.map((p: any) => p.amount)).toEqual([0, 1, 0]);
    expect(sch[0].entryId).toBeNull();
    expect(sch[1].entryId).toBe(d.body.entries[0].id);
    expect((await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, h.token)).body.entries).toEqual([]);
  });

  it('books framework change is rejected with IN_USE when fixed assets exist; same framework still OK', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'OOO', type: 'llc', taxId: '732829320' }, h.token)).body;
    const E = `${h.H}/entities/${ent.id}`;
    expect((await ts.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).status).toBe(200);
    expect((await ts.api('POST', `${E}/fixed-assets`, asset(), h.token)).status).toBe(201);
    const r = await ts.api('PUT', `${E}/books`, { framework: 'fr', currency: 'EUR' }, h.token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('IN_USE');
    expect((await ts.api('GET', `${E}/books`, undefined, h.token)).body.framework).toBe('ru');
    expect((await ts.api('PUT', `${E}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).status).toBe(200);
  });

  it('fr flow: 213 / 2813 / 6811, yearly periods', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const ent = (await ts.api('POST', `${h.H}/entities`, { name: 'SAS', type: 'llc', taxId: '732829320' }, h.token)).body;
    const E = `${h.H}/entities/${ent.id}`;
    await ts.api('PUT', `${E}/books`, { framework: 'fr', currency: 'EUR' }, h.token);
    expect((await ts.api('POST', `${E}/fixed-assets`, asset({ account: '01' }), h.token)).status).toBe(400);
    const a = await ts.api('POST', `${E}/fixed-assets`, { name: 'Machine', account: '213', cost: 3600, inServiceDate: '2026-07-01', usefulLifeMonths: 24 }, h.token);
    expect(a.status).toBe(201);
    const sch = (await ts.api('GET', `${E}/fixed-assets/${a.body.id}/schedule`, undefined, h.token)).body;
    expect(sch.map((p: any) => [p.period, p.date, p.amount])).toEqual([
      ['2026', '2026-12-31', 900],
      ['2027', '2027-12-31', 1800],
      ['2028', '2028-12-31', 900],
    ]);
    const d = await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, h.token);
    expect(d.status).toBe(200);
    expect(d.body.entries).toHaveLength(1);
    expect(d.body.entries[0]).toMatchObject({ date: '2026-12-31', journal: 'OD', label: 'Dotation Machine 2026', pieceRef: 'AM2026' });
    expect(d.body.entries[0].lines).toEqual([
      { account: '6811', debit: 900, credit: 0, label: 'Dotation Machine 2026', partnerId: null, currency: 'EUR', currencyAmount: 900 },
      { account: '2813', debit: 0, credit: 900, label: 'Dotation Machine 2026', partnerId: null, currency: 'EUR', currencyAmount: 900 },
    ]);
  });

  it('YEAR_CLOSED and ACCOUNT_NOT_LEAF create nothing', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await ruEntity(h);
    const a = (await ts.api('POST', `${E}/fixed-assets`, asset({ inServiceDate: '2025-11-10' }), h.token)).body;
    expect((await ts.api('POST', `${E}/close-year`, { year: 2025 }, h.token)).status).toBe(200);
    const r = await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, h.token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('YEAR_CLOSED');
    expect((await ts.api('GET', `${E}/entries`, undefined, h.token)).body).toEqual([]);
    expect((await ts.api('GET', `${E}/fixed-assets/${a.id}/schedule`, undefined, h.token)).body.every((p: any) => p.entryId === null)).toBe(true);

    const h2 = await setupHousehold(ts, 'RUB');
    const { E: E2 } = await ruEntity(h2);
    await ts.api('POST', `${E2}/fixed-assets`, asset(), h2.token);
    expect((await ts.api('POST', `${E2}/chart`, { code: '02.01', name: 'Аморт.' }, h2.token)).status).toBe(201);
    const nl = await ts.api('POST', `${E2}/depreciation`, { through: '2026-12-31' }, h2.token);
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '02' });
    expect((await ts.api('POST', `${E2}/chart`, { code: '91.02.01', name: 'Прочие' }, h2.token)).status).toBe(201);
    const nl2 = await ts.api('POST', `${E2}/depreciation`, { through: '2026-12-31' }, h2.token);
    expect(nl2.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.02' });
    expect((await ts.api('GET', `${E2}/entries`, undefined, h2.token)).body).toEqual([]);
  });

  it('access: no books 404, viewer 403 on write, restricted member 404', async () => {
    const h = await setupHousehold(ts, 'RUB');
    setFamilyPlan(ts, h.hid);
    const { E } = await ruEntity(h);
    const other = (await ts.api('POST', `${h.H}/entities`, { name: 'Other', type: 'llc' }, h.token)).body;
    const O = `${h.H}/entities/${other.id}`;
    expect((await ts.api('POST', `${O}/fixed-assets`, asset(), h.token)).status).toBe(404);
    expect((await ts.api('GET', `${O}/fixed-assets`, undefined, h.token)).status).toBe(404);
    expect((await ts.api('POST', `${O}/depreciation`, { through: '2026-12-31' }, h.token)).status).toBe(404);
    expect((await ts.api('POST', `${h.H}/entities/nope/fixed-assets`, asset(), h.token)).status).toBe(404);
    const a = (await ts.api('POST', `${E}/fixed-assets`, asset(), h.token)).body;

    const v = await ts.register();
    expect((await ts.api('POST', `${h.H}/members`, { email: v.user.email, role: 'viewer' }, h.token)).status).toBe(201);
    expect((await ts.api('POST', `${E}/fixed-assets`, asset(), v.token)).status).toBe(403);
    expect((await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, v.token)).status).toBe(403);
    expect((await ts.api('GET', `${E}/fixed-assets`, undefined, v.token)).status).toBe(200);
    expect((await ts.api('GET', `${E}/fixed-assets/${a.id}/schedule`, undefined, v.token)).status).toBe(200);

    const m = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: m.user.email, role: 'editor' }, h.token);
    expect((await ts.api('PUT', `${h.H}/members/${m.user.id}/access`, { accounts: 'all', entities: [other.id] }, h.token)).status).toBe(200);
    expect((await ts.api('GET', `${E}/fixed-assets`, undefined, m.token)).status).toBe(404);
    expect((await ts.api('GET', `${E}/fixed-assets/${a.id}/schedule`, undefined, m.token)).status).toBe(404);
    expect((await ts.api('POST', `${E}/fixed-assets`, asset(), m.token)).status).toBe(404);
    expect((await ts.api('POST', `${E}/depreciation`, { through: '2026-12-31' }, m.token)).status).toBe(404);
  });

  it('backup → restore keeps assets and posted entry links', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent, E } = await ruEntity(h);
    const a = (await ts.api('POST', `${E}/fixed-assets`, asset(), h.token)).body;
    await ts.api('POST', `${E}/fixed-assets`, asset({ name: 'Tiny', cost: 1 }), h.token);
    await ts.api('POST', `${E}/depreciation`, { through: '2026-03-31' }, h.token);
    const bk = await ts.api('GET', `${h.H}/backup`, undefined, h.token);
    expect(bk.status).toBe(200);
    expect(bk.body.fixedAssets).toHaveLength(2);
    const sch = (await ts.api('GET', `${E}/fixed-assets/${a.id}/schedule`, undefined, h.token)).body;
    expect(bk.body.fixedAssets[0]).toEqual({
      id: a.id, entityId: ent.id, name: 'Car', account: '01', cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3,
      posted: [{ period: '2026-02', entryId: sch[0].entryId }, { period: '2026-03', entryId: sch[1].entryId }],
    });
    expect(bk.body.fixedAssets[1].posted).toEqual([{ period: '2026-02', entryId: null }, { period: '2026-03', entryId: expect.any(String) }]);

    const rs = await ts.api('POST', '/api/households/restore', bk.body, h.token);
    expect(rs.status).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const ent2 = (await ts.api('GET', `${H2}/entities`, undefined, h.token)).body[0];
    const E2 = `${H2}/entities/${ent2.id}`;
    const list = (await ts.api('GET', `${E2}/fixed-assets`, undefined, h.token)).body;
    expect(list.map((x: any) => x.name)).toEqual(['Car', 'Tiny']);
    expect(list[0].entityId).toBe(ent2.id);
    expect(list[0].id).not.toBe(a.id);
    const entries2 = (await ts.api('GET', `${E2}/entries`, undefined, h.token)).body;
    const sch2 = (await ts.api('GET', `${E2}/fixed-assets/${list[0].id}/schedule`, undefined, h.token)).body;
    const ids = new Set(entries2.map((e: any) => e.id));
    expect(ids.has(sch2[0].entryId)).toBe(true);
    expect(ids.has(sch2[1].entryId)).toBe(true);
    expect(sch2[2].entryId).toBeNull();
    expect(entries2.find((e: any) => e.id === sch2[0].entryId).pieceRef).toBe('AM202602');
    const again = await ts.api('POST', `${E2}/depreciation`, { through: '2026-03-31' }, h.token);
    expect(again.body).toEqual({ entries: [] });

    const bad = structuredClone(bk.body);
    bad.fixedAssets[0].posted[0].entryId = 'dangling';
    const rb = await ts.api('POST', '/api/households/restore', bad, h.token);
    expect(rb.status).toBe(400);
    expect(rb.body.error.code).toBe('VALIDATION');
  });
});

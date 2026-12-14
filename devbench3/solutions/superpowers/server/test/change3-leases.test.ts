/** CHANGE3.md — lessee leases: contract, schedule, liability, modification, posting, backup. */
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
async function books(h: H, fw: 'ru' | 'fr' = 'ru', currency = 'RUB') {
  const body: any = { name: fw === 'ru' ? 'OOO' : 'SAS', type: 'llc' };
  if (fw === 'fr') body.taxId = '732829320';
  const ent = (await ts.api('POST', `${h.H}/entities`, body, h.token)).body;
  const E = `${h.H}/entities/${ent.id}`;
  expect((await ts.api('PUT', `${E}/books`, { framework: fw, currency }, h.token)).status).toBe(200);
  return { ent, E };
}
const lease = (o: Record<string, unknown> = {}) => ({
  name: 'Office', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 3, payment: 1000, annualRate: '12', ...o,
});
const ln = (account: string, debit: number, credit: number, label: string, currency = 'RUB', currencyAmount = debit || credit) =>
  ({ account, debit, credit, label, partnerId: null, currency, currencyAmount });
const strip = (e: any) => ({ date: e.date, journal: e.journal, label: e.label, pieceRef: e.pieceRef, lines: e.lines, reversalOf: e.reversalOf });

describe('lease contract (CHANGE3 §1)', () => {
  it('create, list, get, validation', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { ent, E } = await books(h);
    const r = await ts.api('POST', `${E}/leases`, lease(), h.token);
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: r.body.id, entityId: ent.id, name: 'Office', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', currency: 'RUB',
      startDate: '2026-01-31', termMonths: 3, payment: 1000, annualRate: '12', initialLiability: 2941, modifications: [],
      version: 1, postedThrough: null,
    });
    const r2 = await ts.api('POST', `${E}/leases`, lease({ name: 'Car', annualRate: '7.5000', cashAccount: '52', termMonths: 600 }), h.token);
    expect(r2.status).toBe(201);
    expect(r2.body.annualRate).toBe('7.5000');
    expect((await ts.api('GET', `${E}/leases`, undefined, h.token)).body.map((x: any) => x.name)).toEqual(['Office', 'Car']);
    expect((await ts.api('GET', `${E}/leases/${r.body.id}`, undefined, h.token)).body).toEqual(r.body);
    expect((await ts.api('GET', `${E}/leases/nope`, undefined, h.token)).status).toBe(404);
    await ts.api('POST', `${E}/chart`, { code: '76.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '76.02', name: 'Leases' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '01.01', name: 'ROU' }, h.token);
    const ok = (o: Record<string, unknown> = {}) => lease({ assetAccount: '01.01', liabilityAccount: '76.02', ...o });
    for (const bad of [
      ok({ name: '' }), ok({ name: 'x'.repeat(101) }), ok({ name: 'a|b' }), ok({ name: 5 }), lease({ liabilityAccount: '76.02' }),
      ok({ assetAccount: '02' }), ok({ assetAccount: '99.99' }), ok({ liabilityAccount: '76' }), ok({ liabilityAccount: '60' }), ok({ cashAccount: '50' }),
      ok({ liabilityAccount: '76.01' }), ok({ startDate: '2026-02-30' }), ok({ termMonths: 0 }), ok({ termMonths: 601 }), ok({ termMonths: 1.5 }),
      ok({ payment: 0 }), ok({ payment: '10' }), ok({ annualRate: '100' }), ok({ annualRate: '1.23456' }), ok({ annualRate: 12 }), ok({ annualRate: '.5' }),
    ]) {
      const b = await ts.api('POST', `${E}/leases`, bad, h.token);
      expect(b.status, JSON.stringify(bad)).toBe(400);
      expect(b.body.error.code).toBe('VALIDATION');
    }
    expect((await ts.api('POST', `${E}/leases`, ok({ name: 'я'.repeat(100), annualRate: '0' }), h.token)).status).toBe(201);
  });

  it('access: fr UNSUPPORTED, no books 404, viewer 403', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const { E: F } = await books(h, 'fr', 'EUR');
    for (const [m, p, b] of [['GET', '/leases'], ['POST', '/leases', lease()], ['POST', '/leases/post', { through: '2026-12-31' }], ['GET', '/leases/x/schedule']] as const) {
      const r = await ts.api(m, F + p, b, h.token);
      expect(r.status, p).toBe(422);
      expect(r.body.error.code).toBe('UNSUPPORTED');
    }
    const other = (await ts.api('POST', `${h.H}/entities`, { name: 'Other', type: 'llc' }, h.token)).body;
    expect((await ts.api('GET', `${h.H}/entities/${other.id}/leases`, undefined, h.token)).status).toBe(404);
    const h2 = await setupHousehold(ts, 'RUB');
    const { E } = await books(h2);
    const v = await ts.register();
    expect((await ts.api('POST', `${h2.H}/members`, { email: v.user.email, role: 'viewer' }, h2.token)).status).toBe(201);
    expect((await ts.api('POST', `${E}/leases`, lease(), v.token)).status).toBe(403);
    expect((await ts.api('GET', `${E}/leases`, undefined, v.token)).status).toBe(200);
  });
});

describe('schedule, liability, posting, modification (CHANGE3 §2–4)', () => {
  it('RUB lease end to end', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    const l = (await ts.api('POST', `${E}/leases`, lease(), h.token)).body;
    const L = `${E}/leases/${l.id}`;
    const sch = await ts.api('GET', `${L}/schedule`, undefined, h.token);
    expect(sch.body).toEqual({
      currency: 'RUB', initialLiability: 2941, rouCost: 2941,
      rows: [
        { n: 1, date: '2026-02-28', opening: 2941, interest: 29, payment: 1000, principal: 971, closing: 1970, depreciation: 980, entryId: null },
        { n: 2, date: '2026-03-31', opening: 1970, interest: 20, payment: 1000, principal: 980, closing: 990, depreciation: 981, entryId: null },
        { n: 3, date: '2026-04-30', opening: 990, interest: 10, payment: 1000, principal: 990, closing: 0, depreciation: 980, entryId: null },
      ],
    });
    expect((await ts.api('GET', `${L}/liability?date=2026-02-28`, undefined, h.token)).body).toEqual({ currency: 'RUB', balance: 1970, shortTerm: 1970, longTerm: 0 });
    expect((await ts.api('GET', `${L}/liability?date=2026-01-30`, undefined, h.token)).body).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
    expect((await ts.api('GET', `${L}/liability`, undefined, h.token)).status).toBe(400);
    expect((await ts.api('GET', `${L}/liability?date=2026-13-01`, undefined, h.token)).status).toBe(400);

    // modification before posting → LEASE_PERIODS; bad dates → VALIDATION
    const mod = { date: '2026-02-28', payment: 500, annualRate: '0', termMonths: 4 };
    expect((await ts.api('POST', `${L}/modify`, mod, h.token)).body.error.code).toBe('LEASE_PERIODS');
    for (const bad of [{ ...mod, date: '2026-02-27' }, { ...mod, date: '2026-04-30' }, { ...mod, termMonths: 1 }, { ...mod, payment: 0 }, { ...mod, annualRate: 'x' }, { date: '2026-02-28' }]) {
      const b = await ts.api('POST', `${L}/modify`, bad, h.token);
      expect(b.status, JSON.stringify(bad)).toBe(400);
    }

    expect((await ts.api('POST', `${E}/leases/post`, { through: 'x' }, h.token)).status).toBe(400);
    const p = await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token);
    expect(p.status).toBe(200);
    expect(p.body.entries.map(strip)).toEqual([
      { date: '2026-01-31', journal: 'OD', label: 'Признание аренды Office', pieceRef: 'LS20260131', reversalOf: null,
        lines: [ln('01', 2941, 0, 'Признание аренды Office'), ln('76', 0, 2941, 'Признание аренды Office')] },
      { date: '2026-02-28', journal: 'OD', label: 'Аренда Office 1', pieceRef: 'LS20260228', reversalOf: null,
        lines: [ln('91.02', 29, 0, 'Аренда Office 1'), ln('76', 0, 29, 'Аренда Office 1'), ln('76', 1000, 0, 'Аренда Office 1'),
          ln('51', 0, 1000, 'Аренда Office 1'), ln('91.02', 980, 0, 'Аренда Office 1'), ln('02', 0, 980, 'Аренда Office 1')] },
    ]);
    expect((await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token)).body).toEqual({ entries: [] });
    const sch2 = (await ts.api('GET', `${L}/schedule`, undefined, h.token)).body;
    expect(sch2.rows.map((r: any) => r.entryId)).toEqual([p.body.entries[1].id, null, null]);

    // modification Δ < 0 within carrying amount
    const m = await ts.api('POST', `${L}/modify`, mod, h.token);
    expect(m.status).toBe(200);
    const mid = m.body.modifications[0].entryId;
    expect(m.body).toEqual({ ...l, version: 3, postedThrough: '2026-02-28', modifications: [{ date: '2026-02-28', payment: 500, annualRate: '0', termMonths: 4, liability: 1500, difference: -470, entryId: mid }] });
    const ents = (await ts.api('GET', `${E}/entries`, undefined, h.token)).body;
    const me = ents.find((e: any) => e.id === mid);
    expect(strip(me)).toEqual({ date: '2026-02-28', journal: 'OD', label: 'Модификация аренды Office', pieceRef: 'LM20260228', reversalOf: null,
      lines: [ln('76', 470, 0, 'Модификация аренды Office'), ln('01', 0, 470, 'Модификация аренды Office')] });
    const sch3 = (await ts.api('GET', `${L}/schedule`, undefined, h.token)).body;
    expect(sch3.rows.map((r: any) => [r.n, r.date, r.opening, r.payment, r.closing, r.depreciation])).toEqual([
      [1, '2026-02-28', 2941, 1000, 1970, 980], [2, '2026-03-31', 1500, 500, 1000, 497], [3, '2026-04-30', 1000, 500, 500, 497], [4, '2026-05-31', 500, 500, 0, 497],
    ]);
    // second modification at the same date: Δ < 0 beyond carrying amount (1491) → 91.01 remainder
    const m2 = await ts.api('POST', `${L}/modify`, { date: '2026-02-28', payment: 1, annualRate: '0', termMonths: 2 }, h.token);
    expect(m2.status).toBe(200);
    expect(m2.body.modifications[1]).toMatchObject({ liability: 1, difference: -1969 });
    const me2 = (await ts.api('GET', `${E}/entries`, undefined, h.token)).body.find((e: any) => e.id === m2.body.modifications[1].entryId);
    expect(me2.lines.map((x: any) => [x.account, x.debit, x.credit])).toEqual([['76', 1969, 0], ['01', 0, 1491], ['91.01', 0, 478]]);
    // after posting row 2 no modification at row 1
    const p2 = await ts.api('POST', `${E}/leases/post`, { through: '2026-12-31' }, h.token);
    expect(p2.body.entries.map((e: any) => [e.label, e.lines.map((x: any) => [x.account, x.debit, x.credit])])).toEqual([
      ['Аренда Office 2', [['76', 1, 0], ['51', 0, 1]]],
    ]);
    expect((await ts.api('POST', `${L}/modify`, mod, h.token)).body.error.code).toBe('LEASE_PERIODS');
    expect((await ts.api('GET', `${L}/liability?date=2026-12-31`, undefined, h.token)).body).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
  });

  it('posting checks: YEAR_CLOSED, ACCOUNT_NOT_LEAF, nothing created', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    await ts.api('POST', `${E}/leases`, lease({ startDate: '2025-12-15', termMonths: 2 }), h.token);
    expect((await ts.api('POST', `${E}/close-year`, { year: 2025 }, h.token)).status).toBe(200);
    const r = await ts.api('POST', `${E}/leases/post`, { through: '2026-12-31' }, h.token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('YEAR_CLOSED');
    const h2 = await setupHousehold(ts, 'RUB');
    const { E: E2 } = await books(h2);
    await ts.api('POST', `${E2}/leases`, lease(), h2.token);
    await ts.api('POST', `${E2}/chart`, { code: '91.02.01', name: 'x' }, h2.token);
    const r2 = await ts.api('POST', `${E2}/leases/post`, { through: '2026-12-31' }, h2.token);
    expect(r2.status).toBe(422);
    expect(r2.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.02' });
    expect((await ts.api('GET', `${E2}/entries`, undefined, h2.token)).body).toEqual([]);
    // only recognition is due → no 91.02 lines needed
    expect((await ts.api('POST', `${E2}/leases/post`, { through: '2026-02-01' }, h2.token)).body.entries).toHaveLength(1);
  });

  it('currency lease (USD liability and cash on RUB books)', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    await ts.api('POST', `${E}/chart`, { code: '76.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h.token);
    const bad = await ts.api('POST', `${E}/leases`, lease({ liabilityAccount: '76.01' }), h.token);
    expect(bad.status).toBe(400);
    const l = (await ts.api('POST', `${E}/leases`, lease({ liabilityAccount: '76.01', cashAccount: '52.01' }), h.token)).body;
    expect(l.currency).toBe('USD');
    expect(l.initialLiability).toBe(2941);
    const L = `${E}/leases/${l.id}`;
    const miss = await ts.api('GET', `${L}/schedule`, undefined, h.token);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-31' });
    expect((await ts.api('GET', `${L}/liability?date=2026-03-01`, undefined, h.token)).status).toBe(422);
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90' }, h.token);
    expect((await ts.api('GET', `${L}/schedule`, undefined, h.token)).body.rouCost).toBe(264690);
    await ts.api('PUT', `${h.H}/rates/USD/2026-02-15`, { rate: '100' }, h.token);
    const p = await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token);
    expect(p.status).toBe(200);
    const lb = 'Аренда Office 1';
    expect(p.body.entries[0].lines).toEqual([ln('01', 264690, 0, 'Признание аренды Office'), ln('76.01', 0, 264690, 'Признание аренды Office', 'USD', 2941)]);
    expect(p.body.entries[1].lines).toEqual([
      ln('91.02', 2900, 0, lb), ln('76.01', 0, 2900, lb, 'USD', 29), ln('76.01', 100000, 0, lb, 'USD', 1000), ln('52.01', 0, 100000, lb, 'USD', 1000),
      ln('91.02', 88230, 0, lb), ln('02', 0, 88230, lb),
    ]);
    // Δ > 0 modification in USD at rate 100
    const m = await ts.api('POST', `${L}/modify`, { date: '2026-02-28', payment: 1000, annualRate: '0', termMonths: 5 }, h.token);
    expect(m.status).toBe(200);
    expect(m.body.modifications[0]).toMatchObject({ liability: 4000, difference: 2030 });
    const me = (await ts.api('GET', `${E}/entries`, undefined, h.token)).body.find((e: any) => e.id === m.body.modifications[0].entryId);
    expect(me.lines).toEqual([ln('01', 203000, 0, 'Модификация аренды Office'), ln('76.01', 0, 203000, 'Модификация аренды Office', 'USD', 2030)]);
    const rows = (await ts.api('GET', `${L}/schedule`, undefined, h.token)).body.rows;
    expect(rows.slice(1).map((r: any) => r.depreciation)).toEqual([94865, 94865, 94865, 94865]);
  });

  it('modify RATE_MISSING and YEAR_CLOSED change nothing', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    await ts.api('POST', `${E}/chart`, { code: '76.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2025-01-01`, { rate: '90' }, h.token);
    const l = (await ts.api('POST', `${E}/leases`, lease({ liabilityAccount: '76.01', cashAccount: '52.01', startDate: '2025-11-30' }), h.token)).body;
    await ts.api('POST', `${E}/leases/post`, { through: '2025-12-31' }, h.token);
    await ts.api('POST', `${E}/close-year`, { year: 2025 }, h.token);
    const r = await ts.api('POST', `${E}/leases/${l.id}/modify`, { date: '2025-12-30', payment: 2000, annualRate: '12', termMonths: 3 }, h.token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('YEAR_CLOSED');
    expect((await ts.api('GET', `${E}/leases/${l.id}`, undefined, h.token)).body.modifications).toEqual([]);
  });
});

describe('backup / restore (CHANGE3 §5)', () => {
  it('keeps leases, modifications and posted links', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(h);
    const l = (await ts.api('POST', `${E}/leases`, lease(), h.token)).body;
    await ts.api('POST', `${E}/leases`, lease({ name: 'Second', startDate: '2026-05-01' }), h.token);
    await ts.api('POST', `${E}/leases/post`, { through: '2026-02-28' }, h.token);
    await ts.api('POST', `${E}/leases/${l.id}/modify`, { date: '2026-02-28', payment: 500, annualRate: '0', termMonths: 4 }, h.token);
    const bk = (await ts.api('GET', `${h.H}/backup`, undefined, h.token)).body;
    expect(bk.leases).toHaveLength(2);
    const rs = await ts.api('POST', '/api/households/restore', bk, h.token);
    expect(rs.status).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const ents = (await ts.api('GET', `${H2}/entities`, undefined, h.token)).body;
    const E2 = `${H2}/entities/${ents[0].id}`;
    const before = (await ts.api('GET', `${E}/leases`, undefined, h.token)).body;
    const after = (await ts.api('GET', `${E2}/leases`, undefined, h.token)).body;
    const entries2 = (await ts.api('GET', `${E2}/entries`, undefined, h.token)).body;
    // CHANGE4 §4: restored leases are new (version 1), postedThrough as in the backup
    expect(after.map((x: any) => x.version)).toEqual([1, 1]);
    expect(after.map((x: any) => x.postedThrough)).toEqual(['2026-02-28', null]);
    expect(after.map((x: any) => ({ ...x, id: 0, entityId: 0, version: 0, modifications: x.modifications.map((m: any) => ({ ...m, entryId: 0 })) })))
      .toEqual(before.map((x: any) => ({ ...x, id: 0, entityId: 0, version: 0, modifications: x.modifications.map((m: any) => ({ ...m, entryId: 0 })) })));
    expect(entries2.map((e: any) => e.id)).toContain(after[0].modifications[0].entryId);
    const s2 = (await ts.api('GET', `${E2}/leases/${after[0].id}/schedule`, undefined, h.token)).body;
    expect(entries2.map((e: any) => e.id)).toContain(s2.rows[0].entryId);
    expect((await ts.api('POST', `${E2}/leases/post`, { through: '2026-02-28' }, h.token)).body).toEqual({ entries: [] });
    const bk2 = (await ts.api('GET', `${H2}/backup`, undefined, h.token)).body;
    expect(bk2.leases).toHaveLength(2);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, newHousehold, newUser, client, type TestServer } from './helpers.js';
import { db } from '../src/db.js';
import { schedule } from '../src/modules/fo-finance.js';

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

async function entity(u: U, H: string, name: string, type: string, residence: string | null, taxId: string | null = null): Promise<string> {
  const r = await u.post(`${H}/entities`, { name, type, taxId, residence });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

async function own(u: U, H: string, ownerId: string, ownedId: string, percent: string, from = '2020-01-01', to: string | null = null): Promise<void> {
  const r = await u.post(`${H}/ownerships`, { ownerId, ownedId, percent, from, to });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}

const line = (account: string, debit: number, credit: number) => ({ account, debit, credit });

async function seed(u: U, H: string, id: string, date: string, debitAcc: string, creditAcc: string, amount: number): Promise<void> {
  const r = await u.post(`${H}/entities/${id}/entries`, { date, journal: 'OD', label: 'Seed', pieceRef: 'S1', lines: [line(debitAcc, amount, 0), line(creditAcc, 0, amount)] });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}

async function setup() {
  const { u, hid, H } = await newHousehold(ts.base, 'RUB');
  familyPlan(hid);
  return { u, hid, H };
}

const entryCount = (hid: string): number => db().get<{ c: number }>('SELECT COUNT(*) AS c FROM acc_entries WHERE hid = ?', hid)!.c;

describe('entity residence', () => {
  it('validates, defaults to null and survives PATCH without the field', async () => {
    const { u, H } = await setup();
    const r = await u.post(`${H}/entities`, { name: 'A', type: 'llc' });
    expect(r.body.residence).toBeNull();
    for (const bad of ['ru', 'RUS', 'R', 1, '']) expect((await u.post(`${H}/entities`, { name: 'B', type: 'llc', residence: bad })).status).toBe(400);
    const p = await u.patch(`${H}/entities/${r.body.id}`, { residence: 'FR' });
    expect(p.body).toMatchObject({ residence: 'FR', version: 2 });
    const p2 = await u.patch(`${H}/entities/${r.body.id}`, { taxId: 'X1' });
    expect(p2.body).toMatchObject({ residence: 'FR', taxId: 'X1', version: 3 });
    expect((await u.patch(`${H}/entities/${r.body.id}`, { residence: 'fr' })).status).toBe(400);
  });
});

describe('chart', () => {
  it('new builtin accounts; fr 4571 allowed as sub-account of 457', async () => {
    const { u, H } = await setup();
    const fr = await entity(u, H, 'SAS', 'llc', 'FR', '443061841');
    const ru = await entity(u, H, 'OOO', 'llc', 'RU');
    await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' });
    await u.put(`${H}/entities/${ru}/books`, { framework: 'ru', currency: 'RUB' });
    const frCodes = (await u.get(`${H}/entities/${fr}/chart`)).body.map((a: any) => a.code);
    for (const c of ['2813', '442', '457', '6811']) expect(frCodes).toContain(c);
    expect((await u.get(`${H}/entities/${ru}/chart`)).body.find((a: any) => a.code === '02')).toEqual({ code: '02', name: 'Амортизация основных средств', custom: false });
    expect((await u.post(`${H}/entities/${fr}/chart`, { code: '4571', name: 'Dupont' })).status).toBe(201);
  });
});

describe('dividends ru', () => {
  it('RU person 13 %, entries, listing, access', async () => {
    const { u, hid, H } = await setup();
    const ed = await newUser(ts.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    const payer = await entity(u, H, 'OOO', 'llc', 'RU');
    const person = await entity(u, H, 'Ivan', 'individual', 'RU');
    await u.put(`${H}/entities/${payer}/books`, { framework: 'ru', currency: 'RUB' });
    await seed(u, H, payer, '2026-01-10', '51', '84', 100000000);
    await own(u, H, person, payer, '100');
    const E = `${H}/entities/${payer}`;
    expect((await ed.post(`${E}/dividends`, { date: '2026-03-01', amount: 10000000, pieceRef: 'D1' })).status).toBe(403);
    expect((await u.post(`${H}/entities/${person}/dividends`, { date: '2026-03-01', amount: 1, pieceRef: 'D1' })).status).toBe(404);
    for (const b of [{ date: '2026-02-30', amount: 1, pieceRef: 'D' }, { date: '2026-03-01', amount: 0, pieceRef: 'D' }, { date: '2026-03-01', amount: 1.5, pieceRef: 'D' },
      { date: '2026-03-01', amount: 1, pieceRef: '' }, { date: '2026-03-01', amount: 1, pieceRef: 'x'.repeat(51) }]) {
      expect((await u.post(`${E}/dividends`, b)).status).toBe(400);
    }
    const r = await u.post(`${E}/dividends`, { date: '2026-03-01', amount: 10000000, pieceRef: 'D1' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({
      entityId: payer, date: '2026-03-01', amount: 10000000, pieceRef: 'D1',
      recipients: [{
        entityId: person, percent: '100', gross: 10000000, withholding: [{ kind: 'ndfl', rate: '13', amount: 1300000 }], net: 8700000,
        basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'],
      }],
      totalGross: 10000000, totalWithholding: 1300000, totalNet: 8700000,
    });
    expect(r.body.entryIds).toHaveLength(2);
    const od = (await u.get(`${E}/entries/${r.body.entryIds[0]}`)).body;
    expect(od).toMatchObject({ journal: 'OD', label: 'Начисление дивидендов', pieceRef: 'D1', date: '2026-03-01' });
    const L = 'Начисление дивидендов';
    expect(od.lines).toEqual([
      { account: '84', debit: 10000000, credit: 0, label: L, partnerId: null, currency: 'RUB', currencyAmount: 10000000 },
      { account: '75', debit: 0, credit: 10000000, label: L, partnerId: person, currency: 'RUB', currencyAmount: 10000000 },
      { account: '75', debit: 1300000, credit: 0, label: L, partnerId: person, currency: 'RUB', currencyAmount: 1300000 },
      { account: '68.01', debit: 0, credit: 1300000, label: L, partnerId: null, currency: 'RUB', currencyAmount: 1300000 },
    ]);
    const bq = (await u.get(`${E}/entries/${r.body.entryIds[1]}`)).body;
    const L2 = 'Выплата дивидендов';
    expect(bq).toMatchObject({ journal: 'BQ', label: L2 });
    expect(bq.lines).toEqual([
      { account: '75', debit: 8700000, credit: 0, label: L2, partnerId: person, currency: 'RUB', currencyAmount: 8700000 },
      { account: '51', debit: 0, credit: 8700000, label: L2, partnerId: null, currency: 'RUB', currencyAmount: 8700000 },
    ]);
    const r0 = await u.post(`${E}/dividends`, { date: '2026-01-15', amount: 100, pieceRef: 'D0' });
    expect(r0.status).toBe(201);
    const list = (await ed.get(`${E}/dividends`)).body;
    expect(list.map((d: any) => d.id)).toEqual([r0.body.id, r.body.id]);
    expect(list[1]).toEqual(r.body);
    // immutable / IN_USE
    expect((await u.del(`${E}/dividends/${r.body.id}`)).status).toBe(404);
    const o = (await u.get(`${H}/ownerships`)).body[0];
    expect((await u.del(`${H}/ownerships/${o.id}`)).status).toBe(204);
    expect((await u.del(`${H}/entities/${person}`)).body.error.code).toBe('IN_USE');
    expect(entryCount(hid)).toBe(5);
  });

  it('NDFL progressive threshold and non-resident individual', async () => {
    const { u, H } = await setup();
    const p1 = await entity(u, H, 'OOO1', 'llc', 'RU');
    const p2 = await entity(u, H, 'OOO2', 'llc', 'RU');
    const person = await entity(u, H, 'Ivan', 'individual', 'RU');
    const foreigner = await entity(u, H, 'John', 'individual', 'GB');
    for (const p of [p1, p2]) {
      await u.put(`${H}/entities/${p}/books`, { framework: 'ru', currency: 'RUB' });
      await seed(u, H, p, '2026-01-10', '51', '84', 1000000000);
    }
    await own(u, H, person, p1, '100');
    await own(u, H, person, p2, '50');
    await own(u, H, foreigner, p2, '50');
    // previous year does not count
    expect((await u.post(`${H}/entities/${p1}/dividends`, { date: '2025-12-31', amount: 0 + 230000000, pieceRef: 'A' })).status).toBe(422); // no profit yet in 2025
    const a = await u.post(`${H}/entities/${p1}/dividends`, { date: '2026-02-01', amount: 230000000, pieceRef: 'A' });
    expect(a.body.recipients[0].withholding).toEqual([{ kind: 'ndfl', rate: '13', amount: 29900000 }]);
    // B = 230 000 000, gross 20 000 000 via the second payer (50 % of 40 000 000)
    const b = await u.post(`${H}/entities/${p2}/dividends`, { date: '2026-03-01', amount: 40000000, pieceRef: 'B' });
    expect(b.status).toBe(201);
    const [rp, rf] = b.body.recipients.sort((x: any, y: any) => (x.entityId === person ? -1 : y.entityId === person ? 1 : 0));
    expect(rp).toMatchObject({ entityId: person, percent: '50', gross: 20000000, withholding: [{ kind: 'ndfl', rate: '13/15', amount: 2800000 }] });
    expect(rf).toMatchObject({ entityId: foreigner, gross: 20000000, withholding: [{ kind: 'ndfl', rate: '15', amount: 3000000 }], basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] });
    const c = await u.post(`${H}/entities/${p1}/dividends`, { date: '2026-04-01', amount: 12345, pieceRef: 'C' });
    expect(c.body.recipients[0].withholding).toEqual([{ kind: 'ndfl', rate: '15', amount: 1900 }]); // Rr(1851.75)
    const d = await u.post(`${H}/entities/${p2}/dividends`, { date: '2026-04-01', amount: 24690, pieceRef: 'D' });
    expect(d.body.recipients.find((x: any) => x.entityId === foreigner).withholding).toEqual([{ kind: 'ndfl', rate: '15', amount: 1900 }]);
    // new year resets the base
    const e = await u.post(`${H}/entities/${p1}/dividends`, { date: '2027-01-10', amount: 1000, pieceRef: 'E' });
    expect(e.body.recipients[0].withholding).toEqual([{ kind: 'ndfl', rate: '13', amount: 100 }]); // Rr(130)
  });

  it('companies: 0 % after 365 days ≥ 50 %, 13 %, 15 %; recipient entry; validation order', async () => {
    const { u, hid, H } = await setup();
    const payer = await entity(u, H, 'Payer', 'llc', 'RU');
    const parent = await entity(u, H, 'Parent', 'llc', 'RU');
    const minor = await entity(u, H, 'Minor', 'llc', 'RU');
    const foreign = await entity(u, H, 'Foreign', 'llc', 'CY');
    await u.put(`${H}/entities/${payer}/books`, { framework: 'ru', currency: 'RUB' });
    await u.put(`${H}/entities/${parent}/books`, { framework: 'ru', currency: 'RUB' });
    await seed(u, H, payer, '2025-01-10', '51', '84', 10000000);
    await own(u, H, parent, payer, '60', '2025-03-01');
    await own(u, H, minor, payer, '20.5', '2025-03-01');
    await own(u, H, foreign, payer, '19.5', '2025-03-01');
    const E = `${H}/entities/${payer}`;
    // date − 365 days = 2025-03-01 → held every day
    const r = await u.post(`${E}/dividends`, { date: '2026-03-01', amount: 1000000, pieceRef: 'D1' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.recipients).toEqual([
      { entityId: parent, percent: '60', gross: 600000, withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], net: 600000, basis: ['НК РФ ст. 284 п. 3 пп. 1'] },
      { entityId: minor, percent: '20.5', gross: 205000, withholding: [{ kind: 'profit_tax', rate: '13', amount: 26650 }], net: 178350, basis: ['НК РФ ст. 284 п. 3 пп. 2'] },
      { entityId: foreign, percent: '19.5', gross: 195000, withholding: [{ kind: 'profit_tax', rate: '15', amount: 29250 }], net: 165750, basis: ['НК РФ ст. 284 п. 3 пп. 3'] },
    ].sort((a, b) => (a.entityId < b.entityId ? -1 : 1)));
    expect(r.body.entryIds).toHaveLength(3);
    const od = (await u.get(`${E}/entries/${r.body.entryIds[0]}`)).body;
    expect(od.lines.filter((l: any) => l.account === '68.04').map((l: any) => l.credit).sort()).toEqual([26650, 29250]);
    expect(od.lines.some((l: any) => l.partnerId === parent && l.debit > 0)).toBe(false);
    const rec = (await u.get(`${H}/entities/${parent}/entries/${r.body.entryIds[2]}`)).body;
    expect(rec).toMatchObject({ journal: 'BQ', label: 'Дивиденды получены', pieceRef: 'D1', date: '2026-03-01' });
    expect(rec.lines).toEqual([
      { account: '51', debit: 600000, credit: 0, label: 'Дивиденды получены', partnerId: null, currency: 'RUB', currencyAmount: 600000 },
      { account: '91.01', debit: 0, credit: 600000, label: 'Дивиденды получены', partnerId: payer, currency: 'RUB', currencyAmount: 600000 },
    ]);
    // one day earlier: not yet 365 days → 13 %
    const r2 = await u.post(`${E}/dividends`, { date: '2026-02-28', amount: 1000, pieceRef: 'D2' });
    expect(r2.body.recipients.find((x: any) => x.entityId === parent).withholding).toEqual([{ kind: 'profit_tax', rate: '13', amount: 78 }]);

    // validation order
    const no = await u.post(`${E}/dividends`, { date: '2025-02-01', amount: 1000, pieceRef: 'X' });
    expect(no.status).toBe(422);
    expect(no.body.error.code).toBe('NO_OWNERS');
    const ins = await u.post(`${E}/dividends`, { date: '2026-06-01', amount: 100000000, pieceRef: 'X' });
    expect(ins.status).toBe(422);
    expect(ins.body.error).toMatchObject({ code: 'INSUFFICIENT_PROFIT', available: 10000000 - 1000000 - 1000 });
    await u.patch(`${H}/entities/${minor}`, { residence: null });
    const rr = await u.post(`${E}/dividends`, { date: '2026-06-01', amount: 1000, pieceRef: 'X' });
    expect(rr.status).toBe(422);
    expect(rr.body.error).toMatchObject({ code: 'RESIDENCE_REQUIRED', entityId: minor });
    await u.patch(`${H}/entities/${minor}`, { residence: 'RU' });
    // closed recipient year
    await u.post(`${H}/entities/${parent}/close-year`, { year: 2026 });
    const before = entryCount(hid);
    expect((await u.post(`${E}/dividends`, { date: '2026-06-01', amount: 1000, pieceRef: 'X' })).status).toBe(409);
    expect(entryCount(hid)).toBe(before);
    expect((await u.get(`${E}/dividends`)).body).toHaveLength(2);
  });

  it('ACCOUNT_NOT_LEAF in line order; closed year comes first', async () => {
    const { u, hid, H } = await setup();
    const payer = await entity(u, H, 'Payer', 'llc', 'RU');
    const parent = await entity(u, H, 'Parent', 'llc', 'RU');
    const person = await entity(u, H, 'Ivan', 'individual', 'RU');
    const E = `${H}/entities/${payer}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    await u.put(`${H}/entities/${parent}/books`, { framework: 'ru', currency: 'RUB' });
    await seed(u, H, payer, '2025-01-10', '51', '84', 10000000);
    await own(u, H, parent, payer, '60');
    await own(u, H, person, payer, '40');
    const body = { date: '2026-06-01', amount: 1000, pieceRef: 'X' };
    await u.post(`${H}/entities/${parent}/chart`, { code: '91.01.01', name: 'Дивиденды' });
    const nl = await u.post(`${E}/dividends`, body);
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.01' });
    await u.post(`${E}/chart`, { code: '68.01.01', name: 'НДФЛ дивиденды' });
    expect((await u.post(`${E}/dividends`, body)).body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '68.01' });
    await u.post(`${E}/chart`, { code: '75.01', name: 'Учредители' });
    expect((await u.post(`${E}/dividends`, body)).body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '75' });
    await u.post(`${E}/chart`, { code: '84.01', name: 'Прибыль' }); // 84 has entries → IN_USE, stays a leaf
    await u.post(`${E}/close-year`, { year: 2025 });
    await u.post(`${E}/close-year`, { year: 2026 });
    expect((await u.post(`${E}/dividends`, body)).body.error.code).toBe('YEAR_CLOSED');
    expect(entryCount(hid)).toBe(1);
    expect((await u.get(`${E}/dividends`)).body).toEqual([]);
  });

  it('unsupported currency', async () => {
    const { u, H } = await setup();
    const payer = await entity(u, H, 'Payer', 'llc', 'RU');
    await u.put(`${H}/entities/${payer}/books`, { framework: 'ru', currency: 'USD' });
    expect((await u.post(`${H}/entities/${payer}/dividends`, { date: '2026-01-01', amount: 1, pieceRef: 'X' })).body.error.code).toBe('UNSUPPORTED');
  });
});

describe('dividends fr', () => {
  it('withholding table, 120/106 split, year checks', async () => {
    const { u, H } = await setup();
    const payer = await entity(u, H, 'SAS', 'llc', 'FR', '443061841');
    const pf = await entity(u, H, 'Jean', 'individual', 'FR');
    const pb = await entity(u, H, 'Hans', 'individual', 'DE');
    const cf = await entity(u, H, 'Holding', 'llc', 'FR', '552100000');
    const cx = await entity(u, H, 'Lux', 'llc', 'LU');
    await u.put(`${H}/entities/${payer}/books`, { framework: 'fr', currency: 'EUR' });
    await u.put(`${H}/entities/${cf}/books`, { framework: 'fr', currency: 'EUR' });
    await seed(u, H, payer, '2025-01-10', '512', '106', 5000);
    await seed(u, H, payer, '2025-01-10', '512', '120', 3000);
    await own(u, H, pf, payer, '25');
    await own(u, H, pb, payer, '25');
    await own(u, H, cf, payer, '25');
    await own(u, H, cx, payer, '25');
    const E = `${H}/entities/${payer}`;
    expect((await u.post(`${E}/dividends`, { date: '2024-12-31', amount: 4000, pieceRef: 'X' })).body.error.code).toBe('UNSUPPORTED_YEAR');
    const r = await u.post(`${E}/dividends`, { date: '2026-05-01', amount: 4000, pieceRef: 'DIV1' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const by = (id: string) => r.body.recipients.find((x: any) => x.entityId === id);
    expect(by(pf)).toMatchObject({ gross: 1000, withholding: [{ kind: 'pfnl', rate: '12.8', amount: 128 }, { kind: 'social', rate: '18.6', amount: 186 }], net: 686, basis: ['CGI art. 117 quater', 'CSS art. L136-8'] });
    expect(by(pb)).toMatchObject({ withholding: [{ kind: 'wht', rate: '12.8', amount: 128 }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] });
    expect(by(cf)).toMatchObject({ withholding: [], net: 1000, basis: ['CGI art. 119 bis 2'] });
    expect(by(cx)).toMatchObject({ withholding: [{ kind: 'wht', rate: '25', amount: 250 }], net: 750 });
    expect(r.body.totalWithholding).toBe(128 + 186 + 128 + 250);
    const od = (await u.get(`${E}/entries/${r.body.entryIds[0]}`)).body;
    expect(od.label).toBe('Distribution de dividendes');
    expect(od.lines.slice(0, 2)).toMatchObject([{ account: '120', debit: 3000 }, { account: '106', debit: 1000 }]);
    expect(od.lines.filter((l: any) => l.account === '442').reduce((s: number, l: any) => s + l.credit, 0)).toBe(692);
    const bq = (await u.get(`${E}/entries/${r.body.entryIds[1]}`)).body;
    expect(bq.label).toBe('Paiement de dividendes');
    expect(bq.lines.at(-1)).toMatchObject({ account: '512', credit: 4000 - 692 });
    // fr recipient company with EUR books gets its own entry (512 / 761, partner = payer)
    expect(r.body.entryIds).toHaveLength(3);
    const rec = (await u.get(`${H}/entities/${cf}/entries/${r.body.entryIds[2]}`)).body;
    expect(rec).toMatchObject({ journal: 'BQ', label: 'Dividendes reçus', pieceRef: 'DIV1', date: '2026-05-01' });
    expect(rec.lines).toMatchObject([
      { account: '512', debit: 1000, credit: 0, partnerId: null },
      { account: '761', debit: 0, credit: 1000, partnerId: payer },
    ]);
    // 2025 social rate
    const r25 = await u.post(`${E}/dividends`, { date: '2025-06-01', amount: 400, pieceRef: 'DIV0' });
    expect(r25.body.recipients.find((x: any) => x.entityId === pf).withholding[1]).toEqual({ kind: 'social', rate: '17.2', amount: 17 });
    // second run: 120 exhausted → whole amount on 106
    const r2 = await u.post(`${E}/dividends`, { date: '2026-06-01', amount: 400, pieceRef: 'DIV2' });
    const od2 = (await u.get(`${E}/entries/${r2.body.entryIds[0]}`)).body;
    expect(od2.lines[0]).toMatchObject({ account: '106', debit: 400 });
    expect((await u.get(`${E}/dividends`)).body.map((d: any) => d.pieceRef)).toEqual(['DIV0', 'DIV1', 'DIV2']);
    // fr distributable profit = 120 + 106 (8000) − 4800 already distributed
    const ins = await u.post(`${E}/dividends`, { date: '2026-07-01', amount: 4000, pieceRef: 'DIV3' });
    expect(ins.status).toBe(422);
    expect(ins.body.error).toMatchObject({ code: 'INSUFFICIENT_PROFIT', available: 3200 });
    // framework/currency of books cannot change once dividends or fixed assets exist
    expect((await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).body.error.code).toBe('IN_USE');
  });
});

describe('fixed assets', () => {
  it('pure schedules', () => {
    expect(schedule({ cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 }, 'ru')).toEqual([
      { period: '2026-02', date: '2026-02-28', amount: 333, cumulative: 333, netBookValue: 667 },
      { period: '2026-03', date: '2026-03-31', amount: 334, cumulative: 667, netBookValue: 333 },
      { period: '2026-04', date: '2026-04-30', amount: 333, cumulative: 1000, netBookValue: 0 },
    ]);
    expect(schedule({ cost: 72000, inServiceDate: '2026-03-15', usefulLifeMonths: 24 }, 'fr')).toEqual([
      { period: '2026', date: '2026-12-31', amount: 28600, cumulative: 28600, netBookValue: 43400 },
      { period: '2027', date: '2027-12-31', amount: 36000, cumulative: 64600, netBookValue: 7400 },
      { period: '2028', date: '2028-12-31', amount: 7400, cumulative: 72000, netBookValue: 0 },
    ]);
    expect(schedule({ cost: 100, inServiceDate: '2026-12-31', usefulLifeMonths: 1 }, 'ru')[0]).toMatchObject({ period: '2027-01', date: '2027-01-31' });
    expect(schedule({ cost: 100, inServiceDate: '2026-01-31', usefulLifeMonths: 6 }, 'fr')).toEqual([
      { period: '2026', date: '2026-12-31', amount: 100, cumulative: 100, netBookValue: 0 },
    ]);
    expect(schedule({ cost: 1, inServiceDate: '2026-01-01', usefulLifeMonths: 3 }, 'ru').map((p) => p.amount)).toEqual([0, 1, 0]);
  });

  it('ru: create, schedule, depreciation runs, access', async () => {
    const { u, H } = await setup();
    const viewer = await newUser(ts.base);
    await u.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    const ed = await newUser(ts.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    const e = await entity(u, H, 'OOO', 'llc', 'RU');
    const E = `${H}/entities/${e}`;
    expect((await ed.post(`${E}/fixed-assets`, { name: 'Car', account: '01', cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 })).status).toBe(404);
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    const ok = { name: 'Car', account: '01', cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 };
    for (const bad of [{ account: '51' }, { account: '02' }, { cost: 0 }, { usefulLifeMonths: 1201 }, { usefulLifeMonths: 0 }, { inServiceDate: '2026-13-01' }, { name: '' }, { name: 'x'.repeat(101) }]) {
      expect((await ed.post(`${E}/fixed-assets`, { ...ok, ...bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await viewer.post(`${E}/fixed-assets`, ok)).status).toBe(403);
    const a = await ed.post(`${E}/fixed-assets`, ok);
    expect(a.status).toBe(201);
    expect(a.body).toEqual({ id: a.body.id, entityId: e, ...ok });
    await u.post(`${E}/chart`, { code: '01.01', name: 'Здания' });
    expect((await ed.post(`${E}/fixed-assets`, ok)).status).toBe(400); // 01 no longer a leaf
    const b = await ed.post(`${E}/fixed-assets`, { ...ok, name: 'House', account: '01.01', cost: 1200, inServiceDate: '2026-01-31', usefulLifeMonths: 12 });
    expect(b.status).toBe(201);
    expect((await viewer.get(`${E}/fixed-assets`)).body.map((x: any) => x.id)).toEqual([a.body.id, b.body.id]);
    expect((await viewer.get(`${E}/fixed-assets/${crypto.randomUUID()}/schedule`)).status).toBe(404);
    expect((await viewer.post(`${E}/depreciation`, { through: '2026-03-31' })).status).toBe(403);
    expect((await ed.post(`${E}/depreciation`, { through: '2026-03-32' })).status).toBe(400);

    const run1 = await ed.post(`${E}/depreciation`, { through: '2026-03-31' });
    expect(run1.status).toBe(200);
    expect(run1.body.entries.map((x: any) => [x.date, x.pieceRef, x.label, x.lines[0].debit])).toEqual([
      ['2026-02-28', 'AM202602', 'Амортизация Car 2026-02', 333],
      ['2026-02-28', 'AM202602', 'Амортизация House 2026-02', 100],
      ['2026-03-31', 'AM202603', 'Амортизация Car 2026-03', 334],
      ['2026-03-31', 'AM202603', 'Амортизация House 2026-03', 100],
    ]);
    expect(run1.body.entries[0]).toMatchObject({ journal: 'OD', lines: [
      { account: '91.02', debit: 333, credit: 0, label: 'Амортизация Car 2026-02', partnerId: null, currency: 'RUB', currencyAmount: 333 },
      { account: '02', debit: 0, credit: 333, label: 'Амортизация Car 2026-02', partnerId: null, currency: 'RUB', currencyAmount: 333 },
    ] });
    expect((await ed.post(`${E}/depreciation`, { through: '2026-03-31' })).body).toEqual({ entries: [] });
    const sch = (await viewer.get(`${E}/fixed-assets/${a.body.id}/schedule`)).body;
    expect(sch).toEqual([
      { period: '2026-02', date: '2026-02-28', amount: 333, cumulative: 333, netBookValue: 667, entryId: run1.body.entries[0].id },
      { period: '2026-03', date: '2026-03-31', amount: 334, cumulative: 667, netBookValue: 333, entryId: run1.body.entries[2].id },
      { period: '2026-04', date: '2026-04-30', amount: 333, cumulative: 1000, netBookValue: 0, entryId: null },
    ]);
  });

  it('ru: ACCOUNT_NOT_LEAF on depreciation creates nothing', async () => {
    const { u, hid, H } = await setup();
    const e = await entity(u, H, 'OOO', 'llc', 'RU');
    const E = `${H}/entities/${e}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    await u.post(`${E}/fixed-assets`, { name: 'Car', account: '01', cost: 1000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 });
    await u.post(`${E}/chart`, { code: '02.01', name: 'Амортизация зданий' });
    const nl = await u.post(`${E}/depreciation`, { through: '2026-04-30' });
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '02' });
    await u.post(`${E}/chart`, { code: '91.02.01', name: 'Амортизация' });
    expect((await u.post(`${E}/depreciation`, { through: '2026-04-30' })).body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '91.02' });
    expect(entryCount(hid)).toBe(0);
  });

  it('fr: prorata, closed year, zero periods', async () => {
    const { u, hid, H } = await setup();
    const e = await entity(u, H, 'SAS', 'llc', 'FR', '443061841');
    const E = `${H}/entities/${e}`;
    await u.put(`${E}/books`, { framework: 'fr', currency: 'EUR' });
    const a = await u.post(`${E}/fixed-assets`, { name: 'Bureau', account: '213', cost: 72000, inServiceDate: '2026-03-15', usefulLifeMonths: 24 });
    expect(a.status).toBe(201);
    expect((await u.post(`${E}/fixed-assets`, { name: 'X', account: '211', cost: 1, inServiceDate: '2026-03-15', usefulLifeMonths: 24 })).status).toBe(400);
    expect((await u.get(`${E}/fixed-assets/${a.body.id}/schedule`)).body.map((p: any) => [p.period, p.amount])).toEqual([['2026', 28600], ['2027', 36000], ['2028', 7400]]);
    await u.post(`${E}/close-year`, { year: 2026 });
    const before = entryCount(hid);
    expect((await u.post(`${E}/depreciation`, { through: '2027-12-31' })).body.error.code).toBe('YEAR_CLOSED');
    expect(entryCount(hid)).toBe(before);
    expect((await u.post(`${E}/depreciation`, { through: '2026-06-30' })).body).toEqual({ entries: [] });

    const e2 = await entity(u, H, 'SAS2', 'llc', 'FR', '443061841');
    const E2 = `${H}/entities/${e2}`;
    await u.put(`${E2}/books`, { framework: 'fr', currency: 'EUR' });
    const z = await u.post(`${E2}/fixed-assets`, { name: 'Tiny', account: '213', cost: 1, inServiceDate: '2026-12-20', usefulLifeMonths: 36 });
    // zero periods are posted without entries even if accounts are not leaves
    await u.post(`${E2}/chart`, { code: '68111', name: 'Sub' });
    const run = await u.post(`${E2}/depreciation`, { through: '2027-12-31' });
    expect(run.body).toEqual({ entries: [] });
    expect((await u.get(`${E2}/fixed-assets/${z.body.id}/schedule`)).body.map((p: any) => [p.period, p.amount, p.entryId])).toEqual([
      ['2026', 0, null], ['2027', 0, null], ['2028', 1, null], ['2029', 0, null],
    ]);
    const nl = await u.post(`${E2}/depreciation`, { through: '2029-12-31' });
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '6811' });
    const c = await u.post(`${E}/fixed-assets`, { name: 'Bureau 2', account: '213', cost: 3600, inServiceDate: '2027-01-01', usefulLifeMonths: 12 });
    expect(c.status).toBe(201);
    expect((await u.post(`${E}/depreciation`, { through: '2027-12-31' })).body.error.code).toBe('YEAR_CLOSED');
  });
});

describe('backup', () => {
  it('fixed assets and dividends survive restore with remapped ids', async () => {
    const { u, H } = await setup();
    const payer = await entity(u, H, 'OOO', 'llc', 'RU');
    const person = await entity(u, H, 'Ivan', 'individual', 'RU');
    const E = `${H}/entities/${payer}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    await seed(u, H, payer, '2026-01-10', '51', '84', 100000);
    await own(u, H, person, payer, '100');
    const div = (await u.post(`${E}/dividends`, { date: '2026-03-01', amount: 300, pieceRef: 'D1' })).body;
    const a = (await u.post(`${E}/fixed-assets`, { name: 'Car', account: '01', cost: 1, inServiceDate: '2026-01-15', usefulLifeMonths: 3 })).body;
    await u.post(`${E}/depreciation`, { through: '2026-04-30' });
    const backup = (await u.get(`${H}/backup`)).body;
    expect(backup.fixedAssets).toEqual([{ ...a, posted: [
      { period: '2026-02', entryId: null }, { period: '2026-03', entryId: expect.any(String) }, { period: '2026-04', entryId: null },
    ] }]);
    expect(backup.dividends).toEqual([div]);
    const restored = await u.post('/api/households/restore', backup);
    expect(restored.status, JSON.stringify(restored.body)).toBe(201);
    const H2 = `/api/households/${restored.body.id}`;
    const ents = (await u.get(`${H2}/entities`)).body;
    const payer2 = ents.find((x: any) => x.name === 'OOO').id;
    const person2 = ents.find((x: any) => x.name === 'Ivan').id;
    expect(ents.find((x: any) => x.name === 'Ivan').residence).toBe('RU');
    const E2 = `${H2}/entities/${payer2}`;
    const entries2 = (await u.get(`${E2}/entries`)).body;
    const assets2 = (await u.get(`${E2}/fixed-assets`)).body;
    expect(assets2).toHaveLength(1);
    const sch = (await u.get(`${E2}/fixed-assets/${assets2[0].id}/schedule`)).body;
    const am = entries2.find((x: any) => x.pieceRef === 'AM202603');
    expect(sch.map((p: any) => p.entryId)).toEqual([null, am.id, null]);
    const divs2 = (await u.get(`${E2}/dividends`)).body;
    expect(divs2).toHaveLength(1);
    expect(divs2[0]).toMatchObject({ entityId: payer2, recipients: [{ entityId: person2, gross: 300 }] });
    expect(divs2[0].entryIds).toEqual(entries2.filter((x: any) => x.pieceRef === 'D1').map((x: any) => x.id));
    expect(divs2[0].entryIds).toHaveLength(2);
    expect((await u.post(`${E2}/depreciation`, { through: '2026-12-31' })).body).toEqual({ entries: [] });
    // NDFL base continues from the restored dividend: Rr(T(600)) − Rr(T(300)) = 100 − 0 (without the base it would be Rr(T(300)) = 0)
    const d2 = await u.post(`${E2}/dividends`, { date: '2026-04-01', amount: 300, pieceRef: 'D2' });
    expect(d2.body.recipients[0].withholding[0].amount).toBe(100);
  });
});

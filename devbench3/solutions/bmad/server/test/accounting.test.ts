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

async function entity(u: U, H: string, name: string, taxId: string | null = '443061841', type = 'llc'): Promise<string> {
  const r = await u.post(`${H}/entities`, { name, type, taxId });
  expect(r.status).toBe(201);
  return r.body.id;
}

const line = (account: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => ({ account, debit, credit, ...extra });
const entry = (date: string, lines: unknown[], journal = 'OD', label = 'Op', pieceRef = 'P1') => ({ date, journal, label, pieceRef, lines });

describe('books and chart', () => {
  it('PUT/GET books with SIREN, currency, type checks; chart and custom accounts', async () => {
    const { u, hid, H } = await newHousehold(ts.base, 'EUR');
    familyPlan(hid);
    const ed = await newUser(ts.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    const fr = await entity(u, H, 'SAS', '443061841');
    const badSiren = await entity(u, H, 'Bad', '443061842');
    const person = await entity(u, H, 'Me', null, 'individual');
    const ru = await entity(u, H, 'OOO', null);
    expect((await u.get(`${H}/entities/${fr}/books`)).status).toBe(404);
    expect((await u.put(`${H}/entities/${badSiren}/books`, { framework: 'fr', currency: 'EUR' })).body.error.code).toBe('SIREN_INVALID');
    expect((await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'USD' })).status).toBe(400);
    expect((await u.put(`${H}/entities/${person}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(400);
    expect((await u.put(`${H}/entities/${fr}/books`, { framework: 'de', currency: 'EUR' })).status).toBe(400);
    expect((await ed.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(403);
    expect((await u.put(`${H}/entities/${crypto.randomUUID()}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(404);
    const b = await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' });
    expect(b.status).toBe(200);
    expect(b.body).toEqual({ entityId: fr, framework: 'fr', currency: 'EUR', closedYears: [] });
    expect((await ed.get(`${H}/entities/${fr}/books`)).body).toEqual(b.body);
    expect((await u.put(`${H}/entities/${ru}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);

    const chart = (await ed.get(`${H}/entities/${fr}/chart`)).body;
    expect(chart).toHaveLength(33);
    expect(chart[0]).toEqual({ code: '101', name: 'Capital', custom: false });
    expect(chart.map((a: any) => a.code)).toEqual([...chart.map((a: any) => a.code)].sort());
    const ruChart = (await ed.get(`${H}/entities/${ru}/chart`)).body;
    expect(ruChart).toHaveLength(26);
    expect(ruChart.find((a: any) => a.code === '68.02')).toEqual({ code: '68.02', name: 'НДС', custom: false });

    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '5121', name: 'BNP' })).status).toBe(201);
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '512', name: 'Dup' })).body.error.code).toBe('DUPLICATE');
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '5121', name: 'Dup' })).body.error.code).toBe('DUPLICATE');
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '51', name: 'Short' })).status).toBe(400);
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '999', name: 'Nope' })).status).toBe(400);
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '5122', name: 'a|b' })).status).toBe(400);
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '5122', name: '' })).status).toBe(400);
    expect((await ed.post(`${H}/entities/${ru}/chart`, { code: '51.01', name: 'Сбер' })).status).toBe(201);
    expect((await ed.post(`${H}/entities/${ru}/chart`, { code: '68.02.01', name: 'НДС к уплате' })).status).toBe(201);
    expect((await ed.post(`${H}/entities/${ru}/chart`, { code: '51.1', name: 'x' })).status).toBe(400);
    expect((await ed.post(`${H}/entities/${ru}/chart`, { code: '53.01', name: 'x' })).status).toBe(400);
    expect((await ed.post(`${H}/entities/${ru}/chart`, { code: '68.01', name: 'x' })).body.error.code).toBe('DUPLICATE');
    const c2 = (await ed.get(`${H}/entities/${fr}/chart`)).body;
    expect(c2.slice(c2.findIndex((a: any) => a.code === '512'), c2.findIndex((a: any) => a.code === '512') + 2)).toEqual([
      { code: '512', name: 'Banques', custom: false }, { code: '5121', name: 'BNP', custom: true },
    ]);

    // only leaves allowed; parent with entries cannot get sub-accounts
    expect((await ed.post(`${H}/entities/${fr}/entries`, entry('2026-01-10', [line('512', 100, 0), line('101', 0, 100)]))).status).toBe(400);
    expect((await ed.post(`${H}/entities/${fr}/entries`, entry('2026-01-10', [line('5121', 100, 0), line('101', 0, 100)]))).status).toBe(201);
    expect((await ed.post(`${H}/entities/${fr}/chart`, { code: '1011', name: 'Sub' })).body.error.code).toBe('IN_USE');
    // framework/currency change with entries
    expect((await u.put(`${H}/entities/${fr}/books`, { framework: 'ru', currency: 'RUB' })).body.error.code).toBe('IN_USE');
    expect((await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    // entity with books cannot be deleted
    expect((await u.del(`${H}/entities/${ru}`)).body.error.code).toBe('IN_USE');
  });
});

describe('entries', () => {
  it('validation, numbering, immutability, reversal, listing', async () => {
    const { u, hid, H } = await newHousehold(ts.base, 'EUR');
    familyPlan(hid);
    const viewer = await newUser(ts.base);
    await u.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    const e = await entity(u, H, 'SAS');
    const other = await entity(u, H, 'Other', null);
    await u.put(`${H}/entities/${e}/books`, { framework: 'fr', currency: 'EUR' });
    const E = `${H}/entities/${e}`;
    const unb = await u.post(`${E}/entries`, entry('2026-02-01', [line('512', 100, 0), line('706', 0, 90)]));
    expect(unb.status).toBe(422);
    expect(unb.body.error).toMatchObject({ code: 'UNBALANCED', difference: 10 });
    const bad = [
      entry('2026-02-01', [line('512', 100, 0)]),
      entry('2026-02-01', [line('512', 100, 100), line('706', 0, 0)]),
      entry('2026-02-01', [line('512', 0, 0), line('706', 0, 0)]),
      entry('2026-02-01', [line('512', -5, 0), line('706', 0, -5)]),
      entry('2026-02-01', [line('999', 100, 0), line('706', 0, 100)]),
      entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100, { partnerId: e })]),
      entry('2026-02-30', [line('512', 100, 0), line('706', 0, 100)]),
      entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100)], 'CL'),
      entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100)], 'OD', ''),
      entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100)], 'OD', 'a|b'),
      entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100)], 'OD', 'ok', 'x'.repeat(51)),
    ];
    for (const b of bad) expect((await u.post(`${E}/entries`, b)).status, JSON.stringify(b)).toBe(400);
    expect((await u.post(`${E}/entries`, entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100, { partnerId: crypto.randomUUID() })]))).status).toBe(404);
    expect((await viewer.post(`${E}/entries`, entry('2026-02-01', [line('512', 100, 0), line('706', 0, 100)]))).status).toBe(403);

    const e1 = await u.post(`${E}/entries`, entry('2026-03-01', [line('411', 1200, 0, { label: 'Client X' }), line('706', 0, 1200, { partnerId: other })], 'VE', 'Facture 1', 'F001'));
    expect(e1.status).toBe(201);
    expect(e1.body).toEqual({
      id: e1.body.id, entityId: e, number: 1, date: '2026-03-01', journal: 'VE', label: 'Facture 1', pieceRef: 'F001',
      lines: [
        { account: '411', debit: 1200, credit: 0, label: 'Client X', partnerId: null, currency: 'EUR', currencyAmount: 1200 },
        { account: '706', debit: 0, credit: 1200, label: 'Facture 1', partnerId: other, currency: 'EUR', currencyAmount: 1200 },
      ],
      validDate: '2026-06-15', reversalOf: null,
    });
    const e2 = (await u.post(`${E}/entries`, entry('2026-01-15', [line('512', 1200, 0), line('411', 0, 1200)], 'BQ'))).body;
    const e3 = (await u.post(`${E}/entries`, entry('2025-12-31', [line('512', 50, 0), line('101', 0, 50)]))).body;
    expect([e2.number, e3.number]).toEqual([2, 1]);
    expect((await viewer.get(`${E}/entries/${e1.body.id}`)).body.id).toBe(e1.body.id);
    expect((await u.patch(`${E}/entries/${e1.body.id}`, { label: 'x' })).body.error.code).toBe('ENTRY_IMMUTABLE');
    expect((await u.del(`${E}/entries/${e1.body.id}`)).body.error.code).toBe('ENTRY_IMMUTABLE');
    expect((await u.del(`${E}/entries/${crypto.randomUUID()}`)).status).toBe(404);

    const rev = await u.post(`${E}/entries/${e1.body.id}/reverse`, { date: '2026-04-01' });
    expect(rev.status).toBe(201);
    expect(rev.body).toMatchObject({
      number: 3, date: '2026-04-01', journal: 'VE', label: 'Extourne 1', pieceRef: 'F001', reversalOf: e1.body.id,
      lines: [
        { account: '411', debit: 0, credit: 1200, label: 'Client X', partnerId: null, currency: 'EUR', currencyAmount: 1200 },
        { account: '706', debit: 1200, credit: 0, label: 'Facture 1', partnerId: other, currency: 'EUR', currencyAmount: 1200 },
      ],
    });
    expect((await u.post(`${E}/entries/${e1.body.id}/reverse`, { date: '2026-04-02' })).body.error.code).toBe('ALREADY_REVERSED');
    expect((await u.post(`${E}/entries/${e1.body.id}/reverse`, { date: 'x' })).status).toBe(400);

    const all = (await u.get(`${E}/entries`)).body;
    expect(all.map((x: any) => [x.date, x.number])).toEqual([['2025-12-31', 1], ['2026-01-15', 2], ['2026-03-01', 1], ['2026-04-01', 3]]);
    expect((await u.get(`${E}/entries?from=2026-01-01&to=2026-03-31`)).body.map((x: any) => x.number)).toEqual([2, 1]);
    expect((await u.get(`${E}/entries?account=101`)).body.map((x: any) => x.date)).toEqual(['2025-12-31']);
    expect((await u.get(`${E}/entries?from=bad`)).status).toBe(400);
    // partner entity in use
    expect((await u.del(`${H}/entities/${other}`)).body.error.code).toBe('IN_USE');
  });
});

describe('reports and closing (fr)', () => {
  it('trial balance, VAT, income statement, close-year, FEC', async () => {
    const { u, hid, H } = await newHousehold(ts.base, 'EUR');
    familyPlan(hid);
    const ed = await newUser(ts.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    const e = await entity(u, H, 'SAS Alpha', '732829320');
    const partner = await entity(u, H, 'Client SA', null);
    await u.put(`${H}/entities/${e}/books`, { framework: 'fr', currency: 'EUR' });
    const E = `${H}/entities/${e}`;
    await ed.post(`${E}/entries`, entry('2026-01-10', [line('512', 100000, 0), line('101', 0, 100000)], 'BQ', 'Apport', 'C1'));
    await ed.post(`${E}/entries`, entry('2026-02-01', [line('606', 30000, 0), line('44566', 6000, 0), line('401', 0, 36000)], 'AC', 'Achat', 'A1'));
    await ed.post(`${E}/entries`, entry('2026-03-01', [line('411', 123450, 0, { partnerId: partner }), line('706', 0, 102875), line('44571', 0, 20575)], 'VE', 'Vente', 'V1'));

    const tb = (await ed.get(`${E}/trial-balance?from=2026-02-01&to=2026-12-31`)).body;
    const z = { openingDebit: 0, openingCredit: 0, debit: 0, credit: 0, closingDebit: 0, closingCredit: 0 };
    expect(tb.rows).toEqual([
      { ...z, code: '101', name: 'Capital', openingCredit: 100000, closingCredit: 100000 },
      { ...z, code: '401', name: 'Fournisseurs', credit: 36000, closingCredit: 36000 },
      { ...z, code: '411', name: 'Clients', debit: 123450, closingDebit: 123450 },
      { ...z, code: '44566', name: 'TVA sur autres biens et services', debit: 6000, closingDebit: 6000 },
      { ...z, code: '44571', name: 'TVA collectée', credit: 20575, closingCredit: 20575 },
      { ...z, code: '512', name: 'Banques', openingDebit: 100000, closingDebit: 100000 },
      { ...z, code: '606', name: 'Achats non stockés de matière et fournitures', debit: 30000, closingDebit: 30000 },
      { ...z, code: '706', name: 'Prestations de services', credit: 102875, closingCredit: 102875 },
    ]);
    // turnover 30000+6000+123450 = 159450 both sides; closing debit 100000+123450+6000+30000 = 259450
    expect(tb.totals).toEqual({ openingDebit: 100000, openingCredit: 100000, debit: 159450, credit: 159450, closingDebit: 259450, closingCredit: 259450 });
    expect((await ed.get(`${E}/trial-balance?from=2026-02-01`)).status).toBe(400);

    expect((await ed.get(`${E}/vat?from=2026-01-01&to=2026-12-31`)).body).toEqual({ collected: 20575, deductible: 6000, net: 14575 });
    expect((await ed.get(`${E}/vat?from=2026-01-01&to=2026-02-28`)).body).toEqual({ collected: 0, deductible: 6000, net: -6000 });
    expect((await ed.get(`${E}/income-statement?year=2026`)).body).toEqual({ year: 2026, revenue: 102875, expenses: 30000, result: 72875 });

    expect((await ed.get(`${E}/fec?year=2026`)).body.error.code).toBe('YEAR_OPEN');
    expect((await ed.post(`${E}/close-year`, { year: 2026 })).status).toBe(403);
    // 2027 entry then closing 2028 with 2027 open
    await ed.post(`${E}/entries`, entry('2027-05-01', [line('512', 10, 0), line('706', 0, 10)]));
    expect((await u.post(`${E}/close-year`, { year: 2028 })).body.error.code).toBe('PREVIOUS_YEAR_OPEN');

    const cl = await u.post(`${E}/close-year`, { year: 2026 });
    expect(cl.status).toBe(200);
    // 606 balance +30000 → credit; 706 balance −102875 → debit; result = 72875 profit → credit 120
    expect(cl.body).toEqual({
      year: 2026,
      entries: [{
        id: cl.body.entries[0].id, entityId: e, number: 4, date: '2026-12-31', journal: 'CL', label: 'Clôture 2026', pieceRef: 'CL2026',
        lines: [
          { account: '606', debit: 0, credit: 30000, label: 'Clôture 2026', partnerId: null, currency: 'EUR', currencyAmount: 30000 },
          { account: '706', debit: 102875, credit: 0, label: 'Clôture 2026', partnerId: null, currency: 'EUR', currencyAmount: 102875 },
          { account: '120', debit: 0, credit: 72875, label: 'Clôture 2026', partnerId: null, currency: 'EUR', currencyAmount: 72875 },
        ],
        validDate: '2026-06-15', reversalOf: null,
      }],
    });
    expect((await u.get(`${E}/books`)).body.closedYears).toEqual([2026]);
    expect((await ed.get(`${E}/income-statement?year=2026`)).body).toEqual({ year: 2026, revenue: 102875, expenses: 30000, result: 72875 });
    expect((await u.post(`${E}/close-year`, { year: 2026 })).body.error.code).toBe('YEAR_CLOSED');
    const late = await ed.post(`${E}/entries`, entry('2026-12-01', [line('512', 10, 0), line('706', 0, 10)]));
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('YEAR_CLOSED');
    const e1 = (await ed.get(`${E}/entries?from=2026-01-10&to=2026-01-10`)).body[0];
    expect((await ed.post(`${E}/entries/${e1.id}/reverse`, { date: '2026-12-31' })).body.error.code).toBe('YEAR_CLOSED');

    const fec = await ed.get(`${E}/fec?year=2026`);
    expect(fec.status).toBe(200);
    expect(fec.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(fec.headers.get('content-disposition')).toBe('attachment; filename="732829320FEC20261231.txt"');
    const text: string = typeof fec.body === 'string' ? fec.body : JSON.stringify(fec.body);
    const rows = text.split('\r\n');
    expect(text.endsWith('\r\n')).toBe(true);
    expect(rows[0]).toBe('JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise');
    expect(rows.slice(1, -1)).toEqual([
      'BQ|Banque|1|20260110|512|Banques|||C1|20260110|Apport|1000,00|0,00|||20260615||',
      'BQ|Banque|1|20260110|101|Capital|||C1|20260110|Apport|0,00|1000,00|||20260615||',
      'AC|Achats|2|20260201|606|Achats non stockés de matière et fournitures|||A1|20260201|Achat|300,00|0,00|||20260615||',
      'AC|Achats|2|20260201|44566|TVA sur autres biens et services|||A1|20260201|Achat|60,00|0,00|||20260615||',
      'AC|Achats|2|20260201|401|Fournisseurs|||A1|20260201|Achat|0,00|360,00|||20260615||',
      `VE|Ventes|3|20260301|411|Clients|${partner}|Client SA|V1|20260301|Vente|1234,50|0,00|||20260615||`,
      'VE|Ventes|3|20260301|706|Prestations de services|||V1|20260301|Vente|0,00|1028,75|||20260615||',
      'VE|Ventes|3|20260301|44571|TVA collectée|||V1|20260301|Vente|0,00|205,75|||20260615||',
      'CL|Clôture|4|20261231|606|Achats non stockés de matière et fournitures|||CL2026|20261231|Clôture 2026|0,00|300,00|||20260615||',
      'CL|Clôture|4|20261231|706|Prestations de services|||CL2026|20261231|Clôture 2026|1028,75|0,00|||20260615||',
      'CL|Clôture|4|20261231|120|Résultat de l\'exercice (bénéfice)|||CL2026|20261231|Clôture 2026|0,00|728,75|||20260615||',
    ]);
  });

  it('ru: income statement, VAT, two closing entries, Сторно label, FEC unsupported', async () => {
    const { u, H } = await newHousehold(ts.base, 'RUB');
    const e = await entity(u, H, 'ООО Ромашка', null);
    await u.put(`${H}/entities/${e}/books`, { framework: 'ru', currency: 'RUB' });
    const E = `${H}/entities/${e}`;
    await u.post(`${E}/chart`, { code: '90.01.01', name: 'Выручка от услуг' });
    await u.post(`${E}/entries`, entry('2026-02-01', [line('51', 500000, 0), line('90.01.01', 0, 500000)], 'VE'));
    await u.post(`${E}/entries`, entry('2026-02-01', [line('90.03', 83333, 0), line('68.02', 0, 83333)], 'VE'));
    await u.post(`${E}/entries`, entry('2026-02-02', [line('90.02', 200000, 0), line('41', 0, 200000)], 'OD'));
    await u.post(`${E}/entries`, entry('2026-02-03', [line('91.02', 10000, 0), line('51', 0, 10000)], 'BQ'));
    await u.post(`${E}/entries`, entry('2026-02-04', [line('19', 5000, 0), line('60', 0, 5000)], 'AC'));
    const r = (await u.post(`${E}/entries`, entry('2026-02-05', [line('68.02', 5000, 0), line('19', 0, 5000)], 'OD'))).body;
    // revenue = 500000 − 83333 = 416667; expenses = 200000 + 10000 = 210000
    expect((await u.get(`${E}/income-statement?year=2026`)).body).toEqual({ year: 2026, revenue: 416667, expenses: 210000, result: 206667 });
    // collected = credit turnover of 68.02 = 83333; deductible = credit turnover of 19 = 5000
    expect((await u.get(`${E}/vat?from=2026-01-01&to=2026-12-31`)).body).toEqual({ collected: 83333, deductible: 5000, net: 78333 });
    const rev = (await u.post(`${E}/entries/${r.id}/reverse`, { date: '2026-02-06' })).body;
    expect(rev.label).toBe(`Сторно ${r.number}`);
    // reversal credits 68.02 by 5000 (credit turnover 88333) and debits 19 (credit turnover unchanged)
    expect((await u.get(`${E}/vat?from=2026-01-01&to=2026-12-31`)).body).toEqual({ collected: 88333, deductible: 5000, net: 83333 });
    expect((await u.get(`${E}/fec?year=2026`)).body.error.code).toBe('UNSUPPORTED');

    const cl = (await u.post(`${E}/close-year`, { year: 2026 })).body;
    expect(cl.entries).toHaveLength(2);
    const L = 'Закрытие 2026';
    // balances: 90.01.01 −500000, 90.02 +200000, 90.03 +83333, 91.02 +10000; Σ = −206667 → 99 credit
    expect(cl.entries[0]).toMatchObject({
      number: 8, date: '2026-12-31', journal: 'CL', label: L, pieceRef: 'CL2026',
      lines: [
        { account: '90.01.01', debit: 500000, credit: 0, label: L, partnerId: null, currency: 'RUB', currencyAmount: 500000 },
        { account: '90.02', debit: 0, credit: 200000, label: L, partnerId: null, currency: 'RUB', currencyAmount: 200000 },
        { account: '90.03', debit: 0, credit: 83333, label: L, partnerId: null, currency: 'RUB', currencyAmount: 83333 },
        { account: '91.02', debit: 0, credit: 10000, label: L, partnerId: null, currency: 'RUB', currencyAmount: 10000 },
        { account: '99', debit: 0, credit: 206667, label: L, partnerId: null, currency: 'RUB', currencyAmount: 206667 },
      ],
    });
    expect(cl.entries[1]).toMatchObject({
      number: 9, journal: 'CL',
      lines: [
        { account: '99', debit: 206667, credit: 0, label: L, partnerId: null, currency: 'RUB', currencyAmount: 206667 },
        { account: '84', debit: 0, credit: 206667, label: L, partnerId: null, currency: 'RUB', currencyAmount: 206667 },
      ],
    });
    // nothing to close in an empty year → no entries
    expect((await u.post(`${E}/close-year`, { year: 2027 })).body).toEqual({ year: 2027, entries: [] });
    expect((await u.get(`${E}/books`)).body.closedYears).toEqual([2026, 2027]);
  });
});

describe('consolidation and entity access', () => {
  it('perimeter, interests, elimination, minority; restricted access', async () => {
    const { u, hid, H } = await newHousehold(ts.base, 'EUR');
    familyPlan(hid);
    const P = await entity(u, H, 'Parent', '443061841');
    const A = await entity(u, H, 'SubA', '732829320');
    const B = await entity(u, H, 'SubB', '552100554');
    const C = await entity(u, H, 'Assoc', '542065479');
    for (const id of [P, A, B, C]) expect((await u.put(`${H}/entities/${id}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    const own = async (ownerId: string, ownedId: string, percent: string, from = '2020-01-01', to: string | null = null) =>
      expect((await u.post(`${H}/ownerships`, { ownerId, ownedId, percent, from, to })).status).toBe(201);
    await own(P, A, '60');
    await own(A, B, '60');
    await own(P, C, '40');
    await own(B, C, '5', '2020-01-01', '2025-12-31'); // expired: C stays out
    const post = async (e: string, date: string, lines: unknown[]) => expect((await u.post(`${H}/entities/${e}/entries`, entry(date, lines))).status).toBe(201);
    await post(P, '2026-02-01', [line('261', 6000, 0), line('512', 0, 6000)]);
    await post(P, '2026-02-02', [line('455', 500, 0, { partnerId: A }), line('512', 0, 500)]);
    await post(A, '2026-01-05', [line('512', 10000, 0), line('101', 0, 10000)]);
    await post(A, '2026-02-03', [line('512', 400, 0), line('455', 0, 400, { partnerId: P })]);
    await post(B, '2026-03-01', [line('512', 2000, 0), line('101', 0, 1500), line('120', 0, 500)]);
    await post(C, '2026-03-01', [line('512', 777, 0), line('101', 0, 777)]);
    await post(B, '2027-01-10', [line('512', 999, 0), line('101', 0, 999)]);

    const res = await u.get(`${H}/consolidation?parentId=${P}&year=2026`);
    expect(res.status).toBe(200);
    const subs = [A, B].sort();
    // A: equity 10000, minority 40% → 4000; B: equity 1500 + 500 = 2000, minority 64% → 1280
    expect(res.body).toEqual({
      parentId: P,
      year: 2026,
      perimeter: [
        { entityId: P, interest: '100.000000' },
        ...subs.map((id) => ({ entityId: id, interest: id === A ? '60.000000' : '36.000000' })),
      ],
      accounts: [
        { code: '101', balance: -11500 },
        { code: '120', balance: -500 },
        { code: '261', balance: 6000 },
        { code: '512', balance: 5900 },
      ],
      intercompany: [{ a: [P, A].sort()[0], b: [P, A].sort()[1], difference: 100 }],
      minorityInterests: subs.map((id) => ({ entityId: id, amount: id === A ? 4000 : 1280 })),
      totalMinority: 5280,
      // CHANGE2 §5: B = P → no translation; C (40 %, outside the perimeter) is an equity-method associate
      currency: 'EUR',
      translation: [],
      totalTranslation: 0,
      associates: [{ entityId: C, interest: '40.000000', equity: 777, share: 311 }],
      totalAssociates: 311,
    });
    expect((await u.get(`${H}/consolidation?parentId=${P}`)).status).toBe(400);
    expect((await u.get(`${H}/consolidation?parentId=${crypto.randomUUID()}&year=2026`)).status).toBe(404);

    // restricted member
    const ed = await newUser(ts.base);
    await u.post(`${H}/members`, { email: ed.email, role: 'editor' });
    expect((await u.put(`${H}/members/${ed.userId}/access`, { accounts: 'all', entities: [A] })).status).toBe(200);
    expect((await ed.get(`${H}/consolidation?parentId=${P}&year=2026`)).status).toBe(403);
    expect((await ed.get(`${H}/entities/${P}/books`)).status).toBe(404);
    expect((await ed.get(`${H}/entities/${P}/entries`)).status).toBe(404);
    expect((await ed.get(`${H}/entities/${P}/trial-balance?from=2026-01-01&to=2026-12-31`)).status).toBe(404);
    expect((await ed.post(`${H}/entities/${P}/entries`, entry('2026-05-01', [line('512', 1, 0), line('101', 0, 1)]))).status).toBe(404);
    expect((await ed.get(`${H}/entities/${A}/books`)).status).toBe(200);
    expect((await ed.get(`${H}/entities/${A}/entries`)).body).toHaveLength(2);
    // partner outside the member's entity list behaves as nonexistent
    expect((await ed.post(`${H}/entities/${A}/entries`, entry('2026-05-01', [line('512', 1, 0), line('455', 0, 1, { partnerId: P })]))).status).toBe(404);

    // mismatch: a newly controlled entity without books
    const D = await entity(u, H, 'NoBooks', null);
    await own(B, D, '51');
    const mm = await u.get(`${H}/consolidation?parentId=${P}&year=2026`);
    expect(mm.status).toBe(422);
    expect(mm.body.error).toMatchObject({ code: 'CONSOLIDATION_MISMATCH', entityId: D });
  });
});

describe('backup', () => {
  it('books (incl. custom accounts) and entries survive backup/restore with remapped ids', async () => {
    const { u, H } = await newHousehold(ts.base, 'EUR');
    const e = await entity(u, H, 'SAS', '443061841');
    const p = await entity(u, H, 'Partner', null);
    await u.put(`${H}/entities/${e}/books`, { framework: 'fr', currency: 'EUR' });
    await u.post(`${H}/entities/${e}/chart`, { code: '5121', name: 'BNP' });
    const e1 = (await u.post(`${H}/entities/${e}/entries`, entry('2025-03-01', [line('5121', 100, 0), line('706', 0, 100, { partnerId: p })]))).body;
    await u.post(`${H}/entities/${e}/entries/${e1.id}/reverse`, { date: '2025-03-02' });
    await u.post(`${H}/entities/${e}/close-year`, { year: 2025 });
    const backup = (await u.get(`${H}/backup`)).body;
    expect(backup.books).toEqual([{ entityId: e, framework: 'fr', currency: 'EUR', closedYears: [2025], accounts: [{ code: '5121', name: 'BNP' }] }]);
    expect(backup.entries).toHaveLength(2);
    const restored = await u.post('/api/households/restore', backup);
    expect(restored.status).toBe(201);
    const H2 = `/api/households/${restored.body.id}`;
    const ents = (await u.get(`${H2}/entities`)).body;
    const e2 = ents.find((x: any) => x.name === 'SAS').id;
    const p2 = ents.find((x: any) => x.name === 'Partner').id;
    expect(e2).not.toBe(e);
    expect((await u.get(`${H2}/entities/${e2}/books`)).body).toEqual({ entityId: e2, framework: 'fr', currency: 'EUR', closedYears: [2025] });
    expect((await u.get(`${H2}/entities/${e2}/chart`)).body.some((a: any) => a.code === '5121' && a.custom)).toBe(true);
    const entries = (await u.get(`${H2}/entities/${e2}/entries`)).body;
    expect(entries.map((x: any) => [x.number, x.date, x.validDate, x.entityId])).toEqual([[1, '2025-03-01', '2026-06-15', e2], [2, '2025-03-02', '2026-06-15', e2]]);
    expect(entries[0].id).not.toBe(e1.id);
    expect(entries[0].lines[1].partnerId).toBe(p2);
    expect(entries[1].reversalOf).toBe(entries[0].id);
  });
});

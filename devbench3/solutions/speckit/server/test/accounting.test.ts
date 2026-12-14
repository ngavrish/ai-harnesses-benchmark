import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let t: string;
let H: string;
beforeAll(async () => {
  api = await startApi();
  const u = await api.user();
  t = u.token;
  H = `/api/households/${await api.household(t, 'EUR')}`;
});
afterAll(async () => {
  await api.close();
});

/** SIREN with a valid Luhn check digit */
function siren(base8: string): string {
  for (let c = 0; c <= 9; c++) {
    const s = base8 + c;
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      let d = Number(s[8 - i]);
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    if (sum % 10 === 0) return s;
  }
  throw new Error('unreachable');
}

const call = (m: string, p: string, body?: unknown, tok = t) => api.call(m, `${H}${p}`, body, tok);
async function entity(name: string, type = 'llc', taxId: string | null = null): Promise<string> {
  const r = await call('POST', '/entities', { name, type, taxId });
  if (r.status !== 201) throw new Error('entity ' + JSON.stringify(r.body));
  return r.body.id;
}
const line = (account: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => ({ account, debit, credit, ...extra });
const today = () => new Date().toISOString().slice(0, 10);

describe('fr books', () => {
  let E: string;
  it('books setup and validation', async () => {
    const ind = await entity('Person', 'individual');
    expect((await call('PUT', `/entities/${ind}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(400);
    const bad = await entity('BadSiren', 'llc', '123456789');
    const r = await call('PUT', `/entities/${bad}/books`, { framework: 'fr', currency: 'EUR' });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('SIREN_INVALID');
    E = await entity('SAS Alpha', 'llc', siren('73282932'));
    expect((await call('PUT', `/entities/${E}/books`, { framework: 'fr', currency: 'USD' })).status).toBe(400);
    expect((await call('GET', `/entities/${E}/books`)).status).toBe(404);
    const ok = await call('PUT', `/entities/${E}/books`, { framework: 'fr', currency: 'EUR' });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ entityId: E, framework: 'fr', currency: 'EUR', closedYears: [] });
    expect((await call('GET', `/entities/${E}/books`)).body).toEqual(ok.body);
  });

  it('chart and custom accounts', async () => {
    const c = await call('GET', `/entities/${E}/chart`);
    expect(c.body.length).toBe(33); // 23 + CHANGE.md §2 (2813, 442, 457, 6811) + CHANGE2.md §4 (1515, 476, 477, 666, 6865, 766)
    expect(c.body[0]).toEqual({ code: '101', name: 'Capital', custom: false });
    expect(c.body.find((a: any) => a.code === '120').name).toBe("Résultat de l'exercice (bénéfice)");
    const sub = await call('POST', `/entities/${E}/chart`, { code: '5121', name: 'Banque A' });
    expect(sub.status).toBe(201);
    expect(sub.body).toEqual({ code: '5121', name: 'Banque A', custom: true });
    expect((await call('POST', `/entities/${E}/chart`, { code: '5121', name: 'X' })).body.error.code).toBe('DUPLICATE');
    expect((await call('POST', `/entities/${E}/chart`, { code: '999', name: 'X' })).status).toBe(400);
    expect((await call('POST', `/entities/${E}/chart`, { code: '512', name: 'X' })).body.error.code).toBe('DUPLICATE');
    expect((await call('POST', `/entities/${E}/chart`, { code: '5122', name: 'a|b' })).status).toBe(400);
    const codes = (await call('GET', `/entities/${E}/chart`)).body.map((a: any) => a.code);
    expect(codes.indexOf('5121')).toBe(codes.indexOf('512') + 1);
  });

  it('entries, statements, reversal, close, FEC', async () => {
    const nonLeaf = await call('POST', `/entities/${E}/entries`, { date: '2025-03-01', journal: 'BQ', label: 'x', pieceRef: 'p', lines: [line('512', 1, 0), line('101', 0, 1)] });
    expect(nonLeaf.status).toBe(400);
    const unb = await call('POST', `/entities/${E}/entries`, { date: '2025-03-01', journal: 'VE', label: 'x', pieceRef: 'p', lines: [line('411', 100, 0), line('706', 0, 90)] });
    expect(unb.status).toBe(422);
    expect(unb.body.error).toMatchObject({ code: 'UNBALANCED', difference: 10 });
    expect((await call('POST', `/entities/${E}/entries`, { date: '2025-03-01', journal: 'CL', label: 'x', pieceRef: 'p', lines: [line('411', 1, 0), line('706', 0, 1)] })).status).toBe(400);

    const e1 = await call('POST', `/entities/${E}/entries`, {
      date: '2025-03-01', journal: 'VE', label: 'Vente', pieceRef: 'F1',
      lines: [line('411', 120000, 0, { label: 'Client X' }), line('706', 0, 100000), line('44571', 0, 20000)],
    });
    expect(e1.status).toBe(201);
    expect(e1.body).toEqual({
      id: e1.body.id, entityId: E, number: 1, date: '2025-03-01', journal: 'VE', label: 'Vente', pieceRef: 'F1',
      lines: [
        { account: '411', debit: 120000, credit: 0, label: 'Client X', partnerId: null, currency: 'EUR', currencyAmount: 120000 },
        { account: '706', debit: 0, credit: 100000, label: 'Vente', partnerId: null, currency: 'EUR', currencyAmount: 100000 },
        { account: '44571', debit: 0, credit: 20000, label: 'Vente', partnerId: null, currency: 'EUR', currencyAmount: 20000 },
      ],
      validDate: today(), reversalOf: null,
    });
    const e2 = await call('POST', `/entities/${E}/entries`, { date: '2025-04-01', journal: 'AC', label: 'Achat', pieceRef: 'A1', lines: [line('606', 30000, 0), line('44566', 6000, 0), line('401', 0, 36000)] });
    const e3 = await call('POST', `/entities/${E}/entries`, { date: '2025-05-01', journal: 'BQ', label: 'Encaissement', pieceRef: 'B1', lines: [line('5121', 120000, 0), line('411', 0, 120000)] });
    expect([e2.body.number, e3.body.number]).toEqual([2, 3]);
    const sub = await call('POST', `/entities/${E}/chart`, { code: '4111', name: 'Clients X' });
    expect(sub.body.error.code).toBe('IN_USE');

    expect((await call('PATCH', `/entities/${E}/entries/${e1.body.id}`, { label: 'y' })).body.error.code).toBe('ENTRY_IMMUTABLE');
    expect((await call('DELETE', `/entities/${E}/entries/${e1.body.id}`)).status).toBe(409);

    const rev = await call('POST', `/entities/${E}/entries/${e2.body.id}/reverse`, { date: '2025-06-01' });
    expect(rev.status).toBe(201);
    expect(rev.body).toMatchObject({ number: 4, journal: 'AC', label: 'Extourne 2', pieceRef: 'A1', reversalOf: e2.body.id });
    expect(rev.body.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['606', 0, 30000], ['44566', 0, 6000], ['401', 36000, 0]]);
    expect((await call('POST', `/entities/${E}/entries/${e2.body.id}/reverse`, { date: '2025-06-01' })).body.error.code).toBe('ALREADY_REVERSED');
    await call('POST', `/entities/${E}/entries`, { date: '2025-06-02', journal: 'AC', label: 'Achat bis', pieceRef: 'A2', lines: [line('606', 30000, 0), line('44566', 6000, 0), line('401', 0, 36000)] });

    const list = await call('GET', `/entities/${E}/entries?account=411`);
    expect(list.body.map((e: any) => e.number)).toEqual([1, 3]);
    const ranged = await call('GET', `/entities/${E}/entries?from=2025-04-01&to=2025-06-01`);
    expect(ranged.body.map((e: any) => e.number)).toEqual([2, 3, 4]);

    const is = await call('GET', `/entities/${E}/income-statement?year=2025`);
    expect(is.body).toEqual({ year: 2025, revenue: 100000, expenses: 30000, result: 70000 });
    const vat = await call('GET', `/entities/${E}/vat?from=2025-01-01&to=2025-12-31`);
    expect(vat.body).toEqual({ collected: 20000, deductible: 6000, net: 14000 });

    const tb = await call('GET', `/entities/${E}/trial-balance?from=2025-04-01&to=2025-05-31`);
    expect(tb.body.rows.map((r: any) => [r.code, r.openingDebit, r.openingCredit, r.debit, r.credit, r.closingDebit, r.closingCredit])).toEqual([
      ['401', 0, 0, 0, 36000, 0, 36000],
      ['411', 120000, 0, 0, 120000, 0, 0],
      ['44566', 0, 0, 6000, 0, 6000, 0],
      ['44571', 0, 20000, 0, 0, 0, 20000],
      ['5121', 0, 0, 120000, 0, 120000, 0],
      ['606', 0, 0, 30000, 0, 30000, 0],
      ['706', 0, 100000, 0, 0, 0, 100000],
    ]);
    expect(tb.body.rows[4].name).toBe('Banque A');
    expect(tb.body.totals).toEqual({ openingDebit: 120000, openingCredit: 120000, debit: 156000, credit: 156000, closingDebit: 156000, closingCredit: 156000 });

    expect((await call('GET', `/entities/${E}/fec?year=2025`)).body.error.code).toBe('YEAR_OPEN');

    const close = await call('POST', `/entities/${E}/close-year`, { year: 2025 });
    expect(close.status).toBe(200);
    expect(close.body.year).toBe(2025);
    expect(close.body.entries.length).toBe(1);
    expect(close.body.entries[0]).toMatchObject({ number: 6, date: '2025-12-31', journal: 'CL', label: 'Clôture 2025', pieceRef: 'CL2025', reversalOf: null });
    expect(close.body.entries[0].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['606', 0, 30000], ['706', 100000, 0], ['120', 0, 70000]]);
    expect((await call('POST', `/entities/${E}/close-year`, { year: 2025 })).body.error.code).toBe('YEAR_CLOSED');
    expect((await call('GET', `/entities/${E}/books`)).body.closedYears).toEqual([2025]);
    const late = await call('POST', `/entities/${E}/entries`, { date: '2025-07-01', journal: 'OD', label: 'x', pieceRef: 'p', lines: [line('5121', 1, 0), line('101', 0, 1)] });
    expect(late.body.error.code).toBe('YEAR_CLOSED');
    expect((await call('GET', `/entities/${E}/income-statement?year=2025`)).body.result).toBe(70000);

    const fec = await api.call('GET', `${H}/entities/${E}/fec?year=2025`, undefined, t);
    expect(fec.status).toBe(200);
    expect(fec.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    const sir = siren('73282932');
    expect(fec.headers.get('content-disposition')).toBe(`attachment; filename="${sir}FEC20251231.txt"`);
    const txt: string = fec.body;
    expect(txt.endsWith('\r\n')).toBe(true);
    const rows = txt.split('\r\n');
    expect(rows[0]).toBe('JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise');
    const vd = today().replace(/-/g, '');
    expect(rows[1]).toBe(`VE|Ventes|1|20250301|411|Clients|||F1|20250301|Client X|1200,00|0,00|||${vd}||`);
    expect(rows[2]).toBe(`VE|Ventes|1|20250301|706|Prestations de services|||F1|20250301|Vente|0,00|1000,00|||${vd}||`);
    expect(rows.length).toBe(1 + 3 + 3 + 2 + 3 + 3 + 3 + 1);
    expect(rows[rows.length - 2]).toBe(`CL|Clôture|6|20251231|120|Résultat de l'exercice (bénéfice)|||CL2025|20251231|Clôture 2025|0,00|700,00|||${vd}||`);

    // previous open year
    await call('POST', `/entities/${E}/entries`, { date: '2026-01-10', journal: 'OD', label: 'x', pieceRef: 'p', lines: [line('5121', 5, 0), line('101', 0, 5)] });
    const n2026 = await call('GET', `/entities/${E}/entries?from=2026-01-01`);
    expect(n2026.body[0].number).toBe(1);
    expect((await call('POST', `/entities/${E}/close-year`, { year: 2027 })).body.error.code).toBe('PREVIOUS_YEAR_OPEN');
    expect((await call('PUT', `/entities/${E}/books`, { framework: 'ru', currency: 'RUB' })).body.error.code).toBe('IN_USE');
  });
});

describe('ru books', () => {
  it('income statement, VAT, two closing entries', async () => {
    const R = await entity('ООО Ромашка');
    expect((await call('PUT', `/entities/${R}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);
    const post = (lines: unknown[], date = '2025-02-01') => call('POST', `/entities/${R}/entries`, { date, journal: 'OD', label: 'Операция', pieceRef: 'Д1', lines });
    expect((await post([line('62', 120000, 0), line('90.01', 0, 120000)])).status).toBe(201);
    await post([line('90.03', 20000, 0), line('68.02', 0, 20000)]);
    await post([line('90.02', 50000, 0), line('41', 0, 50000)]);
    await post([line('91.02', 10000, 0), line('51', 0, 10000)]);
    await post([line('19', 3000, 0), line('60', 0, 3000)]);
    await post([line('68.02', 3000, 0), line('19', 0, 3000)]);
    expect((await call('POST', `/entities/${R}/chart`, { code: '51.01', name: 'Сбер' })).body.error.code).toBe('IN_USE');
    expect((await call('POST', `/entities/${R}/chart`, { code: '60.1', name: 'x' })).status).toBe(400);
    expect((await call('POST', `/entities/${R}/chart`, { code: '76.01', name: 'Прочие' })).status).toBe(201);
    expect((await post([line('76', 1, 0), line('51', 0, 1)])).status).toBe(400);
    expect((await call('GET', `/entities/${R}/income-statement?year=2025`)).body).toEqual({ year: 2025, revenue: 100000, expenses: 60000, result: 40000 });
    expect((await call('GET', `/entities/${R}/vat?from=2025-01-01&to=2025-12-31`)).body).toEqual({ collected: 20000, deductible: 3000, net: 17000 });
    const rev = await call('POST', `/entities/${R}/entries/${(await call('GET', `/entities/${R}/entries`)).body[0].id}/reverse`, { date: '2025-03-01' });
    expect(rev.body.label).toBe('Сторно 1');
    await post([line('62', 120000, 0), line('90.01', 0, 120000)], '2025-03-02');
    const close = await call('POST', `/entities/${R}/close-year`, { year: 2025 });
    expect(close.body.entries.map((e: any) => [e.number, e.label, e.journal, e.pieceRef])).toEqual([
      [9, 'Закрытие 2025', 'CL', 'CL2025'],
      [10, 'Закрытие 2025', 'CL', 'CL2025'],
    ]);
    expect(close.body.entries[0].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([
      ['90.01', 120000, 0], ['90.02', 0, 50000], ['90.03', 0, 20000], ['91.02', 0, 10000], ['99', 0, 40000],
    ]);
    expect(close.body.entries[1].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['99', 40000, 0], ['84', 0, 40000]]);
    expect((await call('GET', `/entities/${R}/fec?year=2025`)).body.error.code).toBe('UNSUPPORTED');
  });
});

describe('consolidation and access', () => {
  it('perimeter, eliminations, minority interests', async () => {
    const P = await entity('Parent SA', 'llc', siren('11111111'));
    const A = await entity('Fille A', 'llc', siren('22222222'));
    const B = await entity('Fille B', 'llc', siren('33333333'));
    const C = await entity('Assoc C', 'llc', siren('44444444'));
    for (const id of [P, A, B, C]) expect((await call('PUT', `/entities/${id}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    const own = async (o: string, d: string, percent: string, from = '2025-01-01') => {
      const r = await call('POST', '/ownerships', { ownerId: o, ownedId: d, percent, from, to: null });
      expect(r.status).toBe(201);
    };
    await own(P, A, '80');
    await own(P, B, '30');
    await own(A, B, '30.5');
    await own(P, C, '40');
    const post = (e: string, lines: unknown[]) => call('POST', `/entities/${e}/entries`, { date: '2025-06-30', journal: 'OD', label: 'Op', pieceRef: 'X', lines });
    expect((await post(P, [line('512', 1_000_000, 0), line('101', 0, 1_000_000)])).status).toBe(201);
    expect((await post(P, [line('261', 400_000, 0, { partnerId: A }), line('512', 0, 400_000)])).status).toBe(201);
    await post(A, [line('512', 390_000, 0), line('101', 0, 390_000)]);
    await post(A, [line('512', 50_000, 0), line('706', 0, 50_000)]);
    await post(B, [line('512', 100_000, 0), line('101', 0, 100_000)]);
    await post(C, [line('512', 7, 0), line('101', 0, 7)]);
    const r = await api.call('GET', `${H}/consolidation?parentId=${P}&year=2025`, undefined, t);
    expect(r.status).toBe(200);
    const subs = [A, B].sort();
    const [a, b] = [P, A].sort();
    expect(r.body).toEqual({
      parentId: P,
      year: 2025,
      perimeter: [
        { entityId: P, interest: '100.000000' },
        ...subs.map((id) => ({ entityId: id, interest: id === A ? '80.000000' : '54.400000' })),
      ],
      accounts: [{ code: '101', balance: -1_490_000 }, { code: '512', balance: 1_140_000 }, { code: '706', balance: -50_000 }],
      intercompany: [{ a, b, difference: 400_000 }],
      minorityInterests: subs.map((id) => ({ entityId: id, amount: id === A ? 78_000 : 45_600 })),
      totalMinority: 123_600,
      // CHANGE2.md §5: same-currency consolidation — no translation; C (40 %, outside the perimeter) is an associate
      currency: 'EUR',
      translation: [],
      totalTranslation: 0,
      associates: [{ entityId: C, interest: '40.000000', equity: 7, share: 3 }],
      totalAssociates: 3,
    });
    // a controlled entity with ru books → mismatch
    const D = await entity('Дочка D');
    await call('PUT', `/entities/${D}/books`, { framework: 'ru', currency: 'RUB' });
    await own(P, D, '60', '2026-01-01');
    const mm = await api.call('GET', `${H}/consolidation?parentId=${P}&year=2026`, undefined, t);
    expect(mm.status).toBe(422);
    expect(mm.body.error).toMatchObject({ code: 'CONSOLIDATION_MISMATCH', entityId: D });

    // restricted member
    const ed = await api.user();
    await call('POST', '/members', { email: ed.email, role: 'editor' });
    expect((await call('PUT', `/members/${ed.id}/access`, { entities: [A] })).status).toBe(200);
    expect((await call('GET', `/consolidation?parentId=${P}&year=2025`, undefined, ed.token)).status).toBe(403);
    expect((await call('GET', `/entities/${P}/books`, undefined, ed.token)).status).toBe(404);
    expect((await call('GET', `/entities/${P}/entries`, undefined, ed.token)).status).toBe(404);
    expect((await call('GET', `/entities/${A}/entries`, undefined, ed.token)).body.length).toBe(2);
    // editor can post entries but not change books
    expect((await post(A, [line('512', 1, 0), line('101', 0, 1)])).status).toBe(201);
    expect((await call('PUT', `/entities/${A}/books`, { framework: 'fr', currency: 'EUR' }, ed.token)).status).toBe(403);
    expect((await call('POST', `/entities/${A}/close-year`, { year: 2025 }, ed.token)).status).toBe(403);
  });
});

describe('backup', () => {
  it('books and entries survive backup/restore', async () => {
    const u = await api.user();
    const h = `/api/households/${await api.household(u.token, 'EUR')}`;
    const e = await api.call('POST', `${h}/entities`, { name: 'SAS Beta', type: 'llc', taxId: siren('55555555') }, u.token);
    const id = e.body.id;
    await api.call('PUT', `${h}/entities/${id}/books`, { framework: 'fr', currency: 'EUR' }, u.token);
    await api.call('POST', `${h}/entities/${id}/chart`, { code: '5121', name: 'Banque A' }, u.token);
    const e1 = await api.call('POST', `${h}/entities/${id}/entries`, { date: '2025-01-05', journal: 'BQ', label: 'Apport', pieceRef: 'K1', lines: [line('5121', 500, 0), line('101', 0, 500)] }, u.token);
    await api.call('POST', `${h}/entities/${id}/entries/${e1.body.id}/reverse`, { date: '2025-01-06' }, u.token);
    await api.call('POST', `${h}/entities/${id}/close-year`, { year: 2025 }, u.token);
    const bk = await api.call('GET', `${h}/backup`, undefined, u.token);
    expect(bk.status).toBe(200);
    expect(bk.body.books).toEqual([{ entityId: id, framework: 'fr', currency: 'EUR', closedYears: [2025], chart: [{ code: '5121', name: 'Banque A' }] }]);
    expect(bk.body.entries.length).toBe(2);
    const rs = await api.call('POST', '/api/households/restore', bk.body, u.token);
    expect(rs.status).toBe(201);
    const h2 = `/api/households/${rs.body.id}`;
    const bk2 = await api.call('GET', `${h2}/backup`, undefined, u.token);
    const newId = bk2.body.books[0].entityId;
    expect(newId).not.toBe(id);
    expect(bk2.body.books[0]).toEqual({ ...bk.body.books[0], entityId: newId });
    const strip = (x: any) => ({ ...x, id: undefined, entityId: undefined, reversalOf: x.reversalOf ? 'R' : null });
    expect(bk2.body.entries.map(strip)).toEqual(bk.body.entries.map(strip));
    expect(bk2.body.entries[1].reversalOf).toBe(bk2.body.entries[0].id);
    const list = await api.call('GET', `${h2}/entities/${newId}/entries`, undefined, u.token);
    expect(list.body.map((x: any) => x.number)).toEqual([1, 2]);
  });
});

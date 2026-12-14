// ACCOUNTING.md: книги РФ/ФР, план счетов, проводки, ОСВ, результат, закрытие года, НДС, FEC, консолидация.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, reqH } from './h';

const SIREN = ['100055433', '100118785', '100174218', '100245489'];
async function fr(H: any, name: string, siren: string) {
  const e = ok(await H.c('POST', '/entities', { name, type: 'llc', taxId: siren }), 201); ok(await H.c('PUT', `/entities/${e.id}/books`, { framework: 'fr', currency: 'EUR' })); return e;
}
const post = (H: any, eid: string, date: string, journal: string, label: string, pieceRef: string, lines: any[]) => H.c('POST', `/entities/${eid}/entries`, { date, journal, label, pieceRef, lines });
const D = (account: string, debit: number, partnerId?: string) => ({ account, debit, credit: 0, ...(partnerId ? { partnerId } : {}) });
const C = (account: string, credit: number, partnerId?: string) => ({ account, debit: 0, credit, ...(partnerId ? { partnerId } : {}) });

describe('accounting fr', () => {
  it('G01 books, chart, entries, trial balance, VAT, result, reversal, close, FEC', async () => {
    const H = await hh('EUR', 'family'); const ed = await member(H, 'editor');
    const bad = ok(await H.c('POST', '/entities', { name: 'Bad', type: 'llc', taxId: '123456789' }), 201); err(await H.c('PUT', `/entities/${bad.id}/books`, { framework: 'fr', currency: 'EUR' }), 422, 'SIREN_INVALID');
    const me = ok(await H.c('POST', '/entities', { name: 'Me', type: 'individual' }), 201); err(await H.c('PUT', `/entities/${me.id}/books`, { framework: 'ru', currency: 'RUB' }), 400, 'VALIDATION');
    const sci = await fr(H, 'SCI Lafayette', SIREN[0]); err(await H.c('PUT', `/entities/${sci.id}/books`, { framework: 'fr', currency: 'USD' }), 400, 'VALIDATION');
    ok(await H.c('POST', `/entities/${sci.id}/chart`, { code: '5121', name: 'BNP' }), 201);
    err(await H.c('POST', `/entities/${sci.id}/chart`, { code: '5121', name: 'x' }), 409, 'DUPLICATE'); err(await H.c('POST', `/entities/${sci.id}/chart`, { code: '51', name: 'x' }), 400, 'VALIDATION');
    const ch = ok(await H.c('GET', `/entities/${sci.id}/chart`)); expect(ch.find((c: any) => c.code === '5121')).toEqual({ code: '5121', name: 'BNP', custom: true }); expect(ch.map((c: any) => c.code)).toEqual([...ch.map((c: any) => c.code)].sort());
    const e1 = ok(await post(H, sci.id, '2026-01-15', 'VE', 'Facture 1', 'F1', [D('411', 120000), C('706', 100000), C('44571', 20000)]), 201);
    expect(e1).toMatchObject({ number: 1, entityId: sci.id, reversalOf: null, lines: [{ account: '411', debit: 120000, credit: 0, label: 'Facture 1', partnerId: null }, {}, {}] });
    err(await post(H, sci.id, '2026-01-16', 'OD', 'x', 'p', [D('512', 1), C('706', 1)]), 400, 'VALIDATION');                     // 512 — не лист
    const ub = await post(H, sci.id, '2026-01-16', 'OD', 'x', 'p', [D('411', 100), C('706', 90)]); err(ub, 422, 'UNBALANCED'); expect(ub.body.error.difference).toBe(10);
    err(await post(H, sci.id, '2026-01-16', 'OD', 'x', 'p', [{ account: '411', debit: 5, credit: 5 }, C('706', 0)]), 400, 'VALIDATION');
    err(await post(H, sci.id, '2026-01-16', 'OD', 'a|b', 'p', [D('411', 1), C('706', 1)]), 400, 'VALIDATION');
    err(await post(H, sci.id, '2026-01-16', 'CL', 'x', 'p', [D('411', 1), C('706', 1)]), 400, 'VALIDATION');
    ok(await post(H, sci.id, '2026-02-01', 'BQ', 'Encaissement F1', 'R1', [D('5121', 120000), C('411', 120000)]), 201);
    err(await H.c('POST', `/entities/${sci.id}/chart`, { code: '4111', name: 'x' }), 409, 'IN_USE');
    const e3 = ok(await post(H, sci.id, '2026-03-01', 'AC', 'Honoraires notaire', 'N7', [D('622', 50000), D('44566', 10000), C('401', 60000)]), 201);
    const e4 = ok(await req4(H, ed, sci.id, '2026-03-10', [D('5121', 1000000), C('101', 1000000)]), 201); expect(e4.number).toBe(4);
    const tb = ok(await H.c('GET', `/entities/${sci.id}/trial-balance?from=2026-02-01&to=2026-12-31`));
    const row = (code: string) => tb.rows.find((r: any) => r.code === code);
    expect(tb.rows.map((r: any) => r.code)).toEqual(['101', '401', '411', '44566', '44571', '5121', '622', '706']);
    expect(row('411')).toEqual({ code: '411', name: 'Clients', openingDebit: 120000, openingCredit: 0, debit: 0, credit: 120000, closingDebit: 0, closingCredit: 0 });
    expect(row('706')).toMatchObject({ openingCredit: 100000, closingCredit: 100000, debit: 0, credit: 0 });
    expect(tb.totals).toEqual({ openingDebit: 120000, openingCredit: 120000, debit: 1180000, credit: 1180000, closingDebit: 1180000, closingCredit: 1180000 });
    expect(ok(await H.c('GET', `/entities/${sci.id}/vat?from=2026-01-01&to=2026-12-31`))).toEqual({ collected: 20000, deductible: 10000, net: 10000 });
    expect(ok(await H.c('GET', `/entities/${sci.id}/income-statement?year=2026`))).toEqual({ year: 2026, revenue: 100000, expenses: 50000, result: 50000 });
    const rv = ok(await H.c('POST', `/entities/${sci.id}/entries/${e3.id}/reverse`, { date: '2026-03-31' }), 201);
    expect(rv).toMatchObject({ number: 5, journal: 'AC', label: 'Extourne 3', pieceRef: 'N7', reversalOf: e3.id, lines: [C('622', 50000), C('44566', 10000), D('401', 60000)] });
    err(await H.c('POST', `/entities/${sci.id}/entries/${e3.id}/reverse`, { date: '2026-04-01' }), 409, 'ALREADY_REVERSED');
    err(await H.c('PATCH', `/entities/${sci.id}/entries/${e1.id}`, { label: 'x' }), 409, 'ENTRY_IMMUTABLE'); err(await H.c('DELETE', `/entities/${sci.id}/entries/${e1.id}`), 409, 'ENTRY_IMMUTABLE');
    expect(ok(await H.c('GET', `/entities/${sci.id}/entries?account=622`)).map((e: any) => e.number)).toEqual([3, 5]);
    err(await H.c('GET', `/entities/${sci.id}/fec?year=2026`), 422, 'YEAR_OPEN');
    err(await reqH(ed.token, 'POST', `${H.H}/entities/${sci.id}/close-year`, { year: 2026 }), 403, 'FORBIDDEN');
    const cl = ok(await H.c('POST', `/entities/${sci.id}/close-year`, { year: 2026 }));
    expect(cl.entries.length).toBe(1); expect(cl.entries[0]).toMatchObject({ number: 6, journal: 'CL', date: '2026-12-31', label: 'Clôture 2026', pieceRef: 'CL2026', lines: [D('706', 100000), C('120', 100000)] });
    expect(ok(await H.c('GET', `/entities/${sci.id}/income-statement?year=2026`)).result).toBe(100000);
    err(await post(H, sci.id, '2026-05-01', 'OD', 'x', 'p', [D('411', 1), C('706', 1)]), 409, 'YEAR_CLOSED');
    err(await H.c('POST', `/entities/${sci.id}/close-year`, { year: 2026 }), 409, 'YEAR_CLOSED');
    expect(ok(await H.c('GET', `/entities/${sci.id}/books`)).closedYears).toEqual([2026]);
    const f = await reqH(H.u.token, 'GET', `${H.H}/entities/${sci.id}/fec?year=2026`); expect(f.status).toBe(200);
    expect(f.headers.get('content-type')).toMatch(/^text\/plain/); expect(f.headers.get('content-disposition')).toContain(`filename="${SIREN[0]}FEC20261231.txt"`);
    const txt: string = f.body; expect(txt.endsWith('\r\n')).toBe(true); const L = txt.split('\r\n'); expect(L.length).toBe(17); expect(L[16]).toBe('');
    expect(L[0]).toBe('JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise');
    const vd = e1.validDate.replace(/-/g, '');
    expect(L[1]).toBe(`VE|Ventes|1|20260115|411|Clients|||F1|20260115|Facture 1|1200,00|0,00|||${vd}||`);
    expect(L[3]).toBe(`VE|Ventes|1|20260115|44571|TVA collectée|||F1|20260115|Facture 1|0,00|200,00|||${vd}||`);
    expect(L[4].split('|').slice(0, 6)).toEqual(['BQ', 'Banque', '2', '20260201', '5121', 'BNP']);
    expect(L[15].split('|').slice(0, 5).concat(L[15].split('|')[12])).toEqual(['CL', 'Clôture', '6', '20261231', '120', '1000,00']);
    expect(L.slice(1, 16).every(l => l.split('|').length === 18)).toBe(true);
  });
});

async function req4(H: any, ed: any, eid: string, date: string, lines: any[]) { return reqH(ed.token, 'POST', `${H.H}/entities/${eid}/entries`, { date, journal: 'OD', label: 'Capital', pieceRef: 'K1', lines }); }

describe('accounting ru', () => {
  it('G02 НДС, финрезультат, реформация 90/91 → 99 → 84, предыдущий год, субсчета', async () => {
    const H = await hh('RUB', 'family'); const o = ok(await H.c('POST', '/entities', { name: 'ООО Ромашка', type: 'llc', taxId: '7707083893' }), 201);
    ok(await H.c('PUT', `/entities/${o.id}/books`, { framework: 'ru', currency: 'RUB' }));
    for (const [d, j, l, ls] of [['2026-01-10', 'OD', 'Уставный капитал', [D('51', 1000000), C('80', 1000000)]], ['2026-02-01', 'VE', 'Реализация', [D('62', 120000), C('90.01', 120000)]],
      ['2026-02-01', 'VE', 'НДС с реализации', [D('90.03', 20000), C('68.02', 20000)]], ['2026-02-01', 'OD', 'Себестоимость', [D('90.02', 50000), C('41', 50000)]],
      ['2026-01-20', 'AC', 'Поступление товара', [D('41', 50000), D('19', 10000), C('60', 60000)]], ['2026-01-20', 'OD', 'Вычет НДС', [D('68.02', 10000), C('19', 10000)]],
      ['2026-03-01', 'BQ', 'Комиссия банка', [D('91.02', 5000), C('51', 5000)]], ['2026-03-31', 'OD', 'Налог на прибыль', [D('99', 6000), C('68.04', 6000)]]] as const)
      ok(await post(H, o.id, d, j, l, 'Б/н', ls as any), 201);
    expect(ok(await H.c('GET', `/entities/${o.id}/income-statement?year=2026`))).toEqual({ year: 2026, revenue: 100000, expenses: 55000, result: 45000 });
    expect(ok(await H.c('GET', `/entities/${o.id}/vat?from=2026-01-01&to=2026-12-31`))).toEqual({ collected: 20000, deductible: 10000, net: 10000 });
    ok(await H.c('POST', `/entities/${o.id}/chart`, { code: '50.01', name: 'Операционная касса' }), 201);
    err(await H.c('POST', `/entities/${o.id}/chart`, { code: '51.01', name: 'x' }), 409, 'IN_USE'); err(await H.c('POST', `/entities/${o.id}/chart`, { code: '50.1', name: 'x' }), 400, 'VALIDATION');
    ok(await post(H, o.id, '2025-12-30', 'OD', 'Прошлый год', 'Б/н', [D('51', 1), C('80', 1)]), 201);
    err(await H.c('POST', `/entities/${o.id}/close-year`, { year: 2026 }), 409, 'PREVIOUS_YEAR_OPEN');
    expect(ok(await H.c('POST', `/entities/${o.id}/close-year`, { year: 2025 })).entries).toEqual([]);
    const cl = ok(await H.c('POST', `/entities/${o.id}/close-year`, { year: 2026 })).entries;
    expect(cl.map((e: any) => [e.journal, e.label, e.number])).toEqual([['CL', 'Закрытие 2026', 9], ['CL', 'Закрытие 2026', 10]]);
    expect(cl[0].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['90.01', 120000, 0], ['90.02', 0, 50000], ['90.03', 0, 20000], ['91.02', 0, 5000], ['99', 0, 45000]]);
    expect(cl[1].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['99', 39000, 0], ['84', 0, 39000]]);
    const tb = ok(await H.c('GET', `/entities/${o.id}/trial-balance?from=2027-01-01&to=2027-12-31`)); const acc = tb.rows.map((r: any) => r.code);
    expect(acc).not.toContain('99'); expect(acc).not.toContain('90.01'); expect(tb.rows.find((r: any) => r.code === '84')).toMatchObject({ openingCredit: 39000 });
    err(await H.c('GET', `/entities/${o.id}/fec?year=2026`), 422, 'UNSUPPORTED');
    err(await H.c('PUT', `/entities/${o.id}/books`, { framework: 'ru', currency: 'USD' }), 409, 'IN_USE');
    err(await H.c('DELETE', `/entities/${o.id}`), 409, 'IN_USE');
  });
});

describe('consolidation', () => {
  it('G03 perimeter by control, eliminations, intercompany differences, minority interests', async () => {
    const H = await hh('EUR', 'family');
    const P = await fr(H, 'Holding', SIREN[1]), A = await fr(H, 'Sub A', SIREN[2]), B = await fr(H, 'Sub B', SIREN[3]);
    const Cc = ok(await H.c('POST', '/entities', { name: 'Minor C', type: 'llc' }), 201);
    for (const [ow, od, p] of [[P, A, '80'], [P, B, '30'], [A, B, '40'], [P, Cc, '40']] as const) ok(await H.c('POST', '/ownerships', { ownerId: ow.id, ownedId: od.id, percent: p, from: '2026-01-01' }), 201);
    ok(await post(H, P.id, '2026-01-02', 'OD', 'Capital', 'K', [D('512', 1000000), C('101', 1000000)]), 201);
    ok(await post(H, P.id, '2026-02-01', 'BQ', 'Prêt A', 'L1', [D('455', 200000, A.id), C('512', 200000)]), 201);
    ok(await post(H, A.id, '2026-02-01', 'BQ', 'Prêt P', 'L1', [D('512', 200000), C('455', 200000, P.id)]), 201);
    ok(await post(H, A.id, '2026-01-02', 'OD', 'Capital', 'K', [D('512', 500000), C('101', 500000)]), 201);
    ok(await post(H, A.id, '2026-05-01', 'VE', 'Vente', 'V1', [D('411', 300000), C('706', 300000)]), 201);
    ok(await post(H, B.id, '2026-01-02', 'OD', 'Capital', 'K', [D('512', 100000), C('101', 100000)]), 201);
    ok(await post(H, B.id, '2026-06-01', 'VE', 'Mgmt fee', 'V2', [D('411', 50000, P.id), C('706', 50000)]), 201);
    ok(await post(H, P.id, '2026-06-01', 'AC', 'Mgmt fee', 'A2', [D('622', 40000, B.id), C('401', 40000, B.id)]), 201);
    ok(await post(H, A.id, '2027-01-05', 'VE', 'Next year', 'V3', [D('411', 7), C('706', 7)]), 201);
    const c = ok(await H.c('GET', `/consolidation?parentId=${P.id}&year=2026`)); const subs = [A.id, B.id].sort();
    expect(c.perimeter).toEqual([{ entityId: P.id, interest: '100.000000' }, ...subs.map(id => ({ entityId: id, interest: id === A.id ? '80.000000' : '62.000000' }))]);
    expect(c.accounts).toEqual([{ code: '101', balance: -1600000 }, { code: '411', balance: 300000 }, { code: '512', balance: 1600000 }, { code: '706', balance: -350000 }]);
    const [a, b] = [P.id, B.id].sort(); expect(c.intercompany).toEqual([{ a, b, difference: 50000 }]);
    expect(c.minorityInterests).toEqual(subs.map(id => ({ entityId: id, amount: id === A.id ? 100000 : 38000 }))); expect(c.totalMinority).toBe(138000);
    const c25 = ok(await H.c('GET', `/consolidation?parentId=${P.id}&year=2025`)); expect([c25.perimeter.length, c25.accounts, c25.minorityInterests]).toEqual([1, [], []]);
    ok(await H.c('POST', '/ownerships', { ownerId: P.id, ownedId: Cc.id, percent: '20', from: '2026-06-01' }), 201);
    const m = await H.c('GET', `/consolidation?parentId=${P.id}&year=2026`); err(m, 422, 'CONSOLIDATION_MISMATCH'); expect(m.body.error.entityId).toBe(Cc.id);
  });
});

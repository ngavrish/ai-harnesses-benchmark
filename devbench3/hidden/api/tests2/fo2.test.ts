// CHANGE.md (фаза 2, family office): резидентство, новые счета, дивиденды с удержанием РФ/FR, ОС и амортизация, доступ, резервные копии.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, req, member } from '../tests/h';

const SIREN = ['100055433', '100118785', '100174218', '100245489'];
const D = (account: string, debit: number, partnerId: string | null = null) => ({ account, debit, credit: 0, partnerId });
const C = (account: string, credit: number, partnerId: string | null = null) => ({ account, debit: 0, credit, partnerId });
const lines = (e: any) => e.lines.map((l: any) => ({ account: l.account, debit: l.debit, credit: l.credit, partnerId: l.partnerId ?? null }));
const ent = async (H: any, name: string, type: string, residence: string | null, taxId?: string) => ok(await H.c('POST', '/entities', { name, type, residence, ...(taxId ? { taxId } : {}) }), 201);
const books = async (H: any, id: string, framework: string, currency: string) => ok(await H.c('PUT', `/entities/${id}/books`, { framework, currency }));
const own = async (H: any, ownerId: string, ownedId: string, percent: string, from: string) => ok(await H.c('POST', '/ownerships', { ownerId, ownedId, percent, from }), 201);
const entry = async (H: any, eid: string, date: string, journal: string, ls: any[]) => ok(await H.c('POST', `/entities/${eid}/entries`, { date, journal, label: 'x', pieceRef: 'P1', lines: ls }), 201);
const getEntry = async (H: any, eid: string, id: string) => { const e = ok(await H.c('GET', `/entities/${eid}/entries`)).find((x: any) => x.id === id); expect(e, `entry ${id} in GET /entries`).toBeTruthy(); return e; };
const tb = async (H: any, eid: string, from: string, to: string) => Object.fromEntries(ok(await H.c('GET', `/entities/${eid}/trial-balance?from=${from}&to=${to}`)).rows.map((r: any) => [r.code, r]));

describe('residence and chart', () => {
  it('Q01 residence field, validation and new built-in accounts', async () => {
    const H = await hh('EUR');
    const a = await ent(H, 'Alpha', 'llc', 'FR', SIREN[0]); expect(a.residence).toBe('FR');
    const b = ok(await H.c('POST', '/entities', { name: 'Beta', type: 'trust' }), 201); expect(b.residence).toBe(null);
    for (const bad of ['fr', 'FRA', 1, '']) err(await H.c('POST', '/entities', { name: `X${bad}`, type: 'llc', residence: bad }), 400, 'VALIDATION');
    expect(ok(await H.c('PATCH', `/entities/${b.id}`, { residence: 'MC' })).residence).toBe('MC');
    err(await H.c('PATCH', `/entities/${b.id}`, { residence: 'mc' }), 400, 'VALIDATION');
    await books(H, a.id, 'fr', 'EUR'); const ru = await ent(H, 'Gamma', 'llc', 'RU'); await books(H, ru.id, 'ru', 'RUB');
    const fc = ok(await H.c('GET', `/entities/${a.id}/chart`)).map((x: any) => x.code);
    for (const c of ['2813', '442', '457', '6811']) expect(fc).toContain(c);
    expect(fc).toEqual([...fc].sort());
    expect(ok(await H.c('GET', `/entities/${ru.id}/chart`)).find((x: any) => x.code === '02')).toEqual({ code: '02', name: 'Амортизация основных средств', custom: false });
    ok(await H.c('POST', `/entities/${a.id}/chart`, { code: '4571', name: 'Dividendes 2026' }), 201);
  });
});

describe('dividends ru', () => {
  it('Q02 НДФЛ нарастающим итогом, нерезидент, 0 % после 365 дней, 13 %, иностранная организация, проводки', async () => {
    const H = await hh('RUB');
    const pay = await ent(H, 'Холдинг', 'llc', 'RU'); await books(H, pay.id, 'ru', 'RUB');
    const ivan = await ent(H, 'Иван', 'individual', 'RU'); const petr = await ent(H, 'Пётр', 'individual', null);
    const par = await ent(H, 'Материнская', 'llc', 'RU'); await books(H, par.id, 'ru', 'RUB');
    const nl = await ent(H, 'Dutch BV', 'llc', 'NL');
    err(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-06-30', amount: 1, pieceRef: 'R1' }), 422, 'NO_OWNERS');
    await own(H, ivan.id, pay.id, '30', '2025-01-01'); await own(H, petr.id, pay.id, '10', '2025-01-01'); await own(H, par.id, pay.id, '50', '2025-07-01'); await own(H, nl.id, pay.id, '10', '2025-01-01');
    err(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2024-12-31', amount: 1, pieceRef: 'R1' }), 422, 'NO_OWNERS');
    for (const bad of [{ date: '2026-06-30', amount: 0, pieceRef: 'R1' }, { date: '2026-06-30', amount: 1.5, pieceRef: 'R1' }, { date: '2026-13-01', amount: 1, pieceRef: 'R1' }, { date: '2026-06-30', amount: 1, pieceRef: '' }, { date: '2026-06-30', amount: 1, pieceRef: 'a|b' }])
      err(await H.c('POST', `/entities/${pay.id}/dividends`, bad), 400, 'VALIDATION');
    err(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-06-30', amount: 100, pieceRef: 'R1' }), 422, 'INSUFFICIENT_PROFIT');
    await entry(H, pay.id, '2026-01-10', 'OD', [D('51', 1000000000), C('84', 1000000000)]);
    const e1 = await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-06-30', amount: 500000000, pieceRef: 'R1' }); err(e1, 422, 'RESIDENCE_REQUIRED'); expect(e1.body.error.entityId).toBe(petr.id);
    ok(await H.c('PATCH', `/entities/${petr.id}`, { residence: 'CY' }));
    const ed = await member(H, 'editor'); err(await req(ed.token, 'POST', `${H.H}/entities/${pay.id}/dividends`, { date: '2026-06-30', amount: 500000000, pieceRef: 'R1' }), 403, 'FORBIDDEN');

    const ids = [ivan.id, petr.id, par.id, nl.id].sort();
    const exp1: Record<string, any> = {
      [ivan.id]: { entityId: ivan.id, percent: '30', gross: 150000000, withholding: [{ kind: 'ndfl', rate: '13', amount: 19500000 }], net: 130500000, basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] },
      [petr.id]: { entityId: petr.id, percent: '10', gross: 50000000, withholding: [{ kind: 'ndfl', rate: '15', amount: 7500000 }], net: 42500000, basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] },
      [par.id]: { entityId: par.id, percent: '50', gross: 250000000, withholding: [{ kind: 'profit_tax', rate: '13', amount: 32500000 }], net: 217500000, basis: ['НК РФ ст. 284 п. 3 пп. 2'] },
      [nl.id]: { entityId: nl.id, percent: '10', gross: 50000000, withholding: [{ kind: 'profit_tax', rate: '15', amount: 7500000 }], net: 42500000, basis: ['НК РФ ст. 284 п. 3 пп. 3'] } };
    const d1 = ok(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-06-30', amount: 500000000, pieceRef: 'R1' }), 201);
    expect(d1).toMatchObject({ entityId: pay.id, date: '2026-06-30', amount: 500000000, pieceRef: 'R1', totalGross: 500000000, totalWithholding: 67000000, totalNet: 433000000 });
    expect(d1.recipients).toEqual(ids.map(i => exp1[i])); expect(d1.entryIds.length).toBe(3);
    const taxAcc: Record<string, string> = { [ivan.id]: '68.01', [petr.id]: '68.01', [par.id]: '68.04', [nl.id]: '68.04' };
    const p1 = await getEntry(H, pay.id, d1.entryIds[0]); expect([p1.journal, p1.label, p1.pieceRef, p1.date]).toEqual(['OD', 'Начисление дивидендов', 'R1', '2026-06-30']);
    expect(lines(p1)).toEqual([D('84', 500000000), ...ids.map(i => C('75', exp1[i].gross, i)), ...ids.flatMap(i => [D('75', exp1[i].withholding[0].amount, i), C(taxAcc[i], exp1[i].withholding[0].amount)])]);
    const p2 = await getEntry(H, pay.id, d1.entryIds[1]); expect([p2.journal, p2.label]).toEqual(['BQ', 'Выплата дивидендов']);
    expect(lines(p2)).toEqual([...ids.map(i => D('75', exp1[i].net, i)), C('51', 433000000)]);
    const r1 = await getEntry(H, par.id, d1.entryIds[2]); expect([r1.entityId, r1.journal, r1.label, r1.pieceRef]).toEqual([par.id, 'BQ', 'Дивиденды получены', 'R1']);
    expect(lines(r1)).toEqual([D('51', 217500000), C('91.01', 217500000, pay.id)]);

    // на следующий день доля материнской держится 365 дней → 0 %; НДФЛ Ивана — нарастающим итогом
    const d2 = ok(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-07-01', amount: 200000000, pieceRef: 'R2' }), 201);
    const by2 = Object.fromEntries(d2.recipients.map((r: any) => [r.entityId, r]));
    expect(by2[par.id]).toEqual({ entityId: par.id, percent: '50', gross: 100000000, withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], net: 100000000, basis: ['НК РФ ст. 284 п. 3 пп. 1'] });
    expect(by2[ivan.id].withholding).toEqual([{ kind: 'ndfl', rate: '13', amount: 7800000 }]);
    expect(lines(await getEntry(H, pay.id, d2.entryIds[0])).filter((l: any) => l.partnerId === par.id)).toEqual([C('75', 100000000, par.id)]);

    err(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-12-01', amount: 300000333, pieceRef: 'R3' }), 422, 'INSUFFICIENT_PROFIT');
    const ip = await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-12-01', amount: 300000333, pieceRef: 'R3' }); expect(ip.body.error.available).toBe(300000000);
    await entry(H, pay.id, '2026-11-30', 'OD', [D('51', 1000000), C('84', 1000000)]);
    const d3 = ok(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-12-01', amount: 300000333, pieceRef: 'R3' }), 201);
    const by3 = Object.fromEntries(d3.recipients.map((r: any) => [r.entityId, r]));
    expect(by3[ivan.id]).toMatchObject({ gross: 90000100, withholding: [{ kind: 'ndfl', rate: '13/15', amount: 12900000 }], net: 77100100 });
    expect(by3[petr.id]).toMatchObject({ gross: 30000033, withholding: [{ kind: 'ndfl', rate: '15', amount: 4500000 }] });
    expect(by3[nl.id]).toMatchObject({ gross: 30000033, withholding: [{ kind: 'profit_tax', rate: '15', amount: 4500005 }] });
    expect(by3[par.id]).toMatchObject({ gross: 150000167, net: 150000167 });
    expect(d3.totalGross).toBe(300000333);
    const t = await tb(H, pay.id, '2026-01-01', '2026-12-31');
    expect([t['68.01'].credit, t['68.04'].credit, t['75']?.closingDebit ?? 0, t['75']?.closingCredit ?? 0]).toEqual([55200000, 47500005, 0, 0]);
    expect(ok(await H.c('GET', `/entities/${pay.id}/dividends`)).map((x: any) => x.pieceRef)).toEqual(['R1', 'R2', 'R3']);

    // закрытый год получателя — ничего не создаётся
    ok(await H.c('POST', `/entities/${par.id}/close-year`, { year: 2026 }));
    await entry(H, pay.id, '2026-12-10', 'OD', [D('51', 1000), C('84', 1000)]);
    const before = ok(await H.c('GET', `/entities/${pay.id}/entries`)).length;
    err(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-12-15', amount: 1000, pieceRef: 'R4' }), 409, 'YEAR_CLOSED');
    expect(ok(await H.c('GET', `/entities/${pay.id}/entries`)).length).toBe(before); expect(ok(await H.c('GET', `/entities/${pay.id}/dividends`)).length).toBe(3);
  });

  it('Q03 валюта книг, несколько долей одного владельца, получатель без книг в той же валюте', async () => {
    const H = await hh('RUB');
    const usd = await ent(H, 'USD Co', 'llc', 'RU'); await books(H, usd.id, 'ru', 'USD');
    const p = await ent(H, 'Пайщик', 'individual', 'RU'); await own(H, p.id, usd.id, '100', '2025-01-01');
    err(await H.c('POST', `/entities/${usd.id}/dividends`, { date: '2026-01-01', amount: 1, pieceRef: 'R' }), 422, 'UNSUPPORTED');
    const pay = await ent(H, 'ООО', 'llc', 'RU'); await books(H, pay.id, 'ru', 'RUB'); await entry(H, pay.id, '2026-01-01', 'OD', [D('51', 1000), C('84', 1000)]);
    const sub = await ent(H, 'Дочка-владелец', 'llc', 'RU'); await books(H, sub.id, 'ru', 'USD');
    ok(await H.c('POST', '/ownerships', { ownerId: p.id, ownedId: pay.id, percent: '20.5', from: '2025-01-01', to: '2025-12-31' }), 201);
    await own(H, p.id, pay.id, '12.25', '2026-01-01'); await own(H, p.id, pay.id, '7.75', '2026-02-01'); await own(H, sub.id, pay.id, '33.3333', '2026-01-01');
    const d = ok(await H.c('POST', `/entities/${pay.id}/dividends`, { date: '2026-03-01', amount: 999, pieceRef: 'R' }), 201);
    const by = Object.fromEntries(d.recipients.map((r: any) => [r.entityId, r]));
    expect(by[p.id]).toMatchObject({ percent: '20', gross: 200, withholding: [{ kind: 'ndfl', rate: '13', amount: 0 }], net: 200 });
    expect(by[sub.id]).toMatchObject({ percent: '33.3333', gross: 333, withholding: [{ kind: 'profit_tax', rate: '13', amount: 43 }], net: 290 });
    expect(d.entryIds.length).toBe(2);   // у дочки книги в USD — проводки получателя нет
  });
});

describe('dividends fr', () => {
  it('Q04 PFNL + prélèvements sociaux 2025/2026, retenue non-résidents, 120 puis 106, écritures', async () => {
    const H = await hh('EUR');
    const sas = await ent(H, 'SAS Étoile', 'llc', 'FR', SIREN[0]); await books(H, sas.id, 'fr', 'EUR');
    const marie = await ent(H, 'Marie', 'individual', 'FR'); const john = await ent(H, 'John', 'individual', 'GB');
    const hfr = await ent(H, 'Holding FR', 'llc', 'FR', SIREN[1]); await books(H, hfr.id, 'fr', 'EUR'); const hus = await ent(H, 'US Inc', 'llc', 'US');
    for (const [o, p] of [[marie, '40'], [john, '10'], [hfr, '30'], [hus, '20']] as const) await own(H, o.id, sas.id, p, '2024-01-01');
    err(await H.c('POST', `/entities/${sas.id}/dividends`, { date: '2024-12-31', amount: 100, pieceRef: 'AG' }), 422, 'UNSUPPORTED_YEAR');
    const ip = await H.c('POST', `/entities/${sas.id}/dividends`, { date: '2025-06-30', amount: 100, pieceRef: 'AG' }); err(ip, 422, 'INSUFFICIENT_PROFIT'); expect(ip.body.error.available).toBe(0);
    await entry(H, sas.id, '2025-03-01', 'OD', [D('512', 1000000), C('106', 1000000)]);
    const a = ok(await H.c('POST', `/entities/${sas.id}/dividends`, { date: '2025-06-30', amount: 1000001, pieceRef: 'AG2025' }), 201);
    const ba = Object.fromEntries(a.recipients.map((r: any) => [r.entityId, r]));
    expect(ba[marie.id]).toEqual({ entityId: marie.id, percent: '40', gross: 400000, withholding: [{ kind: 'pfnl', rate: '12.8', amount: 51200 }, { kind: 'social', rate: '17.2', amount: 68800 }], net: 280000, basis: ['CGI art. 117 quater', 'CSS art. L136-8'] });
    expect(lines(await getEntry(H, sas.id, a.entryIds[0]))[0]).toEqual(D('106', 1000000));

    await entry(H, sas.id, '2026-01-15', 'OD', [D('512', 10000000), C('120', 6000000), C('106', 4000000)]);
    const d = ok(await H.c('POST', `/entities/${sas.id}/dividends`, { date: '2026-03-31', amount: 8000000, pieceRef: 'AG2026' }), 201);
    const ids = [marie.id, john.id, hfr.id, hus.id].sort();
    const ex: Record<string, any> = {
      [marie.id]: { entityId: marie.id, percent: '40', gross: 3200000, withholding: [{ kind: 'pfnl', rate: '12.8', amount: 409600 }, { kind: 'social', rate: '18.6', amount: 595200 }], net: 2195200, basis: ['CGI art. 117 quater', 'CSS art. L136-8'] },
      [john.id]: { entityId: john.id, percent: '10', gross: 800000, withholding: [{ kind: 'wht', rate: '12.8', amount: 102400 }], net: 697600, basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] },
      [hfr.id]: { entityId: hfr.id, percent: '30', gross: 2400000, withholding: [], net: 2400000, basis: ['CGI art. 119 bis 2'] },
      [hus.id]: { entityId: hus.id, percent: '20', gross: 1600000, withholding: [{ kind: 'wht', rate: '25', amount: 400000 }], net: 1200000, basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] } };
    expect(d.recipients).toEqual(ids.map(i => ex[i])); expect([d.totalGross, d.totalWithholding, d.totalNet]).toEqual([8000000, 1507200, 6492800]);
    const e1 = await getEntry(H, sas.id, d.entryIds[0]); expect([e1.journal, e1.label]).toEqual(['OD', 'Distribution de dividendes']);
    expect(lines(e1)).toEqual([D('120', 6000000), D('106', 2000000), ...ids.map(i => C('457', ex[i].gross, i)),
      ...ids.flatMap(i => ex[i].withholding.flatMap((w: any) => [D('457', w.amount, i), C('442', w.amount)]))]);
    const e2 = await getEntry(H, sas.id, d.entryIds[1]); expect([e2.journal, e2.label]).toEqual(['BQ', 'Paiement de dividendes']);
    expect(lines(e2)).toEqual([...ids.map(i => D('457', ex[i].net, i)), C('512', 6492800)]);
    const r = await getEntry(H, hfr.id, d.entryIds[2]); expect([r.label, r.pieceRef]).toEqual(['Dividendes reçus', 'AG2026']); expect(lines(r)).toEqual([D('512', 2400000), C('761', 2400000, sas.id)]);
    const cons = ok(await H.c('GET', `/entities/${sas.id}/income-statement?year=2026`)); expect(cons.revenue).toBe(0);
    expect(ok(await H.c('GET', `/entities/${hfr.id}/income-statement?year=2026`)).revenue).toBe(2400000);

    // счёт с субсчётом — не лист
    const sci = await ent(H, 'SCI Bis', 'llc', 'FR', SIREN[2]); await books(H, sci.id, 'fr', 'EUR'); await own(H, marie.id, sci.id, '100', '2025-01-01');
    await entry(H, sci.id, '2026-01-02', 'OD', [D('512', 500), C('120', 500)]); ok(await H.c('POST', `/entities/${sci.id}/chart`, { code: '4571', name: 'Dividendes' }), 201);
    const nl = await H.c('POST', `/entities/${sci.id}/dividends`, { date: '2026-02-01', amount: 100, pieceRef: 'X' }); err(nl, 422, 'ACCOUNT_NOT_LEAF'); expect(nl.body.error.account).toBe('457');
    expect(ok(await H.c('GET', `/entities/${sci.id}/entries`)).length).toBe(1);
  });
});

describe('fixed assets', () => {
  it('Q05 ru: с месяца после ввода, округление нарастающим итогом, нулевые периоды, повторный запуск, закрытый год', async () => {
    const H = await hh('RUB'); const o = await ent(H, 'ООО ОС', 'llc', 'RU'); await books(H, o.id, 'ru', 'RUB');
    const bads = [{ account: '02' }, { account: '51' }, { cost: 0 }, { usefulLifeMonths: 0 }, { usefulLifeMonths: 1201 }, { inServiceDate: '2026-02-30' }, { name: '' }];
    for (const b of bads) err(await H.c('POST', `/entities/${o.id}/fixed-assets`, { name: 'X', account: '01', cost: 10, inServiceDate: '2026-01-01', usefulLifeMonths: 3, ...b }), 400, 'VALIDATION');
    const f1 = ok(await H.c('POST', `/entities/${o.id}/fixed-assets`, { name: 'Офис', account: '01', cost: 1000, inServiceDate: '2026-01-20', usefulLifeMonths: 3 }), 201);
    expect(f1).toEqual({ id: f1.id, entityId: o.id, name: 'Офис', account: '01', cost: 1000, inServiceDate: '2026-01-20', usefulLifeMonths: 3 });
    const f2 = ok(await H.c('POST', `/entities/${o.id}/fixed-assets`, { name: 'Мебель', account: '01', cost: 7, inServiceDate: '2026-02-01', usefulLifeMonths: 12 }), 201);
    expect(ok(await H.c('GET', `/entities/${o.id}/fixed-assets/${f1.id}/schedule`))).toEqual([
      { period: '2026-02', date: '2026-02-28', amount: 333, cumulative: 333, netBookValue: 667, entryId: null },
      { period: '2026-03', date: '2026-03-31', amount: 334, cumulative: 667, netBookValue: 333, entryId: null },
      { period: '2026-04', date: '2026-04-30', amount: 333, cumulative: 1000, netBookValue: 0, entryId: null }]);
    const s2 = ok(await H.c('GET', `/entities/${o.id}/fixed-assets/${f2.id}/schedule`));
    expect(s2.map((x: any) => x.amount)).toEqual([1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1]); expect([s2[0].period, s2[11].period, s2[11].date]).toEqual(['2026-03', '2027-02', '2027-02-28']);
    const r1 = ok(await H.c('POST', `/entities/${o.id}/depreciation`, { through: '2026-03-31' }));
    expect(r1.entries.map((e: any) => [e.date, e.label, e.pieceRef, e.journal])).toEqual([['2026-02-28', 'Амортизация Офис 2026-02', 'AM202602', 'OD'], ['2026-03-31', 'Амортизация Офис 2026-03', 'AM202603', 'OD'], ['2026-03-31', 'Амортизация Мебель 2026-03', 'AM202603', 'OD']]);
    expect(lines(r1.entries[1])).toEqual([D('91.02', 334), C('02', 334)]);
    const r2 = ok(await H.c('POST', `/entities/${o.id}/depreciation`, { through: '2026-05-31' }));
    expect(r2.entries.map((e: any) => e.label)).toEqual(['Амортизация Офис 2026-04', 'Амортизация Мебель 2026-05']);
    const s2b = ok(await H.c('GET', `/entities/${o.id}/fixed-assets/${f2.id}/schedule`));
    expect(s2b.slice(0, 4).map((x: any) => x.entryId === null)).toEqual([false, true, false, true]); expect(s2b[2].entryId).toBe(r2.entries[1].id);
    expect(ok(await H.c('POST', `/entities/${o.id}/depreciation`, { through: '2026-05-31' })).entries).toEqual([]);
    expect(ok(await H.c('GET', `/entities/${o.id}/income-statement?year=2026`)).expenses).toBe(1002);
    expect(ok(await H.c('GET', `/entities/${o.id}/fixed-assets`)).map((x: any) => x.name)).toEqual(['Офис', 'Мебель']);
    err(await H.c('POST', `/entities/${o.id}/depreciation`, { through: '2026-6-30' }), 400, 'VALIDATION');
    ok(await H.c('POST', `/entities/${o.id}/close-year`, { year: 2026 }));
    const n = ok(await H.c('GET', `/entities/${o.id}/entries`)).length;
    err(await H.c('POST', `/entities/${o.id}/depreciation`, { through: '2027-01-31' }), 409, 'YEAR_CLOSED'); expect(ok(await H.c('GET', `/entities/${o.id}/entries`)).length).toBe(n);
  });

  it('Q06 fr: prorata temporis 30/360, один период, Dotation 6811/2813', async () => {
    const H = await hh('EUR'); const s = await ent(H, 'SCI Murs', 'llc', 'FR', SIREN[3]); await books(H, s.id, 'fr', 'EUR');
    err(await H.c('POST', `/entities/${s.id}/fixed-assets`, { name: 'Terrain', account: '211', cost: 10, inServiceDate: '2026-01-01', usefulLifeMonths: 12 }), 400, 'VALIDATION');
    const a = ok(await H.c('POST', `/entities/${s.id}/fixed-assets`, { name: 'Immeuble', account: '213', cost: 1000000, inServiceDate: '2026-04-15', usefulLifeMonths: 36 }), 201);
    const b = ok(await H.c('POST', `/entities/${s.id}/fixed-assets`, { name: 'Agencement', account: '213', cost: 5000, inServiceDate: '2026-01-31', usefulLifeMonths: 6 }), 201);
    expect(ok(await H.c('GET', `/entities/${s.id}/fixed-assets/${a.id}/schedule`)).map((x: any) => [x.period, x.date, x.amount, x.netBookValue])).toEqual([
      ['2026', '2026-12-31', 237037, 762963], ['2027', '2027-12-31', 333333, 429630], ['2028', '2028-12-31', 333334, 96296], ['2029', '2029-12-31', 96296, 0]]);
    expect(ok(await H.c('GET', `/entities/${s.id}/fixed-assets/${b.id}/schedule`)).map((x: any) => [x.period, x.amount])).toEqual([['2026', 5000]]);
    expect(ok(await H.c('POST', `/entities/${s.id}/depreciation`, { through: '2026-12-30' })).entries).toEqual([]);
    const r = ok(await H.c('POST', `/entities/${s.id}/depreciation`, { through: '2026-12-31' }));
    expect(r.entries.map((e: any) => [e.label, e.pieceRef])).toEqual([['Dotation Immeuble 2026', 'AM2026'], ['Dotation Agencement 2026', 'AM2026']]);
    expect(lines(r.entries[0])).toEqual([D('6811', 237037), C('2813', 237037)]);
    const c = ok(await H.c('POST', `/entities/${s.id}/close-year`, { year: 2026 }));
    expect(lines(c.entries[0])).toEqual([C('6811', 242037), D('129', 242037)]);
  });
});

describe('access and backup', () => {
  it('Q07 права, видимость юрлиц, резервная копия с ОС и дивидендами', async () => {
    const H = await hh('RUB'); const o = await ent(H, 'ООО Б', 'llc', 'RU'); await books(H, o.id, 'ru', 'RUB');
    const other = await ent(H, 'ООО Скрытое', 'llc', 'RU'); await books(H, other.id, 'ru', 'RUB');
    const p = await ent(H, 'Владелец', 'individual', 'RU'); await own(H, p.id, o.id, '100', '2025-01-01');
    await entry(H, o.id, '2026-01-01', 'OD', [D('51', 10000), C('84', 10000)]);
    const vw = await member(H, 'viewer'); const ed = await member(H, 'editor');
    err(await req(vw.token, 'POST', `${H.H}/entities/${o.id}/fixed-assets`, { name: 'A', account: '01', cost: 12, inServiceDate: '2026-01-15', usefulLifeMonths: 12 }), 403, 'FORBIDDEN');
    const fa = ok(await req(ed.token, 'POST', `${H.H}/entities/${o.id}/fixed-assets`, { name: 'A', account: '01', cost: 12, inServiceDate: '2026-01-15', usefulLifeMonths: 12 }), 201);
    err(await req(vw.token, 'POST', `${H.H}/entities/${o.id}/depreciation`, { through: '2026-03-31' }), 403, 'FORBIDDEN');
    expect(ok(await req(ed.token, 'POST', `${H.H}/entities/${o.id}/depreciation`, { through: '2026-03-31' })).entries.length).toBe(2);
    const dv = ok(await H.c('POST', `/entities/${o.id}/dividends`, { date: '2026-04-01', amount: 5000, pieceRef: 'D1' }), 201);
    expect(ok(await req(vw.token, 'GET', `${H.H}/entities/${o.id}/dividends`)).map((x: any) => x.id)).toEqual([dv.id]);
    ok(await H.c('PUT', `/members/${ed.id}/access`, { accounts: 'all', entities: [o.id] }));
    err(await req(ed.token, 'GET', `${H.H}/entities/${other.id}/fixed-assets`), 404, 'NOT_FOUND');
    err(await req(ed.token, 'POST', `${H.H}/entities/${other.id}/depreciation`, { through: '2026-03-31' }), 404, 'NOT_FOUND');
    ok(await req(ed.token, 'GET', `${H.H}/entities/${o.id}/fixed-assets/${fa.id}/schedule`));

    const bk = ok(await H.c('GET', '/backup')); expect(Array.isArray(bk.fixedAssets) && Array.isArray(bk.dividends)).toBe(true);
    const u2 = await member(H, 'viewer'); const r = ok(await req(u2.token, 'POST', '/api/households/restore', bk), 201);
    const c2 = (m: string, path: string, body?: unknown) => req(u2.token, m, `/api/households/${r.id}${path}`, body);
    const ents = ok(await c2('GET', '/entities')); const o2 = ents.find((e: any) => e.name === 'ООО Б'); const p2 = ents.find((e: any) => e.name === 'Владелец');
    expect(p2.residence).toBe('RU');
    const fa2 = ok(await c2('GET', `/entities/${o2.id}/fixed-assets`)); expect(fa2.map((x: any) => [x.name, x.cost, x.inServiceDate])).toEqual([['A', 12, '2026-01-15']]); expect(fa2[0].id).not.toBe(fa.id);
    const sch = ok(await c2('GET', `/entities/${o2.id}/fixed-assets/${fa2[0].id}/schedule`)); const en2 = ok(await c2('GET', `/entities/${o2.id}/entries`));
    expect(sch.slice(0, 3).map((x: any) => x.entryId === null)).toEqual([false, false, true]); expect(en2.map((e: any) => e.id)).toContain(sch[0].entryId);
    expect(ok(await c2('POST', `/entities/${o2.id}/depreciation`, { through: '2026-03-31' })).entries).toEqual([]);
    const dv2 = ok(await c2('GET', `/entities/${o2.id}/dividends`)); expect(dv2.length).toBe(1);
    expect(dv2[0]).toMatchObject({ entityId: o2.id, amount: 5000, totalGross: 5000, recipients: [{ entityId: p2.id, gross: 5000 }] }); expect(dv2[0].entryIds.every((i: string) => en2.some((e: any) => e.id === i))).toBe(true);
  });
});

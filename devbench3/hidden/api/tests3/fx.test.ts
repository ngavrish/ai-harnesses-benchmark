// CHANGE2.md (фаза 3): валютные субсчета, проводки в валюте, FEC, переоценка ru/fr, консолидация в валюте представления, долевой метод, доступ, резервные копии.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, req, member } from '../tests/h';

const SIREN = ['100055433', '100118785', '100174218', '100245489'];
const D = (account: string, debit: number, partnerId: string | null = null) => ({ account, debit, credit: 0, partnerId });
const C = (account: string, credit: number, partnerId: string | null = null) => ({ account, debit: 0, credit, partnerId });
const fx = (l: any) => ({ account: l.account, debit: l.debit, credit: l.credit, currency: l.currency, currencyAmount: l.currencyAmount });
const ent = async (H: any, name: string, type = 'llc', residence: string | null = null, taxId?: string) => ok(await H.c('POST', '/entities', { name, type, residence, ...(taxId ? { taxId } : {}) }), 201);
const books = async (H: any, id: string, framework: string, currency: string) => ok(await H.c('PUT', `/entities/${id}/books`, { framework, currency }));
const own = async (H: any, ownerId: string, ownedId: string, percent: string, from = '2025-01-01') => ok(await H.c('POST', '/ownerships', { ownerId, ownedId, percent, from }), 201);
const sub = async (H: any, eid: string, code: string, currency?: string) => ok(await H.c('POST', `/entities/${eid}/chart`, { code, name: `Sub ${code}`, ...(currency ? { currency } : {}) }), 201);
const post = (H: any, eid: string, date: string, journal: string, lines: any[], pieceRef = 'P1') => H.c('POST', `/entities/${eid}/entries`, { date, journal, label: 'x', pieceRef, lines });
const entry = async (H: any, eid: string, date: string, journal: string, lines: any[]) => ok(await post(H, eid, date, journal, lines), 201);
const rate = async (H: any, cur: string, date: string, r: string) => ok(await H.c('PUT', `/rates/${cur}/${date}`, { rate: r }));
const entries = async (H: any, eid: string) => ok(await H.c('GET', `/entities/${eid}/entries`));
const byId = async (H: any, eid: string, id: string) => (await entries(H, eid)).find((e: any) => e.id === id);
const reval = (H: any, eid: string, date: string) => H.c('POST', `/entities/${eid}/fx-revaluation`, { date });

describe('currency subaccounts', () => {
  it('X01 валютные субсчета: правила, поле currency, новые счета fr', async () => {
    const H = await hh('EUR');
    const f = await ent(H, 'SAS A', 'llc', 'FR', SIREN[0]); await books(H, f.id, 'fr', 'EUR');
    expect(await sub(H, f.id, '5124', 'USD')).toEqual({ code: '5124', name: 'Sub 5124', custom: true, currency: 'USD' });
    await sub(H, f.id, '41101', 'GBP'); await sub(H, f.id, '16401', 'CHF'); await sub(H, f.id, '40101', 'CNY'); await sub(H, f.id, '4551', 'USD');
    for (const [code, cur] of [['5125', 'EUR'], ['6061', 'USD'], ['7061', 'USD'], ['5126', 'usd'], ['5127', 'US'], ['2131', 'USD'], ['5128', 7]])
      err(await H.c('POST', `/entities/${f.id}/chart`, { code, name: 'Bad', currency: cur }), 400, 'VALIDATION');
    const ch = ok(await H.c('GET', `/entities/${f.id}/chart`));
    expect(ch.find((c: any) => c.code === '5124')).toEqual({ code: '5124', name: 'Sub 5124', custom: true, currency: 'USD' });
    expect(ch.find((c: any) => c.code === '512')).toEqual({ code: '512', name: 'Banques', custom: false });
    expect(ch.find((c: any) => c.code === '4551')).toMatchObject({ currency: 'USD' });
    const codes = ch.map((c: any) => c.code); for (const c of ['1515', '476', '477', '666', '6865', '766']) expect(codes).toContain(c);
    expect(codes).toEqual([...codes].sort());
    expect(ch.find((c: any) => c.code === '476')).toEqual({ code: '476', name: 'Différence de conversion - Actif', custom: false });
    const r = await ent(H, 'ООО Р', 'llc', 'RU'); await books(H, r.id, 'ru', 'RUB');
    for (const [code, cur] of [['52.01', 'USD'], ['60.01', 'CNY'], ['62.01', 'EUR'], ['66.01', 'USD'], ['67.01', 'USD'], ['76.01', 'GBP'], ['58.01', 'USD']]) expect((await sub(H, r.id, code, cur)).currency).toBe(cur);
    for (const [code, cur] of [['51.01', 'USD'], ['50.01', 'USD'], ['52.02', 'RUB'], ['90.01.01', 'USD']]) err(await H.c('POST', `/entities/${r.id}/chart`, { code, name: 'Bad', currency: cur }), 400, 'VALIDATION');
    expect(await sub(H, r.id, '51.02')).toEqual({ code: '51.02', name: 'Sub 51.02', custom: true });
    expect(ok(await H.c('POST', `/entities/${r.id}/chart`, { code: '51.03', name: 'Null', currency: null }), 201)).toEqual({ code: '51.03', name: 'Null', custom: true });
  });
});

describe('entries in currency', () => {
  it('X02 пересчёт по кросс-курсу, округление, порядок ошибок, сторно без пересчёта', async () => {
    const H = await hh('EUR');
    await rate(H, 'USD', '2026-03-01', '0.92'); await rate(H, 'RUB', '2026-03-01', '0.0105'); await rate(H, 'USD', '2026-03-10', '0.925'); await rate(H, 'RUB', '2026-03-10', '0.0101');
    const r = await ent(H, 'ООО Р', 'llc', 'RU'); await books(H, r.id, 'ru', 'RUB'); await sub(H, r.id, '52.01', 'USD'); await sub(H, r.id, '60.01', 'CNY');
    // 1000 USD × (0.92 / 0.0105) = 87 619,047… ₽ → 8 761 905 коп.
    err(await post(H, r.id, '2026-03-05', 'BQ', [D('52.01', 100000), C('51', 8761900)]), 422, 'UNBALANCED');
    expect((await post(H, r.id, '2026-03-05', 'BQ', [D('52.01', 100000), C('51', 8761900)])).body.error.difference).toBe(5);
    const e1 = await entry(H, r.id, '2026-03-05', 'BQ', [D('52.01', 100000), C('51', 8761905)]);
    expect(e1.lines.map(fx)).toEqual([{ account: '52.01', debit: 8761905, credit: 0, currency: 'USD', currencyAmount: 100000 }, { account: '51', debit: 0, credit: 8761905, currency: 'RUB', currencyAmount: 8761905 }]);
    const m1 = await post(H, r.id, '2026-02-28', 'BQ', [D('52.01', 100000), C('51', 8761905)]); err(m1, 422, 'RATE_MISSING'); expect(m1.body.error).toMatchObject({ currency: 'USD', date: '2026-02-28' });
    const m2 = await post(H, r.id, '2026-03-05', 'AC', [D('41', 100), C('60.01', 100)]); err(m2, 422, 'RATE_MISSING'); expect(m2.body.error).toMatchObject({ currency: 'CNY', date: '2026-03-05' });
    err(await post(H, r.id, '2026-02-28', 'BQ', [D('52.01', 100000), C('51', -1)]), 400, 'VALIDATION');
    // сторно — без пересчёта по новому курсу
    const rv = ok(await H.c('POST', `/entities/${r.id}/entries/${e1.id}/reverse`, { date: '2026-03-20' }), 201);
    expect(rv.lines.map(fx)).toEqual([{ account: '52.01', debit: 0, credit: 8761905, currency: 'USD', currencyAmount: 100000 }, { account: '51', debit: 8761905, credit: 0, currency: 'RUB', currencyAmount: 8761905 }]);
    expect(ok(await H.c('GET', `/entities/${r.id}/trial-balance?from=2026-01-01&to=2026-12-31`)).rows.map((x: any) => [x.code, x.debit, x.credit])).toEqual([['51', 8761905, 8761905], ['52.01', 8761905, 8761905]]);
    // fr: половина — вверх, ноль после пересчёта — VALIDATION
    const f = await ent(H, 'SAS F', 'llc', 'FR', SIREN[1]); await books(H, f.id, 'fr', 'EUR'); await sub(H, f.id, '5124', 'USD'); await sub(H, f.id, '5125', 'RUB');
    const e2 = await entry(H, f.id, '2026-03-11', 'BQ', [D('5124', 20), C('706', 19)]); expect(e2.lines[0]).toMatchObject({ debit: 19, currency: 'USD', currencyAmount: 20 });
    err(await post(H, f.id, '2026-03-02', 'BQ', [D('5125', 47), C('706', 1)]), 400, 'VALIDATION');
    const e3 = await entry(H, f.id, '2026-03-02', 'BQ', [D('5125', 48), C('706', 1)]); expect(fx(e3.lines[0])).toEqual({ account: '5125', debit: 1, credit: 0, currency: 'RUB', currencyAmount: 48 });
  });

  it('X03 валютные остатки и FEC (Montantdevise/Idevise)', async () => {
    const H = await hh('EUR');
    await rate(H, 'USD', '2025-01-01', '0.9'); await rate(H, 'USD', '2025-06-01', '0.95');
    const f = await ent(H, 'SAS FEC', 'llc', 'FR', SIREN[2]); await books(H, f.id, 'fr', 'EUR'); await sub(H, f.id, '5124', 'USD'); await sub(H, f.id, '41101', 'USD');
    await entry(H, f.id, '2025-02-01', 'VE', [D('41101', 200000), C('706', 180000)]);
    await entry(H, f.id, '2025-07-01', 'BQ', [D('5124', 150000), C('41101', 150000)]);
    expect(ok(await H.c('GET', `/entities/${f.id}/currency-balances?date=2025-12-31`))).toEqual([
      { account: '41101', currency: 'USD', currencyBalance: 50000, bookBalance: 37500 }, { account: '5124', currency: 'USD', currencyBalance: 150000, bookBalance: 142500 }]);
    expect(ok(await H.c('GET', `/entities/${f.id}/currency-balances?date=2025-03-01`))).toEqual([{ account: '41101', currency: 'USD', currencyBalance: 200000, bookBalance: 180000 }]);
    expect(ok(await H.c('GET', `/entities/${f.id}/currency-balances?date=2025-01-31`))).toEqual([]);
    err(await H.c('GET', `/entities/${f.id}/currency-balances`), 400, 'VALIDATION');
    ok(await H.c('POST', `/entities/${f.id}/close-year`, { year: 2025 }));
    const r = await fetch(`${process.env.BASE || 'http://127.0.0.1:8080'}${H.H}/entities/${f.id}/fec?year=2025`, { headers: { Authorization: `Bearer ${H.u.token}` } });
    expect(r.status).toBe(200); const rows = (await r.text()).split('\r\n').filter(Boolean).slice(1).map(x => x.split('|'));
    expect(rows.map(x => [x[4], x[11], x[12], x[16], x[17]])).toEqual([
      ['41101', '1800,00', '0,00', '2000,00', 'USD'], ['706', '0,00', '1800,00', '', ''],
      ['5124', '1425,00', '0,00', '1500,00', 'USD'], ['41101', '0,00', '1425,00', '1500,00', 'USD'],
      ['706', '1800,00', '0,00', '', ''], ['120', '0,00', '1800,00', '', '']]);
  });
});

describe('revaluation', () => {
  it('X04 ru: курсовые разницы на 91.01/91.02, повтор без проводок, ошибки, права', async () => {
    const H = await hh('RUB');
    await rate(H, 'USD', '2026-01-10', '90'); await rate(H, 'USD', '2026-06-30', '80.5'); await rate(H, 'USD', '2026-12-31', '78.6543');
    const r = await ent(H, 'ООО В', 'llc', 'RU'); await books(H, r.id, 'ru', 'RUB');
    await sub(H, r.id, '52.01', 'USD'); await sub(H, r.id, '60.01', 'USD'); await sub(H, r.id, '62.01', 'USD');
    await entry(H, r.id, '2026-01-15', 'OD', [D('52.01', 1000000), C('80', 90000000)]);
    await entry(H, r.id, '2026-02-01', 'AC', [D('41', 27000000), C('60.01', 300000)]);
    const vw = await member(H, 'viewer'); err(await req(vw.token, 'POST', `${H.H}/entities/${r.id}/fx-revaluation`, { date: '2026-06-30' }), 403, 'FORBIDDEN');
    err(await reval(H, r.id, '2026-06-31'), 400, 'VALIDATION');
    const a = ok(await reval(H, r.id, '2026-06-30'));
    expect(a.accounts).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 1000000, bookBalance: 90000000, revalued: 80500000, difference: -9500000 },
      { account: '60.01', currency: 'USD', currencyBalance: -300000, bookBalance: -27000000, revalued: -24150000, difference: 2850000 }]);
    expect(a.entryIds.length).toBe(1); const e = await byId(H, r.id, a.entryIds[0]);
    expect([e.journal, e.date, e.label, e.pieceRef]).toEqual(['OD', '2026-06-30', 'Переоценка валютных статей', 'FX20260630']);
    expect(e.lines.map(fx)).toEqual([
      { account: '91.02', debit: 9500000, credit: 0, currency: 'RUB', currencyAmount: 9500000 }, { account: '52.01', debit: 0, credit: 9500000, currency: 'USD', currencyAmount: 0 },
      { account: '60.01', debit: 2850000, credit: 0, currency: 'USD', currencyAmount: 0 }, { account: '91.01', debit: 0, credit: 2850000, currency: 'RUB', currencyAmount: 2850000 }]);
    const again = ok(await reval(H, r.id, '2026-06-30')); expect(again.entryIds).toEqual([]); expect(again.accounts.map((x: any) => x.difference)).toEqual([0, 0]);
    await entry(H, r.id, '2026-08-01', 'BQ', [D('60.01', 300000), C('52.01', 300000)]);
    const e5 = await entry(H, r.id, '2026-09-01', 'VE', [D('62.01', 333), C('90.01', 26807)]); expect(e5.lines[0].debit).toBe(26807);
    const b = ok(await reval(H, r.id, '2026-12-31'));
    expect(b.accounts.map((x: any) => [x.account, x.currencyBalance, x.bookBalance, x.revalued, x.difference])).toEqual([
      ['52.01', 700000, 56350000, 55058010, -1291990], ['60.01', 0, 0, 0, 0], ['62.01', 333, 26807, 26192, -615]]);
    expect((await byId(H, r.id, b.entryIds[0])).lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['91.02', 1291990, 0], ['52.01', 0, 1291990], ['91.02', 615, 0], ['62.01', 0, 615]]);
    expect(ok(await H.c('GET', `/entities/${r.id}/currency-balances?date=2026-12-31`)).map((x: any) => [x.account, x.currencyBalance, x.bookBalance])).toEqual([['52.01', 700000, 55058010], ['60.01', 0, 0], ['62.01', 333, 26192]]);
    expect(ok(await H.c('GET', `/entities/${r.id}/income-statement?year=2026`))).toEqual({ year: 2026, revenue: 26807 + 2850000, expenses: 9500000 + 1291990 + 615, result: 26807 + 2850000 - 9500000 - 1291990 - 615 });
    ok(await H.c('POST', `/entities/${r.id}/close-year`, { year: 2026 }));
    expect(ok(await reval(H, r.id, '2026-12-31')).entryIds).toEqual([]);
    await rate(H, 'USD', '2026-12-31', '79'); const n = (await entries(H, r.id)).length;
    err(await reval(H, r.id, '2026-12-31'), 409, 'YEAR_CLOSED'); expect((await entries(H, r.id)).length).toBe(n);
    // RATE_MISSING по порядку счетов; ничего не создаётся
    await rate(H, 'GBP', '2026-03-01', '110');
    const r2 = await ent(H, 'ООО Г', 'llc', 'RU'); await books(H, r2.id, 'ru', 'RUB'); await sub(H, r2.id, '52.01', 'USD'); await sub(H, r2.id, '52.02', 'GBP');
    await entry(H, r2.id, '2026-03-02', 'BQ', [D('52.02', 100), C('51', 11000)]); await entry(H, r2.id, '2026-03-02', 'BQ', [D('52.01', 100), C('51', 9000)]);
    expect((await H.c('DELETE', '/rates/GBP/2026-03-01')).status).toBe(204);
    const m = await reval(H, r2.id, '2026-12-31'); err(m, 422, 'RATE_MISSING'); expect(m.body.error).toMatchObject({ currency: 'GBP', date: '2026-12-31' });
    expect((await entries(H, r2.id)).length).toBe(2);
  });

  it('X05 fr: 512 → 666/766, créances/dettes → 476/477, provision 6865/1515, extourne au 1er janvier', async () => {
    const H = await hh('EUR');
    await rate(H, 'USD', '2026-01-01', '0.9'); await rate(H, 'USD', '2026-12-31', '0.95'); await rate(H, 'GBP', '2026-01-01', '1.15'); await rate(H, 'GBP', '2026-12-31', '1.2');
    const f = await ent(H, 'SAS X', 'llc', 'FR', SIREN[3]); await books(H, f.id, 'fr', 'EUR');
    await sub(H, f.id, '5124', 'USD'); await sub(H, f.id, '41101', 'USD'); await sub(H, f.id, '40101', 'GBP'); await sub(H, f.id, '16401', 'USD');
    await entry(H, f.id, '2026-02-01', 'VE', [D('41101', 100000), C('706', 90000)]);
    await entry(H, f.id, '2026-03-01', 'AC', [D('606', 57500), C('40101', 50000)]);
    await entry(H, f.id, '2026-04-01', 'BQ', [D('5124', 200000), C('16401', 200000)]);
    err(await reval(H, f.id, '2026-06-30'), 422, 'NOT_YEAR_END');
    const a = ok(await reval(H, f.id, '2026-12-31'));
    expect(a.accounts.map((x: any) => [x.account, x.currencyBalance, x.bookBalance, x.revalued, x.difference])).toEqual([
      ['16401', -200000, -180000, -190000, -10000], ['40101', -50000, -57500, -60000, -2500], ['41101', 100000, 90000, 95000, 5000], ['5124', 200000, 180000, 190000, 10000]]);
    expect(a.entryIds.length).toBe(2);
    const e1 = await byId(H, f.id, a.entryIds[0]); const e2 = await byId(H, f.id, a.entryIds[1]);
    expect([e1.journal, e1.date, e1.label, e1.pieceRef, e1.reversalOf]).toEqual(['OD', '2026-12-31', 'Écarts de conversion', 'FX20261231', null]);
    expect(e1.lines.map(fx)).toEqual([
      { account: '476', debit: 10000, credit: 0, currency: 'EUR', currencyAmount: 10000 }, { account: '16401', debit: 0, credit: 10000, currency: 'USD', currencyAmount: 0 },
      { account: '476', debit: 2500, credit: 0, currency: 'EUR', currencyAmount: 2500 }, { account: '40101', debit: 0, credit: 2500, currency: 'GBP', currencyAmount: 0 },
      { account: '41101', debit: 5000, credit: 0, currency: 'USD', currencyAmount: 0 }, { account: '477', debit: 0, credit: 5000, currency: 'EUR', currencyAmount: 5000 },
      { account: '5124', debit: 10000, credit: 0, currency: 'USD', currencyAmount: 0 }, { account: '766', debit: 0, credit: 10000, currency: 'EUR', currencyAmount: 10000 },
      { account: '6865', debit: 12500, credit: 0, currency: 'EUR', currencyAmount: 12500 }, { account: '1515', debit: 0, credit: 12500, currency: 'EUR', currencyAmount: 12500 }]);
    expect([e2.journal, e2.date, e2.label, e2.pieceRef, e2.reversalOf, e2.number]).toEqual(['OD', '2027-01-01', 'Extourne écarts de conversion', 'FX20261231', null, 1]);
    expect(e2.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['476', 0, 10000], ['16401', 10000, 0], ['476', 0, 2500], ['40101', 2500, 0], ['41101', 0, 5000], ['477', 5000, 0]]);
    expect(ok(await reval(H, f.id, '2026-12-31')).entryIds).toEqual([]);
    expect(ok(await H.c('GET', `/entities/${f.id}/income-statement?year=2026`))).toEqual({ year: 2026, revenue: 100000, expenses: 70000, result: 30000 });
    expect(ok(await H.c('GET', `/entities/${f.id}/currency-balances?date=2027-01-01`)).map((x: any) => [x.account, x.bookBalance])).toEqual([['16401', -180000], ['40101', -57500], ['41101', 90000], ['5124', 190000]]);
    // счёт не лист — ничего не создаётся
    const g = ok(await H.c('POST', '/entities', { name: 'SAS Y', type: 'llc', residence: 'FR', taxId: SIREN[0] }), 201); await books(H, g.id, 'fr', 'EUR');
    await sub(H, g.id, '40101', 'USD'); await entry(H, g.id, '2026-05-01', 'AC', [D('606', 900), C('40101', 1000)]); await sub(H, g.id, '4761');
    const nl = await reval(H, g.id, '2026-12-31'); err(nl, 422, 'ACCOUNT_NOT_LEAF'); expect(nl.body.error.account).toBe('476'); expect((await entries(H, g.id)).length).toBe(1);
  });
});

describe('consolidation v2', () => {
  it('X06 пересчёт в валюту представления, курсовая разница, элиминация, меньшинство', async () => {
    const H = await hh('EUR');
    await rate(H, 'RUB', '2026-01-01', '0.01'); await rate(H, 'RUB', '2026-06-30', '0.0125'); await rate(H, 'RUB', '2026-12-31', '0.011');
    await rate(H, 'USD', '2026-01-01', '0.9'); await rate(H, 'USD', '2026-12-31', '0.96');
    const p = await ent(H, 'Холдинг', 'llc', 'RU'); await books(H, p.id, 'ru', 'RUB');
    const s = await ent(H, 'US Sub', 'llc', 'US'); await books(H, s.id, 'ru', 'USD'); await own(H, p.id, s.id, '80');
    await entry(H, p.id, '2026-01-05', 'OD', [D('51', 20000000), C('80', 20000000)]);
    await entry(H, p.id, '2026-01-10', 'BQ', [D('58', 9000000, s.id), C('51', 9000000)]);
    await entry(H, p.id, '2026-03-01', 'VE', [D('62', 1000000), C('90.01', 1000000)]);
    await entry(H, s.id, '2026-01-10', 'OD', [D('51', 100000), C('80', 100000, p.id)]);
    await entry(H, s.id, '2026-06-30', 'VE', [D('62', 50000), C('90.01', 50000)]);
    await entry(H, s.id, '2026-06-30', 'OD', [D('90.02', 20000), C('60', 20000)]);
    const c = ok(await H.c('GET', `/consolidation?parentId=${p.id}&year=2026`));
    expect(c).toMatchObject({ parentId: p.id, year: 2026, currency: 'RUB', perimeter: [{ entityId: p.id, interest: '100.000000' }, { entityId: s.id, interest: '80.000000' }] });
    expect(c.accounts).toEqual([{ code: '51', balance: 19727273 }, { code: '60', balance: -1745455 }, { code: '62', balance: 5363636 }, { code: '80', balance: -20000000 }, { code: '90.01', balance: -4600000 }, { code: '90.02', balance: 1440000 }]);
    expect(c.intercompany).toEqual([]); expect(c.translation).toEqual([{ entityId: s.id, amount: 185454 }]); expect(c.totalTranslation).toBe(185454);
    expect(c.minorityInterests).toEqual([{ entityId: s.id, amount: 37091 }]); expect(c.associates).toEqual([]); expect(c.totalAssociates).toBe(0);
    const e = ok(await H.c('GET', `/consolidation?parentId=${p.id}&year=2026&currency=EUR`));
    expect(e.currency).toBe('EUR');
    expect(e.accounts).toEqual([{ code: '51', balance: 217000 }, { code: '60', balance: -19200 }, { code: '62', balance: 59000 }, { code: '80', balance: -200000 }, { code: '90.01', balance: -55000 }, { code: '90.02', balance: 18000 }]);
    const [a, b] = [p.id, s.id].sort(); expect(e.intercompany).toEqual([{ a, b, difference: 9000 }]);
    expect(e.translation).toEqual([{ entityId: p.id, amount: 21000 }, { entityId: s.id, amount: 7800 }]); expect(e.totalTranslation).toBe(28800);
    expect(e.minorityInterests).toEqual([{ entityId: s.id, amount: 1560 }]); expect(e.totalMinority).toBe(1560);
    const m = await H.c('GET', `/consolidation?parentId=${p.id}&year=2026&currency=GBP`); err(m, 422, 'RATE_MISSING'); expect(m.body.error).toMatchObject({ currency: 'GBP', date: '2026-01-05' });
    err(await H.c('GET', `/consolidation?parentId=${p.id}&year=2026&currency=gbp`), 400, 'VALIDATION');
    const fr = await ent(H, 'SAS', 'llc', 'FR', SIREN[0]); await books(H, fr.id, 'fr', 'EUR'); await own(H, p.id, fr.id, '51');
    const mm = await H.c('GET', `/consolidation?parentId=${p.id}&year=2026`); err(mm, 422, 'CONSOLIDATION_MISMATCH'); expect(mm.body.error.entityId).toBe(fr.id);
  });

  it('X07 долевой метод: ассоциированные ≥ 20 % по всем путям, капитал по framework и курсу', async () => {
    const H = await hh('EUR'); await rate(H, 'RUB', '2026-12-31', '0.0107');
    const p = await ent(H, 'Parent', 'llc', 'FR', SIREN[0]); await books(H, p.id, 'fr', 'EUR');
    const s = await ent(H, 'Sub', 'llc', 'FR', SIREN[1]); await books(H, s.id, 'fr', 'EUR'); await own(H, p.id, s.id, '60');
    const a1 = await ent(H, 'Assoc', 'llc', 'FR', SIREN[2]); await books(H, a1.id, 'fr', 'EUR'); await own(H, p.id, a1.id, '30');
    const a3 = await ent(H, 'Assoc3', 'llc', 'FR', SIREN[3]); await books(H, a3.id, 'fr', 'EUR'); await own(H, s.id, a3.id, '40');
    const a4 = await ent(H, 'Assoc RU', 'llc', 'RU'); await books(H, a4.id, 'ru', 'RUB'); await own(H, p.id, a4.id, '25');
    const a6 = await ent(H, 'Edge 20', 'llc', 'RU'); await books(H, a6.id, 'ru', 'RUB'); await own(H, p.id, a6.id, '20');
    const a2 = await ent(H, 'Small', 'llc', 'RU'); await books(H, a2.id, 'ru', 'RUB'); await own(H, p.id, a2.id, '15');
    const nb = await ent(H, 'No books', 'llc', 'RU'); await own(H, p.id, nb.id, '30');
    await entry(H, s.id, '2026-01-02', 'OD', [D('512', 100), C('101', 100)]);
    await entry(H, a1.id, '2026-02-01', 'OD', [D('512', 500000), C('101', 500000)]); await entry(H, a1.id, '2026-05-01', 'VE', [D('411', 120000), C('706', 120000)]);
    ok(await H.c('POST', `/entities/${a1.id}/close-year`, { year: 2026 }));
    await entry(H, a3.id, '2026-03-01', 'OD', [D('512', 333333), C('101', 333333)]);
    await entry(H, a4.id, '2026-04-01', 'OD', [D('51', 10000000), C('80', 10000000)]); await entry(H, a4.id, '2026-06-01', 'OD', [D('51', 50000), C('91.01', 50000)]);
    await entry(H, a6.id, '2026-04-01', 'OD', [D('51', 1000), C('80', 1000)]); await entry(H, a2.id, '2026-04-01', 'OD', [D('51', 1000), C('80', 1000)]);
    const c = ok(await H.c('GET', `/consolidation?parentId=${p.id}&year=2026`));
    expect(c.perimeter.map((x: any) => x.entityId)).toEqual([p.id, s.id]);
    const exp: Record<string, any> = { [a1.id]: { entityId: a1.id, interest: '30.000000', equity: 620000, share: 186000 }, [a3.id]: { entityId: a3.id, interest: '24.000000', equity: 333333, share: 80000 },
      [a4.id]: { entityId: a4.id, interest: '25.000000', equity: 107000, share: 26750 }, [a6.id]: { entityId: a6.id, interest: '20.000000', equity: 11, share: 2 } };
    expect(c.associates).toEqual(Object.keys(exp).sort().map(k => exp[k])); expect(c.totalAssociates).toBe(292752);
    expect(c.minorityInterests).toEqual([{ entityId: s.id, amount: 40 }]); expect(c.translation).toEqual([]);
  });
});

describe('access and backup', () => {
  it('X08 права, видимость, резервная копия с валютными субсчетами и строками', async () => {
    const H = await hh('RUB'); await rate(H, 'USD', '2026-01-01', '90');
    const o = await ent(H, 'ООО Б', 'llc', 'RU'); await books(H, o.id, 'ru', 'RUB'); await sub(H, o.id, '52.01', 'USD');
    const other = await ent(H, 'ООО Скрытое', 'llc', 'RU'); await books(H, other.id, 'ru', 'RUB');
    await entry(H, o.id, '2026-01-05', 'BQ', [D('52.01', 1000), C('51', 90000)]);
    const vw = await member(H, 'viewer'); const ed = await member(H, 'editor');
    expect(ok(await req(vw.token, 'GET', `${H.H}/entities/${o.id}/currency-balances?date=2026-12-31`))).toEqual([{ account: '52.01', currency: 'USD', currencyBalance: 1000, bookBalance: 90000 }]);
    err(await req(vw.token, 'POST', `${H.H}/entities/${o.id}/fx-revaluation`, { date: '2026-12-31' }), 403, 'FORBIDDEN');
    expect(ok(await req(ed.token, 'POST', `${H.H}/entities/${o.id}/fx-revaluation`, { date: '2026-12-31' })).entryIds).toEqual([]);
    ok(await H.c('PUT', `/members/${ed.id}/access`, { accounts: 'all', entities: [o.id] }));
    err(await req(ed.token, 'GET', `${H.H}/entities/${other.id}/currency-balances?date=2026-12-31`), 404, 'NOT_FOUND');
    err(await req(ed.token, 'POST', `${H.H}/entities/${other.id}/fx-revaluation`, { date: '2026-12-31' }), 404, 'NOT_FOUND');
    const bk = ok(await H.c('GET', '/backup'));
    const u2 = await member(H, 'viewer'); const r = ok(await req(u2.token, 'POST', '/api/households/restore', bk), 201);
    const c2 = (m: string, path: string, body?: unknown) => req(u2.token, m, `/api/households/${r.id}${path}`, body);
    const o2 = ok(await c2('GET', '/entities')).find((e: any) => e.name === 'ООО Б');
    expect(ok(await c2('GET', `/entities/${o2.id}/chart`)).find((x: any) => x.code === '52.01')).toEqual({ code: '52.01', name: 'Sub 52.01', custom: true, currency: 'USD' });
    expect(ok(await c2('GET', `/entities/${o2.id}/entries`))[0].lines.map(fx)).toEqual([{ account: '52.01', debit: 90000, credit: 0, currency: 'USD', currencyAmount: 1000 }, { account: '51', debit: 0, credit: 90000, currency: 'RUB', currencyAmount: 90000 }]);
    await rate(H, 'USD', '2026-12-31', '91');
    expect(ok(await c2('GET', `/entities/${o2.id}/currency-balances?date=2026-12-31`))).toEqual([{ account: '52.01', currency: 'USD', currencyBalance: 1000, bookBalance: 90000 }]);
  });
});

// CHANGE3.md (фаза 4): аренда у арендатора по ФСБУ 25/2018 — договор, график, проведение, модификация, валюта, доступ, резервные копии.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, req } from '../tests/h';
import { pv, schedule, dplus, R, fr } from './model';

const ent = async (H: any, name: string, type = 'llc', residence: string | null = 'RU', taxId?: string) => ok(await H.c('POST', '/entities', { name, type, residence, ...(taxId ? { taxId } : {}) }), 201);
const books = async (H: any, id: string, framework = 'ru', currency = 'RUB') => ok(await H.c('PUT', `/entities/${id}/books`, { framework, currency }));
const sub = async (H: any, eid: string, code: string, currency?: string) => ok(await H.c('POST', `/entities/${eid}/chart`, { code, name: `Sub ${code}`, ...(currency ? { currency } : {}) }), 201);
const rate = async (H: any, cur: string, date: string, r: string) => ok(await H.c('PUT', `/rates/${cur}/${date}`, { rate: r }));
const entries = async (H: any, eid: string) => ok(await H.c('GET', `/entities/${eid}/entries`));
const L = (H: any, eid: string, d: any) => H.c('POST', `/entities/${eid}/leases`, d);
const sched = async (H: any, eid: string, lid: string) => ok(await H.c('GET', `/entities/${eid}/leases/${lid}/schedule`));
const postL = (H: any, eid: string, through: string) => H.c('POST', `/entities/${eid}/leases/post`, { through });
const modify = (H: any, eid: string, lid: string, d: any) => H.c('POST', `/entities/${eid}/leases/${lid}/modify`, d);
const ln = (l: any) => [l.account, l.debit, l.credit, l.currency, l.currencyAmount];
const strip = (rows: any[]) => rows.map(({ entryId, ...r }) => r);
const p4 = ({ version, postedThrough, ...x }: any) => x;   // поля изменения №4 (фаза 5) здесь не проверяются
const OFFICE = { name: 'Офис', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51.01', startDate: '2026-01-31', termMonths: 12, payment: 100000, annualRate: '12' };

async function ruCo(H: any, name = 'ООО Аренда') {
  const r = await ent(H, name); await books(H, r.id); for (const c of ['01.01', '76.01', '51.01']) await sub(H, r.id, c); return r;
}

describe('lease contract', () => {
  it('L01 договор: поля, обязательство при признании, валидация', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    const l = ok(await L(H, r.id, OFFICE), 201);
    expect(p4(l)).toEqual({ id: l.id, entityId: r.id, name: 'Офис', assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51.01', currency: 'RUB', startDate: '2026-01-31', termMonths: 12, payment: 100000, annualRate: '12', initialLiability: 1125508, modifications: [] });
    expect(ok(await L(H, r.id, { ...OFFICE, name: 'Ноль', annualRate: '0', termMonths: 7, payment: 333 }), 201).initialLiability).toBe(2331);
    expect(ok(await L(H, r.id, { ...OFFICE, name: 'Дробь', annualRate: '7.1250', termMonths: 600, payment: 99 }), 201)).toMatchObject({ annualRate: '7.1250', initialLiability: pv(99, '7.1250', 600) });
    const r0 = await ent(H, 'ООО Корень'); await books(H, r0.id);
    expect(ok(await L(H, r0.id, { ...OFFICE, name: 'Корень', assetAccount: '01', liabilityAccount: '76', cashAccount: '51' }), 201)).toMatchObject({ assetAccount: '01', liabilityAccount: '76', cashAccount: '51', currency: 'RUB' });
    err(await L(H, r.id, { ...OFFICE, assetAccount: '01' }), 400, 'VALIDATION');                          // 01 — не лист (есть 01.01)
    for (const bad of [{ name: '' }, { name: 'x'.repeat(101) }, { name: 'a|b' }, { assetAccount: '02' }, { assetAccount: '76.01' }, { liabilityAccount: '60' }, { liabilityAccount: '76' }, { cashAccount: '50' }, { cashAccount: '58' },
      { startDate: '2026-02-30' }, { termMonths: 0 }, { termMonths: 601 }, { termMonths: 1.5 }, { payment: 0 }, { payment: -5 }, { payment: '100' }, { annualRate: 12 }, { annualRate: '100' }, { annualRate: '1.23456' }, { annualRate: '-1' }, { annualRate: '.5' }])
      err(await L(H, r.id, { ...OFFICE, ...bad }), 400, 'VALIDATION');
    await sub(H, r.id, '52.01', 'USD');
    err(await L(H, r.id, { ...OFFICE, cashAccount: '52.01' }), 400, 'VALIDATION');                       // валюта кассы ≠ валюта аренды
    const ls = ok(await H.c('GET', `/entities/${r.id}/leases`)); expect(ls.map((x: any) => x.name)).toEqual(['Офис', 'Ноль', 'Дробь']);
    expect(ok(await H.c('GET', `/entities/${r.id}/leases/${l.id}`))).toEqual(l);
    err(await H.c('GET', `/entities/${r.id}/leases/00000000-0000-4000-8000-000000000000`), 404, 'NOT_FOUND');
    const f = await ent(H, 'SAS F', 'llc', 'FR', '100055433'); await books(H, f.id, 'fr', 'EUR');
    err(await H.c('GET', `/entities/${f.id}/leases`), 422, 'UNSUPPORTED');
    err(await L(H, f.id, { ...OFFICE, assetAccount: '213', liabilityAccount: '164', cashAccount: '512' }), 422, 'UNSUPPORTED');
    const nb = await ent(H, 'Без книг'); err(await H.c('GET', `/entities/${nb.id}/leases`), 404, 'NOT_FOUND');
  });
});

describe('lease schedule', () => {
  it('L02 график: аннуитет, проценты, последний платёж, амортизация ППА, даты в конце месяца', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    const l = ok(await L(H, r.id, OFFICE), 201); const s = await sched(H, r.id, l.id);
    expect(s.currency).toBe('RUB'); expect(s.initialLiability).toBe(1125508); expect(s.rouCost).toBe(1125508);
    expect(s.rows[0]).toEqual({ n: 1, date: '2026-02-28', opening: 1125508, interest: 11255, payment: 100000, principal: 88745, closing: 1036763, depreciation: 93792, entryId: null });
    expect(s.rows.map((x: any) => x.date).slice(0, 4)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(strip(s.rows)).toEqual(schedule('2026-01-31', 12, 100000, '12', 1125508, 1125508, []));
    const last = s.rows[11]; expect(last.closing).toBe(0); expect(last.payment).toBe(last.opening + last.interest);
    expect(s.rows.reduce((a: number, x: any) => a + x.depreciation, 0)).toBe(1125508);
    for (const [P, ann, n, st] of [[777, '0', 5, '2026-03-15'], [12345, '19.99', 37, '2024-02-29'], [1, '99.9999', 24, '2026-01-01'], [5000000, '0.0001', 120, '2025-08-31']] as const) {
      const x = ok(await L(H, r.id, { ...OFFICE, name: `P${P}`, payment: P, annualRate: ann, termMonths: n, startDate: st }), 201);
      expect(strip((await sched(H, r.id, x.id)).rows)).toEqual(schedule(st, n, P, ann, x.initialLiability, x.initialLiability, []));
      expect(x.initialLiability).toBe(pv(P, ann, n));
    }
  });

  it('L03 остаток обязательства: до начала, после признания, краткосрочная часть', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201);
    const g = (d: string) => H.c('GET', `/entities/${r.id}/leases/${l.id}/liability?date=${d}`);
    expect(ok(await g('2026-01-30'))).toEqual({ currency: 'RUB', balance: 0, shortTerm: 0, longTerm: 0 });
    expect(ok(await g('2026-01-31'))).toEqual({ currency: 'RUB', balance: 1125508, shortTerm: 1125508, longTerm: 0 });
    const rows = schedule('2026-01-31', 12, 100000, '12', 1125508, 1125508, []);
    expect(ok(await g('2026-03-31'))).toEqual({ currency: 'RUB', balance: rows[1].closing, shortTerm: rows[1].closing, longTerm: 0 });
    const x = ok(await L(H, r.id, { ...OFFICE, name: 'Длинный', termMonths: 36, payment: 50000, annualRate: '10.5' }), 201);
    const rx = schedule('2026-01-31', 36, 50000, '10.5', x.initialLiability, x.initialLiability, []);
    const at = (D: string) => { const p = rx.filter(q => q.date <= D); const bal = p.length ? p[p.length - 1].closing : x.initialLiability; const st = rx.filter(q => q.date > D && q.date <= dplus(D, 12)).reduce((a, q) => a + q.principal, 0); return { currency: 'RUB', balance: bal, shortTerm: Math.min(st, bal), longTerm: bal - Math.min(st, bal) }; };
    for (const D of ['2026-02-27', '2026-02-28', '2026-12-31', '2027-01-31', '2028-06-15', '2029-01-31', '2030-01-01'])
      expect(ok(await H.c('GET', `/entities/${r.id}/leases/${x.id}/liability?date=${D}`)), D).toEqual(at(D));
    expect(at('2027-01-31').shortTerm).toBeGreaterThan(0); expect(at('2027-01-31').longTerm).toBeGreaterThan(0);
    for (const d of ['', '2026-13-01', 'x']) err(await g(d), 400, 'VALIDATION');
    err(await H.c('GET', `/entities/${r.id}/leases/${l.id}/liability`), 400, 'VALIDATION');
  });
});

describe('lease posting', () => {
  it('L04 проведение: признание, строки, порядок, повтор, entryId в графике', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    const a = ok(await L(H, r.id, OFFICE), 201);
    const b = ok(await L(H, r.id, { ...OFFICE, name: 'Склад', startDate: '2026-01-15', termMonths: 4, payment: 30000, annualRate: '0' }), 201);
    expect(ok(await postL(H, r.id, '2026-01-30'))).toEqual({ entries: [expect.objectContaining({ date: '2026-01-15', label: 'Признание аренды Склад' })] });
    const p = ok(await postL(H, r.id, '2026-02-28'));
    expect(p.entries.map((e: any) => [e.date, e.journal, e.label, e.pieceRef])).toEqual([
      ['2026-01-31', 'OD', 'Признание аренды Офис', 'LS20260131'], ['2026-02-15', 'OD', 'Аренда Склад 1', 'LS20260215'], ['2026-02-28', 'OD', 'Аренда Офис 1', 'LS20260228']]);
    expect(p.entries[0].lines.map(ln)).toEqual([['01.01', 1125508, 0, 'RUB', 1125508], ['76.01', 0, 1125508, 'RUB', 1125508]]);
    expect(p.entries[1].lines.map(ln)).toEqual([['76.01', 30000, 0, 'RUB', 30000], ['51.01', 0, 30000, 'RUB', 30000], ['91.02', 30000, 0, 'RUB', 30000], ['02', 0, 30000, 'RUB', 30000]]);
    expect(p.entries[2].lines.map(ln)).toEqual([['91.02', 11255, 0, 'RUB', 11255], ['76.01', 0, 11255, 'RUB', 11255], ['76.01', 100000, 0, 'RUB', 100000], ['51.01', 0, 100000, 'RUB', 100000], ['91.02', 93792, 0, 'RUB', 93792], ['02', 0, 93792, 'RUB', 93792]]);
    for (const e of p.entries) { expect(e.reversalOf).toBeNull(); for (const x of e.lines) { expect(x.partnerId).toBeNull(); expect(x.label).toBe(e.label); } }
    expect(ok(await postL(H, r.id, '2026-02-28'))).toEqual({ entries: [] });
    const s = await sched(H, r.id, a.id); expect(s.rows[0].entryId).toBe(p.entries[2].id); expect(s.rows[1].entryId).toBeNull();
    const all = await entries(H, r.id); expect(all.find((e: any) => e.id === p.entries[2].id)).toEqual(p.entries[2]);
    const p2 = ok(await postL(H, r.id, '2027-12-31'));
    expect(p2.entries.length).toBe(11 + 3); expect(p2.entries.map((e: any) => e.date)).toEqual([...p2.entries.map((e: any) => e.date)].sort());
    const tb = ok(await H.c('GET', `/entities/${r.id}/trial-balance?from=2026-01-01&to=2027-12-31`));
    const row = (c: string) => tb.rows.find((x: any) => x.code === c);
    expect(row('76.01')).toMatchObject({ closingDebit: 0, closingCredit: 0 });       // обязательство погашено полностью
    expect(row('01.01')).toMatchObject({ debit: 1125508 + 120000 }); expect(row('02')).toMatchObject({ credit: 1125508 + 120000 });
    const rows = schedule('2026-01-31', 12, 100000, '12', 1125508, 1125508, []);
    expect(row('51.01')).toMatchObject({ credit: rows.reduce((q, x) => q + x.payment, 0) + 120000 });
    expect(row('91.02')).toMatchObject({ debit: rows.reduce((q, x) => q + x.interest, 0) + 1125508 + 120000 });
  });

  it('L05 проведение: ошибки и порядок проверок, ничего не создаётся', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    await H.c('POST', `/entities/${r.id}/entries`, { date: '2025-06-01', journal: 'OD', label: 'x', pieceRef: 'P', lines: [{ account: '51.01', debit: 100, credit: 0 }, { account: '90.01', debit: 0, credit: 100 }] });
    ok(await H.c('POST', `/entities/${r.id}/close-year`, { year: 2025 }));
    ok(await L(H, r.id, { ...OFFICE, startDate: '2025-12-20' }), 201);
    for (const t of ['', '2026-02-31', null]) err(await H.c('POST', `/entities/${r.id}/leases/post`, { through: t }), 400, 'VALIDATION');
    err(await postL(H, r.id, '2026-03-31'), 409, 'YEAR_CLOSED');
    await sub(H, r.id, '91.02.01');
    err(await postL(H, r.id, '2026-03-31'), 422, 'ACCOUNT_NOT_LEAF');
    expect((await postL(H, r.id, '2026-03-31')).body.error.account).toBe('91.02');
    expect(await entries(H, r.id)).toHaveLength(3);
    const r2 = await ruCo(H, 'ООО Два'); await sub(H, r2.id, '52.01', 'USD'); await sub(H, r2.id, '76.02', 'USD');
    ok(await L(H, r2.id, { ...OFFICE, liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-03-10' }), 201);
    await sub(H, r2.id, '02.01');
    const e = await postL(H, r2.id, '2026-04-30'); err(e, 422, 'RATE_MISSING'); expect(e.body.error).toMatchObject({ currency: 'USD', date: '2026-03-10' });
    await rate(H, 'USD', '2026-03-10', '90');
    const e2 = await postL(H, r2.id, '2026-04-30'); err(e2, 422, 'ACCOUNT_NOT_LEAF'); expect(e2.body.error.account).toBe('02');
    expect(await entries(H, r2.id)).toHaveLength(0);
    expect((await sched(H, r2.id, ok(await H.c('GET', `/entities/${r2.id}/leases`))[0].id)).rows.every((x: any) => x.entryId === null)).toBe(true);
  });

  it('L06 аренда в валюте: строки в валюте, курс на дату строки, переоценка обязательства', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); await sub(H, r.id, '52.01', 'USD'); await sub(H, r.id, '76.02', 'USD');
    for (const [d, v] of [['2026-01-01', '90.5'], ['2026-03-01', '92.25'], ['2026-05-01', '88']]) await rate(H, 'USD', d, v);
    const l = ok(await L(H, r.id, { name: 'Склад', assetAccount: '01.01', liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-02-15', termMonths: 6, payment: 50000, annualRate: '9.75' }), 201);
    expect(l).toMatchObject({ currency: 'USD', initialLiability: 291650 });
    const s = await sched(H, r.id, l.id); expect(s).toMatchObject({ currency: 'USD', initialLiability: 291650, rouCost: 26394325 });
    expect(strip(s.rows)).toEqual(schedule('2026-02-15', 6, 50000, '9.75', 291650, 26394325, []));
    expect(s.rows[5]).toMatchObject({ payment: 50001, closing: 0 });
    err(await L(H, r.id, { ...OFFICE, liabilityAccount: '76.02', cashAccount: '51.01' }), 400, 'VALIDATION');
    const p = ok(await postL(H, r.id, '2026-05-15'));
    expect(p.entries[0].lines.map(ln)).toEqual([['01.01', 26394325, 0, 'RUB', 26394325], ['76.02', 0, 26394325, 'USD', 291650]]);
    expect(p.entries[1].lines.map(ln)).toEqual([['91.02', 218633, 0, 'RUB', 218633], ['76.02', 0, 218633, 'USD', 2370], ['76.02', 4612500, 0, 'USD', 50000], ['52.01', 0, 4612500, 'USD', 50000], ['91.02', 4399054, 0, 'RUB', 4399054], ['02', 0, 4399054, 'RUB', 4399054]]);
    expect(p.entries[3].lines.map(ln)).toEqual([['91.02', 140184, 0, 'RUB', 140184], ['76.02', 0, 140184, 'USD', 1593], ['76.02', 4400000, 0, 'USD', 50000], ['52.01', 0, 4400000, 'USD', 50000], ['91.02', 4399055, 0, 'RUB', 4399055], ['02', 0, 4399055, 'RUB', 4399055]]);
    const cb = ok(await H.c('GET', `/entities/${r.id}/currency-balances?date=2026-05-15`)).find((x: any) => x.account === '76.02');
    expect(cb).toEqual({ account: '76.02', currency: 'USD', currencyBalance: -147596, bookBalance: -26394325 - 218633 - 182932 - 140184 + 4612500 * 2 + 4400000 });
    const rv = ok(await H.c('POST', `/entities/${r.id}/fx-revaluation`, { date: '2026-05-15' })).accounts.find((x: any) => x.account === '76.02');
    expect(rv).toMatchObject({ revalued: -12988448, difference: -12988448 - cb.bookBalance });
    const lb = ok(await H.c('GET', `/entities/${r.id}/leases/${l.id}/liability?date=2026-05-15`)); expect(lb).toEqual({ currency: 'USD', balance: 147596, shortTerm: 147596, longTerm: 0 });
  });

  it('L07 мелкие суммы: пара с нулём в валюте книг не пишется, строка без проводки', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); await sub(H, r.id, '52.01', 'JPY'); await sub(H, r.id, '76.02', 'JPY');
    await rate(H, 'JPY', '2026-01-01', '0.004');
    const l = ok(await L(H, r.id, { name: 'Мелочь', assetAccount: '01.01', liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-01-10', termMonths: 3, payment: 100, annualRate: '0' }), 201);
    const s = await sched(H, r.id, l.id); expect(s.rouCost).toBe(R(fr(300n * 4n, 1000n))); expect(s.rouCost).toBe(1);
    const p = ok(await postL(H, r.id, '2026-04-30'));
    expect(p.entries.map((e: any) => e.label)).toEqual(['Признание аренды Мелочь', 'Аренда Мелочь 2']);
    expect(p.entries[1].lines.map(ln)).toEqual([['91.02', 1, 0, 'RUB', 1], ['02', 0, 1, 'RUB', 1]]);
    expect((await sched(H, r.id, l.id)).rows.map((x: any) => x.entryId)).toEqual([null, p.entries[1].id, null]);
    expect(ok(await postL(H, r.id, '2026-04-30')).entries).toEqual([]);
  });
});

describe('lease modification', () => {
  it('L08 модификация с ростом обязательства: проводка, новый график, амортизация по новой базе', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201);
    ok(await postL(H, r.id, '2026-04-30'));
    const m = ok(await modify(H, r.id, l.id, { date: '2026-04-30', payment: 80000, annualRate: '15.5', termMonths: 18 }));
    expect(m.modifications).toEqual([{ date: '2026-04-30', payment: 80000, annualRate: '15.5', termMonths: 18, liability: 1084573, difference: 227971, entryId: m.modifications[0].entryId }]);
    expect(m.termMonths).toBe(12); expect(m.payment).toBe(100000);
    const e = (await entries(H, r.id)).find((x: any) => x.id === m.modifications[0].entryId);
    expect([e.date, e.journal, e.label, e.pieceRef]).toEqual(['2026-04-30', 'OD', 'Модификация аренды Офис', 'LM20260430']);
    expect(e.lines.map(ln)).toEqual([['01.01', 227971, 0, 'RUB', 227971], ['76.01', 0, 227971, 'RUB', 227971]]);
    const s = await sched(H, r.id, l.id); expect(s.rows).toHaveLength(18);
    const ca = 1125508 - (93792 + 93793 + 93792) + 227971;
    expect(strip(s.rows)).toEqual(schedule('2026-01-31', 12, 100000, '12', 1125508, 1125508, [{ j: 3, payment: 80000, annualRate: '15.5', termMonths: 18, liability: 1084573, adj: 227971 }]));
    expect(s.rows[3]).toMatchObject({ n: 4, opening: 1084573, interest: 14009, payment: 80000, depreciation: R(fr(BigInt(ca), 15n)) });
    expect(s.rows.slice(3).reduce((a: number, x: any) => a + x.depreciation, 0)).toBe(ca);
    expect(s.rows.slice(0, 3).every((x: any) => x.entryId)).toBe(true);
    const p = ok(await postL(H, r.id, '2026-05-31')); expect(p.entries[0].lines.map(ln)[0]).toEqual(['91.02', 14009, 0, 'RUB', 14009]);
    expect(p4(ok(await H.c('GET', `/entities/${r.id}/leases/${l.id}`)))).toEqual(p4(m));
  });

  it('L09 модификация с уменьшением: ППА уменьшается не ниже нуля, остаток — в прочие доходы', async () => {
    const H = await hh('RUB'); const r = await ruCo(H);
    const l = ok(await L(H, r.id, { ...OFFICE, termMonths: 24, payment: 200000, annualRate: '6' }), 201);
    ok(await postL(H, r.id, '2027-11-30'));                                         // проведено 22 строки из 24
    const s0 = await sched(H, r.id, l.id); const cl = s0.rows[21].closing; const ca = s0.rouCost - s0.rows.slice(0, 22).reduce((a: number, x: any) => a + x.depreciation, 0);
    const m = ok(await modify(H, r.id, l.id, { date: '2027-11-30', payment: 1000, annualRate: '6', termMonths: 23 }));
    const L2 = pv(1000, '6', 1); const d = L2 - cl; expect(m.modifications[0]).toMatchObject({ liability: L2, difference: d }); expect(d).toBeLessThan(0);
    expect(-d).toBeGreaterThan(ca);
    const e = (await entries(H, r.id)).find((x: any) => x.id === m.modifications[0].entryId);
    expect(e.lines.map(ln)).toEqual([['76.01', -d, 0, 'RUB', -d], ['01.01', 0, ca, 'RUB', ca], ['91.01', 0, -d - ca, 'RUB', -d - ca]]);
    const s = await sched(H, r.id, l.id); expect(s.rows).toHaveLength(23); expect(s.rows[22]).toMatchObject({ opening: L2, depreciation: 0, closing: 0 });
    // второй договор: уменьшение в пределах ППА, затем вторая модификация (рост)
    const x = ok(await L(H, r.id, { ...OFFICE, name: 'Два', termMonths: 10, payment: 50000, annualRate: '8' }), 201);
    ok(await postL(H, r.id, '2027-11-30'));                                         // уже всё проведено: 10 строк
    const y = ok(await L(H, r.id, { ...OFFICE, name: 'Три', startDate: '2027-12-31', termMonths: 10, payment: 50000, annualRate: '8' }), 201);
    ok(await postL(H, r.id, '2028-03-31'));
    const m1 = ok(await modify(H, r.id, y.id, { date: '2028-03-31', payment: 40000, annualRate: '8', termMonths: 10 }));
    const s1 = await sched(H, r.id, y.id); const ca1 = s1.rouCost - s1.rows.slice(0, 3).reduce((a: number, q: any) => a + q.depreciation, 0);
    const d1 = m1.modifications[0].difference; expect(d1).toBe(pv(40000, '8', 7) - s1.rows[2].closing);
    const e1 = (await entries(H, r.id)).find((q: any) => q.id === m1.modifications[0].entryId); expect(e1.lines.map(ln)).toEqual([['76.01', -d1, 0, 'RUB', -d1], ['01.01', 0, -d1, 'RUB', -d1]]);
    ok(await postL(H, r.id, '2028-05-31'));
    const m2 = ok(await modify(H, r.id, y.id, { date: '2028-05-31', payment: 90000, annualRate: '12.5', termMonths: 14 }));
    const mods = [{ j: 3, payment: 40000, annualRate: '8', termMonths: 10, liability: m1.modifications[0].liability, adj: d1 },
      { j: 5, payment: 90000, annualRate: '12.5', termMonths: 14, liability: m2.modifications[1].liability, adj: m2.modifications[1].difference }];
    expect(m2.modifications[1].liability).toBe(pv(90000, '12.5', 9));
    const s2 = await sched(H, r.id, y.id); expect(strip(s2.rows)).toEqual(schedule('2027-12-31', 10, 50000, '8', y.initialLiability, y.initialLiability, mods));
    expect(ca1 + d1 - s2.rows[3].depreciation - s2.rows[4].depreciation + m2.modifications[1].difference).toBe(s2.rows.slice(5).reduce((a: number, q: any) => a + q.depreciation, 0));
    expect(x.id).toBeTruthy();
  });

  it('L10 модификация: проверки и их порядок, ничего не меняется', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, { ...OFFICE, annualRate: '0' }), 201);
    const M = { date: '2026-03-31', payment: 90000, annualRate: '12', termMonths: 12 };
    err(await modify(H, r.id, l.id, M), 409, 'LEASE_PERIODS');                     // ничего не проведено
    ok(await postL(H, r.id, '2026-03-31'));
    for (const bad of [{ date: '2026-03-30' }, { date: '2026-01-31' }, { date: '2027-01-31' }, { termMonths: 2 }, { termMonths: 601 }, { payment: 0 }, { annualRate: '1,5' }, { date: undefined }, { payment: undefined }])
      err(await modify(H, r.id, l.id, { ...M, ...bad }), 400, 'VALIDATION');
    err(await modify(H, r.id, l.id, { ...M, date: '2026-02-28' }), 409, 'LEASE_PERIODS');   // проведены 2 строки, а j = 1
    err(await modify(H, r.id, l.id, { ...M, date: '2026-04-30', termMonths: 3 }), 400, 'VALIDATION');
    err(await modify(H, r.id, l.id, { ...M, date: '2026-04-30' }), 409, 'LEASE_PERIODS');
    expect(ok(await H.c('GET', `/entities/${r.id}/leases/${l.id}`)).modifications).toEqual([]);
    const same = ok(await modify(H, r.id, l.id, { ...M, payment: 100000, annualRate: '0' }));       // Δ = 0 — без проводки
    expect(same.modifications[0]).toMatchObject({ difference: 0, entryId: null });
    expect((await entries(H, r.id)).length).toBe(3);
    const r4 = await ruCo(H, 'ООО Лист'); const l4x = ok(await L(H, r4.id, { ...OFFICE, termMonths: 24, payment: 200000, annualRate: '6' }), 201);
    ok(await postL(H, r4.id, '2027-11-30')); await sub(H, r4.id, '91.01.01');
    const e = await modify(H, r4.id, l4x.id, { date: '2027-11-30', payment: 1000, annualRate: '6', termMonths: 23 }); err(e, 422, 'ACCOUNT_NOT_LEAF'); expect(e.body.error.account).toBe('91.01');
    expect(ok(await H.c('GET', `/entities/${r4.id}/leases/${l4x.id}`)).modifications).toEqual([]);
    const r2 = await ruCo(H, 'ООО Закрыто'); const l2 = ok(await L(H, r2.id, { ...OFFICE, startDate: '2025-10-31', annualRate: '0' }), 201);
    ok(await postL(H, r2.id, '2025-12-31')); ok(await H.c('POST', `/entities/${r2.id}/close-year`, { year: 2025 }));
    err(await modify(H, r2.id, l2.id, { ...M, date: '2025-12-31' }), 409, 'YEAR_CLOSED');
    expect(ok(await modify(H, r2.id, l2.id, { ...M, date: '2025-12-31', payment: 100000, annualRate: '0' })).modifications[0].entryId).toBeNull();  // Δ = 0: год не проверяется
    const r3 = await ruCo(H, 'ООО Вал'); await sub(H, r3.id, '52.01', 'CHF'); await sub(H, r3.id, '76.02', 'CHF'); await rate(H, 'CHF', '2026-01-31', '100');
    const l3 = ok(await L(H, r3.id, { ...OFFICE, liabilityAccount: '76.02', cashAccount: '52.01' }), 201); ok(await postL(H, r3.id, '2026-03-31'));
    await rate(H, 'CHF', '2026-03-31', '110');
    const e3 = await modify(H, r3.id, l3.id, { ...M, payment: 200000 }); expect(e3.status).toBe(200);
    expect((await entries(H, r3.id)).find((q: any) => q.id === e3.body.modifications[0].entryId).lines.map(ln)[0][0]).toBe('01.01');
    const l4 = ok(await L(H, r3.id, { ...OFFICE, name: 'Нет курса', liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-03-31' }), 201);
    const e4 = await H.c('GET', `/entities/${r3.id}/leases/${l4.id}/schedule`); expect(e4.status).toBe(200);
    const l5 = ok(await L(H, r3.id, { ...OFFICE, name: 'Рано', liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-01-15' }), 201);
    const e5 = await H.c('GET', `/entities/${r3.id}/leases/${l5.id}/schedule`); err(e5, 422, 'RATE_MISSING'); expect(e5.body.error).toMatchObject({ currency: 'CHF', date: '2026-01-15' });
  });
});

describe('lease access and backup', () => {
  it('L11 доступ: наблюдатель, невидимое юрлицо; резервная копия сохраняет договоры и ссылки', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201);
    ok(await postL(H, r.id, '2026-03-31')); ok(await modify(H, r.id, l.id, { date: '2026-03-31', payment: 90000, annualRate: '11', termMonths: 15 }));
    const V = await member(H, 'viewer'); const vc = (m: string, p: string, x?: unknown) => req(V.token, m, H.H + p, x);
    expect(ok(await vc('GET', `/entities/${r.id}/leases`))).toHaveLength(1);
    err(await vc('POST', `/entities/${r.id}/leases`, { ...OFFICE, name: 'V' }), 403, 'FORBIDDEN');
    err(await vc('POST', `/entities/${r.id}/leases/post`, { through: '2026-12-31' }), 403, 'FORBIDDEN');
    err(await vc('POST', `/entities/${r.id}/leases/${l.id}/modify`, { date: '2026-04-30', payment: 1, annualRate: '1', termMonths: 12 }), 403, 'FORBIDDEN');
    const Ed = await member(H, 'editor'); const ec = (m: string, p: string, x?: unknown) => req(Ed.token, m, H.H + p, x);
    expect(ok(await ec('POST', `/entities/${r.id}/leases`, { ...OFFICE, name: 'Ред' }), 201).name).toBe('Ред');
    const hid = await ent(H, 'Скрытое'); await books(H, hid.id);
    ok(await H.c('PUT', `/members/${Ed.id}/access`, { accounts: 'all', entities: [r.id] }));
    err(await ec('GET', `/entities/${hid.id}/leases`), 404, 'NOT_FOUND');
    err(await ec('POST', `/entities/${hid.id}/leases/post`, { through: '2026-12-31' }), 404, 'NOT_FOUND');
    const s0 = await sched(H, r.id, l.id); const lst0 = ok(await H.c('GET', `/entities/${r.id}/leases`));
    const bk = ok(await H.c('GET', '/backup'));
    const u2 = await member(H, 'viewer'); const hr = ok(await req(u2.token, 'POST', '/api/households/restore', bk), 201);
    const H2 = { c: (m: string, p: string, x?: unknown) => req(u2.token, m, `/api/households/${hr.id}${p}`, x) };
    const r2 = ok(await H2.c('GET', '/entities')).find((e: any) => e.name === 'ООО Аренда');
    const lst = ok(await H2.c('GET', `/entities/${r2.id}/leases`));
    const norm = (x: any) => ({ ...p4(x), id: 'L', entityId: 'E', modifications: x.modifications.map((m: any) => ({ ...m, entryId: !!m.entryId })) });
    expect(lst.map(norm)).toEqual(lst0.map(norm));
    const s2 = await sched(H2, r2.id, lst[0].id); expect(strip(s2.rows)).toEqual(strip(s0.rows));
    const es = await entries(H2, r2.id); const ids = new Set(es.map((e: any) => e.id));
    expect(s2.rows.slice(0, 2).every((x: any) => ids.has(x.entryId))).toBe(true); expect(ids.has(lst[0].modifications[0].entryId)).toBe(true);
    expect(ok(await postL(H2, r2.id, '2026-03-31')).entries.map((e: any) => e.label)).toEqual(['Признание аренды Ред', 'Аренда Ред 1', 'Аренда Ред 2']);
    expect(ok(await postL(H2, r2.id, '2026-04-30')).entries.map((e: any) => e.label)).toEqual(['Аренда Офис 3', 'Аренда Ред 3']);
  });

  it('L12 сторно проводки аренды не влияет на график; повторное проведение не создаёт дублей', async () => {
    const H = await hh('RUB'); const r = await ruCo(H); const l = ok(await L(H, r.id, OFFICE), 201);
    const p = ok(await postL(H, r.id, '2026-02-28'));
    const rv = ok(await H.c('POST', `/entities/${r.id}/entries/${p.entries[1].id}/reverse`, { date: '2026-03-01' }), 201);
    expect(rv.lines.map(ln)[0]).toEqual(['91.02', 0, 11255, 'RUB', 11255]);
    expect((await sched(H, r.id, l.id)).rows[0].entryId).toBe(p.entries[1].id);
    expect(ok(await postL(H, r.id, '2026-02-28')).entries).toEqual([]);
    expect(ok(await postL(H, r.id, '2026-03-31')).entries.map((e: any) => e.label)).toEqual(['Аренда Офис 2']);
  });
});

// CHANGE.md §1–3: residence, new accounts, dividends with withholding.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let t: string;
let H: string;
beforeAll(async () => {
  api = await startApi();
  t = (await api.user()).token;
  H = `/api/households/${await api.household(t, 'RUB')}`;
});
afterAll(async () => {
  await api.close();
});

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
async function entity(name: string, type: string, residence: string | null, taxId: string | null = null): Promise<string> {
  const r = await call('POST', '/entities', { name, type, taxId, residence });
  if (r.status !== 201) throw new Error('entity ' + JSON.stringify(r.body));
  return r.body.id;
}
async function books(id: string, framework: string, currency: string): Promise<void> {
  const r = await call('PUT', `/entities/${id}/books`, { framework, currency });
  if (r.status !== 200) throw new Error('books ' + JSON.stringify(r.body));
}
async function own(ownerId: string, ownedId: string, percent: string, from: string, to: string | null = null): Promise<void> {
  const r = await call('POST', '/ownerships', { ownerId, ownedId, percent, from, to });
  if (r.status !== 201) throw new Error('own ' + JSON.stringify(r.body));
}
async function entry(id: string, date: string, lines: any[]): Promise<any> {
  const r = await call('POST', `/entities/${id}/entries`, { date, journal: 'OD', label: 'x', pieceRef: 'P', lines });
  if (r.status !== 201) throw new Error('entry ' + JSON.stringify(r.body));
  return r.body;
}
// CHANGE2.md §3: every line carries currency (book currency here: ru → RUB, fr → EUR) and currencyAmount
const L = (account: string, debit: number, credit: number, label: string, partnerId: string | null = null) => ({
  account, debit, credit, label, partnerId, currency: account.length >= 3 && !account.includes('.') ? 'EUR' : 'RUB', currencyAmount: debit || credit,
});
const div = (id: string, body: any, tok = t) => call('POST', `/entities/${id}/dividends`, body, tok);
const entriesOf = async (id: string) => (await call('GET', `/entities/${id}/entries`)).body;
const byId = (ids: string[]) => [...ids].sort();

describe('residence', () => {
  it('create, patch, sync, validation', async () => {
    const r = await call('POST', '/entities', { name: 'Res A', type: 'llc', taxId: null });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ residence: null, version: 1 });
    const id = r.body.id;
    for (const bad of ['ru', 'RUS', 'R1', '', 1, true]) {
      expect((await call('PATCH', `/entities/${id}`, { residence: bad })).status).toBe(400);
      expect((await call('POST', '/entities', { name: `Bad ${String(bad)}`, type: 'llc', residence: bad })).status).toBe(400);
    }
    const p = await call('PATCH', `/entities/${id}`, { residence: 'CY' });
    expect(p.body).toMatchObject({ residence: 'CY', version: 2 });
    const p2 = await call('PATCH', `/entities/${id}`, { name: 'Res A2' });
    expect(p2.body.residence).toBe('CY');
    const s = await call('POST', '/sync', { clientId: 'c1', ops: [{ opId: 'o1', entity: 'entity', action: 'update', id, baseVersion: 3, data: { residence: null } }] });
    expect(s.status).toBe(200);
    expect(s.body.results[0].entity).toMatchObject({ residence: null, version: 4 });
  });

  it('new built-in accounts', async () => {
    const ru = await entity('Chart RU', 'llc', 'RU');
    await books(ru, 'ru', 'RUB');
    const codes = (await call('GET', `/entities/${ru}/chart`)).body.map((a: any) => a.code);
    expect(codes.slice(0, 3)).toEqual(['01', '02', '19']);
    const fr = await entity('Chart FR', 'llc', 'FR', siren('11223344'));
    await books(fr, 'fr', 'EUR');
    const chart = (await call('GET', `/entities/${fr}/chart`)).body;
    expect(chart.find((a: any) => a.code === '457')).toEqual({ code: '457', name: 'Associés - dividendes à payer', custom: false });
    for (const c of ['2813', '442', '6811']) expect(chart.some((a: any) => a.code === c)).toBe(true);
    expect((await call('POST', `/entities/${fr}/chart`, { code: '4571', name: 'Div A' })).status).toBe(201);
    expect((await call('POST', `/entities/${ru}/chart`, { code: '02.01', name: 'Аморт. А' })).status).toBe(201);
  });
});

describe('ru dividends', () => {
  let P: string; // payer
  let ivan: string;
  let hold: string;
  it('setup', async () => {
    P = await entity('ООО Плательщик', 'llc', 'RU');
    ivan = await entity('Иван', 'individual', 'RU');
    hold = await entity('Холдинг', 'llc', 'RU');
    await books(P, 'ru', 'RUB');
    await books(hold, 'ru', 'RUB');
    await own(ivan, P, '60', '2024-01-01');
    await own(hold, P, '40', '2024-01-01');
    await entry(P, '2026-01-10', [L('51', 10_000_000, 0, 'x'), L('84', 0, 10_000_000, 'x')]);
  });

  it('validation and permissions', async () => {
    expect((await div(P, { date: '2026-03-01', amount: 0, pieceRef: 'D1' })).status).toBe(400);
    expect((await div(P, { date: '2026-13-01', amount: 1, pieceRef: 'D1' })).status).toBe(400);
    expect((await div(P, { date: '2026-03-01', amount: 1, pieceRef: '' })).status).toBe(400);
    expect((await div(P, { date: '2026-03-01', amount: 1.5, pieceRef: 'x' })).status).toBe(400);
    const ed = await api.user();
    await call('POST', '/members', { email: ed.email, role: 'editor' });
    expect((await div(P, { date: '2026-03-01', amount: 1, pieceRef: 'x' }, ed.token)).status).toBe(403);
    expect((await call('GET', `/entities/${P}/dividends`, undefined, ed.token)).status).toBe(200);
    expect((await call('PUT', `/members/${ed.id}/access`, { entities: [hold] })).status).toBe(200);
    expect((await call('GET', `/entities/${P}/dividends`, undefined, ed.token)).status).toBe(404);
    expect((await div(ivan, { date: '2026-03-01', amount: 1, pieceRef: 'x' })).status).toBe(404); // no books
    expect((await div(P, { date: '2023-03-01', amount: 1, pieceRef: 'x' })).body.error.code).toBe('NO_OWNERS');
  });

  it('first dividend: NDFL 13 %, profit tax 13 %, entries', async () => {
    const r = await div(P, { date: '2026-03-01', amount: 1_000_000, pieceRef: 'D1' });
    expect(r.status).toBe(201);
    const recIvan = { entityId: ivan, percent: '60', gross: 600_000, withholding: [{ kind: 'ndfl', rate: '13', amount: 78_000 }], net: 522_000, basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
    const recHold = { entityId: hold, percent: '40', gross: 400_000, withholding: [{ kind: 'profit_tax', rate: '13', amount: 52_000 }], net: 348_000, basis: ['НК РФ ст. 284 п. 3 пп. 2'] };
    const recs = ivan < hold ? [recIvan, recHold] : [recHold, recIvan];
    expect(r.body).toMatchObject({ entityId: P, date: '2026-03-01', amount: 1_000_000, pieceRef: 'D1', recipients: recs, totalGross: 1_000_000, totalWithholding: 130_000, totalNet: 870_000 });
    expect(r.body.entryIds.length).toBe(3);
    const pe = (await entriesOf(P)).filter((e: any) => e.pieceRef === 'D1');
    expect(pe.map((e: any) => e.id)).toEqual(r.body.entryIds.slice(0, 2));
    const a = 'Начисление дивидендов';
    expect(pe[0]).toMatchObject({ journal: 'OD', label: a, number: 2 });
    const tax = (x: any) => (x.entityId === ivan ? '68.01' : '68.04');
    expect(pe[0].lines).toEqual([
      L('84', 1_000_000, 0, a),
      ...recs.map((x) => L('75', 0, x.gross, a, x.entityId)),
      ...recs.flatMap((x) => [L('75', x.withholding[0].amount, 0, a, x.entityId), L(tax(x), 0, x.withholding[0].amount, a)]),
    ]);
    const b = 'Выплата дивидендов';
    expect(pe[1]).toMatchObject({ journal: 'BQ', label: b, number: 3 });
    expect(pe[1].lines).toEqual([...recs.map((x) => L('75', x.net, 0, b, x.entityId)), L('51', 0, 870_000, b)]);
    const he = (await entriesOf(hold)).find((e: any) => e.id === r.body.entryIds[2]);
    const c = 'Дивиденды получены';
    expect(he).toMatchObject({ journal: 'BQ', label: c, pieceRef: 'D1', date: '2026-03-01' });
    expect(he.lines).toEqual([L('51', 348_000, 0, c), L('91.01', 0, 348_000, c, P)]);
  });

  it('insufficient profit, then progressive NDFL', async () => {
    const r = await div(P, { date: '2026-06-01', amount: 400_000_000, pieceRef: 'D2' });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'INSUFFICIENT_PROFIT', available: 9_000_000 });
    await entry(P, '2026-05-01', [L('51', 500_000_000, 0, 'x'), L('84', 0, 500_000_000, 'x')]);
    const ok = await div(P, { date: '2026-06-01', amount: 400_000_000, pieceRef: 'D2' });
    expect(ok.status).toBe(201);
    const iv = ok.body.recipients.find((x: any) => x.entityId === ivan);
    // B = 600 000, B + gross = 240 600 000: 13 % to the limit, 15 % above
    expect(iv.withholding).toEqual([{ kind: 'ndfl', rate: '13/15', amount: 31_290_000 - 78_000 }]);
    const ok3 = await div(P, { date: '2026-07-01', amount: 1_000_000, pieceRef: 'D3' });
    expect(ok3.body.recipients.find((x: any) => x.entityId === ivan).withholding).toEqual([{ kind: 'ndfl', rate: '15', amount: 90_000 }]);
    // reversal of an earlier dividend entry does not change the base
    const e = (await entriesOf(P)).find((x: any) => x.pieceRef === 'D1');
    expect((await call('POST', `/entities/${P}/entries/${e.id}/reverse`, { date: '2026-07-02' })).status).toBe(201);
    const ok4 = await div(P, { date: '2026-07-03', amount: 1_000, pieceRef: 'D4' });
    expect(ok4.body.recipients.find((x: any) => x.entityId === ivan).withholding).toEqual([{ kind: 'ndfl', rate: '15', amount: 100 }]);
    // next year: base restarts; rounding to roubles (600.6 kop * 13 % = 78.078 → 0)
    const ok5 = await div(P, { date: '2027-01-10', amount: 1_001, pieceRef: 'D5' });
    const iv5 = ok5.body.recipients.find((x: any) => x.entityId === ivan);
    expect(iv5).toMatchObject({ gross: 601, withholding: [{ kind: 'ndfl', rate: '13', amount: 100 }], net: 501 });
    const list = await call('GET', `/entities/${P}/dividends`);
    expect(list.body.map((d: any) => d.pieceRef)).toEqual(['D1', 'D2', 'D3', 'D4', 'D5']);
  });

  it('holding ≥ 50 % → 0 %, foreign company 15 %, non-resident individual', async () => {
    const S = await entity('ООО Дочка', 'llc', 'RU');
    const cy = await entity('CyCo', 'llc', 'CY');
    await books(S, 'ru', 'RUB');
    await own(hold, S, '60', '2025-01-01');
    await own(cy, S, '40', '2025-01-01');
    await entry(S, '2026-01-10', [L('50', 5_000_000, 0, 'x'), L('84', 0, 5_000_000, 'x')]);
    const r = await div(S, { date: '2026-03-01', amount: 1_000_000, pieceRef: 'S1' });
    expect(r.status).toBe(201);
    const h = r.body.recipients.find((x: any) => x.entityId === hold);
    expect(h).toEqual({ entityId: hold, percent: '60', gross: 600_000, withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], net: 600_000, basis: ['НК РФ ст. 284 п. 3 пп. 1'] });
    const c = r.body.recipients.find((x: any) => x.entityId === cy);
    expect(c).toEqual({ entityId: cy, percent: '40', gross: 400_000, withholding: [{ kind: 'profit_tax', rate: '15', amount: 60_000 }], net: 340_000, basis: ['НК РФ ст. 284 п. 3 пп. 3'] });
    expect(r.body.entryIds.length).toBe(3); // cy has no books
    const od = (await entriesOf(S)).find((e: any) => e.id === r.body.entryIds[0]);
    expect(od.lines.filter((l: any) => l.account === '68.04')).toEqual([L('68.04', 0, 60_000, 'Начисление дивидендов')]);
    // holding period shorter than 365 days → 13 %
    const S2 = await entity('ООО Дочка 2', 'llc', 'RU');
    await books(S2, 'ru', 'RUB');
    await own(hold, S2, '100', '2025-03-02');
    await entry(S2, '2026-01-10', [L('50', 100_000, 0, 'x'), L('84', 0, 100_000, 'x')]);
    const r2 = await div(S2, { date: '2026-03-01', amount: 10_000, pieceRef: 'S2' });
    expect(r2.body.recipients[0].withholding).toEqual([{ kind: 'profit_tax', rate: '13', amount: 1_300 }]);
    const r3 = await div(S2, { date: '2026-03-02', amount: 10_000, pieceRef: 'S3' });
    expect(r3.body.recipients[0].withholding).toEqual([{ kind: 'profit_tax', rate: '0', amount: 0 }]);
    // non-resident individual: 15 %, rounded to roubles
    const S3 = await entity('ООО Дочка 3', 'llc', 'RU');
    const anna = await entity('Anna', 'individual', 'DE');
    await books(S3, 'ru', 'RUB');
    await own(anna, S3, '50', '2026-01-01');
    await entry(S3, '2026-01-10', [L('50', 100_000, 0, 'x'), L('84', 0, 100_000, 'x')]);
    const r4 = await div(S3, { date: '2026-03-01', amount: 2_001, pieceRef: 'S4' });
    // gross R(1000.5) = 1001, 15 % = 150.15 → 200 (≥ 50 kopecks rounds up)
    expect(r4.body.recipients[0]).toMatchObject({ percent: '50', gross: 1_001, withholding: [{ kind: 'ndfl', rate: '15', amount: 200 }], net: 801, basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] });
    expect(r4.body.totalGross).toBe(1_001);
  });

  it('error order: currency, residence, closed year, non-leaf', async () => {
    const U = await entity('ООО Доллар', 'llc', 'RU');
    await books(U, 'ru', 'USD');
    expect((await div(U, { date: '2026-03-01', amount: 1, pieceRef: 'x' })).body.error.code).toBe('UNSUPPORTED');
    expect((await div(U, { date: '2026-03-01', amount: 0, pieceRef: 'x' })).body.error.code).toBe('VALIDATION');
    const N = await entity('ООО Без резидентства', 'llc', 'RU');
    const nobody = await entity('Некто', 'individual', null);
    await books(N, 'ru', 'RUB');
    await own(nobody, N, '100', '2026-01-01');
    expect((await div(N, { date: '2026-03-01', amount: 100, pieceRef: 'x' })).body.error).toMatchObject({ code: 'INSUFFICIENT_PROFIT', available: 0 });
    await entry(N, '2025-05-01', [L('50', 1_000, 0, 'x'), L('84', 0, 1_000, 'x')]);
    const rr = await div(N, { date: '2026-03-01', amount: 100, pieceRef: 'x' });
    expect(rr.status).toBe(422);
    expect(rr.body.error).toMatchObject({ code: 'RESIDENCE_REQUIRED', entityId: nobody });
    await call('PATCH', `/entities/${nobody}`, { residence: 'RU' });
    expect((await call('POST', `/entities/${N}/close-year`, { year: 2025 })).status).toBe(200);
    await own(nobody, N, '100', '2025-01-01', '2025-12-31');
    const yc = await div(N, { date: '2025-12-01', amount: 100, pieceRef: 'x' });
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
    expect((await call('POST', `/entities/${N}/chart`, { code: '51.01', name: 'Счёт 1' })).status).toBe(201);
    const nl = await div(N, { date: '2026-03-01', amount: 100, pieceRef: 'x' });
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '51' });
    expect((await call('GET', `/entities/${N}/dividends`)).body).toEqual([]);
    expect((await entriesOf(N)).length).toBe(1);
  });
});

describe('fr dividends', () => {
  it('PFNL + social, non-resident, French company, 120/106 split, recipient entry', async () => {
    const S = await entity('SAS Payeur', 'llc', 'FR', siren('73282932'));
    const marie = await entity('Marie', 'individual', 'FR');
    const hans = await entity('Hans', 'individual', 'DE');
    const hf = await entity('Holding FR', 'llc', 'FR', siren('44556677'));
    const us = await entity('US Inc', 'llc', 'US');
    await books(S, 'fr', 'EUR');
    await books(hf, 'fr', 'EUR');
    await own(marie, S, '50', '2025-01-01');
    await own(hans, S, '20', '2025-01-01');
    await own(hf, S, '15', '2025-01-01');
    await own(hf, S, '5', '2025-01-01');
    await own(us, S, '10', '2025-06-02');
    expect((await div(S, { date: '2024-12-01', amount: 100, pieceRef: 'F0' })).body.error.code).toBe('UNSUPPORTED_YEAR');
    await entry(S, '2025-01-10', [L('512', 100_000, 0, 'x'), L('106', 0, 100_000, 'x')]);
    await entry(S, '2026-01-15', [L('512', 300_000, 0, 'x'), L('120', 0, 300_000, 'x')]);
    await entry(S, '2026-01-15', [L('512', 700_000, 0, 'x'), L('106', 0, 700_000, 'x')]);
    const r = await div(S, { date: '2026-04-01', amount: 1_000_000, pieceRef: 'F1' });
    expect(r.status).toBe(201);
    const exp: Record<string, any> = {
      [marie]: { entityId: marie, percent: '50', gross: 500_000, withholding: [{ kind: 'pfnl', rate: '12.8', amount: 64_000 }, { kind: 'social', rate: '18.6', amount: 93_000 }], net: 343_000, basis: ['CGI art. 117 quater', 'CSS art. L136-8'] },
      [hans]: { entityId: hans, percent: '20', gross: 200_000, withholding: [{ kind: 'wht', rate: '12.8', amount: 25_600 }], net: 174_400, basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] },
      [hf]: { entityId: hf, percent: '20', gross: 200_000, withholding: [], net: 200_000, basis: ['CGI art. 119 bis 2'] },
      [us]: { entityId: us, percent: '10', gross: 100_000, withholding: [{ kind: 'wht', rate: '25', amount: 25_000 }], net: 75_000, basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] },
    };
    const order = byId([marie, hans, hf, us]);
    expect(r.body.recipients).toEqual(order.map((id) => exp[id]));
    expect(r.body).toMatchObject({ totalGross: 1_000_000, totalWithholding: 207_600, totalNet: 792_400 });
    const [od, bq] = (await entriesOf(S)).filter((e: any) => e.pieceRef === 'F1');
    const a = 'Distribution de dividendes';
    expect(od.lines).toEqual([
      L('120', 300_000, 0, a),
      L('106', 700_000, 0, a),
      ...order.map((id) => L('457', 0, exp[id].gross, a, id)),
      ...order.flatMap((id) => exp[id].withholding.flatMap((w: any) => [L('457', w.amount, 0, a, id), L('442', 0, w.amount, a)])),
    ]);
    const b = 'Paiement de dividendes';
    expect(bq.lines).toEqual([...order.map((id) => L('457', exp[id].net, 0, b, id)), L('512', 0, 792_400, b)]);
    const he = (await entriesOf(hf)).find((e: any) => e.id === r.body.entryIds[2]);
    expect(he.lines).toEqual([L('512', 200_000, 0, 'Dividendes reçus'), L('761', 0, 200_000, 'Dividendes reçus', S)]);
    // 2025: social 17.2 %, all from 106 (120 balance is 0 on that date); US Inc not yet an owner
    const r2 = await div(S, { date: '2025-06-01', amount: 10_000, pieceRef: 'F2' });
    expect(r2.status).toBe(201);
    expect(r2.body.recipients.find((x: any) => x.entityId === marie).withholding).toEqual([
      { kind: 'pfnl', rate: '12.8', amount: 640 },
      { kind: 'social', rate: '17.2', amount: 860 },
    ]);
    expect(r2.body.recipients.length).toBe(3);
    const od2 = (await entriesOf(S)).find((e: any) => e.id === r2.body.entryIds[0]);
    expect(od2.lines[0]).toEqual(L('106', 9_000, 0, a));
    expect((await call('GET', `/entities/${S}/dividends`)).body.map((d: any) => d.pieceRef)).toEqual(['F2', 'F1']);
  });
});

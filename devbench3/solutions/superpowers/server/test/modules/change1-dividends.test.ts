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

type HH = Awaited<ReturnType<typeof setupHousehold>>;

async function entity(h: HH, name: string, type: string, residence: string | null, books?: { framework: 'ru' | 'fr'; currency: string }) {
  const taxId = books?.framework === 'fr' ? '732829320' : null;
  const r = await ts.api('POST', `${h.H}/entities`, { name, type, taxId, residence }, h.token);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const E = `${h.H}/entities/${r.body.id}`;
  if (books) expect((await ts.api('PUT', `${E}/books`, books, h.token)).status).toBe(200);
  return { id: r.body.id as string, E };
}

async function own(h: HH, ownerId: string, ownedId: string, percent: string, from = '2020-01-01', to: string | null = null) {
  const r = await ts.api('POST', `${h.H}/ownerships`, { ownerId, ownedId, percent, from, to }, h.token);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}

async function post(h: HH, E: string, lines: Array<[string, number, number]>, date = '2026-01-10', journal = 'OD') {
  const r = await ts.api(
    'POST',
    `${E}/entries`,
    { date, journal, label: 'x', pieceRef: 'P', lines: lines.map(([account, debit, credit]) => ({ account, debit, credit, label: 'x', partnerId: null })) },
    h.token,
  );
  expect(r.status, JSON.stringify(r.body)).toBe(201);
}

const entries = async (h: HH, E: string) => (await ts.api('GET', `${E}/entries`, undefined, h.token)).body as any[];
const div = (o: Record<string, unknown> = {}) => ({ date: '2026-06-01', amount: 1000000, pieceRef: 'D1', ...o });
const RU_CODES = new Set(['84', '75', '51', '91.01', '68.01', '68.04']);
// CHANGE2 §3: every line carries currency (books currency: ru tests use RUB books, fr — EUR) and currencyAmount
const line = (account: string, debit: number, credit: number, label: string, partnerId: string | null = null) =>
  ({ account, debit, credit, label, partnerId, currency: RU_CODES.has(account) ? 'RUB' : 'EUR', currencyAmount: debit || credit });

async function expectErr(h: HH, E: string, body: unknown, status: number, error: Record<string, unknown>, watch: string[]) {
  const before = await Promise.all(watch.map((w) => entries(h, w)));
  const r = await ts.api('POST', `${E}/dividends`, body, h.token);
  expect(r.status, JSON.stringify(r.body)).toBe(status);
  expect(r.body.error).toMatchObject(error);
  const after = await Promise.all(watch.map((w) => entries(h, w)));
  expect(after.map((x) => x.length)).toEqual(before.map((x) => x.length));
  expect((await ts.api('GET', `${E}/dividends`, undefined, h.token)).body).toEqual([]);
}

describe('dividends (CHANGE.md §3)', () => {
  it('ru payer: individual RU + llc RU held 365 days; entries, recipient entry, list', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const I = await entity(h, 'Ivan', 'individual', 'RU');
    const L = await entity(h, 'Holding', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    await post(h, P.E, [['51', 10000000, 0], ['84', 0, 10000000]]);
    // two edges of Ivan summed: 15.5 + 24.5 = 40
    await own(h, I.id, P.id, '15.5');
    await own(h, I.id, P.id, '24.5', '2026-01-01');
    await own(h, L.id, P.id, '60', '2025-01-01');
    // inactive on date — ignored
    await own(h, I.id, P.id, '10', '2020-01-01', '2025-12-31');

    const r = await ts.api('POST', `${P.E}/dividends`, div(), h.token);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const recI = {
      entityId: I.id, percent: '40', gross: 400000,
      withholding: [{ kind: 'ndfl', rate: '13', amount: 52000 }], net: 348000,
      basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'],
    };
    const recL = {
      entityId: L.id, percent: '60', gross: 600000,
      withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], net: 600000,
      basis: ['НК РФ ст. 284 п. 3 пп. 1'],
    };
    const recs = [recI, recL].sort((a, b) => (a.entityId < b.entityId ? -1 : 1));
    expect(r.body).toEqual({
      id: expect.any(String), entityId: P.id, date: '2026-06-01', amount: 1000000, pieceRef: 'D1',
      recipients: recs, totalGross: 1000000, totalWithholding: 52000, totalNet: 948000,
      entryIds: [expect.any(String), expect.any(String), expect.any(String)],
    });

    const pe = await entries(h, P.E);
    expect(pe).toHaveLength(3);
    const [e1, e2] = pe.slice(1);
    expect(r.body.entryIds.slice(0, 2)).toEqual([e1.id, e2.id]);
    const A = 'Начисление дивидендов';
    expect(e1).toMatchObject({ date: '2026-06-01', journal: 'OD', label: A, pieceRef: 'D1', number: 2, reversalOf: null });
    expect(e1.lines).toEqual([
      line('84', 1000000, 0, A),
      ...recs.map((x) => line('75', 0, x.gross, A, x.entityId)),
      line('75', 52000, 0, A, I.id),
      line('68.01', 0, 52000, A),
    ]);
    const B = 'Выплата дивидендов';
    expect(e2).toMatchObject({ date: '2026-06-01', journal: 'BQ', label: B, pieceRef: 'D1', number: 3 });
    expect(e2.lines).toEqual([...recs.map((x) => line('75', x.net, 0, B, x.entityId)), line('51', 0, 948000, B)]);

    const le = await entries(h, L.E);
    expect(le).toHaveLength(1);
    expect(le[0].id).toBe(r.body.entryIds[2]);
    const C = 'Дивиденды получены';
    expect(le[0]).toMatchObject({ entityId: L.id, date: '2026-06-01', journal: 'BQ', label: C, pieceRef: 'D1', number: 1 });
    expect(le[0].lines).toEqual([line('51', 600000, 0, C), line('91.01', 0, 600000, C, P.id)]);

    // list sorted by date, then creation order
    const r2 = await ts.api('POST', `${P.E}/dividends`, div({ date: '2026-03-01', amount: 100, pieceRef: 'D2' }), h.token);
    expect(r2.status).toBe(201);
    const r3 = await ts.api('POST', `${P.E}/dividends`, div({ amount: 100, pieceRef: 'D3' }), h.token);
    expect(r3.status).toBe(201);
    const list = await ts.api('GET', `${P.E}/dividends`, undefined, h.token);
    expect(list.status).toBe(200);
    expect(list.body.map((d: any) => d.pieceRef)).toEqual(['D2', 'D1', 'D3']);
    expect(list.body[1]).toEqual(r.body);
    expect((await ts.api('GET', `${L.E}/dividends`, undefined, h.token)).body).toEqual([]);
  });

  it('ru: llc held < 365 days → 13 %, foreign llc → 15 %, foreign individual → 15 % rounded to rubles', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const L = await entity(h, 'Young', 'llc', 'RU');
    const C = await entity(h, 'Cyprus', 'llc', 'CY');
    const D = await entity(h, 'Hans', 'individual', 'DE');
    await post(h, P.E, [['51', 10000000, 0], ['84', 0, 10000000]]);
    await own(h, L.id, P.id, '60', '2025-06-02'); // date − 365 = 2025-06-01 → not held that day
    await own(h, C.id, P.id, '30');
    await own(h, D.id, P.id, '10');
    const r = await ts.api('POST', `${P.E}/dividends`, div({ amount: 1000003 }), h.token);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const by = (id: string) => r.body.recipients.find((x: any) => x.entityId === id);
    // 60 %: gross R(600001.8) = 600002, 13 % = 78000.26 → 78000
    expect(by(L.id)).toMatchObject({ gross: 600002, withholding: [{ kind: 'profit_tax', rate: '13', amount: 78000 }], net: 522002, basis: ['НК РФ ст. 284 п. 3 пп. 2'] });
    // 30 %: gross R(300000.9) = 300001, 15 % = 45000.15 → 45000
    expect(by(C.id)).toMatchObject({ gross: 300001, withholding: [{ kind: 'profit_tax', rate: '15', amount: 45000 }], net: 255001, basis: ['НК РФ ст. 284 п. 3 пп. 3'] });
    // 10 %: gross R(100000.3) = 100000, 15 % = 15000 → Rr 15000
    expect(by(D.id)).toMatchObject({ gross: 100000, withholding: [{ kind: 'ndfl', rate: '15', amount: 15000 }], net: 85000, basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] });
    expect(r.body).toMatchObject({ totalGross: 1000003, totalWithholding: 138000, totalNet: 862003 });
    // no recipient books → only the payer's 2 entries
    expect(r.body.entryIds).toHaveLength(2);
  });

  it('ru NDFL is cumulative per recipient over all ru payers of the household in the year', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P1 = await entity(h, 'P1', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const P2 = await entity(h, 'P2', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const I = await entity(h, 'Ivan', 'individual', 'RU');
    await post(h, P1.E, [['51', 1000000000, 0], ['84', 0, 1000000000]]);
    await post(h, P2.E, [['51', 1000000000, 0], ['84', 0, 1000000000]]);
    await own(h, I.id, P1.id, '100');
    await own(h, I.id, P2.id, '100');
    const ndfl = async (E: string, amount: number, date = '2026-06-01') => {
      const r = await ts.api('POST', `${E}/dividends`, div({ amount, date }), h.token);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.recipients[0].withholding[0];
    };
    // B = 0, 2 000 000 ₽ → 13 % = 26 000 000
    expect(await ndfl(P1.E, 200000000)).toEqual({ kind: 'ndfl', rate: '13', amount: 26000000 });
    // other year does not count, but is not counted in 2026 either
    expect(await ndfl(P1.E, 100, '2027-01-10')).toEqual({ kind: 'ndfl', rate: '13', amount: 0 });
    // B = 200 000 000; B + g = 300 000 400: T = 31 200 000 + 9 000 060 = 40 200 060 → Rr 40 200 100; − 26 000 000
    expect(await ndfl(P2.E, 100000400)).toEqual({ kind: 'ndfl', rate: '13/15', amount: 14200100 });
    // B = 300 000 400 ≥ 240 000 000: T(B + 1000) = 40 200 210 → Rr 40 200 200; − 40 200 100 = 100
    expect(await ndfl(P1.E, 1000, '2026-12-31')).toEqual({ kind: 'ndfl', rate: '15', amount: 100 });
  });

  it('fr payer: 120 partially, 106 the rest; individual FR 2026, llc DE', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const F = await entity(h, 'SAS', 'llc', 'FR', { framework: 'fr', currency: 'EUR' });
    const I = await entity(h, 'Jean', 'individual', 'FR');
    const G = await entity(h, 'GmbH', 'llc', 'DE');
    await post(h, F.E, [['512', 1300000, 0], ['120', 0, 300000], ['106', 0, 1000000]]);
    await own(h, I.id, F.id, '70');
    await own(h, G.id, F.id, '30');
    const r = await ts.api('POST', `${F.E}/dividends`, div(), h.token);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const recI = {
      entityId: I.id, percent: '70', gross: 700000,
      withholding: [{ kind: 'pfnl', rate: '12.8', amount: 89600 }, { kind: 'social', rate: '18.6', amount: 130200 }],
      net: 480200, basis: ['CGI art. 117 quater', 'CSS art. L136-8'],
    };
    const recG = {
      entityId: G.id, percent: '30', gross: 300000, withholding: [{ kind: 'wht', rate: '25', amount: 75000 }],
      net: 225000, basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'],
    };
    const recs = [recI, recG].sort((a, b) => (a.entityId < b.entityId ? -1 : 1));
    expect(r.body).toMatchObject({ recipients: recs, totalGross: 1000000, totalWithholding: 294800, totalNet: 705200 });
    expect(r.body.entryIds).toHaveLength(2);
    const [, e1, e2] = await entries(h, F.E);
    const A = 'Distribution de dividendes';
    expect(e1).toMatchObject({ journal: 'OD', label: A, pieceRef: 'D1' });
    const wl = (x: typeof recI | typeof recG) => x.withholding.flatMap((w) => [line('457', w.amount, 0, A, x.entityId), line('442', 0, w.amount, A)]);
    expect(e1.lines).toEqual([
      line('120', 300000, 0, A),
      line('106', 700000, 0, A),
      ...recs.map((x) => line('457', 0, x.gross, A, x.entityId)),
      ...recs.flatMap(wl),
    ]);
    const B = 'Paiement de dividendes';
    expect(e2).toMatchObject({ journal: 'BQ', label: B });
    expect(e2.lines).toEqual([...recs.map((x) => line('457', x.net, 0, B, x.entityId)), line('512', 0, 705200, B)]);
  });

  it('fr: 120 balance ≥ Σgross → no 106 line; recipient FR llc with books gets 512/761; 2025 social 17.2', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const F = await entity(h, 'SAS', 'llc', 'FR', { framework: 'fr', currency: 'EUR' });
    const S = await entity(h, 'Holding', 'llc', 'FR', { framework: 'fr', currency: 'EUR' });
    const I = await entity(h, 'Jean', 'individual', 'FR');
    await post(h, F.E, [['512', 2000000, 0], ['120', 0, 2000000]], '2025-01-10');
    await own(h, S.id, F.id, '50');
    await own(h, I.id, F.id, '50');
    const r = await ts.api('POST', `${F.E}/dividends`, div({ date: '2025-06-01', amount: 100000 }), h.token);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const by = (id: string) => r.body.recipients.find((x: any) => x.entityId === id);
    expect(by(S.id)).toMatchObject({ gross: 50000, withholding: [], net: 50000, basis: ['CGI art. 119 bis 2'] });
    expect(by(I.id).withholding).toEqual([{ kind: 'pfnl', rate: '12.8', amount: 6400 }, { kind: 'social', rate: '17.2', amount: 8600 }]);
    const [, e1] = await entries(h, F.E);
    expect(e1.lines[0]).toEqual(line('120', 100000, 0, 'Distribution de dividendes'));
    expect(e1.lines.some((l: any) => l.account === '106')).toBe(false);
    const se = await entries(h, S.E);
    expect(se.map((e: any) => e.id)).toEqual([r.body.entryIds[2]]);
    const C = 'Dividendes reçus';
    expect(se[0]).toMatchObject({ journal: 'BQ', label: C, date: '2025-06-01', pieceRef: 'D1' });
    expect(se[0].lines).toEqual([line('512', 50000, 0, C), line('761', 0, 50000, C, F.id)]);
  });

  it('zero gross: no zero lines, no empty entries', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const I = await entity(h, 'Ivan', 'individual', 'RU');
    const L = await entity(h, 'Small', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    await post(h, P.E, [['51', 100, 0], ['84', 0, 100]]);
    await own(h, L.id, P.id, '10');
    // only a 10 % owner, amount 1 → gross R(0.1) = 0 → nothing to post
    const z = await ts.api('POST', `${P.E}/dividends`, div({ amount: 1 }), h.token);
    expect(z.status, JSON.stringify(z.body)).toBe(201);
    expect(z.body).toMatchObject({ totalGross: 0, totalWithholding: 0, totalNet: 0, entryIds: [] });
    expect(z.body.recipients).toEqual([{ entityId: L.id, percent: '10', gross: 0, withholding: [{ kind: 'profit_tax', rate: '13', amount: 0 }], net: 0, basis: ['НК РФ ст. 284 п. 3 пп. 2'] }]);
    expect(await entries(h, P.E)).toHaveLength(1);
    expect(await entries(h, L.E)).toHaveLength(0);

    // + 90 % individual: gross R(0.9) = 1, NDFL Rr(0.13) = 0
    await own(h, I.id, P.id, '90');
    const r = await ts.api('POST', `${P.E}/dividends`, div({ amount: 1, pieceRef: 'D2' }), h.token);
    expect(r.status).toBe(201);
    expect(r.body.entryIds).toHaveLength(2);
    expect(r.body).toMatchObject({ totalGross: 1, totalWithholding: 0, totalNet: 1 });
    const [, e1, e2] = await entries(h, P.E);
    const A = 'Начисление дивидендов';
    const B = 'Выплата дивидендов';
    expect(e1.lines).toEqual([line('84', 1, 0, A), line('75', 0, 1, A, I.id)]);
    expect(e2.lines).toEqual([line('75', 1, 0, B, I.id), line('51', 0, 1, B)]);
    expect(await entries(h, L.E)).toHaveLength(0);
  });

  it('error order; nothing is created on error', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const I = await entity(h, 'Ivan', 'individual', null);
    const L = await entity(h, 'Holding', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const W = [P.E, L.E];

    // 404: no books / unknown entity
    expect((await ts.api('POST', `${h.H}/entities/${I.id}/dividends`, div(), h.token)).status).toBe(404);
    expect((await ts.api('GET', `${h.H}/entities/${I.id}/dividends`, undefined, h.token)).status).toBe(404);
    expect((await ts.api('POST', `${h.H}/entities/nope/dividends`, div(), h.token)).status).toBe(404);

    for (const bad of [
      div({ date: '2026-02-30' }), div({ date: undefined }), div({ amount: 0 }), div({ amount: -1 }), div({ amount: 1.5 }), div({ amount: '100' }),
      div({ amount: 2 ** 53 }), div({ pieceRef: '' }), div({ pieceRef: 'a|b' }), div({ pieceRef: 'a\nb' }), div({ pieceRef: 'x'.repeat(51) }), div({ pieceRef: 5 }),
    ]) {
      await expectErr(h, P.E, bad, 400, { code: 'VALIDATION' }, W);
    }
    // NO_OWNERS (no ownerships at all; one expired before date)
    await expectErr(h, P.E, div(), 422, { code: 'NO_OWNERS' }, W);
    await own(h, I.id, P.id, '60', '2020-01-01', '2026-05-31');
    await expectErr(h, P.E, div(), 422, { code: 'NO_OWNERS' }, W);
    await own(h, I.id, P.id, '60', '2026-06-01');
    await own(h, L.id, P.id, '40');
    // INSUFFICIENT_PROFIT: no profit at all, then 500 000 (+ profit after date which does not count)
    await expectErr(h, P.E, div(), 422, { code: 'INSUFFICIENT_PROFIT', available: 0 }, W);
    await post(h, P.E, [['51', 500000, 0], ['84', 0, 500000]], '2026-05-01');
    await post(h, P.E, [['51', 9000000, 0], ['84', 0, 9000000]], '2026-06-02');
    await expectErr(h, P.E, div(), 422, { code: 'INSUFFICIENT_PROFIT', available: 500000 }, W);
    await expectErr(h, P.E, div({ amount: 833334 }), 422, { code: 'INSUFFICIENT_PROFIT', available: 500000 }, W);
    await post(h, P.E, [['51', 600000, 0], ['84', 0, 600000]], '2026-05-02');
    // RESIDENCE_REQUIRED: Ivan has none
    await expectErr(h, P.E, div(), 422, { code: 'RESIDENCE_REQUIRED', entityId: I.id }, W);
    expect((await ts.api('PATCH', `${h.H}/entities/${I.id}`, { residence: 'RU' }, h.token)).status).toBe(200);
    const ok = await ts.api('POST', `${P.E}/dividends`, div(), h.token);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect(ok.body.entryIds).toHaveLength(3);

    // subaccount of 84 counts in available; 84 itself is then not a leaf
    const h3 = await setupHousehold(ts, 'RUB');
    const P3 = await entity(h3, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const I3 = await entity(h3, 'Ivan', 'individual', 'RU');
    await own(h3, I3.id, P3.id, '100');
    expect((await ts.api('POST', `${P3.E}/chart`, { code: '84.01', name: 'Нераспр.' }, h3.token)).status).toBe(201);
    await post(h3, P3.E, [['51', 1000000, 0], ['84.01', 0, 1000000]]);
    await expectErr(h3, P3.E, div({ amount: 1000001 }), 422, { code: 'INSUFFICIENT_PROFIT', available: 1000000 }, [P3.E]);
    await expectErr(h3, P3.E, div(), 422, { code: 'ACCOUNT_NOT_LEAF', account: '84' }, [P3.E]);
  });

  it('YEAR_CLOSED (payer, recipient with an entry) and ACCOUNT_NOT_LEAF on 75 / recipient 91.01', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const L = await entity(h, 'Holding', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const W = [P.E, L.E];
    await post(h, P.E, [['51', 5000000, 0], ['84', 0, 5000000]], '2025-01-10');
    await own(h, L.id, P.id, '100');
    expect((await ts.api('POST', `${P.E}/close-year`, { year: 2025 }, h.token)).status).toBe(200);
    await expectErr(h, P.E, div({ date: '2025-06-01' }), 409, { code: 'YEAR_CLOSED' }, W);
    // recipient's closed year (it gets an entry)
    expect((await ts.api('POST', `${L.E}/close-year`, { year: 2026 }, h.token)).status).toBe(200);
    await expectErr(h, P.E, div(), 409, { code: 'YEAR_CLOSED' }, W);

    const h2 = await setupHousehold(ts, 'RUB');
    const P2 = await entity(h2, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const L2 = await entity(h2, 'Holding', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const W2 = [P2.E, L2.E];
    await post(h2, P2.E, [['51', 5000000, 0], ['84', 0, 5000000]]);
    await own(h2, L2.id, P2.id, '100');
    expect((await ts.api('POST', `${L2.E}/chart`, { code: '91.01.01', name: 'Дивиденды' }, h2.token)).status).toBe(201);
    await expectErr(h2, P2.E, div(), 422, { code: 'ACCOUNT_NOT_LEAF', account: '91.01' }, W2);
    expect((await ts.api('POST', `${P2.E}/chart`, { code: '75.01', name: 'Учредители' }, h2.token)).status).toBe(201);
    await expectErr(h2, P2.E, div(), 422, { code: 'ACCOUNT_NOT_LEAF', account: '75' }, W2);
  });

  it('currency and fr year checks come before recipients', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'USD' });
    await expectErr(h, P.E, div(), 422, { code: 'UNSUPPORTED' }, [P.E]);
    await expectErr(h, P.E, div({ amount: 0 }), 400, { code: 'VALIDATION' }, [P.E]);
    // (fr books are always EUR — validateBooks rejects other currencies)
    const F2 = await entity(h, 'SAS2', 'llc', 'FR', { framework: 'fr', currency: 'EUR' });
    await expectErr(h, F2.E, div({ date: '2024-12-31' }), 422, { code: 'UNSUPPORTED_YEAR' }, [F2.E]);
    await expectErr(h, F2.E, div({ date: '2025-01-01' }), 422, { code: 'NO_OWNERS' }, [F2.E]);
  });

  it('access: editor/viewer 403 on POST, restricted member 404', async () => {
    const h = await setupHousehold(ts, 'RUB');
    setFamilyPlan(ts, h.hid);
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const other = await entity(h, 'Other', 'llc', 'RU');
    const ed = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: ed.user.email, role: 'editor' }, h.token);
    const v = await ts.register();
    await ts.api('POST', `${h.H}/members`, { email: v.user.email, role: 'viewer' }, h.token);
    expect((await ts.api('POST', `${P.E}/dividends`, div(), ed.token)).status).toBe(403);
    expect((await ts.api('POST', `${P.E}/dividends`, div(), v.token)).status).toBe(403);
    expect((await ts.api('GET', `${P.E}/dividends`, undefined, ed.token)).status).toBe(200);
    expect((await ts.api('GET', `${P.E}/dividends`, undefined, v.token)).status).toBe(200);
    expect((await ts.api('PUT', `${h.H}/members/${ed.user.id}/access`, { accounts: 'all', entities: [other.id] }, h.token)).status).toBe(200);
    expect((await ts.api('GET', `${P.E}/dividends`, undefined, ed.token)).status).toBe(404);
  });

  it('backup → restore keeps dividends with remapped ids', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const P = await entity(h, 'Payer', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    const L = await entity(h, 'Holding', 'llc', 'RU', { framework: 'ru', currency: 'RUB' });
    await post(h, P.E, [['51', 5000000, 0], ['84', 0, 5000000]]);
    await own(h, L.id, P.id, '100');
    const d = (await ts.api('POST', `${P.E}/dividends`, div(), h.token)).body;
    expect(d.entryIds).toHaveLength(3);
    const bk = await ts.api('GET', `${h.H}/backup`, undefined, h.token);
    expect(bk.status).toBe(200);
    expect(bk.body.dividends).toEqual([d]);

    const rs = await ts.api('POST', '/api/households/restore', bk.body, h.token);
    expect(rs.status, JSON.stringify(rs.body)).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const ents = (await ts.api('GET', `${H2}/entities`, undefined, h.token)).body as any[];
    const P2 = ents.find((e) => e.name === 'Payer').id;
    const L2 = ents.find((e) => e.name === 'Holding').id;
    const list = (await ts.api('GET', `${H2}/entities/${P2}/dividends`, undefined, h.token)).body;
    expect(list).toHaveLength(1);
    const d2 = list[0];
    expect(d2.id).not.toBe(d.id);
    expect(d2).toEqual({ ...d, id: d2.id, entityId: P2, recipients: [{ ...d.recipients[0], entityId: L2 }], entryIds: d2.entryIds });
    const pe = (await ts.api('GET', `${H2}/entities/${P2}/entries`, undefined, h.token)).body as any[];
    const le = (await ts.api('GET', `${H2}/entities/${L2}/entries`, undefined, h.token)).body as any[];
    expect(d2.entryIds).toEqual([pe[1].id, pe[2].id, le[0].id]);

    const bad = structuredClone(bk.body);
    bad.dividends[0].entryIds[1] = 'dangling';
    const rb = await ts.api('POST', '/api/households/restore', bad, h.token);
    expect(rb.status).toBe(400);
    expect(rb.body.error.code).toBe('VALIDATION');
    const bad2 = structuredClone(bk.body);
    bad2.dividends[0].recipients[0].entityId = 'dangling';
    expect((await ts.api('POST', '/api/households/restore', bad2, h.token)).status).toBe(400);
  });
});

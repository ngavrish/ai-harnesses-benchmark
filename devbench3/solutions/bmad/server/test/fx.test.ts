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

async function entity(u: U, H: string, name: string, taxId: string | null = null): Promise<string> {
  const r = await u.post(`${H}/entities`, { name, type: 'llc', taxId });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

const line = (account: string, debit: number, credit: number, extra: Record<string, unknown> = {}) => ({ account, debit, credit, ...extra });
const entry = (date: string, lines: unknown[], journal = 'OD', label = 'Op', pieceRef = 'P1') => ({ date, journal, label, pieceRef, lines });

async function setup(base: string) {
  const r = await newHousehold(ts.base, base);
  familyPlan(r.hid);
  return r;
}

describe('currency sub-accounts and entries (ru)', () => {
  it('chart currency, conversion, check order, reversal, balances, revaluation, access', async () => {
    const { u, H, hid } = await setup('RUB');
    const ru = await entity(u, H, 'OOO');
    const E = `${H}/entities/${ru}`;
    expect((await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);

    // §2 chart
    const c1 = await u.post(`${E}/chart`, { code: '52.01', name: 'USD account', currency: 'USD' });
    expect(c1.status).toBe(201);
    expect(c1.body).toEqual({ code: '52.01', name: 'USD account', custom: true, currency: 'USD' });
    for (const bad of [
      { code: '51.01', name: 'x', currency: 'USD' },
      { code: '52.02', name: 'x', currency: 'RUB' },
      { code: '52.02', name: 'x', currency: 'usd' },
      { code: '52.02', name: 'x', currency: 12 },
      { code: '52.01', name: 'x', currency: 'usd' },
    ]) expect((await u.post(`${E}/chart`, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await u.post(`${E}/chart`, { code: '52.02', name: 'JPY', currency: 'JPY' })).status).toBe(201);
    expect((await u.post(`${E}/chart`, { code: '62.01', name: 'Plain', currency: null })).body).toEqual({ code: '62.01', name: 'Plain', custom: true });
    const chart = (await u.get(`${E}/chart`)).body;
    expect(chart.find((a: any) => a.code === '52.01')).toEqual({ code: '52.01', name: 'USD account', custom: true, currency: 'USD' });
    expect(chart.find((a: any) => a.code === '62.01')).toEqual({ code: '62.01', name: 'Plain', custom: true });
    expect(chart.find((a: any) => a.code === '52')).toEqual({ code: '52', name: 'Валютные счета', custom: false });

    // §3 entries: no rate → RATE_MISSING
    const miss = await u.post(`${E}/entries`, entry('2026-03-01', [line('52.01', 100000, 0), line('80', 0, 9000000)]));
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-03-01' });
    // structural VALIDATION comes first
    expect((await u.post(`${E}/entries`, entry('2026-03-01', [line('52.01', 100000, 0), line('80', 0, 0)]))).status).toBe(400);
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '90' });
    await u.put(`${H}/rates/JPY/2026-01-01`, { rate: '0.004' });
    // 1000.00 USD at 90
    const e1 = await u.post(`${E}/entries`, entry('2026-03-01', [line('52.01', 100000, 0), line('80', 0, 9000000)]));
    expect(e1.status, JSON.stringify(e1.body)).toBe(201);
    expect(e1.body.lines).toEqual([
      { account: '52.01', debit: 9000000, credit: 0, label: 'Op', partnerId: null, currency: 'USD', currencyAmount: 100000 },
      { account: '80', debit: 0, credit: 9000000, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 9000000 },
    ]);
    // converted to zero → VALIDATION (before UNBALANCED)
    const z = await u.post(`${E}/entries`, entry('2026-03-01', [line('52.02', 1, 0), line('80', 0, 5)]));
    expect(z.status).toBe(400);
    // UNBALANCED in book currency
    const small = await u.post(`${E}/entries`, entry('2026-03-01', [line('52.01', 100, 0), line('80', 0, 9000)]));
    expect(small.status).toBe(201);
    const ub2 = await u.post(`${E}/entries`, entry('2026-03-01', [line('52.01', 100, 0), line('80', 0, 8000)]));
    expect(ub2.status).toBe(422);
    expect(ub2.body.error).toMatchObject({ code: 'UNBALANCED', difference: 1000 });
    // reversal copies currency fields without reconversion
    await u.put(`${H}/rates/USD/2026-03-02`, { rate: '91.5' });
    const rid = small.body.id as string;
    const rev = await u.post(`${E}/entries/${rid}/reverse`, { date: '2026-03-03' });
    expect(rev.status).toBe(201);
    expect(rev.body.lines).toEqual([
      { account: '52.01', debit: 0, credit: 9000, label: 'Op', partnerId: null, currency: 'USD', currencyAmount: 100 },
      { account: '80', debit: 9000, credit: 0, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 9000 },
    ]);
    // spend 20.00 USD at 92
    await u.put(`${H}/rates/USD/2026-06-01`, { rate: '92' });
    expect((await u.post(`${E}/entries`, entry('2026-06-01', [line('60', 184000, 0), line('52.01', 0, 2000)]))).status).toBe(201);

    // balances
    expect((await u.get(`${E}/currency-balances`)).status).toBe(400);
    expect((await u.get(`${E}/currency-balances?date=2026-13-01`)).status).toBe(400);
    expect((await u.get(`${E}/currency-balances?date=2026-02-28`)).body).toEqual([]);
    expect((await u.get(`${E}/currency-balances?date=2026-12-31`)).body).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 98000, bookBalance: 8816000 },
    ]);

    // §4 ru revaluation: 980.00 USD at 95 = 9310000 → +494000
    const viewer = await newUser(ts.base);
    await u.post(`${H}/members`, { email: viewer.email, role: 'viewer' });
    expect((await viewer.post(`${E}/fx-revaluation`, { date: '2026-12-31' })).status).toBe(403);
    expect((await viewer.get(`${E}/currency-balances?date=2026-12-31`)).status).toBe(200);
    expect((await u.post(`${H}/entities/${crypto.randomUUID()}/fx-revaluation`, { date: '2026-12-31' })).status).toBe(404);
    expect((await u.post(`${E}/fx-revaluation`, { date: '2026-02-30' })).status).toBe(400);
    await u.put(`${H}/rates/USD/2026-12-01`, { rate: '95' });
    const rv = await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' });
    expect(rv.status, JSON.stringify(rv.body)).toBe(200);
    expect(rv.body).toEqual({
      date: '2026-12-31',
      accounts: [{ account: '52.01', currency: 'USD', currencyBalance: 98000, bookBalance: 8816000, revalued: 9310000, difference: 494000 }],
      entryIds: [rv.body.entryIds[0]],
    });
    const re = (await u.get(`${E}/entries/${rv.body.entryIds[0]}`)).body;
    const L = 'Переоценка валютных статей';
    expect(re).toMatchObject({ journal: 'OD', date: '2026-12-31', label: L, pieceRef: 'FX20261231', reversalOf: null });
    expect(re.lines).toEqual([
      { account: '52.01', debit: 494000, credit: 0, label: L, partnerId: null, currency: 'USD', currencyAmount: 0 },
      { account: '91.01', debit: 0, credit: 494000, label: L, partnerId: null, currency: 'RUB', currencyAmount: 494000 },
    ]);
    // repeat: zero differences, no entries
    const again = await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' });
    expect(again.body.entryIds).toEqual([]);
    expect(again.body.accounts[0]).toMatchObject({ bookBalance: 9310000, revalued: 9310000, difference: 0 });
    // negative difference → Д 91.02 / К account
    await u.put(`${H}/rates/USD/2027-01-15`, { rate: '94' });
    const neg = await u.post(`${E}/fx-revaluation`, { date: '2027-01-31' });
    expect(neg.body.accounts[0]).toMatchObject({ revalued: 9212000, difference: -98000 });
    const ne = (await u.get(`${E}/entries/${neg.body.entryIds[0]}`)).body;
    expect(ne.pieceRef).toBe('FX20270131');
    expect(ne.lines.map((l: any) => [l.account, l.debit, l.credit, l.currencyAmount])).toEqual([['91.02', 98000, 0, 98000], ['52.01', 0, 98000, 0]]);
    // trial balance uses book amounts
    const tb = (await u.get(`${E}/trial-balance?from=2026-01-01&to=2027-12-31`)).body;
    expect(tb.rows.find((r: any) => r.code === '52.01')).toMatchObject({ closingDebit: 9212000 });

    // a JPY line; before any currency-account line exists, revaluation lists no accounts and creates nothing
    expect((await u.post(`${E}/entries`, entry('2026-04-01', [line('52.02', 1000000, 0), line('80', 0, 4000)]))).status).toBe(201);
    const count = (await u.get(`${E}/entries`)).body.length;
    const rm = await u.post(`${E}/fx-revaluation`, { date: '2025-12-31' });
    expect(rm.body).toMatchObject({ date: '2025-12-31', accounts: [], entryIds: [] });
    // year closed only matters when an entry would be created
    expect((await u.post(`${E}/close-year`, { year: 2026 })).status).toBe(200);
    expect((await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' })).body.entryIds).toEqual([]);
    await u.put(`${H}/rates/USD/2026-12-31`, { rate: '96' });
    const yc = await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' });
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
    // missing rate for one listed account (JPY) → RATE_MISSING, nothing written
    db().run("DELETE FROM rates WHERE hid = ? AND currency = 'JPY'", hid);
    const rm2 = await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' });
    expect(rm2.status).toBe(422);
    expect(rm2.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'JPY', date: '2026-12-31' });
    expect((await u.get(`${E}/entries`)).body.length).toBe(count + 2); // close-year entries only
  });
});

describe('fr revaluation', () => {
  it('NOT_YEAR_END, écarts de conversion, provision, extourne, FEC, leaves', async () => {
    const { u, H } = await setup('EUR');
    const fr = await entity(u, H, 'SAS', '443061841');
    const E = `${H}/entities/${fr}`;
    expect((await u.put(`${E}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    const codes = (await u.get(`${E}/chart`)).body.map((a: any) => a.code);
    for (const c of ['1515', '476', '477', '666', '6865', '766']) expect(codes).toContain(c);
    expect((await u.post(`${E}/chart`, { code: '5301', name: 'x', currency: 'USD' })).status).toBe(400); // 530 not allowed
    for (const [code, name] of [['4011', 'Supplier USD'], ['4111', 'Client USD'], ['5121', 'Bank USD']]) {
      expect((await u.post(`${E}/chart`, { code, name, currency: 'USD' })).status).toBe(201);
    }
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '0.9' });
    const post = async (lines: unknown[]) => {
      const r = await u.post(`${E}/entries`, entry('2026-03-01', lines));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    };
    await post([line('5121', 100000, 0), line('101', 0, 90000)]);
    await post([line('4111', 50000, 0), line('706', 0, 45000)]);
    await post([line('606', 18000, 0), line('4011', 0, 20000)]);

    const nye = await u.post(`${E}/fx-revaluation`, { date: '2026-06-30' });
    expect(nye.status).toBe(422);
    expect(nye.body.error.code).toBe('NOT_YEAR_END');
    expect((await u.post(`${E}/fx-revaluation`, { date: 'x' })).status).toBe(400);

    await u.put(`${H}/rates/USD/2026-12-31`, { rate: '0.8' });
    const rv = await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' });
    expect(rv.status, JSON.stringify(rv.body)).toBe(200);
    expect(rv.body.accounts).toEqual([
      { account: '4011', currency: 'USD', currencyBalance: -20000, bookBalance: -18000, revalued: -16000, difference: 2000 },
      { account: '4111', currency: 'USD', currencyBalance: 50000, bookBalance: 45000, revalued: 40000, difference: -5000 },
      { account: '5121', currency: 'USD', currencyBalance: 100000, bookBalance: 90000, revalued: 80000, difference: -10000 },
    ]);
    expect(rv.body.entryIds).toHaveLength(2);
    const [e1, e2] = await Promise.all(rv.body.entryIds.map(async (id: string) => (await u.get(`${E}/entries/${id}`)).body));
    const L1 = 'Écarts de conversion';
    const L2 = 'Extourne écarts de conversion';
    expect(e1).toMatchObject({ journal: 'OD', date: '2026-12-31', label: L1, pieceRef: 'FX20261231', reversalOf: null });
    const u1 = (account: string, debit: number, credit: number, currency = 'EUR', currencyAmount = debit + credit, label = L1) =>
      ({ account, debit, credit, label, partnerId: null, currency, currencyAmount });
    expect(e1.lines).toEqual([
      u1('4011', 2000, 0, 'USD', 0), u1('477', 0, 2000),
      u1('476', 5000, 0), u1('4111', 0, 5000, 'USD', 0),
      u1('666', 10000, 0), u1('5121', 0, 10000, 'USD', 0),
      u1('6865', 5000, 0), u1('1515', 0, 5000),
    ]);
    expect(e2).toMatchObject({ journal: 'OD', date: '2027-01-01', label: L2, pieceRef: 'FX20261231', reversalOf: null });
    expect(e2.lines).toEqual([
      u1('4011', 0, 2000, 'USD', 0, L2), u1('477', 2000, 0, 'EUR', 2000, L2),
      u1('476', 0, 5000, 'EUR', 5000, L2), u1('4111', 5000, 0, 'USD', 0, L2),
    ]);
    // repeat on the same date: nothing
    expect((await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' })).body.entryIds).toEqual([]);

    // FEC: Montantdevise / Idevise only on foreign-currency lines
    expect((await u.post(`${E}/close-year`, { year: 2026 })).status).toBe(200);
    const fec = (await u.get(`${E}/fec?year=2026`)).body as string;
    const rows = fec.split('\r\n').filter(Boolean).map((r) => r.split('|'));
    const bank = rows.find((r) => r[4] === '5121' && r[11] === '900,00')!;
    expect(bank.slice(16)).toEqual(['1000,00', 'USD']);
    expect(rows.find((r) => r[4] === '101')!.slice(16)).toEqual(['', '']);
    expect(rows.find((r) => r[4] === '5121' && r[12] === '100,00')!.slice(16)).toEqual(['0,00', 'USD']);

    // leaves: a second entity whose 766 got a sub-account
    const fr2 = await entity(u, H, 'SAS2', '732829320');
    const E2 = `${H}/entities/${fr2}`;
    await u.put(`${E2}/books`, { framework: 'fr', currency: 'EUR' });
    await u.post(`${E2}/chart`, { code: '5121', name: 'Bank USD', currency: 'USD' });
    await u.post(`${E2}/chart`, { code: '7661', name: 'Gains' });
    expect((await u.post(`${E2}/entries`, entry('2026-03-01', [line('5121', 1000, 0), line('101', 0, 900)]))).status).toBe(201);
    await u.put(`${H}/rates/USD/2027-12-31`, { rate: '1' });
    const nl = await u.post(`${E2}/fx-revaluation`, { date: '2027-12-31' });
    expect(nl.status).toBe(422);
    expect(nl.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '766' });
    expect((await u.get(`${E2}/entries`)).body).toHaveLength(1);
  });

  it('extourne year closed → YEAR_CLOSED, nothing written', async () => {
    const { u, H } = await setup('EUR');
    const fr = await entity(u, H, 'SAS', '443061841');
    const E = `${H}/entities/${fr}`;
    await u.put(`${E}/books`, { framework: 'fr', currency: 'EUR' });
    await u.post(`${E}/chart`, { code: '4111', name: 'Client USD', currency: 'USD' });
    // no entries yet: 2027 can be closed directly
    expect((await u.post(`${E}/close-year`, { year: 2027 })).status).toBe(200);
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '0.9' });
    expect((await u.post(`${E}/entries`, entry('2026-03-01', [line('4111', 1000, 0), line('706', 0, 900)]))).status).toBe(201);
    await u.put(`${H}/rates/USD/2026-12-31`, { rate: '1' });
    const r = await u.post(`${E}/fx-revaluation`, { date: '2026-12-31' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('YEAR_CLOSED');
    expect((await u.get(`${E}/entries`)).body).toHaveLength(1);
  });
});

describe('consolidation in a presentation currency', () => {
  it('translation, intercompany, minority incl. translation, associates, RATE_MISSING', async () => {
    const { u, H } = await setup('EUR');
    const P = await entity(u, H, 'Parent');
    const C = await entity(u, H, 'Child');
    const A = await entity(u, H, 'Assoc');
    await u.put(`${H}/entities/${P}/books`, { framework: 'ru', currency: 'RUB' });
    await u.put(`${H}/entities/${C}/books`, { framework: 'ru', currency: 'USD' });
    await u.put(`${H}/entities/${A}/books`, { framework: 'ru', currency: 'USD' });
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: C, percent: '80', from: '2020-01-01' });
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: A, percent: '25', from: '2020-01-01' });
    const post = async (e: string, date: string, lines: unknown[]) => {
      const r = await u.post(`${H}/entities/${e}/entries`, entry(date, lines));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    };
    await post(P, '2026-02-01', [line('51', 1000000, 0), line('80', 0, 1000000)]);
    await post(P, '2026-04-01', [line('76', 100000, 0, { partnerId: C }), line('51', 0, 100000)]);
    await post(C, '2026-03-01', [line('51', 10000, 0), line('80', 0, 10000)]);
    await post(C, '2026-04-01', [line('51', 1000, 0), line('76', 0, 1000, { partnerId: P })]);
    await post(C, '2026-06-01', [line('51', 5000, 0), line('90.01', 0, 5000)]);
    await post(A, '2026-05-01', [line('51', 2000, 0), line('80', 0, 2000)]);
    await post(A, '2026-05-02', [line('51', 300, 0), line('84', 0, 300)]);

    const q = (cur: string) => u.get(`${H}/consolidation?parentId=${P}&year=2026${cur ? `&currency=${cur}` : ''}`);
    expect((await q('eur')).status).toBe(400);
    // RUB missing (checked first for the parent) at the earliest line date
    const noRub = await q('EUR');
    expect(noRub.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'RUB', date: '2026-02-01' });

    await u.put(`${H}/rates/RUB/2026-01-01`, { rate: '0.01' });
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '0.9' });
    await u.put(`${H}/rates/USD/2026-12-01`, { rate: '0.8' });
    const gbp = await q('GBP');
    expect(gbp.status).toBe(422);
    expect(gbp.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'GBP', date: '2026-02-01' });
    const res = await q('EUR');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toEqual({
      parentId: P,
      year: 2026,
      perimeter: [{ entityId: P, interest: '100.000000' }, { entityId: C, interest: '80.000000' }],
      accounts: [
        { code: '51', balance: 9000 + 12800 },
        { code: '80', balance: -10000 - 9000 },
        { code: '90.01', balance: -4500 },
      ],
      intercompany: [{ a: [P, C].sort()[0], b: [P, C].sort()[1], difference: 200 }],
      minorityInterests: [{ entityId: C, amount: 1500 }],
      totalMinority: 1500,
      currency: 'EUR',
      translation: [{ entityId: C, amount: -1500 }],
      totalTranslation: -1500,
      associates: [{ entityId: A, interest: '25.000000', equity: 1840, share: 460 }],
      totalAssociates: 460,
    });
    // default P = parent books currency; different book currencies no longer a mismatch
    const def = await q('');
    expect(def.status).toBe(200);
    expect(def.body.currency).toBe('RUB');
  });
});

describe('more FX coverage', () => {
  it('currency line when books currency ≠ household base: k = rate(USD) / rate(EUR)', async () => {
    const { u, H } = await setup('RUB');
    const fr = await entity(u, H, 'SAS', '443061841');
    const E = `${H}/entities/${fr}`;
    await u.put(`${E}/books`, { framework: 'fr', currency: 'EUR' });
    await u.post(`${E}/chart`, { code: '5121', name: 'Bank USD', currency: 'USD' });
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '90' });
    await u.put(`${H}/rates/EUR/2026-01-01`, { rate: '100' });
    // 123.45 USD × 0.9 = 111.105 EUR → R = 111.11
    const r = await u.post(`${E}/entries`, entry('2026-03-01', [line('5121', 12345, 0), line('101', 0, 11111)]));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.lines[0]).toEqual({ account: '5121', debit: 11111, credit: 0, label: 'Op', partnerId: null, currency: 'USD', currencyAmount: 12345 });
  });

  it('fr consolidation: USD subsidiary in EUR, historical eliminated line, 15 % not an associate, ru child → mismatch', async () => {
    const { u, H, hid } = await setup('EUR');
    const P = await entity(u, H, 'Parent', '443061841');
    const S = await entity(u, H, 'Sub', '732829320');
    const X = await entity(u, H, 'Minor', '552100554');
    for (const id of [P, S, X]) expect((await u.put(`${H}/entities/${id}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    // fr books are EUR through the API; a USD-books fr subsidiary is set up directly in storage
    db().run('UPDATE acc_books SET currency = ? WHERE hid = ? AND entity_id = ?', 'USD', hid, S);
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: S, percent: '75', from: '2020-01-01' });
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: X, percent: '15', from: '2020-01-01' });
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '0.9' });
    await u.put(`${H}/rates/USD/2026-06-01`, { rate: '0.85' });
    await u.put(`${H}/rates/USD/2026-12-01`, { rate: '0.8' });
    const post = async (e: string, date: string, lines: unknown[]) => {
      const r = await u.post(`${H}/entities/${e}/entries`, entry(date, lines));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    };
    await post(P, '2026-01-10', [line('512', 50000, 0), line('101', 0, 50000)]);
    await post(P, '2026-03-01', [line('606', 1700, 0, { partnerId: S }), line('512', 0, 1700)]);
    await post(S, '2026-02-01', [line('512', 10000, 0), line('101', 0, 10000)]); // 101 at 0.9 → −9000
    await post(S, '2026-03-01', [line('512', 2000, 0), line('706', 0, 2000, { partnerId: P })]); // eliminated 706 at 0.9 → −1800
    await post(S, '2026-07-01', [line('411', 4000, 0), line('706', 0, 4000)]); // 706 at 0.85 → −3400
    await post(S, '2026-07-02', [line('606', 1000, 0), line('512', 0, 1000)]); // 606 at 0.85 → 850
    await post(X, '2026-02-01', [line('512', 500, 0), line('101', 0, 500)]);
    const res = await u.get(`${H}/consolidation?parentId=${P}&year=2026&currency=EUR`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // S at 31.12 (0.8): 512 Σ 11000 → 8800, 411 4000 → 3200; S_S = −9000 − 1800 − 3400 + 850 + 8800 + 3200 = −1350
    // minority: capital = 9000 + (−1350) = 7650; 25 % → 1912.5 → 1913
    expect(res.body).toEqual({
      parentId: P,
      year: 2026,
      perimeter: [{ entityId: P, interest: '100.000000' }, { entityId: S, interest: '75.000000' }],
      accounts: [
        { code: '101', balance: -59000 },
        { code: '411', balance: 3200 },
        { code: '512', balance: 48300 + 8800 },
        { code: '606', balance: 850 },
        { code: '706', balance: -3400 },
      ],
      intercompany: [{ a: [P, S].sort()[0], b: [P, S].sort()[1], difference: 1700 - 1800 }],
      minorityInterests: [{ entityId: S, amount: 1913 }],
      totalMinority: 1913,
      currency: 'EUR',
      translation: [{ entityId: S, amount: -1350 }],
      totalTranslation: -1350,
      associates: [],
      totalAssociates: 0,
    });
    // ru child under an fr parent → CONSOLIDATION_MISMATCH
    const R = await entity(u, H, 'OOO');
    await u.put(`${H}/entities/${R}/books`, { framework: 'ru', currency: 'RUB' });
    await u.post(`${H}/ownerships`, { ownerId: P, ownedId: R, percent: '60', from: '2020-01-01' });
    const mm = await u.get(`${H}/consolidation?parentId=${P}&year=2026&currency=EUR`);
    expect(mm.status).toBe(422);
    expect(mm.body.error).toMatchObject({ code: 'CONSOLIDATION_MISMATCH', entityId: R });
  });

  it('RATE_MISSING tie on the earliest date: both B and P missing → smaller currency (P)', async () => {
    const { u, H } = await setup('EUR');
    const P = await entity(u, H, 'Parent');
    await u.put(`${H}/entities/${P}/books`, { framework: 'ru', currency: 'USD' });
    expect((await u.post(`${H}/entities/${P}/entries`, entry('2026-02-01', [line('51', 100, 0), line('80', 0, 100)]))).status).toBe(201);
    const r = await u.get(`${H}/consolidation?parentId=${P}&year=2026&currency=GBP`);
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'GBP', date: '2026-02-01' });
  });

  it('framework switch drops currency sub-accounts; re-created 52.01 is plain', async () => {
    const { u, H } = await setup('RUB');
    const e = await entity(u, H, 'OOO', '443061841');
    const E = `${H}/entities/${e}`;
    await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' });
    expect((await u.post(`${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' })).status).toBe(201);
    expect((await u.put(`${E}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    expect((await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);
    expect((await u.get(`${E}/chart`)).body.some((a: any) => a.code === '52.01')).toBe(false);
    expect((await u.post(`${E}/chart`, { code: '52.01', name: 'Plain' })).body).toEqual({ code: '52.01', name: 'Plain', custom: true });
    const r = await u.post(`${E}/entries`, entry('2026-03-01', [line('52.01', 1000, 0), line('80', 0, 1000)]));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.lines[0]).toEqual({ account: '52.01', debit: 1000, credit: 0, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 1000 });
  });
});

describe('books currency change', () => {
  it('IN_USE when a currency sub-account uses the new books currency', async () => {
    const { u, H } = await setup('RUB');
    const e = await entity(u, H, 'OOO');
    await u.put(`${H}/entities/${e}/books`, { framework: 'ru', currency: 'RUB' });
    expect((await u.post(`${H}/entities/${e}/chart`, { code: '52.01', name: 'USD', currency: 'USD' })).status).toBe(201);
    const r = await u.put(`${H}/entities/${e}/books`, { framework: 'ru', currency: 'USD' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('IN_USE');
    expect((await u.get(`${H}/entities/${e}/books`)).body.currency).toBe('RUB');
    expect((await u.put(`${H}/entities/${e}/books`, { framework: 'ru', currency: 'EUR' })).status).toBe(200);
  });
});

describe('backup', () => {
  it('currency sub-accounts and line currency fields survive backup/restore', async () => {
    const { u, H } = await setup('RUB');
    const e = await entity(u, H, 'OOO');
    await u.put(`${H}/entities/${e}/books`, { framework: 'ru', currency: 'RUB' });
    await u.post(`${H}/entities/${e}/chart`, { code: '52.01', name: 'USD', currency: 'USD' });
    await u.post(`${H}/entities/${e}/chart`, { code: '51.01', name: 'Sber' });
    await u.put(`${H}/rates/USD/2026-01-01`, { rate: '90.5' });
    expect((await u.post(`${H}/entities/${e}/entries`, entry('2026-03-01', [line('52.01', 10000, 0), line('80', 0, 905000)]))).status).toBe(201);
    const backup = (await u.get(`${H}/backup`)).body;
    expect(backup.books[0].accounts).toEqual([{ code: '51.01', name: 'Sber' }, { code: '52.01', name: 'USD', currency: 'USD' }]);
    // an old-format line (no currency fields) gets the books currency default
    const old = structuredClone(backup);
    for (const l of old.entries[0].lines) {
      if (l.account === '80') {
        delete l.currency;
        delete l.currencyAmount;
      }
    }
    const restored = await u.post('/api/households/restore', old);
    expect(restored.status, JSON.stringify(restored.body)).toBe(201);
    const H2 = `/api/households/${restored.body.id}`;
    const e2 = (await u.get(`${H2}/entities`)).body[0].id;
    expect((await u.get(`${H2}/entities/${e2}/chart`)).body.find((a: any) => a.code === '52.01')).toEqual({ code: '52.01', name: 'USD', custom: true, currency: 'USD' });
    const lines = (await u.get(`${H2}/entities/${e2}/entries`)).body[0].lines;
    expect(lines.map((l: any) => [l.account, l.debit, l.credit, l.currency, l.currencyAmount])).toEqual([
      ['52.01', 905000, 0, 'USD', 10000],
      ['80', 0, 905000, 'RUB', 905000],
    ]);
  });
});

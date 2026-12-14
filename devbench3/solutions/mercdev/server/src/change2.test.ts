import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { T, HHApi } from './test/harness.js';

let t: T;
beforeAll(async () => {
  t = await new T().start();
});
afterAll(() => t.stop());

const ent = async (h: HHApi, name: string, type = 'llc', taxId: string | null = null) => {
  const r = await h.post('/entities', { name, type, taxId, residence: null });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body.id as string;
};
const withBooks = async (h: HHApi, name: string, framework: string, currency: string, taxId: string | null = null) => {
  const id = await ent(h, name, 'llc', taxId);
  const r = await h.put(`/entities/${id}/books`, { framework, currency });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  return id;
};
const entry = (h: HHApi, eid: string, date: string, lines: [string, number, number, string?][]) =>
  h.post(`/entities/${eid}/entries`, { date, journal: 'OD', label: 'x', pieceRef: 'x', lines: lines.map(([account, debit, credit, partnerId]) => ({ account, debit, credit, partnerId })) });
const rate = (h: HHApi, cur: string, date: string, r: string) => h.put(`/rates/${cur}/${date}`, { rate: r });
const own = (h: HHApi, ownerId: string, ownedId: string, percent: string) => h.post('/ownerships', { ownerId, ownedId, percent, from: '2025-01-01', to: null });

describe('CHANGE2.md: currency sub-accounts and entries (ru)', () => {
  it('validates, converts, reverses, revalues and backs up', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'R', 'ru', 'RUB');
    const sub = (code: string, currency?: unknown) => h.post(`/entities/${e}/chart`, { code, name: code, currency });
    expect((await sub('52.01', 'usd')).status).toBe(400);
    expect((await sub('52.01', 'RUB')).status).toBe(400);
    expect((await sub('51.01', 'USD')).status).toBe(400);
    expect((await sub('52.01', 'USD')).body).toEqual({ code: '52.01', name: '52.01', custom: true, currency: 'USD' });
    expect((await sub('52.02', 'JPY')).status).toBe(201);
    expect((await sub('51.01')).body).toEqual({ code: '51.01', name: '51.01', custom: true });
    const chart = (await h.get(`/entities/${e}/chart`)).body;
    expect(chart.find((c: any) => c.code === '52.01').currency).toBe('USD');
    expect(chart.find((c: any) => c.code === '51.01')).not.toHaveProperty('currency');

    await rate(h, 'USD', '2026-01-10', '90.5');
    await rate(h, 'JPY', '2025-12-01', '0.004');
    expect((await entry(h, e, '2026-01-01', [['52.01', 100000, 0], ['51.01', 0, 9050000]])).body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-01' });
    // a zero conversion is a validation error even when another line lacks a rate
    expect((await entry(h, e, '2026-01-01', [['52.02', 1, 0], ['52.01', 0, 1]])).status).toBe(400);
    expect((await entry(h, e, '2026-01-10', [['52.01', 100000, 0], ['51.01', 0, 9000000]])).body.error).toMatchObject({ code: 'UNBALANCED', difference: 50000 });
    const ok = await entry(h, e, '2026-01-10', [['52.01', 100000, 0], ['51.01', 0, 9050000]]);
    expect(ok.status).toBe(201);
    expect(ok.body.lines.map((l: any) => [l.account, l.debit, l.credit, l.currency, l.currencyAmount])).toEqual([
      ['52.01', 9050000, 0, 'USD', 100000],
      ['51.01', 0, 9050000, 'RUB', 9050000],
    ]);
    const second = (await entry(h, e, '2026-01-10', [['52.01', 1000, 0], ['51.01', 0, 90500]])).body;
    const rev = await h.post(`/entities/${e}/entries/${second.id}/reverse`, { date: '2026-01-11' });
    expect(rev.body.lines[0]).toMatchObject({ account: '52.01', debit: 0, credit: 90500, currency: 'USD', currencyAmount: 1000 });

    expect((await h.get(`/entities/${e}/currency-balances`)).status).toBe(400);
    expect((await h.get(`/entities/${e}/currency-balances?date=2026-01-31`)).body).toEqual([{ account: '52.01', currency: 'USD', currencyBalance: 100000, bookBalance: 9050000 }]);

    await rate(h, 'USD', '2026-01-31', '92');
    const fx = await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-01-31' });
    expect(fx.body.accounts).toEqual([{ account: '52.01', currency: 'USD', currencyBalance: 100000, bookBalance: 9050000, revalued: 9200000, difference: 150000 }]);
    expect(fx.body.entryIds).toHaveLength(1);
    const ent1 = (await h.get(`/entities/${e}/entries?from=2026-01-31`)).body[0];
    expect(ent1).toMatchObject({ journal: 'OD', label: 'Переоценка валютных статей', pieceRef: 'FX20260131' });
    expect(ent1.lines).toEqual([
      { account: '52.01', debit: 150000, credit: 0, currency: 'USD', currencyAmount: 0, label: 'Переоценка валютных статей', partnerId: null },
      { account: '91.01', debit: 0, credit: 150000, currency: 'RUB', currencyAmount: 150000, label: 'Переоценка валютных статей', partnerId: null },
    ]);
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-01-31' })).body.entryIds).toEqual([]);
    await rate(h, 'USD', '2026-02-28', '91');
    await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-02-28' });
    const ent2 = (await h.get(`/entities/${e}/entries?from=2026-02-28`)).body[0];
    expect(ent2.lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['91.02', 100000, 0], ['52.01', 0, 100000]]);
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: 'x' })).status).toBe(400);

    const b1 = (await h.get('/backup')).body;
    const res = await t.req('POST', '/api/households/restore', b1, h.token);
    expect(res.status).toBe(201);
    const b2 = (await t.req('GET', `/api/households/${res.body.id}/backup`, undefined, h.token)).body;
    expect(b2.books[0].chart.find((c: any) => c.code === '52.01').currency).toBe('USD');
    expect(b2.entries.map((x: any) => x.lines)).toEqual(b1.entries.map((x: any) => x.lines));
    const before = (await t.req('GET', '/api/me', undefined, h.token)).body.households.length;
    for (const currency of ['usd', 'RUB']) {
      const bad = { ...b1, books: b1.books.map((bk: any) => ({ ...bk, chart: bk.chart.map((c: any) => (c.code === '52.01' ? { ...c, currency } : c)) })) };
      expect((await t.req('POST', '/api/households/restore', bad, h.token)).status).toBe(400);
    }
    const badParent = { ...b1, books: b1.books.map((bk: any) => ({ ...bk, chart: bk.chart.map((c: any) => (c.code === '51.01' ? { ...c, currency: 'USD' } : c)) })) };
    expect((await t.req('POST', '/api/households/restore', badParent, h.token)).status).toBe(400);
    expect((await t.req('GET', '/api/me', undefined, h.token)).body.households.length).toBe(before);
  });
});

describe('CHANGE2.md: fr revaluation and FEC', () => {
  it('books écarts de conversion, provision and extourne', async () => {
    const h = await t.hh('EUR');
    const e = await withBooks(h, 'F', 'fr', 'EUR', '732829320');
    const codes = (await h.get(`/entities/${e}/chart`)).body.map((c: any) => c.code);
    for (const c of ['1515', '476', '477', '666', '6865', '766']) expect(codes).toContain(c);
    expect((await h.post(`/entities/${e}/chart`, { code: '6061', name: 'x', currency: 'USD' })).status).toBe(400);
    for (const code of ['5121', '4011']) expect((await h.post(`/entities/${e}/chart`, { code, name: code, currency: 'USD' })).status).toBe(201);
    await rate(h, 'USD', '2026-06-01', '0.9');
    await entry(h, e, '2026-06-01', [['5121', 100000, 0], ['101', 0, 90000]]);
    await entry(h, e, '2026-06-01', [['606', 45000, 0], ['4011', 0, 50000]]);
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-06-30' })).body.error.code).toBe('NOT_YEAR_END');
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-12-31' })).body.accounts.map((a: any) => a.difference)).toEqual([0, 0]);
    await rate(h, 'USD', '2026-12-31', '0.95');
    const fx = (await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-12-31' })).body;
    expect(fx.accounts).toEqual([
      { account: '4011', currency: 'USD', currencyBalance: -50000, bookBalance: -45000, revalued: -47500, difference: -2500 },
      { account: '5121', currency: 'USD', currencyBalance: 100000, bookBalance: 90000, revalued: 95000, difference: 5000 },
    ]);
    expect(fx.entryIds).toHaveLength(2);
    const all = (await h.get(`/entities/${e}/entries?from=2026-12-31`)).body;
    expect(all.map((x: any) => [x.date, x.label, x.pieceRef, x.reversalOf])).toEqual([
      ['2026-12-31', 'Écarts de conversion', 'FX20261231', null],
      ['2027-01-01', 'Extourne écarts de conversion', 'FX20261231', null],
    ]);
    expect(all[0].lines.map((l: any) => [l.account, l.debit, l.credit, l.currencyAmount])).toEqual([
      ['476', 2500, 0, 2500], ['4011', 0, 2500, 0], ['5121', 5000, 0, 0], ['766', 0, 5000, 5000], ['6865', 2500, 0, 2500], ['1515', 0, 2500, 2500],
    ]);
    expect(all[1].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['476', 0, 2500], ['4011', 2500, 0]]);
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-12-31' })).body.entryIds).toEqual([]);

    expect((await h.post(`/entities/${e}/close-year`, { year: 2026 })).status).toBe(200);
    const fec = (await h.get(`/entities/${e}/fec?year=2026`)).body as string;
    const rows = fec.split('\r\n').slice(1, -1).map((r) => r.split('|'));
    expect(rows.find((r) => r[4] === '5121')!.slice(16)).toEqual(['1000,00', 'USD']);
    expect(rows.find((r) => r[4] === '606')!.slice(16)).toEqual(['', '']);
    expect(rows.filter((r) => r[4] === '5121')[1].slice(16)).toEqual(['0,00', 'USD']);
    // the next revaluation would hit a closed year only if it books something
    await rate(h, 'USD', '2026-12-31', '1');
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-12-31' })).body.error.code).toBe('YEAR_CLOSED');
  });

  it('refuses non-leaf counter accounts and viewers', async () => {
    const h = await t.hh('EUR');
    const e = await withBooks(h, 'F', 'fr', 'EUR', '552100554');
    await h.post(`/entities/${e}/chart`, { code: '5121', name: 'USD bank', currency: 'USD' });
    await h.post(`/entities/${e}/chart`, { code: '7661', name: 'gains' });
    await rate(h, 'USD', '2026-01-01', '0.9');
    await entry(h, e, '2026-01-01', [['5121', 100000, 0], ['101', 0, 90000]]);
    await rate(h, 'USD', '2026-12-31', '1');
    expect((await h.post(`/entities/${e}/fx-revaluation`, { date: '2026-12-31' })).body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '766' });
    const v = await t.user();
    await h.post('/members', { email: v.email, role: 'viewer' });
    expect((await h.as(v.token).post(`/entities/${e}/fx-revaluation`, { date: '2026-12-31' })).status).toBe(403);
  });
});

describe('CHANGE2.md: consolidation in presentation currency', () => {
  it('translates subsidiaries, reports translation, minority and associates', async () => {
    const h = await t.hh('RUB');
    const p = await withBooks(h, 'Parent', 'ru', 'RUB');
    const s = await withBooks(h, 'Sub', 'ru', 'USD');
    const a = await withBooks(h, 'Assoc', 'ru', 'USD');
    await own(h, p, s, '80');
    await own(h, p, a, '30');
    await entry(h, p, '2026-01-01', [['51', 1000000, 0], ['80', 0, 1000000]]);
    await entry(h, s, '2026-01-01', [['51', 100000, 0], ['80', 0, 100000]]);
    await entry(h, s, '2026-06-01', [['51', 50000, 0], ['91.01', 0, 50000]]);
    await entry(h, a, '2026-01-01', [['51', 20000, 0], ['80', 0, 20000]]);
    const q = (extra = '') => h.get(`/consolidation?parentId=${p}&year=2026${extra}`);
    expect((await q()).body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-01' });
    expect((await q('&currency=usd')).status).toBe(400);
    await rate(h, 'USD', '2026-01-01', '90');
    await rate(h, 'USD', '2026-12-31', '100');
    const c = (await q()).body;
    expect(c).toMatchObject({
      currency: 'RUB',
      accounts: [{ code: '51', balance: 16000000 }, { code: '80', balance: -10000000 }, { code: '91.01', balance: -4500000 }],
      translation: [{ entityId: s, amount: 1500000 }],
      totalTranslation: 1500000,
      minorityInterests: [{ entityId: s, amount: 2100000 }],
      totalMinority: 2100000,
      associates: [{ entityId: a, interest: '30.000000', equity: 2000000, share: 600000 }],
      totalAssociates: 600000,
    });
    const usd = (await q('&currency=USD')).body;
    expect(usd.currency).toBe('USD');
    expect(usd.accounts.find((x: any) => x.code === '91.01').balance).toBe(-50000);
  });

  it('translates eliminated intercompany groups at the closing rate', async () => {
    const h = await t.hh('RUB');
    const p = await withBooks(h, 'Parent', 'ru', 'RUB');
    const s = await withBooks(h, 'Sub', 'ru', 'USD');
    await own(h, p, s, '80');
    await rate(h, 'USD', '2026-01-01', '90');
    await rate(h, 'USD', '2026-12-31', '100');
    await entry(h, p, '2026-01-01', [['51', 100000, 0], ['80', 0, 100000]]);
    await entry(h, p, '2026-03-01', [['90.02', 27000, 0, s], ['60', 0, 27000, s]]);
    await entry(h, s, '2026-01-01', [['51', 1000, 0], ['80', 0, 1000]]);
    await entry(h, s, '2026-03-01', [['62', 300, 0, p], ['90.01', 0, 300, p]]);
    const c = (await h.get(`/consolidation?parentId=${p}&year=2026`)).body;
    // sub: 80 at 90 = -90000, 90.01 (eliminated, per line at 90) = -27000, 51 at 100 = 100000, (62, parent) group at 100 = 30000
    const [a, b] = [p, s].sort();
    expect(c).toMatchObject({
      accounts: [{ code: '51', balance: 200000 }, { code: '80', balance: -190000 }],
      intercompany: [{ a, b, difference: 3000 }],
      translation: [{ entityId: s, amount: 13000 }],
      totalTranslation: 13000,
      minorityInterests: [{ entityId: s, amount: 20600 }],
    });
  });

  it('keeps same-currency results and still rejects other frameworks', async () => {
    const h = await t.hh('RUB');
    const p = await withBooks(h, 'Parent', 'ru', 'RUB');
    const s = await withBooks(h, 'Sub', 'ru', 'RUB');
    await own(h, p, s, '60');
    await entry(h, s, '2026-01-01', [['51', 1000, 0], ['80', 0, 1000]]);
    await entry(h, s, '2026-02-01', [['62', 300, 0, p], ['90.01', 0, 300, p]]);
    const c = (await h.get(`/consolidation?parentId=${p}&year=2026`)).body;
    expect(c).toMatchObject({ translation: [], totalTranslation: 0, associates: [], minorityInterests: [{ entityId: s, amount: 400 }] });
    expect(c.intercompany).toEqual([]);
    const f = await withBooks(h, 'Fr', 'fr', 'EUR', '542107651');
    await own(h, p, f, '70');
    expect((await h.get(`/consolidation?parentId=${p}&year=2026`)).body.error).toMatchObject({ code: 'CONSOLIDATION_MISMATCH', entityId: f });
  });
});

describe('CHANGE2.md: migration', () => {
  it('adds currency fields to old entry lines without touching seq, versions or audit', async () => {
    const t2 = await new T().start();
    const h = await t2.hh('RUB');
    const e = await withBooks(h, 'R', 'ru', 'RUB');
    const f = await withBooks(h, 'F', 'fr', 'EUR', '443061841');
    await h.post(`/entities/${e}/chart`, { code: '51.01', name: 'bank' });
    await entry(h, e, '2026-01-10', [['51.01', 1000, 0], ['80', 0, 1000]]);
    await entry(h, f, '2026-01-10', [['512', 500, 0], ['101', 0, 500]]);
    const tb = (await h.get(`/entities/${e}/trial-balance?from=2026-01-01&to=2026-12-31`)).body;
    // simulate the previous version's storage
    const db = t2.run.app.db;
    for (const r of db.all<{ id: string; data: string }>('SELECT id, data FROM entries')) {
      const d = JSON.parse(r.data);
      d.lines = d.lines.map(({ currency: _c, currencyAmount: _a, ...l }: any) => l);
      db.run('UPDATE entries SET data=? WHERE id=?', JSON.stringify(d), r.id);
    }
    db.db.exec('ALTER TABLE chart DROP COLUMN currency');
    const cursor = (await h.get('/changes?since=0')).body.cursor;
    const audit = (await h.get('/audit?limit=1000')).body.last;
    const entities = (await h.get('/entities')).body;
    const dir = t2.dir;
    await t2.stop(true);
    for (let i = 0; i < 2; i++) {
      const t3 = await new T().start({}, dir);
      const h3 = new HHApi(t3, h.token, h.hid, h.user);
      expect((await h3.get(`/entities/${e}/entries`)).body[0].lines).toEqual([
        { account: '51.01', debit: 1000, credit: 0, label: 'x', partnerId: null, currency: 'RUB', currencyAmount: 1000 },
        { account: '80', debit: 0, credit: 1000, label: 'x', partnerId: null, currency: 'RUB', currencyAmount: 1000 },
      ]);
      expect((await h3.get(`/entities/${f}/entries`)).body[0].lines[1]).toMatchObject({ currency: 'EUR', currencyAmount: 500 });
      expect((await h3.get(`/entities/${e}/chart`)).body.find((c: any) => c.code === '51.01')).toEqual({ code: '51.01', name: 'bank', custom: true });
      expect((await h3.get(`/entities/${f}/chart`)).body.map((c: any) => c.code)).toContain('476');
      expect((await h3.get(`/entities/${e}/trial-balance?from=2026-01-01&to=2026-12-31`)).body).toEqual(tb);
      expect((await h3.get('/changes?since=0')).body.cursor).toBe(cursor);
      expect((await h3.get('/entities')).body).toEqual(entities);
      expect((await h3.get('/audit/verify')).body).toEqual({ ok: true, last: audit });
      await t3.stop(i === 0);
    }
  });
});

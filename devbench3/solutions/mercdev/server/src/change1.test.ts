import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { T, HHApi } from './test/harness.js';

const SIREN = '732829320';
let t: T;
beforeAll(async () => {
  t = await new T().start();
});
afterAll(() => t.stop());

const ent = async (h: HHApi, name: string, type: string, residence: string | null, taxId: string | null = null) => {
  const r = await h.post('/entities', { name, type, taxId, residence });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body;
};
const own = (h: HHApi, ownerId: string, ownedId: string, percent: string, from = '2025-01-01') => h.post('/ownerships', { ownerId, ownedId, percent, from, to: null });
const entry = (h: HHApi, eid: string, date: string, lines: [string, number, number][]) =>
  h.post(`/entities/${eid}/entries`, { date, journal: 'OD', label: 'x', pieceRef: 'x', lines: lines.map(([account, debit, credit]) => ({ account, debit, credit })) });
const pick = (d: any, id: string) => d.recipients.find((r: any) => r.entityId === id);

describe('CHANGE.md: residence and chart', () => {
  it('validates residence on create, patch and sync', async () => {
    const h = await t.hh();
    expect((await h.post('/entities', { name: 'A', type: 'llc', residence: 'usa' })).status).toBe(400);
    const a = await ent(h, 'A', 'llc', null);
    expect(a.residence).toBeNull();
    expect((await h.post('/entities', { name: 'B', type: 'llc' })).body.residence).toBeNull();
    expect((await h.patch(`/entities/${a.id}`, { residence: 'FR' })).body).toMatchObject({ residence: 'FR', version: 2 });
    expect((await h.patch(`/entities/${a.id}`, { residence: 'F1' })).status).toBe(400);
    const s = await h.post('/sync', { clientId: 'c', ops: [{ opId: '1', entity: 'entity', action: 'update', id: a.id, baseVersion: 2, data: { residence: 'DE' } }] });
    expect(s.body.results[0]).toMatchObject({ status: 'applied', entity: { residence: 'DE' } });
  });
  it('has the new built-in accounts', async () => {
    const h = await t.hh();
    const ru = await ent(h, 'R', 'llc', 'RU');
    const fr = await ent(h, 'F', 'llc', 'FR', SIREN);
    await h.put(`/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' });
    await h.put(`/entities/${fr.id}/books`, { framework: 'fr', currency: 'EUR' });
    expect((await h.get(`/entities/${ru.id}/chart`)).body.map((c: any) => c.code)).toContain('02');
    const codes = (await h.get(`/entities/${fr.id}/chart`)).body.map((c: any) => c.code);
    for (const c of ['2813', '442', '457', '6811']) expect(codes).toContain(c);
    expect((await h.post(`/entities/${fr.id}/chart`, { code: '4571', name: 'Div' })).status).toBe(201);
  });
});

describe('CHANGE.md: dividends', () => {
  it('ru payer: withholding, cumulative NDFL, entries', async () => {
    const h = await t.hh();
    const payer = await ent(h, 'Payer', 'llc', 'RU');
    const ivan = await ent(h, 'Ivan', 'individual', 'RU');
    const hold = await ent(h, 'Hold', 'llc', 'RU');
    await h.put(`/entities/${payer.id}/books`, { framework: 'ru', currency: 'RUB' });
    await h.put(`/entities/${hold.id}/books`, { framework: 'ru', currency: 'RUB' });
    await own(h, ivan.id, payer.id, '60');
    await own(h, hold.id, payer.id, '40');
    await entry(h, payer.id, '2025-01-10', [['51', 100000000, 0], ['84', 0, 100000000]]);

    expect((await h.post(`/entities/${payer.id}/dividends`, { date: '2026-03-01', amount: 0, pieceRef: 'D1' })).status).toBe(400);
    const d1 = await h.post(`/entities/${payer.id}/dividends`, { date: '2026-03-01', amount: 10000000, pieceRef: 'D1' });
    expect(d1.status).toBe(201);
    expect(pick(d1.body, ivan.id)).toEqual({ entityId: ivan.id, percent: '60', gross: 6000000, withholding: [{ kind: 'ndfl', rate: '13', amount: 780000 }], net: 5220000, basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] });
    expect(pick(d1.body, hold.id)).toMatchObject({ withholding: [{ kind: 'profit_tax', rate: '13', amount: 520000 }], net: 3480000, basis: ['НК РФ ст. 284 п. 3 пп. 2'] });
    expect(d1.body).toMatchObject({ totalGross: 10000000, totalWithholding: 1300000, totalNet: 8700000 });
    expect(d1.body.entryIds).toHaveLength(3);
    const pe = (await h.get(`/entities/${payer.id}/entries?from=2026-01-01`)).body;
    expect(pe.map((e: any) => [e.journal, e.label])).toEqual([['OD', 'Начисление дивидендов'], ['BQ', 'Выплата дивидендов']]);
    expect(pe[0].lines[0]).toMatchObject({ account: '84', debit: 10000000, partnerId: null });
    expect(pe[0].lines.filter((l: any) => l.account === '68.01')).toEqual([expect.objectContaining({ credit: 780000, partnerId: null })]);
    expect(pe[1].lines.at(-1)).toMatchObject({ account: '51', credit: 8700000 });
    const he = (await h.get(`/entities/${hold.id}/entries`)).body;
    expect(he[0]).toMatchObject({ journal: 'BQ', label: 'Дивиденды получены', pieceRef: 'D1' });
    expect(he[0].lines).toEqual([
      { account: '51', debit: 3480000, credit: 0, label: 'Дивиденды получены', partnerId: null, currency: 'RUB', currencyAmount: 3480000 },
      { account: '91.01', debit: 0, credit: 3480000, label: 'Дивиденды получены', partnerId: payer.id, currency: 'RUB', currencyAmount: 3480000 },
    ]);

    expect((await h.post(`/entities/${payer.id}/dividends`, { date: '2026-04-01', amount: 400000000, pieceRef: 'D2' })).body.error).toMatchObject({ code: 'INSUFFICIENT_PROFIT', available: 90000000 });
    await entry(h, payer.id, '2026-03-15', [['51', 900000000, 0], ['84', 0, 900000000]]);
    const d2 = (await h.post(`/entities/${payer.id}/dividends`, { date: '2026-04-01', amount: 400000000, pieceRef: 'D2' })).body;
    expect(pick(d2, ivan.id).withholding).toEqual([{ kind: 'ndfl', rate: '13/15', amount: 31320000 }]);
    expect((await h.get(`/entities/${payer.id}/dividends`)).body.map((d: any) => d.pieceRef)).toEqual(['D1', 'D2']);

    // a majority holder for a full year pays 0 %
    const big = await ent(h, 'Big', 'llc', 'RU');
    const sub = await ent(h, 'Sub', 'llc', 'RU');
    await h.put(`/entities/${sub.id}/books`, { framework: 'ru', currency: 'RUB' });
    await own(h, big.id, sub.id, '50', '2025-01-01');
    await entry(h, sub.id, '2025-02-01', [['51', 1000, 0], ['84', 0, 1000]]);
    const d3 = (await h.post(`/entities/${sub.id}/dividends`, { date: '2026-01-01', amount: 1000, pieceRef: 'D3' })).body;
    expect(d3.recipients[0]).toMatchObject({ gross: 500, withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], net: 500, basis: ['НК РФ ст. 284 п. 3 пп. 1'] });
    // non-resident individual: 15 % rounded to rubles
    const usd = await ent(h, 'Usd', 'llc', 'RU');
    await h.put(`/entities/${usd.id}/books`, { framework: 'ru', currency: 'USD' });
    expect((await h.post(`/entities/${usd.id}/dividends`, { date: '2026-01-01', amount: 1, pieceRef: 'x' })).body.error.code).toBe('UNSUPPORTED');
  });

  it('fr payer: rates, checks in order, not-leaf and closed year', async () => {
    const h = await t.hh();
    const payer = await ent(h, 'Payer SA', 'llc', 'FR', SIREN);
    const marie = await ent(h, 'Marie', 'individual', 'FR');
    const john = await ent(h, 'John', 'individual', null);
    const sub = await ent(h, 'Sub', 'llc', 'DE');
    await h.put(`/entities/${payer.id}/books`, { framework: 'fr', currency: 'EUR' });
    await own(h, marie.id, payer.id, '50');
    await own(h, john.id, payer.id, '20');
    await own(h, sub.id, payer.id, '30');
    const div = (date: string, amount: number, eid = payer.id) => h.post(`/entities/${eid}/dividends`, { date, amount, pieceRef: 'DV' });
    expect((await div('2024-06-01', 100)).body.error.code).toBe('UNSUPPORTED_YEAR');
    expect((await div('2026-01-15', 100000)).body.error).toMatchObject({ code: 'INSUFFICIENT_PROFIT', available: 0 });
    await entry(h, payer.id, '2025-06-01', [['512', 100000, 0], ['120', 0, 60000], ['106', 0, 40000]]);
    expect((await div('2026-01-15', 100000)).body.error).toMatchObject({ code: 'RESIDENCE_REQUIRED', entityId: john.id });
    await h.patch(`/entities/${john.id}`, { residence: 'US' });
    const d = (await div('2026-01-15', 100000)).body;
    expect(pick(d, marie.id)).toMatchObject({ withholding: [{ kind: 'pfnl', rate: '12.8', amount: 6400 }, { kind: 'social', rate: '18.6', amount: 9300 }], net: 34300, basis: ['CGI art. 117 quater', 'CSS art. L136-8'] });
    expect(pick(d, john.id)).toMatchObject({ withholding: [{ kind: 'wht', rate: '12.8', amount: 2560 }], net: 17440 });
    expect(pick(d, sub.id)).toMatchObject({ withholding: [{ kind: 'wht', rate: '25', amount: 7500 }], net: 22500, basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] });
    expect(d.entryIds).toHaveLength(2);
    const e = (await h.get(`/entities/${payer.id}/entries?from=2026-01-01`)).body;
    expect(e[0].lines.slice(0, 2)).toMatchObject([{ account: '120', debit: 60000 }, { account: '106', debit: 40000 }]);
    expect(e[0].label).toBe('Distribution de dividendes');
    expect(e[1].lines.at(-1)).toMatchObject({ account: '512', credit: 74240 });

    const lonely = await ent(h, 'Lonely', 'llc', 'FR', SIREN);
    await h.put(`/entities/${lonely.id}/books`, { framework: 'fr', currency: 'EUR' });
    expect((await div('2026-01-15', 100, lonely.id)).body.error.code).toBe('NO_OWNERS');
    const leaf = await ent(h, 'Leaf', 'llc', 'FR', SIREN);
    await h.put(`/entities/${leaf.id}/books`, { framework: 'fr', currency: 'EUR' });
    await own(h, sub.id, leaf.id, '100');
    await entry(h, leaf.id, '2025-06-01', [['512', 1000, 0], ['120', 0, 1000]]);
    await h.post(`/entities/${leaf.id}/chart`, { code: '4571', name: 'Div' });
    expect((await div('2026-01-15', 1000, leaf.id)).body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '457' });

    await h.post(`/entities/${payer.id}/close-year`, { year: 2025 });
    expect((await div('2025-12-01', 100)).body.error.code).toBe('YEAR_CLOSED');
    expect((await h.get(`/entities/${payer.id}/dividends`)).body).toHaveLength(1);
  });

  it('access: owner only, hidden entities are 404', async () => {
    const h = await t.hh();
    const e = await ent(h, 'E', 'llc', 'RU');
    await h.put(`/entities/${e.id}/books`, { framework: 'ru', currency: 'RUB' });
    h.setPlan('family');
    const ed = await h.member('editor');
    expect((await ed.api.post(`/entities/${e.id}/dividends`, { date: '2026-01-01', amount: 1, pieceRef: 'x' })).status).toBe(403);
    const vw = await h.member('viewer');
    expect((await vw.api.post(`/entities/${e.id}/fixed-assets`, { name: 'x', account: '01', cost: 1, inServiceDate: '2026-01-01', usefulLifeMonths: 1 })).status).toBe(403);
    await h.put(`/members/${ed.id}/access`, { accounts: 'all', entities: [] });
    expect((await ed.api.get(`/entities/${e.id}/dividends`)).status).toBe(404);
    expect((await ed.api.get(`/entities/${e.id}/fixed-assets`)).status).toBe(404);
  });
});

describe('CHANGE.md: fixed assets and depreciation', () => {
  it('ru monthly schedule and incremental posting', async () => {
    const h = await t.hh();
    const e = await ent(h, 'E', 'llc', 'RU');
    expect((await h.post(`/entities/${e.id}/fixed-assets`, { name: 'Car', account: '01', cost: 100000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 })).status).toBe(404);
    await h.put(`/entities/${e.id}/books`, { framework: 'ru', currency: 'RUB' });
    expect((await h.post(`/entities/${e.id}/fixed-assets`, { name: 'Car', account: '51', cost: 100000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 })).status).toBe(400);
    const fa = (await h.post(`/entities/${e.id}/fixed-assets`, { name: 'Car', account: '01', cost: 100000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 })).body;
    expect(fa).toMatchObject({ entityId: e.id, name: 'Car', account: '01', cost: 100000, usefulLifeMonths: 3 });
    const s0 = (await h.get(`/entities/${e.id}/fixed-assets/${fa.id}/schedule`)).body;
    expect(s0.map((r: any) => [r.period, r.date, r.amount, r.cumulative, r.netBookValue])).toEqual([
      ['2026-02', '2026-02-28', 33333, 33333, 66667], ['2026-03', '2026-03-31', 33334, 66667, 33333], ['2026-04', '2026-04-30', 33333, 100000, 0],
    ]);
    const r1 = (await h.post(`/entities/${e.id}/depreciation`, { through: '2026-03-31' })).body.entries;
    expect(r1.map((x: any) => [x.label, x.pieceRef, x.lines[0].account, x.lines[1].account])).toEqual([
      ['Амортизация Car 2026-02', 'AM202602', '91.02', '02'], ['Амортизация Car 2026-03', 'AM202603', '91.02', '02'],
    ]);
    expect((await h.post(`/entities/${e.id}/depreciation`, { through: '2026-03-31' })).body.entries).toEqual([]);
    expect((await h.post(`/entities/${e.id}/depreciation`, { through: '2026-12-31' })).body.entries).toHaveLength(1);
    const s1 = (await h.get(`/entities/${e.id}/fixed-assets/${fa.id}/schedule`)).body;
    expect(s1.map((r: any) => r.entryId)).toEqual([r1[0].id, r1[1].id, expect.any(String)]);
    expect((await h.get(`/entities/${e.id}/fixed-assets`)).body).toEqual([fa]);
  });

  it('fr prorata temporis and closed years', async () => {
    const h = await t.hh();
    const e = await ent(h, 'E', 'llc', 'FR', SIREN);
    await h.put(`/entities/${e.id}/books`, { framework: 'fr', currency: 'EUR' });
    const fa = (await h.post(`/entities/${e.id}/fixed-assets`, { name: 'Office', account: '213', cost: 72000, inServiceDate: '2026-02-01', usefulLifeMonths: 24 })).body;
    const s = (await h.get(`/entities/${e.id}/fixed-assets/${fa.id}/schedule`)).body;
    expect(s.map((r: any) => [r.period, r.date, r.amount])).toEqual([['2026', '2026-12-31', 33000], ['2027', '2027-12-31', 36000], ['2028', '2028-12-31', 3000]]);
    const one = (await h.post(`/entities/${e.id}/fixed-assets`, { name: 'Short', account: '213', cost: 100, inServiceDate: '2026-12-31', usefulLifeMonths: 1 })).body;
    expect((await h.get(`/entities/${e.id}/fixed-assets/${one.id}/schedule`)).body.map((r: any) => [r.period, r.amount])).toEqual([['2026', 3], ['2027', 97]]);
    const r = (await h.post(`/entities/${e.id}/depreciation`, { through: '2026-12-31' })).body.entries;
    expect(r.map((x: any) => [x.label, x.pieceRef, x.lines[0].account, x.lines[1].account])).toEqual([
      ['Dotation Office 2026', 'AM2026', '6811', '2813'], ['Dotation Short 2026', 'AM2026', '6811', '2813'],
    ]);
    await h.post(`/entities/${e.id}/fixed-assets`, { name: 'Old', account: '213', cost: 1200, inServiceDate: '2025-03-01', usefulLifeMonths: 12 });
    await entry(h, e.id, '2025-01-01', [['512', 1, 0], ['101', 0, 1]]);
    await h.post(`/entities/${e.id}/close-year`, { year: 2025 });
    expect((await h.post(`/entities/${e.id}/depreciation`, { through: '2027-12-31' })).body.error.code).toBe('YEAR_CLOSED');
  });
});

describe('CHANGE.md: backup and migration', () => {
  it('backs up and restores fixed assets and dividends', async () => {
    const h = await t.hh();
    const payer = await ent(h, 'Payer', 'llc', 'RU');
    const ivan = await ent(h, 'Ivan', 'individual', 'RU');
    await h.put(`/entities/${payer.id}/books`, { framework: 'ru', currency: 'RUB' });
    await own(h, ivan.id, payer.id, '100');
    await entry(h, payer.id, '2025-01-10', [['51', 10000, 0], ['84', 0, 10000]]);
    await h.post(`/entities/${payer.id}/dividends`, { date: '2026-01-10', amount: 10000, pieceRef: 'D' });
    await h.post(`/entities/${payer.id}/fixed-assets`, { name: 'Car', account: '01', cost: 300, inServiceDate: '2026-01-15', usefulLifeMonths: 3 });
    await h.post(`/entities/${payer.id}/depreciation`, { through: '2026-02-28' });
    const b1 = (await h.get('/backup')).body;
    expect(b1.fixedAssets).toHaveLength(1);
    expect(b1.dividends).toHaveLength(1);
    const res = await t.req('POST', '/api/households/restore', b1, h.token);
    expect(res.status).toBe(201);
    const b2 = (await t.req('GET', `/api/households/${res.body.id}/backup`, undefined, h.token)).body;
    const ids = new Set(b2.entries.map((e: any) => e.id));
    expect(b2.dividends[0].entryIds.every((id: string) => ids.has(id))).toBe(true);
    expect(Object.values(b2.fixedAssets[0].posted).every((id) => ids.has(id))).toBe(true);
    expect(b2.dividends[0].totalNet).toBe(b1.dividends[0].totalNet);
    const h2 = new HHApi(t, h.token, res.body.id, h.user);
    const p2 = b2.dividends[0].entityId;
    expect((await h2.post(`/entities/${p2}/depreciation`, { through: '2026-02-28' })).body.entries).toEqual([]);
  });

  it('fills residence of old entities without touching versions, seq or audit', async () => {
    const t2 = await new T().start();
    const h = await t2.hh();
    const ru = await ent(h, 'R', 'llc', null);
    const fr = await ent(h, 'F', 'llc', null, SIREN);
    const none = await ent(h, 'N', 'trust', null);
    await h.put(`/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' });
    await h.put(`/entities/${fr.id}/books`, { framework: 'fr', currency: 'EUR' });
    // simulate data written by the previous version (no residence field)
    await h.patch(`/entities/${ru.id}`, { name: 'R2' });
    await h.patch(`/entities/${ru.id}`, { name: 'R' });
    t2.run.app.db.run(`UPDATE ent SET data=json_remove(data, '$.residence') WHERE kind='entity'`);
    t2.run.app.db.run(`UPDATE hist SET data=json_remove(data, '$.residence') WHERE kind='entity' AND data IS NOT NULL`);
    const cursor = (await h.get('/changes?since=0')).body.cursor;
    const audit = (await h.get('/audit?limit=1000')).body.last;
    const dir = t2.dir;
    await t2.stop(true);
    for (let i = 0; i < 2; i++) {
      const t3 = await new T().start({}, dir);
      const h3 = new HHApi(t3, h.token, h.hid, h.user);
      const list = (await h3.get('/entities')).body;
      expect(list.map((e: any) => [e.name, e.residence, e.version])).toEqual([['R', 'RU', 3], ['F', 'FR', 1], ['N', null, 1]]);
      expect((await h3.get('/changes?since=0')).body.cursor).toBe(cursor);
      expect(t3.run.app.db.get(`SELECT COUNT(*) c FROM hist WHERE kind='entity' AND data IS NOT NULL AND json_type(data, '$.residence') IS NULL`)).toEqual({ c: 0 });
      const snap = (await h3.get(`/snapshot?seq=${cursor}`)).body;
      expect(snap.entities.find((e: any) => e.id === ru.id).residence).toBe('RU');
      expect((await h3.get('/audit/verify')).body).toEqual({ ok: true, last: audit });
      expect(none.id).toBeTruthy();
      if (i === 1) {
        // residence was never changed after v1, so a stale-base patch of it merges without conflict
        const s3 = await h3.post('/sync', { clientId: 'm', ops: [{ opId: '1', entity: 'entity', action: 'update', id: ru.id, baseVersion: 1, data: { residence: 'FR' } }] });
        expect(s3.body.results[0]).toMatchObject({ status: 'applied', entity: { residence: 'FR' } });
      }
      await t3.stop(i === 1 ? false : true);
    }
  });
});

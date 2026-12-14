// CHANGE.md §4–5: fixed assets, depreciation schedules and posting, backup/restore.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
let t: string;
let H: string;
beforeAll(async () => {
  api = await startApi();
  t = (await api.user()).token;
  H = `/api/households/${await api.household(t, 'EUR')}`;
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
async function entity(name: string, fw: 'ru' | 'fr' | null, taxId: string | null = null): Promise<string> {
  const r = await call('POST', '/entities', { name, type: 'llc', taxId });
  expect(r.status).toBe(201);
  if (fw) expect((await call('PUT', `/entities/${r.body.id}/books`, { framework: fw, currency: fw === 'ru' ? 'RUB' : 'EUR' })).status).toBe(200);
  return r.body.id;
}
const asset = (id: string, body: any, tok = t) => call('POST', `/entities/${id}/fixed-assets`, body, tok);
const depr = (id: string, through: string, tok = t) => call('POST', `/entities/${id}/depreciation`, { through }, tok);

describe('ru', () => {
  let E: string;
  let a1: string;
  let a2: string;
  it('create and validate', async () => {
    E = await entity('ООО ОС', 'ru');
    const ok = await asset(E, { name: 'Office', account: '01', cost: 1_000_000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 });
    expect(ok.status).toBe(201);
    a1 = ok.body.id;
    expect(ok.body).toEqual({ id: a1, entityId: E, name: 'Office', account: '01', cost: 1_000_000, inServiceDate: '2026-01-15', usefulLifeMonths: 3 });
    const base = { name: 'X', account: '01', cost: 1, inServiceDate: '2026-01-01', usefulLifeMonths: 1 };
    for (const bad of [
      { name: '' }, { name: 'a|b' }, { name: 'x'.repeat(101) }, { account: '51' }, { account: '99.99' }, { cost: 0 }, { cost: 1.5 },
      { inServiceDate: '2026-02-30' }, { usefulLifeMonths: 0 }, { usefulLifeMonths: 1201 },
    ]) {
      expect((await asset(E, { ...base, ...bad })).status).toBe(400);
    }
    const tiny = await asset(E, { name: 'Tiny', account: '01', cost: 100, inServiceDate: '2026-01-31', usefulLifeMonths: 1200 });
    a2 = tiny.body.id;
    expect((await call('GET', `/entities/${E}/fixed-assets`)).body.map((x: any) => x.id)).toEqual([a1, a2]);
    const noBooks = await entity('Без книг', null);
    expect((await asset(noBooks, base)).status).toBe(404);
    expect((await call('GET', `/entities/${E}/fixed-assets/nope/schedule`)).status).toBe(404);
  });

  it('schedule', async () => {
    const s = await call('GET', `/entities/${E}/fixed-assets/${a1}/schedule`);
    expect(s.body).toEqual([
      { period: '2026-02', date: '2026-02-28', amount: 333_333, cumulative: 333_333, netBookValue: 666_667, entryId: null },
      { period: '2026-03', date: '2026-03-31', amount: 333_334, cumulative: 666_667, netBookValue: 333_333, entryId: null },
      { period: '2026-04', date: '2026-04-30', amount: 333_333, cumulative: 1_000_000, netBookValue: 0, entryId: null },
    ]);
    const s2 = (await call('GET', `/entities/${E}/fixed-assets/${a2}/schedule`)).body;
    expect(s2.length).toBe(1200);
    expect(s2.slice(0, 6).map((r: any) => r.amount)).toEqual([0, 0, 0, 0, 0, 1]);
    expect(s2[1199]).toMatchObject({ period: '2126-01', cumulative: 100, netBookValue: 0 });
  });

  it('post, repeat, access', async () => {
    const r = await depr(E, '2026-03-31');
    expect(r.status).toBe(200);
    expect(r.body.entries.map((e: any) => [e.date, e.label, e.pieceRef, e.journal])).toEqual([
      ['2026-02-28', 'Амортизация Office 2026-02', 'AM202602', 'OD'],
      ['2026-03-31', 'Амортизация Office 2026-03', 'AM202603', 'OD'],
    ]);
    const lab = 'Амортизация Office 2026-02';
    expect(r.body.entries[0].lines).toEqual([
      { account: '91.02', debit: 333_333, credit: 0, label: lab, partnerId: null, currency: 'RUB', currencyAmount: 333_333 },
      { account: '02', debit: 0, credit: 333_333, label: lab, partnerId: null, currency: 'RUB', currencyAmount: 333_333 },
    ]);
    const s = (await call('GET', `/entities/${E}/fixed-assets/${a1}/schedule`)).body;
    expect(s.map((x: any) => x.entryId)).toEqual([r.body.entries[0].id, r.body.entries[1].id, null]);
    expect((await depr(E, '2026-03-31')).body).toEqual({ entries: [] });
    const r2 = await depr(E, '2026-07-31');
    expect(r2.body.entries.map((e: any) => e.pieceRef)).toEqual(['AM202604', 'AM202607']);
    expect(r2.body.entries[1].label).toBe('Амортизация Tiny 2026-07');
    expect((await call('GET', `/entities/${E}/fixed-assets/${a2}/schedule`)).body[5].entryId).toBe(r2.body.entries[1].id);
    const viewer = await api.user();
    await call('POST', '/members', { email: viewer.email, role: 'viewer' });
    expect((await depr(E, '2026-12-31', viewer.token)).status).toBe(403);
    expect((await asset(E, { name: 'V', account: '01', cost: 1, inServiceDate: '2026-01-01', usefulLifeMonths: 1 }, viewer.token)).status).toBe(403);
    expect((await call('GET', `/entities/${E}/fixed-assets`, undefined, viewer.token)).status).toBe(200);
    const ed = await api.user();
    await call('POST', '/members', { email: ed.email, role: 'editor' });
    await call('PUT', `/members/${ed.id}/access`, { entities: [] });
    expect((await call('GET', `/entities/${E}/fixed-assets`, undefined, ed.token)).status).toBe(404);
    expect((await depr(E, '2026-12-31', ed.token)).status).toBe(404);
  });

  it('non-leaf accounts', async () => {
    const E2 = await entity('ООО ОС 2', 'ru');
    expect((await call('POST', `/entities/${E2}/chart`, { code: '01.01', name: 'Здания' })).status).toBe(201);
    expect((await asset(E2, { name: 'B', account: '01', cost: 1200, inServiceDate: '2026-01-01', usefulLifeMonths: 12 })).status).toBe(400);
    expect((await asset(E2, { name: 'B', account: '01.01', cost: 1200, inServiceDate: '2026-01-01', usefulLifeMonths: 12 })).status).toBe(201);
    expect((await call('POST', `/entities/${E2}/chart`, { code: '02.01', name: 'Аморт' })).status).toBe(201);
    const r = await depr(E2, '2026-12-31');
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '02' });
    expect((await call('GET', `/entities/${E2}/entries`)).body).toEqual([]);
  });
});

describe('fr', () => {
  it('pro-rata schedule, closed year', async () => {
    const S = await entity('SAS Immo', 'fr', siren('12312312'));
    expect((await asset(S, { name: 'Immeuble', account: '01', cost: 720_000, inServiceDate: '2026-04-10', usefulLifeMonths: 24 })).status).toBe(400);
    const a = await asset(S, { name: 'Immeuble', account: '213', cost: 720_000, inServiceDate: '2026-04-10', usefulLifeMonths: 24 });
    expect(a.status).toBe(201);
    const s = (await call('GET', `/entities/${S}/fixed-assets/${a.body.id}/schedule`)).body;
    expect(s).toEqual([
      { period: '2026', date: '2026-12-31', amount: 261_000, cumulative: 261_000, netBookValue: 459_000, entryId: null },
      { period: '2027', date: '2027-12-31', amount: 360_000, cumulative: 621_000, netBookValue: 99_000, entryId: null },
      { period: '2028', date: '2028-12-31', amount: 99_000, cumulative: 720_000, netBookValue: 0, entryId: null },
    ]);
    // day 31 counts as 30; a single period when the first year covers the whole life
    const b = await asset(S, { name: 'Box', account: '213', cost: 1_000, inServiceDate: '2026-01-31', usefulLifeMonths: 3 });
    expect((await call('GET', `/entities/${S}/fixed-assets/${b.body.id}/schedule`)).body).toEqual([
      { period: '2026', date: '2026-12-31', amount: 1_000, cumulative: 1_000, netBookValue: 0, entryId: null },
    ]);
    const r = await depr(S, '2026-12-31');
    expect(r.body.entries.map((e: any) => [e.label, e.pieceRef])).toEqual([
      ['Dotation Immeuble 2026', 'AM2026'],
      ['Dotation Box 2026', 'AM2026'],
    ]);
    expect(r.body.entries[0].lines.map((l: any) => [l.account, l.debit, l.credit])).toEqual([['6811', 261_000, 0], ['2813', 0, 261_000]]);
    expect((await call('POST', `/entities/${S}/close-year`, { year: 2026 })).status).toBe(200);
    await asset(S, { name: 'Late', account: '213', cost: 3_600, inServiceDate: '2026-07-01', usefulLifeMonths: 12 });
    const yc = await depr(S, '2027-12-31');
    expect(yc.status).toBe(409);
    expect(yc.body.error.code).toBe('YEAR_CLOSED');
    expect((await call('GET', `/entities/${S}/fixed-assets/${a.body.id}/schedule`)).body[1].entryId).toBeNull();
  });
});

describe('backup', () => {
  it('fixed assets and dividends survive backup/restore', async () => {
    const u = await api.user();
    const h = `/api/households/${await api.household(u.token, 'RUB')}`;
    const c = (m: string, p: string, body?: unknown) => api.call(m, `${h}${p}`, body, u.token);
    const P = (await c('POST', '/entities', { name: 'ООО П', type: 'llc', residence: 'RU' })).body.id;
    const I = (await c('POST', '/entities', { name: 'Пётр', type: 'individual', residence: 'RU' })).body.id;
    await c('PUT', `/entities/${P}/books`, { framework: 'ru', currency: 'RUB' });
    await c('POST', '/ownerships', { ownerId: I, ownedId: P, percent: '100', from: '2025-01-01', to: null });
    await c('POST', `/entities/${P}/entries`, { date: '2026-01-05', journal: 'OD', label: 'x', pieceRef: 'x', lines: [{ account: '51', debit: 50_000, credit: 0 }, { account: '84', debit: 0, credit: 50_000 }] });
    const d = await c('POST', `/entities/${P}/dividends`, { date: '2026-02-01', amount: 10_000, pieceRef: 'D' });
    expect(d.status).toBe(201);
    const fa = await c('POST', `/entities/${P}/fixed-assets`, { name: 'Car', account: '01', cost: 1_200, inServiceDate: '2026-01-10', usefulLifeMonths: 12 });
    await c('POST', `/entities/${P}/depreciation`, { through: '2026-03-31' });
    const bk = await c('GET', '/backup');
    expect(bk.body.fixedAssets.length).toBe(1);
    expect(bk.body.fixedAssets[0].posted.length).toBe(2);
    expect(bk.body.dividends.length).toBe(1);
    const rs = await api.call('POST', '/api/households/restore', bk.body, u.token);
    expect(rs.status).toBe(201);
    const h2 = `/api/households/${rs.body.id}`;
    const ents = (await api.call('GET', `${h2}/entities`, undefined, u.token)).body;
    const P2 = ents.find((e: any) => e.name === 'ООО П').id;
    const I2 = ents.find((e: any) => e.name === 'Пётр').id;
    expect(ents.find((e: any) => e.name === 'Пётр').residence).toBe('RU');
    const entries2 = (await api.call('GET', `${h2}/entities/${P2}/entries`, undefined, u.token)).body;
    const divs = (await api.call('GET', `${h2}/entities/${P2}/dividends`, undefined, u.token)).body;
    expect(divs.length).toBe(1);
    expect(divs[0]).toMatchObject({ entityId: P2, totalGross: 10_000, recipients: [{ entityId: I2, gross: 10_000 }] });
    expect(divs[0].entryIds.every((id: string) => entries2.some((e: any) => e.id === id))).toBe(true);
    const fas = (await api.call('GET', `${h2}/entities/${P2}/fixed-assets`, undefined, u.token)).body;
    expect(fas.map((x: any) => x.name)).toEqual(['Car']);
    expect(fas[0].id).not.toBe(fa.body.id);
    const sch = (await api.call('GET', `${h2}/entities/${P2}/fixed-assets/${fas[0].id}/schedule`, undefined, u.token)).body;
    expect(sch.slice(0, 2).every((r: any) => entries2.some((e: any) => e.id === r.entryId))).toBe(true);
    expect(sch[2].entryId).toBeNull();
    // repeated depreciation in the restored budget only adds new periods
    const more = await api.call('POST', `${h2}/entities/${P2}/depreciation`, { through: '2026-04-30' }, u.token);
    expect(more.body.entries.map((e: any) => e.pieceRef)).toEqual(['AM202604']);
    // backups without the new sections still restore
    const { fixedAssets: _f, dividends: _d, ...old } = bk.body;
    expect((await api.call('POST', '/api/households/restore', old, u.token)).status).toBe(201);
    const broken = { ...bk.body, dividends: [{ ...bk.body.dividends[0], entryIds: ['nope'] }] };
    expect((await api.call('POST', '/api/households/restore', broken, u.token)).status).toBe(400);
  });
});

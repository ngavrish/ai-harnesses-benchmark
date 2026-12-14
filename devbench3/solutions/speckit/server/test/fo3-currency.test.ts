// CHANGE2.md §1–3, §6: rate ratio, currency sub-accounts, entries in currency, currency balances, FEC, backup.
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
async function entity(name: string, taxId: string | null = null): Promise<string> {
  const r = await call('POST', '/entities', { name, type: 'llc', taxId });
  if (r.status !== 201) throw new Error('entity ' + JSON.stringify(r.body));
  return r.body.id;
}
const rate = async (cur: string, date: string, r: string) => expect((await call('PUT', `/rates/${cur}/${date}`, { rate: r })).status).toBe(200);
const post = (id: string, date: string, lines: any[]) => call('POST', `/entities/${id}/entries`, { date, journal: 'OD', label: 'Op', pieceRef: 'P', lines });
const ln = (account: string, debit: number, credit: number) => ({ account, debit, credit });

describe('ru books with a USD sub-account (book currency = budget base)', () => {
  let E = '';
  it('currency sub-accounts in the chart', async () => {
    E = await entity('ООО Валюта');
    await call('PUT', `/entities/${E}/books`, { framework: 'ru', currency: 'RUB' });
    const ok = await call('POST', `/entities/${E}/chart`, { code: '52.01', name: 'USD счёт', currency: 'USD' });
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual({ code: '52.01', name: 'USD счёт', custom: true, currency: 'USD' });
    const plain = await call('POST', `/entities/${E}/chart`, { code: '51.01', name: 'Сбер', currency: null });
    expect(plain.body).toEqual({ code: '51.01', name: 'Сбер', custom: true });
    expect((await call('POST', `/entities/${E}/chart`, { code: '62.01', name: 'Покупатель USD', currency: 'USD' })).status).toBe(201);
    // not allowed parent, lowercase, book currency, wrong type
    for (const b of [
      { code: '51.02', name: 'X', currency: 'USD' },
      { code: '52.02', name: 'X', currency: 'usd' },
      { code: '52.02', name: 'X', currency: 'RUB' },
      { code: '52.02', name: 'X', currency: 840 },
      { code: '68.01.01', name: 'X', currency: 'USD' },
    ]) {
      const r = await call('POST', `/entities/${E}/chart`, b);
      expect(r.status, JSON.stringify(b)).toBe(400);
    }
    const chart = (await call('GET', `/entities/${E}/chart`)).body;
    expect(chart.find((a: any) => a.code === '52.01')).toEqual({ code: '52.01', name: 'USD счёт', custom: true, currency: 'USD' });
    expect(chart.find((a: any) => a.code === '51.01')).toEqual({ code: '51.01', name: 'Сбер', custom: true });
    expect(chart.find((a: any) => a.code === '52')).toEqual({ code: '52', name: 'Валютные счета', custom: false });
  });

  it('entries in currency are converted at the rate of the entry date', async () => {
    const miss = await post(E, '2026-01-15', [ln('52.01', 10_000, 0), ln('91.01', 0, 905_000)]);
    expect(miss.status).toBe(422);
    expect(miss.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2026-01-15' });
    // VALIDATION of all lines comes before RATE_MISSING
    expect((await post(E, '2026-01-15', [ln('52.01', 10_000, 0), ln('52', 0, 905_000)])).status).toBe(400);
    await rate('USD', '2026-01-10', '90.5');
    const unb = await post(E, '2026-01-15', [ln('52.01', 10_000, 0), ln('91.01', 0, 10_000)]);
    expect(unb.status).toBe(422);
    expect(unb.body.error).toMatchObject({ code: 'UNBALANCED', difference: 895_000 });
    const r = await post(E, '2026-01-15', [ln('52.01', 10_000, 0), ln('91.01', 0, 905_000)]);
    expect(r.status).toBe(201);
    expect(r.body.lines).toEqual([
      { account: '52.01', debit: 905_000, credit: 0, label: 'Op', partnerId: null, currency: 'USD', currencyAmount: 10_000 },
      { account: '91.01', debit: 0, credit: 905_000, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 905_000 },
    ]);
    await rate('USD', '2026-02-01', '91.123456');
    // 33.33 USD × 91.123456 = 3 037.14478848 RUB → 303 714 kopecks
    const r2 = await post(E, '2026-02-05', [ln('60', 303_714, 0), ln('52.01', 0, 3_333)]);
    expect(r2.status).toBe(201);
    expect(r2.body.lines[1]).toMatchObject({ debit: 0, credit: 303_714, currency: 'USD', currencyAmount: 3_333 });
    // a converted amount of 0 is a validation error
    await rate('JPY', '2026-01-01', '0.000001');
    await call('POST', `/entities/${E}/chart`, { code: '52.02', name: 'JPY', currency: 'JPY' });
    expect((await post(E, '2026-02-05', [ln('52.02', 1, 0), ln('91.01', 0, 1)])).status).toBe(400);
  });

  it('reversal copies currency fields without reconversion', async () => {
    const list = (await call('GET', `/entities/${E}/entries`)).body;
    await rate('USD', '2026-03-01', '100');
    const rev = await call('POST', `/entities/${E}/entries/${list[0].id}/reverse`, { date: '2026-03-02' });
    expect(rev.status).toBe(201);
    expect(rev.body.lines).toEqual([
      { account: '52.01', debit: 0, credit: 905_000, label: 'Op', partnerId: null, currency: 'USD', currencyAmount: 10_000 },
      { account: '91.01', debit: 905_000, credit: 0, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 905_000 },
    ]);
  });

  it('currency balances', async () => {
    expect((await call('GET', `/entities/${E}/currency-balances`)).status).toBe(400);
    expect((await call('GET', `/entities/${E}/currency-balances?date=2026-13-01`)).status).toBe(400);
    expect((await call('GET', `/entities/${E}/currency-balances?date=2026-01-01`)).body).toEqual([]);
    expect((await call('GET', `/entities/${E}/currency-balances?date=2026-01-31`)).body).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 10_000, bookBalance: 905_000 },
    ]);
    expect((await call('GET', `/entities/${E}/currency-balances?date=2026-02-28`)).body).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: 6_667, bookBalance: 601_286 },
    ]);
    expect((await call('GET', `/entities/${E}/currency-balances?date=2026-12-31`)).body).toEqual([
      { account: '52.01', currency: 'USD', currencyBalance: -3_333, bookBalance: -303_714 },
    ]);
    // trial balance uses book amounts
    const tb = (await call('GET', `/entities/${E}/trial-balance?from=2026-01-01&to=2026-02-28`)).body;
    expect(tb.rows.find((r: any) => r.code === '52.01')).toMatchObject({ debit: 905_000, credit: 303_714, closingDebit: 601_286 });
  });
});

describe('fr books in EUR with a USD bank sub-account (cross rate through the RUB base)', () => {
  let F = '';
  it('cross rate, RATE_MISSING order, FEC devise fields, backup', async () => {
    F = await entity('SAS Devise', siren('12345678'));
    expect((await call('PUT', `/entities/${F}/books`, { framework: 'fr', currency: 'EUR' })).status).toBe(200);
    expect((await call('POST', `/entities/${F}/chart`, { code: '5121', name: 'Banque USD', currency: 'USD' })).status).toBe(201);
    expect((await call('POST', `/entities/${F}/chart`, { code: '6061', name: 'X', currency: 'USD' })).status).toBe(400);
    expect((await call('POST', `/entities/${F}/chart`, { code: '4011', name: 'Fournisseur', currency: 'GBP' })).status).toBe(201);
    const lines = [ln('5121', 100_000, 0), ln('101', 0, 90_000)];
    const m1 = await post(F, '2025-03-01', lines);
    expect(m1.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2025-03-01' });
    await rate('USD', '2025-01-01', '90');
    const m2 = await post(F, '2025-03-01', lines);
    expect(m2.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2025-03-01' });
    await rate('EUR', '2025-01-01', '100');
    // k(USD→EUR) = 90 / 100
    const ok = await post(F, '2025-03-01', lines);
    expect(ok.status).toBe(201);
    expect(ok.body.lines[0]).toMatchObject({ debit: 90_000, currency: 'USD', currencyAmount: 100_000 });
    expect((await call('POST', `/entities/${F}/close-year`, { year: 2025 })).status).toBe(200);
    // closed year comes after the other checks
    expect((await post(F, '2025-04-01', lines)).body.error.code).toBe('YEAR_CLOSED');
    const fec = await call('GET', `/entities/${F}/fec?year=2025`);
    expect(fec.status).toBe(200);
    const rows = (fec.body as string).split('\r\n');
    expect(rows[1].split('|').slice(-2)).toEqual(['1000,00', 'USD']);
    expect(rows[2].split('|').slice(-2)).toEqual(['', '']);

    const bk = await call('GET', '/backup');
    const books = bk.body.books.find((b: any) => b.entityId === F);
    expect(books.chart).toEqual([
      { code: '5121', name: 'Banque USD', currency: 'USD' },
      { code: '4011', name: 'Fournisseur', currency: 'GBP' },
    ]);
    const rs = await api.call('POST', '/api/households/restore', bk.body, t);
    expect(rs.status).toBe(201);
    const H2 = `/api/households/${rs.body.id}`;
    const bk2 = (await api.call('GET', `${H2}/backup`, undefined, t)).body;
    expect(bk2.books.map((b: any) => b.chart)).toEqual(bk.body.books.map((b: any) => b.chart));
    const lines2 = bk2.entries.map((e: any) => e.lines);
    expect(lines2).toEqual(bk.body.entries.map((e: any) => e.lines.map((l: any) => ({ ...l, partnerId: l.partnerId }))));
    const newF = bk2.books.find((b: any) => b.chart.length === 2).entityId;
    expect((await api.call('GET', `${H2}/entities/${newF}/currency-balances?date=2025-12-31`, undefined, t)).body).toEqual([
      { account: '5121', currency: 'USD', currencyBalance: 100_000, bookBalance: 90_000 },
    ]);
  });

  it('old backups without line currency fields restore with book currency', async () => {
    const bk = (await call('GET', '/backup')).body;
    for (const e of bk.entries) for (const l of e.lines) {
      delete l.currency;
      delete l.currencyAmount;
    }
    for (const b of bk.books) for (const c of b.chart) delete c.currency;
    const rs = await api.call('POST', '/api/households/restore', bk, t);
    expect(rs.status).toBe(201);
    const bk2 = (await api.call('GET', `/api/households/${rs.body.id}/backup`, undefined, t)).body;
    const bookCur = new Map(bk2.books.map((b: any) => [b.entityId, b.currency]));
    for (const e of bk2.entries) for (const l of e.lines) {
      expect(l.currency).toBe(bookCur.get(e.entityId));
      expect(l.currencyAmount).toBe(l.debit || l.credit);
    }
  });
});

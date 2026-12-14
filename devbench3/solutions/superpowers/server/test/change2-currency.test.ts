/** CHANGE2.md §2 (currency subaccounts), §3 (line currency fields), §6 (backup), §7 (migration of lines/chart). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
});
afterAll(async () => {
  await ts.close();
});

type H = Awaited<ReturnType<typeof setupHousehold>>;
async function books(t: TestServer, h: H, fw: 'ru' | 'fr', currency: string, name = fw === 'ru' ? 'OOO' : 'SAS') {
  const body: any = { name, type: 'llc' };
  if (fw === 'fr') body.taxId = '732829320';
  const ent = (await t.api('POST', `${h.H}/entities`, body, h.token)).body;
  const E = `${h.H}/entities/${ent.id}`;
  const r = await t.api('PUT', `${E}/books`, { framework: fw, currency }, h.token);
  expect(r.status).toBe(200);
  return { ent, E };
}
const entry = (lines: any[], date = '2026-03-01', o: Record<string, unknown> = {}) => ({ date, journal: 'BQ', label: 'L', pieceRef: 'P', lines, ...o });

describe('currency subaccounts (CHANGE2 §2)', () => {
  it('ru: create, chart shape, validation', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(ts, h, 'ru', 'RUB');
    const r = await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD account', currency: 'USD' }, h.token);
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ code: '52.01', name: 'USD account', custom: true, currency: 'USD' });
    const plain = await ts.api('POST', `${E}/chart`, { code: '51.01', name: 'Main', currency: null }, h.token);
    expect(plain.status).toBe(201);
    expect(plain.body).toEqual({ code: '51.01', name: 'Main', custom: true });
    for (const [code, currency] of [['60.01', 'RUB'], ['60.02', 'usd'], ['60.03', 'US'], ['60.04', 5], ['51.02', 'USD'], ['68.01.01', 'USD'], ['84.01', 'EUR']]) {
      const b = await ts.api('POST', `${E}/chart`, { code, name: 'x', currency }, h.token);
      expect(b.status, `${code} ${currency}`).toBe(400);
      expect(b.body.error.code).toBe('VALIDATION');
    }
    for (const code of ['58.01', '60.01', '62.01', '66.01', '67.01', '76.01']) {
      expect((await ts.api('POST', `${E}/chart`, { code, name: 'x', currency: 'EUR' }, h.token)).status, code).toBe(201);
    }
    const chart = (await ts.api('GET', `${E}/chart`, undefined, h.token)).body;
    expect(chart.find((x: any) => x.code === '52.01')).toEqual({ code: '52.01', name: 'USD account', custom: true, currency: 'USD' });
    expect(chart.find((x: any) => x.code === '51.01')).toEqual({ code: '51.01', name: 'Main', custom: true });
    expect(chart.find((x: any) => x.code === '51')).toEqual({ code: '51', name: 'Расчётные счета', custom: false });
  });

  it('fr: allowed roots 164/401/411/455/512', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const { E } = await books(ts, h, 'fr', 'EUR');
    for (const code of ['1641', '4011', '4111', '4551', '5121', '51211']) {
      expect((await ts.api('POST', `${E}/chart`, { code, name: 'x', currency: 'USD' }, h.token)).status, code).toBe(201);
    }
    for (const code of ['4571', '5301', '7061']) {
      expect((await ts.api('POST', `${E}/chart`, { code, name: 'x', currency: 'USD' }, h.token)).status, code).toBe(400);
    }
    expect((await ts.api('POST', `${E}/chart`, { code: '4012', name: 'x', currency: 'EUR' }, h.token)).status).toBe(400);
  });
});

describe('line currency fields (CHANGE2 §3)', () => {
  it('book-currency lines carry currency = books currency and currencyAmount = amount', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(ts, h, 'ru', 'RUB');
    const e = await ts.api('POST', `${E}/entries`, entry([{ account: '51', debit: 500 }, { account: '80', credit: 500 }]), h.token);
    expect(e.status).toBe(201);
    expect(e.body.lines).toEqual([
      { account: '51', debit: 500, credit: 0, label: 'L', partnerId: null, currency: 'RUB', currencyAmount: 500 },
      { account: '80', debit: 0, credit: 500, label: 'L', partnerId: null, currency: 'RUB', currencyAmount: 500 },
    ]);
    const cl = await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token);
    expect(cl.status).toBe(200);
    const g = await ts.api('GET', `${E}/entries`, undefined, h.token);
    for (const x of g.body) for (const l of x.lines) expect(l).toMatchObject({ currency: 'RUB', currencyAmount: l.debit || l.credit });
  });
});

describe('backup / restore (CHANGE2 §6)', () => {
  it('keeps chart currency and line fields; old backups default to books currency', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(ts, h, 'ru', 'RUB');
    await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90' }, h.token);
    const e = await ts.api('POST', `${E}/entries`, entry([{ account: '52.01', debit: 100 }, { account: '51', credit: 9000 }]), h.token);
    expect(e.status).toBe(201);
    const bk = (await ts.api('GET', `${h.H}/backup`, undefined, h.token)).body;
    expect(bk.books[0].chart).toEqual([{ code: '52.01', name: 'USD', currency: 'USD' }]);
    const rs = await ts.api('POST', '/api/households/restore', bk, h.token);
    expect(rs.status).toBe(201);
    const bk2 = (await ts.api('GET', `/api/households/${rs.body.id}/backup`, undefined, h.token)).body;
    expect(bk2.books[0].chart).toEqual(bk.books[0].chart);
    expect(bk2.entries[0].lines).toEqual(bk.entries[0].lines);
    expect(bk2.entries[0].lines[0]).toMatchObject({ currency: 'USD', currencyAmount: 100, debit: 9000 });

    // previous-version backup: no chart currency, no line currency fields
    const old = JSON.parse(JSON.stringify(bk));
    old.books[0].chart = [{ code: '51.01', name: 'Main' }];
    old.entries[0].lines = [
      { account: '51.01', debit: 700, credit: 0, label: 'L', partnerId: null },
      { account: '80', debit: 0, credit: 700, label: 'L', partnerId: null },
    ];
    const rs2 = await ts.api('POST', '/api/households/restore', old, h.token);
    expect(rs2.status).toBe(201);
    const bk3 = (await ts.api('GET', `/api/households/${rs2.body.id}/backup`, undefined, h.token)).body;
    expect(bk3.books[0].chart).toEqual([{ code: '51.01', name: 'Main' }]);
    expect(bk3.entries[0].lines.map((l: any) => [l.currency, l.currencyAmount])).toEqual([['RUB', 700], ['RUB', 700]]);
  });
});

describe('data migration (CHANGE2 §7)', () => {
  it('adds line currency fields and chart currency column; idempotent; no version/seq change', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig2-'));
    try {
      let s = await startTestServer({ DATA_DIR: dir });
      const h = await setupHousehold(s, 'EUR');
      const { E } = await books(s, h, 'fr', 'EUR');
      await s.api('POST', `${E}/chart`, { code: '5121', name: 'Banque A' }, h.token);
      await s.api('POST', `${E}/entries`, entry([{ account: '5121', debit: 250 }, { account: '706', credit: 250 }]), h.token);
      await s.close();

      const db = new DatabaseSync(path.join(dir, 'budget.db'));
      for (const r of db.prepare('SELECT ord, data FROM fo_entries').all() as Array<{ ord: number; data: string }>) {
        const o = JSON.parse(r.data);
        for (const l of o.lines) {
          delete l.currency;
          delete l.currencyAmount;
        }
        db.prepare('UPDATE fo_entries SET data = ? WHERE ord = ?').run(JSON.stringify(o), r.ord);
      }
      db.exec('ALTER TABLE fo_chart DROP COLUMN currency');
      db.prepare("DELETE FROM meta WHERE k = 'mig_fx_lines'").run();
      const snap = (d: DatabaseSync) => ({
        ent: d.prepare('SELECT id, version, seq FROM ent ORDER BY ord').all(),
        seq: d.prepare('SELECT id, seq FROM households').all(),
        history: (d.prepare('SELECT count(*) AS n FROM history').get() as any).n,
        audit: (d.prepare('SELECT count(*) AS n FROM audit').get() as any).n,
      });
      const before = snap(db);
      db.close();

      for (let i = 0; i < 2; i++) {
        s = await startTestServer({ DATA_DIR: dir });
        const g = await s.api('GET', `${E}/entries`, undefined, h.token);
        expect(g.body[0].lines.map((l: any) => [l.currency, l.currencyAmount])).toEqual([['EUR', 250], ['EUR', 250]]);
        const chart = (await s.api('GET', `${E}/chart`, undefined, h.token)).body;
        expect(chart.find((x: any) => x.code === '5121')).toEqual({ code: '5121', name: 'Banque A', custom: true });
        expect(chart.find((x: any) => x.code === '476')).toEqual({ code: '476', name: 'Différence de conversion - Actif', custom: false });
        await s.close();
        const d2 = new DatabaseSync(path.join(dir, 'budget.db'));
        expect(snap(d2)).toEqual(before);
        const raw = JSON.parse((d2.prepare('SELECT data FROM fo_entries').get() as any).data);
        expect(raw.lines[0]).toMatchObject({ currency: 'EUR', currencyAmount: 250 });
        d2.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('entries in currency (CHANGE2 §1, §3)', () => {
  it('ru: conversion, rounding, check order, currency-balances', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(ts, h, 'ru', 'RUB');
    await ts.api('POST', `${E}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, h.token);
    await ts.api('POST', `${E}/chart`, { code: '52.02', name: 'JPY', currency: 'JPY' }, h.token);
    expect((await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90.123457' }, h.token)).status).toBe(200);
    await ts.api('PUT', `${h.H}/rates/JPY/2026-01-01`, { rate: '0.000001' }, h.token);

    // 10000 × 90.123457 = 901234.57 → 901235
    const e = await ts.api('POST', `${E}/entries`, entry([{ account: '52.01', debit: 10000 }, { account: '51', credit: 901235 }]), h.token);
    expect(e.status).toBe(201);
    expect(e.body.lines).toEqual([
      { account: '52.01', debit: 901235, credit: 0, label: 'L', partnerId: null, currency: 'USD', currencyAmount: 10000 },
      { account: '51', debit: 0, credit: 901235, label: 'L', partnerId: null, currency: 'RUB', currencyAmount: 901235 },
    ]);
    // UNBALANCED in book currency
    const u = await ts.api('POST', `${E}/entries`, entry([{ account: '52.01', debit: 10000 }, { account: '51', credit: 900000 }]), h.token);
    expect(u.status).toBe(422);
    expect(u.body.error).toMatchObject({ code: 'UNBALANCED', difference: 1235 });
    // RATE_MISSING (no USD rate before 2026-01-01) — before UNBALANCED
    const m = await ts.api('POST', `${E}/entries`, entry([{ account: '51', debit: 5 }, { account: '52.01', credit: 1 }], '2025-12-31'), h.token);
    expect(m.status).toBe(422);
    expect(m.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'USD', date: '2025-12-31' });
    // VALIDATION (any line) before RATE_MISSING
    const v = await ts.api('POST', `${E}/entries`, entry([{ account: '52.01', debit: 1 }, { account: '51', credit: 1, label: 'a|b' }], '2025-12-31'), h.token);
    expect(v.status).toBe(400);
    // converted to 0 → VALIDATION
    const z = await ts.api('POST', `${E}/entries`, entry([{ account: '52.02', debit: 1 }, { account: '51', credit: 1 }]), h.token);
    expect(z.status).toBe(400);
    expect(z.body.error.code).toBe('VALIDATION');
    // credit on the currency subaccount, half rounding away from zero: 3000 × 90.123457 = 270370.371 → 270370
    const e2 = await ts.api('POST', `${E}/entries`, entry([{ account: '51', debit: 270370 }, { account: '52.01', credit: 3000 }], '2026-04-01'), h.token);
    expect(e2.status).toBe(201);
    expect(e2.body.lines[1]).toMatchObject({ credit: 270370, currency: 'USD', currencyAmount: 3000 });

    // reversal copies amounts even after the rate changed
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '50' }, h.token);
    const rv = await ts.api('POST', `${E}/entries/${e.body.id}/reverse`, { date: '2026-05-01' }, h.token);
    expect(rv.status).toBe(201);
    expect(rv.body.lines).toEqual([
      { account: '52.01', debit: 0, credit: 901235, label: 'L', partnerId: null, currency: 'USD', currencyAmount: 10000 },
      { account: '51', debit: 901235, credit: 0, label: 'L', partnerId: null, currency: 'RUB', currencyAmount: 901235 },
    ]);

    const cb = (d?: string) => ts.api('GET', `${E}/currency-balances${d === undefined ? '' : `?date=${d}`}`, undefined, h.token);
    expect((await cb('2026-02-28')).body).toEqual([]);
    expect((await cb('2026-04-01')).body).toEqual([{ account: '52.01', currency: 'USD', currencyBalance: 7000, bookBalance: 630865 }]);
    expect((await cb('2026-05-01')).body).toEqual([{ account: '52.01', currency: 'USD', currencyBalance: -3000, bookBalance: -270370 }]);
    expect((await cb()).status).toBe(400);
    expect((await cb('2026-02-30')).status).toBe(400);
    // trial balance stays in book currency
    const tb = (await ts.api('GET', `${E}/trial-balance?from=2026-01-01&to=2026-12-31`, undefined, h.token)).body;
    expect(tb.rows.find((r: any) => r.code === '52.01')).toMatchObject({ debit: 901235, credit: 901235 + 270370 });
  });

  it('cross rate when books currency is not the household base; FEC Montantdevise/Idevise', async () => {
    const h = await setupHousehold(ts, 'RUB');
    const { E } = await books(ts, h, 'fr', 'EUR');
    await ts.api('POST', `${E}/chart`, { code: '5121', name: 'USD bank', currency: 'USD' }, h.token);
    await ts.api('PUT', `${h.H}/rates/USD/2026-01-01`, { rate: '90' }, h.token);
    const m = await ts.api('POST', `${E}/entries`, entry([{ account: '5121', debit: 10000 }, { account: '706', credit: 9000 }]), h.token);
    expect(m.status).toBe(422);
    expect(m.body.error).toMatchObject({ code: 'RATE_MISSING', currency: 'EUR', date: '2026-03-01' });
    await ts.api('PUT', `${h.H}/rates/EUR/2026-01-01`, { rate: '100' }, h.token);
    const e = await ts.api('POST', `${E}/entries`, entry([{ account: '5121', debit: 10050 }, { account: '706', credit: 9045 }]), h.token);
    expect(e.status).toBe(201);
    expect(e.body.lines[0]).toMatchObject({ debit: 9045, currency: 'USD', currencyAmount: 10050 });
    expect((await ts.api('POST', `${E}/close-year`, { year: 2026 }, h.token)).status).toBe(200);
    const fec = await ts.api('GET', `${E}/fec?year=2026`, undefined, h.token);
    expect(fec.status).toBe(200);
    const rows = String(fec.body).split('\r\n').filter(Boolean).map((x) => x.split('|'));
    const bank = rows.find((r) => r[4] === '5121')!;
    expect(bank.slice(11, 13)).toEqual(['90,45', '0,00']);
    expect(bank.slice(16)).toEqual(['100,50', 'USD']);
    for (const r of rows.slice(1).filter((x) => x[4] !== '5121')) expect(r.slice(16)).toEqual(['', '']);
  });
});

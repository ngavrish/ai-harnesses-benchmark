// CHANGE2.md §7: the new server starts on a DATA_DIR written by the previous version (with CHANGE.md data).
// The previous format is reproduced where it differs: entry lines without currency/currencyAmount, acc_chart
// without the currency column, no migration marker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, describe, expect, it } from 'vitest';
import { startServer, type Running } from '../src/server.js';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig3-'));
let srv: Running | null = null;
afterAll(async () => {
  await srv?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function call(method: string, p: string, body?: unknown, token?: string): Promise<{ status: number; body: any }> {
  const h: Record<string, string> = {};
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(`http://127.0.0.1:${srv!.port}${p}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const txt = await r.text();
  let parsed: any = txt;
  try {
    parsed = txt ? JSON.parse(txt) : null;
  } catch {}
  return { status: r.status, body: parsed };
}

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

function dump(): any {
  const db = new DatabaseSync(path.join(dir, 'budget.db'));
  try {
    const q = (sql: string) => db.prepare(sql).all();
    return {
      ents: q('SELECT * FROM ents ORDER BY hid, type, id'),
      households: q('SELECT * FROM households ORDER BY id'),
      audit: q('SELECT * FROM audit ORDER BY hid, n'),
      users: q('SELECT * FROM users ORDER BY id'),
      books: q('SELECT * FROM acc_books ORDER BY hid, entity_id'),
      chart: q('SELECT hid, entity_id, code, name, ord FROM acc_chart ORDER BY hid, entity_id, code'),
      chartCurrency: q("SELECT COUNT(*) n FROM pragma_table_info('acc_chart') WHERE name = 'currency'"),
      entries: q('SELECT * FROM acc_entries ORDER BY hid, id'),
      dividends: q('SELECT * FROM fo_dividends ORDER BY rowid'),
      assets: q('SELECT * FROM fo_assets ORDER BY rowid'),
      posted: q('SELECT * FROM fo_asset_posted ORDER BY rowid'),
    };
  } finally {
    db.close();
  }
}

describe('migration from the CHANGE.md version', () => {
  let token = '';
  let H = '';
  const ids: Record<string, string> = {};
  const before: Record<string, any> = {};
  const get = async (p: string) => (await call('GET', `${H}${p}`, undefined, token)).body;
  const reports = async () => ({
    tbRu: await get(`/entities/${ids.ru}/trial-balance?from=2025-01-01&to=2026-12-31`),
    tbFr: await get(`/entities/${ids.fr}/trial-balance?from=2025-01-01&to=2026-12-31`),
    isRu: await get(`/entities/${ids.ru}/income-statement?year=2025`),
    isFr: await get(`/entities/${ids.fr}/income-statement?year=2025`),
    fec: await get(`/entities/${ids.fr}/fec?year=2025`),
    cons: await get(`/consolidation?parentId=${ids.ru}&year=2026`),
    dividends: await get(`/entities/${ids.ru}/dividends`),
    assets: await get(`/entities/${ids.ru}/fixed-assets`),
    schedule: await get(`/entities/${ids.ru}/fixed-assets/${ids.asset}/schedule`),
    entities: await get('/entities'),
    changes: await get('/changes?since=0'),
    chartRu: await get(`/entities/${ids.ru}/chart`),
    entriesRu: await get(`/entities/${ids.ru}/entries`),
    entriesFr: await get(`/entities/${ids.fr}/entries`),
  });

  it('previous version fills DATA_DIR', async () => {
    srv = await startServer(0, dir);
    token = (await call('POST', '/api/auth/register', { email: 'old3@test.io', password: 'password123' })).body.token;
    H = `/api/households/${(await call('POST', '/api/households', { name: 'Old', baseCurrency: 'RUB' }, token)).body.id}`;
    const mk = async (name: string, type: string, taxId: string | null, residence: string | null) =>
      (await call('POST', `${H}/entities`, { name, type, taxId, residence }, token)).body.id;
    ids.ru = await mk('ООО Ру', 'llc', null, 'RU');
    ids.sub = await mk('ООО Дочка', 'llc', null, 'RU');
    ids.fr = await mk('SAS Fr', 'llc', siren('73282932'), 'FR');
    ids.ind = await mk('Иван', 'individual', null, 'RU');
    for (const [id, fw, cur] of [[ids.ru, 'ru', 'RUB'], [ids.sub, 'ru', 'RUB'], [ids.fr, 'fr', 'EUR']]) {
      expect((await call('PUT', `${H}/entities/${id}/books`, { framework: fw, currency: cur }, token)).status).toBe(200);
    }
    await call('POST', `${H}/ownerships`, { ownerId: ids.ind, ownedId: ids.ru, percent: '100', from: '2024-01-01', to: null }, token);
    await call('POST', `${H}/ownerships`, { ownerId: ids.ru, ownedId: ids.sub, percent: '70', from: '2024-01-01', to: null }, token);
    await call('POST', `${H}/entities/${ids.ru}/chart`, { code: '52.01', name: 'Валюта' }, token);
    await call('POST', `${H}/entities/${ids.fr}/chart`, { code: '5121', name: 'Banque' }, token);
    const post = async (e: string, date: string, lines: any[]) => {
      const r = await call('POST', `${H}/entities/${e}/entries`, { date, journal: 'OD', label: 'Old', pieceRef: 'O', lines }, token);
      expect(r.status).toBe(201);
      return r.body;
    };
    await post(ids.ru, '2025-01-10', [{ account: '51', debit: 10_000_000, credit: 0 }, { account: '80', debit: 0, credit: 10_000_000 }]);
    await post(ids.ru, '2025-02-01', [{ account: '52.01', debit: 3_000_000, credit: 0 }, { account: '91.01', debit: 0, credit: 3_000_000 }]);
    await post(ids.ru, '2025-03-01', [{ account: '58', debit: 100_000, credit: 0, partnerId: ids.sub }, { account: '51', debit: 0, credit: 100_000 }]);
    await post(ids.sub, '2025-03-01', [{ account: '51', debit: 100_000, credit: 0 }, { account: '66', debit: 0, credit: 100_000, partnerId: ids.ru }]);
    await post(ids.sub, '2025-04-01', [{ account: '51', debit: 500_000, credit: 0 }, { account: '80', debit: 0, credit: 500_000 }]);
    const e = await post(ids.fr, '2025-02-01', [{ account: '5121', debit: 500_000, credit: 0 }, { account: '706', debit: 0, credit: 500_000 }]);
    expect((await call('POST', `${H}/entities/${ids.fr}/entries/${e.id}/reverse`, { date: '2025-02-02' }, token)).status).toBe(201);
    await post(ids.fr, '2025-03-01', [{ account: '5121', debit: 800_000, credit: 0 }, { account: '706', debit: 0, credit: 800_000 }]);
    for (const x of [ids.ru, ids.fr]) expect((await call('POST', `${H}/entities/${x}/close-year`, { year: 2025 }, token)).status).toBe(200);
    expect((await call('POST', `${H}/entities/${ids.ru}/dividends`, { date: '2026-03-01', amount: 1_000_000, pieceRef: 'D1' }, token)).status).toBe(201);
    const fa = await call('POST', `${H}/entities/${ids.ru}/fixed-assets`, { name: 'PC', account: '01', cost: 120_000, inServiceDate: '2026-01-10', usefulLifeMonths: 12 }, token);
    ids.asset = fa.body.id;
    expect((await call('POST', `${H}/entities/${ids.ru}/depreciation`, { through: '2026-05-31' }, token)).status).toBe(200);
    Object.assign(before, await reports());
    await srv.close();
    srv = null;
    // turn the data into what the previous version wrote
    const db = new DatabaseSync(path.join(dir, 'budget.db'));
    for (const r of db.prepare('SELECT hid, id, lines FROM acc_entries').all() as any[]) {
      const lines = JSON.parse(r.lines).map((l: any) => ({ account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId: l.partnerId }));
      db.prepare('UPDATE acc_entries SET lines = ? WHERE hid = ? AND id = ?').run(JSON.stringify(lines), r.hid, r.id);
    }
    db.exec('ALTER TABLE acc_chart DROP COLUMN currency');
    db.exec("DELETE FROM meta WHERE k = 'migration:acc-line-currency'");
    db.close();
  });

  let migrated: any;
  it('new version migrates on first start', async () => {
    const old = dump();
    expect(old.chartCurrency).toEqual([{ n: 0 }]);
    srv = await startServer(0, dir);
    migrated = dump();
    for (const k of ['ents', 'households', 'audit', 'users', 'books', 'chart', 'dividends', 'assets', 'posted']) expect(migrated[k]).toEqual(old[k]);
    expect(migrated.chartCurrency).toEqual([{ n: 1 }]);
    // entries: only the line JSON changes, by the two new fields
    expect(migrated.entries.length).toBe(old.entries.length);
    const cur: Record<string, string> = { [ids.ru]: 'RUB', [ids.sub]: 'RUB', [ids.fr]: 'EUR' };
    migrated.entries.forEach((r: any, i: number) => {
      const o = old.entries[i];
      expect({ ...r, lines: undefined }).toEqual({ ...o, lines: undefined });
      expect(JSON.parse(r.lines)).toEqual(JSON.parse(o.lines).map((l: any) => ({ ...l, currency: cur[r.entity_id], currencyAmount: l.debit || l.credit })));
    });
    const after = await reports();
    for (const k of ['tbRu', 'tbFr', 'isRu', 'isFr', 'fec', 'dividends', 'assets', 'schedule', 'entities', 'changes', 'chartRu', 'entriesRu', 'entriesFr']) {
      expect(after[k as keyof typeof after], k).toEqual(before[k]);
    }
    // consolidation without currency: unchanged plus the new fields
    expect(after.cons).toEqual(before.cons);
    expect(after.cons).toMatchObject({ currency: 'RUB', translation: [], totalTranslation: 0 });
    // custom accounts are not currency sub-accounts; fr books gain the new built-ins
    expect(after.chartRu.find((a: any) => a.code === '52.01')).toEqual({ code: '52.01', name: 'Валюта', custom: true });
    const frCodes = (await get(`/entities/${ids.fr}/chart`)).map((a: any) => a.code);
    expect(frCodes).toEqual(expect.arrayContaining(['1515', '476', '477', '666', '6865', '766', '5121']));
    expect((await get('/audit/verify'))).toMatchObject({ ok: true });
  });

  it('second start changes nothing', async () => {
    await srv!.close();
    srv = await startServer(0, dir);
    expect(dump()).toEqual(migrated);
  });

  it('new features work on migrated books', async () => {
    expect((await call('PUT', `${H}/rates/USD/2026-01-01`, { rate: '90' }, token)).status).toBe(200);
    const sub = await call('POST', `${H}/entities/${ids.ru}/chart`, { code: '60.01', name: 'Поставщик USD', currency: 'USD' }, token);
    expect(sub.status).toBe(201);
    const e = await call('POST', `${H}/entities/${ids.ru}/entries`, {
      date: '2026-06-01', journal: 'BQ', label: 'Аванс USD', pieceRef: 'B1',
      lines: [{ account: '60.01', debit: 10_000, credit: 0 }, { account: '51', debit: 0, credit: 900_000 }],
    }, token);
    expect(e.status).toBe(201);
    expect(e.body.lines[0]).toMatchObject({ debit: 900_000, currency: 'USD', currencyAmount: 10_000 });
    expect((await call('PUT', `${H}/rates/USD/2026-06-30`, { rate: '91' }, token)).status).toBe(200);
    const r = await call('POST', `${H}/entities/${ids.ru}/fx-revaluation`, { date: '2026-06-30' }, token);
    expect(r.status).toBe(200);
    expect(r.body.accounts).toEqual([{ account: '60.01', currency: 'USD', currencyBalance: 10_000, bookBalance: 900_000, revalued: 910_000, difference: 10_000 }]);
    // the old non-currency sub-account 52.01 is not revalued
    expect(r.body.entryIds.length).toBe(1);
  });
});

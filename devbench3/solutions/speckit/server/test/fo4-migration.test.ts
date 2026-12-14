// CHANGE3.md §5: the new server starts on a DATA_DIR written by the previous version (CHANGE.md + CHANGE2.md data).
// The previous format differs only by the absence of the lease tables.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, describe, expect, it } from 'vitest';
import { startServer, type Running } from '../src/server.js';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig4-'));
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
    const tables = (q("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'fo_lease%' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('rate_hits', 'login_fail') ORDER BY name") as any[]).map((r) => r.name);
    const out: Record<string, unknown> = {};
    for (const t of tables) out[t] = q(`SELECT * FROM "${t}" ORDER BY rowid`);
    out.leaseTables = q("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'fo_lease%' ORDER BY name");
    return out;
  } finally {
    db.close();
  }
}

describe('migration from the CHANGE2.md version', () => {
  let token = '';
  let H = '';
  const ids: Record<string, string> = {};
  let before: Record<string, any> = {};
  const get = async (p: string) => (await call('GET', `${H}${p}`, undefined, token)).body;
  const reports = async () => ({
    tbRu: await get(`/entities/${ids.ru}/trial-balance?from=2025-01-01&to=2026-12-31`),
    isRu: await get(`/entities/${ids.ru}/income-statement?year=2026`),
    fec: await get(`/entities/${ids.fr}/fec?year=2025`),
    cons: await get(`/consolidation?parentId=${ids.ru}&year=2026&currency=EUR`),
    cb: await get(`/entities/${ids.ru}/currency-balances?date=2026-12-31`),
    dividends: await get(`/entities/${ids.ru}/dividends`),
    schedule: await get(`/entities/${ids.ru}/fixed-assets/${ids.asset}/schedule`),
    entities: await get('/entities'),
    changes: await get('/changes?since=0'),
    chartRu: await get(`/entities/${ids.ru}/chart`),
    entriesRu: await get(`/entities/${ids.ru}/entries`),
    entriesFr: await get(`/entities/${ids.fr}/entries`),
  });

  it('previous version fills DATA_DIR', async () => {
    srv = await startServer(0, dir);
    token = (await call('POST', '/api/auth/register', { email: 'old4@test.io', password: 'password123' })).body.token;
    H = `/api/households/${(await call('POST', '/api/households', { name: 'Old', baseCurrency: 'RUB' }, token)).body.id}`;
    const mk = async (name: string, type: string, taxId: string | null, residence: string | null) =>
      (await call('POST', `${H}/entities`, { name, type, taxId, residence }, token)).body.id;
    ids.ru = await mk('ООО Ру', 'llc', null, 'RU');
    ids.fr = await mk('SAS Fr', 'llc', siren('73282932'), 'FR');
    ids.ind = await mk('Иван', 'individual', null, 'RU');
    for (const [id, fw, cur] of [[ids.ru, 'ru', 'RUB'], [ids.fr, 'fr', 'EUR']]) {
      expect((await call('PUT', `${H}/entities/${id}/books`, { framework: fw, currency: cur }, token)).status).toBe(200);
    }
    await call('POST', `${H}/ownerships`, { ownerId: ids.ind, ownedId: ids.ru, percent: '100', from: '2024-01-01', to: null }, token);
    await call('POST', `${H}/ownerships`, { ownerId: ids.ru, ownedId: ids.fr, percent: '60', from: '2024-01-01', to: null }, token);
    for (const [c, r] of [['USD', '90'], ['EUR', '100']]) expect((await call('PUT', `${H}/rates/${c}/2025-01-01`, { rate: r }, token)).status).toBe(200);
    expect((await call('POST', `${H}/entities/${ids.ru}/chart`, { code: '52.01', name: 'USD', currency: 'USD' }, token)).status).toBe(201);
    expect((await call('POST', `${H}/entities/${ids.ru}/chart`, { code: '76.01', name: 'Аренда USD', currency: 'USD' }, token)).status).toBe(201);
    const post = async (e: string, date: string, lines: any[]) => {
      const r = await call('POST', `${H}/entities/${e}/entries`, { date, journal: 'OD', label: 'Old', pieceRef: 'O', lines }, token);
      expect(r.status).toBe(201);
      return r.body;
    };
    await post(ids.ru, '2025-01-10', [{ account: '51', debit: 10_000_000, credit: 0 }, { account: '80', debit: 0, credit: 10_000_000 }]);
    await post(ids.ru, '2025-02-01', [{ account: '52.01', debit: 10_000, credit: 0 }, { account: '91.01', debit: 0, credit: 900_000 }]);
    await post(ids.ru, '2025-03-01', [{ account: '51', debit: 2_000_000, credit: 0 }, { account: '84', debit: 0, credit: 2_000_000 }]);
    await post(ids.fr, '2025-02-01', [{ account: '512', debit: 500_000, credit: 0 }, { account: '706', debit: 0, credit: 500_000 }]);
    for (const x of [ids.ru, ids.fr]) expect((await call('POST', `${H}/entities/${x}/close-year`, { year: 2025 }, token)).status).toBe(200);
    expect((await call('PUT', `${H}/rates/USD/2026-06-30`, { rate: '95' }, token)).status).toBe(200);
    expect((await call('POST', `${H}/entities/${ids.ru}/fx-revaluation`, { date: '2026-06-30' }, token)).status).toBe(200);
    expect((await call('POST', `${H}/entities/${ids.ru}/dividends`, { date: '2026-03-01', amount: 1_000_000, pieceRef: 'D1' }, token)).status).toBe(201);
    const fa = await call('POST', `${H}/entities/${ids.ru}/fixed-assets`, { name: 'PC', account: '01', cost: 120_000, inServiceDate: '2026-01-10', usefulLifeMonths: 12 }, token);
    ids.asset = fa.body.id;
    expect((await call('POST', `${H}/entities/${ids.ru}/depreciation`, { through: '2026-05-31' }, token)).status).toBe(200);
    before = await reports();
    await srv.close();
    srv = null;
    // what the previous version wrote: no lease tables
    const db = new DatabaseSync(path.join(dir, 'budget.db'));
    db.exec('DROP TABLE fo_leases; DROP TABLE fo_lease_posted;');
    db.close();
  });

  let migrated: any;
  it('new version keeps everything on first start', async () => {
    const old = dump();
    expect(old.leaseTables).toEqual([]);
    srv = await startServer(0, dir);
    migrated = dump();
    expect({ ...migrated, leaseTables: undefined, meta: undefined }).toEqual({ ...old, leaseTables: undefined, meta: undefined });
    expect(migrated.leaseTables.length).toBe(2);
    const after = await reports();
    for (const k of Object.keys(before)) expect(after[k as keyof typeof after], k).toEqual(before[k]);
    expect(await get(`/entities/${ids.ru}/leases`)).toEqual([]);
    expect((await get('/audit/verify'))).toMatchObject({ ok: true });
  });

  it('second start changes nothing', async () => {
    await srv!.close();
    srv = await startServer(0, dir);
    expect(dump()).toEqual(migrated);
  });

  it('leases work on migrated books', async () => {
    const l = await call('POST', `${H}/entities/${ids.ru}/leases`, {
      name: 'Склад', assetAccount: '01', liabilityAccount: '76.01', cashAccount: '52.01', startDate: '2026-07-01', termMonths: 3, payment: 1_000, annualRate: '12',
    }, token);
    expect(l.status).toBe(201);
    const p = await call('POST', `${H}/entities/${ids.ru}/leases/post`, { through: '2026-08-01' }, token);
    expect(p.status).toBe(200);
    expect(p.body.entries.map((e: any) => e.pieceRef)).toEqual(['LS20260701', 'LS20260801']);
    const bk = await call('GET', `${H}/backup`, undefined, token);
    expect(bk.body.leases.length).toBe(1);
  });
});

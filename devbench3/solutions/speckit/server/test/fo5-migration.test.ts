// CHANGE4.md §4: the new server starts on a DATA_DIR written by the previous version (CHANGE3.md data with lease
// contracts). The previous format differs by: no `version` in the contract JSON, no `lease` rows in the change
// journal, no `lease` audit records (and their seq). We build such a DATA_DIR by creating leases last and cutting
// that tail off.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, describe, expect, it } from 'vitest';
import { startServer, type Running } from '../src/server.js';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig5-'));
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

function dump(): any {
  const db = new DatabaseSync(path.join(dir, 'budget.db'));
  try {
    const q = (sql: string) => db.prepare(sql).all();
    const tables = (q("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('rate_hits', 'login_fail', 'meta') ORDER BY name") as any[]).map((r) => r.name);
    const out: Record<string, unknown> = {};
    for (const t of tables) out[t] = q(`SELECT * FROM "${t}" ORDER BY rowid`);
    return out;
  } finally {
    db.close();
  }
}

describe('migration from the CHANGE3.md version', () => {
  let token = '';
  let H = '';
  let E = '';
  let L1 = '';
  let L2 = '';
  let before: Record<string, any> = {};
  let old: any;
  let migrated: any;
  const get = async (p: string) => (await call('GET', `${H}${p}`, undefined, token)).body;
  const reports = async () => ({
    tb: await get(`/entities/${E}/trial-balance?from=2026-01-01&to=2026-12-31`),
    entries: await get(`/entities/${E}/entries`),
    sched1: await get(`/entities/${E}/leases/${L1}/schedule`),
    sched2: await get(`/entities/${E}/leases/${L2}/schedule`),
    changes: await get('/changes?since=0'),
    audit: await get('/audit?limit=1000'),
  });

  it('previous version fills DATA_DIR', async () => {
    srv = await startServer(0, dir);
    token = (await call('POST', '/api/auth/register', { email: 'old5@test.io', password: 'password123' })).body.token;
    H = `/api/households/${(await call('POST', '/api/households', { name: 'Old', baseCurrency: 'RUB' }, token)).body.id}`;
    E = (await call('POST', `${H}/entities`, { name: 'ООО', type: 'llc', taxId: null }, token)).body.id;
    expect((await call('PUT', `${H}/entities/${E}/books`, { framework: 'ru', currency: 'RUB' }, token)).status).toBe(200);
    await call('POST', `${H}/accounts`, { name: 'Cash', currency: 'RUB' }, token);
    const db0 = new DatabaseSync(path.join(dir, 'budget.db'));
    const mark = db0.prepare('SELECT seq, audit_n, audit_hash FROM households').get() as any;
    db0.close();
    const mk = async (name: string, startDate: string) =>
      (await call('POST', `${H}/entities/${E}/leases`, { name, assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate, termMonths: 6, payment: 10_000, annualRate: '12' }, token)).body.id;
    L1 = await mk('A', '2026-01-31');
    L2 = await mk('B', '2026-03-01');
    expect((await call('POST', `${H}/entities/${E}/leases/post`, { through: '2026-02-28' }, token)).status).toBe(200);
    await srv.close();
    srv = null;
    // cut the CHANGE4 tail: what the previous version would have written
    const db = new DatabaseSync(path.join(dir, 'budget.db'));
    db.exec("DELETE FROM ents WHERE type = 'lease'; DELETE FROM audit WHERE entity = 'lease'; DELETE FROM bus;");
    db.prepare('UPDATE households SET seq = ?, audit_n = ?, audit_hash = ?').run(mark.seq, mark.audit_n, mark.audit_hash);
    for (const r of db.prepare('SELECT hid, id, data FROM fo_leases').all() as any[]) {
      const { version: _v, ...rest } = JSON.parse(r.data);
      db.prepare('UPDATE fo_leases SET data = ? WHERE hid = ? AND id = ?').run(JSON.stringify(rest), r.hid, r.id);
    }
    db.prepare("DELETE FROM meta WHERE k = 'migration:lease-version'").run();
    db.close();
    old = dump();
  });

  it('new version keeps everything; leases get version 1 and postedThrough', async () => {
    srv = await startServer(0, dir);
    migrated = dump();
    const strip = (d: any) => ({ ...d, fo_leases: d.fo_leases.map((r: any) => ({ ...r, data: (({ version: _v, ...x }) => x)(JSON.parse(r.data)) })) });
    expect(strip(migrated)).toEqual(strip(old));
    for (const r of migrated.fo_leases) expect(JSON.parse(r.data).version).toBe(1);
    before = await reports();
    const ls = await get(`/entities/${E}/leases`);
    expect(ls.map((l: any) => [l.id, l.version, l.postedThrough])).toEqual([[L1, 1, '2026-02-28'], [L2, 1, null]]);
    expect(before.changes.changes.some((c: any) => c.entity === 'lease')).toBe(false);
    expect(before.audit.entries.some((a: any) => a.entity === 'lease')).toBe(false);
    expect((await get('/audit/verify')).ok).toBe(true);
    expect((await get('/snapshot?seq=' + before.changes.cursor)).leases).toEqual([]);
  });

  it('second start changes nothing', async () => {
    await srv!.close();
    srv = await startServer(0, dir);
    expect(dump()).toEqual(migrated);
    const again = await reports();
    expect(again).toEqual(before);
  });

  it('migrated lease enters the change journal with its next change', async () => {
    const c0 = before.changes.cursor;
    const p = await call('POST', `${H}/entities/${E}/leases/post`, { through: '2026-03-01' }, token);
    expect(p.status).toBe(200);
    const ch = (await get(`/changes?since=${c0}`)).changes;
    expect(ch.map((c: any) => [c.seq, c.id, c.data.version, c.data.postedThrough])).toEqual([[c0 + 1, L2, 2, '2026-03-01']]);
    const au = (await get('/audit?limit=1000')).entries.filter((a: any) => a.entity === 'lease');
    expect(au).toHaveLength(1);
    expect(au[0]).toMatchObject({ action: 'update', before: { version: 1, postedThrough: null }, after: { version: 2 } });
    expect((await get('/audit/verify')).ok).toBe(true);
  });
});

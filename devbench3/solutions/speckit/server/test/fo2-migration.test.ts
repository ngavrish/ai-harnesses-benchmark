// CHANGE.md §6: the new server starts on a DATA_DIR written by the previous version.
// The previous format is reproduced byte-for-byte where it differs: entity JSON without `residence`,
// no migration marker in `meta`, no tables of the new module.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, describe, expect, it } from 'vitest';
import { startServer, type Running } from '../src/server.js';
import { canon, sha256 } from '../src/core/util.js';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig-'));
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
  return { status: r.status, body: txt ? JSON.parse(txt) : null };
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
      ents: q('SELECT hid, type, id, ord, seq, version, deleted, data FROM ents ORDER BY hid, type, id'),
      households: q('SELECT id, seq, audit_n, audit_hash FROM households ORDER BY id'),
      audit: q('SELECT * FROM audit ORDER BY hid, n'),
      users: q('SELECT * FROM users ORDER BY id'),
      members: q('SELECT * FROM members ORDER BY hid, user_id'),
      books: q('SELECT * FROM acc_books ORDER BY hid, entity_id'),
      chart: q('SELECT * FROM acc_chart ORDER BY hid, entity_id, code'),
      entries: q('SELECT * FROM acc_entries ORDER BY hid, id'),
      txs: q('SELECT * FROM txs ORDER BY hid, id'),
    };
  } finally {
    db.close();
  }
}

describe('migration from the previous version', () => {
  let token = '';
  let H = '';
  const ids: Record<string, string> = {};
  const before: Record<string, any> = {};
  let editSeq = 0;

  it('previous version fills DATA_DIR', async () => {
    srv = await startServer(0, dir);
    const reg = await call('POST', '/api/auth/register', { email: 'old@test.io', password: 'password123' });
    token = reg.body.token;
    H = `/api/households/${(await call('POST', '/api/households', { name: 'Old', baseCurrency: 'RUB' }, token)).body.id}`;
    const mk = async (name: string, type: string, taxId: string | null = null) => (await call('POST', `${H}/entities`, { name, type, taxId }, token)).body.id;
    ids.ru = await mk('ООО Ру', 'llc');
    ids.fr = await mk('SAS Fr', 'llc', siren('73282932'));
    ids.none = await mk('Trust', 'trust');
    ids.ind = await mk('Иван', 'individual');
    ids.gone = await mk('Удалённое', 'llc');
    await call('PUT', `${H}/entities/${ids.ru}/books`, { framework: 'ru', currency: 'RUB' }, token);
    await call('PUT', `${H}/entities/${ids.fr}/books`, { framework: 'fr', currency: 'EUR' }, token);
    await call('PUT', `${H}/entities/${ids.gone}/books`, { framework: 'ru', currency: 'RUB' }, token);
    await call('DELETE', `${H}/entities/${ids.gone}`, undefined, token);
    await call('POST', `${H}/ownerships`, { ownerId: ids.ind, ownedId: ids.ru, percent: '100', from: '2024-01-01', to: null }, token);
    await call('POST', `${H}/entities/${ids.ru}/chart`, { code: '51.01', name: 'Сбер' }, token);
    const post = (e: string, date: string, lines: any[]) =>
      call('POST', `${H}/entities/${e}/entries`, { date, journal: 'OD', label: 'Old', pieceRef: 'O', lines }, token);
    await post(ids.ru, '2025-02-01', [{ account: '51.01', debit: 1_000, credit: 0 }, { account: '91.01', debit: 0, credit: 1_000 }]);
    await post(ids.ru, '2026-02-01', [{ account: '51.01', debit: 700, credit: 0 }, { account: '80', debit: 0, credit: 700 }]);
    await post(ids.fr, '2025-02-01', [{ account: '512', debit: 5_000, credit: 0 }, { account: '706', debit: 0, credit: 5_000 }]);
    expect((await call('POST', `${H}/entities/${ids.ru}/close-year`, { year: 2025 }, token)).status).toBe(200);
    expect((await call('POST', `${H}/entities/${ids.fr}/close-year`, { year: 2025 }, token)).status).toBe(200);
    const p = await call('PATCH', `${H}/entities/${ids.ru}`, { name: 'ООО Ру X' }, token);
    expect(p.status).toBe(200);
    editSeq = (await call('GET', `${H}/changes?since=0`, undefined, token)).body.changes.at(-1).seq;
    before.tbRu = (await call('GET', `${H}/entities/${ids.ru}/trial-balance?from=2025-01-01&to=2026-12-31`, undefined, token)).body;
    before.tbFr = (await call('GET', `${H}/entities/${ids.fr}/trial-balance?from=2025-01-01&to=2026-12-31`, undefined, token)).body;
    before.isRu = (await call('GET', `${H}/entities/${ids.ru}/income-statement?year=2025`, undefined, token)).body;
    before.cons = (await call('GET', `${H}/consolidation?parentId=${ids.ru}&year=2026`, undefined, token)).body;
    before.entries = (await call('GET', `${H}/entities/${ids.ru}/entries`, undefined, token)).body;
    before.ownerships = (await call('GET', `${H}/ownerships`, undefined, token)).body;
    await srv.close();
    srv = null;
    // turn the data into what the previous version wrote
    const db = new DatabaseSync(path.join(dir, 'budget.db'));
    for (const r of db.prepare("SELECT hid, id, data FROM ents WHERE type = 'entity'").all() as any[]) {
      const d = JSON.parse(r.data);
      delete d.residence;
      db.prepare("UPDATE ents SET data = ? WHERE hid = ? AND type = 'entity' AND id = ?").run(JSON.stringify(d), r.hid, r.id);
    }
    // audit images of the previous version had no residence either: strip it and re-chain the hashes
    const strip = (v: string | null) => {
      if (!v) return v;
      const o = JSON.parse(v);
      if (o && typeof o === 'object' && 'residence' in o && 'taxId' in o) delete o.residence;
      return JSON.stringify(o);
    };
    for (const h of db.prepare('SELECT id FROM households').all() as any[]) {
      let prev = '0'.repeat(64);
      for (const r of db.prepare('SELECT * FROM audit WHERE hid = ? ORDER BY n').all(h.id) as any[]) {
        const b = r.entity === 'entity' ? strip(r.before) : r.before;
        const a = r.entity === 'entity' ? strip(r.after) : r.after;
        const e = { n: r.n, at: r.at, actor: r.actor, source: r.source, entity: r.entity, id: r.id, action: r.action, before: b ? JSON.parse(b) : null, after: a ? JSON.parse(a) : null, prevHash: prev };
        const hash = sha256(prev + '\n' + canon(e));
        db.prepare('UPDATE audit SET before = ?, after = ?, prev_hash = ?, hash = ? WHERE hid = ? AND n = ?').run(b, a, prev, hash, h.id, r.n);
        prev = hash;
      }
      db.prepare('UPDATE households SET audit_hash = ? WHERE id = ?').run(prev, h.id);
    }
    db.exec("DELETE FROM meta WHERE k LIKE 'migration:%'");
    db.exec('DROP TABLE fo_dividends; DROP TABLE fo_assets; DROP TABLE fo_asset_posted;');
    db.close();
  });

  let migrated: any;
  it('new version migrates on first start', async () => {
    const old = dump();
    srv = await startServer(0, dir);
    migrated = dump();
    // everything except entity JSON is byte-identical; entity rows keep version/seq/ord
    for (const k of ['households', 'audit', 'users', 'members', 'books', 'chart', 'entries', 'txs']) expect(migrated[k]).toEqual(old[k]);
    expect(migrated.ents.length).toBe(old.ents.length);
    migrated.ents.forEach((r: any, i: number) => {
      const o = old.ents[i];
      expect({ ...r, data: undefined }).toEqual({ ...o, data: undefined });
      if (r.type !== 'entity') expect(r.data).toBe(o.data);
      else {
        const exp = JSON.parse(o.data);
        const fw = r.id === ids.fr ? 'FR' : r.id === ids.ru || r.id === ids.gone ? 'RU' : null;
        expect(JSON.parse(r.data)).toEqual({ ...exp, residence: fw });
      }
    });
    // API: token still valid, residence derived from books, versions unchanged
    const ents = (await call('GET', `${H}/entities`, undefined, token)).body;
    const by = (id: string) => ents.find((e: any) => e.id === id);
    expect(by(ids.ru)).toMatchObject({ residence: 'RU', version: 2, name: 'ООО Ру X' });
    expect(by(ids.fr)).toMatchObject({ residence: 'FR', version: 1 });
    expect(by(ids.none)).toMatchObject({ residence: null, version: 1 });
    expect(by(ids.ind)).toMatchObject({ residence: null, version: 1 });
    expect((await call('GET', `${H}/entities/${ids.ru}/trial-balance?from=2025-01-01&to=2026-12-31`, undefined, token)).body).toEqual(before.tbRu);
    expect((await call('GET', `${H}/entities/${ids.fr}/trial-balance?from=2025-01-01&to=2026-12-31`, undefined, token)).body).toEqual(before.tbFr);
    expect((await call('GET', `${H}/entities/${ids.ru}/income-statement?year=2025`, undefined, token)).body).toEqual(before.isRu);
    expect((await call('GET', `${H}/consolidation?parentId=${ids.ru}&year=2026`, undefined, token)).body).toEqual(before.cons);
    expect((await call('GET', `${H}/entities/${ids.ru}/entries`, undefined, token)).body).toEqual(before.entries);
    expect((await call('GET', `${H}/ownerships`, undefined, token)).body).toEqual(before.ownerships);
    expect((await call('GET', `${H}/entities/${ids.ru}/books`, undefined, token)).body.closedYears).toEqual([2025]);
    const chart = (await call('GET', `${H}/entities/${ids.ru}/chart`, undefined, token)).body.map((a: any) => a.code);
    expect(chart).toContain('02');
    expect(chart).toContain('51.01');
    expect((await call('GET', `${H}/entities/${ids.fr}/chart`, undefined, token)).body.map((a: any) => a.code)).toEqual(
      expect.arrayContaining(['2813', '442', '457', '6811']),
    );
    const ch = (await call('GET', `${H}/changes?since=0`, undefined, token)).body;
    expect(ch.changes.at(-1).seq).toBe(editSeq);
    expect((await call('GET', `${H}/audit/verify`, undefined, token)).body).toMatchObject({ ok: true });
  });

  it('second start changes nothing', async () => {
    await srv!.close();
    srv = await startServer(0, dir);
    expect(dump()).toEqual(migrated);
  });

  it('works after migration: updates keep residence, new features', async () => {
    const p = await call('PATCH', `${H}/entities/${ids.ru}`, { name: 'ООО Ру 2' }, token);
    expect(p.body).toMatchObject({ residence: 'RU', version: 3 });
    await call('PATCH', `${H}/entities/${ids.ind}`, { residence: 'RU' }, token);
    // dividends on the migrated books (retained earnings 1 000 after the 2025 closing)
    const d = await call('POST', `${H}/entities/${ids.ru}/dividends`, { date: '2026-03-01', amount: 1_000, pieceRef: 'D1' }, token);
    expect(d.status).toBe(422);
    expect(d.body.error).toMatchObject({ code: 'ACCOUNT_NOT_LEAF', account: '51' });
    const fa = await call('POST', `${H}/entities/${ids.ru}/fixed-assets`, { name: 'PC', account: '01', cost: 1_200, inServiceDate: '2026-01-10', usefulLifeMonths: 12 }, token);
    expect(fa.status).toBe(201);
    const dep = await call('POST', `${H}/entities/${ids.ru}/depreciation`, { through: '2026-02-28' }, token);
    expect(dep.body.entries.map((x: any) => [x.number, x.pieceRef])).toEqual([[2, 'AM202602']]);
  });
});

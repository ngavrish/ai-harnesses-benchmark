/** CHANGE.md §1 (entity residence), §2 (new built-in accounts), §6 (data migration). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupHousehold, startTestServer, type TestServer } from './helpers.js';

let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer();
});
afterAll(async () => {
  await ts.close();
});

describe('entity residence', () => {
  it('create / patch / validation', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const c1 = await ts.api('POST', `${h.H}/entities`, { name: 'A', type: 'llc', residence: 'RU' }, h.token);
    expect(c1.status).toBe(201);
    expect(c1.body.residence).toBe('RU');
    const c2 = await ts.api('POST', `${h.H}/entities`, { name: 'B', type: 'individual' }, h.token);
    expect(c2.status).toBe(201);
    expect(c2.body.residence).toBeNull();
    const c3 = await ts.api('POST', `${h.H}/entities`, { name: 'C', type: 'llc', residence: null }, h.token);
    expect(c3.body.residence).toBeNull();
    for (const bad of ['ru', 'RUS', 1, '', 'R1']) {
      const r = await ts.api('POST', `${h.H}/entities`, { name: `X${String(bad)}`, type: 'llc', residence: bad }, h.token);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION');
    }
    const E = `${h.H}/entities/${c1.body.id}`;
    const p1 = await ts.api('PATCH', E, { residence: 'FR' }, h.token);
    expect(p1.status).toBe(200);
    expect(p1.body.residence).toBe('FR');
    const p2 = await ts.api('PATCH', E, { name: 'A2' }, h.token);
    expect(p2.body.residence).toBe('FR');
    expect((await ts.api('PATCH', E, { residence: 'fr' }, h.token)).status).toBe(400);
    const p3 = await ts.api('PATCH', E, { residence: null }, h.token);
    expect(p3.body.residence).toBeNull();
    expect((await ts.api('GET', E, undefined, h.token)).body.residence).toBeNull();
    const list = await ts.api('GET', `${h.H}/entities`, undefined, h.token);
    expect(list.body.every((e: any) => 'residence' in e)).toBe(true);
  });

  it('sync create/update and changes feed', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const id = '0190a000-0000-7000-8000-0000000000e1';
    const push = (ops: any[]) => ts.api('POST', `${h.H}/sync`, { clientId: 'c1', ops }, h.token);
    const r1 = await push([{ opId: '1', entity: 'entity', action: 'create', id, data: { name: 'S', type: 'llc', residence: 'DE' } }]);
    expect(r1.body.results[0]).toMatchObject({ status: 'applied', entity: { id, residence: 'DE' } });
    const r2 = await push([{ opId: '2', entity: 'entity', action: 'update', id, baseVersion: 1, data: { residence: 'FR' } }]);
    expect(r2.body.results[0]).toMatchObject({ status: 'applied', entity: { residence: 'FR', version: 2 } });
    const r3 = await push([{ opId: '3', entity: 'entity', action: 'update', id, baseVersion: 2, data: { residence: 'xx' } }]);
    expect(r3.body.results[0]).toMatchObject({ status: 'rejected', code: 'VALIDATION' });
    const id2 = '0190a000-0000-7000-8000-0000000000e2';
    const r4 = await push([{ opId: '4', entity: 'entity', action: 'create', id: id2, data: { name: 'T', type: 'trust' } }]);
    expect(r4.body.results[0].entity.residence).toBeNull();
    const ch = await ts.api('GET', `${h.H}/changes?since=0`, undefined, h.token);
    const ents = ch.body.changes.filter((x: any) => x.entity === 'entity');
    expect(ents.find((x: any) => x.id === id).data.residence).toBe('FR');
    expect(ents.find((x: any) => x.id === id2).data.residence).toBeNull();
  });

  it('backup/restore keeps residence; old backup without residence restores as null', async () => {
    const h = await setupHousehold(ts, 'EUR');
    await ts.api('POST', `${h.H}/entities`, { name: 'A', type: 'llc', residence: 'RU' }, h.token);
    const bk = await ts.api('GET', `${h.H}/backup`, undefined, h.token);
    expect(bk.status).toBe(200);
    expect(bk.body.entities[0].residence).toBe('RU');
    const rs = await ts.api('POST', '/api/households/restore', bk.body, h.token);
    expect(rs.status).toBe(201);
    const got = await ts.api('GET', `/api/households/${rs.body.id}/entities`, undefined, h.token);
    expect(got.body[0].residence).toBe('RU');
    const old = JSON.parse(JSON.stringify(bk.body));
    for (const e of old.entities) delete e.residence;
    const rs2 = await ts.api('POST', '/api/households/restore', old, h.token);
    expect(rs2.status).toBe(201);
    const got2 = await ts.api('GET', `/api/households/${rs2.body.id}/entities`, undefined, h.token);
    expect(got2.body[0].residence).toBeNull();
  });
});

describe('new built-in accounts', () => {
  it('ru 02, fr 2813/442/457/6811, fr custom 4571', async () => {
    const h = await setupHousehold(ts, 'EUR');
    const ru = (await ts.api('POST', `${h.H}/entities`, { name: 'OOO', type: 'llc' }, h.token)).body;
    const fr = (await ts.api('POST', `${h.H}/entities`, { name: 'SAS', type: 'llc', taxId: '732829320' }, h.token)).body;
    expect((await ts.api('PUT', `${h.H}/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token)).status).toBe(200);
    expect((await ts.api('PUT', `${h.H}/entities/${fr.id}/books`, { framework: 'fr', currency: 'EUR' }, h.token)).status).toBe(200);
    const ruChart = (await ts.api('GET', `${h.H}/entities/${ru.id}/chart`, undefined, h.token)).body;
    expect(ruChart).toContainEqual({ code: '02', name: 'Амортизация основных средств', custom: false });
    expect(ruChart[0].code).toBe('01');
    expect(ruChart[1].code).toBe('02');
    const frChart = (await ts.api('GET', `${h.H}/entities/${fr.id}/chart`, undefined, h.token)).body;
    expect(frChart).toContainEqual({ code: '2813', name: 'Amortissements des constructions', custom: false });
    expect(frChart).toContainEqual({ code: '442', name: "Contributions, impôts et taxes recouvrés pour le compte de l'État", custom: false });
    expect(frChart).toContainEqual({ code: '457', name: 'Associés - dividendes à payer', custom: false });
    expect(frChart).toContainEqual({
      code: '6811',
      name: 'Dotations aux amortissements sur immobilisations incorporelles et corporelles',
      custom: false,
    });
    const codes = frChart.map((x: any) => x.code);
    expect(codes).toEqual([...codes].sort());
    const sub = await ts.api('POST', `${h.H}/entities/${fr.id}/chart`, { code: '4571', name: 'Dividendes A' }, h.token);
    expect(sub.status).toBe(201);
    const rsub = await ts.api('POST', `${h.H}/entities/${ru.id}/chart`, { code: '02.01', name: 'Амортизация зданий' }, h.token);
    expect(rsub.status).toBe(201);
  });
});

describe('residence data migration', () => {
  it('sets RU/FR/null without touching version, seq, history, audit; idempotent', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig-'));
    try {
      let s = await startTestServer({ DATA_DIR: dir });
      const h = await setupHousehold(s, 'EUR');
      const mk = async (body: any) => (await s.api('POST', `${h.H}/entities`, body, h.token)).body;
      const ru = await mk({ name: 'OOO', type: 'llc' });
      const fr = await mk({ name: 'SAS', type: 'llc', taxId: '732829320' });
      const ind = await mk({ name: 'Me', type: 'individual' });
      const plain = await mk({ name: 'Plain', type: 'trust', residence: 'DE' });
      await s.api('PUT', `${h.H}/entities/${ru.id}/books`, { framework: 'ru', currency: 'RUB' }, h.token);
      await s.api('PUT', `${h.H}/entities/${fr.id}/books`, { framework: 'fr', currency: 'EUR' }, h.token);
      await s.api('PATCH', `${h.H}/entities/${ru.id}`, { name: 'OOO2' }, h.token);
      await s.close();

      // simulate previous-version data: no residence key on entity rows (except `plain`, which keeps DE), no meta flag
      const db = new DatabaseSync(path.join(dir, 'budget.db'));
      const rows = db.prepare("SELECT ord, id, data FROM ent WHERE type = 'entity'").all() as Array<{ ord: number; id: string; data: string }>;
      for (const r of rows) {
        if (r.id === plain.id) continue;
        const o = JSON.parse(r.data);
        delete o.residence;
        db.prepare('UPDATE ent SET data = ? WHERE ord = ?').run(JSON.stringify(o), r.ord);
      }
      const hrows = db.prepare("SELECT seq, hid, id, data FROM history WHERE type = 'entity' AND data IS NOT NULL").all() as Array<any>;
      for (const r of hrows) {
        if (r.id === plain.id) continue;
        const o = JSON.parse(r.data);
        delete o.residence;
        db.prepare('UPDATE history SET data = ? WHERE hid = ? AND seq = ?').run(JSON.stringify(o), r.hid, r.seq);
      }
      db.prepare("DELETE FROM meta WHERE k = 'mig_residence'").run();
      const snap = () => ({
        versions: db.prepare("SELECT id, version, seq FROM ent WHERE type = 'entity' ORDER BY ord").all(),
        hhSeq: (db.prepare('SELECT seq FROM households WHERE id = ?').get(h.hid) as any).seq,
        history: (db.prepare('SELECT count(*) AS n FROM history').get() as any).n,
        audit: (db.prepare('SELECT count(*) AS n FROM audit').get() as any).n,
        auditHash: (db.prepare('SELECT audit_hash FROM households WHERE id = ?').get(h.hid) as any).audit_hash,
      });
      const before = snap();
      const rawBefore = JSON.parse((db.prepare('SELECT data FROM ent WHERE id = ?').get(ru.id) as any).data);
      expect('residence' in rawBefore).toBe(false);
      db.close();

      const check = async () => {
        s = await startTestServer({ DATA_DIR: dir });
        const get = async (id: string) => (await s.api('GET', `${h.H}/entities/${id}`, undefined, h.token)).body;
        expect((await get(ru.id)).residence).toBe('RU');
        expect((await get(fr.id)).residence).toBe('FR');
        expect((await get(ind.id)).residence).toBeNull();
        expect((await get(plain.id)).residence).toBe('DE');
        expect((await get(ru.id)).version).toBe(2);
        const ch = await s.api('GET', `${h.H}/changes?since=0`, undefined, h.token);
        expect(ch.body.cursor).toBe(before.hhSeq);
        const sn = await s.api('GET', `${h.H}/snapshot?seq=${before.hhSeq}`, undefined, h.token);
        expect(sn.status).toBe(200);
        expect(sn.body.entities).toHaveLength(4);
        expect(sn.body.entities.every((e: any) => 'residence' in e)).toBe(true);
        await s.close();
        const db2 = new DatabaseSync(path.join(dir, 'budget.db'));
        const raw = JSON.parse((db2.prepare('SELECT data FROM ent WHERE id = ?').get(ind.id) as any).data);
        expect(raw.residence).toBeNull();
        const after = {
          versions: db2.prepare("SELECT id, version, seq FROM ent WHERE type = 'entity' ORDER BY ord").all(),
          hhSeq: (db2.prepare('SELECT seq FROM households WHERE id = ?').get(h.hid) as any).seq,
          history: (db2.prepare('SELECT count(*) AS n FROM history').get() as any).n,
          audit: (db2.prepare('SELECT count(*) AS n FROM audit').get() as any).n,
          auditHash: (db2.prepare('SELECT audit_hash FROM households WHERE id = ?').get(h.hid) as any).audit_hash,
        };
        expect(after).toEqual(before);
        expect((db2.prepare("SELECT v FROM meta WHERE k = 'mig_residence'").get() as any)?.v).toBeTruthy();
        db2.close();
      };
      await check();
      await check();

      // sync field merge across the upgrade: pre-upgrade history rows lack `residence` — that is not a server change
      s = await startTestServer({ DATA_DIR: dir });
      const push = (ops: any[], clientId: string) => s.api('POST', `${h.H}/sync`, { clientId, ops }, h.token);
      const a = await push([{ opId: 'a1', entity: 'entity', action: 'update', id: ru.id, baseVersion: 2, data: { name: 'OOO3' } }], 'A');
      expect(a.body.results[0]).toMatchObject({ status: 'applied', entity: { name: 'OOO3', residence: 'RU', version: 3 } });
      const b = await push([{ opId: 'b1', entity: 'entity', action: 'update', id: ru.id, baseVersion: 2, data: { residence: 'FR' } }], 'B');
      expect(b.body.results[0].conflicts ?? []).not.toContain('residence');
      expect(b.body.results[0].entity).toMatchObject({ name: 'OOO3', residence: 'FR', version: 4 });
      // a real post-upgrade server change of residence still conflicts
      const c = await push([{ opId: 'c1', entity: 'entity', action: 'update', id: ru.id, baseVersion: 3, data: { residence: 'DE' } }], 'C');
      expect(c.body.results[0]).toMatchObject({ status: 'merged', conflicts: ['residence'], entity: { residence: 'FR' } });
      // pre-upgrade entity whose old history has no `residence` (ind): stale-base rename + residence set both apply
      const d1 = await push([{ opId: 'd1', entity: 'entity', action: 'update', id: ind.id, baseVersion: 1, data: { name: 'Me2' } }], 'A');
      expect(d1.body.results[0].status).toBe('applied');
      const d2 = await push([{ opId: 'd2', entity: 'entity', action: 'update', id: ind.id, baseVersion: 1, data: { residence: 'RU' } }], 'B');
      expect(d2.body.results[0].conflicts ?? []).not.toContain('residence');
      expect(d2.body.results[0].entity).toMatchObject({ name: 'Me2', residence: 'RU' });
      await s.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

/**
 * CHANGE4.md §4 — the new server on a DATA_DIR written by the previous version (commit 0de1e95, CHANGE.md–CHANGE3.md).
 * Fixture: test/fixtures/change4/v3.db + expected.json, produced by test/fixtures/change4/gen.mjs against the old build.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { startTestServer } from './helpers.js';

const fx = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'change4');
const expected = JSON.parse(fs.readFileSync(path.join(fx, 'expected.json'), 'utf8'));
const { R, R2, L1, L2, L3, L4 } = expected.ids;
const POSTED: Record<string, string | null> = { [L1]: '2026-03-31', [L2]: '2026-03-15', [L3]: null, [L4]: '2026-01-30' };
const upgraded = (l: any) => ({ ...l, version: 1, postedThrough: POSTED[l.id] });

describe('migration from the previous version DATA_DIR (CHANGE4)', () => {
  it('keeps data, journal and audit; leases get version 1 and postedThrough; idempotent', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-v3mig-'));
    fs.copyFileSync(path.join(fx, 'v3.db'), path.join(dir, 'budget.db'));
    const counts = () => {
      const db = new DatabaseSync(path.join(dir, 'budget.db'));
      const r = {
        ent: db.prepare('SELECT type, id, version, seq, data FROM ent ORDER BY ord').all(),
        hh: db.prepare('SELECT id, seq, audit_n, audit_hash FROM households').all(),
        history: (db.prepare('SELECT count(*) AS n FROM history').get() as any).n,
        audit: (db.prepare('SELECT count(*) AS n FROM audit').get() as any).n,
        leases: db.prepare('SELECT id, data FROM fo_leases ORDER BY ord').all(),
        entries: (db.prepare('SELECT count(*) AS n FROM fo_entries').get() as any).n,
      };
      db.close();
      return r;
    };
    const before = counts();
    try {
      for (let run = 0; run < 2; run++) {
        const s = await startTestServer({ DATA_DIR: dir });
        try {
          const token = (await s.api('POST', '/api/auth/login', { email: expected.email, password: expected.password })).body.token;
          const H = `/api/households/${expected.hid}`;
          for (const [p, old] of Object.entries<any>(expected.get)) {
            const r = await s.api('GET', H + p, undefined, token);
            expect(r.status, p).toBe(200);
            expect(r.body, p).toEqual(/\/leases$/.test(p) ? old.map(upgraded) : old);
          }
        } finally {
          await s.close();
        }
        expect(counts()).toEqual(before);
      }
      const s = await startTestServer({ DATA_DIR: dir });
      try {
        const token = (await s.api('POST', '/api/auth/login', { email: expected.email, password: expected.password })).body.token;
        const H = `/api/households/${expected.hid}`;
        const ER = `${H}/entities/${R}`;
        const cursor = expected.get['/changes?since=0'].cursor;
        const snapAt = async (n: number) => (await s.api('GET', `${H}/snapshot?seq=${n}`, undefined, token)).body.leases;
        const all = [...expected.get[`/entities/${R}/leases`], ...expected.get[`/entities/${R2}/leases`]].map(upgraded);
        expect(await snapAt(cursor)).toEqual(all);
        expect((await s.api('GET', `${H}/changes?since=${cursor}`, undefined, token)).body).toEqual({ cursor, changes: [] });
        // next change of an existing lease → appears in changes
        const p = await s.api('POST', `${ER}/leases/post`, { through: '2026-06-30' }, token);
        expect(p.status).toBe(200);
        const ch = (await s.api('GET', `${H}/changes?since=${cursor}`, undefined, token)).body;
        expect(ch.changes.map((x: any) => [x.seq, x.entity, x.id, x.data.version, x.data.postedThrough])).toEqual([
          [cursor + 1, 'lease', L1, 2, '2026-06-30'],
          [cursor + 2, 'lease', L2, 2, '2026-06-15'],
        ]);
        const au = (await s.api('GET', `${H}/audit?limit=1000`, undefined, token)).body.entries.slice(-2);
        expect(au[0]).toMatchObject({ entity: 'lease', id: L1, action: 'update', source: 'rest', before: upgraded(expected.get[`/entities/${R}/leases`][0]) });
        expect((await s.api('GET', `${H}/audit/verify`, undefined, token)).body).toMatchObject({ ok: true });
        // snapshots before and after the first change
        expect(await snapAt(cursor)).toEqual(all);
        expect((await snapAt(cursor + 2)).map((x: any) => x.version)).toEqual([2, 2, 1, 1]);
        // undo of the change refused; modify and sync create work
        expect((await s.api('POST', `${H}/undo`, { seq: cursor + 1 }, token)).status).toBe(400);
        const id = crypto.randomUUID();
        const sy = await s.api('POST', `${H}/sync`, {
          clientId: 'm', ops: [{ opId: '1', entity: 'lease', action: 'create', id, data: { entityId: R2, name: 'Van', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-07-01', termMonths: 3, payment: 100, annualRate: '0' } }],
        }, token);
        expect(sy.body.results[0]).toMatchObject({ status: 'applied', entity: { id, version: 1 } });
        expect(sy.body.cursor).toBe(cursor + 3);
      } finally {
        await s.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

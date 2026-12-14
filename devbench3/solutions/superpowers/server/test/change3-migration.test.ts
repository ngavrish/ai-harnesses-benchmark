/**
 * CHANGE3.md — the new server on a DATA_DIR written by the previous version (commit 0d5da8d, CHANGE.md + CHANGE2.md).
 * Fixture: test/fixtures/change3/v2.db + expected.json, produced by test/fixtures/change3/gen.mjs against the old build.
 * CHANGE3 changes no old response, so every recorded GET must be returned unchanged.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { startTestServer } from './helpers.js';

const fx = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'change3');
const expected = JSON.parse(fs.readFileSync(path.join(fx, 'expected.json'), 'utf8'));

describe('migration from the previous version DATA_DIR (CHANGE3)', () => {
  it('keeps all data and responses, leases available on old ru books; idempotent', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-v2mig-'));
    fs.copyFileSync(path.join(fx, 'v2.db'), path.join(dir, 'budget.db'));
    const counts = () => {
      const db = new DatabaseSync(path.join(dir, 'budget.db'));
      const r = {
        ent: db.prepare('SELECT id, version, seq FROM ent ORDER BY ord').all(),
        hh: db.prepare('SELECT id, seq, audit_n, audit_hash FROM households').all(),
        history: (db.prepare('SELECT count(*) AS n FROM history').get() as any).n,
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
          const login = await s.api('POST', '/api/auth/login', { email: expected.email, password: expected.password });
          expect(login.status).toBe(200);
          const token = login.body.token;
          const H = `/api/households/${expected.hid}`;
          for (const [p, old] of Object.entries<any>(expected.get)) {
            const r = await s.api('GET', H + p, undefined, token);
            expect(r.status, p).toBe(200);
            expect(r.body, p).toEqual(old);
          }
          const ru = await s.api('GET', `${H}/entities/${expected.ids.R}/leases`, undefined, token);
          expect(ru.status).toBe(200);
          expect(ru.body).toEqual([]);
          const fr = await s.api('GET', `${H}/entities/${expected.ids.F}/leases`, undefined, token);
          expect(fr.status).toBe(422);
          expect(fr.body.error.code).toBe('UNSUPPORTED');
        } finally {
          await s.close();
        }
        expect(counts()).toEqual(before);
      }
      // the new feature works on old books (USD subaccounts 76.02 / 52.01 of R, 2025 closed)
      const s = await startTestServer({ DATA_DIR: dir });
      try {
        const token = (await s.api('POST', '/api/auth/login', { email: expected.email, password: expected.password })).body.token;
        const E = `/api/households/${expected.hid}/entities/${expected.ids.R}`;
        const l = await s.api('POST', `${E}/leases`, {
          name: 'Office', assetAccount: '01', liabilityAccount: '76.02', cashAccount: '52.01', startDate: '2026-07-01', termMonths: 12, payment: 100000, annualRate: '10',
        }, token);
        expect(l.status).toBe(201);
        expect(l.body.currency).toBe('USD');
        const p = await s.api('POST', `${E}/leases/post`, { through: '2026-12-31' }, token);
        expect(p.status).toBe(200);
        expect(p.body.entries).toHaveLength(6);
        expect((await s.api('GET', `${E}/leases/${l.body.id}/schedule`, undefined, token)).body.rows.filter((r: any) => r.entryId).length).toBe(5);
      } finally {
        await s.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

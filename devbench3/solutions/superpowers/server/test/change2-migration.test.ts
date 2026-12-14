/**
 * CHANGE2.md §7 — the new server on a DATA_DIR written by the previous version (commit dcb7be4, CHANGE.md №1).
 * Fixture: test/fixtures/change2/v1.db + expected.json, produced by test/fixtures/change2/gen.mjs against the old build.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { startTestServer } from './helpers.js';

const fx = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'change2');
const expected = JSON.parse(fs.readFileSync(path.join(fx, 'expected.json'), 'utf8'));
const NEW_FR = ['1515', '476', '477', '666', '6865', '766'];
const strCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** What the new version must answer for an old GET response. */
function upgraded(p: string, old: any): any {
  const m = /^\/entities\/([^/]+)\/(entries|chart)$/.exec(p);
  if (m) {
    const books = expected.get[`/entities/${m[1]}/books`];
    if (m[2] === 'entries') {
      return old.map((e: any) => ({ ...e, lines: e.lines.map((l: any) => ({ ...l, currency: books.currency, currencyAmount: l.debit || l.credit })) }));
    }
    if (books.framework === 'ru') return old;
    return [...old, ...NEW_FR.map((code) => ({ code, custom: false }))].sort((a, b) => strCmp(a.code, b.code));
  }
  if (p.startsWith('/consolidation')) {
    return { ...old, currency: 'RUB', translation: [], totalTranslation: 0, associates: expect.any(Array), totalAssociates: expect.any(Number) };
  }
  return old;
}

describe('migration from the previous version DATA_DIR (CHANGE2 §7)', () => {
  it('keeps all data, adds line currency fields and fr accounts, reports unchanged; idempotent', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-v1mig-'));
    fs.copyFileSync(path.join(fx, 'v1.db'), path.join(dir, 'budget.db'));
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
            if (p.startsWith('/entities/') && p.endsWith('/chart')) {
              expect(r.body.map((x: any) => ({ code: x.code, custom: x.custom })), p).toEqual(upgraded(p, old.map((x: any) => ({ code: x.code, custom: x.custom }))));
              for (const row of old) expect(r.body.find((x: any) => x.code === row.code), p).toEqual(row);
            } else {
              expect(r.body, p).toEqual(upgraded(p, old));
            }
          }
          // the 25 % RUB associate is reported by the equity method
          const c = await s.api('GET', `${H}/consolidation?parentId=${expected.ids.R}&year=2026`, undefined, token);
          expect(c.body.associates).toEqual([{ entityId: expected.ids.R3, interest: '25.000000', equity: 400001, share: 100000 }]);
          expect(c.body.totalAssociates).toBe(100000);
          // old books keep working with the new features
          const fr = `${H}/entities/${expected.ids.F}`;
          expect((await s.api('GET', `${fr}/currency-balances?date=2026-12-31`, undefined, token)).body).toEqual([]);
        } finally {
          await s.close();
        }
        expect(counts()).toEqual(before);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

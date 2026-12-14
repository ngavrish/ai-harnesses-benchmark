import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../src/app.js';
import { client, newUser } from './helpers.js';
import { db } from '../src/db.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-mig-'));
const env = { TEST_CLOCK: '1', RATE_LIMIT: '100000' };
let srv: RunningServer | null = null;

afterAll(async () => {
  await srv?.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

function familyPlan(hid: string): void {
  const sub = {
    id: 'sub_1', customer: 'c', plan: 'family', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00.000Z',
    cancelAtPeriodEnd: false, pastDueSince: null, reference: 'r', version: 1,
  };
  db().immediate(() => db().run("INSERT INTO kv (hid, k, v) VALUES (?, 'subscription', ?) ON CONFLICT(hid, k) DO UPDATE SET v = excluded.v", hid, JSON.stringify(sub)));
}

function dbState(hid: string) {
  const d = db();
  return {
    ent: d.all("SELECT type, id, version, seq, deleted, ord FROM ent WHERE hid = ? ORDER BY type, id", hid),
    hh: d.get('SELECT seq, audit_n, audit_hash FROM households WHERE id = ?', hid),
    hist: d.all('SELECT * FROM hist WHERE hid = ? ORDER BY seq', hid),
    audit: d.all('SELECT * FROM audit WHERE hid = ? ORDER BY n', hid),
    entries: d.all('SELECT * FROM acc_entries WHERE hid = ? ORDER BY ord', hid),
    chart: d.all('SELECT * FROM acc_chart WHERE hid = ? ORDER BY entity_id, code', hid),
    books: d.all('SELECT * FROM acc_books WHERE hid = ? ORDER BY ord', hid),
  };
}

async function restart(): Promise<string> {
  await srv!.close();
  srv = await startServer({ port: 0, dataDir, env });
  return `http://127.0.0.1:${srv.port}`;
}

describe('migration from the previous version', () => {
  it('backfills residence without touching version/seq/hist/audit; reports unchanged; idempotent', async () => {
    srv = await startServer({ port: 0, dataDir, env });
    let base = `http://127.0.0.1:${srv.port}`;
    await client(base).put('/api/__test/clock', { now: '2026-06-15T12:00:00Z' });
    const u = await newUser(base);
    const hid = (await u.post('/api/households', { name: 'Home', baseCurrency: 'EUR' })).body.id as string;
    const H = `/api/households/${hid}`;
    familyPlan(hid);
    const mk = async (name: string, type: string, taxId: string | null = null) => (await u.post(`${H}/entities`, { name, type, taxId })).body.id as string;
    const fr = await mk('SAS', 'llc', '443061841');
    const ru = await mk('OOO', 'llc');
    const person = await mk('Ivan', 'individual');
    const trust = await mk('Trust', 'trust');
    const gone = await mk('Gone', 'llc');
    await u.del(`${H}/entities/${gone}`);
    await u.patch(`${H}/entities/${trust}`, { taxId: 'T-1' });
    await u.post(`${H}/ownerships`, { ownerId: person, ownedId: ru, percent: '100', from: '2020-01-01' });
    await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' });
    await u.put(`${H}/entities/${ru}/books`, { framework: 'ru', currency: 'RUB' });
    await u.post(`${H}/entities/${fr}/chart`, { code: '5121', name: 'BNP' });
    const post = (id: string, date: string, lines: unknown[]) => u.post(`${H}/entities/${id}/entries`, { date, journal: 'OD', label: 'Op', pieceRef: 'P', lines });
    expect((await post(fr, '2025-03-01', [{ account: '5121', debit: 1000, credit: 0 }, { account: '706', debit: 0, credit: 1000 }])).status).toBe(201);
    expect((await post(fr, '2025-04-01', [{ account: '606', debit: 300, credit: 0 }, { account: '5121', debit: 0, credit: 300 }])).status).toBe(201);
    expect((await u.post(`${H}/entities/${fr}/close-year`, { year: 2025 })).status).toBe(200);
    expect((await post(ru, '2026-01-10', [{ account: '51', debit: 500, credit: 0 }, { account: '91.01', debit: 0, credit: 500 }])).status).toBe(201);

    // turn the DATA_DIR into a previous-version one: no residence in entity data, migration not recorded
    db().immediate(() => {
      for (const r of db().all<{ id: string; data: string }>("SELECT id, data FROM ent WHERE hid = ? AND type = 'entity'", hid)) {
        const o = JSON.parse(r.data);
        delete o.residence;
        db().run("UPDATE ent SET data = ? WHERE hid = ? AND type = 'entity' AND id = ?", JSON.stringify(o), hid, r.id);
      }
      db().run("DELETE FROM meta WHERE k = 'migration.residence.v1'");
    });
    expect((await u.get(`${H}/entities/${ru}`)).body.residence).toBeUndefined();

    const reports = async (b: string) => {
      const c = client(b, u.token);
      return {
        changes: (await c.get(`${H}/changes?since=0`)).body.cursor,
        verify: (await c.get(`${H}/audit/verify`)).body,
        tbFr: (await c.get(`${H}/entities/${fr}/trial-balance?from=2025-01-01&to=2026-12-31`)).body,
        tbRu: (await c.get(`${H}/entities/${ru}/trial-balance?from=2026-01-01&to=2026-12-31`)).body,
        is: (await c.get(`${H}/entities/${fr}/income-statement?year=2025`)).body,
        entries: (await c.get(`${H}/entities/${fr}/entries`)).body,
        ents: (await c.get(`${H}/entities`)).body.map((e: any) => [e.id, e.version]),
        owns: (await c.get(`${H}/ownerships`)).body.map((e: any) => [e.id, e.version]),
      };
    };
    const before = dbState(hid);
    const repBefore = await reports(base);

    base = await restart();
    const after = dbState(hid);
    expect(after).toEqual(before);
    const repAfter = await reports(base);
    expect(repAfter).toEqual(repBefore);
    expect(repAfter.verify.ok).toBe(true);
    const c = client(base, u.token);
    const ents = (await c.get(`${H}/entities`)).body;
    const res = Object.fromEntries(ents.map((e: any) => [e.id, e.residence]));
    expect(res).toEqual({ [fr]: 'FR', [ru]: 'RU', [person]: null, [trust]: null });
    expect(ents.find((e: any) => e.id === trust).version).toBe(2);
    // new builtin accounts show up in existing books
    expect((await c.get(`${H}/entities/${ru}/chart`)).body.some((a: any) => a.code === '02')).toBe(true);
    expect((await c.get(`${H}/entities/${fr}/chart`)).body.some((a: any) => a.code === '457')).toBe(true);
    const changes = (await c.get(`${H}/changes?since=0`)).body.changes.filter((x: any) => x.entity === 'entity' && x.id === ru);
    expect(changes[0].data.residence).toBe('RU');

    // a second start changes nothing (user edits after migration survive)
    await c.patch(`${H}/entities/${trust}`, { residence: 'JE' });
    const snap = dbState(hid);
    const entData = db().all("SELECT id, data FROM ent WHERE hid = ? AND type = 'entity' ORDER BY id", hid);
    base = await restart();
    expect(dbState(hid)).toEqual(snap);
    expect(db().all("SELECT id, data FROM ent WHERE hid = ? AND type = 'entity' ORDER BY id", hid)).toEqual(entData);
    const c2 = client(base, u.token);
    expect((await c2.get(`${H}/entities/${trust}`)).body).toMatchObject({ residence: 'JE', version: 3 });
    // PATCH without residence keeps it
    expect((await c2.patch(`${H}/entities/${ru}`, { taxId: '7700000000' })).body).toMatchObject({ residence: 'RU', version: 2 });
  });

  it('fx: adds currency/currencyAmount to existing entry lines only; reports unchanged; idempotent', async () => {
    let base = `http://127.0.0.1:${srv!.port}`;
    const u = await newUser(base);
    const hid = (await u.post('/api/households', { name: 'FX', baseCurrency: 'EUR' })).body.id as string;
    const H = `/api/households/${hid}`;
    familyPlan(hid);
    const mk = async (name: string, taxId: string | null = null) => (await u.post(`${H}/entities`, { name, type: 'llc', taxId })).body.id as string;
    const fr = await mk('SAS', '443061841');
    const ru = await mk('OOO');
    const sub = await mk('Sub', '732829320');
    await u.post(`${H}/ownerships`, { ownerId: fr, ownedId: sub, percent: '70', from: '2020-01-01' });
    await u.put(`${H}/entities/${fr}/books`, { framework: 'fr', currency: 'EUR' });
    await u.put(`${H}/entities/${sub}/books`, { framework: 'fr', currency: 'EUR' });
    await u.put(`${H}/entities/${ru}/books`, { framework: 'ru', currency: 'RUB' });
    await u.post(`${H}/entities/${fr}/chart`, { code: '5121', name: 'BNP' });
    const post = (id: string, date: string, lines: unknown[]) => u.post(`${H}/entities/${id}/entries`, { date, journal: 'OD', label: 'Op', pieceRef: 'P', lines });
    expect((await post(fr, '2025-03-01', [{ account: '5121', debit: 100050, credit: 0 }, { account: '706', debit: 0, credit: 100050 }])).status).toBe(201);
    expect((await post(fr, '2025-04-01', [{ account: '606', debit: 300, credit: 0 }, { account: '5121', debit: 0, credit: 300 }])).status).toBe(201);
    expect((await post(sub, '2025-04-01', [{ account: '512', debit: 7000, credit: 0 }, { account: '101', debit: 0, credit: 7000 }])).status).toBe(201);
    expect((await u.post(`${H}/entities/${fr}/close-year`, { year: 2025 })).status).toBe(200);
    expect((await post(ru, '2026-01-10', [{ account: '51', debit: 500, credit: 0 }, { account: '91.01', debit: 0, credit: 500 }])).status).toBe(201);
    expect((await u.post(`${H}/entities/${fr}/fixed-assets`, { name: 'Bldg', account: '213', cost: 120000, inServiceDate: '2026-01-01', usefulLifeMonths: 120 })).status).toBe(201);
    expect((await u.post(`${H}/entities/${fr}/depreciation`, { through: '2026-12-31' })).status).toBe(200);

    // previous-version DATA_DIR: lines without currency fields, migration not recorded
    db().immediate(() => {
      for (const r of db().all<{ id: string; lines: string }>('SELECT id, lines FROM acc_entries WHERE hid = ?', hid)) {
        const lines = JSON.parse(r.lines).map(({ currency: _c, currencyAmount: _a, ...rest }: any) => rest);
        db().run('UPDATE acc_entries SET lines = ? WHERE hid = ? AND id = ?', JSON.stringify(lines), hid, r.id);
      }
      db().run("DELETE FROM meta WHERE k = 'migration.fx-lines.v1'");
      // CHANGE3: the previous version had no lease tables
      db().run('DROP TABLE fo_lease_posted');
      db().run('DROP TABLE fo_leases');
    });
    const leaseTables = () => db().all<{ name: string }>("SELECT name FROM sqlite_master WHERE name IN ('fo_leases', 'fo_leases_ent', 'fo_lease_posted') ORDER BY name").map((r) => r.name);
    expect(leaseTables()).toEqual([]);
    expect((await u.get(`${H}/entities/${ru}/entries`)).body[0].lines[0].currency).toBeUndefined();

    const reports = async (b: string) => {
      const c = client(b, u.token);
      return {
        changes: (await c.get(`${H}/changes?since=0`)).body,
        verify: (await c.get(`${H}/audit/verify`)).body,
        tbFr: (await c.get(`${H}/entities/${fr}/trial-balance?from=2025-01-01&to=2026-12-31`)).body,
        tbRu: (await c.get(`${H}/entities/${ru}/trial-balance?from=2026-01-01&to=2026-12-31`)).body,
        is: (await c.get(`${H}/entities/${fr}/income-statement?year=2025`)).body,
        fec: (await c.get(`${H}/entities/${fr}/fec?year=2025`)).body,
        cons: (await c.get(`${H}/consolidation?parentId=${fr}&year=2025`)).body,
        sched: (await c.get(`${H}/entities/${fr}/fixed-assets`)).body,
        ents: (await c.get(`${H}/entities`)).body,
      };
    };
    const strip = (s: ReturnType<typeof dbState>) => ({ ...s, entries: s.entries.map((e: any) => ({ ...e, lines: undefined })) });
    const before = dbState(hid);
    const repBefore = await reports(base);

    base = await restart();
    const after = dbState(hid);
    // only acc_entries.lines changed
    expect(strip(after)).toEqual(strip(before));
    const repAfter = await reports(base);
    const { cons: consAfter, ...restAfter } = repAfter;
    const { cons: consBefore, ...restBefore } = repBefore;
    expect(restAfter).toEqual(restBefore);
    expect(consAfter).toEqual({ ...consBefore, currency: 'EUR', translation: [], totalTranslation: 0, associates: [], totalAssociates: 0 });
    expect(repAfter.verify.ok).toBe(true);
    for (const e of after.entries as any[]) {
      const cur = e.entity_id === ru ? 'RUB' : 'EUR';
      for (const l of JSON.parse(e.lines)) expect(l).toMatchObject({ currency: cur, currencyAmount: l.debit + l.credit });
    }
    const c = client(base, u.token);
    expect((await c.get(`${H}/entities/${ru}/entries`)).body[0].lines).toEqual([
      { account: '51', debit: 500, credit: 0, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 500 },
      { account: '91.01', debit: 0, credit: 500, label: 'Op', partnerId: null, currency: 'RUB', currencyAmount: 500 },
    ]);
    // existing custom accounts are not currency accounts; new fr builtins appear
    const chart = (await c.get(`${H}/entities/${fr}/chart`)).body;
    expect(chart.find((a: any) => a.code === '5121')).toEqual({ code: '5121', name: 'BNP', custom: true });
    for (const code of ['1515', '476', '477', '666', '6865', '766']) expect(chart.some((a: any) => a.code === code)).toBe(true);

    // CHANGE3 §5: lease tables created empty on start; no leases on migrated data; backup has an empty `leases` part
    expect(leaseTables()).toEqual(['fo_lease_posted', 'fo_leases', 'fo_leases_ent']);
    expect(db().all('SELECT * FROM fo_leases')).toEqual([]);
    expect(db().all('SELECT * FROM fo_lease_posted')).toEqual([]);
    expect((await c.get(`${H}/entities/${ru}/leases`)).body).toEqual([]);
    expect((await c.get(`${H}/entities/${fr}/leases`)).status).toBe(422);
    expect((await c.get(`${H}/backup`)).body.leases).toEqual([]);

    // a second start changes nothing
    const snap = dbState(hid);
    base = await restart();
    expect(dbState(hid)).toEqual(snap);
  });
  it('change 4: previous-version leases get version 1 / postedThrough; seq, changes, audit untouched; idempotent', async () => {
    let base = `http://127.0.0.1:${srv!.port}`;
    const u = await newUser(base);
    const hid = (await u.post('/api/households', { name: 'Leases', baseCurrency: 'RUB' })).body.id as string;
    const H = `/api/households/${hid}`;
    familyPlan(hid);
    const ru = (await u.post(`${H}/entities`, { name: 'OOO', type: 'llc', taxId: null })).body.id as string;
    const E = `${H}/entities/${ru}`;
    expect((await u.put(`${E}/books`, { framework: 'ru', currency: 'RUB' })).status).toBe(200);
    for (const [code, name] of [['76.01', 'Аренда'], ['01.01', 'ППА']]) expect((await u.post(`${E}/chart`, { code, name })).status).toBe(201);

    // previous-version DATA_DIR (CHANGE3): fo_leases rows without `version`, posted marks, no ent/hist/audit for leases
    const l1 = crypto.randomUUID(), l2 = crypto.randomUUID();
    const lease = (id: string, name: string, startDate: string) => ({
      id, entityId: ru, name, assetAccount: '01.01', liabilityAccount: '76.01', cashAccount: '51', currency: 'RUB', startDate, termMonths: 3,
      payment: 5000, annualRate: '0', initialLiability: 15000, modifications: [],
    });
    db().immediate(() => {
      db().run('INSERT INTO fo_leases (hid, id, entity_id, data, ord) VALUES (?, ?, ?, ?, 1)', hid, l1, ru, JSON.stringify(lease(l1, 'Office', '2026-01-31')));
      db().run('INSERT INTO fo_leases (hid, id, entity_id, data, ord) VALUES (?, ?, ?, ?, 2)', hid, l2, ru, JSON.stringify(lease(l2, 'Car', '2026-03-15')));
      for (const n of [0, 1]) db().run('INSERT INTO fo_lease_posted (hid, lease_id, n, entry_id) VALUES (?, ?, ?, NULL)', hid, l1, n);
      // the previous version had no fo_lease_base table
      db().run('DROP TABLE IF EXISTS fo_lease_base');
    });
    const baseTable = () => db().all("SELECT name FROM sqlite_master WHERE name = 'fo_lease_base'").length;
    expect(baseTable()).toBe(0);
    const leaseRows = () => ({
      leases: db().all('SELECT * FROM fo_leases WHERE hid = ? ORDER BY ord', hid),
      posted: db().all('SELECT * FROM fo_lease_posted WHERE hid = ? ORDER BY lease_id, n', hid),
    });
    const before = { ...dbState(hid), ...leaseRows() };
    const c0 = client(base, u.token);
    const changesBefore = (await c0.get(`${H}/changes?since=0`)).body;
    const auditBefore = (await c0.get(`${H}/audit?limit=1000`)).body;

    base = await restart();
    expect({ ...dbState(hid), ...leaseRows() }).toEqual(before);
    expect(baseTable()).toBe(1);
    expect(db().all('SELECT * FROM fo_lease_base')).toEqual([]);
    let c = client(base, u.token);
    expect((await c.get(`${H}/changes?since=0`)).body).toEqual(changesBefore);
    expect((await c.get(`${H}/audit?limit=1000`)).body).toEqual(auditBefore);
    const items = (await c.get(`${E}/leases`)).body;
    expect(items).toEqual([
      { ...lease(l1, 'Office', '2026-01-31'), postedThrough: '2026-02-28', version: 1 },
      { ...lease(l2, 'Car', '2026-03-15'), postedThrough: null, version: 1 },
    ]);
    expect((await c.get(`${E}/leases/${l1}`)).body).toEqual(items[0]);
    const seq0 = changesBefore.cursor as number;
    expect((await c.get(`${H}/snapshot?seq=${seq0}`)).body.leases).toEqual(items);
    expect((await c.get(`${H}/snapshot?seq=0`)).body.leases).toEqual([]);
    expect((await c.get(`${H}/backup`)).body.leases.map((x: any) => [x.version, x.postedThrough])).toEqual([[1, '2026-02-28'], [1, null]]);

    // a second start changes nothing
    base = await restart();
    expect({ ...dbState(hid), ...leaseRows() }).toEqual(before);
    expect(db().all('SELECT * FROM fo_lease_base')).toEqual([]);
    c = client(base, u.token);

    // the next change of a migrated lease appears in changes with version 2; the snapshot keeps the earlier state
    const p = await c.post(`${E}/leases/post`, { through: '2026-03-31' });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    const g1 = (await c.get(`${E}/leases/${l1}`)).body, g2 = (await c.get(`${E}/leases/${l2}`)).body;
    expect(g1).toMatchObject({ version: 2, postedThrough: '2026-03-31' });
    expect(g2).toMatchObject({ version: 2, postedThrough: '2026-03-15' });
    const ch = (await c.get(`${H}/changes?since=${seq0}`)).body;
    expect(ch).toEqual({
      cursor: seq0 + 2,
      changes: [
        { seq: seq0 + 1, entity: 'lease', id: l1, deleted: false, data: g1 },
        { seq: seq0 + 2, entity: 'lease', id: l2, deleted: false, data: g2 },
      ],
    });
    const au = (await c.get(`${H}/audit?after=${auditBefore.last}`)).body.entries;
    expect(au.map((e: any) => [e.entity, e.id, e.action, e.before, e.after])).toEqual([['lease', l1, 'update', items[0], g1], ['lease', l2, 'update', items[1], g2]]);
    const snap = async (n: number) => (await c.get(`${H}/snapshot?seq=${n}`)).body.leases;
    expect(await snap(seq0)).toEqual(items);
    expect(await snap(seq0 + 1)).toEqual([g1, items[1]]);
    expect(await snap(seq0 + 2)).toEqual([g1, g2]);
    expect((await c.get(`${H}/audit/verify`)).body.ok).toBe(true);
  });
});

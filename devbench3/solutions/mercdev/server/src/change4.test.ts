import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { T, HHApi } from './test/harness.js';
import { until } from './test/mock.js';

let t: T;
beforeAll(async () => {
  t = await new T().start();
});
afterAll(() => t.stop());

const withBooks = async (h: HHApi, name: string, framework = 'ru', currency = 'RUB', taxId: string | null = null) => {
  const r = await h.post('/entities', { name, type: 'llc', taxId, residence: null });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  const b = await h.put(`/entities/${r.body.id}/books`, { framework, currency });
  if (b.status !== 200) throw new Error(JSON.stringify(b.body));
  return r.body.id as string;
};
const terms = { name: 'Office', assetAccount: '01', liabilityAccount: '76', cashAccount: '51', startDate: '2026-01-31', termMonths: 3, payment: 10000, annualRate: '12' };
const lease = (h: HHApi, e: string, extra: Record<string, unknown> = {}) => h.post(`/entities/${e}/leases`, { ...terms, ...extra });
const cursor = async (h: HHApi) => (await h.get('/changes?since=0')).body.cursor as number;
const auditTail = async (h: HHApi, after: number) => (await h.get(`/audit?after=${after}`)).body.entries;

describe('CHANGE4.md: lease changes', () => {
  it('versions, postedThrough, change log, audit and snapshot', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'Lessee');
    const c0 = await cursor(h);
    const a0 = (await h.get('/audit')).body.last;

    const l = (await lease(h, e)).body;
    expect(l).toMatchObject({ version: 1, postedThrough: null });
    expect(await cursor(h)).toBe(c0 + 1);
    const [created] = await auditTail(h, a0);
    expect(created).toMatchObject({ entity: 'lease', id: l.id, action: 'create', source: 'rest', before: null, after: l });

    // nothing to post: no change at all
    expect((await h.post(`/entities/${e}/leases/post`, { through: '2026-01-01' })).body.entries).toEqual([]);
    expect(await cursor(h)).toBe(c0 + 1);

    // one change for recognition + row 1, after the entries
    const posted = await h.post(`/entities/${e}/leases/post`, { through: '2026-02-28' });
    expect(posted.body.entries).toHaveLength(2);
    const after1 = (await h.get(`/entities/${e}/leases/${l.id}`)).body;
    expect(after1).toMatchObject({ version: 2, postedThrough: '2026-02-28' });
    expect(await cursor(h)).toBe(c0 + 2);
    const [post1] = await auditTail(h, a0 + 1);
    expect(post1).toMatchObject({ entity: 'lease', action: 'update', before: l, after: after1 });

    const m = (await h.post(`/entities/${e}/leases/${l.id}/modify`, { date: '2026-02-28', payment: 8000, annualRate: '12', termMonths: 4 })).body;
    expect(m).toMatchObject({ version: 3, postedThrough: '2026-02-28' });
    const ch = (await h.get(`/changes?since=${c0}`)).body;
    expect(ch.changes).toEqual([{ seq: c0 + 3, entity: 'lease', id: l.id, deleted: false, data: m }]);
    expect((await h.get('/audit/verify')).body.ok).toBe(true);

    // snapshot shows each state at its seq
    expect((await h.get(`/snapshot?seq=${c0}`)).body.leases).toEqual([]);
    expect((await h.get(`/snapshot?seq=${c0 + 1}`)).body.leases).toEqual([l]);
    expect((await h.get(`/snapshot?seq=${c0 + 2}`)).body.leases).toEqual([after1]);
    expect((await h.get(`/snapshot?seq=${c0 + 3}`)).body.leases).toEqual([m]);

    // undo of a lease change is refused
    expect((await h.post('/undo', { seq: c0 + 3 })).status).toBe(400);
    expect(await cursor(h)).toBe(c0 + 3);

    // errors produce no change
    expect((await h.post(`/entities/${e}/leases/${l.id}/modify`, { date: '2026-03-31', payment: 1, annualRate: '1', termMonths: 9 })).body.error.code).toBe('LEASE_PERIODS');
    expect(await cursor(h)).toBe(c0 + 3);
  });

  it('one change per posted lease in creation order; webhooks are not sent', async () => {
    const h = await t.hh('RUB');
    h.setPlan('plus');
    const e = await withBooks(h, 'Two');
    const hook = await h.post('/webhooks', { url: 'http://127.0.0.1:9/x', events: ['*'] });
    const late = (await lease(h, e, { name: 'Late', startDate: '2026-03-31' })).body;
    const early = (await lease(h, e, { name: 'Early', startDate: '2026-01-31' })).body;
    const c0 = await cursor(h);
    await h.post(`/entities/${e}/leases/post`, { through: '2026-04-30' });
    const ch = (await h.get(`/changes?since=${c0}`)).body.changes;
    expect(ch.map((x: any) => [x.seq, x.id, x.data.postedThrough])).toEqual([[c0 + 1, late.id, '2026-04-30'], [c0 + 2, early.id, '2026-04-30']]);
    expect((await h.get(`/webhooks/${hook.body.id}/deliveries`)).body).toEqual([]);
  });

  it('hides leases of inaccessible entities from changes and from sync', async () => {
    const h = await t.hh('RUB');
    const a = await withBooks(h, 'A');
    const b = await withBooks(h, 'B');
    const m = await h.member('editor');
    expect((await h.put(`/members/${m.id}/access`, { accounts: 'all', entities: [a] })).status).toBe(200);
    const since = await cursor(h);
    const la = (await lease(h, a)).body;
    const lb = (await lease(h, b)).body;
    const ch = (await m.api.get(`/changes?since=${since}`)).body.changes;
    expect(ch.map((x: any) => x.id)).toEqual([la.id]);
    const ops = [
      { opId: '1', entity: 'lease', action: 'create', id: crypto.randomUUID(), data: { ...terms, entityId: b } },
      { opId: '2', entity: 'lease', action: 'update', id: lb.id, baseVersion: 1, data: { name: 'x' } },
    ];
    const res = (await m.api.post('/sync', { clientId: 'm', ops })).body.results;
    expect(res).toEqual([
      { opId: '1', status: 'rejected', code: 'NOT_FOUND', entity: null },
      { opId: '2', status: 'rejected', code: 'VALIDATION', entity: null },
    ]);
  });
});

describe('CHANGE4.md: sync create', () => {
  it('creates leases offline with REST checks and rejects update/delete', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'S');
    const fr = await withBooks(h, 'F', 'fr', 'EUR', '732829320');
    const noBooks = (await h.post('/entities', { name: 'NB', type: 'llc', taxId: null, residence: null })).body.id;
    const acc = (await h.post('/accounts', { name: 'Cash', currency: 'RUB' })).body;
    const id = crypto.randomUUID();
    const c0 = await cursor(h);
    const a0 = (await h.get('/audit')).body.last;
    const op = (opId: string, x: Record<string, unknown>) => ({ opId, entity: 'lease', action: 'create', id, data: { ...terms, entityId: e }, ...x });
    const ops = [
      op('bad-id', { id: 'nope' }),
      op('no-entity', { data: { ...terms, entityId: crypto.randomUUID() } }),
      op('no-books', { data: { ...terms, entityId: noBooks } }),
      op('fr', { data: { ...terms, entityId: fr } }),
      op('bad-term', { data: { ...terms, entityId: e, termMonths: 0 } }),
      op('taken', { id: acc.id }),
      op('ok', {}),
      op('again', {}),
      { opId: 'upd', entity: 'lease', action: 'update', id, baseVersion: 1, data: { name: 'x' } },
      { opId: 'del', entity: 'lease', action: 'delete', id, baseVersion: 1 },
      { opId: 'del-missing', entity: 'lease', action: 'delete', id: crypto.randomUUID(), baseVersion: 1 },
    ];
    const r1 = (await h.post('/sync', { clientId: 'c1', ops })).body.results;
    const lease1 = (await h.get(`/entities/${e}/leases/${id}`)).body;
    expect(lease1).toMatchObject({ id, version: 1, postedThrough: null, initialLiability: 29410 });
    expect(r1.map((x: any) => [x.opId, x.status, x.code])).toEqual([
      ['bad-id', 'rejected', 'VALIDATION'], ['no-entity', 'rejected', 'NOT_FOUND'], ['no-books', 'rejected', 'NOT_FOUND'], ['fr', 'rejected', 'UNSUPPORTED'],
      ['bad-term', 'rejected', 'VALIDATION'], ['taken', 'rejected', 'ID_TAKEN'], ['ok', 'applied', undefined], ['again', 'rejected', 'ID_TAKEN'],
      ['upd', 'rejected', 'VALIDATION'], ['del', 'rejected', 'VALIDATION'], ['del-missing', 'rejected', 'VALIDATION'],
    ]);
    expect(r1[6].entity).toEqual(lease1);
    expect(r1[8].entity).toEqual(lease1);
    expect(r1[10].entity).toBeNull();
    expect(await cursor(h)).toBe(c0 + 1);
    expect((await auditTail(h, a0))[0]).toMatchObject({ entity: 'lease', action: 'create', source: 'sync', after: lease1 });

    // replay returns the stored results and changes nothing
    expect((await h.post('/sync', { clientId: 'c1', ops })).body.results).toEqual(r1);
    expect(await cursor(h)).toBe(c0 + 1);

    const v = await h.member('viewer');
    const rv = (await v.api.post('/sync', { clientId: 'v', ops: [op('x', { id: crypto.randomUUID() })] })).body.results;
    expect(rv[0]).toMatchObject({ status: 'rejected', code: 'FORBIDDEN' });
  });
});

describe('CHANGE4.md: concurrency, idempotency, backup', () => {
  it('concurrent posts and modifies stay linearizable', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'C');
    const l = (await lease(h, e, { termMonths: 12 })).body;
    const c0 = await cursor(h);
    const posts = await Promise.all(Array.from({ length: 8 }, () => h.post(`/entities/${e}/leases/post`, { through: '2026-03-31' })));
    expect(posts.flatMap((p) => p.body.entries)).toHaveLength(3);
    expect(await cursor(h)).toBe(c0 + 1);
    const mods = await Promise.all([600, 700, 800].map((payment) => h.post(`/entities/${e}/leases/${l.id}/modify`, { date: '2026-03-31', payment, annualRate: '10', termMonths: 12 })));
    const ok = mods.filter((x) => x.status === 200);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    const cur = (await h.get(`/entities/${e}/leases/${l.id}`)).body;
    expect(cur.modifications).toHaveLength(ok.length);
    expect(new Set(ok.map((x) => x.body.version))).toEqual(new Set(ok.map((_, i) => 3 + i)));
    const numbers = (await h.get(`/entities/${e}/entries`)).body.map((x: any) => x.number);
    expect(numbers).toEqual(numbers.map((_: number, i: number) => i + 1));
  });

  it('Idempotency-Key replays a lease creation', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'I');
    const r1 = await h.post(`/entities/${e}/leases`, terms, { 'Idempotency-Key': 'lease-1' });
    const r2 = await h.post(`/entities/${e}/leases`, terms, { 'Idempotency-Key': 'lease-1' });
    expect(r2.headers.get('idempotent-replayed')).toBe('true');
    expect(r2.body).toEqual(r1.body);
    expect((await h.get(`/entities/${e}/leases`)).body).toHaveLength(1);
  });

  it('backup keeps version and postedThrough; restore creates each lease as one change', async () => {
    const h = await t.hh('RUB');
    const e = await withBooks(h, 'B');
    const l = (await lease(h, e)).body;
    await h.post(`/entities/${e}/leases/post`, { through: '2026-02-28' });
    const b = (await h.get('/backup')).body;
    expect(b.leases[0]).toMatchObject({ version: 2, postedThrough: '2026-02-28' });
    const r = await t.req('POST', '/api/households/restore', b, h.token);
    const h2 = new HHApi(t, h.token, r.body.id, h.user);
    const e2 = (await h2.get('/entities')).body[0].id;
    const [l2] = (await h2.get(`/entities/${e2}/leases`)).body;
    expect(l2).toMatchObject({ name: l.name, version: 1, postedThrough: '2026-02-28' });
    const ch = (await h2.get('/changes?since=0')).body.changes.filter((x: any) => x.entity === 'lease');
    expect(ch).toEqual([{ seq: expect.any(Number), entity: 'lease', id: l2.id, deleted: false, data: l2 }]);
    const audit = (await h2.get('/audit?limit=1000')).body.entries.filter((x: any) => x.entity === 'lease');
    expect(audit.map((x: any) => x.action)).toEqual(['create']);
  });
});

describe('CHANGE4.md: migration', () => {
  it('turns previous-version leases into version 1 entities without changes', async () => {
    const t2 = await new T().start();
    const h = await t2.hh('RUB');
    const e = await withBooks(h, 'M');
    const db = t2.run.app.db;
    // previous-version state: a lease stored in its own table, recognised and row 1 posted without entries
    const id = crypto.randomUUID();
    const old = { id, entityId: e, ...terms, currency: 'RUB', initialLiability: 29410, modifications: [], posted: { 0: null, 1: null } };
    db.run('INSERT INTO leases(id,hid,entity_id,ord,data) VALUES(?,?,?,?,?)', id, h.hid, e, 1, JSON.stringify(old));
    const c0 = await cursor(h);
    const verify = (await h.get('/audit/verify')).body;
    const dir = t2.dir;
    await t2.stop(true);

    for (let run = 0; run < 2; run++) {
      const t3 = await new T().start({}, dir);
      const h3 = new HHApi(t3, h.token, h.hid, h.user);
      const [l] = (await h3.get(`/entities/${e}/leases`)).body;
      expect(l).toMatchObject({ id, version: 1, postedThrough: '2026-02-28', initialLiability: 29410 });
      expect(await cursor(h3)).toBe(c0);
      expect((await h3.get('/changes?since=0')).body.changes.some((x: any) => x.entity === 'lease')).toBe(false);
      expect((await h3.get('/audit/verify')).body).toEqual(verify);
      expect((await h3.get(`/snapshot?seq=${c0}`)).body.leases).toEqual([l]);
      await t3.stop(true);
    }

    const t4 = await new T().start({}, dir);
    const h4 = new HHApi(t4, h.token, h.hid, h.user);
    await h4.post(`/entities/${e}/leases/post`, { through: '2026-03-31' });
    const ch = (await h4.get(`/changes?since=${c0}`)).body.changes;
    expect(ch).toEqual([{ seq: c0 + 1, entity: 'lease', id, deleted: false, data: expect.objectContaining({ version: 2, postedThrough: '2026-03-31' }) }]);
    await t4.stop();
  });
});

describe('CHANGE4.md: two processes', () => {
  const procs: ChildProcess[] = [];
  afterAll(() => procs.forEach((p) => p.kill('SIGKILL')));

  it('leases stay consistent across processes sharing DATA_DIR', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fbl-'));
    const p1 = 20901 + Math.floor(Math.random() * 500), p2 = p1 + 600;
    for (const port of [p1, p2]) {
      procs.push(spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'src/main.ts'], { env: { ...process.env, DATA_DIR: dir, PORT: String(port), TEST_CLOCK: '1' }, stdio: 'ignore' }));
      await until(async () => (await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => null))?.ok, 15000);
    }
    const call = async (port: number, method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => {
      const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, body: r.status === 204 ? null : await r.json() };
    };
    const tok = (await call(p1, 'POST', '/api/auth/register', { email: 'lmp@x.io', password: 'password1' })).body.token;
    const H = `/api/households/${(await call(p2, 'POST', '/api/households', { name: 'H', baseCurrency: 'RUB' }, tok)).body.id}`;
    const e = (await call(p1, 'POST', H + '/entities', { name: 'E', type: 'llc', taxId: null, residence: null }, tok)).body.id;
    await call(p2, 'PUT', H + `/entities/${e}/books`, { framework: 'ru', currency: 'RUB' }, tok);
    const ws = new WebSocket(`ws://127.0.0.1:${p1}${H}/live?token=${tok}`);
    const msgs: any[] = [];
    ws.on('message', (x) => msgs.push(JSON.parse(String(x))));
    await new Promise((r) => ws.on('open', r));

    const id = crypto.randomUUID();
    const op = { opId: '1', entity: 'lease', action: 'create', id, data: { ...terms, termMonths: 12, entityId: e } };
    const syncs = await Promise.all([p1, p2, p1, p2].map((p) => call(p, 'POST', H + '/sync', { clientId: 'c', ops: [op] }, tok)));
    expect(new Set(syncs.map((s) => JSON.stringify(s.body.results)))).toHaveProperty('size', 1);
    const keyed = await Promise.all([p1, p2].map((p) => call(p, 'POST', H + `/entities/${e}/leases`, terms, tok, { 'Idempotency-Key': 'k1' })));
    expect(new Set(keyed.filter((x) => x.status === 201).map((x) => x.body.id)).size).toBe(1);
    const posts = await Promise.all(Array.from({ length: 6 }, (_, i) => call(i % 2 ? p1 : p2, 'POST', H + `/entities/${e}/leases/post`, { through: '2026-06-30' }, tok)));
    expect(posts.every((p) => p.status === 200)).toBe(true);
    const entries = (await call(p1, 'GET', H + `/entities/${e}/entries`, undefined, tok)).body;
    expect(entries.map((x: any) => x.number)).toEqual(entries.map((_: any, i: number) => i + 1));
    expect(entries.filter((x: any) => x.label === 'Признание аренды Office')).toHaveLength(2);

    const ch = (await call(p2, 'GET', H + '/changes?since=0', undefined, tok)).body;
    const seqs = ch.changes.map((c: any) => c.seq);
    expect(seqs).toEqual([...seqs].sort((a: number, b: number) => a - b));
    const leases = ch.changes.filter((c: any) => c.entity === 'lease');
    expect(leases).toHaveLength(2);
    expect(leases.map((c: any) => [c.data.version, c.data.postedThrough]).sort()).toEqual([[2, '2026-04-30'], [2, '2026-06-30']]);
    await until(() => msgs.find((m) => m.cursor === ch.cursor));
    ws.close();
    procs.forEach((p) => p.kill('SIGKILL'));
    rmSync(dir, { recursive: true, force: true });
  });
});

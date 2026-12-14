import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newHousehold, newUser, startTestServer, type TestServer } from './helpers.js';
import { db } from '../src/db.js';
import { systemCtx } from '../src/context.js';
import { writeEnt } from '../src/store.js';
import { checkInUse } from '../src/hooks.js';
import { ApiError } from '../src/lib/errors.js';

let s: TestServer;
beforeAll(async () => {
  s = await startTestServer();
});
afterAll(async () => {
  await s.close();
});

const b64 = (x: string | Buffer): string => (typeof x === 'string' ? Buffer.from(x) : x).toString('base64');
const sha = (x: string | Buffer): string => crypto.createHash('sha256').update(x).digest('hex');
const MiB5 = 5 * 1024 * 1024;

function makeEntity(hid: string, name: string): string {
  const id = crypto.randomUUID();
  db().immediate(() => writeEnt(systemCtx(hid), 'entity', id, { name, type: 'llc', taxId: null }));
  return id;
}

async function rawGet(path: string, token: string, headers: Record<string, string> = {}) {
  const res = await fetch(s.base + path, { headers: { Authorization: `Bearer ${token}`, ...headers } });
  return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
}

describe('documents CRUD', () => {
  it('creates, gets, lists with ordering and folder filters', async () => {
    const { u, H } = await newHousehold(s.base);
    const r = await u.post(`${H}/documents`, { name: 'Deed.pdf', mime: 'application/pdf', content: b64('hello') });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      name: 'Deed.pdf', folder: '/', entityId: null, mime: 'application/pdf', size: 5, sha256: sha('hello'),
      version: 1, legalHold: false, createdBy: u.userId,
    });
    expect(Object.keys(r.body).sort()).toEqual(
      ['id', 'name', 'folder', 'entityId', 'mime', 'size', 'sha256', 'version', 'legalHold', 'createdBy', 'createdAt', 'updatedAt'].sort(),
    );
    const g = await u.get(`${H}/documents/${r.body.id}`);
    expect(g.status).toBe(200);
    expect(g.body).toEqual(r.body);

    const mk = (name: string, folder: string) => u.post(`${H}/documents`, { name, folder, mime: 'text/plain', content: b64(name + folder) });
    expect((await mk('b', '/a')).status).toBe(201);
    expect((await mk('A', '/a')).status).toBe(201);
    expect((await mk('c', '/a/b')).status).toBe(201);
    expect((await mk('d', '/ab')).status).toBe(201);

    const all = await u.get(`${H}/documents`);
    expect(all.body.map((d: any) => `${d.folder}|${d.name}`)).toEqual(['/|Deed.pdf', '/a|A', '/a|b', '/a/b|c', '/ab|d']);

    const flat = await u.get(`${H}/documents?folder=/a`);
    expect(flat.body.map((d: any) => d.name)).toEqual(['A', 'b']);
    const rec = await u.get(`${H}/documents?folder=/a&recursive=true`);
    expect(rec.body.map((d: any) => d.name)).toEqual(['A', 'b', 'c']);
    const root = await u.get(`${H}/documents?folder=/&recursive=true`);
    expect(root.body).toHaveLength(5);
    const rootFlat = await u.get(`${H}/documents?folder=/`);
    expect(rootFlat.body.map((d: any) => d.name)).toEqual(['Deed.pdf']);
    expect((await u.get(`${H}/documents?folder=a/`)).status).toBe(400);
    expect((await u.get(`${H}/documents/${crypto.randomUUID()}`)).status).toBe(404);
  });

  it('validates input', async () => {
    const { u, H } = await newHousehold(s.base);
    const base = { name: 'x', mime: 'text/plain' };
    const bad = async (body: any) => (await u.post(`${H}/documents`, body)).status;
    expect(await bad({ ...base, content: 'aGVsbG8' })).toBe(400); // no padding
    expect(await bad({ ...base, content: 'aGV$bG8=' })).toBe(400); // invalid char
    expect(await bad({ ...base, content: 'aGVsbG9=' })).toBe(400); // non-canonical
    expect(await bad({ ...base, content: '' })).toBe(400); // empty
    expect(await bad({ ...base, content: 123 })).toBe(400);
    expect(await bad({ name: 'a/b', mime: 'text/plain', content: b64('x') })).toBe(400);
    expect(await bad({ name: '', mime: 'text/plain', content: b64('x') })).toBe(400);
    expect(await bad({ name: 'x'.repeat(201), mime: 'text/plain', content: b64('x') })).toBe(400);
    expect(await bad({ ...base, mime: 'Text/Plain', content: b64('x') })).toBe(400);
    expect(await bad({ ...base, folder: '/a/', content: b64('x') })).toBe(400);
    expect(await bad({ ...base, folder: 'a', content: b64('x') })).toBe(400);
    expect(await bad({ ...base, folder: '/' + 'x'.repeat(51), content: b64('x') })).toBe(400);
    expect(await bad({ ...base, legalHold: 'yes', content: b64('x') })).toBe(400);
    expect((await u.post(`${H}/documents`, { ...base, entityId: crypto.randomUUID(), content: b64('x') })).status).toBe(404);
    expect((await u.get(`${H}/documents`)).body).toEqual([]);
  });

  it('rejects duplicate names case-insensitively per folder', async () => {
    const { u, H } = await newHousehold(s.base);
    const a = await u.post(`${H}/documents`, { name: 'Report', folder: '/x', mime: 'text/plain', content: b64('1') });
    expect(a.status).toBe(201);
    const dup = await u.post(`${H}/documents`, { name: 'report', folder: '/x', mime: 'text/plain', content: b64('2') });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_NAME');
    const other = await u.post(`${H}/documents`, { name: 'REPORT', folder: '/y', mime: 'text/plain', content: b64('3') });
    expect(other.status).toBe(201);
    const mv = await u.patch(`${H}/documents/${other.body.id}`, { folder: '/x' });
    expect(mv.status).toBe(409);
    expect(mv.body.error.code).toBe('DUPLICATE_NAME');
    const rename = await u.patch(`${H}/documents/${a.body.id}`, { name: 'REPORT' });
    expect(rename.status).toBe(200);
    expect(rename.body.name).toBe('REPORT');
  });

  it('enforces size limit and quota', async () => {
    const { u, H } = await newHousehold(s.base);
    const big = Buffer.alloc(MiB5 + 1, 7);
    const tl = await u.post(`${H}/documents`, { name: 'big', mime: 'application/octet-stream', content: b64(big) });
    expect(tl.status).toBe(413);
    expect(tl.body.error.code).toBe('TOO_LARGE');

    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const buf = Buffer.alloc(MiB5, i);
      const r = await u.post(`${H}/documents`, { name: `f${i}`, mime: 'application/octet-stream', content: b64(buf) });
      expect(r.status).toBe(201);
      expect(r.body.size).toBe(MiB5);
      ids.push(r.body.id);
    }
    const over = await u.post(`${H}/documents`, { name: 'one-more', mime: 'text/plain', content: b64('x') });
    expect(over.status).toBe(413);
    expect(over.body.error.code).toBe('QUOTA_EXCEEDED');
    expect((await u.get(`${H}/documents`)).body).toHaveLength(10);
    // new version also counts against quota
    const nv = await u.put(`${H}/documents/${ids[0]}/content`, { content: b64('x') });
    expect(nv.status).toBe(413);
    expect(nv.body.error.code).toBe('QUOTA_EXCEEDED');
    expect((await u.get(`${H}/documents/${ids[0]}/versions`)).body).toHaveLength(1);

    expect((await u.del(`${H}/documents/${ids[0]}`)).status).toBe(204);
    expect((await u.get(`${H}/documents/${ids[0]}`)).status).toBe(404);
    const again = await u.post(`${H}/documents`, { name: 'one-more', mime: 'text/plain', content: b64('x') });
    expect(again.status).toBe(201);
  });
});

describe('content and versions', () => {
  it('versions content and serves bytes', async () => {
    const { u, H } = await newHousehold(s.base);
    const c = await u.post(`${H}/documents`, { name: 'n.txt', mime: 'text/plain', content: b64('v1') });
    const id = c.body.id;
    const same = await u.put(`${H}/documents/${id}/content`, { content: b64('v1') });
    expect(same.status).toBe(200);
    expect(same.body.version).toBe(1);
    expect(same.body.updatedAt).toBe(c.body.updatedAt);

    const v2 = await u.put(`${H}/documents/${id}/content`, { content: b64('version two'), mime: 'text/markdown' });
    expect(v2.status).toBe(200);
    expect(v2.body).toMatchObject({ version: 2, size: 11, sha256: sha('version two'), mime: 'text/markdown' });
    const v3 = await u.put(`${H}/documents/${id}/content`, { content: b64('v3') });
    expect(v3.body).toMatchObject({ version: 3, mime: 'text/markdown' });
    expect((await u.put(`${H}/documents/${id}/content`, { content: 'zz' })).status).toBe(400);
    expect((await u.put(`${H}/documents/${id}/content`, { content: b64('q'), mime: 'bad' })).status).toBe(400);

    const cur = await rawGet(`${H}/documents/${id}/content`, u.token!);
    expect(cur.status).toBe(200);
    expect(cur.bytes.toString()).toBe('v3');
    expect(cur.headers.get('content-type')).toBe('text/markdown');
    expect(cur.headers.get('etag')).toBe(`"${sha('v3')}"`);

    const old = await rawGet(`${H}/documents/${id}/content?version=1`, u.token!);
    expect(old.status).toBe(200);
    expect(old.bytes.toString()).toBe('v1');
    expect(old.headers.get('content-type')).toBe('text/plain');
    expect(old.headers.get('etag')).toBe(`"${sha('v1')}"`);

    const nm = await rawGet(`${H}/documents/${id}/content?version=1`, u.token!, { 'If-None-Match': `"${sha('v1')}"` });
    expect(nm.status).toBe(304);
    const nm2 = await rawGet(`${H}/documents/${id}/content`, u.token!, { 'If-None-Match': `"${sha('v1')}"` });
    expect(nm2.status).toBe(200);

    expect((await rawGet(`${H}/documents/${id}/content?version=abc`, u.token!)).status).toBe(400);
    expect((await rawGet(`${H}/documents/${id}/content?version=0`, u.token!)).status).toBe(400);
    expect((await rawGet(`${H}/documents/${id}/content?version=99`, u.token!)).status).toBe(404);

    const vs = await u.get(`${H}/documents/${id}/versions`);
    expect(vs.status).toBe(200);
    expect(vs.body.map((v: any) => [v.version, v.size, v.mime])).toEqual([[1, 2, 'text/plain'], [2, 11, 'text/markdown'], [3, 2, 'text/markdown']]);
    expect(Object.keys(vs.body[0]).sort()).toEqual(['createdAt', 'createdBy', 'mime', 'sha256', 'size', 'version']);
    expect(vs.body[0].createdBy).toBe(u.userId);
  });

  it('accepts exactly 5 MiB and binary content round-trips', async () => {
    const { u, H } = await newHousehold(s.base);
    const buf = crypto.randomBytes(MiB5);
    const r = await u.post(`${H}/documents`, { name: 'max', mime: 'application/octet-stream', content: b64(buf) });
    expect(r.status).toBe(201);
    const got = await rawGet(`${H}/documents/${r.body.id}/content`, u.token!);
    expect(got.bytes.equals(buf)).toBe(true);
  });
});

describe('permissions, legal hold, entities', () => {
  it('legal hold blocks delete; only owner changes it', async () => {
    const { u, H } = await newHousehold(s.base);
    const ed = await newUser(s.base);
    expect((await u.post(`${H}/members`, { email: ed.email, role: 'editor' })).status).toBe(201);
    const d = await u.post(`${H}/documents`, { name: 'held', mime: 'text/plain', content: b64('x'), legalHold: true });
    expect(d.body.legalHold).toBe(true);
    const del = await u.del(`${H}/documents/${d.body.id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('LEGAL_HOLD');

    const p = await ed.patch(`${H}/documents/${d.body.id}`, { legalHold: false });
    expect(p.status).toBe(403);
    expect(p.body.error.code).toBe('FORBIDDEN');
    const same = await ed.patch(`${H}/documents/${d.body.id}`, { legalHold: true, name: 'held2' });
    expect(same.status).toBe(200);
    expect(same.body.name).toBe('held2');

    const o = await u.patch(`${H}/documents/${d.body.id}`, { legalHold: false });
    expect(o.status).toBe(200);
    expect(o.body.legalHold).toBe(false);
    expect((await ed.del(`${H}/documents/${d.body.id}`)).status).toBe(204);
  });

  it('viewer cannot write', async () => {
    const { u, H } = await newHousehold(s.base);
    const v = await newUser(s.base);
    expect((await u.post(`${H}/members`, { email: v.email, role: 'viewer' })).status).toBe(201);
    const d = await u.post(`${H}/documents`, { name: 'a', mime: 'text/plain', content: b64('x') });
    const r = await v.post(`${H}/documents`, { name: 'b', mime: 'text/plain', content: b64('x') });
    expect(r.status).toBe(403);
    expect((await v.patch(`${H}/documents/${d.body.id}`, { name: 'c' })).status).toBe(403);
    expect((await v.put(`${H}/documents/${d.body.id}/content`, { content: b64('y') })).status).toBe(403);
    expect((await v.del(`${H}/documents/${d.body.id}`)).status).toBe(403);
    expect((await v.get(`${H}/documents/${d.body.id}`)).status).toBe(200);
    expect((await v.get(`${H}/documents`)).body).toHaveLength(1);
  });

  it('filters documents by entity access and blocks entity deletion', async () => {
    const { u, hid, H } = await newHousehold(s.base);
    const entA = makeEntity(hid, 'Alpha LLC');
    const entB = makeEntity(hid, 'Beta LLC');
    const ed = await newUser(s.base);
    expect((await u.post(`${H}/members`, { email: ed.email, role: 'editor' })).status).toBe(201);
    db().run('UPDATE members SET entities = ? WHERE hid = ? AND user_id = ?', JSON.stringify([entA]), hid, ed.userId);

    const da = await u.post(`${H}/documents`, { name: 'a', mime: 'text/plain', content: b64('a'), entityId: entA });
    const dbb = await u.post(`${H}/documents`, { name: 'b', mime: 'text/plain', content: b64('b'), entityId: entB });
    const dn = await u.post(`${H}/documents`, { name: 'n', mime: 'text/plain', content: b64('n') });
    expect([da.status, dbb.status, dn.status]).toEqual([201, 201, 201]);
    expect(dbb.body.entityId).toBe(entB);

    expect((await u.get(`${H}/documents`)).body).toHaveLength(3);
    expect((await u.get(`${H}/documents?entityId=${entB}`)).body.map((d: any) => d.name)).toEqual(['b']);

    const list = await ed.get(`${H}/documents`);
    expect(list.body.map((d: any) => d.name)).toEqual(['a', 'n']);
    expect((await ed.get(`${H}/documents?entityId=${entB}`)).body).toEqual([]);
    expect((await ed.get(`${H}/documents/${dbb.body.id}`)).status).toBe(404);
    expect((await rawGet(`${H}/documents/${dbb.body.id}/content`, ed.token!)).status).toBe(404);
    expect((await ed.get(`${H}/documents/${dbb.body.id}/versions`)).status).toBe(404);
    expect((await ed.del(`${H}/documents/${dbb.body.id}`)).status).toBe(404);
    expect((await ed.get(`${H}/documents/${da.body.id}`)).status).toBe(200);
    expect((await ed.post(`${H}/documents`, { name: 'x', mime: 'text/plain', content: b64('x'), entityId: entB })).status).toBe(404);
    expect((await ed.patch(`${H}/documents/${dn.body.id}`, { entityId: entB })).status).toBe(404);
    const mv = await ed.patch(`${H}/documents/${dn.body.id}`, { entityId: entA });
    expect(mv.status).toBe(200);
    expect(mv.body.entityId).toBe(entA);

    const inUse = (id: string) => {
      try {
        checkInUse(systemCtx(hid), 'entity', id, {});
        return null;
      } catch (e) {
        return (e as ApiError).code;
      }
    };
    expect(inUse(entB)).toBe('IN_USE');
    expect((await u.del(`${H}/documents/${dbb.body.id}`)).status).toBe(204);
    expect(inUse(entB)).toBeNull();
    expect(inUse(entA)).toBe('IN_USE');
  });
});

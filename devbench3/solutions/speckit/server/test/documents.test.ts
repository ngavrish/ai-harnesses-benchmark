import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi, type Api } from './helpers.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(async () => {
  await api.close();
});

const b64 = (s: string | Buffer): string => Buffer.from(s).toString('base64');
const sha = (s: string | Buffer): string => createHash('sha256').update(Buffer.from(s)).digest('hex');

async function setup() {
  const owner = await api.user();
  const hid = await api.household(owner.token);
  const H = `/api/households/${hid}`;
  return { owner, hid, H };
}

describe('documents', () => {
  it('create, read content, versions, etag', async () => {
    const { owner, H } = await setup();
    const t = owner.token;
    const c = await api.call('POST', `${H}/documents`, { name: 'Contract.pdf', folder: '/legal', mime: 'application/pdf', content: b64('hello') }, t);
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({
      name: 'Contract.pdf', folder: '/legal', entityId: null, mime: 'application/pdf', size: 5, sha256: sha('hello'), version: 1, legalHold: false, createdBy: owner.id,
    });
    expect(c.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    const id = c.body.id;
    const raw = await fetch(`${api.base}${H}/documents/${id}/content`, { headers: { Authorization: `Bearer ${t}` } });
    expect(raw.status).toBe(200);
    expect(raw.headers.get('content-type')).toBe('application/pdf');
    expect(raw.headers.get('etag')).toBe(`"${sha('hello')}"`);
    expect(await raw.text()).toBe('hello');
    const nm = await api.call('GET', `${H}/documents/${id}/content`, undefined, t, { 'If-None-Match': `"${sha('hello')}"` });
    expect(nm.status).toBe(304);

    const same = await api.call('PUT', `${H}/documents/${id}/content`, { content: b64('hello') }, t);
    expect(same.body.version).toBe(1);
    const v2 = await api.call('PUT', `${H}/documents/${id}/content`, { content: b64('hello world'), mime: 'text/plain' }, t);
    expect(v2.status).toBe(200);
    expect(v2.body).toMatchObject({ version: 2, size: 11, sha256: sha('hello world'), mime: 'text/plain' });
    const v1 = await api.call('GET', `${H}/documents/${id}/content?version=1`, undefined, t);
    expect(v1.body).toBe('hello');
    expect(v1.headers.get('content-type')).toBe('application/pdf');
    expect((await api.call('GET', `${H}/documents/${id}/content?version=3`, undefined, t)).status).toBe(404);
    const vs = await api.call('GET', `${H}/documents/${id}/versions`, undefined, t);
    expect(vs.body.map((v: any) => [v.version, v.size, v.mime])).toEqual([[1, 5, 'application/pdf'], [2, 11, 'text/plain']]);
    expect(vs.body[0]).toMatchObject({ sha256: sha('hello'), createdBy: owner.id });
  });

  it('validation, duplicates, listing', async () => {
    const { owner, H } = await setup();
    const t = owner.token;
    const mk = (name: string, folder?: string) => api.call('POST', `${H}/documents`, { name, folder, mime: 'text/plain', content: b64(name) }, t);
    expect((await api.call('POST', `${H}/documents`, { name: 'a', mime: 'text/plain', content: 'aGVsbG8' }, t)).status).toBe(400); // no padding
    expect((await api.call('POST', `${H}/documents`, { name: 'a', mime: 'text/plain', content: '' }, t)).status).toBe(400);
    expect((await api.call('POST', `${H}/documents`, { name: 'a', mime: 'Text/Plain', content: 'aGk=' }, t)).status).toBe(400);
    expect((await api.call('POST', `${H}/documents`, { name: 'a/b', mime: 'text/plain', content: 'aGk=' }, t)).status).toBe(400);
    expect((await api.call('POST', `${H}/documents`, { name: 'a', folder: '/x/', mime: 'text/plain', content: 'aGk=' }, t)).status).toBe(400);
    expect((await mk('b.txt', '/a')).status).toBe(201);
    expect((await mk('A.txt', '/a')).status).toBe(201);
    expect((await mk('c.txt', '/a/b')).status).toBe(201);
    expect((await mk('d.txt', '/ab')).status).toBe(201);
    expect((await mk('root.txt')).status).toBe(201);
    const dup = await mk('B.TXT', '/a');
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_NAME');
    const names = async (q: string) => (await api.call('GET', `${H}/documents${q}`, undefined, t)).body.map((d: any) => `${d.folder}:${d.name}`);
    expect(await names('')).toEqual(['/:root.txt', '/a:A.txt', '/a:b.txt', '/a/b:c.txt', '/ab:d.txt']);
    expect(await names('?folder=/a')).toEqual(['/a:A.txt', '/a:b.txt']);
    expect(await names('?folder=/a&recursive=true')).toEqual(['/a:A.txt', '/a:b.txt', '/a/b:c.txt']);
    const list = (await api.call('GET', `${H}/documents?folder=/a/b`, undefined, t)).body;
    const p = await api.call('PATCH', `${H}/documents/${list[0].id}`, { folder: '/a', name: 'b.txt' }, t);
    expect(p.body.error.code).toBe('DUPLICATE_NAME');
    const p2 = await api.call('PATCH', `${H}/documents/${list[0].id}`, { folder: '/z', name: 'z.txt' }, t);
    expect(p2.body).toMatchObject({ folder: '/z', name: 'z.txt', version: 1 });
  });

  it('size limits and quota', async () => {
    const { owner, H } = await setup();
    const t = owner.token;
    const max = Buffer.alloc(5 * 1024 * 1024, 7);
    const big = await api.call('POST', `${H}/documents`, { name: 'big', mime: 'application/octet-stream', content: b64(Buffer.alloc(5 * 1024 * 1024 + 1, 1)) }, t);
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('TOO_LARGE');
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const buf = Buffer.from(max);
      buf[0] = i;
      const r = await api.call('POST', `${H}/documents`, { name: `f${i}`, mime: 'application/octet-stream', content: b64(buf) }, t);
      expect(r.status).toBe(201);
      ids.push(r.body.id);
    }
    const over = await api.call('POST', `${H}/documents`, { name: 'one', mime: 'text/plain', content: b64('x') }, t);
    expect(over.status).toBe(413);
    expect(over.body.error.code).toBe('QUOTA_EXCEEDED');
    const ver = await api.call('PUT', `${H}/documents/${ids[0]}/content`, { content: b64('x') }, t);
    expect(ver.body.error.code).toBe('QUOTA_EXCEEDED');
    expect((await api.call('DELETE', `${H}/documents/${ids[0]}`, undefined, t)).status).toBe(204);
    expect((await api.call('POST', `${H}/documents`, { name: 'one', mime: 'text/plain', content: b64('x') }, t)).status).toBe(201);
  });

  it('legal hold, roles, entity access and IN_USE', async () => {
    const { owner, H } = await setup();
    const t = owner.token;
    const ed = await api.user();
    expect((await api.call('POST', `${H}/members`, { email: ed.email, role: 'editor' }, t)).status).toBe(201);
    const e1 = await api.call('POST', `${H}/entities`, { name: 'Holding', type: 'llc', taxId: null }, t);
    const e2 = await api.call('POST', `${H}/entities`, { name: 'Trust', type: 'trust', taxId: null }, t);
    expect(e1.status).toBe(201);
    const d1 = await api.call('POST', `${H}/documents`, { name: 'h.txt', entityId: e1.body.id, mime: 'text/plain', content: b64('h') }, t);
    const d2 = await api.call('POST', `${H}/documents`, { name: 't.txt', entityId: e2.body.id, mime: 'text/plain', content: b64('t') }, t);
    const d3 = await api.call('POST', `${H}/documents`, { name: 'n.txt', mime: 'text/plain', content: b64('n') }, t);
    expect([d1.status, d2.status, d3.status]).toEqual([201, 201, 201]);
    expect((await api.call('POST', `${H}/documents`, { name: 'x', entityId: 'nope', mime: 'text/plain', content: b64('n') }, t)).status).toBe(404);

    // legal hold: owner only
    expect((await api.call('PATCH', `${H}/documents/${d3.body.id}`, { legalHold: true }, ed.token)).status).toBe(403);
    expect((await api.call('PATCH', `${H}/documents/${d3.body.id}`, { legalHold: true }, t)).body.legalHold).toBe(true);
    const held = await api.call('DELETE', `${H}/documents/${d3.body.id}`, undefined, t);
    expect(held.status).toBe(409);
    expect(held.body.error.code).toBe('LEGAL_HOLD');

    // entity in use
    const del = await api.call('DELETE', `${H}/entities/${e2.body.id}`, undefined, t);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('IN_USE');

    // restrict editor to e1
    const acc = await api.call('PUT', `${H}/members/${ed.id}/access`, { entities: [e1.body.id] }, t);
    expect(acc.status).toBe(200);
    const visible = (await api.call('GET', `${H}/documents`, undefined, ed.token)).body.map((d: any) => d.name);
    expect(visible).toEqual(['h.txt', 'n.txt']);
    expect((await api.call('GET', `${H}/documents/${d2.body.id}`, undefined, ed.token)).status).toBe(404);
    expect((await api.call('GET', `${H}/documents/${d2.body.id}/content`, undefined, ed.token)).status).toBe(404);
    expect((await api.call('PATCH', `${H}/documents/${d1.body.id}`, { entityId: e2.body.id }, ed.token)).status).toBe(404);

    // after deleting the document the entity can be deleted
    expect((await api.call('DELETE', `${H}/documents/${d2.body.id}`, undefined, t)).status).toBe(204);
    expect((await api.call('DELETE', `${H}/entities/${e2.body.id}`, undefined, t)).status).toBe(204);

    // viewer can read but not write
    expect((await api.call('PATCH', `${H}/members/${ed.id}`, { role: 'viewer' }, t)).status).toBe(200);
    expect((await api.call('POST', `${H}/documents`, { name: 'v', mime: 'text/plain', content: b64('v') }, ed.token)).status).toBe(403);
    expect((await api.call('GET', `${H}/documents/${d1.body.id}`, undefined, ed.token)).status).toBe(200);
  });
});

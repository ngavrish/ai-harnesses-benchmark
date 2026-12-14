// DOCUMENTS.md: версии, ETag, квоты, legal hold, доступ по юрлицам.
import { describe, it, expect } from 'vitest';
import { ok, err, hh, member, reqH } from './h';

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');
describe('documents', () => {
  it('DOC01 create/validate, content+ETag, versions, listing, legal hold', async () => {
    const H = await hh('EUR', 'family'); const ed = await member(H, 'editor'); const vw = await member(H, 'viewer');
    const mk = (b: any) => H.c('POST', '/documents', { name: 'Statuts.pdf', folder: '/SCI/2026', mime: 'application/pdf', content: b64('v1'), ...b });
    for (const b of [{ name: 'a/b' }, { folder: '/a/' }, { folder: 'a' }, { mime: 'Text/plain' }, { content: 'abc' }, { content: '' }, { content: 'YQ' }]) err(await mk(b), 400, 'VALIDATION');
    const d = ok(await mk({}), 201); expect(d).toMatchObject({ name: 'Statuts.pdf', folder: '/SCI/2026', entityId: null, size: 2, version: 1, legalHold: false, createdBy: H.u.id });
    expect(d.sha256).toBe('3bfc269594ef649228e9a74bab00f042efc91d5acc6fbee31a382e80d42388fe');
    err(await mk({ name: 'STATUTS.PDF' }), 409, 'DUPLICATE_NAME'); err(await reqH(vw.token, 'POST', `${H.H}/documents`, { name: 'x', mime: 'text/plain', content: b64('x') }), 403, 'FORBIDDEN');
    const g = await reqH(H.u.token, 'GET', `${H.H}/documents/${d.id}/content`); expect(g.status).toBe(200); expect(g.body).toBe('v1');
    expect(g.headers.get('content-type')).toBe('application/pdf'); expect(g.headers.get('etag')).toBe(`"${d.sha256}"`);
    expect((await reqH(H.u.token, 'GET', `${H.H}/documents/${d.id}/content`, undefined, { 'If-None-Match': `"${d.sha256}"` })).status).toBe(304);
    const v2 = ok(await reqH(ed.token, 'PUT', `${H.H}/documents/${d.id}/content`, { content: b64('version two'), mime: 'text/plain' })); expect([v2.version, v2.size, v2.mime]).toEqual([2, 11, 'text/plain']);
    expect(ok(await H.c('PUT', `/documents/${d.id}/content`, { content: b64('version two') })).version).toBe(2);
    expect(ok(await H.c('GET', `/documents/${d.id}/versions`)).map((v: any) => [v.version, v.size, v.mime, v.createdBy])).toEqual([[1, 2, 'application/pdf', H.u.id], [2, 11, 'text/plain', ed.id]]);
    expect((await reqH(H.u.token, 'GET', `${H.H}/documents/${d.id}/content?version=1`)).body).toBe('v1'); err(await H.c('GET', `/documents/${d.id}/content?version=3`), 404, 'NOT_FOUND');
    for (const [n, f] of [['b.txt', '/SCI'], ['A.txt', '/SCI'], ['c.txt', '/SCIENCE'], ['root.txt', '/']]) ok(await H.c('POST', '/documents', { name: n, folder: f, mime: 'text/plain', content: b64(n) }), 201);
    expect(ok(await H.c('GET', '/documents?folder=/SCI')).map((x: any) => x.name)).toEqual(['A.txt', 'b.txt']);
    expect(ok(await H.c('GET', '/documents?folder=/SCI&recursive=true')).map((x: any) => x.name)).toEqual(['A.txt', 'b.txt', 'Statuts.pdf']);
    expect(ok(await H.c('GET', '/documents')).map((x: any) => x.folder)).toEqual(['/', '/SCI', '/SCI', '/SCI/2026', '/SCIENCE']);
    err(await reqH(ed.token, 'PATCH', `${H.H}/documents/${d.id}`, { legalHold: true }), 403, 'FORBIDDEN');
    ok(await H.c('PATCH', `/documents/${d.id}`, { legalHold: true })); err(await H.c('DELETE', `/documents/${d.id}`), 409, 'LEGAL_HOLD');
    ok(await H.c('PATCH', `/documents/${d.id}`, { legalHold: false })); expect((await H.c('DELETE', `/documents/${d.id}`)).status).toBe(204); err(await H.c('GET', `/documents/${d.id}`), 404, 'NOT_FOUND');
    const en = ok(await H.c('POST', '/entities', { name: 'SCI', type: 'llc' }), 201); ok(await H.c('POST', '/documents', { name: 'k.txt', entityId: en.id, mime: 'text/plain', content: b64('k') }), 201);
    err(await H.c('DELETE', `/entities/${en.id}`), 409, 'IN_USE');
  });
  it('DOC02 size limit and household quota over all versions', async () => {
    const H = await hh('EUR', 'family'); const M5 = 5242880;
    err(await H.c('POST', '/documents', { name: 'big', mime: 'application/octet-stream', content: b64(Buffer.alloc(M5 + 1, 1)) }), 413, 'TOO_LARGE');
    const ids: string[] = [];
    for (let i = 0; i < 9; i++) ids.push(ok(await H.c('POST', '/documents', { name: `f${i}`, mime: 'application/octet-stream', content: b64(Buffer.alloc(M5, i + 1)) }), 201).id);
    ok(await H.c('PUT', `/documents/${ids[0]}/content`, { content: b64(Buffer.alloc(M5, 200)) }));                     // 50 MiB ровно
    err(await H.c('POST', '/documents', { name: 'one', mime: 'text/plain', content: b64('x') }), 413, 'QUOTA_EXCEEDED');
    err(await H.c('PUT', `/documents/${ids[1]}/content`, { content: b64('y') }), 413, 'QUOTA_EXCEEDED'); expect(ok(await H.c('GET', `/documents/${ids[1]}`)).version).toBe(1);
    expect((await H.c('DELETE', `/documents/${ids[0]}`)).status).toBe(204);
    ok(await H.c('POST', '/documents', { name: 'one', mime: 'text/plain', content: b64('x') }), 201);
  });
  it('DOC03 entity-scoped access for advisors', async () => {
    const H = await hh('EUR', 'family'); const adv = await member(H, 'editor');
    const A = ok(await H.c('POST', '/entities', { name: 'A', type: 'llc', taxId: '100055433' }), 201), B = ok(await H.c('POST', '/entities', { name: 'B', type: 'llc', taxId: '100118785' }), 201);
    for (const e of [A, B]) ok(await H.c('PUT', `/entities/${e.id}/books`, { framework: 'fr', currency: 'EUR' }));
    const dA = ok(await H.c('POST', '/documents', { name: 'a', entityId: A.id, mime: 'text/plain', content: b64('a') }), 201);
    const dB = ok(await H.c('POST', '/documents', { name: 'b', entityId: B.id, mime: 'text/plain', content: b64('b') }), 201);
    ok(await H.c('POST', '/documents', { name: 'n', mime: 'text/plain', content: b64('n') }), 201);
    err(await H.c('PUT', `/members/${adv.id}/access`, { accounts: 'all', entities: [A.id, A.id] }), 400, 'VALIDATION');
    expect(ok(await H.c('PUT', `/members/${adv.id}/access`, { accounts: 'all', entities: [A.id] }))).toEqual({ userId: adv.id, accounts: 'all', entities: [A.id] });
    expect(ok(await H.c('GET', '/members')).find((m: any) => m.userId === adv.id).entities).toEqual([A.id]);
    const a = (m: string, p: string, b?: any) => reqH(adv.token, m, H.H + p, b);
    expect(ok(await a('GET', '/documents')).map((x: any) => x.name)).toEqual(['a', 'n']);
    err(await a('GET', `/documents/${dB.id}`), 404, 'NOT_FOUND'); err(await a('GET', `/documents/${dB.id}/content`), 404, 'NOT_FOUND'); ok(await a('GET', `/documents/${dA.id}/content`));
    err(await a('POST', '/documents', { name: 'x', entityId: B.id, mime: 'text/plain', content: b64('x') }), 404, 'NOT_FOUND');
    ok(await a('GET', `/entities/${A.id}/books`)); err(await a('GET', `/entities/${B.id}/books`), 404, 'NOT_FOUND'); err(await a('GET', `/entities/${B.id}/trial-balance?from=2026-01-01&to=2026-12-31`), 404, 'NOT_FOUND');
    err(await a('GET', `/consolidation?parentId=${A.id}&year=2026`), 403, 'FORBIDDEN');
    ok(await H.c('PUT', `/members/${adv.id}/access`, { accounts: 'all' })); expect(ok(await a('GET', '/documents')).length).toBe(2);
    ok(await H.c('PUT', `/members/${adv.id}/access`, { accounts: 'all', entities: 'all' })); expect(ok(await a('GET', '/documents')).length).toBe(3);
  });
});

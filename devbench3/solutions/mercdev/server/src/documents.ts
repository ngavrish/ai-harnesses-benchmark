import { Ctx, requireWrite, nowIso, getEnt } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { fail, v, isObj, isStr, uuid, sha256 } from './util.js';
import { entityAllowed } from './accounting.js';

const NAME_RE = /^[^/\u0000-\u001f\u007f]{1,200}$/;
const SEG_RE = /^[^/\u0000-\u001f\u007f]{1,50}$/;
const MIME_RE = /^[a-z]+\/[a-z0-9.+-]+$/;
function isB64(s: string): boolean {
  if (s.length % 4 !== 0) return false;
  let pad = 0;
  if (s.endsWith('==')) pad = 2;
  else if (s.endsWith('=')) pad = 1;
  for (let i = 0; i < s.length - pad; i++) {
    const c = s.charCodeAt(i);
    const ok = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 43 || c === 47;
    if (!ok) return false;
  }
  return true;
}
const MAX = 5 * 1024 * 1024;
const QUOTA = 50 * 1024 * 1024;

function validFolder(f: unknown): string {
  if (f === undefined || f === null) return '/';
  if (!isStr(f)) return v('folder invalid');
  if (f === '/') return f;
  if (!f.startsWith('/') || f.endsWith('/')) v('folder invalid');
  for (const s of f.slice(1).split('/')) if (!SEG_RE.test(s)) v('folder invalid');
  return f;
}
function decode(c: unknown): Buffer {
  if (!isStr(c) || !isB64(c)) v('content must be base64');
  const buf = Buffer.from(c as string, 'base64');
  if (!buf.length) v('content is empty');
  if (buf.length > MAX) fail('TOO_LARGE', 'document too large');
  return buf;
}
function visibleDoc(ctx: Ctx, d: any): boolean {
  return !d.entityId || entityAllowed(ctx, d.entityId);
}
function getDoc(ctx: Ctx, id: string): any {
  const r = ctx.db.get<{ data: string }>('SELECT data FROM docs WHERE id=? AND hid=? AND deleted=0', id, ctx.hh.id);
  const d = r ? JSON.parse(r.data) : null;
  if (!d || !visibleDoc(ctx, d)) fail('NOT_FOUND', 'document not found');
  return d;
}
function checkEntity(ctx: Ctx, e: unknown): string | null {
  if (e === undefined || e === null) return null;
  if (!isStr(e) || !getEnt(ctx, 'entity', e) || !entityAllowed(ctx, e)) fail('NOT_FOUND', 'entity not found');
  return e;
}
function checkUnique(ctx: Ctx, folder: string, name: string, self: string | null): void {
  for (const r of ctx.db.all<{ data: string }>('SELECT data FROM docs WHERE hid=? AND deleted=0', ctx.hh.id)) {
    const d = JSON.parse(r.data);
    if (d.id !== self && d.folder === folder && d.name.toLowerCase() === name.toLowerCase()) fail('DUPLICATE_NAME', 'document name exists in folder');
  }
}
function checkQuota(ctx: Ctx, add: number): void {
  const used = ctx.db.get<{ s: number }>('SELECT COALESCE(SUM(size),0) s FROM docver WHERE hid=?', ctx.hh.id)!.s;
  if (used + add > QUOTA) fail('QUOTA_EXCEEDED', 'storage quota exceeded');
}
const save = (ctx: Ctx, d: any) => ctx.db.run('UPDATE docs SET data=? WHERE id=?', JSON.stringify(d), d.id);
function addVersion(ctx: Ctx, d: any, buf: Buffer, mime: string): void {
  const sha = sha256(buf);
  const version = d.version + 1;
  ctx.db.run('INSERT INTO docver(doc,version,size,sha,mime,content,created_by,created_at,hid) VALUES(?,?,?,?,?,?,?,?,?)', d.id, version, buf.length, sha, mime, buf, ctx.uid, nowIso(ctx.app), ctx.hh.id);
  Object.assign(d, { version, size: buf.length, sha256: sha, mime, updatedAt: nowIso(ctx.app) });
}

route('POST', H + '/documents', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const b = r.body;
  if (!isObj(b) || !isStr(b.name) || !NAME_RE.test(b.name)) v('name invalid');
  const folder = validFolder(b.folder);
  if (!isStr(b.mime) || !MIME_RE.test(b.mime)) v('mime invalid');
  if (b.legalHold !== undefined && typeof b.legalHold !== 'boolean') v('legalHold must be boolean');
  const buf = decode(b.content);
  const entityId = checkEntity(ctx, b.entityId);
  if (b.legalHold && ctx.role !== 'owner') fail('FORBIDDEN', 'only the owner sets legal hold');
  checkUnique(ctx, folder, b.name, null);
  checkQuota(ctx, buf.length);
  const t = nowIso(ctx.app);
  const d: any = { id: uuid(), name: b.name, folder, entityId, mime: b.mime, size: 0, sha256: '', version: 0, legalHold: !!b.legalHold, createdBy: ctx.uid, createdAt: t, updatedAt: t };
  ctx.db.run('INSERT INTO docs(id,hid,data) VALUES(?,?,?)', d.id, ctx.hh.id, '{}');
  addVersion(ctx, d, buf, b.mime);
  d.updatedAt = t;
  save(ctx, d);
  return reply(201, d);
});
route('GET', H + '/documents', (r) => {
  const ctx = hctx(r);
  const { folder, recursive, entityId } = r.query;
  let list = ctx.db.all<{ data: string }>('SELECT data FROM docs WHERE hid=? AND deleted=0', ctx.hh.id).map((x) => JSON.parse(x.data)).filter((d) => visibleDoc(ctx, d));
  if (folder !== undefined) {
    const f = validFolder(folder);
    list = list.filter((d) => d.folder === f || (recursive === 'true' && (f === '/' || d.folder.startsWith(f + '/'))));
  }
  if (entityId) list = list.filter((d) => d.entityId === entityId);
  return list.sort((a, b) => {
    const x = [a.folder, a.name.toLowerCase(), a.id], y = [b.folder, b.name.toLowerCase(), b.id];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
});
route('GET', H + '/documents/:id', (r) => getDoc(hctx(r), r.params.id));
route('PATCH', H + '/documents/:id', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const d = getDoc(ctx, r.params.id);
  const b = isObj(r.body) ? r.body : v('body must be an object');
  const name = 'name' in b ? b.name : d.name;
  if (!isStr(name) || !NAME_RE.test(name)) v('name invalid');
  const folder = 'folder' in b ? validFolder(b.folder) : d.folder;
  const entityId = 'entityId' in b ? checkEntity(ctx, b.entityId) : d.entityId;
  let legalHold = d.legalHold;
  if ('legalHold' in b) {
    if (typeof b.legalHold !== 'boolean') v('legalHold must be boolean');
    if (b.legalHold !== d.legalHold && ctx.role !== 'owner') fail('FORBIDDEN', 'only the owner changes legal hold');
    legalHold = b.legalHold;
  }
  checkUnique(ctx, folder, name, d.id);
  Object.assign(d, { name, folder, entityId, legalHold, updatedAt: nowIso(ctx.app) });
  save(ctx, d);
  return d;
});
route('DELETE', H + '/documents/:id', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const d = getDoc(ctx, r.params.id);
  if (d.legalHold) fail('LEGAL_HOLD', 'document is under legal hold');
  ctx.db.run('UPDATE docs SET deleted=1 WHERE id=?', d.id);
  ctx.db.run('DELETE FROM docver WHERE doc=?', d.id);
  return reply(204);
});
route('PUT', H + '/documents/:id/content', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const d = getDoc(ctx, r.params.id);
  const b = isObj(r.body) ? r.body : v('body must be an object');
  const mime = b.mime ?? d.mime;
  if (!isStr(mime) || !MIME_RE.test(mime)) v('mime invalid');
  const buf = decode(b.content);
  if (sha256(buf) === d.sha256) return d;
  checkQuota(ctx, buf.length);
  addVersion(ctx, d, buf, mime);
  save(ctx, d);
  return d;
});
route('GET', H + '/documents/:id/content', (r) => {
  const ctx = hctx(r);
  const d = getDoc(ctx, r.params.id);
  const ver = r.query.version === undefined ? d.version : Number(r.query.version);
  const row = ctx.db.get<any>('SELECT * FROM docver WHERE doc=? AND version=?', d.id, ver);
  if (!row) fail('NOT_FOUND', 'version not found');
  const et = `"${row.sha}"`;
  if (r.headers['if-none-match'] === et) return { __res: { status: 304, raw: '', headers: { ETag: et } } };
  return { __res: { raw: Buffer.from(row.content), contentType: row.mime, headers: { ETag: et } } };
});
route('GET', H + '/documents/:id/versions', (r) => {
  const ctx = hctx(r);
  const d = getDoc(ctx, r.params.id);
  return ctx.db
    .all<any>('SELECT version, size, sha, mime, created_by, created_at FROM docver WHERE doc=? ORDER BY version', d.id)
    .map((x) => ({ version: x.version, size: x.size, sha256: x.sha, mime: x.mime, createdBy: x.created_by, createdAt: x.created_at }));
});

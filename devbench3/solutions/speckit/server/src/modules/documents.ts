// Document vault (docs/DOCUMENTS.md): blobs in SQLite, versions, quota, legal hold, entity access.
import { createHash } from 'node:crypto';
import { route, rawRes, res, type Req } from '../core/http.js';
import { all, get, registerSchema, run } from '../core/db.js';
import { fail, notFound, validation } from '../core/errors.js';
import { requireWriter, type Ctx } from '../core/ctx.js';
import { nowIso } from '../core/clock.js';
import { isObj, uuid } from '../core/util.js';
import { getLive } from '../store/store.js';
import { hctx } from './households.js';
import { entityRefCheckers, householdDeleters } from './hooks.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS docs (
  hid TEXT, id TEXT, ord INTEGER, name TEXT, name_key TEXT, folder TEXT, entity_id TEXT, mime TEXT, size INTEGER, sha256 TEXT,
  version INTEGER, legal_hold INTEGER, created_by TEXT, created_at TEXT, updated_at TEXT, PRIMARY KEY (hid, id)
);
CREATE INDEX IF NOT EXISTS docs_name ON docs(hid, folder, name_key);
CREATE INDEX IF NOT EXISTS docs_entity ON docs(hid, entity_id);
CREATE TABLE IF NOT EXISTS doc_versions (
  hid TEXT, doc_id TEXT, version INTEGER, size INTEGER, sha256 TEXT, mime TEXT, created_by TEXT, created_at TEXT, content BLOB,
  PRIMARY KEY (hid, doc_id, version)
);
`);

export const MAX_FILE = 5 * 1024 * 1024;
export const QUOTA = 50 * 1024 * 1024;

const CTRL = /[\u0000-\u001f\u007f]/;
const B64_BODY = /^[A-Za-z0-9+/]*$/;
const MIME = /^[a-z]+\/[a-z0-9.+-]+$/;

interface DocRow {
  hid: string; id: string; ord: number; name: string; name_key: string; folder: string; entity_id: string | null; mime: string;
  size: number; sha256: string; version: number; legal_hold: number; created_by: string; created_at: string; updated_at: string;
}

function docJson(r: DocRow): any {
  return {
    id: r.id,
    name: r.name,
    folder: r.folder,
    entityId: r.entity_id ?? null,
    mime: r.mime,
    size: r.size,
    sha256: r.sha256,
    version: r.version,
    legalHold: !!r.legal_hold,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function parseName(v: unknown): string {
  if (typeof v !== 'string' || v.length < 1 || v.length > 200 || v.includes('/') || CTRL.test(v)) validation('name must be 1-200 characters without / and control characters');
  return v;
}

export function isFolder(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  if (v === '/') return true;
  if (!v.startsWith('/') || v.endsWith('/')) return false;
  return v
    .slice(1)
    .split('/')
    .every((s) => s.length >= 1 && s.length <= 50 && !CTRL.test(s));
}
function parseFolder(v: unknown): string {
  if (v === undefined || v === null) return '/';
  if (!isFolder(v)) validation('invalid folder');
  return v;
}
function parseMime(v: unknown): string {
  if (typeof v !== 'string' || !MIME.test(v) || v.length > 255) validation('invalid mime');
  return v;
}
/** strict RFC 4648 base64 with padding */
export function isBase64(v: string): boolean {
  if (v.length % 4 !== 0) return false;
  const pad = v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0;
  return B64_BODY.test(pad ? v.slice(0, -pad) : v);
}
function parseContent(v: unknown): Buffer {
  if (typeof v !== 'string' || !isBase64(v)) validation('content must be base64 with padding');
  // cheap size check before decoding
  const len = (v.length / 4) * 3 - (v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0);
  if (len === 0) validation('content must not be empty');
  if (len > MAX_FILE) fail('TOO_LARGE', 'file exceeds 5 MiB');
  return Buffer.from(v, 'base64');
}

function entityVisible(ctx: Ctx, id: string | null): boolean {
  return id === null || ctx.entities === null || ctx.entities.has(id);
}
function parseEntityId(ctx: Ctx, v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !getLive(ctx.hid, 'entity', v) || !entityVisible(ctx, v)) notFound('entity not found');
  return v;
}

function checkDupName(ctx: Ctx, folder: string, name: string, exceptId: string | null): void {
  const r = get<{ id: string }>('SELECT id FROM docs WHERE hid = ? AND folder = ? AND name_key = ? AND id != ?', ctx.hid, folder, name.toLowerCase(), exceptId ?? '');
  if (r) fail('DUPLICATE_NAME', 'a document with this name exists in the folder');
}

function checkQuota(ctx: Ctx, add: number): void {
  const used = get<{ s: number | null }>('SELECT SUM(size) s FROM doc_versions WHERE hid = ?', ctx.hid)?.s ?? 0;
  if (used + add > QUOTA) fail('QUOTA_EXCEEDED', 'storage quota exceeded', { used, quota: QUOTA });
}

function loadDoc(ctx: Ctx, id: string): DocRow {
  const r = get<DocRow>('SELECT * FROM docs WHERE hid = ? AND id = ?', ctx.hid, id);
  if (!r || !entityVisible(ctx, r.entity_id)) notFound('document not found');
  return r;
}

const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

function addVersion(ctx: Ctx, docId: string, version: number, content: Buffer, hash: string, mime: string, at: string): void {
  run(
    'INSERT INTO doc_versions (hid, doc_id, version, size, sha256, mime, created_by, created_at, content) VALUES (?,?,?,?,?,?,?,?,?)',
    ctx.hid, docId, version, content.length, hash, mime, ctx.userId, at, content,
  );
}

const D = '/api/households/:hid/documents';

route('POST', D, (req) => {
  const ctx = hctx(req);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const name = parseName(b.name);
  const folder = parseFolder(b.folder);
  const mime = parseMime(b.mime);
  if (b.legalHold !== undefined && b.legalHold !== null && typeof b.legalHold !== 'boolean') validation('legalHold must be boolean');
  const legalHold = b.legalHold === true;
  const content = parseContent(b.content);
  const entityId = parseEntityId(ctx, b.entityId);
  if (legalHold && ctx.role !== 'owner') fail('FORBIDDEN', 'only the owner can set a legal hold');
  checkDupName(ctx, folder, name, null);
  checkQuota(ctx, content.length);
  const id = uuid();
  const at = nowIso();
  const hash = sha(content);
  const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM docs WHERE hid = ?', ctx.hid)?.m ?? 0) + 1;
  run(
    `INSERT INTO docs (hid, id, ord, name, name_key, folder, entity_id, mime, size, sha256, version, legal_hold, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ctx.hid, id, ord, name, name.toLowerCase(), folder, entityId, mime, content.length, hash, 1, legalHold ? 1 : 0, ctx.userId, at, at,
  );
  addVersion(ctx, id, 1, content, hash, mime, at);
  return res(201, docJson(loadDoc(ctx, id)));
});

route('GET', D, (req) => {
  const ctx = hctx(req);
  const folder = req.query.get('folder');
  if (folder !== null && !isFolder(folder)) validation('invalid folder');
  const rec = req.query.get('recursive');
  if (rec !== null && rec !== 'true' && rec !== 'false') validation('recursive must be true or false');
  const entityId = req.query.get('entityId');
  const recursive = rec === 'true';
  return all<DocRow>('SELECT * FROM docs WHERE hid = ?', ctx.hid)
    .filter((r) => entityVisible(ctx, r.entity_id))
    .filter((r) => entityId === null || entityId === '' || r.entity_id === entityId)
    .filter((r) => {
      if (folder === null) return true;
      if (r.folder === folder) return true;
      if (!recursive) return false;
      return folder === '/' || r.folder.startsWith(folder + '/');
    })
    .sort((a, b) => cmp(a.folder, b.folder) || cmp(a.name_key, b.name_key) || cmp(a.id, b.id))
    .map(docJson);
});

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

route('GET', `${D}/:id`, (req) => {
  const ctx = hctx(req);
  return docJson(loadDoc(ctx, req.params.id));
});

route('PATCH', `${D}/:id`, (req) => {
  const ctx = hctx(req);
  const d = loadDoc(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const name = b.name !== undefined ? parseName(b.name) : d.name;
  const folder = b.folder !== undefined ? parseFolder(b.folder) : d.folder;
  const entityId = b.entityId !== undefined ? parseEntityId(ctx, b.entityId) : d.entity_id;
  let hold = !!d.legal_hold;
  if (b.legalHold !== undefined) {
    if (typeof b.legalHold !== 'boolean') validation('legalHold must be boolean');
    if (b.legalHold !== hold && ctx.role !== 'owner') fail('FORBIDDEN', 'only the owner can change a legal hold');
    hold = b.legalHold;
  }
  checkDupName(ctx, folder, name, d.id);
  const changed = name !== d.name || folder !== d.folder || entityId !== d.entity_id || hold !== !!d.legal_hold;
  if (changed) {
    run(
      'UPDATE docs SET name = ?, name_key = ?, folder = ?, entity_id = ?, legal_hold = ?, updated_at = ? WHERE hid = ? AND id = ?',
      name, name.toLowerCase(), folder, entityId, hold ? 1 : 0, nowIso(), ctx.hid, d.id,
    );
  }
  return docJson(get<DocRow>('SELECT * FROM docs WHERE hid = ? AND id = ?', ctx.hid, d.id)!);
});

route('DELETE', `${D}/:id`, (req) => {
  const ctx = hctx(req);
  const d = loadDoc(ctx, req.params.id);
  requireWriter(ctx);
  if (d.legal_hold) fail('LEGAL_HOLD', 'document is under legal hold');
  run('DELETE FROM doc_versions WHERE hid = ? AND doc_id = ?', ctx.hid, d.id);
  run('DELETE FROM docs WHERE hid = ? AND id = ?', ctx.hid, d.id);
});

route('PUT', `${D}/:id/content`, (req) => {
  const ctx = hctx(req);
  const d = loadDoc(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const mime = b.mime === undefined || b.mime === null ? d.mime : parseMime(b.mime);
  const content = parseContent(b.content);
  const hash = sha(content);
  if (hash === d.sha256) return docJson(d);
  checkQuota(ctx, content.length);
  const version = d.version + 1;
  const at = nowIso();
  addVersion(ctx, d.id, version, content, hash, mime, at);
  run('UPDATE docs SET mime = ?, size = ?, sha256 = ?, version = ?, updated_at = ? WHERE hid = ? AND id = ?', mime, content.length, hash, version, at, ctx.hid, d.id);
  return docJson(get<DocRow>('SELECT * FROM docs WHERE hid = ? AND id = ?', ctx.hid, d.id)!);
});

function matchesInm(req: Req, tag: string): boolean {
  const inm = req.headers['if-none-match'];
  if (!inm) return false;
  return String(inm)
    .split(',')
    .map((s) => s.trim().replace(/^W\//, ''))
    .some((s) => s === tag || s === '*');
}

route('GET', `${D}/:id/content`, (req) => {
  const ctx = hctx(req);
  const d = loadDoc(ctx, req.params.id);
  const vq = req.query.get('version');
  let version = d.version;
  if (vq !== null) {
    if (!/^\d{1,9}$/.test(vq)) validation('version must be a positive integer');
    version = Number(vq);
  }
  const v = get<{ content: Uint8Array; mime: string; sha256: string }>(
    'SELECT content, mime, sha256 FROM doc_versions WHERE hid = ? AND doc_id = ? AND version = ?', ctx.hid, d.id, version,
  );
  if (!v) notFound('version not found');
  const tag = `"${v.sha256}"`;
  if (matchesInm(req, tag)) return res(304, undefined, { ETag: tag });
  return rawRes(200, Buffer.from(v.content), { 'Content-Type': v.mime, ETag: tag });
});

route('GET', `${D}/:id/versions`, (req) => {
  const ctx = hctx(req);
  const d = loadDoc(ctx, req.params.id);
  return all<any>('SELECT version, size, sha256, mime, created_by, created_at FROM doc_versions WHERE hid = ? AND doc_id = ? ORDER BY version', ctx.hid, d.id).map(
    (r) => ({ version: r.version, size: r.size, sha256: r.sha256, mime: r.mime, createdBy: r.created_by, createdAt: r.created_at }),
  );
});

entityRefCheckers.push((ctx, entityId) => !!get('SELECT 1 FROM docs WHERE hid = ? AND entity_id = ? LIMIT 1', ctx.hid, entityId));

householdDeleters.push((hid) => {
  run('DELETE FROM doc_versions WHERE hid = ?', hid);
  run('DELETE FROM docs WHERE hid = ?', hid);
});

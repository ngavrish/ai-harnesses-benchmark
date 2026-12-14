/**
 * DOCUMENTS.md §1–§4 — document storage (REST only, not synchronized, not in backups):
 * versioned content, 5 MiB per version, 50 MiB household quota over all versions, legal hold,
 * per-entity visibility for restricted members.
 */
import crypto from 'node:crypto';
import { db, registerSchema } from '../db.js';
import { route, ok, noContent, type Resp } from '../http.js';
import { fail, forbidden, invalid, notFound } from '../lib/errors.js';
import { isObj, type Obj } from '../lib/validate.js';
import { entityVisible, requireWriter, type Ctx } from '../context.js';
import { loadEnt } from '../store.js';
import { addInUse } from '../hooks.js';
import { nowIso } from '../clock.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS docs (hid TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, name_key TEXT NOT NULL,
  folder TEXT NOT NULL, entity_id TEXT, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  version INTEGER NOT NULL, legal_hold INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL, ord INTEGER NOT NULL, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS docs_folder ON docs(hid, folder, name_key);
CREATE INDEX IF NOT EXISTS docs_entity ON docs(hid, entity_id) WHERE entity_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS doc_versions (hid TEXT NOT NULL, doc_id TEXT NOT NULL, version INTEGER NOT NULL, size INTEGER NOT NULL,
  sha256 TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (hid, doc_id, version));
`);

export const MAX_DOC_SIZE = 5 * 1024 * 1024;
export const DOC_QUOTA = 50 * 1024 * 1024;

const MIME_RE = /^[a-z]+\/[a-z0-9.+-]+$/;
const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const CTRL_RE = /[\u0000-\u001f\u007f]/;

interface DocRow {
  hid: string;
  id: string;
  name: string;
  name_key: string;
  folder: string;
  entity_id: string | null;
  mime: string;
  size: number;
  sha256: string;
  version: number;
  legal_hold: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  ord: number;
}

function present(r: DocRow): Obj {
  return {
    id: r.id,
    name: r.name,
    folder: r.folder,
    entityId: r.entity_id,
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

// ---- validation ----

function reqDocName(v: unknown): string {
  if (typeof v !== 'string') invalid('name must be a string');
  const t = v.trim();
  if (t.length < 1 || t.length > 200) invalid('name length must be 1..200');
  if (t.includes('/') || CTRL_RE.test(t)) invalid('name must not contain "/" or control characters');
  return t;
}

function isFolder(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  if (v === '/') return true;
  if (!v.startsWith('/') || v.endsWith('/')) return false;
  return v
    .slice(1)
    .split('/')
    .every((s) => s.length >= 1 && s.length <= 50 && !CTRL_RE.test(s));
}

function reqFolder(v: unknown): string {
  if (!isFolder(v)) invalid('folder must be "/" or "/a/b" (segments of 1..50 characters)');
  return v;
}

function reqMime(v: unknown): string {
  if (typeof v !== 'string' || !MIME_RE.test(v)) invalid('mime must match type/subtype');
  return v;
}

function reqContent(v: unknown): Buffer {
  if (typeof v !== 'string') invalid('content must be a base64 string');
  if (v.length % 4 !== 0 || !B64_RE.test(v)) invalid('content must be padded base64');
  const buf = Buffer.from(v, 'base64');
  if (buf.toString('base64') !== v) invalid('content must be canonical base64');
  if (buf.length === 0) invalid('content must not be empty');
  return buf;
}

function reqEntityIdShape(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string' || v.length === 0 || v.length > 100) invalid('entityId must be a string or null');
  return v;
}

/** entity must exist and be visible to the member */
function checkEntity(ctx: Ctx, id: string | null): void {
  if (id === null) return;
  if (!entityVisible(ctx, id) || !loadEnt(ctx.hid, 'entity', id)) notFound('entity not found');
}

function checkDuplicate(ctx: Ctx, folder: string, nameKey: string, exceptId: string | null): void {
  const row = db().get<{ id: string }>('SELECT id FROM docs WHERE hid = ? AND folder = ? AND name_key = ?', ctx.hid, folder, nameKey);
  if (row && row.id !== exceptId) fail('DUPLICATE_NAME', 'a document with this name already exists in the folder');
}

function usedBytes(hid: string): number {
  const r = db().get<{ s: number | null }>('SELECT SUM(size) AS s FROM doc_versions WHERE hid = ?', hid);
  return Number(r?.s ?? 0);
}

function checkSizeAndQuota(ctx: Ctx, size: number): void {
  if (size > MAX_DOC_SIZE) fail('TOO_LARGE', `content exceeds ${MAX_DOC_SIZE} bytes`);
  if (usedBytes(ctx.hid) + size > DOC_QUOTA) fail('QUOTA_EXCEEDED', 'document storage quota exceeded');
}

const sha256Hex = (b: Buffer): string => crypto.createHash('sha256').update(b).digest('hex');

// ---- access ----

function visibleDoc(ctx: Ctx, row: DocRow | undefined): row is DocRow {
  return !!row && (row.entity_id === null || entityVisible(ctx, row.entity_id));
}

function getDoc(ctx: Ctx, id: string): DocRow {
  const row = db().get<DocRow>('SELECT * FROM docs WHERE hid = ? AND id = ?', ctx.hid, id);
  if (!visibleDoc(ctx, row)) notFound('document not found');
  return row;
}

// ---- operations ----

export function createDocument(ctx: Ctx, body: unknown): Obj {
  requireWriter(ctx);
  if (!isObj(body)) invalid('body must be an object');
  const name = reqDocName(body.name);
  const folder = body.folder === undefined ? '/' : reqFolder(body.folder);
  const entityId = reqEntityIdShape(body.entityId);
  const mime = reqMime(body.mime);
  const content = reqContent(body.content);
  let legalHold = false;
  if (body.legalHold !== undefined) {
    if (typeof body.legalHold !== 'boolean') invalid('legalHold must be a boolean');
    legalHold = body.legalHold;
  }
  checkEntity(ctx, entityId);
  const key = name.toLowerCase();
  checkDuplicate(ctx, folder, key, null);
  checkSizeAndQuota(ctx, content.length);

  const id = crypto.randomUUID();
  const now = nowIso();
  const sha = sha256Hex(content);
  const ordRow = db().get<{ m: number | null }>('SELECT MAX(ord) AS m FROM docs WHERE hid = ?', ctx.hid);
  const ord = Number(ordRow?.m ?? 0) + 1;
  db().run(
    `INSERT INTO docs (hid, id, name, name_key, folder, entity_id, mime, size, sha256, version, legal_hold, created_by, created_at, updated_at, ord)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
    ctx.hid, id, name, key, folder, entityId, mime, content.length, sha, legalHold ? 1 : 0, ctx.actor, now, now, ord,
  );
  db().run(
    'INSERT INTO doc_versions (hid, doc_id, version, size, sha256, mime, content, created_by, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)',
    ctx.hid, id, content.length, sha, mime, content, ctx.actor, now,
  );
  return present(getDoc(ctx, id));
}

export function patchDocument(ctx: Ctx, id: string, body: unknown): Obj {
  requireWriter(ctx);
  if (!isObj(body)) invalid('body must be an object');
  const doc = getDoc(ctx, id);
  const name = body.name === undefined ? doc.name : reqDocName(body.name);
  const folder = body.folder === undefined ? doc.folder : reqFolder(body.folder);
  const entityId = body.entityId === undefined ? doc.entity_id : reqEntityIdShape(body.entityId);
  let legalHold = !!doc.legal_hold;
  if (body.legalHold !== undefined) {
    if (typeof body.legalHold !== 'boolean') invalid('legalHold must be a boolean');
    legalHold = body.legalHold;
  }
  if (entityId !== doc.entity_id) checkEntity(ctx, entityId);
  if (legalHold !== !!doc.legal_hold && ctx.role !== 'owner' && ctx.role !== 'system') forbidden('only the owner can change legalHold');
  const key = name.toLowerCase();
  if (key !== doc.name_key || folder !== doc.folder) checkDuplicate(ctx, folder, key, doc.id);
  db().run(
    'UPDATE docs SET name = ?, name_key = ?, folder = ?, entity_id = ?, legal_hold = ?, updated_at = ? WHERE hid = ? AND id = ?',
    name, key, folder, entityId, legalHold ? 1 : 0, nowIso(), ctx.hid, doc.id,
  );
  return present(getDoc(ctx, doc.id));
}

export function putContent(ctx: Ctx, id: string, body: unknown): Obj {
  requireWriter(ctx);
  if (!isObj(body)) invalid('body must be an object');
  const doc = getDoc(ctx, id);
  const content = reqContent(body.content);
  const mime = body.mime === undefined ? doc.mime : reqMime(body.mime);
  const sha = sha256Hex(content);
  if (sha === doc.sha256) return present(doc);
  checkSizeAndQuota(ctx, content.length);
  const version = doc.version + 1;
  const now = nowIso();
  db().run(
    'INSERT INTO doc_versions (hid, doc_id, version, size, sha256, mime, content, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ctx.hid, doc.id, version, content.length, sha, mime, content, ctx.actor, now,
  );
  db().run(
    'UPDATE docs SET mime = ?, size = ?, sha256 = ?, version = ?, updated_at = ? WHERE hid = ? AND id = ?',
    mime, content.length, sha, version, now, ctx.hid, doc.id,
  );
  return present(getDoc(ctx, doc.id));
}

export function deleteDocument(ctx: Ctx, id: string): void {
  requireWriter(ctx);
  const doc = getDoc(ctx, id);
  if (doc.legal_hold) fail('LEGAL_HOLD', 'document is under legal hold');
  db().run('DELETE FROM doc_versions WHERE hid = ? AND doc_id = ?', ctx.hid, doc.id);
  db().run('DELETE FROM docs WHERE hid = ? AND id = ?', ctx.hid, doc.id);
}

export function listDocuments(ctx: Ctx, q: URLSearchParams): Obj[] {
  const folderQ = q.get('folder');
  const recursive = q.get('recursive') === 'true';
  const entityQ = q.get('entityId');
  if (folderQ !== null && folderQ !== '' && !isFolder(folderQ)) invalid('folder must be "/" or "/a/b"');
  const folder = folderQ === null || folderQ === '' ? null : folderQ;
  const rows = db().all<DocRow>('SELECT * FROM docs WHERE hid = ? ORDER BY folder, name_key, id', ctx.hid);
  return rows
    .filter((r) => visibleDoc(ctx, r))
    .filter((r) => {
      if (folder === null) return true;
      if (r.folder === folder) return true;
      if (!recursive) return false;
      return folder === '/' || r.folder.startsWith(folder + '/');
    })
    .filter((r) => entityQ === null || entityQ === '' || r.entity_id === entityQ)
    .map(present);
}

export function getContent(ctx: Ctx, id: string, versionQ: string | null): Resp {
  const doc = getDoc(ctx, id);
  let version = doc.version;
  if (versionQ !== null) {
    if (!/^[1-9]\d{0,8}$/.test(versionQ)) invalid('version must be a positive integer');
    version = Number(versionQ);
  }
  const v = db().get<{ content: Uint8Array; mime: string; sha256: string }>(
    'SELECT content, mime, sha256 FROM doc_versions WHERE hid = ? AND doc_id = ? AND version = ?',
    ctx.hid, doc.id, version,
  );
  if (!v) notFound('version not found');
  return { status: 200, raw: Buffer.from(v.content), headers: { 'Content-Type': v.mime, ETag: `"${v.sha256}"` } };
}

export function listVersions(ctx: Ctx, id: string): Obj[] {
  const doc = getDoc(ctx, id);
  return db()
    .all<Obj>(
      'SELECT version, size, sha256, mime, created_by, created_at FROM doc_versions WHERE hid = ? AND doc_id = ? ORDER BY version',
      ctx.hid, doc.id,
    )
    .map((r) => ({ version: r.version, size: r.size, sha256: r.sha256, mime: r.mime, createdBy: r.created_by, createdAt: r.created_at }));
}

// a legal entity with attached documents cannot be deleted
addInUse('entity', (ctx, id) => !!db().get('SELECT 1 FROM docs WHERE hid = ? AND entity_id = ? LIMIT 1', ctx.hid, id));

export function register(): void {
  const H = '/api/households/:hid';
  route('GET', `${H}/documents`, (r) => ok(listDocuments(r.ctx, r.query)));
  route('POST', `${H}/documents`, (r) => ok(createDocument(r.ctx, r.body), 201));
  route('GET', `${H}/documents/:id`, (r) => ok(present(getDoc(r.ctx, r.params.id))));
  route('PATCH', `${H}/documents/:id`, (r) => ok(patchDocument(r.ctx, r.params.id, r.body)));
  route('DELETE', `${H}/documents/:id`, (r) => {
    deleteDocument(r.ctx, r.params.id);
    return noContent();
  });
  route('PUT', `${H}/documents/:id/content`, (r) => ok(putContent(r.ctx, r.params.id, r.body)));
  route('GET', `${H}/documents/:id/content`, (r) => getContent(r.ctx, r.params.id, r.query.get('version')));
  route('GET', `${H}/documents/:id/versions`, (r) => ok(listVersions(r.ctx, r.params.id)));
}

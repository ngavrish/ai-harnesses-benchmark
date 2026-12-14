/** DOCUMENTS.md — document store with versions (SQLite blobs), quota, legal hold, entity-scoped access. */
import crypto from 'node:crypto';
import { hidTables, q, schemaHooks } from '../../db.js';
import { ApiError, forbidden, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, HANDLED, noContent, type Router } from '../../http/router.js';
import type { ReadCtx, WriteCtx } from '../../core/registry.js';
import { requireObj } from '../../core/validate.js';
import { entityDeleteChecks } from '../entities/index.js';
import { addFoStatuses, CONTROL_RE, cpLen, entityAllowed, findEntity } from '../accounting/common.js';
import type { ServerModule } from '../index.js';

export const MAX_DOC = 5 * 1024 * 1024;
export const QUOTA = 50 * 1024 * 1024;
/** Strict RFC 4648 base64 with padding (no regex: inputs are up to ~7 MB). */
function isBase64(s: string): boolean {
  if (s.length % 4 !== 0) return false;
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  const n = s.length - pad;
  for (let i = 0; i < n; i++) {
    const ch = s.charCodeAt(i);
    const ok = (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57) || ch === 43 || ch === 47;
    if (!ok) return false;
  }
  // non-zero trailing bits are not canonical; Buffer ignores them — accept (RFC 4648 §3.5 allows decoders to)
  return true;
}
const MIME_RE = /^[a-z]+\/[a-z0-9.+-]+$/;

interface DocRow {
  id: string;
  hid: string;
  name: string;
  folder: string;
  entity_id: string | null;
  mime: string;
  size: number;
  sha256: string;
  version: number;
  legal_hold: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

function view(r: DocRow): Record<string, unknown> {
  return {
    id: r.id,
    name: r.name,
    folder: r.folder,
    entityId: r.entity_id,
    mime: r.mime,
    size: r.size,
    sha256: r.sha256,
    version: r.version,
    legalHold: r.legal_hold === 1,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function parseName(v: unknown): string {
  if (typeof v !== 'string' || cpLen(v) < 1 || cpLen(v) > 200 || v.includes('/') || CONTROL_RE.test(v)) {
    throw validation('name must be 1-200 characters without / or control characters');
  }
  return v;
}

export function isFolder(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  if (v === '/') return true;
  if (!v.startsWith('/') || v.endsWith('/')) return false;
  return v
    .slice(1)
    .split('/')
    .every((s) => cpLen(s) >= 1 && cpLen(s) <= 50 && !CONTROL_RE.test(s));
}

function parseFolder(v: unknown): string {
  if (v === undefined || v === null) return '/';
  if (!isFolder(v)) throw validation('folder must be "/" or "/a/b"');
  return v;
}

function parseMime(v: unknown): string {
  if (typeof v !== 'string' || !MIME_RE.test(v)) throw validation('mime invalid');
  return v;
}

function parseContent(v: unknown): Buffer {
  if (typeof v !== 'string' || !isBase64(v)) throw validation('content must be base64 (RFC 4648, padded)');
  if (v.length === 0) throw validation('content must not be empty');
  // decoded length without decoding first
  const pad = v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0;
  const n = (v.length / 4) * 3 - pad;
  if (n > MAX_DOC) throw new ApiError('TOO_LARGE', 'document larger than 5 MiB');
  return Buffer.from(v, 'base64');
}

function parseEntityId(c: ReadCtx, v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length === 0) throw validation('entityId must be a string or null');
  if (!findEntity(c, v) || !entityAllowed(c, v)) throw notFound('entity not found');
  return v;
}

function getDoc(c: ReadCtx, id: string): DocRow {
  const r = q(c.db, 'SELECT * FROM fo_docs WHERE hid = ? AND id = ?').get(c.hid, id) as DocRow | undefined;
  if (!r || !entityAllowed(c, r.entity_id)) throw notFound('document not found');
  return r;
}

function checkUniqueName(c: ReadCtx, folder: string, name: string, selfId: string | null): void {
  const rows = q(c.db, 'SELECT id, name FROM fo_docs WHERE hid = ? AND folder = ?').all(c.hid, folder) as Array<{ id: string; name: string }>;
  const n = name.toLowerCase();
  if (rows.some((r) => r.id !== selfId && r.name.toLowerCase() === n)) throw new ApiError('DUPLICATE_NAME', 'document name taken in folder');
}

function checkQuota(c: ReadCtx, add: number): void {
  const r = q(c.db, 'SELECT COALESCE(SUM(size), 0) AS s FROM doc_versions WHERE hid = ?').get(c.hid) as { s: number };
  if (r.s + add > QUOTA) throw new ApiError('QUOTA_EXCEEDED', 'household document quota exceeded');
}

const sha = (b: Buffer): string => crypto.createHash('sha256').update(b).digest('hex');

function insertVersion(c: WriteCtx, docId: string, version: number, buf: Buffer, digest: string, mime: string, at: string): void {
  q(c.db, 'INSERT INTO doc_versions(hid, doc_id, version, size, sha256, mime, created_by, created_at, content) VALUES (?,?,?,?,?,?,?,?,?)').run(
    c.hid,
    docId,
    version,
    buf.length,
    digest,
    mime,
    c.userId,
    at,
    buf,
  );
}

function createDoc(c: WriteCtx, b: Record<string, any>): DocRow {
  const name = parseName(b.name);
  const folder = parseFolder(b.folder);
  const mime = parseMime(b.mime);
  let legalHold = false;
  if (b.legalHold !== undefined && b.legalHold !== null) {
    if (typeof b.legalHold !== 'boolean') throw validation('legalHold must be a boolean');
    legalHold = b.legalHold;
  }
  const buf = parseContent(b.content);
  const entityId = parseEntityId(c, b.entityId);
  checkUniqueName(c, folder, name, null);
  checkQuota(c, buf.length);
  const id = crypto.randomUUID();
  const at = c.now.toISOString();
  const digest = sha(buf);
  q(
    c.db,
    `INSERT INTO fo_docs(id, hid, name, folder, entity_id, mime, size, sha256, version, legal_hold, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,1,?,?,?,?)`,
  ).run(id, c.hid, name, folder, entityId, mime, buf.length, digest, legalHold ? 1 : 0, c.userId, at, at);
  insertVersion(c, id, 1, buf, digest, mime, at);
  return getDoc(c, id);
}

function putContent(c: WriteCtx, id: string, b: Record<string, any>): DocRow {
  const buf = parseContent(b.content);
  const cur = getDoc(c, id);
  const mime = b.mime === undefined || b.mime === null ? cur.mime : parseMime(b.mime);
  const digest = sha(buf);
  if (digest === cur.sha256) return cur;
  checkQuota(c, buf.length);
  const at = c.now.toISOString();
  const v = cur.version + 1;
  insertVersion(c, id, v, buf, digest, mime, at);
  q(c.db, 'UPDATE fo_docs SET mime = ?, size = ?, sha256 = ?, version = ?, updated_at = ? WHERE id = ?').run(mime, buf.length, digest, v, at, id);
  return getDoc(c, id);
}

function patchDoc(c: WriteCtx, id: string, b: Record<string, any>): DocRow {
  const cur = getDoc(c, id);
  let legalHold = cur.legal_hold === 1;
  if ('legalHold' in b) {
    // role check first (FORBIDDEN precedes VALIDATION): a non-owner may only send the unchanged value
    if (b.legalHold !== legalHold && c.role !== 'owner') throw forbidden('only the owner can change legalHold');
    if (typeof b.legalHold !== 'boolean') throw validation('legalHold must be a boolean');
    legalHold = b.legalHold;
  }
  const name = 'name' in b ? parseName(b.name) : cur.name;
  const folder = 'folder' in b ? parseFolder(b.folder) : cur.folder;
  const entityId = 'entityId' in b ? parseEntityId(c, b.entityId) : cur.entity_id;
  if (name === cur.name && folder === cur.folder && legalHold === (cur.legal_hold === 1) && entityId === cur.entity_id) return cur;
  checkUniqueName(c, folder, name, id);
  q(c.db, 'UPDATE fo_docs SET name = ?, folder = ?, legal_hold = ?, entity_id = ?, updated_at = ? WHERE id = ?').run(
    name,
    folder,
    legalHold ? 1 : 0,
    entityId,
    c.now.toISOString(),
    id,
  );
  return getDoc(c, id);
}

function listDocs(c: ReadCtx, qy: Record<string, string>): Record<string, unknown>[] {
  let folder: string | undefined;
  if (qy.folder !== undefined) {
    if (!isFolder(qy.folder)) throw validation('folder invalid');
    folder = qy.folder;
  }
  if (qy.recursive !== undefined && qy.recursive !== 'true' && qy.recursive !== 'false') throw validation('recursive must be true or false');
  const recursive = qy.recursive === 'true';
  const rows = q(c.db, 'SELECT * FROM fo_docs WHERE hid = ?').all(c.hid) as unknown as DocRow[];
  const out = rows.filter((r) => {
    if (!entityAllowed(c, r.entity_id)) return false;
    if (qy.entityId !== undefined && r.entity_id !== qy.entityId) return false;
    if (folder !== undefined) {
      if (r.folder === folder) return true;
      if (!recursive) return false;
      return folder === '/' ? true : r.folder.startsWith(folder + '/');
    }
    return true;
  });
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  out.sort((a, b) => cmp(a.folder, b.folder) || cmp(a.name.toLowerCase(), b.name.toLowerCase()) || cmp(a.id, b.id));
  return out.map(view);
}

export const documentsModule: ServerModule = {
  name: 'documents',
  init() {
    addFoStatuses();
    schemaHooks.push(
      `CREATE TABLE IF NOT EXISTS fo_docs(id TEXT PRIMARY KEY, hid TEXT NOT NULL, name TEXT NOT NULL, folder TEXT NOT NULL,
        entity_id TEXT, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, version INTEGER NOT NULL,
        legal_hold INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      'CREATE INDEX IF NOT EXISTS fo_docs_hid ON fo_docs(hid, folder)',
      `CREATE TABLE IF NOT EXISTS doc_versions(hid TEXT NOT NULL, doc_id TEXT NOT NULL, version INTEGER NOT NULL, size INTEGER NOT NULL,
        sha256 TEXT NOT NULL, mime TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL, content BLOB NOT NULL,
        PRIMARY KEY(doc_id, version))`,
      'CREATE INDEX IF NOT EXISTS doc_versions_hid ON doc_versions(hid)',
    );
    hidTables.push('fo_docs', 'doc_versions');
    entityDeleteChecks.push((c, entityId) => {
      if (q(c.db, 'SELECT 1 AS x FROM fo_docs WHERE hid = ? AND entity_id = ? LIMIT 1').get(c.hid, entityId)) {
        throw new ApiError('IN_USE', 'entity has documents');
      }
    });
  },
  register(r: Router) {
    const H = '/api/households/:hid';
    // default router maxBody (50 MB) comfortably fits a 5 MiB document as base64 JSON (~7 MB)
    const big = { minRole: 'editor' as const };
    r.post(`${H}/documents`, (ctx: Ctx) => created(view(ctx.write((c) => createDoc(c, requireObj(ctx.body))))), big);
    r.get(`${H}/documents`, (ctx: Ctx) => listDocs(ctx.rc(), ctx.query));
    r.get(`${H}/documents/:id`, (ctx: Ctx) => view(getDoc(ctx.rc(), ctx.params.id)));
    r.patch(`${H}/documents/:id`, (ctx: Ctx) => view(ctx.write((c) => patchDoc(c, ctx.params.id, requireObj(ctx.body)))), { minRole: 'editor' });
    r.put(`${H}/documents/:id/content`, (ctx: Ctx) => view(ctx.write((c) => putContent(c, ctx.params.id, requireObj(ctx.body)))), big);
    r.delete(
      `${H}/documents/:id`,
      (ctx: Ctx) => {
        ctx.write((c) => {
          const d = getDoc(c, ctx.params.id);
          if (d.legal_hold === 1) throw new ApiError('LEGAL_HOLD', 'document is under legal hold');
          q(c.db, 'DELETE FROM doc_versions WHERE doc_id = ?').run(d.id);
          q(c.db, 'DELETE FROM fo_docs WHERE id = ?').run(d.id);
        });
        return noContent();
      },
      { minRole: 'editor' },
    );
    r.get(`${H}/documents/:id/versions`, (ctx: Ctx) => {
      const c = ctx.rc();
      const d = getDoc(c, ctx.params.id);
      return q(c.db, 'SELECT version, size, sha256, mime, created_by AS createdBy, created_at AS createdAt FROM doc_versions WHERE doc_id = ? ORDER BY version')
        .all(d.id)
        .map((x) => ({ ...x }));
    });
    r.get(`${H}/documents/:id/content`, (ctx: Ctx) => {
      const c = ctx.rc();
      const d = getDoc(c, ctx.params.id);
      let version = d.version;
      if (ctx.query.version !== undefined) {
        if (!/^\d+$/.test(ctx.query.version)) throw notFound('version not found');
        version = Number(ctx.query.version);
      }
      const v = q(c.db, 'SELECT sha256, mime, content FROM doc_versions WHERE doc_id = ? AND version = ?').get(d.id, version) as
        | { sha256: string; mime: string; content: Uint8Array }
        | undefined;
      if (!v) throw notFound('version not found');
      const tag = `"${v.sha256}"`;
      const headers: Record<string, string> = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor, Idempotent-Replayed, Retry-After',
        ETag: tag,
      };
      const inm = ctx.header('if-none-match');
      if (inm && inm.split(',').map((s) => s.trim()).some((t) => t === tag || t === `W/${tag}` || t === '*')) {
        ctx.res.writeHead(304, headers);
        ctx.res.end();
        return HANDLED;
      }
      const buf = Buffer.from(v.content);
      ctx.res.writeHead(200, { ...headers, 'Content-Type': v.mime, 'Content-Length': String(buf.length) });
      ctx.res.end(buf);
      return HANDLED;
    });
  },
};

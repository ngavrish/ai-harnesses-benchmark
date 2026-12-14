import { createHash } from 'node:crypto';
import { route, res, type Req, type Res } from '../core/http.js';
import { ApiError, validation } from '../core/errors.js';
import { isInt, isObj } from '../core/util.js';
import type { Ctx } from '../core/ctx.js';
import { listLive } from '../store/store.js';
import { createEntity, deleteEntity, getVisible, isVisible, outputOf, updateEntity } from '../domain/ops.js';
import { hctx } from './households.js';

export function etagOf(body: unknown): string {
  return '"' + createHash('sha1').update(JSON.stringify(body)).digest('hex') + '"';
}

export function withEtag(req: Req, body: unknown, headers: Record<string, string> = {}): Res {
  const tag = etagOf(body);
  const inm = req.headers['if-none-match'];
  if (inm && String(inm).split(',').map((s) => s.trim()).includes(tag)) return res(304, undefined, { ETag: tag });
  return res(200, body, { ...headers, ETag: tag });
}

export function checkIfMatch(req: Req, ctx: Ctx, type: string, obj: any): void {
  const im = req.headers['if-match'];
  if (im === undefined) return;
  const out = outputOf(ctx, type, obj);
  const tag = etagOf(out);
  const given = String(im).split(',').map((s) => s.trim());
  if (!given.includes(tag) && !given.includes('*')) throw new ApiError('PRECONDITION_FAILED', 'precondition failed', { entity: out });
}

export function bodyBaseVersion(b: any): number | undefined {
  if (!isObj(b) || b.baseVersion === undefined || b.baseVersion === null) return undefined;
  if (!isInt(b.baseVersion)) validation('baseVersion must be an integer');
  return b.baseVersion;
}

export function queryBaseVersion(req: Req): number | undefined {
  const v = req.query.get('baseVersion');
  if (v === null || v === '') return undefined;
  if (!/^-?\d+$/.test(v)) validation('baseVersion must be an integer');
  return Number(v);
}

export interface CrudOpts {
  list?: (ctx: Ctx, req: Req) => any[];
  etag?: boolean;
  noPatch?: boolean;
  noGetOne?: boolean;
  checkRead?: (ctx: Ctx) => void;
}

export function crud(base: string, type: string, opts: CrudOpts = {}): void {
  route('POST', base, (req) => {
    const ctx = hctx(req);
    const e = createEntity(ctx, type, req.body);
    return res(201, outputOf(ctx, type, e));
  });
  route('GET', base, (req) => {
    const ctx = hctx(req);
    opts.checkRead?.(ctx);
    const items = opts.list ? opts.list(ctx, req) : listLive(ctx.hid, type).filter((e) => isVisible(ctx, type, e));
    const body = items.map((e) => outputOf(ctx, type, e));
    return opts.etag ? withEtag(req, body) : body;
  });
  if (!opts.noGetOne) {
    route('GET', `${base}/:id`, (req) => {
      const ctx = hctx(req);
      opts.checkRead?.(ctx);
      const body = outputOf(ctx, type, getVisible(ctx, type, req.params.id));
      return opts.etag ? withEtag(req, body) : body;
    });
  }
  if (!opts.noPatch) {
    route('PATCH', `${base}/:id`, (req) => {
      const ctx = hctx(req);
      if (!isObj(req.body)) validation('body must be an object');
      const cur = getVisible(ctx, type, req.params.id);
      checkIfMatch(req, ctx, type, cur);
      const e = updateEntity(ctx, type, req.params.id, req.body, { baseVersion: bodyBaseVersion(req.body) });
      return outputOf(ctx, type, e);
    });
  }
  route('DELETE', `${base}/:id`, (req) => {
    const ctx = hctx(req);
    const cur = getVisible(ctx, type, req.params.id);
    checkIfMatch(req, ctx, type, cur);
    deleteEntity(ctx, type, req.params.id, { baseVersion: queryBaseVersion(req) });
    return res(204);
  });
}

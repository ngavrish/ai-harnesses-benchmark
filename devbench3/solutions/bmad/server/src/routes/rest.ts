import { route, ok, noContent, entityEtag, type Req } from '../http.js';
import { createEnt, deleteEnt, getVisible, listVisible, present, updateEnt, defOf } from '../crud.js';
import { invalid } from '../lib/errors.js';
import type { Obj } from '../lib/validate.js';

export function ifMatchFn(r: Req, type: string): ((cur: Obj) => boolean) | undefined {
  const im = r.headers['if-match'];
  if (!im) return undefined;
  const def = defOf(type);
  return (cur: Obj) => {
    const tag = entityEtag(present(r.ctx, def, cur));
    return im.split(',').map((s) => s.trim()).some((t) => t === tag || t === '*');
  };
}

export function parseBaseVersionQuery(r: Req): number | undefined {
  const v = r.query.get('baseVersion');
  if (v === null) return undefined;
  if (!/^-?\d+$/.test(v)) invalid('baseVersion must be an integer');
  return Number(v);
}

export interface RestOpts {
  list?: boolean;
  create?: boolean;
  get?: boolean;
  patch?: boolean;
  del?: boolean;
  /** custom list */
  listFn?: (r: Req) => Obj[];
}

/** Standard REST endpoints for a registered entity type under H/<plural> */
export function restEntity(type: string, plural: string, o: RestOpts = {}): void {
  const base = `/api/households/:hid/${plural}`;
  const def = defOf(type);
  if (o.list !== false) {
    route('GET', base, (r) => {
      const items = o.listFn ? o.listFn(r) : listVisible(r.ctx, type);
      return ok(items.map((d) => present(r.ctx, def, d)));
    });
  }
  if (o.create !== false) {
    route('POST', base, (r) => ok(present(r.ctx, def, createEnt(r.ctx, type, r.body)), 201));
  }
  if (o.get !== false) {
    route('GET', `${base}/:id`, (r) => ok(present(r.ctx, def, getVisible(r.ctx, type, r.params.id))));
  }
  if (o.patch !== false) {
    route('PATCH', `${base}/:id`, (r) => {
      const body = r.body;
      const bv = body && typeof body === 'object' ? (body as Obj).baseVersion : undefined;
      return ok(present(r.ctx, def, updateEnt(r.ctx, type, r.params.id, body, { baseVersion: bv, ifMatch: ifMatchFn(r, type) })));
    });
  }
  if (o.del !== false) {
    route('DELETE', `${base}/:id`, (r) => {
      deleteEnt(r.ctx, type, r.params.id, { baseVersion: parseBaseVersionQuery(r), ifMatch: ifMatchFn(r, type) });
      return noContent();
    });
  }
}

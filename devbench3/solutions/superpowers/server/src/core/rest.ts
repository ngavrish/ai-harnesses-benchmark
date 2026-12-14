import crypto from 'node:crypto';
import type { App } from '../app.js';
import { notFound, validation } from '../errors.js';
import type { Ctx } from '../http/context.js';
import { created, noContent, reply, type Router } from '../http/router.js';
import { accountBalance } from './balance.js';
import { isDate, isMonth } from './dates.js';
import { type ReadCtx, txnFilterHooks } from './registry.js';
import { createEntity, deleteEntity, getVisible, listVisible, toRest, updateEntity } from './store.js';
import { requireObj } from './validate.js';

export function parseIntParam(v: string | undefined, name: string, min: number, max: number, dflt: number): number {
  if (v === undefined || v === '') return dflt;
  if (!/^-?\d+$/.test(v)) throw validation(`${name} must be an integer`);
  const n = Number(v);
  if (n < min || n > max) throw validation(`${name} out of range`);
  return n;
}

function baseVersionFromBody(b: Record<string, any>): number | undefined {
  if (!('baseVersion' in b) || b.baseVersion === undefined || b.baseVersion === null) return undefined;
  if (typeof b.baseVersion !== 'number' || !Number.isSafeInteger(b.baseVersion)) throw validation('baseVersion must be an integer');
  return b.baseVersion;
}

function baseVersionFromQuery(ctx: Ctx): number | undefined {
  const v = ctx.query.baseVersion;
  if (v === undefined) return undefined;
  if (!/^-?\d+$/.test(v)) throw validation('baseVersion must be an integer');
  return Number(v);
}

export interface CrudSpec {
  type: string;
  /** e.g. '/api/households/:hid/accounts' */
  path: string;
  list?: boolean;
  create?: boolean;
  get?: boolean;
  patch?: boolean;
  del?: boolean;
}

/** Binds generic REST CRUD for an EntityDef type (list/create/get/patch/delete) with baseVersion, If-Match, 201/204. */
export function bindCrud(r: Router, s: CrudSpec): void {
  const { type, path } = s;
  if (s.list !== false) r.get(path, (ctx: Ctx) => { const c = ctx.rc(); return listVisible(c, type).map((o) => toRest(c, type, o)); });
  if (s.create !== false)
    r.post(
      path,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        const obj = ctx.write((c) => createEntity(c, type, b));
        return created(toRest(ctx.rc(), type, obj));
      },
      { minRole: 'editor' },
    );
  if (s.get !== false)
    r.get(`${path}/:id`, (ctx: Ctx) => {
      const c = ctx.rc();
      const obj = getVisible(c, type, ctx.params.id);
      if (!obj) throw notFound(`${type} not found`);
      return toRest(c, type, obj);
    });
  if (s.patch !== false)
    r.patch(
      `${path}/:id`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        const baseVersion = baseVersionFromBody(b);
        const patch = { ...b };
        delete patch.baseVersion;
        const res = ctx.write((c) => updateEntity(c, type, ctx.params.id, patch, { baseVersion, ifMatch: ctx.header('if-match') }));
        return toRest(ctx.rc(), type, res.obj);
      },
      { minRole: 'editor' },
    );
  if (s.del !== false)
    r.delete(
      `${path}/:id`,
      (ctx: Ctx) => {
        const baseVersion = baseVersionFromQuery(ctx);
        const gone = ctx.write((c) => deleteEntity(c, type, ctx.params.id, { baseVersion, ifMatch: ctx.header('if-match') }));
        if (!gone) throw notFound(`${type} not found`);
        return noContent();
      },
      { minRole: 'editor' },
    );
}

// ---- transaction list cursor ----
function cursorSig(app: App, payload: string, scope: string): string {
  return crypto.createHmac('sha256', app.jwtSecret).update('cursor:' + scope + '|' + payload).digest('base64url').slice(0, 22);
}
/** scope binds the cursor (e.g. household id + filters); a cursor used with a different scope → VALIDATION. */
export function encodeCursor(app: App, d: string, o: number, scope = ''): string {
  const p = Buffer.from(JSON.stringify({ d, o })).toString('base64url');
  return `${p}.${cursorSig(app, p, scope)}`;
}
export function decodeCursor(app: App, s: string, scope = ''): { d: string; o: number } {
  const [p, sig] = s.split('.');
  if (!p || !sig || sig !== cursorSig(app, p, scope)) throw validation('invalid cursor');
  try {
    const v = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    if (typeof v.d !== 'string' || typeof v.o !== 'number') throw new Error();
    return v;
  } catch {
    throw validation('invalid cursor');
  }
}

/** SQL WHERE fragment for transactions visible to the reader (txnFilterHooks). */
export function txnVisibilitySql(c: ReadCtx): { sql: string; args: Array<string | number> } {
  let sql = '';
  const args: Array<string | number> = [];
  for (const h of txnFilterHooks) {
    const f = h(c);
    if (f) {
      sql += ` AND (${f.sql})`;
      args.push(...f.args);
    }
  }
  return { sql, args };
}

export function registerRestRoutes(r: Router, app: App): void {
  const H = '/api/households/:hid';
  bindCrud(r, { type: 'account', path: `${H}/accounts` });
  bindCrud(r, { type: 'category', path: `${H}/categories` });
  bindCrud(r, { type: 'transaction', path: `${H}/transactions`, list: false });
  bindCrud(r, { type: 'recurring', path: `${H}/recurring` });

  r.get(`${H}/accounts/:id/balance`, (ctx: Ctx) => {
    const c = ctx.rc();
    const asOf = ctx.query.asOf;
    if (asOf !== undefined && !isDate(asOf)) throw validation('asOf must be YYYY-MM-DD');
    const acc = getVisible(c, 'account', ctx.params.id);
    if (!acc) throw notFound('account not found');
    return { accountId: acc.id, currency: acc.currency, balance: accountBalance(c, acc, asOf ?? null) };
  });

  r.get(`${H}/transactions`, (ctx: Ctx) => {
    const c = ctx.rc();
    const qy = ctx.query;
    for (const k of ['from', 'to'] as const) if (qy[k] !== undefined && !isDate(qy[k])) throw validation(`${k} must be YYYY-MM-DD`);
    const limit = parseIntParam(qy.limit, 'limit', 1, 1000, 1000);
    if (qy.cursor !== undefined && qy.offset !== undefined) throw validation('cursor and offset are exclusive');
    const offset = parseIntParam(qy.offset, 'offset', 0, Number.MAX_SAFE_INTEGER, 0);
    const scope = JSON.stringify(['transactions', c.hid, qy.accountId ?? null, qy.from ?? null, qy.to ?? null, qy.categoryId ?? null]);
    let sql = `SELECT ord, k_date, data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0`;
    const args: Array<string | number> = [c.hid];
    if (qy.accountId !== undefined) {
      sql += ' AND (k_acc = ? OR k_acc2 = ?)';
      args.push(qy.accountId, qy.accountId);
    }
    if (qy.from !== undefined) {
      sql += ' AND k_date >= ?';
      args.push(qy.from);
    }
    if (qy.to !== undefined) {
      sql += ' AND k_date <= ?';
      args.push(qy.to);
    }
    if (qy.categoryId !== undefined) {
      sql += ' AND instr(data, ?) > 0';
      args.push(`"categoryId":${JSON.stringify(qy.categoryId)}`);
    }
    if (qy.cursor !== undefined) {
      const cur = decodeCursor(app, qy.cursor, scope);
      sql += ' AND (k_date < ? OR (k_date = ? AND ord < ?))';
      args.push(cur.d, cur.d, cur.o);
    }
    const vis = txnVisibilitySql(c);
    sql += vis.sql;
    args.push(...vis.args);
    sql += ' ORDER BY k_date DESC, ord DESC LIMIT ? OFFSET ?';
    args.push(limit + 1, offset);
    const rows = app.db.prepare(sql).all(...args) as Array<{ ord: number; k_date: string; data: string }>;
    const page = rows.slice(0, limit);
    const headers: Record<string, string> = {};
    if (rows.length > limit) {
      const last = page[page.length - 1];
      headers['X-Next-Cursor'] = encodeCursor(app, last.k_date, last.ord, scope);
    }
    return reply(200, page.map((x) => toRest(c, 'transaction', JSON.parse(x.data))), headers);
  });

  // budgets (PUT = create or replace)
  r.put(
    `${H}/budgets/:month/:categoryId`,
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      const { month, categoryId } = ctx.params;
      const id = `${month}:${categoryId}`;
      const obj = ctx.write((c) => {
        const cur = getVisible(c, 'budget', id);
        if (cur) {
          const patch: Record<string, unknown> = { limit: b.limit, rollover: b.rollover === undefined ? false : b.rollover };
          return updateEntity(c, 'budget', id, patch).obj;
        }
        return createEntity(c, 'budget', { month, categoryId, limit: b.limit, rollover: b.rollover });
      });
      return toRest(ctx.rc(), 'budget', obj);
    },
    { minRole: 'editor' },
  );
  r.delete(
    `${H}/budgets/:month/:categoryId`,
    (ctx: Ctx) => {
      if (!isMonth(ctx.params.month)) throw validation('month must be YYYY-MM');
      const id = `${ctx.params.month}:${ctx.params.categoryId}`;
      const gone = ctx.write((c) => deleteEntity(c, 'budget', id, { baseVersion: baseVersionFromQuery(ctx), ifMatch: ctx.header('if-match') }));
      if (!gone) throw notFound('budget not found');
      return noContent();
    },
    { minRole: 'editor' },
  );
}


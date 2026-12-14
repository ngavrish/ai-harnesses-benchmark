/** RULES §4: GET H/search — query compiled to SQL; order as GET H/transactions; total; keyset cursor. */
import type { App } from '../../app.js';
import { decodeCursor, encodeCursor, parseIntParam, txnVisibilitySql } from '../../core/rest.js';
import { schemaHooks } from '../../db.js';
import { toRest } from '../../core/store.js';
import { validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import type { ServerModule } from '../index.js';
import { compileSearch } from './parse.js';

export const searchModule: ServerModule = {
  name: 'search',
  init() {
    // covering index for text/kind/amount/account scans in listing order (avoids reading JSON blobs)
    schemaHooks.push(
      `CREATE INDEX IF NOT EXISTS ent_txn_search ON ent(hid, type, deleted, k_date, ord, k_kind, k_amount, k_acc, k_acc2, k_text)`,
    );
  },
  register(r: Router, app: App) {
    r.get('/api/households/:hid/search', (ctx: Ctx) => {
      const c = ctx.rc();
      const q = ctx.query.q;
      if (typeof q !== 'string' || q.trim() === '') throw validation('q is required');
      if (q.length > 1000) throw validation('q too long');
      const limit = parseIntParam(ctx.query.limit, 'limit', 1, 200, 50);
      const f = compileSearch(c, q);
      const vis = txnVisibilitySql(c);
      const where = `hid = ? AND type = 'transaction' AND deleted = 0 AND ${f.sql}${vis.sql}`;
      const wargs = [c.hid, ...f.args, ...vis.args];
      let sql = `SELECT ord, k_date, data FROM ent INDEXED BY ent_txn_search WHERE ${where}`;
      const args = [...wargs];
      if (ctx.query.cursor !== undefined) {
        const cur = decodeCursor(app, ctx.query.cursor);
        sql += ' AND (k_date < ? OR (k_date = ? AND ord < ?))';
        args.push(cur.d, cur.d, cur.o);
      }
      sql += ' ORDER BY k_date DESC, ord DESC LIMIT ?';
      args.push(limit + 1);
      const rows = app.db.prepare(sql).all(...args) as Array<{ ord: number; k_date: string; data: string }>;
      const page = rows.slice(0, limit);
      // a non-full first page already holds every match: skip the counting scan
      const total =
        ctx.query.cursor === undefined && rows.length <= limit
          ? rows.length
          : (app.db.prepare(`SELECT count(*) AS n FROM ent INDEXED BY ent_txn_search WHERE ${where}`).get(...wargs) as { n: number }).n;
      const last = page[page.length - 1];
      return {
        items: page.map((x) => toRest(c, 'transaction', JSON.parse(x.data))),
        total,
        nextCursor: rows.length > limit ? encodeCursor(app, last.k_date, last.ord) : null,
      };
    });
  },
};

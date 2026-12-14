/**
 * RULES.md §4: search query language → AST → SQL over `txi` (+ `tsplit` for category terms); `GET H/search`.
 * Also used by the report query builder (QUERY.md `filter`).
 */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { invalid } from '../lib/errors.js';
import { isInt, isValidDate, isValidMonth, lastDayOfMonth, parseMoney } from '../lib/validate.js';
import { accountVisible, type Ctx } from '../context.js';
import { listEnt } from '../store.js';
import { decodeCursor, encodeCursor, visibleAccSql } from '../routes/core.js';

type Tok =
  | { k: 'lp' }
  | { k: 'rp' }
  | { k: 'or' }
  | { k: 'not' }
  | { k: 'term'; prefix: string | null; value: string };

export type QNode =
  | { k: 'and' | 'or'; items: QNode[] }
  | { k: 'not'; item: QNode }
  | { k: 'term'; prefix: string | null; value: string };

const PREFIXES = new Set(['payee', 'note', 'tag', 'type', 'account', 'category', 'amount', 'date']);

function syntax(msg: string): never {
  invalid(`query syntax error: ${msg}`);
}

function isSpace(c: string): boolean {
  return c === ' ' || c === '\t' || c === '\n' || c === '\r';
}

export function tokenize(q: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = q.length;
  while (i < n) {
    const c = q[i];
    if (isSpace(c)) {
      i++;
      continue;
    }
    if (c === '(') {
      out.push({ k: 'lp' });
      i++;
      continue;
    }
    if (c === ')') {
      out.push({ k: 'rp' });
      i++;
      continue;
    }
    if (c === '-') {
      const nx = q[i + 1];
      if (nx === undefined || isSpace(nx) || nx === ')') syntax('dangling -');
      out.push({ k: 'not' });
      i++;
      continue;
    }
    // term: raw chars with optional quoted segments
    let text = '';
    let quotedFrom = -1; // index in `text` where the first quoted segment starts
    while (i < n && !isSpace(q[i]) && q[i] !== '(' && q[i] !== ')') {
      if (q[i] === '"') {
        if (quotedFrom < 0) quotedFrom = text.length;
        i++;
        let closed = false;
        while (i < n) {
          const ch = q[i];
          if (ch === '\\' && q[i + 1] === '"') {
            text += '"';
            i += 2;
            continue;
          }
          if (ch === '\\' && q[i + 1] === '\\') {
            text += '\\';
            i += 2;
            continue;
          }
          if (ch === '"') {
            closed = true;
            i++;
            break;
          }
          text += ch;
          i++;
        }
        if (!closed) syntax('unterminated quote');
        continue;
      }
      text += q[i];
      i++;
    }
    if (quotedFrom < 0 && text === 'OR') {
      out.push({ k: 'or' });
      continue;
    }
    const head = quotedFrom < 0 ? text : text.slice(0, quotedFrom);
    const colon = head.indexOf(':');
    if (colon > 0 && /^[A-Za-z]+$/.test(head.slice(0, colon))) {
      const prefix = head.slice(0, colon).toLowerCase();
      if (!PREFIXES.has(prefix)) invalid(`unknown search prefix ${prefix}`);
      out.push({ k: 'term', prefix, value: text.slice(colon + 1) });
    } else {
      out.push({ k: 'term', prefix: null, value: text });
    }
  }
  return out;
}

export function parseQuery(q: string): QNode | null {
  const toks = tokenize(q);
  if (toks.length === 0) return null;
  let p = 0;
  const peek = (): Tok | undefined => toks[p];
  const orExpr = (): QNode => {
    const items = [andExpr()];
    while (peek()?.k === 'or') {
      p++;
      items.push(andExpr());
    }
    return items.length === 1 ? items[0] : { k: 'or', items };
  };
  const andExpr = (): QNode => {
    const items: QNode[] = [];
    for (;;) {
      const t = peek();
      if (!t || t.k === 'or' || t.k === 'rp') break;
      items.push(unary());
    }
    if (items.length === 0) syntax('expected a term');
    return items.length === 1 ? items[0] : { k: 'and', items };
  };
  const unary = (): QNode => {
    const t = toks[p++];
    if (!t) syntax('unexpected end');
    if (t.k === 'not') return { k: 'not', item: unary() };
    if (t.k === 'lp') {
      const e = orExpr();
      if (toks[p]?.k !== 'rp') syntax('missing )');
      p++;
      return e;
    }
    if (t.k === 'term') return { k: 'term', prefix: t.prefix, value: t.value };
    syntax('unexpected token');
  };
  const e = orExpr();
  if (p < toks.length) syntax('unexpected )');
  return e;
}

export interface SqlFrag {
  sql: string;
  params: (string | number)[];
  /** a top-level conjunct restricts `date` (an index range on txi_date applies) */
  dateBounded?: boolean;
}

function amountValue(s: string): number {
  const v = /^\d+(\.\d{1,2})?$/.test(s) ? parseMoney(s, false) : null;
  if (v === null) invalid(`invalid amount ${s}`);
  return v;
}

function dateBound(s: string, end: boolean): string {
  if (isValidDate(s)) return s;
  if (isValidMonth(s)) return end ? lastDayOfMonth(s) : `${s}-01`;
  invalid(`invalid date ${s}`);
}

function termSql(ctx: Ctx, prefix: string | null, raw: string, lookup: () => Lookup): SqlFrag {
  const value = raw;
  if (prefix !== 'amount' && prefix !== 'date' && value.length === 0) invalid('empty search value');
  switch (prefix) {
    case null: {
      const v = value.toLowerCase();
      return { sql: '(instr(t.payee, ?) > 0 OR instr(t.note, ?) > 0)', params: [v, v] };
    }
    case 'payee':
    case 'note':
      return { sql: `instr(t.${prefix}, ?) > 0`, params: [value.toLowerCase()] };
    case 'tag':
      return { sql: 'instr(t.tags, ?) > 0', params: [`|${value.trim().toLowerCase()}|`] };
    case 'type':
      if (value !== 'income' && value !== 'expense' && value !== 'transfer') invalid('type must be income, expense or transfer');
      return { sql: 't.type = ?', params: [value] };
    case 'account': {
      const key = value.trim().toLowerCase();
      const ids = lookup().accounts.get(key);
      if (!ids) invalid(`unknown account ${value}`);
      const ph = ids.map(() => '?').join(',');
      // acc2 is NULL for non-transfers: keep the term two-valued so that NOT works
      return { sql: `(t.acc IN (${ph}) OR (t.acc2 IS NOT NULL AND t.acc2 IN (${ph})))`, params: [...ids, ...ids] };
    }
    case 'category': {
      const ids = lookup().categories.get(value.trim().toLowerCase());
      if (!ids) invalid(`unknown category ${value}`);
      const ph = ids.map(() => '?').join(',');
      return { sql: `EXISTS (SELECT 1 FROM tsplit s WHERE s.hid = t.hid AND s.tx = t.id AND s.cat IN (${ph}))`, params: ids };
    }
    case 'amount': {
      const m = /^(>=|<=|>|<)?(.*)$/.exec(value)!;
      if (m[1]) return { sql: `t.amount ${m[1]} ?`, params: [amountValue(m[2])] };
      const rng = value.indexOf('..');
      if (rng >= 0) {
        const a = amountValue(value.slice(0, rng)), b = amountValue(value.slice(rng + 2));
        return { sql: 't.amount >= ? AND t.amount <= ?', params: [a, b] };
      }
      return { sql: 't.amount = ?', params: [amountValue(value)] };
    }
    case 'date': {
      const rng = value.indexOf('..');
      if (rng < 0) return { sql: 't.date >= ? AND t.date <= ?', params: [dateBound(value, false), dateBound(value, true)] };
      const a = value.slice(0, rng), b = value.slice(rng + 2);
      if (!a && !b) invalid('empty date range');
      const parts: string[] = [];
      const params: string[] = [];
      if (a) {
        if (!isValidDate(a)) invalid(`invalid date ${a}`);
        parts.push('t.date >= ?');
        params.push(a);
      }
      if (b) {
        if (!isValidDate(b)) invalid(`invalid date ${b}`);
        parts.push('t.date <= ?');
        params.push(b);
      }
      return { sql: parts.join(' AND '), params };
    }
  }
  invalid(`unknown search prefix ${prefix}`);
}

interface Lookup {
  accounts: Map<string, string[]>;
  categories: Map<string, string[]>;
}

function buildLookup(ctx: Ctx): Lookup {
  const accounts = new Map<string, string[]>();
  for (const a of listEnt(ctx.hid, 'account')) {
    if (!accountVisible(ctx, a.id)) continue;
    const k = String(a.name).trim().toLowerCase();
    accounts.set(k, [...(accounts.get(k) ?? []), a.id]);
  }
  const categories = new Map<string, string[]>();
  for (const c of listEnt(ctx.hid, 'category')) {
    const k = String(c.name).trim().toLowerCase();
    categories.set(k, [...(categories.get(k) ?? []), c.id]);
  }
  return { accounts, categories };
}

/** Compile a search query into a SQL boolean expression over alias `t` (txi). null = no filter. */
export function compileQuery(ctx: Ctx, q: string): SqlFrag | null {
  const ast = parseQuery(q);
  if (!ast) return null;
  let lk: Lookup | null = null;
  const lookup = (): Lookup => (lk ??= buildLookup(ctx));
  const gen = (n: QNode): SqlFrag => {
    if (n.k === 'term') {
      const f = termSql(ctx, n.prefix, n.value, lookup);
      return { sql: `(${f.sql})`, params: f.params };
    }
    if (n.k === 'not') {
      const f = gen(n.item);
      return { sql: `(NOT ${f.sql})`, params: f.params };
    }
    const parts = n.items.map(gen);
    return { sql: `(${parts.map((x) => x.sql).join(n.k === 'and' ? ' AND ' : ' OR ')})`, params: parts.flatMap((x) => x.params) };
  };
  const top = ast.k === 'and' ? ast.items : [ast];
  return { ...gen(ast), dateBounded: top.some((n) => n.k === 'term' && n.prefix === 'date') };
}

/**
 * Planner hint for full-filter scans: when this household holds most of `txi`, a sequential table scan is far
 * cheaper than walking an index with a random row lookup per transaction.
 */
const SPARSE_MAX = 20000;

function scanHint(ctx: Ctx): string {
  const d = db();
  const maxRow = d.get<{ m: number | null }>('SELECT MAX(rowid) AS m FROM txi')?.m ?? 0;
  if (maxRow < 20000) return '';
  const mine = d.get<{ n: number }>('SELECT COUNT(*) AS n FROM txi WHERE hid = ?', ctx.hid)!.n;
  return mine * 2 >= maxRow ? ' NOT INDEXED' : '';
}

export function register(): void {
  const H = '/api/households/:hid';
  route('GET', `${H}/search`, (r) => {
    const ctx = r.ctx;
    const q = r.query.get('q') ?? '';
    let limit = 50;
    const ls = r.query.get('limit');
    if (ls !== null) {
      if (!/^\d+$/.test(ls) || Number(ls) < 1 || Number(ls) > 200) invalid('limit must be 1..200');
      limit = Number(ls);
    }
    const filter = compileQuery(ctx, q);
    const where: string[] = ['t.hid = ?'];
    const params: (string | number)[] = [ctx.hid];
    if (filter) {
      where.push(filter.sql);
      params.push(...filter.params);
    }
    const vis = visibleAccSql(ctx);
    const base = `${where.join(' AND ')}${vis.sql}`;
    const baseParams = [...params, ...vis.params];
    let curSql = '';
    const curParams: (string | number)[] = [];
    const cursor = r.query.get('cursor');
    if (cursor !== null) {
      const c = decodeCursor(cursor);
      if (c.k !== 'search' || typeof c.d !== 'string' || !isInt(c.o)) invalid('invalid cursor');
      curSql = ' AND (t.date < ? OR (t.date = ? AND t.ord < ?))';
      curParams.push(c.d, c.d, c.o);
    }
    return db().read(() => {
      const d = db();
      let total: number;
      let rows: { data: string; date: string; ord: number }[] = [];
      let sparse: { id: string; date: string; ord: number }[] | null = null;
      if (filter) {
        // Selective filters: one scan collects every match (sequential table scan when the household dominates
        // txi, or the date index range), then sort/page in memory. Dense results abort early and fall back to
        // COUNT + a walk of the (date, ord) index that stops after one page.
        const hint = filter.dateBounded ? '' : scanHint(ctx);
        sparse = [];
        for (const m of d.iter<{ id: string; date: string; ord: number }>(`SELECT t.id AS id, t.date AS date, t.ord AS ord FROM txi t${hint} WHERE ${base}`, ...baseParams)) {
          sparse.push(m);
          if (sparse.length > SPARSE_MAX) {
            sparse = null;
            break;
          }
        }
        total = sparse ? sparse.length : d.get<{ c: number }>(`SELECT COUNT(*) AS c FROM txi t${hint} WHERE ${base}`, ...baseParams)!.c;
      } else {
        total = d.get<{ c: number }>(`SELECT COUNT(*) AS c FROM txi t WHERE ${base}`, ...baseParams)!.c;
      }
      if (sparse) {
        const cd = curParams.length ? (curParams[0] as string) : null, co = curParams.length ? (curParams[2] as number) : 0;
        const page = sparse
          .filter((m) => cd === null || m.date < cd || (m.date === cd && m.ord < co))
          .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.ord - a.ord))
          .slice(0, limit + 1);
        const get = d.stmt("SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND id = ?");
        rows = page.map((m) => ({ data: (get.get(ctx.hid, m.id) as { data: string }).data, date: m.date, ord: m.ord }));
      } else if (total > 0) {
        rows = d.all(
          `SELECT e.data AS data, p.date AS date, p.ord AS ord FROM (
             SELECT t.id AS id, t.date AS date, t.ord AS ord FROM txi t WHERE ${base}${curSql} ORDER BY t.date DESC, t.ord DESC LIMIT ?) p
           JOIN ent e ON e.hid = ? AND e.type = 'transaction' AND e.id = p.id ORDER BY p.date DESC, p.ord DESC`,
          ...baseParams, ...curParams, limit + 1, ctx.hid,
        );
      }
      let nextCursor: string | null = null;
      if (rows.length > limit) {
        rows.length = limit;
        const last = rows[rows.length - 1];
        nextCursor = encodeCursor({ k: 'search', d: last.date, o: last.ord });
      }
      return ok({ items: rows.map((x) => JSON.parse(x.data)), total, nextCursor });
    });
  });
}

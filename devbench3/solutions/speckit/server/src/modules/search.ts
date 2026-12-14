import { route } from '../core/http.js';
import { all, get } from '../core/db.js';
import { validation } from '../core/errors.js';
import { isDate, isMonth, lastDayOfMonth } from '../core/dates.js';
import { parseMoney } from '../core/money.js';
import { mac } from '../core/auth.js';
import type { Ctx } from '../core/ctx.js';
import { listLive } from '../store/store.js';
import { isVisible } from '../domain/ops.js';
import { hctx } from './households.js';
import { visibilitySql } from './entities-rest.js';

type Tok = { t: 'word' | 'phrase' | 'lp' | 'rp' | 'not' | 'or'; v: string; prefix?: string };

function tokenize(q: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = q.length;
  const readQuoted = (): string => {
    // q[i] === '"'
    i++;
    let s = '';
    for (;;) {
      if (i >= n) validation('unterminated quote');
      const c = q[i];
      if (c === '\\' && q[i + 1] === '"') {
        s += '"';
        i += 2;
        continue;
      }
      if (c === '\\' && q[i + 1] === '\\') {
        s += '\\';
        i += 2;
        continue;
      }
      if (c === '"') {
        i++;
        break;
      }
      s += c;
      i++;
    }
    return s;
  };
  while (i < n) {
    const c = q[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '(') {
      out.push({ t: 'lp', v: c });
      i++;
      continue;
    }
    if (c === ')') {
      out.push({ t: 'rp', v: c });
      i++;
      continue;
    }
    if (c === '-' && i + 1 < n && !/[\s)]/.test(q[i + 1])) {
      out.push({ t: 'not', v: '-' });
      i++;
      continue;
    }
    if (c === '"') {
      out.push({ t: 'phrase', v: readQuoted() });
      continue;
    }
    let w = '';
    while (i < n && !/[\s()"]/.test(q[i])) w += q[i++];
    if (i < n && q[i] === '"' && w.endsWith(':')) {
      const v = readQuoted();
      out.push({ t: 'word', v, prefix: w.slice(0, -1).toLowerCase() });
      continue;
    }
    if (w === 'OR') {
      out.push({ t: 'or', v: w });
      continue;
    }
    const idx = w.indexOf(':');
    if (idx > 0) out.push({ t: 'word', v: w.slice(idx + 1), prefix: w.slice(0, idx).toLowerCase() });
    else out.push({ t: 'word', v: w });
  }
  return out;
}

export interface Compiled {
  sql: string;
  params: any[];
}

function likeEsc(s: string): string {
  return '%' + s.toLowerCase().replace(/[\\%_]/g, (m) => '\\' + m) + '%';
}

class QParser {
  i = 0;
  constructor(private toks: Tok[], private ctx: Ctx) {}
  parse(): Compiled {
    if (this.toks.length === 0) return { sql: '1', params: [] };
    const r = this.orExpr();
    if (this.i < this.toks.length) validation('unexpected token');
    return r;
  }
  orExpr(): Compiled {
    const parts = [this.andExpr()];
    while (this.toks[this.i]?.t === 'or') {
      this.i++;
      parts.push(this.andExpr());
    }
    if (parts.length === 1) return parts[0];
    return { sql: '(' + parts.map((p) => p.sql).join(' OR ') + ')', params: parts.flatMap((p) => p.params) };
  }
  andExpr(): Compiled {
    const parts: Compiled[] = [];
    while (this.i < this.toks.length) {
      const t = this.toks[this.i];
      if (t.t === 'or' || t.t === 'rp') break;
      parts.push(this.unary());
    }
    if (!parts.length) validation('empty expression');
    if (parts.length === 1) return parts[0];
    return { sql: '(' + parts.map((p) => p.sql).join(' AND ') + ')', params: parts.flatMap((p) => p.params) };
  }
  unary(): Compiled {
    const t = this.toks[this.i];
    if (t.t === 'not') {
      this.i++;
      if (this.i >= this.toks.length) validation('dangling -');
      const r = this.unary();
      return { sql: `(NOT ${r.sql})`, params: r.params };
    }
    if (t.t === 'lp') {
      this.i++;
      const r = this.orExpr();
      if (this.toks[this.i]?.t !== 'rp') validation('missing )');
      this.i++;
      return { sql: `(${r.sql})`, params: r.params };
    }
    if (t.t === 'rp' || t.t === 'or') validation('unexpected token');
    this.i++;
    return this.term(t);
  }
  term(t: Tok): Compiled {
    if (t.t === 'phrase' || (t.t === 'word' && t.prefix === undefined)) {
      const l = likeEsc(t.v);
      return { sql: "(payee LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\')", params: [l, l] };
    }
    const v = t.v;
    switch (t.prefix) {
      case 'payee':
      case 'note':
        return { sql: `(${t.prefix} LIKE ? ESCAPE '\\')`, params: [likeEsc(v)] };
      case 'tag': {
        const tag = v.trim().toLowerCase();
        if (!tag) validation('empty tag');
        return { sql: '(tags LIKE ?)', params: [`%,${tag},%`] };
      }
      case 'type':
        if (!['income', 'expense', 'transfer'].includes(v)) validation('invalid type');
        return { sql: '(type = ?)', params: [v] };
      case 'account': {
        const name = v.trim().toLowerCase();
        const acc = listLive(this.ctx.hid, 'account').find((a) => a.name.trim().toLowerCase() === name && isVisible(this.ctx, 'account', a));
        if (!acc) validation('unknown account');
        return { sql: '(account_id = ? OR to_account_id = ?)', params: [acc.id, acc.id] };
      }
      case 'category': {
        const name = v.trim().toLowerCase();
        const cats = listLive(this.ctx.hid, 'category').filter((c) => c.name.trim().toLowerCase() === name);
        if (!cats.length) validation('unknown category');
        return { sql: '(' + cats.map(() => 'cats LIKE ?').join(' OR ') + ')', params: cats.map((c) => `%,${c.id},%`) };
      }
      case 'amount': {
        const money = (s: string): number => {
          const m = parseMoney(s);
          if (m === null || m < 0) validation('invalid amount');
          return m;
        };
        let m: RegExpExecArray | null;
        if ((m = /^(>=|<=|>|<)(.+)$/.exec(v))) return { sql: `(amount ${m[1]} ?)`, params: [money(m[2])] };
        if ((m = /^([^.]+(?:\.\d+)?)\.\.(.+)$/.exec(v))) return { sql: '(amount >= ? AND amount <= ?)', params: [money(m[1]), money(m[2])] };
        return { sql: '(amount = ?)', params: [money(v)] };
      }
      case 'date': {
        if (v.includes('..')) {
          const [a, b] = v.split('..');
          if (v.split('..').length !== 2 || (a && !isDate(a)) || (b && !isDate(b)) || (!a && !b)) validation('invalid date range');
          const conds: string[] = [];
          const ps: any[] = [];
          if (a) {
            conds.push('date >= ?');
            ps.push(a);
          }
          if (b) {
            conds.push('date <= ?');
            ps.push(b);
          }
          return { sql: '(' + conds.join(' AND ') + ')', params: ps };
        }
        if (isDate(v)) return { sql: '(date = ?)', params: [v] };
        if (isMonth(v)) return { sql: '(date >= ? AND date <= ?)', params: [`${v}-01`, lastDayOfMonth(v)] };
        validation('invalid date');
      }
    }
    validation(`unknown prefix ${t.prefix}`);
  }
}

export function compileSearch(ctx: Ctx, q: string): Compiled {
  return new QParser(tokenize(q), ctx).parse();
}

function encode(d: string, o: number): string {
  const p = `${d}|${o}`;
  return Buffer.from(`s|${p}|${mac('s' + p)}`).toString('base64url');
}
function decode(s: string): { d: string; o: number } {
  const parts = Buffer.from(s, 'base64url').toString('utf8').split('|');
  if (parts.length !== 4 || parts[0] !== 's' || mac(`s${parts[1]}|${parts[2]}`) !== parts[3] || !/^\d+$/.test(parts[2])) validation('invalid cursor');
  return { d: parts[1], o: Number(parts[2]) };
}

route('GET', '/api/households/:hid/search', (req) => {
  const ctx = hctx(req);
  const q = req.query.get('q') ?? '';
  const lim = req.query.get('limit');
  let limit = 50;
  if (lim !== null) {
    if (!/^\d+$/.test(lim) || Number(lim) < 1 || Number(lim) > 200) validation('limit must be 1-200');
    limit = Number(lim);
  }
  const c = compileSearch(ctx, q);
  const params: any[] = [ctx.hid, ...c.params];
  const where = `hid = ? AND deleted = 0 AND ${c.sql}${visibilitySql(ctx, params)}`;
  const total = get<{ c: number }>(`SELECT COUNT(*) c FROM txs WHERE ${where}`, ...params)!.c;
  let w2 = where;
  const p2 = [...params];
  const cur = req.query.get('cursor');
  if (cur) {
    const d = decode(cur);
    w2 += ' AND (date < ? OR (date = ? AND ord < ?))';
    p2.push(d.d, d.d, d.o);
  }
  const rows = all<{ data: string; date: string; ord: number }>(`SELECT data, date, ord FROM txs WHERE ${w2} ORDER BY date DESC, ord DESC LIMIT ?`, ...p2, limit + 1);
  let nextCursor: string | null = null;
  if (rows.length > limit) {
    rows.length = limit;
    nextCursor = encode(rows[limit - 1].date, rows[limit - 1].ord);
  }
  return { items: rows.map((r) => JSON.parse(r.data)), total, nextCursor };
});

import { Ctx, onEntityWrite, defineKind, getEnt, listEnt, countEnt, checkLimit, accountVisible, requireWrite, getRow, out, updateEnt } from './core.js';
import { route, H, hctx } from './http.js';
import { fail, v, isObj, isStr, isInt, isBool, reqStr, reqInt, optBool, isDate, isoWeekday, parseDec, clone, deepEqual, lastDay, isMonth } from './util.js';
import { rulesHook, validateTx, TAG_RE } from './ledger.js';
import { compileRegex, regexTest, RegexError, type Compiled } from './regex.js';
import { restCrud, visibilityWhere, loadTxs } from './api.js';
import { createHmac } from 'node:crypto';

const STR_OPS = ['eq', 'contains', 'startsWith', 'regex'];
const NUM_OPS = ['eq', 'gt', 'gte', 'lt', 'lte'];
const reCache = new Map<string, Compiled>();
export function getRegex(p: string): Compiled {
  let c = reCache.get(p);
  if (!c) {
    try {
      c = compileRegex(p);
    } catch (e) {
      if (e instanceof RegexError) v('invalid regex: ' + e.message);
      throw e;
    }
    if (reCache.size > 1000) reCache.clear();
    reCache.set(p, c);
  }
  return c;
}

function validCondition(ctx: Ctx, c: any): any {
  if (!isObj(c) || !isStr(c.field) || !isStr(c.op)) v('invalid condition');
  switch (c.field) {
    case 'payee':
    case 'note':
      if (!STR_OPS.includes(c.op) || !isStr(c.value) || c.value.length > 100) v('invalid string condition');
      if (c.op === 'regex') getRegex(c.value);
      return { field: c.field, op: c.op, value: c.value };
    case 'amount':
      if (!NUM_OPS.includes(c.op) || !isInt(c.value) || c.value < 0) v('invalid amount condition');
      return { field: c.field, op: c.op, value: c.value };
    case 'type':
      if (c.op !== 'eq' || !['income', 'expense', 'transfer'].includes(c.value)) v('invalid type condition');
      return { field: c.field, op: c.op, value: c.value };
    case 'accountId':
      if (c.op !== 'eq' || !isStr(c.value) || !getEnt(ctx, 'account', c.value)) v('invalid account condition');
      return { field: c.field, op: c.op, value: c.value };
    case 'weekday':
      if (c.op !== 'in' || !Array.isArray(c.value) || !c.value.length || c.value.some((d: unknown) => !isInt(d) || d < 1 || d > 7)) v('invalid weekday condition');
      return { field: c.field, op: c.op, value: c.value };
    default:
      return v('unknown condition field');
  }
}
const normTag = (t: unknown): string => {
  if (!isStr(t)) return v('tag must be a string');
  const s = t.trim().toLowerCase();
  if (!TAG_RE.test(s)) v('invalid tag');
  return s;
};
function validAction(ctx: Ctx, a: any): any {
  if (!isObj(a) || !isStr(a.type)) v('invalid action');
  switch (a.type) {
    case 'setCategory':
      if (!isStr(a.categoryId) || !getEnt(ctx, 'category', a.categoryId)) v('invalid category');
      return { type: a.type, categoryId: a.categoryId };
    case 'splitPercent': {
      if (!Array.isArray(a.parts) || !a.parts.length || a.parts.length > 20) v('invalid parts');
      let sum = 0;
      const parts = a.parts.map((p: any) => {
        if (!isObj(p) || !isStr(p.categoryId) || !getEnt(ctx, 'category', p.categoryId) || !isInt(p.percent) || p.percent <= 0) v('invalid part');
        sum += p.percent;
        return { categoryId: p.categoryId, percent: p.percent };
      });
      if (sum !== 100) v('percents must sum to 100');
      return { type: a.type, parts };
    }
    case 'setPayee':
      if (!isStr(a.value) || a.value.length > 100) v('invalid payee');
      return { type: a.type, value: a.value };
    case 'addTag':
    case 'removeTag':
      return { type: a.type, tag: normTag(a.tag) };
    case 'appendNote':
      if (!isStr(a.text)) v('invalid text');
      return { type: a.type, text: a.text };
    default:
      return v('unknown action type');
  }
}
function validRule(ctx: Ctx, d: any): any {
  if (!isObj(d)) v('body must be an object');
  const name = reqStr(d, 'name', 1, 50);
  const priority = reqInt(d, 'priority', 0, 1000);
  const enabled = optBool(d, 'enabled', true);
  const stop = optBool(d, 'stop', false);
  if (!Array.isArray(d.conditions) || d.conditions.length < 1 || d.conditions.length > 10) v('conditions must have 1..10 items');
  if (!Array.isArray(d.actions) || d.actions.length < 1 || d.actions.length > 10) v('actions must have 1..10 items');
  return { name, priority, enabled, stop, conditions: d.conditions.map((c: any) => validCondition(ctx, c)), actions: d.actions.map((a: any) => validAction(ctx, a)) };
}

defineKind({
  name: 'rule',
  plural: 'rules',
  fields: ['name', 'priority', 'enabled', 'stop', 'conditions', 'actions'],
  create: (ctx, inp) => validRule(ctx, inp),
  update: (ctx, cur, p) => ({ ...cur, ...validRule(ctx, { ...cur, ...p }) }),
  limit(ctx) {
    checkLimit(ctx, 'rules', countEnt(ctx, 'rule'));
  },
  visible: (ctx, d) => d.conditions.every((c: any) => c.field !== 'accountId' || accountVisible(ctx, c.value)),
});

const ordered = (ctx: Ctx, all = false) => listEnt(ctx, 'rule', all).sort((a, b) => a.priority - b.priority);
restCrud('rule', '/rules', { list: (ctx) => ordered(ctx) });

const strField = (s: unknown) => (isStr(s) ? s : '');
function condMatch(c: any, t: any): boolean {
  switch (c.field) {
    case 'payee':
    case 'note': {
      const raw = strField(t[c.field]);
      if (c.op === 'regex') return regexTest(getRegex(c.value), raw);
      const f = raw.trim().toLowerCase();
      const val = c.value.trim().toLowerCase();
      return c.op === 'eq' ? f === val : c.op === 'contains' ? f.includes(val) : f.startsWith(val);
    }
    case 'amount': {
      const a = t.amount;
      if (!isInt(a)) return false;
      return c.op === 'eq' ? a === c.value : c.op === 'gt' ? a > c.value : c.op === 'gte' ? a >= c.value : c.op === 'lt' ? a < c.value : a <= c.value;
    }
    case 'type':
      return t.type === c.value;
    case 'accountId':
      return t.accountId === c.value;
    case 'weekday':
      return isDate(t.date) && c.value.includes(isoWeekday(t.date));
  }
  return false;
}

export function applyRules(ctx: Ctx, tx: any, rules = ordered(ctx, true)): any {
  const t = clone(tx);
  for (const r of rules) {
    if (!r.enabled) continue;
    if (!r.conditions.every((c: any) => condMatch(c, t))) continue;
    for (const a of r.actions) {
      switch (a.type) {
        case 'setCategory': {
          const cat = getEnt({ ...ctx, accounts: null }, 'category', a.categoryId);
          if ((t.type === 'income' || t.type === 'expense') && cat && cat.kind === t.type && isInt(t.amount)) t.splits = [{ categoryId: a.categoryId, amount: t.amount }];
          break;
        }
        case 'splitPercent': {
          if ((t.type !== 'income' && t.type !== 'expense') || !isInt(t.amount)) break;
          const cats = a.parts.map((p: any) => getEnt({ ...ctx, accounts: null }, 'category', p.categoryId));
          if (cats.some((c: any) => !c || c.kind !== t.type)) break;
          const splits = a.parts.map((p: any) => ({ categoryId: p.categoryId, amount: Math.floor((t.amount * p.percent) / 100) }));
          const rem = t.amount - splits.reduce((s: number, x: any) => s + x.amount, 0);
          let best = 0;
          a.parts.forEach((p: any, i: number) => {
            if (p.percent > a.parts[best].percent) best = i;
          });
          splits[best].amount += rem;
          t.splits = splits.filter((s: any) => s.amount > 0);
          break;
        }
        case 'setPayee':
          t.payee = a.value;
          break;
        case 'addTag':
          t.tags = [...new Set([...(t.tags ?? []), a.tag])].sort();
          break;
        case 'removeTag':
          t.tags = (t.tags ?? []).filter((x: string) => x !== a.tag);
          break;
        case 'appendNote':
          t.note = (strField(t.note) + a.text).slice(0, 200);
          break;
      }
    }
    if (r.stop) break;
  }
  return t;
}
const ruleCache = new WeakMap<Ctx, any[]>();
onEntityWrite((ctx, k) => {
  if (k === 'rule') ruleCache.delete(ctx);
});
rulesHook.apply = (ctx, tx) => {
  let rules = ruleCache.get(ctx);
  if (!rules) {
    rules = ordered(ctx, true);
    ruleCache.set(ctx, rules);
  }
  return rules.length ? applyRules(ctx, tx, rules) : tx;
};

route('POST', H + '/rules/apply', (r) => {
  const ctx = hctx(r, 'rules');
  const b = r.body;
  if (!isObj(b) || !isDate(b.from) || !isDate(b.to) || b.from > b.to) v('from/to invalid');
  const dryRun = b.dryRun === undefined ? true : isBool(b.dryRun) ? b.dryRun : v('dryRun must be boolean');
  if (!dryRun) requireWrite(ctx);
  const rules = ordered(ctx, true);
  const where = ['t.hid=?', 't.date>=?', 't.date<=?'];
  const params: any[] = [ctx.hh.id, b.from, b.to];
  visibilityWhere(ctx, where, params);
  const ids = ctx.db.all<{ id: string }>(`SELECT t.id FROM tx t WHERE ${where.join(' AND ')} ORDER BY t.date DESC, t.ord DESC`, ...params).map((x) => x.id);
  const matched: any[] = [];
  for (const id of ids) {
    const cur = getRow(ctx, 'transaction', id)!.data;
    const nt = applyRules(ctx, cur, rules);
    let valid: any;
    try {
      valid = validateTx(ctx, nt);
    } catch {
      continue;
    }
    const patch: any = {};
    for (const f of ['payee', 'note', 'splits', 'tags']) if (!deepEqual(valid[f], cur[f])) patch[f] = valid[f];
    if (!Object.keys(patch).length) continue;
    const before = out(ctx, 'transaction', cur);
    if (dryRun) matched.push({ transactionId: id, before, after: out(ctx, 'transaction', { ...cur, ...patch, version: cur.version }) });
    else matched.push({ transactionId: id, before, after: out(ctx, 'transaction', updateEnt(ctx, 'transaction', cur, patch)) });
  }
  return { matched };
});

route('GET', H + '/tags', (r) => {
  const ctx = hctx(r);
  const where = ['t.hid=?'];
  const params: any[] = [ctx.hh.id];
  visibilityWhere(ctx, where, params);
  return ctx.db
    .all<{ tag: string; c: number }>(`SELECT g.tag, COUNT(*) c FROM txtag g JOIN tx t ON t.hid=g.hid AND t.id=g.tx_id WHERE ${where.join(' AND ')} GROUP BY g.tag ORDER BY c DESC, g.tag`, ...params)
    .map((x) => ({ tag: x.tag, count: x.c }));
});

// ---------------- search language ----------------
type Tok = { k: 'lp' | 'rp' | 'or' | 'not' | 'term'; v?: string; quoted?: boolean };
function lex(q: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const readQuoted = (): string => {
    let s = '';
    i++;
    for (;;) {
      if (i >= q.length) v('unterminated quote');
      const c = q[i];
      if (c === '\\' && (q[i + 1] === '"' || q[i + 1] === '\\')) {
        s += q[i + 1];
        i += 2;
        continue;
      }
      if (c === '"') {
        i++;
        return s;
      }
      s += c;
      i++;
    }
  };
  while (i < q.length) {
    const c = q[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(') { toks.push({ k: 'lp' }); i++; continue; }
    if (c === ')') { toks.push({ k: 'rp' }); i++; continue; }
    if (c === '-' && i + 1 < q.length && !/\s/.test(q[i + 1]) && (toks.length === 0 || toks[toks.length - 1].k !== 'term' || /\s|\(/.test(q[i - 1] ?? ' '))) {
      toks.push({ k: 'not' });
      i++;
      continue;
    }
    if (c === '"') {
      toks.push({ k: 'term', v: readQuoted(), quoted: true });
      continue;
    }
    let s = '';
    while (i < q.length && !/[\s()]/.test(q[i])) {
      if (q[i] === '"' && s.endsWith(':')) {
        s += '\u0000' + readQuoted();
        break;
      }
      s += q[i++];
    }
    if (s === 'OR') toks.push({ k: 'or' });
    else toks.push({ k: 'term', v: s });
  }
  return toks;
}

export interface Sql {
  sql: string;
  params: any[];
}
export function compileSearch(ctx: Ctx, q: string): Sql | null {
  const toks = lex(q);
  if (!toks.length) return null;
  let i = 0;
  const all = (alias: string) => accountByName(ctx, alias);
  void all;
  const parseOr = (): Sql => {
    const parts = [parseAnd()];
    while (toks[i]?.k === 'or') {
      i++;
      parts.push(parseAnd());
    }
    return parts.length === 1 ? parts[0] : { sql: '(' + parts.map((p) => p.sql).join(' OR ') + ')', params: parts.flatMap((p) => p.params) };
  };
  const parseAnd = (): Sql => {
    const parts: Sql[] = [];
    while (i < toks.length && toks[i].k !== 'or' && toks[i].k !== 'rp') parts.push(parseUnary());
    if (!parts.length) v('empty expression');
    return parts.length === 1 ? parts[0] : { sql: '(' + parts.map((p) => p.sql).join(' AND ') + ')', params: parts.flatMap((p) => p.params) };
  };
  const parseUnary = (): Sql => {
    const t = toks[i++];
    if (t.k === 'not') {
      if (i >= toks.length || toks[i].k === 'or' || toks[i].k === 'rp') v('dangling -');
      const x = parseUnary();
      return { sql: `(NOT ${x.sql})`, params: x.params };
    }
    if (t.k === 'lp') {
      const x = parseOr();
      if (toks[i++]?.k !== 'rp') v('missing )');
      return x;
    }
    if (t.k === 'term') return term(ctx, t);
    return v('unexpected token');
  };
  const res = parseOr();
  if (i < toks.length) v('unexpected token');
  return res;
}

function accountByName(ctx: Ctx, name: string): any {
  const a = listEnt(ctx, 'account').find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!a) v(`unknown account ${name}`);
  return a;
}
const like = (col: string, s: string): Sql => ({ sql: `instr(${col}, ?) > 0`, params: [s.toLowerCase()] });
function money(s: string): number {
  const x = parseDec(s, 2);
  if (x === null) v('invalid amount');
  return Number(x);
}
function dateRange(s: string): [string | null, string | null] {
  if (isDate(s)) return [s, s];
  if (isMonth(s)) return [s + '-01', lastDay(s)];
  const m = /^([^.]*)\.\.([^.]*)$/.exec(s);
  if (!m || (!m[1] && !m[2]) || (m[1] && !isDate(m[1])) || (m[2] && !isDate(m[2]))) v('invalid date');
  return [m![1] || null, m![2] || null];
}
function term(ctx: Ctx, t: Tok): Sql {
  const raw = t.v!;
  if (t.quoted) return { sql: `(instr(t.payee, ?) > 0 OR instr(t.note, ?) > 0)`, params: [raw.toLowerCase(), raw.toLowerCase()] };
  const ci = raw.indexOf(':');
  if (ci <= 0) return { sql: `(instr(t.payee, ?) > 0 OR instr(t.note, ?) > 0)`, params: [raw.toLowerCase(), raw.toLowerCase()] };
  const prefix = raw.slice(0, ci);
  const val = raw.slice(ci + 1).replace(/^\u0000/, '');
  if (val === '') v('empty value');
  switch (prefix) {
    case 'payee':
      return like('t.payee', val);
    case 'note':
      return like('t.note', val);
    case 'tag':
      return { sql: 'EXISTS (SELECT 1 FROM txtag g WHERE g.hid=t.hid AND g.tx_id=t.id AND g.tag=?)', params: [val.toLowerCase()] };
    case 'type':
      if (!['income', 'expense', 'transfer'].includes(val)) v('invalid type');
      return { sql: 't.type=?', params: [val] };
    case 'account': {
      const a = accountByName(ctx, val);
      return { sql: '(t.account_id=? OR t.to_account_id=?)', params: [a.id, a.id] };
    }
    case 'category': {
      const cats = listEnt(ctx, 'category').filter((c) => c.name.toLowerCase() === val.toLowerCase());
      if (!cats.length) v(`unknown category ${val}`);
      return { sql: `EXISTS (SELECT 1 FROM txsplit s WHERE s.hid=t.hid AND s.tx_id=t.id AND s.category_id IN (${cats.map(() => '?').join(',')}))`, params: cats.map((c) => c.id) };
    }
    case 'amount': {
      const m = /^(>=|<=|>|<)?(.+)$/.exec(val)!;
      if (!m[1] && val.includes('..')) {
        const [a, b] = val.split('..');
        return { sql: 't.amount>=? AND t.amount<=?', params: [money(a), money(b)] };
      }
      const op = m[1] ?? '=';
      return { sql: `t.amount${op}?`, params: [money(m[2])] };
    }
    case 'date': {
      const [a, b] = dateRange(val);
      const parts: string[] = [];
      const ps: any[] = [];
      if (a) { parts.push('t.date>=?'); ps.push(a); }
      if (b) { parts.push('t.date<=?'); ps.push(b); }
      return { sql: '(' + parts.join(' AND ') + ')', params: ps };
    }
    default:
      return v(`unknown prefix ${prefix}`);
  }
}

const searchSecret = 'search-cursor';
route('GET', H + '/search', (r) => {
  const ctx = hctx(r);
  const q = r.query.q ?? '';
  const limit = r.query.limit === undefined ? 50 : Number(r.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) v('limit must be 1..200');
  let offset = 0;
  if (r.query.cursor) {
    const [p, s] = r.query.cursor.split('.');
    if (!s || createHmac('sha256', r.app.secret + searchSecret).update(p).digest('base64url') !== s) v('invalid cursor');
    offset = Number(Buffer.from(p, 'base64url').toString());
    if (!Number.isInteger(offset) || offset < 0) v('invalid cursor');
  }
  const where = ['t.hid=?'];
  const params: any[] = [ctx.hh.id];
  const c = compileSearch(ctx, q);
  if (c) {
    where.push(c.sql);
    params.push(...c.params);
  }
  visibilityWhere(ctx, where, params);
  const w = where.join(' AND ');
  const total = ctx.db.get<{ c: number }>(`SELECT COUNT(*) c FROM tx t WHERE ${w}`, ...params)!.c;
  const ids = ctx.db.all<{ id: string }>(`SELECT t.id FROM tx t WHERE ${w} ORDER BY t.date DESC, t.ord DESC LIMIT ? OFFSET ?`, ...params, limit, offset).map((x) => x.id);
  let nextCursor: string | null = null;
  if (offset + ids.length < total) {
    const p = Buffer.from(String(offset + ids.length)).toString('base64url');
    nextCursor = p + '.' + createHmac('sha256', r.app.secret + searchSecret).update(p).digest('base64url');
  }
  return { items: loadTxs(ctx, ids), total, nextCursor };
});

export { fail };

/**
 * RULES §4 search language → SQL WHERE fragment over `ent` rows of type 'transaction' (alias-free column names).
 * Parsing lives in lib/searchQuery.ts; this file resolves names and compiles to SQL exactly
 * (k_text = lower(payee + '\n' + note); tags/splits via json_each with instr() prefilters).
 */
import type { ReadCtx } from '../../core/registry.js';
import { listVisible } from '../../core/store.js';
import { validation } from '../../errors.js';
import { LibError } from '../../lib/libError.js';
import { parseSearchQuery, referencedNames, type QueryNode, type SearchTerm } from '../../lib/searchQuery.js';

export interface CompiledFilter {
  sql: string;
  args: Array<string | number>;
}

export function parseQuery(q: string): QueryNode {
  try {
    return parseSearchQuery(q);
  } catch (e) {
    if (e instanceof LibError) throw validation(e.message);
    throw e;
  }
}

function nameIndex(rows: Array<{ id: string; name: string }>): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const r of rows) {
    const k = String(r.name).toLowerCase();
    const a = m.get(k);
    if (a) a.push(r.id);
    else m.set(k, [r.id]);
  }
  return m;
}

/** payee length via a rowid subquery so the outer scan can stay on the covering index (no `data` column). */
const PAYEE_LEN = `length((SELECT json_extract(x.data, '$.payee') FROM ent x WHERE x.ord = ent.ord))`;
/** lowered payee: when k_text has exactly one '\n' it splits payee/note unambiguously; else fall back to JSON length. */
const NL_COUNT = `(length(k_text) - length(replace(k_text, char(10), '')))`;
const PAYEE_PART = `(CASE WHEN ${NL_COUNT} = 1 THEN substr(k_text, 1, instr(k_text, char(10)) - 1) ELSE substr(k_text, 1, ${PAYEE_LEN}) END)`;
const NOTE_PART = `(CASE WHEN ${NL_COUNT} = 1 THEN substr(k_text, instr(k_text, char(10)) + 1) ELSE substr(k_text, ${PAYEE_LEN} + 2) END)`;
function termSql(hid: string, t: SearchTerm, accounts: Map<string, string[]>, cats: Map<string, string[]>, args: Array<string | number>): string {
  switch (t.kind) {
    case 'text':
      if (t.value.includes('\n')) {
        args.push(t.value, t.value);
        return `(instr(${PAYEE_PART}, ?) > 0 OR instr(${NOTE_PART}, ?) > 0)`;
      }
      args.push(t.value);
      return `instr(k_text, ?) > 0`;
    case 'payee':
      args.push(t.value, t.value);
      return `(instr(k_text, ?) > 0 AND instr(${PAYEE_PART}, ?) > 0)`;
    case 'note':
      args.push(t.value, t.value);
      return `(instr(k_text, ?) > 0 AND instr(${NOTE_PART}, ?) > 0)`;
    case 'tag':
      args.push(hid, t.value);
      return `ord IN (SELECT tord FROM qtag WHERE hid = ? AND tag = ?)`;
    case 'type':
      args.push(t.value);
      return `k_kind = ?`;
    case 'account': {
      const ids = accounts.get(t.name.toLowerCase()) ?? [];
      const ph = ids.map(() => '?').join(',');
      args.push(...ids, ...ids);
      return `(k_acc IN (${ph}) OR k_acc2 IN (${ph}))`;
    }
    case 'category': {
      const ids = cats.get(t.name.toLowerCase()) ?? [];
      args.push(hid, ...ids);
      return `ord IN (SELECT tord FROM qpost WHERE hid = ? AND cat IN (${ids.map(() => '?').join(',')}))`;
    }
    case 'amount':
      switch (t.op) {
        case 'eq': args.push(t.value); return 'k_amount = ?';
        case 'gt': args.push(t.value); return 'k_amount > ?';
        case 'gte': args.push(t.value); return 'k_amount >= ?';
        case 'lt': args.push(t.value); return 'k_amount < ?';
        case 'lte': args.push(t.value); return 'k_amount <= ?';
        case 'range': args.push(t.value, t.to); return '(k_amount >= ? AND k_amount <= ?)';
      }
      break;
    case 'date': {
      const parts: string[] = [];
      if (t.from !== null) {
        parts.push('k_date >= ?');
        args.push(t.from);
      }
      if (t.to !== null) {
        parts.push('k_date <= ?');
        args.push(t.to);
      }
      return parts.length ? `(${parts.join(' AND ')})` : '1';
    }
  }
  /* c8 ignore next */
  return '1';
}

function nodeSql(hid: string, n: QueryNode, a: Map<string, string[]>, c: Map<string, string[]>, args: Array<string | number>): string {
  switch (n.type) {
    case 'and':
      return `(${n.items.map((x) => nodeSql(hid, x, a, c, args)).join(' AND ')})`;
    case 'or':
      return `(${n.items.map((x) => nodeSql(hid, x, a, c, args)).join(' OR ')})`;
    case 'not':
      return `(NOT ${nodeSql(hid, n.item, a, c, args)})`;
    case 'term':
      return termSql(hid, n.term, a, c, args);
  }
}

/** Parses + resolves names (VALIDATION if an account/category name does not exist for the reader) + compiles. */
export function compileSearch(c: ReadCtx, q: string): CompiledFilter {
  const ast = parseQuery(q);
  const refs = referencedNames(ast);
  const accounts = nameIndex(refs.accounts.length ? listVisible(c, 'account') : []);
  const cats = nameIndex(refs.categories.length ? listVisible(c, 'category') : []);
  for (const n of refs.accounts) if (!accounts.has(n.toLowerCase())) throw validation(`unknown account ${n}`);
  for (const n of refs.categories) if (!cats.has(n.toLowerCase())) throw validation(`unknown category ${n}`);
  const args: Array<string | number> = [];
  const sql = nodeSql(c.hid, ast, accounts, cats, args);
  return { sql, args };
}

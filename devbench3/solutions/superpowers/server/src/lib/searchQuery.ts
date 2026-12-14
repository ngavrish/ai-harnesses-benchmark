/**
 * Search query language (docs/RULES.md §4): terms separated by spaces (AND), `OR` (lower precedence),
 * `-` prefix (NOT), parentheses, double-quoted values with `\"` escapes.
 */
import { LibError } from './libError.js';

export type TxType = 'income' | 'expense' | 'transfer';

export type SearchTerm =
  | { kind: 'text'; value: string } // lowercased substring of payee or note
  | { kind: 'payee'; value: string }
  | { kind: 'note'; value: string }
  | { kind: 'tag'; value: string } // lowercased
  | { kind: 'type'; value: TxType }
  | { kind: 'account'; name: string } // as typed; compare case-insensitively
  | { kind: 'category'; name: string }
  | { kind: 'amount'; op: 'eq' | 'gt' | 'gte' | 'lt' | 'lte'; value: number }
  | { kind: 'amount'; op: 'range'; value: number; to: number } // inclusive, cents
  | { kind: 'date'; from: string | null; to: string | null }; // inclusive YYYY-MM-DD bounds

export type QueryNode =
  | { type: 'and'; items: QueryNode[] }
  | { type: 'or'; items: QueryNode[] }
  | { type: 'not'; item: QueryNode }
  | { type: 'term'; term: SearchTerm };

export class QuerySyntaxError extends LibError {
  constructor(message: string) {
    super('VALIDATION', message);
    this.name = 'QuerySyntaxError';
  }
}

type Token =
  | { t: 'lp' }
  | { t: 'rp' }
  | { t: 'or' }
  | { t: 'not' }
  | { t: 'word'; prefix: string | null; value: string; quoted: boolean };

function readQuoted(q: string, i: number): { value: string; end: number } {
  // q[i] === '"'
  let out = '';
  let j = i + 1;
  for (;;) {
    if (j >= q.length) throw new QuerySyntaxError('unterminated quoted string');
    const c = q[j];
    if (c === '\\' && j + 1 < q.length && (q[j + 1] === '"' || q[j + 1] === '\\')) {
      out += q[j + 1];
      j += 2;
      continue;
    }
    if (c === '"') return { value: out, end: j + 1 };
    out += c;
    j++;
  }
}

const isWs = (c: string) => /\s/.test(c);
const isDelim = (c: string | undefined) => c === undefined || isWs(c) || c === '(' || c === ')';

function tokenize(q: string): Token[] {
  const toks: Token[] = [];
  let i = 0;
  while (i < q.length) {
    const c = q[i];
    if (isWs(c)) {
      i++;
    } else if (c === '(') {
      toks.push({ t: 'lp' });
      i++;
    } else if (c === ')') {
      toks.push({ t: 'rp' });
      i++;
    } else if (c === '-') {
      if (isDelim(q[i + 1]) && q[i + 1] !== '(') throw new QuerySyntaxError('"-" must be followed by a term');
      toks.push({ t: 'not' });
      i++;
    } else if (c === '"') {
      const r = readQuoted(q, i);
      if (!isDelim(q[r.end])) throw new QuerySyntaxError('unexpected character after quoted string');
      toks.push({ t: 'word', prefix: null, value: r.value, quoted: true });
      i = r.end;
    } else {
      let j = i;
      while (!isDelim(q[j]) && q[j] !== '"') j++;
      const raw = q.slice(i, j);
      const colon = raw.indexOf(':');
      if (q[j] === '"') {
        if (colon !== raw.length - 1) throw new QuerySyntaxError('unexpected quote');
        const r = readQuoted(q, j);
        if (!isDelim(q[r.end])) throw new QuerySyntaxError('unexpected character after quoted string');
        toks.push({ t: 'word', prefix: raw.slice(0, -1), value: r.value, quoted: true });
        i = r.end;
      } else {
        if (raw === 'OR') toks.push({ t: 'or' });
        else if (colon >= 0) toks.push({ t: 'word', prefix: raw.slice(0, colon), value: raw.slice(colon + 1), quoted: false });
        else toks.push({ t: 'word', prefix: null, value: raw, quoted: false });
        i = j;
      }
    }
  }
  return toks;
}

const TYPES: readonly string[] = ['income', 'expense', 'transfer'];
const AMOUNT_RE = /^\d+(?:\.\d{1,2})?$/;

function parseCents(s: string): number {
  if (!AMOUNT_RE.test(s)) throw new QuerySyntaxError(`invalid amount "${s}"`);
  const [i, f = ''] = s.split('.');
  const cents = Number(i) * 100 + Number(f.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new QuerySyntaxError(`invalid amount "${s}"`);
  return cents;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function parseDay(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new QuerySyntaxError(`invalid date "${s}"`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) throw new QuerySyntaxError(`invalid date "${s}"`);
  return s;
}

function parseAmountTerm(v: string): SearchTerm {
  const ops: [string, 'gte' | 'lte' | 'gt' | 'lt'][] = [['>=', 'gte'], ['<=', 'lte'], ['>', 'gt'], ['<', 'lt']];
  for (const [p, op] of ops) {
    if (v.startsWith(p)) return { kind: 'amount', op, value: parseCents(v.slice(p.length)) };
  }
  const dd = v.indexOf('..');
  if (dd >= 0) {
    return { kind: 'amount', op: 'range', value: parseCents(v.slice(0, dd)), to: parseCents(v.slice(dd + 2)) };
  }
  return { kind: 'amount', op: 'eq', value: parseCents(v) };
}

function parseDateTerm(v: string): SearchTerm {
  const dd = v.indexOf('..');
  if (dd >= 0) {
    const a = v.slice(0, dd);
    const b = v.slice(dd + 2);
    if (a === '' && b === '') throw new QuerySyntaxError('date range needs at least one side');
    return { kind: 'date', from: a === '' ? null : parseDay(a), to: b === '' ? null : parseDay(b) };
  }
  const mm = /^(\d{4})-(\d{2})$/.exec(v);
  if (mm) {
    const y = Number(mm[1]);
    const mo = Number(mm[2]);
    if (mo < 1 || mo > 12) throw new QuerySyntaxError(`invalid month "${v}"`);
    return { kind: 'date', from: `${v}-01`, to: `${v}-${String(daysInMonth(y, mo)).padStart(2, '0')}` };
  }
  const day = parseDay(v);
  return { kind: 'date', from: day, to: day };
}

function makeTerm(tok: Extract<Token, { t: 'word' }>): SearchTerm {
  const { value } = tok;
  if (value === '') throw new QuerySyntaxError('empty value');
  if (tok.prefix === null) return { kind: 'text', value: value.toLowerCase() };
  const prefix = tok.prefix.toLowerCase();
  switch (prefix) {
    case 'payee':
    case 'note':
      return { kind: prefix, value: value.toLowerCase() };
    case 'tag':
      return { kind: 'tag', value: value.trim().toLowerCase() };
    case 'type': {
      const t = value.toLowerCase();
      if (!TYPES.includes(t)) throw new QuerySyntaxError(`invalid type "${value}"`);
      return { kind: 'type', value: t as TxType };
    }
    case 'account':
      return { kind: 'account', name: value };
    case 'category':
      return { kind: 'category', name: value };
    case 'amount':
      return parseAmountTerm(value);
    case 'date':
      return parseDateTerm(value);
    default:
      throw new QuerySyntaxError(`unknown prefix "${tok.prefix}"`);
  }
}

class Parser {
  private i = 0;
  constructor(private readonly toks: Token[]) {}

  parse(): QueryNode {
    if (this.toks.length === 0) throw new QuerySyntaxError('empty query');
    const n = this.parseOr();
    if (this.i < this.toks.length) throw new QuerySyntaxError('unexpected ")"');
    return n;
  }

  private parseOr(): QueryNode {
    const items = [this.parseAnd()];
    while (this.toks[this.i]?.t === 'or') {
      this.i++;
      items.push(this.parseAnd());
    }
    return items.length === 1 ? items[0] : { type: 'or', items };
  }

  private parseAnd(): QueryNode {
    const items: QueryNode[] = [];
    for (;;) {
      const t = this.toks[this.i];
      if (t === undefined || t.t === 'or' || t.t === 'rp') break;
      items.push(this.parseUnary());
    }
    if (items.length === 0) throw new QuerySyntaxError('expected a term');
    return items.length === 1 ? items[0] : { type: 'and', items };
  }

  private parseUnary(): QueryNode {
    const t = this.toks[this.i++];
    if (t === undefined) throw new QuerySyntaxError('expected a term');
    if (t.t === 'not') return { type: 'not', item: this.parseUnary() };
    if (t.t === 'lp') {
      const inner = this.parseOr();
      if (this.toks[this.i]?.t !== 'rp') throw new QuerySyntaxError('missing ")"');
      this.i++;
      return inner;
    }
    if (t.t === 'word') return { type: 'term', term: makeTerm(t) };
    throw new QuerySyntaxError('expected a term');
  }
}

/** Parse a query string into an AST. Throws QuerySyntaxError (code VALIDATION) on any error. */
export function parseSearchQuery(q: string): QueryNode {
  if (typeof q !== 'string') throw new QuerySyntaxError('query must be a string');
  return new Parser(tokenize(q)).parse();
}

/** Distinct account/category names referenced in the query (as typed, first occurrence order). */
export function referencedNames(ast: QueryNode): { accounts: string[]; categories: string[] } {
  const accounts: string[] = [];
  const categories: string[] = [];
  const walk = (n: QueryNode): void => {
    if (n.type === 'and' || n.type === 'or') n.items.forEach(walk);
    else if (n.type === 'not') walk(n.item);
    else if (n.term.kind === 'account' && !accounts.includes(n.term.name)) accounts.push(n.term.name);
    else if (n.term.kind === 'category' && !categories.includes(n.term.name)) categories.push(n.term.name);
  };
  walk(ast);
  return { accounts, categories };
}

export interface SearchTx {
  type: string;
  date: string;
  amount: number;
  payee?: string | null;
  note?: string | null;
  tags?: readonly string[];
  accountId?: string | null;
  toAccountId?: string | null;
  splits?: readonly { categoryId: string | null }[];
}

/** Maps a name (case-insensitive match is the resolver's job) to the set of matching ids. */
export interface NameResolver {
  account(name: string): ReadonlySet<string>;
  category(name: string): ReadonlySet<string>;
}

function matchTerm(t: SearchTerm, tx: SearchTx, r: NameResolver): boolean {
  switch (t.kind) {
    case 'text':
      return (tx.payee ?? '').toLowerCase().includes(t.value) || (tx.note ?? '').toLowerCase().includes(t.value);
    case 'payee':
      return (tx.payee ?? '').toLowerCase().includes(t.value);
    case 'note':
      return (tx.note ?? '').toLowerCase().includes(t.value);
    case 'tag':
      return (tx.tags ?? []).includes(t.value);
    case 'type':
      return tx.type === t.value;
    case 'account': {
      const ids = r.account(t.name);
      return (tx.accountId != null && ids.has(tx.accountId)) || (tx.toAccountId != null && ids.has(tx.toAccountId));
    }
    case 'category': {
      const ids = r.category(t.name);
      return (tx.splits ?? []).some((s) => s.categoryId != null && ids.has(s.categoryId));
    }
    case 'amount':
      switch (t.op) {
        case 'eq': return tx.amount === t.value;
        case 'gt': return tx.amount > t.value;
        case 'gte': return tx.amount >= t.value;
        case 'lt': return tx.amount < t.value;
        case 'lte': return tx.amount <= t.value;
        case 'range': return tx.amount >= t.value && tx.amount <= t.to;
      }
      break;
    case 'date':
      return (t.from === null || tx.date >= t.from) && (t.to === null || tx.date <= t.to);
  }
  /* c8 ignore next */
  return false;
}

/** Evaluate the AST against an in-memory transaction. */
export function matchTx(ast: QueryNode, tx: SearchTx, resolve: NameResolver): boolean {
  switch (ast.type) {
    case 'and':
      return ast.items.every((n) => matchTx(n, tx, resolve));
    case 'or':
      return ast.items.some((n) => matchTx(n, tx, resolve));
    case 'not':
      return !matchTx(ast.item, tx, resolve);
    case 'term':
      return matchTerm(ast.term, tx, resolve);
  }
}

/** Convenience resolver from plain arrays: names compared case-insensitively. */
export function makeResolver(
  accounts: readonly { id: string; name: string }[],
  categories: readonly { id: string; name: string }[],
): NameResolver {
  const index = (rows: readonly { id: string; name: string }[]) => {
    const m = new Map<string, Set<string>>();
    for (const r of rows) {
      const k = r.name.toLowerCase();
      if (!m.has(k)) m.set(k, new Set());
      m.get(k)!.add(r.id);
    }
    return m;
  };
  const a = index(accounts);
  const c = index(categories);
  const empty: ReadonlySet<string> = new Set();
  return {
    account: (n) => a.get(n.toLowerCase()) ?? empty,
    category: (n) => c.get(n.toLowerCase()) ?? empty,
  };
}

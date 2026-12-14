/**
 * Safe regex subset (docs/RULES.md §3): literals, `.`, classes, \d\w\s\D\W\S, escapes, groups,
 * (?:...), `|`, quantifiers `* + ? {n} {n,} {n,m}` (n <= m <= 100), anchors ^ $.
 * Compiled to a Thompson NFA; matching is a linear-time set simulation.
 * Matching is case-insensitive and unanchored (search) unless ^/$ are used.
 */

export const MAX_PATTERN_LENGTH = 200;
export const MAX_REPEAT = 100;
export const MAX_NFA_STATES = 50000;

type CharPred = (c: string) => boolean;

type Node =
  | { k: 'char'; pred: CharPred }
  | { k: 'bol' }
  | { k: 'eol' }
  | { k: 'empty' }
  | { k: 'cat'; items: Node[] }
  | { k: 'alt'; items: Node[] }
  | { k: 'rep'; node: Node; min: number; max: number }; // max = Infinity for unbounded

class RegexSyntaxError extends Error {}

const isDigit: CharPred = (c) => c >= '0' && c <= '9';
const isWord: CharPred = (c) => /^[A-Za-z0-9_]$/.test(c);
const isSpace: CharPred = (c) => /^\s$/u.test(c);
const isLineTerm: CharPred = (c) => c === '\n' || c === '\r' || c === ' ' || c === ' ';

const CONTROL_ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', f: '\f', v: '\v' };

/** Case-insensitive wrapper: test c, lower(c) and upper(c). */
function ci(p: CharPred): CharPred {
  return (c) => p(c) || p(c.toLowerCase()) || p(c.toUpperCase());
}

function classEscape(ch: string): CharPred | null {
  switch (ch) {
    case 'd': return isDigit;
    case 'D': return (c) => !isDigit(c);
    case 'w': return isWord;
    case 'W': return (c) => !isWord(c);
    case 's': return isSpace;
    case 'S': return (c) => !isSpace(c);
    default: return null;
  }
}

class Parser {
  private pos = 0;
  private readonly chars: string[];

  constructor(pattern: string) {
    this.chars = Array.from(pattern);
  }

  private peek(): string | undefined {
    return this.chars[this.pos];
  }

  private fail(msg: string): never {
    throw new RegexSyntaxError(`${msg} at position ${this.pos}`);
  }

  parse(): Node {
    const node = this.parseAlt();
    if (this.pos < this.chars.length) this.fail(`unmatched ")"`);
    return node;
  }

  private parseAlt(): Node {
    const items = [this.parseCat()];
    while (this.peek() === '|') {
      this.pos++;
      items.push(this.parseCat());
    }
    return items.length === 1 ? items[0] : { k: 'alt', items };
  }

  private parseCat(): Node {
    const items: Node[] = [];
    for (;;) {
      const c = this.peek();
      if (c === undefined || c === '|' || c === ')') break;
      const atom = this.parseAtom();
      items.push(this.parseQuantifiers(atom));
    }
    if (items.length === 0) return { k: 'empty' };
    return items.length === 1 ? items[0] : { k: 'cat', items };
  }

  private isQuantStart(c: string | undefined): boolean {
    return c === '*' || c === '+' || c === '?' || c === '{';
  }

  private parseQuantifiers(atom: Node): Node {
    if (!this.isQuantStart(this.peek())) return atom;
    if (atom.k === 'bol' || atom.k === 'eol') this.fail('nothing to repeat');
    const q = this.parseQuantifier();
    if (this.isQuantStart(this.peek())) this.fail('quantifier after quantifier');
    return { k: 'rep', node: atom, min: q.min, max: q.max };
  }

  private readInt(): number | null {
    let s = '';
    while (this.peek() !== undefined && isDigit(this.peek()!)) s += this.chars[this.pos++];
    if (s === '') return null;
    return s.length > 4 ? 99999 : Number(s);
  }

  private parseQuantifier(): { min: number; max: number } {
    const c = this.chars[this.pos++];
    if (c === '*') return { min: 0, max: Infinity };
    if (c === '+') return { min: 1, max: Infinity };
    if (c === '?') return { min: 0, max: 1 };
    // '{'
    const n = this.readInt();
    if (n === null) this.fail('invalid {} quantifier');
    let m: number = n;
    if (this.peek() === ',') {
      this.pos++;
      const mm = this.readInt();
      m = mm === null ? Infinity : mm;
    }
    if (this.peek() !== '}') this.fail('invalid {} quantifier');
    this.pos++;
    if (n > MAX_REPEAT || (m !== Infinity && m > MAX_REPEAT)) this.fail(`repeat count exceeds ${MAX_REPEAT}`);
    if (m < n) this.fail('repeat counts out of order');
    return { min: n, max: m };
  }

  private parseAtom(): Node {
    const c = this.chars[this.pos];
    switch (c) {
      case '*':
      case '+':
      case '?':
      case '{':
        this.fail('nothing to repeat');
        break;
      case '(':
        return this.parseGroup();
      case '[':
        return this.parseClass();
      case '.':
        this.pos++;
        return { k: 'char', pred: (x) => !isLineTerm(x) };
      case '^':
        this.pos++;
        return { k: 'bol' };
      case '$':
        this.pos++;
        return { k: 'eol' };
      case '\\': {
        this.pos++;
        return { k: 'char', pred: ci(this.parseEscape(false)) };
      }
    }
    this.pos++;
    const lit = c.toLowerCase();
    return { k: 'char', pred: (x) => x.toLowerCase() === lit };
  }

  private parseGroup(): Node {
    this.pos++; // (
    if (this.peek() === '?') {
      this.pos++;
      if (this.peek() !== ':') this.fail('unsupported group');
      this.pos++;
    }
    const inner = this.parseAlt();
    if (this.peek() !== ')') this.fail('unterminated group');
    this.pos++;
    return inner;
  }

  /** After a backslash. Returns predicate (not yet case-folded). */
  private parseEscape(inClass: boolean): CharPred {
    const e = this.chars[this.pos];
    if (e === undefined) this.fail('trailing backslash');
    this.pos++;
    const cls = classEscape(e);
    if (cls) return cls;
    if (e in CONTROL_ESCAPES) {
      const ch = CONTROL_ESCAPES[e];
      return (x) => x === ch;
    }
    if (/^[\p{L}\p{N}_]$/u.test(e)) this.fail(`unsupported escape \\${e}${inClass ? ' in class' : ''}`);
    return (x) => x === e;
  }

  /** Single class member char (literal or escaped literal); returns code point or a predicate for \d etc. */
  private parseClassAtom(): { cp: number } | { pred: CharPred } {
    const c = this.chars[this.pos];
    if (c === '\\') {
      this.pos++;
      const e = this.chars[this.pos];
      if (e !== undefined && classEscape(e)) {
        this.pos++;
        return { pred: classEscape(e)! };
      }
      if (e !== undefined && e in CONTROL_ESCAPES) {
        this.pos++;
        return { cp: CONTROL_ESCAPES[e].codePointAt(0)! };
      }
      if (e === undefined || /^[\p{L}\p{N}_]$/u.test(e)) this.fail(`unsupported escape in class`);
      this.pos++;
      return { cp: e.codePointAt(0)! };
    }
    this.pos++;
    return { cp: c.codePointAt(0)! };
  }

  private parseClass(): Node {
    this.pos++; // [
    let negate = false;
    if (this.peek() === '^') {
      negate = true;
      this.pos++;
    }
    const preds: CharPred[] = [];
    let first = true;
    for (;;) {
      const c = this.peek();
      if (c === undefined) this.fail('unterminated class');
      if (c === ']' && !first) {
        this.pos++;
        break;
      }
      if (c === ']') this.fail('empty class');
      first = false;
      const a = this.parseClassAtom();
      if (this.peek() === '-' && this.chars[this.pos + 1] !== undefined && this.chars[this.pos + 1] !== ']') {
        this.pos++; // -
        const b = this.parseClassAtom();
        if ('pred' in a || 'pred' in b) this.fail('invalid class range');
        if (b.cp < a.cp) this.fail('class range out of order');
        const lo = a.cp;
        const hi = b.cp;
        preds.push((x) => {
          const cp = x.codePointAt(0)!;
          return cp >= lo && cp <= hi;
        });
      } else if ('pred' in a) {
        preds.push(a.pred);
      } else {
        const cp = a.cp;
        preds.push((x) => x.codePointAt(0) === cp);
      }
    }
    const any = ci((x) => preds.some((p) => p(x)));
    return { k: 'char', pred: negate ? (x) => !any(x) : any };
  }
}

// ---------------- NFA ----------------

const enum S {
  Char,
  Split,
  Bol,
  Eol,
  Match,
}

interface State {
  t: S;
  pred?: CharPred;
  out: number;
  out2: number;
}

function sizeOf(n: Node): number {
  switch (n.k) {
    case 'char':
    case 'bol':
    case 'eol':
      return 1;
    case 'empty':
      return 0;
    case 'cat':
      return n.items.reduce((a, x) => a + sizeOf(x), 0);
    case 'alt':
      return n.items.reduce((a, x) => a + sizeOf(x) + 1, 0);
    case 'rep': {
      const s = sizeOf(n.node) + 1;
      return n.max === Infinity ? s * (n.min + 1) : s * n.max;
    }
  }
}

class Builder {
  states: State[] = [];

  add(t: S, out = -1, out2 = -1, pred?: CharPred): number {
    this.states.push({ t, out, out2, pred });
    return this.states.length - 1;
  }

  /** Compile node so that it continues to `next`; returns entry state index. */
  compile(n: Node, next: number): number {
    switch (n.k) {
      case 'char':
        return this.add(S.Char, next, -1, n.pred);
      case 'bol':
        return this.add(S.Bol, next);
      case 'eol':
        return this.add(S.Eol, next);
      case 'empty':
        return next;
      case 'cat': {
        let entry = next;
        for (let i = n.items.length - 1; i >= 0; i--) entry = this.compile(n.items[i], entry);
        return entry;
      }
      case 'alt': {
        let entry = this.compile(n.items[n.items.length - 1], next);
        for (let i = n.items.length - 2; i >= 0; i--) {
          entry = this.add(S.Split, this.compile(n.items[i], next), entry);
        }
        return entry;
      }
      case 'rep': {
        let entry = next;
        if (n.max === Infinity) {
          // star loop: split -> (node -> split) | next
          const split = this.add(S.Split, -1, next);
          this.states[split].out = this.compile(n.node, split);
          entry = split;
        } else {
          // optional copies, nested: (x(x(x)?)?)?
          for (let i = 0; i < n.max - n.min; i++) {
            entry = this.add(S.Split, this.compile(n.node, entry), next);
          }
        }
        for (let i = 0; i < n.min; i++) entry = this.compile(n.node, entry);
        return entry;
      }
    }
  }
}

export type CompiledRegex = { ok: true; test(s: string): boolean } | { ok: false; error: string };

function simulate(states: State[], start: number, input: string): boolean {
  const chars = Array.from(input);
  const len = chars.length;
  const mark = new Int32Array(states.length).fill(-1);
  let gen = 0;
  let cur: number[] = [];
  let nxt: number[] = [];
  const stack: number[] = [];

  /** Add state with epsilon closure at position `pos`. Returns true if Match reached. */
  const addState = (list: number[], s: number, pos: number): boolean => {
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      if (i < 0 || mark[i] === gen) continue;
      mark[i] = gen;
      const st = states[i];
      switch (st.t) {
        case S.Match:
          stack.length = 0;
          return true;
        case S.Split:
          stack.push(st.out2, st.out);
          break;
        case S.Bol:
          if (pos === 0) stack.push(st.out);
          break;
        case S.Eol:
          if (pos === len) stack.push(st.out);
          break;
        case S.Char:
          list.push(i);
          break;
      }
    }
    return false;
  };

  for (let pos = 0; pos <= len; pos++) {
    // cur already contains states from previous step with mark = gen; add start for unanchored search
    if (addState(cur, start, pos)) return true;
    if (pos === len) break;
    gen++;
    nxt.length = 0;
    const c = chars[pos];
    for (const i of cur) {
      const st = states[i];
      if (st.pred!(c) && addState(nxt, st.out, pos + 1)) return true;
    }
    [cur, nxt] = [nxt, cur];
  }
  return false;
}

/** Parse + compile. Never throws. */
export function compileRegex(pattern: string): CompiledRegex {
  if (typeof pattern !== 'string') return { ok: false, error: 'pattern must be a string' };
  if (Array.from(pattern).length > MAX_PATTERN_LENGTH) {
    return { ok: false, error: `pattern too long (max ${MAX_PATTERN_LENGTH})` };
  }
  let ast: Node;
  try {
    ast = new Parser(pattern).parse();
  } catch (e) {
    if (e instanceof RegexSyntaxError) return { ok: false, error: e.message };
    throw e;
  }
  if (sizeOf(ast) + 1 > MAX_NFA_STATES) return { ok: false, error: 'pattern too complex' };
  const b = new Builder();
  const match = b.add(S.Match);
  const start = b.compile(ast, match);
  const states = b.states;
  return { ok: true, test: (s: string) => simulate(states, start, s) };
}

/** null if valid, otherwise the error message. */
export function validateRegex(pattern: string): string | null {
  const r = compileRegex(pattern);
  return r.ok ? null : r.error;
}

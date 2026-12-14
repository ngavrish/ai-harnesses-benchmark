/**
 * Regex subset (RULES.md §3) with a linear-time matcher.
 *
 * Supported: literals, `.`, classes `[...]` / `[^...]`, `\d \w \s \D \W \S`, escapes, groups `(...)` / `(?:...)`,
 * alternation `|`, quantifiers `* + ? {n} {n,} {n,m}` (n <= m <= 100), anchors `^ $`.
 * Matching is case-insensitive and unanchored (search semantics). The pattern is compiled to a Thompson NFA
 * program and simulated Pike-VM style (set of states per input position), so time is O(len(input) * program size)
 * with no backtracking: `(a+)+$` and `(a|aa)*b` are as fast as any other pattern.
 */
import { invalid } from './errors.js';

export const MAX_PATTERN = 200;
const MAX_REPEAT = 100;
/** cap on compiled program size (counted quantifiers are expanded) */
const MAX_PROGRAM = 100000;

type Pred = (c: string) => boolean;

type Node =
  | { k: 'char'; p: Pred }
  | { k: 'cat'; items: Node[] }
  | { k: 'alt'; items: Node[] }
  | { k: 'rep'; n: Node; min: number; max: number | null }
  | { k: 'bol' }
  | { k: 'eol' }
  | { k: 'empty' };

const isDigit: Pred = (c) => c >= '0' && c <= '9';
const isWord: Pred = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || isDigit(c) || c === '_';
const isSpace: Pred = (c) => /\s/.test(c);
const isLineTerm = (c: string): boolean => c === '\n' || c === '\r' || c === ' ' || c === ' ';

function fold(p: Pred): Pred {
  return (c) => p(c) || p(c.toLowerCase()) || p(c.toUpperCase());
}

function bad(msg: string): never {
  invalid(`invalid regex: ${msg}`);
}

class Parser {
  i = 0;
  constructor(readonly s: string) {}

  parse(): Node {
    const n = this.alt();
    if (this.i < this.s.length) bad(`unexpected '${this.s[this.i]}'`);
    return n;
  }

  private alt(): Node {
    const items = [this.cat()];
    while (this.s[this.i] === '|') {
      this.i++;
      items.push(this.cat());
    }
    return items.length === 1 ? items[0] : { k: 'alt', items };
  }

  private cat(): Node {
    const items: Node[] = [];
    while (this.i < this.s.length && this.s[this.i] !== '|' && this.s[this.i] !== ')') {
      items.push(this.quantified());
    }
    if (items.length === 0) return { k: 'empty' };
    return items.length === 1 ? items[0] : { k: 'cat', items };
  }

  private quantified(): Node {
    const atomStart = this.s[this.i];
    if (atomStart === '*' || atomStart === '+' || atomStart === '?') bad('nothing to repeat');
    if (atomStart === '{') bad('nothing to repeat');
    const atom = this.atom();
    const q = this.quant();
    if (!q) return atom;
    if (atom.k === 'bol' || atom.k === 'eol') bad('cannot repeat an anchor');
    if (this.isQuantStart()) bad('quantifier after quantifier');
    return { k: 'rep', n: atom, min: q.min, max: q.max };
  }

  private isQuantStart(): boolean {
    const c = this.s[this.i];
    return c === '*' || c === '+' || c === '?' || c === '{';
  }

  private quant(): { min: number; max: number | null } | null {
    const c = this.s[this.i];
    if (c === '*') {
      this.i++;
      return { min: 0, max: null };
    }
    if (c === '+') {
      this.i++;
      return { min: 1, max: null };
    }
    if (c === '?') {
      this.i++;
      return { min: 0, max: 1 };
    }
    if (c === '{') {
      const m = /^\{(\d{1,3})(?:(,)(\d{1,3})?)?\}/.exec(this.s.slice(this.i));
      if (!m) bad('malformed {} quantifier');
      this.i += m[0].length;
      const min = Number(m[1]);
      const max = m[2] ? (m[3] !== undefined ? Number(m[3]) : null) : min;
      if (min > MAX_REPEAT || (max !== null && (max > MAX_REPEAT || max < min))) bad('bad repeat bounds');
      return { min, max };
    }
    return null;
  }

  private atom(): Node {
    const c = this.s[this.i];
    if (c === '(') {
      this.i++;
      if (this.s[this.i] === '?') {
        if (this.s.startsWith('?:', this.i)) this.i += 2;
        else bad('unsupported group');
      }
      const inner = this.alt();
      if (this.s[this.i] !== ')') bad('missing )');
      this.i++;
      return inner;
    }
    if (c === '[') return this.cls();
    if (c === '.') {
      this.i++;
      return { k: 'char', p: (x) => !isLineTerm(x) };
    }
    if (c === '^') {
      this.i++;
      return { k: 'bol' };
    }
    if (c === '$') {
      this.i++;
      return { k: 'eol' };
    }
    if (c === '\\') {
      this.i++;
      const e = this.escape(false);
      return { k: 'char', p: fold(e) };
    }
    this.i++;
    const lc = c.toLowerCase();
    return { k: 'char', p: (x) => x === c || x.toLowerCase() === lc };
  }

  /** after a backslash; returns predicate. In class, also used for single chars. */
  private escape(inClass: boolean): Pred {
    const c = this.s[this.i];
    if (c === undefined) bad('trailing backslash');
    this.i++;
    switch (c) {
      case 'd':
        return isDigit;
      case 'D':
        return (x) => !isDigit(x);
      case 'w':
        return isWord;
      case 'W':
        return (x) => !isWord(x);
      case 's':
        return isSpace;
      case 'S':
        return (x) => !isSpace(x);
      case 'n':
        return (x) => x === '\n';
      case 't':
        return (x) => x === '\t';
      case 'r':
        return (x) => x === '\r';
    }
    if (/[A-Za-z0-9]/.test(c)) bad(`unsupported escape \\${c}`);
    void inClass;
    return (x) => x === c;
  }

  /** single literal char of a class (for ranges), or null if escape is a class shorthand */
  private classAtom(): { ch: string | null; p: Pred } {
    const c = this.s[this.i];
    if (c === '\\') {
      this.i++;
      const e = this.s[this.i];
      if (e !== undefined && !/[dDwWsS]/.test(e)) {
        const p = this.escape(true);
        const ch = e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e;
        return { ch, p };
      }
      return { ch: null, p: this.escape(true) };
    }
    this.i++;
    return { ch: c, p: (x) => x === c };
  }

  private cls(): Node {
    this.i++; // [
    let neg = false;
    if (this.s[this.i] === '^') {
      neg = true;
      this.i++;
    }
    const preds: Pred[] = [];
    let first = true;
    for (;;) {
      if (this.i >= this.s.length) bad('missing ]');
      if (this.s[this.i] === ']' && !first) {
        this.i++;
        break;
      }
      if (this.s[this.i] === ']' && first) bad('empty class');
      first = false;
      const a = this.classAtom();
      if (this.s[this.i] === '-' && this.s[this.i + 1] !== undefined && this.s[this.i + 1] !== ']') {
        this.i++;
        const b = this.classAtom();
        if (a.ch === null || b.ch === null) bad('bad class range');
        const lo = a.ch, hi = b.ch;
        if (lo > hi) bad('range out of order');
        preds.push((x) => x.length === 1 && x >= lo && x <= hi);
      } else {
        preds.push(a.p);
      }
    }
    const any = fold((x) => preds.some((p) => p(x)));
    return { k: 'char', p: neg ? (x) => !any(x) : any };
  }
}

// ---- compilation to a Pike VM program ----
const CHAR = 0, SPLIT = 1, JMP = 2, BOL = 3, EOL = 4, MATCH = 5;
interface Inst {
  op: number;
  p?: Pred;
  x: number;
  y: number;
}

class Compiler {
  prog: Inst[] = [];
  emit(op: number, p?: Pred): number {
    if (this.prog.length >= MAX_PROGRAM) bad('pattern too complex');
    this.prog.push({ op, p, x: -1, y: -1 });
    return this.prog.length - 1;
  }

  gen(n: Node): void {
    switch (n.k) {
      case 'empty':
        return;
      case 'char':
        this.emit(CHAR, n.p);
        return;
      case 'bol':
        this.emit(BOL);
        return;
      case 'eol':
        this.emit(EOL);
        return;
      case 'cat':
        for (const it of n.items) this.gen(it);
        return;
      case 'alt': {
        const jumps: number[] = [];
        for (let i = 0; i < n.items.length; i++) {
          if (i < n.items.length - 1) {
            const sp = this.emit(SPLIT);
            this.prog[sp].x = sp + 1;
            this.gen(n.items[i]);
            jumps.push(this.emit(JMP));
            this.prog[sp].y = this.prog.length;
          } else {
            this.gen(n.items[i]);
          }
        }
        for (const j of jumps) this.prog[j].x = this.prog.length;
        return;
      }
      case 'rep': {
        for (let i = 0; i < n.min; i++) this.gen(n.n);
        if (n.max === null) {
          // star
          const sp = this.emit(SPLIT);
          this.prog[sp].x = sp + 1;
          this.gen(n.n);
          const j = this.emit(JMP);
          this.prog[j].x = sp;
          this.prog[sp].y = this.prog.length;
        } else {
          const splits: number[] = [];
          for (let i = n.min; i < n.max; i++) {
            const sp = this.emit(SPLIT);
            this.prog[sp].x = sp + 1;
            splits.push(sp);
            this.gen(n.n);
          }
          for (const sp of splits) this.prog[sp].y = this.prog.length;
        }
        return;
      }
    }
  }
}

export interface Regex {
  test(s: string): boolean;
}

class PikeRegex implements Regex {
  private readonly ops: Int8Array;
  private readonly xs: Int32Array;
  private readonly ys: Int32Array;
  private readonly preds: (Pred | undefined)[];
  private readonly mark: Int32Array;
  private readonly stack: Int32Array;
  private gen = 0;

  constructor(prog: Inst[]) {
    const n = prog.length;
    this.ops = new Int8Array(n);
    this.xs = new Int32Array(n);
    this.ys = new Int32Array(n);
    this.preds = prog.map((i) => i.p);
    prog.forEach((ins, i) => {
      this.ops[i] = ins.op;
      this.xs[i] = ins.x;
      this.ys[i] = ins.y;
    });
    this.mark = new Int32Array(n);
    this.stack = new Int32Array(2 * n + 2);
  }

  /** follow epsilon edges from pc at input position pos, collecting CHAR states; true when MATCH is reachable */
  private add(list: number[], pc: number, pos: number, len: number): boolean {
    const { ops, xs, ys, mark, stack } = this;
    const gen = this.gen;
    let sp = 0;
    stack[sp++] = pc;
    while (sp > 0) {
      const p = stack[--sp];
      if (mark[p] === gen) continue;
      mark[p] = gen;
      switch (ops[p]) {
        case MATCH:
          return true;
        case JMP:
          stack[sp++] = xs[p];
          break;
        case SPLIT:
          stack[sp++] = ys[p];
          stack[sp++] = xs[p];
          break;
        case BOL:
          if (pos === 0) stack[sp++] = p + 1;
          break;
        case EOL:
          if (pos === len) stack[sp++] = p + 1;
          break;
        default:
          list.push(p);
      }
    }
    return false;
  }

  test(s: string): boolean {
    const len = s.length;
    const mark = this.mark;
    let clist: number[] = [];
    for (let pos = 0; pos <= len; pos++) {
      // states carried over from the previous step are already closed; re-mark them for dedup
      const gen = ++this.gen;
      for (const pc of clist) mark[pc] = gen;
      // unanchored search: start a new thread at every position
      if (this.add(clist, 0, pos, len)) return true;
      if (pos === len) break;
      const c = s[pos];
      const nlist: number[] = [];
      this.gen++;
      for (const pc of clist) {
        if (this.preds[pc]!(c) && this.add(nlist, pc + 1, pos + 1, len)) return true;
      }
      clist = nlist;
    }
    return false;
  }
}

/** Parse and compile a pattern; throws VALIDATION for unsupported or malformed syntax. */
export function compileRegex(pattern: string): Regex {
  if (typeof pattern !== 'string') bad('pattern must be a string');
  if (pattern.length > MAX_PATTERN) bad(`pattern longer than ${MAX_PATTERN}`);
  const ast = new Parser(pattern).parse();
  const c = new Compiler();
  c.gen(ast);
  c.emit(MATCH);
  return new PikeRegex(c.prog);
}

const cache = new Map<string, Regex>();

/** cached compile (pure function of the pattern; safe to cache in memory) */
export function getRegex(pattern: string): Regex {
  let r = cache.get(pattern);
  if (!r) {
    r = compileRegex(pattern);
    if (cache.size > 500) cache.clear();
    cache.set(pattern, r);
  }
  return r;
}

export function regexTest(pattern: string, s: string): boolean {
  return getRegex(pattern).test(s);
}

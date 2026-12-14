/**
 * Linear-time regular expressions (Thompson NFA simulation) for the subset allowed in rules:
 * literals, ., classes, \d\w\s\D\W\S, escapes, groups, (?:), |, * + ? {n} {n,} {n,m} (m <= 100), ^ $.
 * Matching is case-insensitive and searches for an occurrence.
 */
type Node =
  | { t: 'char'; test: (c: string) => boolean }
  | { t: 'cat'; items: Node[] }
  | { t: 'alt'; items: Node[] }
  | { t: 'rep'; node: Node; min: number; max: number } // max -1 = inf
  | { t: 'bol' }
  | { t: 'eol' };

export class RegexError extends Error {}

const isDigit = (c: string) => c >= '0' && c <= '9';
const isWord = (c: string) => /[A-Za-z0-9_]/.test(c);
const isSpace = (c: string) => /\s/.test(c);
const CLASS_ESC: Record<string, (c: string) => boolean> = {
  d: isDigit, D: (c) => !isDigit(c), w: isWord, W: (c) => !isWord(c), s: isSpace, S: (c) => !isSpace(c),
};
const SPECIAL = new Set(['(', ')', '[', '{', '|', '*', '+', '?', '.', '^', '$', '\\']);
const eqi = (a: string, b: string) => a === b || a.toLowerCase() === b.toLowerCase();

class Parser {
  i = 0;
  constructor(private s: string) {}
  peek(): string | undefined {
    return this.s[this.i];
  }
  parseAlt(): Node {
    const items = [this.parseCat()];
    while (this.peek() === '|') {
      this.i++;
      items.push(this.parseCat());
    }
    return items.length === 1 ? items[0] : { t: 'alt', items };
  }
  parseCat(): Node {
    const items: Node[] = [];
    while (this.i < this.s.length && this.peek() !== '|' && this.peek() !== ')') items.push(this.parseRepeat());
    return { t: 'cat', items };
  }
  parseRepeat(): Node {
    const atom = this.parseAtom();
    const q = this.parseQuant();
    if (!q) return atom;
    if (atom.t === 'bol' || atom.t === 'eol') throw new RegexError('quantifier after anchor');
    if (this.isQuantStart()) throw new RegexError('nested quantifier');
    return { t: 'rep', node: atom, min: q[0], max: q[1] };
  }
  isQuantStart(): boolean {
    const c = this.peek();
    return c === '*' || c === '+' || c === '?' || (c === '{' && /^\{\d+(,\d*)?\}/.test(this.s.slice(this.i)));
  }
  parseQuant(): [number, number] | null {
    const c = this.peek();
    if (c === '*') { this.i++; return [0, -1]; }
    if (c === '+') { this.i++; return [1, -1]; }
    if (c === '?') { this.i++; return [0, 1]; }
    if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(this.s.slice(this.i));
      if (!m) throw new RegexError('invalid quantifier');
      this.i += m[0].length;
      const n = +m[1];
      const max = m[2] === undefined ? n : m[3] === '' ? -1 : +m[3];
      if (n > 100 || (max !== -1 && (max < n || max > 100))) throw new RegexError('quantifier bounds');
      return [n, max];
    }
    return null;
  }
  parseAtom(): Node {
    const c = this.s[this.i++];
    if (c === undefined) throw new RegexError('unexpected end');
    if (c === '(') {
      if (this.peek() === '?') {
        if (this.s[this.i + 1] !== ':') throw new RegexError('unsupported group');
        this.i += 2;
      }
      const n = this.parseAlt();
      if (this.s[this.i++] !== ')') throw new RegexError('unclosed group');
      return n;
    }
    if (c === ')') throw new RegexError('unbalanced )');
    if (c === '[') return this.parseClass();
    if (c === '.') return { t: 'char', test: (x) => x !== '\n' };
    if (c === '^') return { t: 'bol' };
    if (c === '$') return { t: 'eol' };
    if (c === '\\') return { t: 'char', test: this.parseEscape() };
    if (c === '*' || c === '+' || c === '?' || c === '{') throw new RegexError('nothing to repeat');
    return { t: 'char', test: (x) => eqi(x, c) };
  }
  parseEscape(): (c: string) => boolean {
    const e = this.s[this.i++];
    if (e === undefined) throw new RegexError('trailing backslash');
    if (CLASS_ESC[e]) return CLASS_ESC[e];
    if (/[A-Za-z0-9]/.test(e)) throw new RegexError('unsupported escape');
    return (x) => x === e;
  }
  parseClass(): Node {
    let neg = false;
    if (this.peek() === '^') {
      neg = true;
      this.i++;
    }
    const tests: ((c: string) => boolean)[] = [];
    let first = true;
    for (;;) {
      const c = this.s[this.i++];
      if (c === undefined) throw new RegexError('unclosed class');
      if (c === ']' && !first) break;
      first = false;
      let lo: string;
      if (c === '\\') {
        const e = this.s[this.i];
        if (e !== undefined && CLASS_ESC[e]) {
          this.i++;
          tests.push(CLASS_ESC[e]);
          continue;
        }
        if (e === undefined || /[A-Za-z0-9]/.test(e)) throw new RegexError('unsupported escape');
        this.i++;
        lo = e;
      } else lo = c;
      if (this.peek() === '-' && this.s[this.i + 1] !== undefined && this.s[this.i + 1] !== ']') {
        this.i++;
        let hi = this.s[this.i++];
        if (hi === '\\') hi = this.s[this.i++];
        if (hi === undefined || hi < lo) throw new RegexError('bad range');
        const l = lo, h = hi;
        tests.push((x) => (x >= l && x <= h) || (x.toLowerCase() >= l && x.toLowerCase() <= h) || (x.toUpperCase() >= l && x.toUpperCase() <= h));
      } else {
        const l = lo;
        tests.push((x) => eqi(x, l));
      }
    }
    return { t: 'char', test: neg ? (x) => !tests.some((f) => f(x)) : (x) => tests.some((f) => f(x)) };
  }
}

// NFA
interface St {
  k: 'char' | 'split' | 'bol' | 'eol' | 'match';
  test?: (c: string) => boolean;
  out: number[];
}
const MAX_STATES = 50000;

class Builder {
  st: St[] = [];
  add(s: St): number {
    if (this.st.length >= MAX_STATES) throw new RegexError('pattern too complex');
    this.st.push(s);
    return this.st.length - 1;
  }
  /** returns [start, danglingOutsSetter] — build fragment with patch list */
  frag(n: Node): { start: number; outs: [number, number][] } {
    switch (n.t) {
      case 'char': {
        const s = this.add({ k: 'char', test: n.test, out: [-1] });
        return { start: s, outs: [[s, 0]] };
      }
      case 'bol':
      case 'eol': {
        const s = this.add({ k: n.t, out: [-1] });
        return { start: s, outs: [[s, 0]] };
      }
      case 'cat': {
        if (!n.items.length) {
          const s = this.add({ k: 'split', out: [-1] });
          return { start: s, outs: [[s, 0]] };
        }
        let f = this.frag(n.items[0]);
        for (let i = 1; i < n.items.length; i++) {
          const g = this.frag(n.items[i]);
          this.patch(f.outs, g.start);
          f = { start: f.start, outs: g.outs };
        }
        return f;
      }
      case 'alt': {
        const fr = n.items.map((x) => this.frag(x));
        const s = this.add({ k: 'split', out: fr.map((x) => x.start) });
        return { start: s, outs: fr.flatMap((x) => x.outs) };
      }
      case 'rep': {
        const parts: { start: number; outs: [number, number][] }[] = [];
        let skips: [number, number][] = [];
        for (let i = 0; i < n.min; i++) parts.push(this.frag(n.node));
        if (n.max === -1) {
          const body = this.frag(n.node);
          const s = this.add({ k: 'split', out: [body.start, -1] });
          this.patch(body.outs, s);
          parts.push({ start: s, outs: [[s, 1]] });
        } else {
          for (let i = n.min; i < n.max; i++) {
            const body = this.frag(n.node);
            const s = this.add({ k: 'split', out: [body.start, -1] });
            skips.push([s, 1]);
            parts.push({ start: s, outs: body.outs });
          }
        }
        if (!parts.length) {
          const s = this.add({ k: 'split', out: [-1] });
          return { start: s, outs: [[s, 0]] };
        }
        for (let i = 0; i < parts.length - 1; i++) this.patch(parts[i].outs, parts[i + 1].start);
        const outs = [...parts[parts.length - 1].outs, ...skips];
        skips = [];
        return { start: parts[0].start, outs };
      }
    }
  }
  patch(outs: [number, number][], to: number): void {
    for (const [s, i] of outs) this.st[s].out[i] = to;
  }
}

export interface Compiled {
  states: St[];
  start: number;
}

export function compileRegex(pattern: string): Compiled {
  if (pattern.length > 200) throw new RegexError('pattern too long');
  const p = new Parser(pattern);
  const ast = p.parseAlt();
  if (p.i < pattern.length) throw new RegexError('unbalanced )');
  const b = new Builder();
  const f = b.frag(ast);
  const m = b.add({ k: 'match', out: [] });
  b.patch(f.outs, m);
  void SPECIAL;
  return { states: b.st, start: f.start };
}

export function regexTest(re: Compiled, input: string): boolean {
  const n = input.length;
  const { states } = re;
  let cur = new Set<number>();
  const addState = (set: Set<number>, s: number, pos: number): boolean => {
    const stack = [s];
    while (stack.length) {
      const x = stack.pop()!;
      if (x < 0 || set.has(x)) continue;
      const st = states[x];
      set.add(x);
      if (st.k === 'match') return true;
      if (st.k === 'split') for (let i = st.out.length - 1; i >= 0; i--) stack.push(st.out[i]);
      else if (st.k === 'bol') { if (pos === 0) stack.push(st.out[0]); }
      else if (st.k === 'eol') { if (pos === n) stack.push(st.out[0]); }
    }
    return false;
  };
  for (let pos = 0; pos <= n; pos++) {
    if (addState(cur, re.start, pos)) return true;
    if (pos === n) break;
    const c = input[pos];
    const next = new Set<number>();
    for (const x of cur) {
      const st = states[x];
      if (st.k === 'char' && st.test!(c)) if (addState(next, st.out[0], pos + 1)) return true;
    }
    cur = next;
  }
  return false;
}

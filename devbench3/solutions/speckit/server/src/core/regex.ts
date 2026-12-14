// Linear-time regex subset (RULES.md §3): Thompson NFA + state-set simulation, case-insensitive, search semantics.
type Node =
  | { k: 'char'; test: (c: string) => boolean }
  | { k: 'seq'; items: Node[] }
  | { k: 'alt'; items: Node[] }
  | { k: 'rep'; node: Node; min: number; max: number } // max -1 = inf
  | { k: 'bol' }
  | { k: 'eol' };

export class RegexError extends Error {}

const DIGIT = (c: string) => c >= '0' && c <= '9';
const WORD = (c: string) => /[A-Za-z0-9_]/.test(c);
const SPACE = (c: string) => /\s/.test(c);

function ci(test: (c: string) => boolean): (c: string) => boolean {
  return (c) => test(c) || test(c.toLowerCase()) || test(c.toUpperCase());
}

class Parser {
  i = 0;
  constructor(private s: string) {}
  peek(): string | undefined {
    return this.s[this.i];
  }
  parse(): Node {
    const n = this.alt();
    if (this.i < this.s.length) throw new RegexError('unexpected ' + this.s[this.i]);
    return n;
  }
  alt(): Node {
    const items = [this.seq()];
    while (this.peek() === '|') {
      this.i++;
      items.push(this.seq());
    }
    return items.length === 1 ? items[0] : { k: 'alt', items };
  }
  seq(): Node {
    const items: Node[] = [];
    while (this.i < this.s.length && this.peek() !== '|' && this.peek() !== ')') {
      items.push(this.quantified());
    }
    return { k: 'seq', items };
  }
  quantified(): Node {
    const atom = this.atom();
    const q = this.quant();
    if (!q) return atom;
    if (atom.k === 'bol' || atom.k === 'eol') throw new RegexError('nothing to repeat');
    if (this.isQuantStart()) throw new RegexError('quantifier after quantifier');
    return { k: 'rep', node: atom, min: q[0], max: q[1] };
  }
  isQuantStart(): boolean {
    const c = this.peek();
    if (c === '*' || c === '+' || c === '?') return true;
    if (c === '{') return /^\{\d+(,\d*)?\}/.test(this.s.slice(this.i));
    return false;
  }
  quant(): [number, number] | null {
    const c = this.peek();
    if (c === '*') {
      this.i++;
      return [0, -1];
    }
    if (c === '+') {
      this.i++;
      return [1, -1];
    }
    if (c === '?') {
      this.i++;
      return [0, 1];
    }
    if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(this.s.slice(this.i));
      if (!m) throw new RegexError('bad quantifier');
      this.i += m[0].length;
      const n = Number(m[1]);
      const max = m[2] === undefined ? n : m[3] === '' ? -1 : Number(m[3]);
      if (n > 100 || max > 100 || (max !== -1 && max < n)) throw new RegexError('bad quantifier range');
      return [n, max];
    }
    return null;
  }
  atom(): Node {
    const c = this.s[this.i];
    if (c === undefined) throw new RegexError('unexpected end');
    if (c === '(') {
      this.i++;
      if (this.peek() === '?') {
        if (this.s[this.i + 1] === ':') this.i += 2;
        else throw new RegexError('unsupported group');
      }
      const n = this.alt();
      if (this.peek() !== ')') throw new RegexError('missing )');
      this.i++;
      return n;
    }
    if (c === ')') throw new RegexError('unbalanced )');
    if (c === '*' || c === '+' || c === '?') throw new RegexError('nothing to repeat');
    if (c === '{') {
      if (/^\{\d+(,\d*)?\}/.test(this.s.slice(this.i))) throw new RegexError('nothing to repeat');
      throw new RegexError('bad {');
    }
    if (c === '}') throw new RegexError('bad }');
    if (c === ']') throw new RegexError('bad ]');
    if (c === '^') {
      this.i++;
      return { k: 'bol' };
    }
    if (c === '$') {
      this.i++;
      return { k: 'eol' };
    }
    if (c === '.') {
      this.i++;
      return { k: 'char', test: (x) => x !== '\n' };
    }
    if (c === '[') return this.cls();
    if (c === '\\') {
      this.i++;
      return { k: 'char', test: this.escape(false) };
    }
    this.i++;
    const lc = c.toLowerCase();
    return { k: 'char', test: (x) => x === c || x.toLowerCase() === lc };
  }
  escape(inClass: boolean): (c: string) => boolean {
    const e = this.s[this.i];
    if (e === undefined) throw new RegexError('trailing backslash');
    this.i++;
    switch (e) {
      case 'd': return DIGIT;
      case 'D': return (c) => !DIGIT(c);
      case 'w': return WORD;
      case 'W': return (c) => !WORD(c);
      case 's': return SPACE;
      case 'S': return (c) => !SPACE(c);
    }
    if (/[A-Za-z0-9]/.test(e)) throw new RegexError('unsupported escape \\' + e);
    void inClass;
    return (c) => c === e;
  }
  cls(): Node {
    this.i++; // [
    let neg = false;
    if (this.peek() === '^') {
      neg = true;
      this.i++;
    }
    const tests: Array<(c: string) => boolean> = [];
    let first = true;
    for (;;) {
      const c = this.s[this.i];
      if (c === undefined) throw new RegexError('missing ]');
      if (c === ']' && !first) {
        this.i++;
        break;
      }
      first = false;
      let lo: string | null = null;
      if (c === '\\') {
        this.i++;
        const save = this.i;
        const e = this.s[this.i];
        if (e && 'dDwWsS'.includes(e)) {
          tests.push(this.escape(true));
          continue;
        }
        this.i = save;
        if (e === undefined) throw new RegexError('trailing backslash');
        if (/[A-Za-z0-9]/.test(e)) throw new RegexError('unsupported escape');
        lo = e;
        this.i++;
      } else {
        lo = c;
        this.i++;
      }
      if (this.peek() === '-' && this.s[this.i + 1] !== undefined && this.s[this.i + 1] !== ']') {
        this.i++;
        let hi = this.s[this.i];
        if (hi === '\\') {
          this.i++;
          hi = this.s[this.i];
          if (hi === undefined || /[A-Za-z0-9]/.test(hi)) throw new RegexError('bad range');
        }
        this.i++;
        if (hi < lo) throw new RegexError('bad range');
        const l = lo, h = hi;
        tests.push((x) => x >= l && x <= h);
      } else {
        const l = lo;
        tests.push((x) => x === l);
      }
    }
    const base = ci((x) => tests.some((t) => t(x)));
    return { k: 'char', test: neg ? (x) => !base(x) : base };
  }
}

// ---- NFA ----
interface State {
  t: 'char' | 'split' | 'match' | 'bol' | 'eol' | 'eps';
  test?: (c: string) => boolean;
  out: number;
  out2: number;
}

const MAX_STATES = 50000;

class Builder {
  states: State[] = [];
  add(s: State): number {
    if (this.states.length >= MAX_STATES) throw new RegexError('pattern too complex');
    this.states.push(s);
    return this.states.length - 1;
  }
  // returns [start, list of dangling state indexes(out fields to patch)]
  build(n: Node): { start: number; outs: Array<[number, 1 | 2]> } {
    switch (n.k) {
      case 'char': {
        const s = this.add({ t: 'char', test: n.test, out: -1, out2: -1 });
        return { start: s, outs: [[s, 1]] };
      }
      case 'bol':
      case 'eol': {
        const s = this.add({ t: n.k, out: -1, out2: -1 });
        return { start: s, outs: [[s, 1]] };
      }
      case 'seq': {
        if (n.items.length === 0) {
          const s = this.add({ t: 'eps', out: -1, out2: -1 });
          return { start: s, outs: [[s, 1]] };
        }
        let first: { start: number; outs: Array<[number, 1 | 2]> } | null = null;
        let prevOuts: Array<[number, 1 | 2]> = [];
        for (const it of n.items) {
          const f = this.build(it);
          if (!first) first = f;
          else this.patch(prevOuts, f.start);
          prevOuts = f.outs;
        }
        return { start: first!.start, outs: prevOuts };
      }
      case 'alt': {
        const frags = n.items.map((it) => this.build(it));
        let start = frags[frags.length - 1].start;
        for (let i = frags.length - 2; i >= 0; i--) start = this.add({ t: 'split', out: frags[i].start, out2: start });
        return { start, outs: frags.flatMap((f) => f.outs) };
      }
      case 'rep': {
        // expand: min copies, then (max-min) optional copies or star
        const parts: Array<{ start: number; outs: Array<[number, 1 | 2]> }> = [];
        for (let i = 0; i < n.min; i++) parts.push(this.build(n.node));
        let tailOuts: Array<[number, 1 | 2]> = [];
        let tailStart = -1;
        if (n.max === -1) {
          const f = this.build(n.node);
          const sp = this.add({ t: 'split', out: f.start, out2: -1 });
          this.patch(f.outs, sp);
          tailStart = sp;
          tailOuts = [[sp, 2]];
        } else if (n.max > n.min) {
          // nested optionals: (x(x(x)?)?)?
          const k = n.max - n.min;
          const splits: number[] = [];
          let prev: Array<[number, 1 | 2]> | null = null;
          const allOuts: Array<[number, 1 | 2]> = [];
          for (let i = 0; i < k; i++) {
            const f = this.build(n.node);
            const sp = this.add({ t: 'split', out: f.start, out2: -1 });
            splits.push(sp);
            allOuts.push([sp, 2]);
            if (prev) this.patch(prev, sp);
            prev = f.outs;
          }
          allOuts.push(...prev!);
          tailStart = splits[0];
          tailOuts = allOuts;
        }
        if (tailStart !== -1) parts.push({ start: tailStart, outs: tailOuts });
        if (parts.length === 0) {
          const s = this.add({ t: 'eps', out: -1, out2: -1 });
          return { start: s, outs: [[s, 1]] };
        }
        for (let i = 1; i < parts.length; i++) this.patch(parts[i - 1].outs, parts[i].start);
        return { start: parts[0].start, outs: parts[parts.length - 1].outs };
      }
    }
  }
  patch(outs: Array<[number, 1 | 2]>, to: number): void {
    for (const [s, w] of outs) {
      if (w === 1) this.states[s].out = to;
      else this.states[s].out2 = to;
    }
  }
}

export interface CompiledRegex {
  test(input: string): boolean;
}

export function compileRegex(pattern: string): CompiledRegex {
  if (typeof pattern !== 'string' || pattern.length > 200) throw new RegexError('pattern too long');
  const ast = new Parser(pattern).parse();
  const b = new Builder();
  const frag = b.build(ast);
  const m = b.add({ t: 'match', out: -1, out2: -1 });
  b.patch(frag.outs, m);
  const states = b.states;
  const start = frag.start;
  return {
    test(input: string): boolean {
      const n = input.length;
      let cur: number[] = [];
      let mark = new Int32Array(states.length).fill(-1);
      let gen = 0;
      const addState = (list: number[], s: number, pos: number): boolean => {
        const stack = [s];
        while (stack.length) {
          const x = stack.pop()!;
          if (x < 0 || mark[x] === gen) continue;
          mark[x] = gen;
          const st = states[x];
          if (st.t === 'match') return true;
          if (st.t === 'split') {
            stack.push(st.out2, st.out);
          } else if (st.t === 'eps') stack.push(st.out);
          else if (st.t === 'bol') {
            if (pos === 0) stack.push(st.out);
          } else if (st.t === 'eol') {
            if (pos === n) stack.push(st.out);
          } else list.push(x);
        }
        return false;
      };
      gen++;
      if (addState(cur, start, 0)) return true;
      for (let pos = 0; pos < n; pos++) {
        const c = input[pos];
        const next: number[] = [];
        gen++;
        for (const s of cur) {
          const st = states[s];
          if (st.test!(c)) {
            if (addState(next, st.out, pos + 1)) return true;
          }
        }
        // unanchored search: start a new thread at pos+1
        if (addState(next, start, pos + 1)) return true;
        cur = next;
        if (gen > 2_000_000_000) {
          mark = new Int32Array(states.length).fill(-1);
          gen = 0;
        }
      }
      return false;
    },
  };
}

export function validRegex(p: string): boolean {
  try {
    compileRegex(p);
    return true;
  } catch {
    return false;
  }
}

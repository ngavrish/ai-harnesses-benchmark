/**
 * Reference-model fuzz: an independent in-memory model of SPEC core (accounts, categories, transactions incl. transfers
 * and multi-currency, rates, budgets with rollover, recurring rules + run, sync push with field merge) driven by random
 * scenarios (seeded PRNG) through REST and sync. After every batch the server is compared with the model:
 * balances (+asOf), budgets, cashflow, networth, categories report, transaction list order (+filters), changes
 * (cursor = number of changes → gap-free; per-entity latest seq/state), audit verify, snapshot at a random seq.
 */
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers.js';
import { setFamilyPlan } from './modules/_plan.js';

// ---------------------------------------------------------------- PRNG / utils
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthEnd = (mo: string) => `${mo}-${pad(dim(+mo.slice(0, 4), +mo.slice(5, 7)))}`;
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const addMonthsClamp = (d: string, k: number) => {
  const y = +d.slice(0, 4);
  const m = +d.slice(5, 7) - 1 + k;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12 + 1;
  return `${yy}-${pad(mm)}-${pad(Math.min(+d.slice(8, 10), dim(yy, mm)))}`;
};
const prevMonth = (mo: string) => addMonthsClamp(`${mo}-01`, -1).slice(0, 7);
const monthsRange = (a: string, b: string) => {
  const out: string[] = [];
  for (let m = a; m <= b; m = addMonthsClamp(`${m}-01`, 1).slice(0, 7)) out.push(m);
  return out;
};
/** round(amount × rate), exact, half away from zero; rate is a decimal string */
function convert(amount: number, rate: string): number {
  const [i, fr = ''] = rate.split('.');
  const micro = BigInt(i + fr.padEnd(6, '0').slice(0, 6));
  const p = BigInt(amount) * micro;
  const neg = p < 0n;
  const ab = neg ? -p : p;
  let q = ab / 1000000n;
  if ((ab % 1000000n) * 2n >= 1000000n) q += 1n;
  return Number(neg ? -q : q);
}
export const stats: Record<string, number> = {};
const bump = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);
const HTTP: Record<string, number> = { VALIDATION: 400, NOT_FOUND: 404, DUPLICATE_NAME: 409, ID_TAKEN: 409, IN_USE: 409, VERSION_CONFLICT: 409, RATE_MISSING: 422 };

// ---------------------------------------------------------------- model
type Ent = Record<string, any>;
interface Expect {
  code?: string;
  conflicts?: string[];
}
class MissingRate extends Error {
  constructor(public currency: string, public date: string) {
    super('RATE_MISSING');
  }
}

class Model {
  base = 'USD';
  seq = 0;
  ord = 0;
  ents = new Map<string, Ent>();
  ever = new Set<string>();
  hist = new Map<string, Array<{ v: number; f: string[] }>>();
  log: Array<{ seq: number; key: string; state: Ent | null }> = [];
  last = new Map<string, { seq: number; deleted: boolean }>();
  ords = new Map<string, number>();
  rates = new Map<string, Map<string, string>>();
  recDone = new Map<string, Set<string>>();

  key = (t: string, id: string) => `${t}:${id}`;
  get = (t: string, id: string) => this.ents.get(this.key(t, id));
  list(t: string): Ent[] {
    const out: Ent[] = [];
    for (const [k, v] of this.ents) if (k.startsWith(t + ':')) out.push(v);
    return out;
  }
  record(t: string, id: string, before: Ent | null, after: Ent | null): void {
    const k = this.key(t, id);
    this.seq++;
    if (after) this.ents.set(k, clone(after));
    else this.ents.delete(k);
    this.log.push({ seq: this.seq, key: k, state: clone(after) });
    this.last.set(k, { seq: this.seq, deleted: !after });
    if (!before && after) {
      this.ever.add(k);
      this.hist.set(k, []);
      if (!this.ords.has(k)) this.ords.set(k, ++this.ord);
    } else if (before && after) {
      const f = Object.keys(after).filter((x) => x !== 'version' && !same(before[x], after[x]));
      this.hist.get(k)!.push({ v: after.version, f });
    }
  }
  // ---- rates
  rateAt(cur: string, date: string): string | null {
    if (cur === this.base) return '1';
    const m = this.rates.get(cur);
    if (!m) return null;
    let best: string | null = null;
    for (const d of m.keys()) if (d <= date && (best === null || d > best)) best = d;
    return best === null ? null : m.get(best)!;
  }
  toBase(amount: number, cur: string, date: string, miss: Array<[string, string]>): number {
    if (cur === this.base) return amount;
    const r = this.rateAt(cur, date);
    if (r === null) {
      miss.push([date, cur]);
      return 0;
    }
    return convert(amount, r);
  }
  static firstMissing(miss: Array<[string, string]>): MissingRate | null {
    if (!miss.length) return null;
    miss.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
    return new MissingRate(miss[0][1], miss[0][0]);
  }
  // ---- validation
  validTxn(t: Ent): string | null {
    const acc = this.get('account', t.accountId);
    if (!Number.isInteger(t.amount) || t.amount <= 0) return 'VALIDATION';
    if (t.type === 'transfer') {
      if (t.splits.length) return 'VALIDATION';
      if (t.toAccountId === t.accountId) return 'VALIDATION';
      const to = this.get('account', t.toAccountId);
      if (!acc || !to) return 'NOT_FOUND';
      if (!Number.isInteger(t.toAmount) || t.toAmount <= 0) return 'VALIDATION';
      if (acc.currency === to.currency && t.toAmount !== t.amount) return 'VALIDATION';
      return null;
    }
    if (!t.splits.length || t.splits.length > 20) return 'VALIDATION';
    if (t.splits.reduce((s: number, x: Ent) => s + x.amount, 0) !== t.amount) return 'VALIDATION';
    if (new Set(t.splits.map((x: Ent) => x.categoryId)).size !== t.splits.length) return 'VALIDATION';
    if (t.splits.some((x: Ent) => !(x.amount > 0))) return 'VALIDATION';
    for (const s of t.splits) {
      const c = this.get('category', s.categoryId);
      if (!c) return 'NOT_FOUND';
      if (c.kind !== t.type) return 'VALIDATION';
    }
    if (!acc) return 'NOT_FOUND';
    return null;
  }
  normTxn(d: Ent, id: string): Ent {
    const t: Ent = {
      id, type: d.type, date: d.date, accountId: d.accountId, amount: d.amount,
      splits: d.type === 'transfer' ? [] : clone(d.splits ?? []),
      toAccountId: d.type === 'transfer' ? d.toAccountId : null,
      toAmount: d.type === 'transfer' ? (d.toAmount ?? null) : null,
      payee: d.payee ?? '', note: d.note ?? '', recurringId: null, version: 1,
    };
    if (t.type === 'transfer' && t.toAmount === null) {
      const a = this.get('account', t.accountId);
      const b = this.get('account', t.toAccountId);
      if (a && b && a.currency === b.currency) t.toAmount = t.amount;
    }
    return t;
  }
  // ---- create
  create(t: string, id: string, d: Ent): Expect {
    const k = this.key(t, id);
    let obj: Ent;
    if (t === 'account') {
      obj = { id, name: d.name, currency: d.currency, openingBalance: d.openingBalance ?? 0, version: 1 };
    } else if (t === 'category') {
      obj = { id, name: d.name, kind: d.kind, version: 1 };
    } else if (t === 'transaction') {
      obj = this.normTxn(d, id);
      const err = this.validTxn(obj);
      if (err) return { code: err };
    } else if (t === 'budget') {
      const c = this.get('category', d.categoryId);
      if (!c) return { code: 'NOT_FOUND' };
      if (c.kind !== 'expense') return { code: 'VALIDATION' };
      obj = { id, month: d.month, categoryId: d.categoryId, limit: d.limit, rollover: d.rollover ?? false, version: 1 };
    } else if (t === 'recurring') {
      const tpl = this.normTxn({ ...d.template, date: d.startDate }, 'x');
      const err = this.validTxn(tpl);
      if (err) return { code: err };
      const { id: _i, date: _d, recurringId: _r, version: _v, ...template } = tpl;
      obj = { id, template, startDate: d.startDate, frequency: d.frequency, interval: d.interval ?? 1, endDate: d.endDate ?? null, version: 1 };
    } else throw new Error(t);
    if (this.ever.has(k) && !(t === 'budget' && !this.ents.has(k))) return { code: 'ID_TAKEN' };
    if (t === 'account' && this.list('account').some((a) => a.name.trim().toLowerCase() === obj.name.trim().toLowerCase())) return { code: 'DUPLICATE_NAME' };
    if (t === 'category' && this.list('category').some((a) => a.kind === obj.kind && a.name.trim().toLowerCase() === obj.name.trim().toLowerCase()))
      return { code: 'DUPLICATE_NAME' };
    this.record(t, id, null, obj);
    if (t === 'recurring') this.recDone.set(id, new Set());
    return {};
  }
  // ---- update (REST: merge=false; sync: merge=true)
  update(t: string, id: string, patch0: Ent, opts: { merge: boolean; baseVersion?: number }): Expect {
    const cur = this.get(t, id);
    if (!cur) return { code: 'NOT_FOUND' };
    const p = clone(patch0);
    // immutable fields are rejected before the version check (ambiguous in SPEC; server order kept)
    if (t === 'account' && 'currency' in p && p.currency !== cur.currency) return { code: 'VALIDATION' };
    const conflicts: string[] = [];
    if (opts.merge) {
      const bv = opts.baseVersion!;
      if (bv > cur.version || bv < 1) return { code: 'VALIDATION' };
      if (bv < cur.version) {
        const changed = new Set(this.hist.get(this.key(t, id))!.filter((h) => h.v > bv).flatMap((h) => h.f));
        for (const f of Object.keys(p))
          if (changed.has(f)) {
            conflicts.push(f);
            delete p[f];
          }
      }
    } else if (opts.baseVersion !== undefined && opts.baseVersion !== cur.version) return { code: 'VERSION_CONFLICT' };
    let next: Ent;
    if (t === 'account') {
      if ('currency' in p && p.currency !== cur.currency) return { code: 'VALIDATION' };
      next = { ...cur, name: p.name ?? cur.name, openingBalance: p.openingBalance ?? cur.openingBalance };
    } else if (t === 'category') {
      next = { ...cur, name: p.name ?? cur.name };
    } else if (t === 'transaction') {
      next = { ...cur, ...p };
      if (cur.type === 'transfer') {
        const a = this.get('account', next.accountId);
        const b = this.get('account', next.toAccountId);
        const explicit = 'toAmount' in p && p.toAmount !== null;
        if (!explicit && a && b && a.currency === b.currency && ('amount' in p || 'accountId' in p || 'toAccountId' in p)) next.toAmount = next.amount;
      }
      const err = this.validTxn(next);
      if (err) return { code: err };
    } else throw new Error(t);
    if (same({ ...next, version: 0 }, { ...cur, version: 0 })) return { conflicts };
    next.version = cur.version + 1;
    if (t === 'account' && this.list('account').some((a) => a.id !== id && a.name.trim().toLowerCase() === next.name.trim().toLowerCase())) return { code: 'DUPLICATE_NAME' };
    if (t === 'category' && this.list('category').some((a) => a.id !== id && a.kind === next.kind && a.name.trim().toLowerCase() === next.name.trim().toLowerCase()))
      return { code: 'DUPLICATE_NAME' };
    this.record(t, id, cur, next);
    return { conflicts };
  }
  // ---- delete; returns null code when deleted, 'GONE' when nothing to delete
  remove(t: string, id: string, baseVersion?: number): Expect & { gone?: boolean } {
    const cur = this.get(t, id);
    if (!cur) return { gone: true };
    if (baseVersion !== undefined && baseVersion !== cur.version) return { code: 'VERSION_CONFLICT' };
    if (t === 'account') {
      if (this.list('transaction').some((x) => x.accountId === id || x.toAccountId === id)) return { code: 'IN_USE' };
      if (this.list('recurring').some((r) => r.template.accountId === id || r.template.toAccountId === id)) return { code: 'IN_USE' };
    }
    if (t === 'category') {
      if (this.list('transaction').some((x) => x.splits.some((s: Ent) => s.categoryId === id))) return { code: 'IN_USE' };
      if (this.list('recurring').some((r) => r.template.splits.some((s: Ent) => s.categoryId === id))) return { code: 'IN_USE' };
    }
    this.record(t, id, cur, null);
    if (t === 'category') {
      const buds = [...this.ents.entries()].filter(([k, b]) => k.startsWith('budget:') && b.categoryId === id).map(([k]) => k);
      buds.sort((a, b) => this.ords.get(a)! - this.ords.get(b)!);
      for (const k of buds) this.record('budget', k.slice(7), this.ents.get(k)!, null);
    }
    return {};
  }
  // ---- recurring run
  occurrences(r: Ent, until: string): string[] {
    const out: string[] = [];
    for (let k = 0; k < 2000; k++) {
      let d: string;
      if (r.frequency === 'daily') d = addDays(r.startDate, k * r.interval);
      else if (r.frequency === 'weekly') d = addDays(r.startDate, 7 * k * r.interval);
      else d = addMonthsClamp(r.startDate, k * r.interval);
      if (d > until || (r.endDate && d > r.endDate)) break;
      out.push(d);
    }
    return out;
  }
  run(until: string): Array<{ date: string; rule: string; tx: Ent }> {
    const rules = this.list('recurring').sort((a, b) => this.ords.get(this.key('recurring', a.id))! - this.ords.get(this.key('recurring', b.id))!);
    const todo: Array<{ date: string; ri: number; r: Ent }> = [];
    rules.forEach((r, ri) => {
      const done = this.recDone.get(r.id)!;
      for (const d of this.occurrences(r, until)) if (!done.has(d)) todo.push({ date: d, ri, r });
    });
    todo.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ri - b.ri));
    return todo.map(({ date, r }) => {
      this.recDone.get(r.id)!.add(date);
      return { date, rule: r.id, tx: { ...clone(r.template), date, recurringId: r.id, version: 1 } };
    });
  }
  // ---- computations (state = map of live entities; defaults to current)
  balance(accId: string, asOf: string | null, st: Map<string, Ent> = this.ents): number {
    const a = st.get(this.key('account', accId))!;
    let b = a.openingBalance;
    for (const [k, t] of st) {
      if (!k.startsWith('transaction:') || (asOf && t.date > asOf)) continue;
      if (t.accountId === accId) b += t.type === 'income' ? t.amount : -t.amount;
      if (t.type === 'transfer' && t.toAccountId === accId) b += t.toAmount;
    }
    return b;
  }
  txOrder(st: Map<string, Ent> = this.ents): Ent[] {
    const txs = [...st.entries()].filter(([k]) => k.startsWith('transaction:'));
    txs.sort(([ka, a], [kb, b]) => (a.date < b.date ? 1 : a.date > b.date ? -1 : this.ords.get(kb)! - this.ords.get(ka)!));
    return txs.map(([, t]) => t);
  }
  byOrd(t: string, st: Map<string, Ent> = this.ents): Ent[] {
    return [...st.entries()].filter(([k]) => k.startsWith(t + ':')).sort(([a], [b]) => this.ords.get(a)! - this.ords.get(b)!).map(([, v]) => v);
  }
  spent(month: string, cats: Set<string>, miss: Array<[string, string]>): Map<string, number> {
    const out = new Map<string, number>();
    for (const t of this.list('transaction')) {
      if (t.type !== 'expense' || t.date.slice(0, 7) !== month) continue;
      const cur = this.get('account', t.accountId)!.currency;
      for (const s of t.splits) {
        if (!cats.has(s.categoryId)) continue;
        out.set(s.categoryId, (out.get(s.categoryId) ?? 0) + this.toBase(s.amount, cur, t.date, miss));
      }
    }
    return out;
  }
  budgets(month: string): Ent[] {
    const miss: Array<[string, string]> = [];
    const budget = (m: string, cat: string) => this.get('budget', `${m}:${cat}`) ?? null;
    const catsOf = (m: string) => new Set(this.list('budget').filter((b) => b.month === m).map((b) => b.categoryId));
    const spentMemo = new Map<string, Map<string, number>>();
    const spent = (m: string, cat: string) => {
      if (!spentMemo.has(m)) spentMemo.set(m, this.spent(m, catsOf(m), miss));
      return spentMemo.get(m)!.get(cat) ?? 0;
    };
    const remaining = (m: string, cat: string): number => budget(m, cat)!.limit + carryIn(m, cat) - spent(m, cat);
    const carryIn = (m: string, cat: string): number => {
      const pb = budget(prevMonth(m), cat);
      return pb && pb.rollover ? remaining(prevMonth(m), cat) : 0;
    };
    const rows: Ent[] = this.list('budget').filter((b) => b.month === month).map((b): Ent => {
      const ci = carryIn(month, b.categoryId);
      const sp = spent(month, b.categoryId);
      return { ...b, spent: sp, carryIn: ci, available: b.limit + ci, remaining: b.limit + ci - sp, over: b.limit + ci - sp < 0 };
    });
    const err = Model.firstMissing(miss);
    if (err) throw err;
    const nm = (b: Ent) => this.get('category', b.categoryId)!.name.toLowerCase();
    return rows.sort((a, b) => (nm(a) < nm(b) ? -1 : nm(a) > nm(b) ? 1 : a.id < b.id ? -1 : 1));
  }
  categoriesReport(month: string): Ent[] {
    const miss: Array<[string, string]> = [];
    const cats = this.list('category').filter((c) => c.kind === 'expense');
    const sp = this.spent(month, new Set(cats.map((c) => c.id)), miss);
    const err = Model.firstMissing(miss);
    if (err) throw err;
    return cats
      .map((c) => ({ categoryId: c.id, name: c.name, spent: sp.get(c.id) ?? 0 }))
      .filter((x) => x.spent > 0)
      .sort((a, b) => b.spent - a.spent || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : a.categoryId < b.categoryId ? -1 : 1));
  }
  cashflow(from: string, to: string): Ent[] {
    const miss: Array<[string, string]> = [];
    const months = monthsRange(from, to).map((m) => ({ month: m, income: 0, expense: 0, net: 0 }));
    for (const t of this.list('transaction')) {
      if (t.type === 'transfer') continue;
      const row = months.find((r) => r.month === t.date.slice(0, 7));
      if (!row) continue;
      const v = this.toBase(t.amount, this.get('account', t.accountId)!.currency, t.date, miss);
      if (t.type === 'income') row.income += v;
      else row.expense += v;
    }
    const err = Model.firstMissing(miss);
    if (err) throw err;
    for (const r of months) r.net = r.income - r.expense;
    return months;
  }
  networth(from: string, to: string): Ent[] {
    const miss: Array<[string, string]> = [];
    const out = monthsRange(from, to).map((m) => {
      const e = monthEnd(m);
      let v = 0;
      for (const a of this.list('account')) {
        const b = this.balance(a.id, e);
        if (b !== 0) v += this.toBase(b, a.currency, e, miss);
      }
      return { month: m, value: v };
    });
    const err = Model.firstMissing(miss);
    if (err) throw err;
    return out;
  }
  stateAt(seq: number): Map<string, Ent> {
    const st = new Map<string, Ent>();
    for (const l of this.log) {
      if (l.seq > seq) break;
      if (l.state) st.set(l.key, l.state);
      else st.delete(l.key);
    }
    return st;
  }
}

// ---------------------------------------------------------------- projections
const pAcc = (a: Ent) => ({ id: a.id, name: a.name, currency: a.currency, openingBalance: a.openingBalance, version: a.version });
const pCat = (c: Ent) => ({ id: c.id, name: c.name, kind: c.kind, version: c.version });
const pTpl = (t: Ent) => ({ type: t.type, accountId: t.accountId, amount: t.amount, splits: t.splits, toAccountId: t.toAccountId, toAmount: t.toAmount, payee: t.payee, note: t.note });
const pTx = (t: Ent) => ({ id: t.id, ...pTpl(t), date: t.date, recurringId: t.recurringId, version: t.version });
const pBud = (b: Ent) => ({ id: b.id, month: b.month, categoryId: b.categoryId, limit: b.limit, rollover: b.rollover, version: b.version });
const pRec = (r: Ent) => ({ id: r.id, template: pTpl(r.template), startDate: r.startDate, frequency: r.frequency, interval: r.interval, endDate: r.endDate, version: r.version });
const PROJ: Record<string, (x: Ent) => Ent> = { account: pAcc, category: pCat, transaction: pTx, budget: pBud, recurring: pRec };

// ---------------------------------------------------------------- driver
let ts: TestServer;
beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '1000000' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-10-15T12:00:00Z' });
});
afterAll(async () => {
  await ts.close();
});

async function scenario(seed: number, nOps: number, batch: number): Promise<void> {
  const rnd = mulberry32(seed);
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
  const chance = (p: number) => rnd() < p;
  const { token } = await ts.register();
  const hh = await ts.api('POST', '/api/households', { name: `Fuzz ${seed}`, baseCurrency: 'USD' }, token);
  const hid = hh.body.id as string;
  const H = `/api/households/${hid}`;
  setFamilyPlan(ts, hid);
  const api = (m: string, p: string, b?: unknown) => ts.api(m, H + p, b, token);
  const M = new Model();
  const audit0 = (await api('GET', '/audit/verify')).body.last as number;
  const seq0 = (await api('GET', '/changes?since=0')).body.cursor as number;
  expect(seq0).toBe(0);
  let nameN = 0;
  let opN = 0;
  const clientId = `fuzz-${seed}`;
  const trace: string[] = [];
  const randDate = () => {
    const m = ri(1, 9);
    return `2026-${pad(m)}-${pad(chance(0.15) ? dim(2026, m) - ri(0, 2) : ri(1, dim(2026, m)))}`;
  };
  const randMonth = () => `2026-${pad(ri(1, 9))}`;

  const expectRes = (what: string, res: { status: number; body: any }, e: Expect, okStatus: number) => {
    const ctx = `[seed ${seed} op ${opN}] ${what}\n${trace.slice(-6).join('\n')}\n→ ${res.status} ${JSON.stringify(res.body)?.slice(0, 400)}`;
    bump(`rest:${what}:${e.code ?? 'ok'}`);
    if (e.code) {
      expect(res.status, ctx).toBe(HTTP[e.code]);
      expect(res.body?.error?.code, ctx).toBe(e.code);
    } else expect(res.status, ctx).toBe(okStatus);
  };
  const expectSync = (what: string, r: any, e: Expect & { gone?: boolean }) => {
    const ctx = `[seed ${seed} op ${opN}] sync ${what}\n${trace.slice(-6).join('\n')}\n→ ${JSON.stringify(r)?.slice(0, 400)}`;
    expect(r._cursor, `${ctx}\nsync cursor`).toBe(M.seq);
    bump(`sync:${what}:${e.code ?? (e.conflicts?.length ? 'merged' : 'applied')}`);
    if (e.code) {
      expect(r.status, ctx).toBe('rejected');
      expect(r.code, ctx).toBe(e.code);
    } else {
      expect(r.status, ctx).toBe(e.conflicts?.length ? 'merged' : 'applied');
      if (e.conflicts?.length) expect([...r.conflicts].sort(), ctx).toEqual([...e.conflicts].sort());
    }
  };
  const push = async (op: Ent) => {
    const body = { clientId, ops: [{ opId: `op${opN}`, ...op }] };
    const res = await api('POST', '/sync', body);
    expect(res.status).toBe(200);
    if (chance(0.1)) {
      // idempotent replay of the same (clientId, opId): stored result, nothing changes
      const again = await api('POST', '/sync', body);
      expect(again.body.results, `replay op${opN}`).toEqual(res.body.results);
      expect(again.body.cursor, `replay op${opN} cursor`).toBe(res.body.cursor);
    }
    return { ...res.body.results[0], _cursor: res.body.cursor };
  };

  const live = (t: string) => M.list(t);
  const splitsFor = (kind: string, amount: number) => {
    const cats = live('category').filter((c) => c.kind === kind);
    if (!cats.length) return null;
    const n = Math.min(cats.length, ri(1, 3), amount);
    const chosen: Ent[] = [];
    while (chosen.length < n) {
      const c = pick(cats);
      if (!chosen.includes(c)) chosen.push(c);
    }
    let rest = amount;
    return chosen.map((c, i) => {
      const a = i === n - 1 ? rest : ri(1, rest - (n - 1 - i));
      rest -= a;
      return { categoryId: c.id, amount: a };
    });
  };
  const txData = (): Ent | null => {
    const accs = live('account');
    if (!accs.length) return null;
    const type = chance(0.2) && accs.length > 1 ? 'transfer' : chance(0.3) ? 'income' : 'expense';
    const amount = ri(1, 20000);
    const a = pick(accs);
    if (type === 'transfer') {
      const b = pick(accs.filter((x) => x.id !== a.id));
      const d: Ent = { type, date: randDate(), accountId: a.id, toAccountId: b.id, amount, payee: pick(['', 'Move']), note: '' };
      if (a.currency !== b.currency || chance(0.2)) d.toAmount = a.currency === b.currency ? amount : ri(1, 30000);
      return d;
    }
    const splits = splitsFor(type, amount);
    if (!splits) return null;
    return { type, date: randDate(), accountId: a.id, amount, splits, payee: pick(['Shop', 'Cafe', 'Rent', '', 'Salary']), note: pick(['', 'n1', 'n2']) };
  };
  const txPatch = (t: Ent, consistent: boolean): Ent => {
    const r = rnd();
    if (r < 0.2) return { note: `note${ri(1, 99)}` };
    if (r < 0.35) return { payee: pick(['Shop', 'Cafe', 'X', '']) };
    if (r < 0.55) return { date: randDate() };
    if (t.type === 'transfer') {
      const from = M.get('account', t.accountId)!;
      const to = M.get('account', t.toAccountId)!;
      if (from.currency !== to.currency && chance(0.5)) return { toAmount: ri(1, 30000) };
      return { amount: ri(1, 20000) };
    }
    if (r < 0.7 && live('account').length > 1) return { accountId: pick(live('account')).id };
    const amount = ri(1, 20000);
    if (!consistent && chance(0.5)) return { amount };
    return { amount, splits: splitsFor(t.type, amount) ?? t.splits };
  };

  const ops: Array<[number, () => Promise<void>]> = [
    [6, async () => { // create account
      const dup = chance(0.1) && live('account').length > 0;
      const name = dup ? ` ${pick(live('account')).name.toUpperCase()} ` : `Acc${++nameN}`;
      const d = { name, currency: pick(['USD', 'USD', 'EUR', 'GBP']), openingBalance: ri(-5000, 50000) };
      const id = crypto.randomUUID();
      trace.push(`createAccount ${JSON.stringify(d)}`);
      if (chance(0.3)) expectSync('create account', await push({ entity: 'account', action: 'create', id, data: d }), M.create('account', id, d));
      else expectRes('create account', await api('POST', '/accounts', { id, ...d }), M.create('account', id, d), 201);
    }],
    [5, async () => { // create category
      const kind = chance(0.6) ? 'expense' : 'income';
      const dupOf = live('category').filter((c) => c.kind === kind);
      const name = chance(0.1) && dupOf.length ? pick(dupOf).name.toLowerCase() : `Cat${++nameN}`;
      const id = crypto.randomUUID();
      trace.push(`createCategory ${name} ${kind}`);
      expectRes('create category', await api('POST', '/categories', { id, name, kind }), M.create('category', id, { name, kind }), 201);
    }],
    [30, async () => { // create transaction
      const d = txData();
      if (!d) return;
      const id = chance(0.03) && live('transaction').length ? pick(live('transaction')).id : crypto.randomUUID();
      trace.push(`createTx ${id} ${JSON.stringify(d)}`);
      if (chance(0.35)) expectSync('create tx', await push({ entity: 'transaction', action: 'create', id, data: d }), M.create('transaction', id, d));
      else expectRes('create tx', await api('POST', '/transactions', { id, ...d }), M.create('transaction', id, d), 201);
    }],
    [12, async () => { // REST patch transaction
      const txs = live('transaction');
      if (!txs.length) return;
      const t = pick(txs);
      const p = txPatch(t, true);
      const r = rnd();
      const bv = r < 0.6 ? t.version : r < 0.8 ? undefined : t.version > 1 ? t.version - 1 : t.version + 1;
      trace.push(`patchTx ${t.id} v${t.version} bv=${bv} ${JSON.stringify(p)}`);
      const res = await api('PATCH', `/transactions/${t.id}`, bv === undefined ? p : { ...p, baseVersion: bv });
      expectRes('patch tx', res, M.update('transaction', t.id, p, { merge: false, baseVersion: bv }), 200);
      if (res.status === 200) expect(pTx(res.body)).toEqual(pTx(M.get('transaction', t.id)!));
    }],
    [12, async () => { // sync update transaction (field merge)
      const txs = live('transaction');
      if (!txs.length) return;
      const t = pick(txs);
      const p = txPatch(t, false);
      const bv = chance(0.05) ? t.version + 1 : ri(Math.max(1, t.version - 3), t.version);
      trace.push(`syncUpdateTx ${t.id} v${t.version} bv=${bv} ${JSON.stringify(p)}`);
      const r = await push({ entity: 'transaction', action: 'update', id: t.id, baseVersion: bv, data: p });
      const e = M.update('transaction', t.id, p, { merge: true, baseVersion: bv });
      expectSync('update tx', r, e);
      if (!e.code) expect(pTx(r.entity)).toEqual(pTx(M.get('transaction', t.id)!));
    }],
    [8, async () => { // concurrent edit: REST change, then a sync update from the older version (field merge)
      const txs = live('transaction');
      if (!txs.length) return;
      const t = pick(txs);
      const v0 = t.version;
      const p1 = pick([{ note: `rest${ri(1, 999)}` }, { payee: `P${ri(1, 999)}` }, { date: randDate() }]);
      trace.push(`concurrent REST ${t.id} ${JSON.stringify(p1)}`);
      expectRes('concurrent patch', await api('PATCH', `/transactions/${t.id}`, p1), M.update('transaction', t.id, p1, { merge: false }), 200);
      opN++;
      const p2: Ent = pick([{ note: `sync${ri(1, 999)}` }, { payee: `S${ri(1, 999)}` }, { note: `sync${ri(1, 999)}`, payee: `S${ri(1, 999)}` }, { date: randDate(), note: 'x' }]);
      trace.push(`concurrent sync ${t.id} bv=${v0} ${JSON.stringify(p2)}`);
      const r = await push({ entity: 'transaction', action: 'update', id: t.id, baseVersion: v0, data: p2 });
      const e = M.update('transaction', t.id, p2, { merge: true, baseVersion: v0 });
      expectSync('concurrent update', r, e);
      if (!e.code) expect(pTx(r.entity)).toEqual(pTx(M.get('transaction', t.id)!));
    }],
    [5, async () => { // multi-op sync batch: applied in order, each independently
      const ops: Ent[] = [];
      const exps: Array<Expect & { gone?: boolean }> = [];
      const n = ri(2, 6);
      for (let i = 0; i < n; i++) {
        const txs = live('transaction');
        const r = rnd();
        if (r < 0.5 || !txs.length) {
          const d = txData();
          if (!d) continue;
          const id = crypto.randomUUID();
          ops.push({ opId: `op${opN}.${i}`, entity: 'transaction', action: 'create', id, data: d });
          exps.push(M.create('transaction', id, d));
        } else if (r < 0.8) {
          const t = pick(txs);
          const p = txPatch(t, false);
          const bv = ri(Math.max(1, t.version - 2), t.version);
          ops.push({ opId: `op${opN}.${i}`, entity: 'transaction', action: 'update', id: t.id, baseVersion: bv, data: p });
          exps.push(M.update('transaction', t.id, p, { merge: true, baseVersion: bv }));
        } else {
          const t = pick(txs);
          ops.push({ opId: `op${opN}.${i}`, entity: 'transaction', action: 'delete', id: t.id, baseVersion: 1 });
          exps.push(M.remove('transaction', t.id));
        }
      }
      if (!ops.length) return;
      trace.push(`syncBatch ${JSON.stringify(ops).slice(0, 600)}`);
      const res = await api('POST', '/sync', { clientId, ops });
      expect(res.status).toBe(200);
      res.body.results.forEach((r: Ent, i: number) => expectSync(`batch[${i}] ${ops[i].action}`, { ...r, _cursor: M.seq }, exps[i]));
      expect(res.body.cursor, `[seed ${seed} op ${opN}] batch cursor`).toBe(M.seq);
    }],
    [7, async () => { // delete transaction
      const txs = live('transaction');
      if (!txs.length) return;
      const t = pick(txs);
      if (chance(0.5)) {
        const bv = chance(0.8) ? t.version : t.version + 1;
        trace.push(`deleteTx REST ${t.id} bv=${bv}`);
        expectRes('delete tx', await api('DELETE', `/transactions/${t.id}?baseVersion=${bv}`), M.remove('transaction', t.id, bv), 204);
      } else {
        trace.push(`deleteTx sync ${t.id}`);
        const r = await push({ entity: 'transaction', action: 'delete', id: t.id, baseVersion: 1 });
        expectSync('delete tx', r, M.remove('transaction', t.id));
        // deleting again: applied with entity null, no change
        opN++;
        const r2 = await push({ entity: 'transaction', action: 'delete', id: t.id, baseVersion: 1 });
        expect(r2).toMatchObject({ status: 'applied', entity: null });
      }
    }],
    [6, async () => { // put rate
      const cur = chance(0.05) ? 'USD' : pick(['EUR', 'GBP']);
      const date = randDate();
      const whole = ri(0, 2);
      const rate = `${whole}.${String(ri(whole === 0 ? 1 : 0, 999999)).padStart(6, '0').slice(0, ri(1, 6))}`;
      trace.push(`putRate ${cur} ${date} ${rate}`);
      const res = await api('PUT', `/rates/${cur}/${date}`, { rate });
      if (cur === 'USD' || /^0\.0*$/.test(rate)) return expectRes('put rate', res, { code: 'VALIDATION' }, 200);
      expectRes('put rate', res, {}, 200);
      const six = (() => {
        const [i, f = ''] = rate.split('.');
        return `${+i}.${f.padEnd(6, '0')}`;
      })();
      expect(res.body).toEqual({ currency: cur, date, rate: six });
      if (!M.rates.has(cur)) M.rates.set(cur, new Map());
      M.rates.get(cur)!.set(date, six);
    }],
    [2, async () => { // delete rate
      const all = [...M.rates.entries()].flatMap(([c, m]) => [...m.keys()].map((d) => [c, d] as const));
      if (!all.length || chance(0.2)) {
        trace.push('deleteRate missing');
        return expectRes('delete missing rate', await api('DELETE', `/rates/EUR/2025-01-0${ri(1, 9)}`), { code: 'NOT_FOUND' }, 204);
      }
      const [c, d] = pick(all);
      trace.push(`deleteRate ${c} ${d}`);
      expectRes('delete rate', await api('DELETE', `/rates/${c}/${d}`), {}, 204);
      M.rates.get(c)!.delete(d);
    }],
    [8, async () => { // put budget (REST) / create via sync
      const cats = live('category');
      if (!cats.length) return;
      const c = chance(0.9) ? pick(cats.filter((x) => x.kind === 'expense').concat(cats).slice(0, 999)) : pick(cats);
      const month = randMonth();
      const limit = ri(1, 30000);
      const rollover = chance(0.6);
      const id = `${month}:${c.id}`;
      trace.push(`putBudget ${id} ${limit} ${rollover}`);
      if (chance(0.25)) {
        const r = await push({ entity: 'budget', action: 'create', id, data: { month, categoryId: c.id, limit, rollover } });
        return expectSync('create budget', r, M.create('budget', id, { month, categoryId: c.id, limit, rollover }));
      }
      const res = await api('PUT', `/budgets/${month}/${c.id}`, { limit, rollover });
      const existing = M.get('budget', id);
      if (existing) {
        const next = { ...existing, limit, rollover };
        if (!same(next, existing)) M.record('budget', id, existing, { ...next, version: existing.version + 1 });
        expectRes('put budget', res, {}, 200);
      } else expectRes('put budget', res, M.create('budget', id, { month, categoryId: c.id, limit, rollover }), 200);
      if (res.status === 200) expect(pBud(res.body)).toEqual(pBud(M.get('budget', id)!));
    }],
    [2, async () => { // delete budget
      const bs = live('budget');
      if (!bs.length || chance(0.15)) {
        trace.push('deleteBudget missing');
        return expectRes('delete missing budget', await api('DELETE', `/budgets/2026-12/${crypto.randomUUID()}`), { code: 'NOT_FOUND' }, 204);
      }
      const b = pick(bs);
      trace.push(`deleteBudget ${b.id}`);
      if (chance(0.3)) expectSync('delete budget', await push({ entity: 'budget', action: 'delete', id: b.id, baseVersion: 1 }), M.remove('budget', b.id));
      else expectRes('delete budget', await api('DELETE', `/budgets/${b.month}/${b.categoryId}`), M.remove('budget', b.id), 204);
    }],
    [4, async () => { // create recurring
      const tpl = txData();
      if (!tpl) return;
      const { date: _d, ...template } = tpl;
      const startDate = randDate();
      const frequency = pick(['daily', 'weekly', 'monthly', 'monthly']);
      const interval = frequency === 'daily' ? ri(3, 20) : ri(1, 3);
      const endDate = chance(0.4) ? addDays(startDate, ri(0, 120)) : null;
      const d = { template, startDate, frequency, interval, endDate };
      const id = crypto.randomUUID();
      trace.push(`createRecurring ${JSON.stringify(d)}`);
      expectRes('create recurring', await api('POST', '/recurring', { id, ...d }), M.create('recurring', id, d), 201);
    }],
    [3, async () => { // run recurring
      const until = chance(0.3) ? '2026-09-30' : randDate();
      trace.push(`runRecurring ${until}`);
      const res = await api('POST', '/recurring/run', { until });
      expect(res.status).toBe(200);
      const exp = M.run(until);
      const got = res.body.created as Ent[];
      expect(got.map((t) => [t.date, t.recurringId]), `run ${until}`).toEqual(exp.map((x) => [x.date, x.rule]));
      exp.forEach((x, i) => {
        const tx = { id: got[i].id, ...x.tx };
        expect(pTx(got[i])).toEqual(pTx(tx));
        M.record('transaction', tx.id, null, tx);
      });
    }],
    [1, async () => { // delete recurring
      const rs = live('recurring');
      if (!rs.length) return;
      const r = pick(rs);
      trace.push(`deleteRecurring ${r.id}`);
      expectRes('delete recurring', await api('DELETE', `/recurring/${r.id}`), M.remove('recurring', r.id), 204);
    }],
    [3, async () => { // delete account
      const accs = live('account');
      if (!accs.length) return;
      const a = pick(accs);
      trace.push(`deleteAccount ${a.id}`);
      if (chance(0.3)) expectSync('delete account', await push({ entity: 'account', action: 'delete', id: a.id, baseVersion: 1 }), M.remove('account', a.id));
      else expectRes('delete account', await api('DELETE', `/accounts/${a.id}`), M.remove('account', a.id), 204);
    }],
    [3, async () => { // delete category (cascade budgets)
      const cats = live('category');
      if (!cats.length) return;
      const c = pick(cats);
      trace.push(`deleteCategory ${c.id}`);
      expectRes('delete category', await api('DELETE', `/categories/${c.id}`), M.remove('category', c.id), 204);
    }],
    [5, async () => { // patch account (REST or sync merge)
      const accs = live('account');
      if (!accs.length) return;
      const a = pick(accs);
      const p = chance(0.5) ? { openingBalance: ri(-5000, 50000) } : chance(0.85) ? { name: `Acc${++nameN}` } : { currency: a.currency === 'USD' ? 'EUR' : 'USD' };
      if (chance(0.5)) {
        const bv = ri(Math.max(1, a.version - 2), a.version);
        trace.push(`syncUpdateAccount ${a.id} v${a.version} bv=${bv} ${JSON.stringify(p)}`);
        expectSync('update account', await push({ entity: 'account', action: 'update', id: a.id, baseVersion: bv, data: p }), M.update('account', a.id, p, { merge: true, baseVersion: bv }));
      } else {
        const bv = chance(0.8) ? a.version : a.version + 1;
        trace.push(`patchAccount ${a.id} bv=${bv} ${JSON.stringify(p)}`);
        expectRes('patch account', await api('PATCH', `/accounts/${a.id}`, { ...p, baseVersion: bv }), M.update('account', a.id, p, { merge: false, baseVersion: bv }), 200);
      }
    }],
    [2, async () => { // patch category
      const cats = live('category');
      if (!cats.length) return;
      const c = pick(cats);
      const p = { name: `Cat${++nameN}` };
      trace.push(`patchCategory ${c.id} ${p.name}`);
      expectRes('patch category', await api('PATCH', `/categories/${c.id}`, p), M.update('category', c.id, p, { merge: false }), 200);
    }],
  ];
  const totalW = ops.reduce((s, [w]) => s + w, 0);

  const verify = async (label: string) => {
    const ctx = `[seed ${seed}] check after ${label}`;
    // accounts + balances
    const accs = await api('GET', '/accounts');
    expect(accs.body.map((a: Ent) => ({ ...pAcc(a), balance: a.balance })), `${ctx} accounts`).toEqual(M.byOrd('account').map((a) => ({ ...pAcc(a), balance: M.balance(a.id, null) })));
    for (const a of live('account').slice(0, 3)) {
      const asOf = randDate();
      const b = await api('GET', `/accounts/${a.id}/balance?asOf=${asOf}`);
      expect(b.body, `${ctx} balance asOf ${asOf}`).toEqual({ accountId: a.id, currency: a.currency, balance: M.balance(a.id, asOf) });
    }
    expect((await api('GET', '/categories')).body.map(pCat), `${ctx} categories`).toEqual(M.byOrd('category').map(pCat));
    expect((await api('GET', '/recurring')).body.map(pRec), `${ctx} recurring`).toEqual(M.byOrd('recurring').map(pRec));
    // transactions list order + a random filter
    expect((await api('GET', '/transactions')).body.map(pTx), `${ctx} transactions`).toEqual(M.txOrder().map(pTx));
    const from = randDate();
    const to = addDays(from, ri(0, 90));
    const acc = live('account').length ? pick(live('account')).id : null;
    const cat = live('category').length ? pick(live('category')).id : null;
    const qs = [`from=${from}`, `to=${to}`, acc && chance(0.5) ? `accountId=${acc}` : '', cat && chance(0.4) ? `categoryId=${cat}` : ''].filter(Boolean);
    const want = M.txOrder().filter(
      (t) =>
        t.date >= from && t.date <= to &&
        (!qs.some((x) => x.startsWith('accountId=')) || t.accountId === acc || t.toAccountId === acc) &&
        (!qs.some((x) => x.startsWith('categoryId=')) || t.splits.some((s: Ent) => s.categoryId === cat)),
    );
    expect((await api('GET', `/transactions?${qs.join('&')}`)).body.map((t: Ent) => t.id), `${ctx} transactions?${qs.join('&')}`).toEqual(want.map((t) => t.id));
    // reports (with RATE_MISSING expectations)
    const report = async (path: string, compute: () => unknown, pickBody: (b: any) => unknown) => {
      let exp: unknown;
      let miss: MissingRate | null = null;
      try {
        exp = compute();
      } catch (e) {
        if (!(e instanceof MissingRate)) throw e;
        miss = e;
      }
      const res = await api('GET', path);
      bump(`report:${path.split('?')[0]}:${miss ? 'RATE_MISSING' : 'ok'}`);
      if (miss) {
        expect(res.status, `${ctx} ${path} ${JSON.stringify(res.body).slice(0, 300)}`).toBe(422);
        expect(res.body.error, `${ctx} ${path}`).toMatchObject({ code: 'RATE_MISSING', currency: miss.currency, date: miss.date });
      } else {
        expect(res.status, `${ctx} ${path} ${JSON.stringify(res.body).slice(0, 300)}`).toBe(200);
        expect(pickBody(res.body), `${ctx} ${path}`).toEqual(exp);
      }
    };
    for (const m of [randMonth(), randMonth()]) {
      await report(`/budgets?month=${m}`, () => M.budgets(m).map((b) => ({ ...pBud(b), spent: b.spent, carryIn: b.carryIn, available: b.available, remaining: b.remaining, over: b.over })),
        (b) => b.map((x: Ent) => ({ ...pBud(x), spent: x.spent, carryIn: x.carryIn, available: x.available, remaining: x.remaining, over: x.over })));
      await report(`/reports/categories?month=${m}`, () => M.categoriesReport(m), (b) => b.categories);
    }
    const f1 = randMonth();
    await report(`/reports/cashflow?from=2026-01&to=2026-09`, () => M.cashflow('2026-01', '2026-09'), (b) => b.months);
    await report(`/reports/cashflow?from=${f1}&to=2026-10`, () => M.cashflow(f1, '2026-10'), (b) => b.months);
    await report(`/reports/networth?from=2025-12&to=2026-09`, () => M.networth('2025-12', '2026-09'), (b) => b.months);
    await report(`/reports/networth?from=${f1}&to=2026-09`, () => M.networth(f1, '2026-09'), (b) => b.months);
    // changes: cursor == number of changes (gap-free), one row per entity with its latest seq and state
    const ch = await api('GET', '/changes?since=0');
    expect(ch.body.cursor, `${ctx} cursor`).toBe(M.seq);
    const seqs = ch.body.changes.map((c: Ent) => c.seq);
    expect(seqs, `${ctx} changes ascending`).toEqual([...seqs].sort((a, b) => a - b));
    const wantCh = [...M.last.entries()].sort((a, b) => a[1].seq - b[1].seq).map(([k, v]) => {
      const [entity, ...rest] = k.split(':');
      return { seq: v.seq, entity, id: rest.join(':'), deleted: v.deleted };
    });
    expect(ch.body.changes.map((c: Ent) => ({ seq: c.seq, entity: c.entity, id: c.id, deleted: c.deleted })), `${ctx} changes`).toEqual(wantCh);
    for (const c of ch.body.changes) if (!c.deleted) expect(PROJ[c.entity](c.data), `${ctx} change data ${c.entity}`).toEqual(PROJ[c.entity](M.get(c.entity, c.id)!));
    const since = ri(0, M.seq);
    const part = await api('GET', `/changes?since=${since}`);
    expect(part.body.changes.map((c: Ent) => c.seq), `${ctx} changes since ${since}`).toEqual(wantCh.filter((c) => c.seq > since).map((c) => c.seq));
    // audit
    const av = await api('GET', '/audit/verify');
    expect(av.body, `${ctx} audit verify`).toEqual({ ok: true, last: audit0 + M.seq });
    // snapshot at a random seq (and at the current one)
    for (const s of [ri(0, M.seq), M.seq]) {
      const st = M.stateAt(s);
      const snap = await api('GET', `/snapshot?seq=${s}`);
      expect(snap.status, `${ctx} snapshot ${s}`).toBe(200);
      const sb = snap.body;
      expect(sb.seq).toBe(s);
      expect(sb.accounts.map((a: Ent) => ({ ...pAcc(a), balance: a.balance })), `${ctx} snapshot ${s} accounts`).toEqual(
        M.byOrd('account', st).map((a) => ({ ...pAcc(a), balance: M.balance(a.id, null, st) })),
      );
      expect(sb.categories.map(pCat), `${ctx} snapshot ${s} categories`).toEqual(M.byOrd('category', st).map(pCat));
      expect(sb.transactions.map(pTx), `${ctx} snapshot ${s} transactions`).toEqual(M.txOrder(st).map(pTx));
      expect(sb.budgets.map(pBud), `${ctx} snapshot ${s} budgets`).toEqual([...st.entries()].filter(([k]) => k.startsWith('budget:')).map(([, b]) => b).sort((a, b) => (a.id < b.id ? -1 : 1)).map(pBud));
      expect(sb.recurring.map(pRec), `${ctx} snapshot ${s} recurring`).toEqual(M.byOrd('recurring', st).map(pRec));
    }
  };

  // seed a minimal world so most ops have targets
  for (const [name, kind] of [['Food', 'expense'], ['Fun', 'expense'], ['Salary', 'income']] as const) {
    const id = crypto.randomUUID();
    expectRes('seed cat', await api('POST', '/categories', { id, name, kind }), M.create('category', id, { name, kind }), 201);
  }
  for (const [name, currency] of [['Cash', 'USD'], ['Euro', 'EUR'], ['Pound', 'GBP']] as const) {
    const id = crypto.randomUUID();
    const d = { name, currency, openingBalance: 1000 };
    expectRes('seed acc', await api('POST', '/accounts', { id, ...d }), M.create('account', id, d), 201);
  }
  await api('PUT', '/rates/EUR/2026-01-01', { rate: '1.100000' });
  M.rates.set('EUR', new Map([['2026-01-01', '1.100000']]));
  // GBP only from mid-January: earlier GBP activity exercises RATE_MISSING
  await api('PUT', '/rates/GBP/2026-01-15', { rate: '1.250000' });
  M.rates.set('GBP', new Map([['2026-01-15', '1.250000']]));

  for (let i = 0; i < nOps; i++) {
    opN++;
    let r = rnd() * totalW;
    const op = ops.find(([w]) => (r -= w) < 0)![1];
    await op();
    if ((i + 1) % batch === 0 || i === nOps - 1) await verify(`op ${opN}`);
  }
}

describe('reference-model fuzz (SPEC core)', () => {
  afterAll(() => {
    if (process.env.FUZZ_STATS) console.log(JSON.stringify(stats, null, 1));
  });
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`seed ${seed}`, async () => {
      await scenario(seed, 220, 22);
    }, 60000);
  }
});

/** Applying rules to a transaction state (RULES.md §2). */
import { q } from '../../db.js';
import { isDate, isoWeekday } from '../../core/dates.js';
import type { ReadCtx } from '../../core/registry.js';
import { getEntity } from '../../core/store.js';
import type { Action, Condition, Rule } from './rule.js';
import { cachedRegex } from './regex.js';

/** Transaction-like state rules operate on (fields may be raw client input). */
export interface TxnState {
  type?: unknown;
  date?: unknown;
  accountId?: unknown;
  amount?: unknown;
  splits?: unknown;
  payee?: unknown;
  note?: unknown;
  tags?: unknown;
  [k: string]: unknown;
}

const ctxCache = new WeakMap<object, { stamp: string; rules: Rule[] }>();

/** Enabled rules in application order (priority asc, then creation order). Cached per context. */
export function enabledRules(c: ReadCtx): Rule[] {
  const st = q(c.db, `SELECT count(*) AS n, max(seq) AS s FROM ent WHERE hid = ? AND type = 'rule'`).get(c.hid) as { n: number; s: number | null };
  const stamp = `${st.n}:${st.s}`;
  const hit = ctxCache.get(c);
  if (hit && hit.stamp === stamp) return hit.rules;
  const rows = q(c.db, `SELECT data FROM ent WHERE hid = ? AND type = 'rule' AND deleted = 0 ORDER BY ord`).all(c.hid) as Array<{ data: string }>;
  const rules = rows
    .map((r) => JSON.parse(r.data) as Rule)
    .filter((r) => r.enabled)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.priority - b.r.priority || a.i - b.i)
    .map((x) => x.r);
  ctxCache.set(c, { stamp, rules });
  return rules;
}

function s(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function condMatches(cd: Condition, t: TxnState): boolean {
  switch (cd.field) {
    case 'payee':
    case 'note': {
      const raw = s(t[cd.field]);
      if (cd.op === 'regex') {
        const re = cachedRegex(cd.value);
        return re.ok ? re.test(raw) : false;
      }
      const f = raw.trim().toLowerCase();
      const v = cd.value.trim().toLowerCase();
      if (cd.op === 'eq') return f === v;
      if (cd.op === 'contains') return f.includes(v);
      return f.startsWith(v);
    }
    case 'amount': {
      const a = t.amount;
      if (typeof a !== 'number') return false;
      switch (cd.op) {
        case 'eq': return a === cd.value;
        case 'gt': return a > cd.value;
        case 'gte': return a >= cd.value;
        case 'lt': return a < cd.value;
        case 'lte': return a <= cd.value;
      }
      return false;
    }
    case 'type':
      return t.type === cd.value;
    case 'accountId':
      return t.accountId === cd.value;
    case 'weekday':
      return typeof t.date === 'string' && isDate(t.date) && cd.value.includes(isoWeekday(t.date));
  }
  return false;
}

function categoryKind(c: ReadCtx, id: string): string | null {
  const cat = getEntity(c.db, c.hid, 'category', id);
  return cat ? cat.kind : null;
}

function tagsOf(t: TxnState): string[] {
  return Array.isArray(t.tags) ? (t.tags as unknown[]).map((x) => (typeof x === 'string' ? x.trim().toLowerCase() : (x as string))) : [];
}

function applyAction(c: ReadCtx, a: Action, t: TxnState): TxnState {
  const isIE = t.type === 'income' || t.type === 'expense';
  switch (a.type) {
    case 'setCategory': {
      if (!isIE || categoryKind(c, a.categoryId) !== t.type) return t;
      return { ...t, splits: [{ categoryId: a.categoryId, amount: t.amount }] };
    }
    case 'splitPercent': {
      if (!isIE || typeof t.amount !== 'number' || !Number.isSafeInteger(t.amount)) return t;
      if (a.parts.some((p) => categoryKind(c, p.categoryId) !== t.type)) return t;
      const amount = t.amount;
      const amounts = a.parts.map((p) => Math.floor((amount * p.percent) / 100));
      let rest = amount - amounts.reduce((x, y) => x + y, 0);
      let maxI = 0;
      a.parts.forEach((p, i) => {
        if (p.percent > a.parts[maxI].percent) maxI = i;
      });
      amounts[maxI] += rest;
      rest = 0;
      const splits = a.parts.map((p, i) => ({ categoryId: p.categoryId, amount: amounts[i] })).filter((x) => x.amount > 0);
      return { ...t, splits };
    }
    case 'setPayee':
      return { ...t, payee: a.value };
    case 'addTag': {
      const tags = tagsOf(t);
      if (tags.includes(a.tag)) return t;
      return { ...t, tags: [...tags, a.tag].sort() };
    }
    case 'removeTag': {
      const tags = tagsOf(t);
      if (!tags.includes(a.tag)) return t;
      return { ...t, tags: tags.filter((x) => x !== a.tag) };
    }
    case 'appendNote':
      return { ...t, note: (s(t.note) + a.text).slice(0, 200) };
  }
  return t;
}

/** Applies the given rules in order; returns the new state (same object if no rule matched). */
export function applyRules(c: ReadCtx, rules: Rule[], state: TxnState): TxnState {
  let t = state;
  for (const r of rules) {
    if (!r.conditions.every((cd) => condMatches(cd, t))) continue;
    for (const a of r.actions) t = applyAction(c, a, t);
    if (r.stop) break;
  }
  return t;
}

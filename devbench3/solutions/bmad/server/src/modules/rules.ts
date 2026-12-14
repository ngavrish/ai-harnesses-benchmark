/**
 * RULES.md §1–3: tags listing, auto-categorization rules (entity `rule`), rule engine on transaction create,
 * `POST H/rules/apply`.
 */
import { db } from '../db.js';
import { route, ok } from '../http.js';
import { invalid } from '../lib/errors.js';
import { isInt, isObj, isoWeekday, isValidDate, reqDate, reqName, type Obj } from '../lib/validate.js';
import { getRegex, MAX_PATTERN } from '../lib/regex.js';
import { accountVisible, reloadHousehold, requireWriter, type Ctx } from '../context.js';
import { changedFields, countEnt, defineEntity, listEnt, loadEnt, writeEnt } from '../store.js';
import { addInUse, setRulesEngine } from '../hooks.js';
import { checkLimit } from '../plan.js';
import { restEntity } from '../routes/rest.js';
import { visibleAccSql } from '../routes/core.js';
import { TAG_RE, transactionDef } from '../entities/transaction.js';

type Cond = { field: string; op: string; value: unknown };
type Action = Obj & { type: string };

const STR_OPS = ['eq', 'contains', 'startsWith', 'regex'];
const AMOUNT_OPS = ['eq', 'gt', 'gte', 'lt', 'lte'];

function normTag(v: unknown): string {
  if (typeof v !== 'string') invalid('tag must be a string');
  const t = v.trim().toLowerCase();
  if (!TAG_RE.test(t)) invalid(`invalid tag ${v}`);
  return t;
}

function normCondition(c: unknown): Cond {
  if (!isObj(c)) invalid('condition must be an object');
  const { field, op, value } = c;
  switch (field) {
    case 'payee':
    case 'note':
      if (typeof op !== 'string' || !STR_OPS.includes(op)) invalid(`bad op for ${field}`);
      if (typeof value !== 'string') invalid('condition value must be a string');
      if (op === 'regex') {
        if (value.length > MAX_PATTERN) invalid('regex too long');
        getRegex(value);
      } else if (value.length > 100) invalid('condition value too long');
      return { field, op, value };
    case 'amount':
      if (typeof op !== 'string' || !AMOUNT_OPS.includes(op)) invalid('bad op for amount');
      if (!isInt(value) || value < 0) invalid('amount value must be an integer >= 0');
      return { field, op, value };
    case 'type':
      if (op !== 'eq') invalid('bad op for type');
      if (value !== 'income' && value !== 'expense' && value !== 'transfer') invalid('bad type value');
      return { field, op, value };
    case 'accountId':
      if (op !== 'eq') invalid('bad op for accountId');
      if (typeof value !== 'string' || !value) invalid('accountId value must be a string');
      return { field, op, value };
    case 'weekday': {
      if (op !== 'in') invalid('bad op for weekday');
      if (!Array.isArray(value) || value.length < 1 || value.length > 7) invalid('weekday value must be a non-empty array');
      for (const d of value) if (!isInt(d) || d < 1 || d > 7) invalid('weekday must be 1..7');
      return { field, op, value: [...value] };
    }
    default:
      invalid('unknown condition field');
  }
}

function normAction(a: unknown): Action {
  if (!isObj(a)) invalid('action must be an object');
  switch (a.type) {
    case 'setCategory':
      if (typeof a.categoryId !== 'string' || !a.categoryId) invalid('categoryId required');
      return { type: a.type, categoryId: a.categoryId };
    case 'splitPercent': {
      if (!Array.isArray(a.parts) || a.parts.length < 1 || a.parts.length > 20) invalid('parts must have 1..20 items');
      const seen = new Set<string>();
      let sum = 0;
      const parts = a.parts.map((p: unknown) => {
        if (!isObj(p)) invalid('part must be an object');
        if (typeof p.categoryId !== 'string' || !p.categoryId) invalid('part categoryId required');
        if (!isInt(p.percent) || p.percent <= 0) invalid('percent must be an integer > 0');
        if (seen.has(p.categoryId)) invalid('duplicate categoryId in parts');
        seen.add(p.categoryId);
        sum += p.percent;
        return { categoryId: p.categoryId, percent: p.percent };
      });
      if (sum !== 100) invalid('percents must sum to 100');
      return { type: a.type, parts };
    }
    case 'setPayee':
      if (typeof a.value !== 'string' || a.value.length > 100) invalid('payee value must be a string up to 100 chars');
      return { type: a.type, value: a.value };
    case 'addTag':
    case 'removeTag':
      return { type: a.type, tag: normTag(a.tag) };
    case 'appendNote':
      if (typeof a.text !== 'string') invalid('text must be a string'); // the resulting note is cut to 200
      return { type: a.type, text: a.text };
    default:
      invalid('unknown action type');
  }
}

function optBoolField(v: unknown, name: string, def: boolean): boolean {
  if (v === undefined || v === null) return def;
  if (typeof v !== 'boolean') invalid(`${name} must be a boolean`);
  return v;
}

function ruleAccounts(r: Obj): string[] {
  return (r.conditions as Cond[]).filter((c) => c.field === 'accountId').map((c) => c.value as string);
}

function ruleCategories(r: Obj): string[] {
  const out: string[] = [];
  for (const a of r.actions as Action[]) {
    if (a.type === 'setCategory') out.push(a.categoryId);
    if (a.type === 'splitPercent') for (const p of a.parts) out.push(p.categoryId);
  }
  return out;
}

export const ruleDef = defineEntity({
  type: 'rule',
  plural: 'rules',
  snapshot: true,
  undoable: true,
  normalize(_ctx, input) {
    const name = reqName(input.name);
    if (!isInt(input.priority) || input.priority < 0 || input.priority > 1000) invalid('priority must be an integer 0..1000');
    const enabled = optBoolField(input.enabled, 'enabled', true);
    const stop = optBoolField(input.stop, 'stop', false);
    if (!Array.isArray(input.conditions) || input.conditions.length < 1 || input.conditions.length > 10) invalid('conditions must have 1..10 items');
    if (!Array.isArray(input.actions) || input.actions.length < 1 || input.actions.length > 10) invalid('actions must have 1..10 items');
    const conditions = input.conditions.map(normCondition);
    const actions = input.actions.map(normAction);
    return { name, priority: input.priority, enabled, stop, conditions, actions };
  },
  refs(ctx, next) {
    // RULES.md: non-existent references are VALIDATION (invisible account = non-existent, ACCESS.md)
    for (const a of ruleAccounts(next)) {
      if (!loadEnt(ctx.hid, 'account', a) || !accountVisible(ctx, a)) invalid('condition account does not exist');
    }
    for (const c of ruleCategories(next)) {
      if (!loadEnt(ctx.hid, 'category', c)) invalid('action category does not exist');
    }
  },
  conflicts(ctx, prev) {
    if (!prev) checkLimit(ctx, 'rules', countEnt(ctx.hid, 'rule'));
  },
  visible(ctx, data) {
    return ruleAccounts(data).every((a) => accountVisible(ctx, a));
  },
  sort: (a, b) => a.priority - b.priority,
  remapIds(data, map) {
    return {
      ...data,
      conditions: (data.conditions as Cond[]).map((c) => (c.field === 'accountId' ? { ...c, value: map(c.value as string) } : c)),
      actions: (data.actions as Action[]).map((a) => {
        if (a.type === 'setCategory') return { ...a, categoryId: map(a.categoryId) };
        if (a.type === 'splitPercent') return { ...a, parts: a.parts.map((p: Obj) => ({ ...p, categoryId: map(p.categoryId) })) };
        return a;
      }),
    };
  },
});

// ---------------- engine ----------------

/** enabled rules in application order (priority, then creation order); cached per request by rule change seq */
function enabledRules(ctx: Ctx): Obj[] {
  // (hid, type) prefix of the primary key; MAX(seq) would make SQLite walk ent_seq over every entity of the household
  let mark = 0;
  for (const r of db().all<{ seq: number }>("SELECT seq FROM ent WHERE hid = ? AND type = 'rule'", ctx.hid)) if (r.seq > mark) mark = r.seq;
  const cached = ctx.scratch.get('rules:list') as { mark: number; rules: Obj[] } | undefined;
  if (cached && cached.mark === mark) return cached.rules;
  const rules = listEnt(ctx.hid, 'rule').filter((r) => r.enabled);
  rules.sort((a, b) => a.priority - b.priority); // stable: creation order on ties
  ctx.scratch.set('rules:list', { mark, rules });
  return rules;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function condMatches(c: Cond, t: Obj): boolean {
  switch (c.field) {
    case 'payee':
    case 'note': {
      const s = str(t[c.field]);
      const v = c.value as string;
      if (c.op === 'regex') return getRegex(v).test(s);
      const a = s.trim().toLowerCase(), b = v.trim().toLowerCase();
      if (c.op === 'eq') return a === b;
      if (c.op === 'contains') return a.includes(b);
      return a.startsWith(b);
    }
    case 'amount': {
      if (!isInt(t.amount)) return false;
      const a = t.amount, v = c.value as number;
      switch (c.op) {
        case 'eq':
          return a === v;
        case 'gt':
          return a > v;
        case 'gte':
          return a >= v;
        case 'lt':
          return a < v;
        default:
          return a <= v;
      }
    }
    case 'type':
      return t.type === c.value;
    case 'accountId':
      return t.accountId === c.value;
    case 'weekday':
      return isValidDate(t.date) && (c.value as number[]).includes(isoWeekday(t.date));
  }
  return false;
}

function canSplit(t: Obj): boolean {
  return (t.type === 'income' || t.type === 'expense') && isInt(t.amount) && t.amount > 0;
}

function tagKey(x: unknown): string | null {
  return typeof x === 'string' ? x.trim().toLowerCase() : null;
}

function applyAction(ctx: Ctx, a: Action, t: Obj): void {
  switch (a.type) {
    case 'setCategory': {
      if (!canSplit(t)) return;
      const cat = loadEnt(ctx.hid, 'category', a.categoryId);
      if (!cat || cat.kind !== t.type) return;
      t.splits = [{ categoryId: a.categoryId, amount: t.amount }];
      return;
    }
    case 'splitPercent': {
      if (!canSplit(t)) return;
      const parts = a.parts as { categoryId: string; percent: number }[];
      for (const p of parts) {
        const cat = loadEnt(ctx.hid, 'category', p.categoryId);
        if (!cat || cat.kind !== t.type) return;
      }
      const amount = t.amount as number;
      const amounts = parts.map((p) => Math.floor((amount * p.percent) / 100));
      const rem = amount - amounts.reduce((x, y) => x + y, 0);
      let best = 0;
      parts.forEach((p, i) => {
        if (p.percent > parts[best].percent) best = i;
      });
      amounts[best] += rem;
      t.splits = parts.map((p, i) => ({ categoryId: p.categoryId, amount: amounts[i] }));
      return;
    }
    case 'setPayee':
      t.payee = a.value;
      return;
    case 'addTag': {
      const tags = Array.isArray(t.tags) ? [...t.tags] : [];
      if (!tags.some((x) => tagKey(x) === a.tag)) tags.push(a.tag);
      t.tags = tags;
      return;
    }
    case 'removeTag':
      if (Array.isArray(t.tags)) t.tags = t.tags.filter((x: unknown) => tagKey(x) !== a.tag);
      return;
    case 'appendNote':
      t.note = (str(t.note) + a.text).slice(0, 200);
      return;
  }
}

/** Apply rules to a transaction-shaped object. Returns the new object, or null when no rule matched. */
export function runRules(ctx: Ctx, input: Obj, rules = enabledRules(ctx)): Obj | null {
  let t: Obj | null = null;
  for (const r of rules) {
    const cur = t ?? input;
    if (!(r.conditions as Cond[]).every((c) => condMatches(c, cur))) continue;
    if (!t) t = structuredClone(input);
    for (const a of r.actions as Action[]) applyAction(ctx, a, t);
    if (r.stop) break;
  }
  return t;
}

function stripMeta(t: Obj): Obj {
  const { id: _i, version: _v, ...rest } = t;
  return rest;
}

// ---------------- routes ----------------

export function register(): void {
  const H = '/api/households/:hid';

  setRulesEngine((ctx, input) => {
    // no rule matched (or engine failure) -> the request data unchanged
    try {
      return runRules(ctx, input) ?? input;
    } catch {
      return input;
    }
  });
  addInUse('account', (ctx, id) => listEnt(ctx.hid, 'rule').some((r) => ruleAccounts(r).includes(id)));
  addInUse('category', (ctx, id) => listEnt(ctx.hid, 'rule').some((r) => ruleCategories(r).includes(id)));

  route('POST', `${H}/rules/apply`, (r) => {
    const ctx = r.ctx;
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const from = reqDate(b.from, 'from');
    const to = reqDate(b.to, 'to');
    if (from > to) invalid('from must be <= to');
    const dryRun = optBoolField(b.dryRun, 'dryRun', true);
    if (!dryRun) requireWriter(ctx);
    // async route: a dry run reads a snapshot without taking the write lock; a real run is one BEGIN IMMEDIATE
    // transaction (all-or-nothing)
    const run = () => {
      reloadHousehold(ctx);
      const vis = visibleAccSql(ctx);
      const rows = db().all<{ data: string }>(
        `SELECT e.data AS data FROM txi t JOIN ent e ON e.hid = t.hid AND e.type = 'transaction' AND e.id = t.id
         WHERE t.hid = ? AND t.date >= ? AND t.date <= ?${vis.sql} ORDER BY t.date DESC, t.ord DESC`,
        ctx.hid, from, to, ...vis.params,
      );
      const rules = enabledRules(ctx);
      const matched: Obj[] = [];
      if (rules.length === 0) return ok({ matched });
      const prevSource = ctx.source;
      ctx.source = 'rules';
      try {
        for (const row of rows) {
          const tx = JSON.parse(row.data) as Obj;
          if (!transactionDef.writable!(ctx, tx)) continue;
          const ruled = runRules(ctx, tx, rules);
          if (!ruled) continue;
          let data: Obj;
          try {
            data = transactionDef.normalize(ctx, stripMeta(ruled), tx);
            transactionDef.refs!(ctx, data, tx);
          } catch {
            continue; // result would be invalid -> transaction stays unchanged
          }
          if (changedFields(stripMeta(tx), data).length === 0) continue;
          let after: Obj;
          if (dryRun) {
            after = { id: tx.id, ...data, version: tx.version + 1 };
          } else {
            transactionDef.guard!(ctx, tx, data); // PERIOD_CLOSED / RECONCILED aborts the whole request
            after = writeEnt(ctx, 'transaction', tx.id, data)!.next!;
          }
          matched.push({ transactionId: tx.id, before: tx, after });
        }
      } finally {
        ctx.source = prevSource;
      }
      return ok({ matched });
    };
    return dryRun ? db().read(run) : db().immediate(run);
  }, { async: true });

  restEntity('rule', 'rules');

  route('GET', `${H}/tags`, (r) => {
    const ctx = r.ctx;
    const vis = visibleAccSql(ctx);
    const rows = db().all<{ tags: string; c: number }>(
      `SELECT t.tags AS tags, COUNT(*) AS c FROM txi t WHERE t.hid = ? AND t.tags <> '||'${vis.sql} GROUP BY t.tags`,
      ctx.hid, ...vis.params,
    );
    const counts = new Map<string, number>();
    for (const row of rows) {
      for (const tag of row.tags.split('|')) if (tag) counts.set(tag, (counts.get(tag) ?? 0) + row.c);
    }
    const out = [...counts.entries()].map(([tag, count]) => ({ tag, count }));
    out.sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
    return ok(out);
  });
}

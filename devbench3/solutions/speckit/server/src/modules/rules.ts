import { route } from '../core/http.js';
import { all, iterate, savepoint } from '../core/db.js';
import { ApiError, validation } from '../core/errors.js';
import { isDate, isoWeekday } from '../core/dates.js';
import { isInt, isObj, eqJson } from '../core/util.js';
import { compileRegex, type CompiledRegex } from '../core/regex.js';
import { accountVisible, requireWriter, type Ctx } from '../core/ctx.js';
import { getLive, listLive, countLive, TX } from '../store/store.js';
import { crud } from './crud.js';
import { defineEntity, hooks, def } from '../domain/registry.js';
import { normalizeTags } from '../domain/core.js';
import { updateEntity } from '../domain/ops.js';
import { hctx } from './households.js';
import { visibilitySql } from './entities-rest.js';

const TEXT_OPS = ['eq', 'contains', 'startsWith', 'regex'];
const NUM_OPS = ['eq', 'gt', 'gte', 'lt', 'lte'];
const regexCache = new Map<string, CompiledRegex>();
function rx(p: string): CompiledRegex {
  let r = regexCache.get(p);
  if (!r) {
    r = compileRegex(p);
    if (regexCache.size > 1000) regexCache.clear();
    regexCache.set(p, r);
  }
  return r;
}

function normCondition(ctx: Ctx, c: any): any {
  if (!isObj(c)) validation('condition must be an object');
  const { field, op, value } = c;
  if (field === 'payee' || field === 'note') {
    if (!TEXT_OPS.includes(op)) validation('invalid op');
    if (typeof value !== 'string' || value.length > (op === 'regex' ? 200 : 100)) validation('invalid value');
    if (op === 'regex') {
      try {
        compileRegex(value);
      } catch {
        validation('invalid regex');
      }
    }
    return { field, op, value };
  }
  if (field === 'amount') {
    if (!NUM_OPS.includes(op)) validation('invalid op');
    if (!isInt(value) || value < 0) validation('amount value must be integer >= 0');
    return { field, op, value };
  }
  if (field === 'type') {
    if (op !== 'eq' || !['income', 'expense', 'transfer'].includes(value)) validation('invalid type condition');
    return { field, op, value };
  }
  if (field === 'accountId') {
    if (op !== 'eq' || typeof value !== 'string') validation('invalid accountId condition');
    if (!getLive(ctx.hid, 'account', value) || !accountVisible(ctx, value)) validation('account does not exist');
    return { field, op, value };
  }
  if (field === 'weekday') {
    if (op !== 'in' || !Array.isArray(value) || value.length === 0 || value.some((v) => !isInt(v) || v < 1 || v > 7)) validation('invalid weekday condition');
    return { field, op, value: [...value] };
  }
  validation('invalid condition field');
}

function normAction(ctx: Ctx, a: any): any {
  if (!isObj(a)) validation('action must be an object');
  switch (a.type) {
    case 'setCategory':
      if (typeof a.categoryId !== 'string' || !getLive(ctx.hid, 'category', a.categoryId)) validation('category does not exist');
      return { type: a.type, categoryId: a.categoryId };
    case 'splitPercent': {
      if (!Array.isArray(a.parts) || a.parts.length < 1 || a.parts.length > 20) validation('parts required');
      let sum = 0;
      const seen = new Set<string>();
      const parts = a.parts.map((p: any) => {
        if (!isObj(p) || typeof p.categoryId !== 'string' || !isInt(p.percent) || p.percent <= 0) validation('invalid part');
        if (!getLive(ctx.hid, 'category', p.categoryId)) validation('category does not exist');
        if (seen.has(p.categoryId)) validation('duplicate category');
        seen.add(p.categoryId);
        sum += p.percent;
        return { categoryId: p.categoryId, percent: p.percent };
      });
      if (sum !== 100) validation('percents must sum to 100');
      return { type: a.type, parts };
    }
    case 'setPayee':
      if (typeof a.value !== 'string' || a.value.length > 100) validation('invalid payee');
      return { type: a.type, value: a.value };
    case 'addTag':
    case 'removeTag': {
      if (typeof a.tag !== 'string') validation('tag required');
      const t = normalizeTags([a.tag])[0];
      return { type: a.type, tag: t };
    }
    case 'appendNote':
      if (typeof a.text !== 'string' || a.text.length > 200) validation('invalid text');
      return { type: a.type, text: a.text };
  }
  validation('invalid action type');
}

defineEntity({
  type: 'rule',
  syncable: true,
  fields: ['name', 'priority', 'enabled', 'stop', 'conditions', 'actions'],
  normalize(ctx, o) {
    if (typeof o.name !== 'string') validation('name required');
    const name = o.name.trim();
    if (name.length < 1 || name.length > 50) validation('name must be 1-50 characters');
    if (!isInt(o.priority) || o.priority < 0 || o.priority > 1000) validation('priority must be 0-1000');
    const enabled = o.enabled === undefined ? true : o.enabled;
    const stop = o.stop === undefined ? false : o.stop;
    if (typeof enabled !== 'boolean' || typeof stop !== 'boolean') validation('enabled/stop must be boolean');
    if (!Array.isArray(o.conditions) || o.conditions.length < 1 || o.conditions.length > 10) validation('conditions must have 1-10 items');
    if (!Array.isArray(o.actions) || o.actions.length < 1 || o.actions.length > 10) validation('actions must have 1-10 items');
    return {
      name,
      priority: o.priority,
      enabled,
      stop,
      conditions: o.conditions.map((c: any) => normCondition(ctx, c)),
      actions: o.actions.map((a: any) => normAction(ctx, a)),
    };
  },
  createLimit(ctx) {
    hooks.checkLimit(ctx, 'rules', countLive(ctx.hid, 'rule'));
  },
  visible: (ctx, r) => r.conditions.every((c: any) => c.field !== 'accountId' || accountVisible(ctx, c.value)),
});

function textField(v: unknown): string {
  return String(v ?? '');
}

export function condMatches(c: any, t: any): boolean {
  switch (c.field) {
    case 'payee':
    case 'note': {
      const raw = textField(t[c.field]);
      if (c.op === 'regex') return rx(c.value).test(raw);
      const f = raw.trim().toLowerCase();
      const v = String(c.value).trim().toLowerCase();
      if (c.op === 'eq') return f === v;
      if (c.op === 'contains') return f.includes(v);
      return f.startsWith(v);
    }
    case 'amount': {
      const a = t.amount;
      if (typeof a !== 'number') return false;
      switch (c.op) {
        case 'eq': return a === c.value;
        case 'gt': return a > c.value;
        case 'gte': return a >= c.value;
        case 'lt': return a < c.value;
        default: return a <= c.value;
      }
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

export function applyAction(ctx: Ctx, a: any, t: any): void {
  switch (a.type) {
    case 'setCategory': {
      if (t.type !== 'income' && t.type !== 'expense') return;
      const c = getLive(ctx.hid, 'category', a.categoryId);
      if (!c || c.kind !== t.type) return;
      if (typeof t.amount !== 'number') return;
      t.splits = [{ categoryId: a.categoryId, amount: t.amount }];
      return;
    }
    case 'splitPercent': {
      if (t.type !== 'income' && t.type !== 'expense') return;
      if (typeof t.amount !== 'number') return;
      const amount = t.amount;
      const splits = a.parts.map((p: any) => ({ categoryId: p.categoryId, amount: Math.floor((amount * p.percent) / 100) }));
      const rest = amount - splits.reduce((s: number, x: any) => s + x.amount, 0);
      let maxI = 0;
      a.parts.forEach((p: any, i: number) => {
        if (p.percent > a.parts[maxI].percent) maxI = i;
      });
      splits[maxI].amount += rest;
      t.splits = splits.filter((s: any) => s.amount > 0);
      return;
    }
    case 'setPayee':
      t.payee = a.value;
      return;
    case 'addTag': {
      const tags = new Set<string>(t.tags ?? []);
      tags.add(a.tag);
      t.tags = [...tags].sort();
      return;
    }
    case 'removeTag':
      t.tags = (t.tags ?? []).filter((x: string) => x !== a.tag);
      return;
    case 'appendNote':
      t.note = (textField(t.note) + a.text).slice(0, 200);
      return;
  }
}

export function sortedRules(hid: string): any[] {
  return listLive(hid, 'rule')
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r.enabled)
    .sort((a, b) => a.r.priority - b.r.priority || a.i - b.i)
    .map((x) => x.r);
}

export function applyRules(ctx: Ctx, tx: any): any {
  const rules = sortedRules(ctx.hid);
  if (!rules.length) return tx;
  const t = JSON.parse(JSON.stringify(tx));
  for (const r of rules) {
    if (!r.conditions.every((c: any) => condMatches(c, t))) continue;
    for (const a of r.actions) applyAction(ctx, a, t);
    if (r.stop) break;
  }
  return t;
}

hooks.applyRules = applyRules;

route('GET', '/api/households/:hid/rules', (req) => {
  const ctx = hctx(req);
  return listLive(ctx.hid, 'rule')
    .map((r, i) => ({ r, i }))
    .filter((x) => def('rule').visible!(ctx, x.r))
    .sort((a, b) => a.r.priority - b.r.priority || a.i - b.i)
    .map((x) => x.r);
});
crud('/api/households/:hid/rules', 'rule', {});

route('POST', '/api/households/:hid/rules/apply', (req) => {
  const ctx = hctx(req, 'rules');
  const b = req.body;
  if (!isObj(b) || !isDate(b.from) || !isDate(b.to)) validation('from and to dates required');
  const dryRun = b.dryRun === undefined ? true : b.dryRun;
  if (typeof dryRun !== 'boolean') validation('dryRun must be boolean');
  if (!dryRun) requireWriter(ctx);
  const params: any[] = [ctx.hid, b.from, b.to];
  const vis = visibilitySql(ctx, params);
  const matched: any[] = [];
  const txDef = def(TX);
  const toApply: Array<{ id: string; after: any }> = [];
  for (const r of iterate<{ data: string }>(`SELECT data FROM txs WHERE hid = ? AND deleted = 0 AND date >= ? AND date <= ?${vis} ORDER BY date DESC, ord DESC`, ...params)) {
    const before = JSON.parse(r.data);
    const ruled = applyRules(ctx, before);
    if (eqJson(ruled, before)) continue;
    let after: any;
    try {
      after = savepoint(() => {
        const n = txDef.normalize(ctx, ruled, before);
        txDef.validate!(ctx, n, before, before.id);
        return n;
      });
    } catch (e) {
      if (e instanceof ApiError) continue;
      throw e;
    }
    const { id: _i, version: _v, ...bRest } = before;
    if (eqJson(after, bRest)) continue;
    matched.push({ transactionId: before.id, before, after: { ...after, id: before.id, version: before.version + (dryRun ? 0 : 1) } });
    toApply.push({ id: before.id, after });
  }
  if (!dryRun) {
    for (let i = 0; i < toApply.length; i++) {
      const stored = updateEntity(ctx, TX, toApply[i].id, toApply[i].after);
      matched[i].after = stored;
    }
  }
  return { matched };
});

// ---------- tags ----------
route('GET', '/api/households/:hid/tags', (req) => {
  const ctx = hctx(req);
  const params: any[] = [ctx.hid];
  const vis = visibilitySql(ctx, params);
  const counts = new Map<string, number>();
  for (const r of all<{ tags: string }>(`SELECT tags FROM txs WHERE hid = ? AND deleted = 0 AND tags != ',,'${vis}`, ...params)) {
    for (const t of r.tags.split(',')) if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
});

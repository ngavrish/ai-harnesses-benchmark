/** Rule entity (RULES.md §2): validation, visibility, references. */
import { q } from '../../db.js';
import { validation } from '../../errors.js';
import type { EntityDef, ReadCtx, WriteCtx } from '../../core/registry.js';
import { getVisible } from '../../core/store.js';
import { isObj, reqName } from '../../core/validate.js';
import { canSeeAccount } from '../access/index.js';
import { validateRegex } from './regex.js';

export const TAG_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;

export type Condition =
  | { field: 'payee' | 'note'; op: 'eq' | 'contains' | 'startsWith' | 'regex'; value: string }
  | { field: 'amount'; op: 'eq' | 'gt' | 'gte' | 'lt' | 'lte'; value: number }
  | { field: 'type'; op: 'eq'; value: 'income' | 'expense' | 'transfer' }
  | { field: 'accountId'; op: 'eq'; value: string }
  | { field: 'weekday'; op: 'in'; value: number[] };

export type Action =
  | { type: 'setCategory'; categoryId: string }
  | { type: 'splitPercent'; parts: Array<{ categoryId: string; percent: number }> }
  | { type: 'setPayee'; value: string }
  | { type: 'addTag'; tag: string }
  | { type: 'removeTag'; tag: string }
  | { type: 'appendNote'; text: string };

export interface Rule {
  id: string;
  name: string;
  priority: number;
  enabled: boolean;
  stop: boolean;
  conditions: Condition[];
  actions: Action[];
  version: number;
}

function str(v: unknown, field: string, max: number): string {
  if (typeof v !== 'string') throw validation(`${field} must be a string`);
  if (v.length > max) throw validation(`${field} must be at most ${max} characters`);
  return v;
}

function int(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) throw validation(`${field} must be an integer ${min}-${max}`);
  return v;
}

function normTag(v: unknown): string {
  if (typeof v !== 'string') throw validation('tag must be a string');
  const s = v.trim().toLowerCase();
  if (!TAG_RE.test(s)) throw validation('invalid tag');
  return s;
}

function normCondition(c: WriteCtx, x: unknown): Condition {
  if (!isObj(x)) throw validation('condition must be an object');
  const { field, op, value } = x;
  switch (field) {
    case 'payee':
    case 'note': {
      if (op !== 'eq' && op !== 'contains' && op !== 'startsWith' && op !== 'regex') throw validation('invalid condition op');
      const v = str(value, 'condition value', op === 'regex' ? 200 : 100);
      if (op === 'regex') {
        const err = validateRegex(v);
        if (err) throw validation(`invalid regex: ${err}`);
      }
      return { field, op, value: v };
    }
    case 'amount':
      if (op !== 'eq' && op !== 'gt' && op !== 'gte' && op !== 'lt' && op !== 'lte') throw validation('invalid condition op');
      return { field, op, value: int(value, 'condition value', 0, Number.MAX_SAFE_INTEGER) };
    case 'type':
      if (op !== 'eq') throw validation('invalid condition op');
      if (value !== 'income' && value !== 'expense' && value !== 'transfer') throw validation('invalid type value');
      return { field, op, value };
    case 'accountId':
      if (op !== 'eq') throw validation('invalid condition op');
      if (typeof value !== 'string' || !getVisible(c, 'account', value)) throw validation('account not found');
      return { field, op, value };
    case 'weekday': {
      if (op !== 'in') throw validation('invalid condition op');
      if (!Array.isArray(value) || value.length < 1 || value.length > 7) throw validation('weekday value must be an array of 1-7');
      const days = value.map((d) => int(d, 'weekday', 1, 7));
      if (new Set(days).size !== days.length) throw validation('duplicate weekday');
      return { field, op, value: days };
    }
    default:
      throw validation('invalid condition field');
  }
}

function categoryRef(c: WriteCtx, v: unknown): string {
  if (typeof v !== 'string' || !getVisible(c, 'category', v)) throw validation('category not found');
  return v;
}

function normAction(c: WriteCtx, x: unknown): Action {
  if (!isObj(x)) throw validation('action must be an object');
  switch (x.type) {
    case 'setCategory':
      return { type: 'setCategory', categoryId: categoryRef(c, x.categoryId) };
    case 'splitPercent': {
      if (!Array.isArray(x.parts) || x.parts.length < 1 || x.parts.length > 20) throw validation('parts must be a non-empty array');
      const seen = new Set<string>();
      let total = 0;
      const parts = x.parts.map((p: unknown) => {
        if (!isObj(p)) throw validation('part must be an object');
        const categoryId = categoryRef(c, p.categoryId);
        if (seen.has(categoryId)) throw validation('duplicate category in parts');
        seen.add(categoryId);
        const percent = int(p.percent, 'percent', 1, 100);
        total += percent;
        return { categoryId, percent };
      });
      if (total !== 100) throw validation('percents must sum to 100');
      return { type: 'splitPercent', parts };
    }
    case 'setPayee':
      return { type: 'setPayee', value: str(x.value, 'value', 100) };
    case 'addTag':
      return { type: 'addTag', tag: normTag(x.tag) };
    case 'removeTag':
      return { type: 'removeTag', tag: normTag(x.tag) };
    case 'appendNote':
      return { type: 'appendNote', text: str(x.text, 'text', 200) };
    default:
      throw validation('invalid action type');
  }
}

function normalize(c: WriteCtx, d: Record<string, any>): Omit<Rule, 'id' | 'version'> {
  const name = reqName(d.name, 'name', 1, 50);
  const priority = int(d.priority, 'priority', 0, 1000);
  const enabled = d.enabled === undefined ? true : d.enabled;
  const stop = d.stop === undefined ? false : d.stop;
  if (typeof enabled !== 'boolean') throw validation('enabled must be a boolean');
  if (typeof stop !== 'boolean') throw validation('stop must be a boolean');
  if (!Array.isArray(d.conditions) || d.conditions.length < 1 || d.conditions.length > 10) throw validation('conditions must have 1-10 items');
  if (!Array.isArray(d.actions) || d.actions.length < 1 || d.actions.length > 10) throw validation('actions must have 1-10 items');
  // structure first, then references (VALIDATION either way)
  const conditions = d.conditions.map((x: unknown) => normCondition(c, x));
  const actions = d.actions.map((x: unknown) => normAction(c, x));
  return { name, priority, enabled, stop, conditions, actions };
}

/** Account ids referenced by a rule's conditions. */
export function ruleAccounts(r: Rule): string[] {
  return r.conditions.filter((x) => x.field === 'accountId').map((x) => x.value as string);
}

/** Category ids referenced by a rule's actions. */
export function ruleCategories(r: Rule): string[] {
  const out: string[] = [];
  for (const a of r.actions) {
    if (a.type === 'setCategory') out.push(a.categoryId);
    else if (a.type === 'splitPercent') for (const p of a.parts) out.push(p.categoryId);
  }
  return out;
}

/** ACCESS: a rule is visible iff all accounts in its accountId conditions are visible to the member. */
export function memberSeesAccount(c: ReadCtx, accountId: string): boolean {
  return canSeeAccount(c, accountId);
}

export const ruleDef: EntityDef<Rule> = {
  type: 'rule',
  syncable: true,
  mergeFields: ['name', 'priority', 'enabled', 'stop', 'conditions', 'actions'],
  normalizeCreate(c, d) {
    return normalize(c, d) as Rule;
  },
  normalizeUpdate(c, cur, p) {
    return normalize(c, { ...cur, ...p }) as Rule;
  },
  keys(r) {
    return { k_amount: r.priority, k_kind: r.enabled ? 'on' : 'off' };
  },
  visible(c, r) {
    return ruleAccounts(r).every((a) => memberSeesAccount(c, a));
  },
};

/** Non-deleted rules referencing the account/category. */
export function rulesReferencing(c: ReadCtx, kind: 'account' | 'category', id: string): boolean {
  const rows = q(c.db, `SELECT data FROM ent WHERE hid = ? AND type = 'rule' AND deleted = 0 AND instr(data, ?) > 0`).all(
    c.hid,
    JSON.stringify(id),
  ) as Array<{ data: string }>;
  for (const row of rows) {
    const r = JSON.parse(row.data) as Rule;
    if ((kind === 'account' ? ruleAccounts(r) : ruleCategories(r)).includes(id)) return true;
  }
  return false;
}

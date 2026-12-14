/**
 * Core backup sections (ACCOUNT.md §4): accounts, categories, transactions, budgets, recurring, rules, rates, settlements.
 * Order (restore): rates 5, accounts 20, categories 30, recurring 40, transactions 50, budgets 60, rules 70, settlements 80.
 * Other modules: legal entities should use order < 20 (accounts reference entityId); things referencing accounts/categories > 30.
 */
import crypto from 'node:crypto';
import { q } from '../../db.js';
import { validation } from '../../errors.js';
import { isDate } from '../../core/dates.js';
import { formatRate, parseRate } from '../../core/money.js';
import { getDef, type ReadCtx, type WriteCtx } from '../../core/registry.js';
import { createEntity, listEntities } from '../../core/store.js';
import { isCurrency, isObj } from '../../core/validate.js';
import { type BackupSection, backupSections } from './backup.js';

/** Stored object without `version`. */
export function dumpObj(o: any): any {
  const out: any = {};
  for (const [k, v] of Object.entries(o)) if (k !== 'version') out[k] = v;
  return out;
}

/** Maps an old id to its restored id; missing → VALIDATION (broken reference). */
export function mapRef(idMap: Map<string, string>, old: unknown, what: string): string {
  if (typeof old !== 'string') throw validation(`${what} must be an id`);
  const n = idMap.get(old);
  if (n === undefined) throw validation(`broken reference ${what} ${old}`);
  return n;
}

export function mapOptRef(idMap: Map<string, string>, old: unknown, what: string): string | null {
  return old === null || old === undefined ? null : mapRef(idMap, old, what);
}

/** Validates the item and its old id (unique within the backup); returns a copy without id/version. */
export function itemOf(idMap: Map<string, string>, item: unknown): { oldId: string; data: Record<string, any> } {
  if (!isObj(item)) throw validation('backup items must be objects');
  const oldId = item.id;
  if (typeof oldId !== 'string' || oldId.length === 0) throw validation('backup item id required');
  if (idMap.has(oldId)) throw validation(`duplicate id ${oldId} in backup`);
  const data: Record<string, any> = { ...item };
  delete data.id;
  delete data.version;
  return { oldId, data };
}

/** Section for a plain entity type with an id remapping function. */
export function entitySection(
  name: string,
  type: string,
  order: number,
  remap: (c: WriteCtx, d: Record<string, any>, idMap: Map<string, string>) => Record<string, any> | null,
  dump: (c: ReadCtx) => any[] = (c) => listEntities(c.db, c.hid, type).map(dumpObj),
): BackupSection {
  return {
    name,
    order,
    dump,
    restore(c, items, idMap) {
      if (items.length && !getDef(type)) throw validation(`${name} not supported`);
      for (const it of items) {
        const { oldId, data } = itemOf(idMap, it);
        const d = remap(c, data, idMap);
        if (d === null) continue;
        const obj = createEntity(c, type, d, { trusted: true, skipTransforms: true });
        idMap.set(oldId, obj.id);
      }
    },
  };
}

function isMember(c: ReadCtx, userId: unknown): boolean {
  return typeof userId === 'string' && !!q(c.db, 'SELECT 1 AS x FROM members WHERE hid = ? AND user_id = ?').get(c.hid, userId);
}

function remapSplits(splits: unknown, idMap: Map<string, string>): any {
  if (splits === undefined || splits === null) return splits;
  if (!Array.isArray(splits)) throw validation('splits must be an array');
  return splits.map((s) => {
    if (!isObj(s)) throw validation('split must be an object');
    return { ...s, categoryId: mapRef(idMap, s.categoryId, 'categoryId') };
  });
}

function remapTxnFields(d: Record<string, any>, idMap: Map<string, string>): Record<string, any> {
  return {
    ...d,
    accountId: mapRef(idMap, d.accountId, 'accountId'),
    toAccountId: mapOptRef(idMap, d.toAccountId, 'toAccountId'),
    splits: remapSplits(d.splits, idMap),
  };
}

const ratesSection: BackupSection = {
  name: 'rates',
  order: 5,
  dump(c) {
    const rows = q(c.db, 'SELECT currency, date, rate FROM rates WHERE hid = ? ORDER BY currency, date').all(c.hid) as Array<{
      currency: string;
      date: string;
      rate: number;
    }>;
    return rows.map((x) => ({ currency: x.currency, date: x.date, rate: formatRate(x.rate) }));
  },
  restore(c, items) {
    for (const it of items) {
      if (!isObj(it) || !isCurrency(it.currency) || !isDate(it.date)) throw validation('invalid rate in backup');
      if (it.currency === c.hh.base_currency) throw validation('rate for base currency in backup');
      const micro = parseRate(it.rate);
      if (micro === null) throw validation('invalid rate in backup');
      q(c.db, 'INSERT INTO rates(hid, currency, date, rate) VALUES (?,?,?,?) ON CONFLICT(hid, currency, date) DO UPDATE SET rate = excluded.rate').run(
        c.hid, it.currency, it.date, micro,
      );
    }
  },
};

const accountsSection = entitySection('accounts', 'account', 20, (_c, d, idMap) => {
  if (d.reconciledThrough !== undefined && d.reconciledThrough !== null && !isDate(d.reconciledThrough))
    throw validation('invalid reconciledThrough');
  delete d.balance;
  return { ...d, reconciledThrough: d.reconciledThrough ?? null, entityId: mapOptRef(idMap, d.entityId, 'entityId') };
});

const categoriesSection = entitySection('categories', 'category', 30, (_c, d) => d);

const recurringSection = entitySection('recurring', 'recurring', 40, (_c, d, idMap) => {
  if (!isObj(d.template)) throw validation('recurring template must be an object');
  return { ...d, template: remapTxnFields(d.template, idMap) };
});

const transactionsSection: BackupSection = {
  ...entitySection('transactions', 'transaction', 50, (c, d, idMap) => {
    const out = remapTxnFields(d, idMap);
    if (typeof d.recurringId === 'string') {
      // rule may have been deleted: keep a consistent fresh id
      let n = idMap.get(d.recurringId);
      if (n === undefined) {
        n = crypto.randomUUID();
        idMap.set(d.recurringId, n);
      }
      out.recurringId = n;
    } else out.recurringId = null;
    if (isObj(d.shared)) {
      const users = [d.shared.paidBy, ...(Array.isArray(d.shared.parts) ? d.shared.parts.map((p: any) => p?.userId) : [])];
      if (!users.every((u) => isMember(c, u))) out.shared = null;
      else out.shared = { ...d.shared, parts: d.shared.parts.map((p: any) => (isObj(p) ? dropShare(p) : p)) };
    }
    return out;
  }),
};
const baseTxnRestore = transactionsSection.restore;
transactionsSection.restore = (c, items, idMap) => {
  baseTxnRestore(c, items, idMap);
  // generated occurrences stay generated (recurring run must not recreate them)
  const rules = new Set(listEntities(c.db, c.hid, 'recurring').map((r) => r.id));
  for (const t of listEntities(c.db, c.hid, 'transaction')) {
    if (t.recurringId && rules.has(t.recurringId))
      q(c.db, 'INSERT OR IGNORE INTO recurring_done(hid, rule_id, date) VALUES (?,?,?)').run(c.hid, t.recurringId, t.date);
  }
};

function dropShare(p: Record<string, any>): Record<string, any> {
  const o = { ...p };
  delete o.share;
  return o;
}

const budgetsSection: BackupSection = {
  name: 'budgets',
  order: 60,
  dump: (c) => listEntities(c.db, c.hid, 'budget').map(dumpObj),
  restore(c, items, idMap) {
    for (const it of items) {
      if (!isObj(it)) throw validation('backup items must be objects');
      createEntity(
        c,
        'budget',
        { month: it.month, categoryId: mapRef(idMap, it.categoryId, 'categoryId'), limit: it.limit, rollover: it.rollover },
        { trusted: true, skipTransforms: true },
      );
    }
  },
};

const rulesSection = entitySection('rules', 'rule', 70, (_c, d, idMap) => {
  const conditions = Array.isArray(d.conditions)
    ? d.conditions.map((x: any) => (isObj(x) && x.field === 'accountId' ? { ...x, value: mapRef(idMap, x.value, 'accountId') } : x))
    : d.conditions;
  const actions = Array.isArray(d.actions)
    ? d.actions.map((a: any) => {
        if (!isObj(a)) return a;
        if (a.type === 'setCategory') return { ...a, categoryId: mapRef(idMap, a.categoryId, 'categoryId') };
        if (a.type === 'splitPercent' && Array.isArray(a.parts))
          return { ...a, parts: a.parts.map((p: any) => (isObj(p) ? { ...p, categoryId: mapRef(idMap, p.categoryId, 'categoryId') } : p)) };
        return a;
      })
    : d.actions;
  return { ...d, conditions, actions };
});

const settlementsSection = entitySection(
  'settlements',
  'settlement',
  80,
  (c, d) => (isMember(c, d.from) && isMember(c, d.to) ? d : null),
);

let registered = false;
export function registerCoreSections(): void {
  if (registered) return;
  registered = true;
  backupSections.push(
    accountsSection,
    categoriesSection,
    transactionsSection,
    budgetsSection,
    recurringSection,
    rulesSection,
    ratesSection,
    settlementsSection,
  );
}

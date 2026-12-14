import { notFound, validation } from '../../errors.js';
import { isDate } from '../dates.js';
import { registerEntity, type EntityDef, type WriteCtx } from '../registry.js';
import { getVisible } from '../store.js';
import { isObj, optStr, reqIdStr, reqInt } from '../validate.js';

export type TxnType = 'income' | 'expense' | 'transfer';
export interface Split {
  categoryId: string;
  amount: number;
}
export interface Transaction {
  id: string;
  type: TxnType;
  date: string;
  accountId: string;
  amount: number;
  splits: Split[];
  toAccountId: string | null;
  toAmount: number | null;
  payee: string;
  note: string;
  recurringId: string | null;
  tags: string[];
  shared: any;
  bankId: string | null;
  pending: boolean;
  version: number;
}

const TAG_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;

export function normalizeTags(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 10) throw validation('tags must be an array of at most 10 strings');
  const out = new Set<string>();
  for (const t of v) {
    if (typeof t !== 'string') throw validation('tag must be a string');
    const s = t.trim().toLowerCase();
    if (!TAG_RE.test(s)) throw validation(`invalid tag ${t}`);
    out.add(s);
  }
  return [...out].sort();
}

export interface TxnFields {
  type: TxnType;
  accountId: string;
  amount: number;
  splits: Split[];
  toAccountId: string | null;
  toAmount: number | null;
  payee: string;
  note: string;
}

/**
 * Validates transaction body fields (shared by transactions and recurring templates).
 * Order: format → reference existence (NOT_FOUND, visibility-aware) → reference-dependent rules (VALIDATION).
 * `toAmountExplicit` false means toAmount was not given by the client for this write.
 */
export function validateTxnFields(c: WriteCtx, d: Record<string, any>, toAmountExplicit: boolean): TxnFields {
  const type = d.type;
  if (type !== 'income' && type !== 'expense' && type !== 'transfer') throw validation('type must be income, expense or transfer');
  const accountId = reqIdStr(d.accountId, 'accountId');
  const amount = reqInt(d.amount, 'amount', 1);
  const payee = optStr(d.payee, 'payee', 100);
  const note = optStr(d.note, 'note', 200);
  let splits: Split[] = [];
  let toAccountId: string | null = null;
  let toAmount: number | null = null;
  if (type === 'transfer') {
    if (d.splits !== undefined && d.splits !== null) {
      if (!Array.isArray(d.splits) || d.splits.length > 0) throw validation('transfer must have no splits');
    }
    toAccountId = reqIdStr(d.toAccountId, 'toAccountId');
    if (toAccountId === accountId) throw validation('toAccountId must differ from accountId');
    if (d.toAmount !== undefined && d.toAmount !== null) toAmount = reqInt(d.toAmount, 'toAmount', 1);
  } else {
    if (d.toAccountId !== undefined && d.toAccountId !== null) throw validation('toAccountId only for transfer');
    if (d.toAmount !== undefined && d.toAmount !== null) throw validation('toAmount only for transfer');
    if (!Array.isArray(d.splits) || d.splits.length < 1 || d.splits.length > 20) throw validation('splits must have 1-20 items');
    const seen = new Set<string>();
    let sum = 0;
    for (const s of d.splits) {
      if (!isObj(s)) throw validation('split must be an object');
      const categoryId = reqIdStr(s.categoryId, 'splits.categoryId');
      const a = reqInt(s.amount, 'splits.amount', 1);
      if (seen.has(categoryId)) throw validation('duplicate categoryId in splits');
      seen.add(categoryId);
      sum += a;
      splits.push({ categoryId, amount: a });
    }
    if (sum !== amount) throw validation('splits must sum to amount');
  }
  // references
  const acc = getVisible(c, 'account', accountId);
  if (!acc) throw notFound('account not found');
  let toAcc: any = null;
  if (toAccountId !== null) {
    toAcc = getVisible(c, 'account', toAccountId);
    if (!toAcc) throw notFound('toAccount not found');
  }
  const cats = splits.map((s) => {
    const cat = getVisible(c, 'category', s.categoryId);
    if (!cat) throw notFound('category not found');
    return cat;
  });
  // reference-dependent rules
  for (const cat of cats) if (cat.kind !== type) throw validation('category kind must match transaction type');
  if (type === 'transfer') {
    if (acc.currency === toAcc.currency) {
      if (!toAmountExplicit || toAmount === null) toAmount = amount;
      else if (toAmount !== amount) throw validation('toAmount must equal amount for same currency');
    } else if (toAmount === null) throw validation('toAmount required for different currencies');
  } else splits = splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount }));
  return { type, accountId, amount, splits, toAccountId, toAmount, payee, note };
}

function sharedOf(v: unknown): any {
  if (v === undefined || v === null) return null;
  if (!isObj(v)) throw validation('shared must be an object or null');
  return v;
}

function build(f: TxnFields, date: string, rest: Partial<Transaction>): Omit<Transaction, 'id' | 'version'> {
  return {
    type: f.type,
    date,
    accountId: f.accountId,
    amount: f.amount,
    splits: f.splits,
    toAccountId: f.toAccountId,
    toAmount: f.toAmount,
    payee: f.payee,
    note: f.note,
    recurringId: rest.recurringId ?? null,
    tags: rest.tags ?? [],
    shared: rest.shared ?? null,
    bankId: rest.bankId ?? null,
    pending: rest.pending ?? false,
  };
}

export const transactionDef: EntityDef<Transaction> = {
  type: 'transaction',
  syncable: true,
  mergeFields: ['date', 'accountId', 'amount', 'splits', 'toAccountId', 'toAmount', 'payee', 'note', 'tags', 'shared'],
  immutable: ['type'],
  serverFields: ['recurringId', 'bankId', 'pending'],
  normalizeCreate(c, d) {
    if (!isDate(d.date)) throw validation('date must be YYYY-MM-DD');
    const tags = normalizeTags(d.tags);
    const shared = sharedOf(d.shared);
    const f = validateTxnFields(c, d, d.toAmount !== undefined && d.toAmount !== null);
    return build(f, d.date, {
      recurringId: typeof d.recurringId === 'string' ? d.recurringId : null,
      tags,
      shared,
      bankId: typeof d.bankId === 'string' ? d.bankId : null,
      pending: d.pending === true,
    }) as Transaction;
  },
  normalizeUpdate(c, cur, p) {
    const merged: Record<string, any> = { ...cur };
    for (const [k, v] of Object.entries(p)) merged[k] = v;
    merged.type = cur.type;
    if (!isDate(merged.date)) throw validation('date must be YYYY-MM-DD');
    const tags = 'tags' in p ? normalizeTags(p.tags) : cur.tags ?? [];
    const shared = 'shared' in p ? sharedOf(p.shared) : cur.shared ?? null;
    const explicit = 'toAmount' in p && p.toAmount !== null && p.toAmount !== undefined;
    if (cur.type === 'transfer' && !('toAmount' in p)) {
      // keep existing toAmount unless the currencies match (then it follows amount)
      merged.toAmount = cur.toAmount;
    }
    const f = validateTxnFields(c, merged, explicit || (cur.type === 'transfer' && !('toAmount' in p) && !('amount' in p) && !('accountId' in p) && !('toAccountId' in p)));
    return build(f, merged.date, {
      recurringId: cur.recurringId ?? null,
      tags,
      shared,
      bankId: 'bankId' in p ? (p.bankId as string | null) : cur.bankId ?? null,
      pending: 'pending' in p ? p.pending === true : cur.pending ?? false,
    }) as Transaction;
  },
  keys(t) {
    return {
      k_date: t.date,
      k_acc: t.accountId,
      k_acc2: t.toAccountId,
      k_amount: t.amount,
      k_amount2: t.toAmount,
      k_kind: t.type,
      k_text: `${t.payee}\n${t.note}`.toLowerCase(),
    };
  },
};

registerEntity(transactionDef);

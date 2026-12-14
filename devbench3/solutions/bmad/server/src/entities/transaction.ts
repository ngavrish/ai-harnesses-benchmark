import { db } from '../db.js';
import { ApiError, fail, invalid, notFound } from '../lib/errors.js';
import { Frac } from '../lib/frac.js';
import { isInt, isObj, reqDate, type Obj } from '../lib/validate.js';
import { accountVisible, isClosedDate, type Ctx } from '../context.js';
import { defineEntity, loadEnt } from '../store.js';
import { applyRulesToInput, runGuards } from '../hooks.js';
import { addBalanceDelta } from './account.js';

export const TAG_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;
const BALANCE_FIELDS = ['type', 'date', 'accountId', 'toAccountId', 'amount', 'toAmount'];

export function normalizeTags(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) invalid('tags must be an array');
  const out = new Set<string>();
  for (const t of v) {
    if (typeof t !== 'string') invalid('tag must be a string');
    const n = t.trim().toLowerCase();
    if (!TAG_RE.test(n)) invalid(`invalid tag ${t}`);
    out.add(n);
  }
  if (out.size > 10) invalid('at most 10 tags');
  return [...out].sort();
}

function normSplits(v: unknown): { categoryId: string; amount: number }[] {
  if (!Array.isArray(v)) invalid('splits must be an array');
  return v.map((s) => {
    if (!isObj(s)) invalid('split must be an object');
    if (typeof s.categoryId !== 'string' || !s.categoryId) invalid('split categoryId required');
    if (!isInt(s.amount) || s.amount <= 0) invalid('split amount must be a positive integer');
    return { categoryId: s.categoryId, amount: s.amount };
  });
}

/** format-level normalization of transaction (no lookups) */
export function normalizeTxFormat(input: Obj, prev: Obj | null): Obj {
  const type = input.type;
  if (type !== 'income' && type !== 'expense' && type !== 'transfer') invalid('type must be income, expense or transfer');
  const date = reqDate(input.date, 'date');
  if (typeof input.accountId !== 'string' || !input.accountId) invalid('accountId required');
  if (!isInt(input.amount) || input.amount <= 0) invalid('amount must be a positive integer');
  const payee = input.payee === undefined || input.payee === null ? '' : input.payee;
  if (typeof payee !== 'string' || payee.length > 100) invalid('payee must be a string up to 100 chars');
  const note = input.note === undefined || input.note === null ? '' : input.note;
  if (typeof note !== 'string' || note.length > 200) invalid('note must be a string up to 200 chars');
  const tags = normalizeTags(input.tags);
  let splits: { categoryId: string; amount: number }[] = [];
  let toAccountId: string | null = null;
  let toAmount: number | null = null;
  if (type === 'transfer') {
    if (input.splits !== undefined && input.splits !== null) {
      if (!Array.isArray(input.splits) || input.splits.length > 0) invalid('transfer must not have splits');
    }
    if (typeof input.toAccountId !== 'string' || !input.toAccountId) invalid('toAccountId required for transfer');
    if (input.toAccountId === input.accountId) invalid('toAccountId must differ from accountId');
    toAccountId = input.toAccountId;
    if (input.toAmount !== undefined && input.toAmount !== null) {
      if (!isInt(input.toAmount) || input.toAmount <= 0) invalid('toAmount must be a positive integer');
      toAmount = input.toAmount;
    }
  } else {
    splits = normSplits(input.splits ?? []);
    if (splits.length < 1 || splits.length > 20) invalid('splits must have 1..20 items');
    const seen = new Set<string>();
    let sum = 0;
    for (const s of splits) {
      if (seen.has(s.categoryId)) invalid('duplicate categoryId in splits');
      seen.add(s.categoryId);
      sum += s.amount;
    }
    if (sum !== input.amount) invalid('splits must sum to amount');
    if (input.toAccountId !== undefined && input.toAccountId !== null) invalid('toAccountId only for transfer');
    if (input.toAmount !== undefined && input.toAmount !== null) invalid('toAmount only for transfer');
  }
  let shared: Obj | null = null;
  if (input.shared !== undefined && input.shared !== null) {
    if (type !== 'expense') invalid('shared only for expense');
    shared = normalizeSharedFormat(input.shared, input.amount);
  }
  return {
    type,
    date,
    accountId: input.accountId,
    amount: input.amount,
    splits,
    toAccountId,
    toAmount,
    payee,
    note,
    recurringId: prev ? prev.recurringId ?? null : input.recurringId ?? null,
    tags,
    shared,
    bankId: prev ? prev.bankId ?? null : input.bankId ?? null,
    pending: prev ? !!prev.pending : !!input.pending,
  };
}

const PCT_RE = /^\d+(\.\d{1,2})?$/;

function normalizeSharedFormat(v: unknown, amount: number): Obj {
  if (!isObj(v)) invalid('shared must be an object');
  if (typeof v.paidBy !== 'string') invalid('shared.paidBy required');
  const mode = v.mode;
  if (mode !== 'equal' && mode !== 'exact' && mode !== 'percent' && mode !== 'weights') invalid('bad shared.mode');
  if (!Array.isArray(v.parts) || v.parts.length < 1 || v.parts.length > 10) invalid('shared.parts must have 1..10 items');
  const seen = new Set<string>();
  const parts: { userId: string; value?: number }[] = [];
  for (const p of v.parts) {
    if (!isObj(p) || typeof p.userId !== 'string') invalid('shared part userId required');
    if (seen.has(p.userId)) invalid('duplicate userId in shared.parts');
    seen.add(p.userId);
    if (mode === 'equal') {
      if (p.value !== undefined && p.value !== null) invalid('equal mode has no values');
      parts.push({ userId: p.userId });
    } else {
      const val = p.value;
      if (typeof val !== 'number' || !Number.isFinite(val)) invalid('shared part value required');
      if (mode === 'exact' && (!isInt(val) || val < 0)) invalid('exact values must be integers >= 0');
      if (mode === 'weights' && (!isInt(val) || val <= 0)) invalid('weights must be integers > 0');
      if (mode === 'percent' && (val <= 0 || !PCT_RE.test(String(val)))) invalid('percent values must be > 0 with <= 2 decimals');
      parts.push({ userId: p.userId, value: val });
    }
  }
  const shares = computeShares(mode, parts, amount);
  return {
    paidBy: v.paidBy,
    mode,
    parts: parts.map((p, i) => (mode === 'equal' ? { userId: p.userId, share: shares[i] } : { userId: p.userId, value: p.value, share: shares[i] })),
  };
}

export function computeShares(mode: string, parts: { userId: string; value?: number }[], amount: number): number[] {
  const k = parts.length;
  if (mode === 'equal') {
    const base = Math.floor(amount / k);
    let rem = amount - base * k;
    return parts.map(() => {
      const s = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem--;
      return s;
    });
  }
  if (mode === 'exact') {
    const sum = parts.reduce((a, p) => a + (p.value as number), 0);
    if (sum !== amount) invalid('exact values must sum to amount');
    return parts.map((p) => p.value as number);
  }
  let exact: Frac[];
  if (mode === 'percent') {
    const total = parts.reduce((a, p) => a.add(Frac.parse(String(p.value))), new Frac(0n));
    if (total.cmp(100) !== 0) invalid('percents must sum to 100');
    exact = parts.map((p) => Frac.parse(String(p.value)).mul(amount).div(100));
  } else {
    const sw = parts.reduce((a, p) => a + (p.value as number), 0);
    exact = parts.map((p) => new Frac(BigInt(amount) * BigInt(p.value as number), BigInt(sw)));
  }
  const floors = exact.map((f) => Number(f.floor()));
  let rem = amount - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((f, i) => ({ i, frac: f.sub(new Frac(BigInt(floors[i]))) }))
    .sort((a, b) => b.frac.cmp(a.frac) || a.i - b.i);
  for (const o of order) {
    if (rem <= 0) break;
    floors[o.i]++;
    rem--;
  }
  return floors;
}

function memberRole(hid: string, userId: string): string | null {
  return db().get<{ role: string }>('SELECT role FROM members WHERE hid = ? AND user_id = ?', hid, userId)?.role ?? null;
}

/** reference checks. Mutates `next.toAmount` for same-currency transfers. */
export function txRefs(ctx: Ctx, next: Obj, amountChanged: boolean, prev: Obj | null): void {
  // format-ish checks needing lookups first (VALIDATION), then NOT_FOUND
  const acc = loadEnt(ctx.hid, 'account', next.accountId);
  const accOk = acc && accountVisible(ctx, next.accountId);
  let toAcc: Obj | null = null;
  let toOk = true;
  if (next.type === 'transfer') {
    toAcc = loadEnt(ctx.hid, 'account', next.toAccountId);
    toOk = !!toAcc && accountVisible(ctx, next.toAccountId);
    if (accOk && toOk) {
      if (acc!.currency === toAcc!.currency) {
        if (next.toAmount === null || amountChanged) next.toAmount = next.amount;
        else if (next.toAmount !== next.amount) invalid('toAmount must equal amount for same-currency transfer');
      } else if (next.toAmount === null) {
        if (prev && prev.toAmount !== null && prev.type === 'transfer') next.toAmount = prev.toAmount;
        else invalid('toAmount required for cross-currency transfer');
      }
    } else if (next.toAmount === null) {
      next.toAmount = next.amount;
    }
  }
  const cats: (Obj | null)[] = next.splits.map((s: { categoryId: string }) => loadEnt(ctx.hid, 'category', s.categoryId));
  cats.forEach((c) => {
    if (c && c.kind !== next.type) invalid('category kind must match transaction type');
  });
  if (next.shared) {
    const sh = next.shared;
    const payer = memberRole(ctx.hid, sh.paidBy);
    if (!payer || payer === 'viewer') {
      if (!(prev && prev.shared && prev.shared.paidBy === sh.paidBy)) invalid('shared.paidBy must be a non-viewer member');
    }
    for (const p of sh.parts) {
      if (!memberRole(ctx.hid, p.userId) && !(prev?.shared?.parts ?? []).some((q: Obj) => q.userId === p.userId)) invalid('shared part user must be a member');
    }
  }
  if (!accOk) notFound('account not found');
  if (!toOk) notFound('toAccount not found');
  if (cats.some((c) => !c)) notFound('category not found');
}

function reconciledThrough(ctx: Ctx, accId: string | null): string | null {
  if (!accId) return null;
  const a = loadEnt(ctx.hid, 'account', accId);
  return a?.reconciledThrough ?? null;
}

export function isReconciledTx(ctx: Ctx, t: Obj): boolean {
  const r1 = reconciledThrough(ctx, t.accountId);
  if (r1 && t.date <= r1) return true;
  if (t.type === 'transfer') {
    const r2 = reconciledThrough(ctx, t.toAccountId);
    if (r2 && t.date <= r2) return true;
  }
  return false;
}

export function txGuard(ctx: Ctx, prev: Obj | null, next: Obj | null): void {
  if ((prev && isClosedDate(ctx, prev.date)) || (next && isClosedDate(ctx, next.date))) {
    throw new ApiError('PERIOD_CLOSED', 'period is closed');
  }
  const balanceChanged = !prev || !next || BALANCE_FIELDS.some((f) => JSON.stringify(prev[f] ?? null) !== JSON.stringify(next[f] ?? null));
  if (balanceChanged) {
    if (prev && isReconciledTx(ctx, prev)) fail('RECONCILED', 'transaction is reconciled');
    if (next && isReconciledTx(ctx, next)) fail('RECONCILED', 'transaction would be reconciled');
  }
  runGuards(ctx, 'transaction', prev, next);
}

function effects(t: Obj): [string, number][] {
  if (t.type === 'income') return [[t.accountId, t.amount]];
  if (t.type === 'expense') return [[t.accountId, -t.amount]];
  return [[t.accountId, -t.amount], [t.toAccountId, t.toAmount]];
}

export function indexTx(hid: string, prev: Obj | null, next: Obj | null, ord: number): void {
  const d = db();
  if (prev) {
    for (const [a, v] of effects(prev)) addBalanceDelta(hid, a, -v);
    d.run('DELETE FROM txi WHERE hid = ? AND id = ?', hid, prev.id);
    d.run('DELETE FROM tsplit WHERE hid = ? AND tx = ?', hid, prev.id);
  }
  if (next) {
    for (const [a, v] of effects(next)) addBalanceDelta(hid, a, v);
    d.run(
      `INSERT INTO txi (hid, id, date, ord, type, acc, acc2, amount, amount2, pending, payee, note, tags, bank_id, rec_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      hid, next.id, next.date, ord, next.type, next.accountId, next.toAccountId, next.amount, next.toAmount,
      next.pending ? 1 : 0, next.payee.toLowerCase(), next.note.toLowerCase(), '|' + next.tags.join('|') + '|', next.bankId, next.recurringId,
    );
    for (const s of next.splits) {
      d.run('INSERT INTO tsplit (hid, tx, cat, amount, date, type) VALUES (?, ?, ?, ?, ?, ?)', hid, next.id, s.categoryId, s.amount, next.date, next.type);
    }
  }
}

export const transactionDef = defineEntity({
  type: 'transaction',
  plural: 'transactions',
  serverFields: ['recurringId', 'bankId', 'pending'],
  immutable: ['type'],
  snapshot: true,
  undoable: true,
  normalize(_ctx, input, prev) {
    const out = normalizeTxFormat(input, prev);
    if (input.__amountChanged) out.__amountChanged = true;
    return out;
  },
  refs(ctx, next, prev) {
    const amountChanged = !!next.__amountChanged;
    delete next.__amountChanged;
    txRefs(ctx, next, amountChanged, prev);
  },
  guard: txGuard,
  present(_ctx, data) {
    return data;
  },
  visible(ctx, data) {
    return accountVisible(ctx, data.accountId) || (data.toAccountId !== null && accountVisible(ctx, data.toAccountId));
  },
  writable(ctx, data) {
    return accountVisible(ctx, data.accountId) && (data.toAccountId === null || accountVisible(ctx, data.toAccountId));
  },
  index: indexTx,
  remapIds(data, map) {
    return {
      ...data,
      accountId: map(data.accountId),
      toAccountId: data.toAccountId ? map(data.toAccountId) : null,
      splits: (data.splits ?? []).map((s: Obj) => ({ ...s, categoryId: map(s.categoryId) })),
      recurringId: data.recurringId ? map(data.recurringId) : null,
    };
  },
  prepareCreate(ctx, input) {
    const explicit = Array.isArray(input.splits) && input.splits.length > 0 && input.payee !== undefined && input.payee !== null;
    const force = ctx.source === 'import' || ctx.source === 'recurring' || ctx.source === 'scheduler' || ctx.source === 'bank';
    if ((explicit && !force) || ctx.scratch.get('noRules')) return input;
    const base = { ...input, payee: input.payee ?? '', note: input.note ?? '', splits: input.splits ?? [], tags: input.tags ?? [] };
    const ruled = applyRulesToInput(ctx, base);
    if (!ruled) return input;
    return { ...ruled, __candidates: [ruled, input] };
  },
  mergePatch(prev, patch, merged) {
    if (prev.type === 'transfer' && 'amount' in patch && !('toAmount' in patch)) merged.__amountChanged = true;
  },
});

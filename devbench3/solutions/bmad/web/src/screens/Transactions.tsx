import { useMemo, useState, type ReactNode } from 'react';
import { sortTransactions } from '../core/compute';
import { isValidDate, todayLocal } from '../core/dates';
import { formatAmount, parseAmount } from '../core/money';
import { list } from '../core/model';
import { newId } from '../core/storage';
import type { Account, Category, Split, Transaction, TxType } from '../core/types';
import { useHH } from '../context';
import { FormError, RowBtn } from '../ui';
import { sortByOrder } from './Accounts';

interface SplitRow {
  categoryId: string;
  amount: string;
}

export interface TxForm {
  type: TxType;
  accountId: string;
  date: string;
  amount: string;
  payee: string;
  note: string;
  splits: SplitRow[];
  toAccountId: string;
  toAmount: string;
}

export type TxBuild = { ok: true; data: Omit<Transaction, 'id' | 'version'> } | { ok: false; error: string };

/** Validate the form and build transaction fields (amounts in cents). */
export function buildTx(f: TxForm, accounts: Record<string, Account>, categories: Record<string, Category>): TxBuild {
  const fail = (m: string): TxBuild => ({ ok: false, error: `VALIDATION: ${m}` });
  const from = accounts[f.accountId];
  if (!from) return fail('choose an account');
  if (!isValidDate(f.date.trim())) return fail('date must be YYYY-MM-DD');
  const amount = parseAmount(f.amount);
  if (amount === null || amount <= 0) return fail('amount must be a positive decimal with at most 2 decimals');
  if (f.payee.length > 100) return fail('payee is too long');
  if (f.note.length > 200) return fail('note is too long');
  const base = {
    type: f.type,
    date: f.date.trim(),
    accountId: f.accountId,
    amount,
    payee: f.payee,
    note: f.note,
  };
  if (f.type === 'transfer') {
    const to = accounts[f.toAccountId];
    if (!to) return fail('choose a destination account');
    if (to.id === from.id) return fail('destination must differ from source');
    let toAmount: number | null;
    if (f.toAmount.trim() === '') {
      if (to.currency !== from.currency) return fail('to-amount is required for different currencies');
      toAmount = amount;
    } else {
      toAmount = parseAmount(f.toAmount);
      if (toAmount === null || toAmount <= 0) return fail('invalid to-amount');
      if (to.currency === from.currency) toAmount = amount;
    }
    return { ok: true, data: { ...base, splits: [], toAccountId: to.id, toAmount } };
  }
  const splits: Split[] = [];
  if (f.splits.length === 0) return fail('at least one split is required');
  for (const [i, s] of f.splits.entries()) {
    const cat = categories[s.categoryId];
    if (!cat) return fail(`split ${i + 1}: choose a category`);
    if (cat.kind !== f.type) return fail(`split ${i + 1}: category kind must be ${f.type}`);
    let a: number | null;
    if (f.splits.length === 1 && s.amount.trim() === '') a = amount;
    else a = parseAmount(s.amount);
    if (a === null || a <= 0) return fail(`split ${i + 1}: invalid amount`);
    if (splits.some((x) => x.categoryId === s.categoryId)) return fail('duplicate split category');
    splits.push({ categoryId: s.categoryId, amount: a });
  }
  if (splits.length > 20) return fail('at most 20 splits');
  const sum = splits.reduce((acc, s) => acc + s.amount, 0);
  if (sum !== amount) return fail('split amounts must add up to the amount');
  return { ok: true, data: { ...base, splits, toAccountId: null, toAmount: null } };
}

export function Transactions(): ReactNode {
  const { store, snap } = useHH();
  const accounts = useMemo(
    () => sortByOrder(list<Account>(snap.view, 'account'), snap.state.order),
    [snap.view, snap.state.order],
  );
  const categories = useMemo(
    () => sortByOrder(list<Category>(snap.view, 'category'), snap.state.order),
    [snap.view, snap.state.order],
  );
  const accMap = (snap.view.account ?? {}) as unknown as Record<string, Account>;
  const catMap = (snap.view.category ?? {}) as unknown as Record<string, Category>;
  const txs = useMemo(
    () => sortTransactions(list<Transaction>(snap.view, 'transaction'), snap.state.order),
    [snap.view, snap.state.order],
  );

  const blank = (type: TxType = 'expense'): TxForm => ({
    type,
    accountId: '',
    date: todayLocal(),
    amount: '',
    payee: '',
    note: '',
    splits: [{ categoryId: '', amount: '' }],
    toAccountId: '',
    toAmount: '',
  });
  const [form, setForm] = useState<TxForm>(() => blank());
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canWrite = store.canWrite;

  // Effective selections (fall back to the first valid option).
  const accountId = accMap[form.accountId] ? form.accountId : (accounts[0]?.id ?? '');
  const toChoices = accounts.filter((a) => a.id !== accountId);
  const toAccountId = accMap[form.toAccountId] && form.toAccountId !== accountId ? form.toAccountId : (toChoices[0]?.id ?? '');
  const kindCats = categories.filter((c) => c.kind === (form.type === 'income' ? 'income' : 'expense'));
  const splits = form.splits.map((s) => ({
    ...s,
    categoryId: catMap[s.categoryId] && catMap[s.categoryId].kind === form.type ? s.categoryId : (kindCats[0]?.id ?? ''),
  }));
  const effective: TxForm = { ...form, accountId, toAccountId, splits };

  const set = (patch: Partial<TxForm>) => setForm((f) => ({ ...f, ...patch }));
  const setSplit = (i: number, patch: Partial<SplitRow>) =>
    setForm((f) => {
      const next = splits.map((s, j) => (j === i ? { ...s, ...patch } : s));
      return { ...f, splits: next };
    });

  const save = () => {
    const built = buildTx(effective, accMap, catMap);
    if (!built.ok) return setError(built.error);
    if (editing) {
      const { type: _type, ...patch } = built.data;
      void _type;
      store.update('transaction', editing.id, patch as unknown as Record<string, unknown>);
      setEditing(null);
    } else if (!store.create('transaction', built.data as unknown as Record<string, unknown>, newId())) {
      return setError('FORBIDDEN: read-only access');
    }
    setError(null);
    setForm({ ...blank(form.type), accountId, toAccountId, date: form.date });
  };

  const edit = (t: Transaction) => {
    setEditing(t);
    setError(null);
    setForm({
      type: t.type,
      accountId: t.accountId,
      date: t.date,
      amount: formatAmount(t.amount),
      payee: t.payee ?? '',
      note: t.note ?? '',
      splits:
        t.type === 'transfer' || !t.splits?.length
          ? [{ categoryId: '', amount: '' }]
          : t.splits.map((s) => ({ categoryId: s.categoryId, amount: formatAmount(s.amount) })),
      toAccountId: t.toAccountId ?? '',
      toAmount:
        t.toAmount !== null && t.toAmount !== undefined && accMap[t.toAccountId ?? '']?.currency !== accMap[t.accountId]?.currency
          ? formatAmount(t.toAmount)
          : '',
    });
  };

  const cancelEdit = () => {
    setEditing(null);
    setForm(blank());
  };

  const typeBtn = (t: TxType) => (
    <button
      data-testid={`tx-type-${t}`}
      className={form.type === t ? 'active' : ''}
      aria-pressed={form.type === t}
      disabled={!!editing && editing.type !== t}
      onClick={() => set({ type: t, splits: [{ categoryId: '', amount: '' }] })}
    >
      {t}
    </button>
  );

  return (
    <section>
      <h3>Transactions</h3>
      {canWrite && (
        <div>
          <div className="form">
            {typeBtn('expense')}
            {typeBtn('income')}
            {typeBtn('transfer')}
            {editing && <span className="muted">editing</span>}
          </div>
          <div className="form">
            <select data-testid="tx-account" value={accountId} onChange={(e) => set({ accountId: e.target.value })}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input data-testid="tx-date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
            <input
              data-testid="tx-amount"
              placeholder="amount"
              value={form.amount}
              onChange={(e) => set({ amount: e.target.value })}
            />
            <input data-testid="tx-payee" placeholder="payee" value={form.payee} onChange={(e) => set({ payee: e.target.value })} />
            <input data-testid="tx-note" placeholder="note" value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </div>
          {form.type === 'transfer' ? (
            <div className="form">
              <select
                data-testid="tx-to-account"
                value={toAccountId}
                onChange={(e) => set({ toAccountId: e.target.value })}
              >
                {toChoices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <input
                data-testid="tx-to-amount"
                placeholder="to amount"
                value={form.toAmount}
                onChange={(e) => set({ toAmount: e.target.value })}
              />
            </div>
          ) : (
            <div>
              {splits.map((s, i) => (
                <div className="form" key={i}>
                  <select
                    data-testid="tx-split-category"
                    value={s.categoryId}
                    onChange={(e) => setSplit(i, { categoryId: e.target.value })}
                  >
                    {kindCats.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    data-testid="tx-split-amount"
                    placeholder="split amount"
                    value={s.amount}
                    onChange={(e) => setSplit(i, { amount: e.target.value })}
                  />
                </div>
              ))}
              <button
                data-testid="tx-split-add"
                onClick={() => setForm((f) => ({ ...f, splits: [...splits, { categoryId: '', amount: '' }] }))}
              >
                Add split
              </button>
            </div>
          )}
          <div className="form">
            <button data-testid="tx-save" onClick={save}>
              {editing ? 'Save changes' : 'Save'}
            </button>
            {editing && (
              <button data-testid="tx-cancel" onClick={cancelEdit}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
      <FormError error={error} />
      {txs.map((t) => (
        <div key={t.id} className="row" data-testid="tx-row">
          <span className="meta" data-meta={`${t.date} `} />
          <span className="amount">{formatAmount(t.type === 'expense' ? -t.amount : t.amount)}</span>
          <span>{t.payee}</span>
          <span className="muted">{t.note}</span>
          <span
            className="meta"
            data-meta={
              t.type === 'transfer'
                ? ` ${accMap[t.accountId]?.name ?? ''} → ${accMap[t.toAccountId ?? '']?.name ?? ''}`
                : ` ${accMap[t.accountId]?.name ?? ''}`
            }
          />
          {canWrite && <RowBtn testid="tx-edit" label="Edit" onClick={() => edit(t)} />}
          {canWrite && (
            <RowBtn
              testid="tx-delete"
              label="Delete"
              onClick={() => {
                store.remove('transaction', t.id);
                if (editing?.id === t.id) cancelEdit();
                setError(null);
              }}
            />
          )}
        </div>
      ))}
    </section>
  );
}

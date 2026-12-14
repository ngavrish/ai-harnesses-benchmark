import { useState } from 'react';
import { sortByOrder, sortTransactions, todayIso } from '../calc';
import { useController, useHousehold } from '../context';
import type { TxForm } from '../controller';
import { formatMoney } from '../money';
import type { Transaction, TxType } from '../types';
import { useCanEdit } from '../ui';

function emptyForm(): TxForm {
  return {
    type: 'expense',
    accountId: '',
    date: todayIso(),
    amount: '',
    payee: '',
    note: '',
    splits: [{ categoryId: '', amount: '' }],
    toAccountId: '',
    toAmount: '',
  };
}

function cents(v: number): string {
  return formatMoney(v);
}

export function TransactionsScreen() {
  const c = useController();
  const { data, local } = useHousehold();
  const canEdit = useCanEdit();
  const [form, setForm] = useState<TxForm>(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const order = data?.order ?? {};
  const accounts = sortByOrder(Object.values(local.account), order);
  const categories = sortByOrder(Object.values(local.category), order);
  const txs = sortTransactions(Object.values(local.transaction), order);
  const catsOfKind = (k: TxType) => categories.filter((x) => x.kind === k);

  const accountId = form.accountId && local.account[form.accountId] ? form.accountId : (accounts[0]?.id ?? '');
  const toCandidates = accounts.filter((a) => a.id !== accountId);
  const toAccountId =
    form.toAccountId && local.account[form.toAccountId] && form.toAccountId !== accountId
      ? form.toAccountId
      : (toCandidates[0]?.id ?? '');
  const kindCats = form.type === 'transfer' ? [] : catsOfKind(form.type);
  const splitCat = (id: string) => (id && kindCats.some((k) => k.id === id) ? id : (kindCats[0]?.id ?? ''));

  const set = (patch: Partial<TxForm>) => setForm((f) => ({ ...f, ...patch }));
  const setSplit = (i: number, patch: Partial<{ categoryId: string; amount: string }>) =>
    setForm((f) => ({ ...f, splits: f.splits.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));

  const save = () => {
    const full: TxForm = {
      ...form,
      accountId,
      toAccountId,
      splits: form.splits.map((s) => ({ ...s, categoryId: splitCat(s.categoryId) })),
    };
    if (c.act(() => c.saveTransaction(full, editing))) {
      setForm((f) => ({ ...emptyForm(), type: editing ? 'expense' : f.type, accountId: f.accountId, date: f.date }));
      setEditing(null);
    }
  };

  const edit = (t: Transaction) => {
    setEditing(t.id);
    setForm({
      type: t.type,
      accountId: t.accountId,
      date: t.date,
      amount: cents(t.amount),
      payee: t.payee ?? '',
      note: t.note ?? '',
      splits:
        t.type === 'transfer'
          ? [{ categoryId: '', amount: '' }]
          : t.splits.length === 1
            ? [{ categoryId: t.splits[0].categoryId, amount: '' }]
            : t.splits.map((s) => ({ categoryId: s.categoryId, amount: cents(s.amount) })),
      toAccountId: t.toAccountId ?? '',
      toAmount: t.toAmount !== null && t.toAmount !== undefined ? cents(t.toAmount) : '',
    });
  };

  const typeBtn = (t: TxType) => (
    <button
      data-testid={`tx-type-${t}`}
      aria-pressed={form.type === t}
      className={form.type === t ? 'active' : ''}
      disabled={!!editing && form.type !== t}
      onClick={() => set({ type: t, splits: [{ categoryId: '', amount: '' }] })}
    >
      {t}
    </button>
  );

  return (
    <div>
      <h2>Transactions</h2>
      {canEdit && (
        <div className="form">
          <div>
            {typeBtn('expense')}
            {typeBtn('income')}
            {typeBtn('transfer')}
            {editing && <span className="editing"> editing </span>}
          </div>
          <select data-testid="tx-account" value={accountId} onChange={(e) => set({ accountId: e.target.value })}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input data-testid="tx-date" placeholder="YYYY-MM-DD" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          <input data-testid="tx-amount" placeholder="Amount" value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
          <input data-testid="tx-payee" placeholder="Payee" value={form.payee} onChange={(e) => set({ payee: e.target.value })} />
          <input data-testid="tx-note" placeholder="Note" value={form.note} onChange={(e) => set({ note: e.target.value })} />
          {form.type === 'transfer' ? (
            <div>
              <select data-testid="tx-to-account" value={toAccountId} onChange={(e) => set({ toAccountId: e.target.value })}>
                {toCandidates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <input
                data-testid="tx-to-amount"
                placeholder="Amount received"
                value={form.toAmount}
                onChange={(e) => set({ toAmount: e.target.value })}
              />
            </div>
          ) : (
            <div>
              {form.splits.map((s, i) => (
                <div key={i} className="split">
                  <select
                    data-testid="tx-split-category"
                    value={splitCat(s.categoryId)}
                    onChange={(e) => setSplit(i, { categoryId: e.target.value })}
                  >
                    {kindCats.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                  <input
                    data-testid="tx-split-amount"
                    placeholder="Split amount"
                    value={s.amount}
                    onChange={(e) => setSplit(i, { amount: e.target.value })}
                  />
                </div>
              ))}
              <button
                data-testid="tx-split-add"
                onClick={() => setForm((f) => ({ ...f, splits: [...f.splits, { categoryId: '', amount: '' }] }))}
              >
                Add split
              </button>
            </div>
          )}
          <button data-testid="tx-save" onClick={save}>
            {editing ? 'Save changes' : 'Save'}
          </button>
          {editing && (
            <button
              data-testid="tx-cancel-edit"
              onClick={() => {
                setEditing(null);
                setForm(emptyForm());
              }}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      <ul className="list">
        {txs.map((t) => {
          const acc = local.account[t.accountId];
          const to = t.toAccountId ? local.account[t.toAccountId] : undefined;
          return (
            <li key={t.id} data-testid="tx-row">
              <span className="date">{t.date}</span> <span className="type">{t.type}</span>{' '}
              <span data-testid="tx-amount-value" className="amount">
                {formatMoney(t.amount)}
              </span>{' '}
              <span className="account">
                {acc?.name ?? ''}
                {to ? ` → ${to.name}` : ''}
              </span>{' '}
              <span data-testid="tx-row-payee" className="payee">
                {t.payee}
              </span>{' '}
              <span data-testid="tx-row-note" className="note">
                {t.note}
              </span>{' '}
              <span className="cats">{t.splits.map((s) => local.category[s.categoryId]?.name ?? '').join(', ')}</span>{' '}
              {canEdit && (
                <>
                  <button data-testid="tx-edit" onClick={() => edit(t)}>
                    Edit
                  </button>
                  <button data-testid="tx-delete" onClick={() => c.act(() => c.deleteTransaction(t.id))}>
                    Delete
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

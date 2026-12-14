import { FormEvent, useState } from 'react';
import { ApiError, uuid } from '../api';
import { formatMoney, parseAmount, todayStr } from '../money';
import { sortTransactions } from '../store/compute';
import type { Entity } from '../store/engine';
import { FormError, Select, useAction, useStoreVersion, ValidationError } from '../ui';
import type { ScreenProps } from './Shell';

type TxType = 'expense' | 'income' | 'transfer';
interface SplitRow {
  categoryId: string;
  amount: string;
}

function pick(value: string, options: { id: string }[]): string {
  return options.some((o) => o.id === value) ? value : (options[0]?.id ?? '');
}

export function TransactionsScreen({ store }: ScreenProps) {
  useStoreVersion(store);
  const accounts = store.list('account');
  const categories = store.list('category');
  const txs = sortTransactions(store.list('transaction'), store.state.order);
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const catById = new Map(categories.map((c) => [c.id, c]));

  const [type, setType] = useState<TxType>('expense');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(todayStr());
  const [amount, setAmount] = useState('');
  const [payee, setPayee] = useState('');
  const [note, setNote] = useState('');
  const [splits, setSplits] = useState<SplitRow[]>([{ categoryId: '', amount: '' }]);
  const [toAccountId, setToAccountId] = useState('');
  const [toAmount, setToAmount] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const { run, error } = useAction(store);

  const kindCats = categories.filter((c) => c.kind === (type === 'income' ? 'income' : 'expense'));
  const effAccount = pick(accountId, accounts);
  const toOptions = accounts.filter((a) => a.id !== effAccount);
  const effTo = pick(toAccountId, toOptions);
  const effSplits = splits.map((s) => ({ ...s, categoryId: pick(s.categoryId, kindCats) }));

  const reset = () => {
    setAmount('');
    setPayee('');
    setNote('');
    setSplits([{ categoryId: '', amount: '' }]);
    setToAmount('');
    setEditing(null);
  };

  const buildData = (): Record<string, unknown> => {
    const amt = parseAmount(amount);
    if (amt === null || amt <= 0) throw new ValidationError('amount must be a positive decimal with at most 2 decimals');
    if (!effAccount) throw new ValidationError('account is required');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ValidationError('date must be YYYY-MM-DD');
    if (payee.length > 100) throw new ValidationError('payee too long');
    if (note.length > 200) throw new ValidationError('note too long');
    const base = { date, accountId: effAccount, amount: amt, payee, note };
    if (type === 'transfer') {
      if (!effTo) throw new ValidationError('destination account is required');
      const same = accById.get(effAccount)?.currency === accById.get(effTo)?.currency;
      let ta: number | null;
      if (toAmount.trim() === '') {
        if (!same) throw new ValidationError('toAmount is required for different currencies');
        ta = amt;
      } else {
        ta = parseAmount(toAmount);
        if (ta === null || ta <= 0) throw new ValidationError('toAmount must be a positive decimal');
        if (same) ta = amt;
      }
      return { ...base, splits: [], toAccountId: effTo, toAmount: ta };
    }
    const rows = effSplits.map((s, i) => {
      if (!s.categoryId) throw new ValidationError(`split ${i + 1}: category is required`);
      let a: number | null;
      if (effSplits.length === 1 && s.amount.trim() === '') a = amt;
      else a = parseAmount(s.amount);
      if (a === null || a <= 0) throw new ValidationError(`split ${i + 1}: amount must be positive`);
      return { categoryId: s.categoryId, amount: a };
    });
    if (rows.reduce((acc, r) => acc + r.amount, 0) !== amt) throw new ValidationError('split amounts must sum to amount');
    if (new Set(rows.map((r) => r.categoryId)).size !== rows.length) throw new ValidationError('split categories must be unique');
    if (rows.length > 20) throw new ValidationError('at most 20 splits');
    return { ...base, splits: rows, toAccountId: null, toAmount: null };
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(() => {
      const data = buildData();
      if (editing) {
        if (!store.local().transaction?.[editing]) throw new ApiError(404, 'NOT_FOUND', 'transaction no longer exists');
        store.mutate('transaction', 'update', editing, data);
      } else {
        store.mutate('transaction', 'create', uuid(), { type, ...data });
      }
      reset();
    });
  };

  const edit = (t: Entity) => {
    setEditing(t.id);
    setType(t.type);
    setAccountId(t.accountId);
    setDate(t.date);
    setAmount(formatMoney(t.amount));
    setPayee(t.payee ?? '');
    setNote(t.note ?? '');
    if (t.type === 'transfer') {
      setToAccountId(t.toAccountId ?? '');
      setToAmount(t.toAmount != null ? formatMoney(t.toAmount) : '');
      setSplits([{ categoryId: '', amount: '' }]);
    } else {
      const sp = (t.splits ?? []) as { categoryId: string; amount: number }[];
      setSplits(sp.length ? sp.map((s) => ({ categoryId: s.categoryId, amount: formatMoney(s.amount) })) : [{ categoryId: '', amount: '' }]);
      setToAccountId('');
      setToAmount('');
    }
  };

  const remove = (id: string) => void run(() => void store.mutate('transaction', 'delete', id));

  const typeBtn = (t: TxType) => (
    <button
      type="button"
      data-testid={`tx-type-${t}`}
      className={type === t ? 'active' : ''}
      aria-pressed={type === t}
      disabled={!!editing && type !== t}
      onClick={() => setType(t)}
    >
      {t}
    </button>
  );

  return (
    <section>
      <h3>Transactions</h3>
      {store.canWrite && (
        <form onSubmit={save}>
          {typeBtn('expense')}
          {typeBtn('income')}
          {typeBtn('transfer')}
          <Select testid="tx-account" value={effAccount} onChange={setAccountId} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          <input data-testid="tx-date" value={date} onChange={(e) => setDate(e.target.value)} placeholder="YYYY-MM-DD" />
          <input data-testid="tx-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" />
          <input data-testid="tx-payee" value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Payee" />
          <input data-testid="tx-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" />
          {type === 'transfer' ? (
            <>
              <Select testid="tx-to-account" value={effTo} onChange={setToAccountId} options={toOptions.map((a) => ({ value: a.id, label: a.name }))} />
              <input data-testid="tx-to-amount" value={toAmount} onChange={(e) => setToAmount(e.target.value)} placeholder="To amount" />
            </>
          ) : (
            <div>
              {effSplits.map((s, i) => (
                <div key={i}>
                  <Select
                    testid="tx-split-category"
                    value={s.categoryId}
                    onChange={(v) => setSplits(effSplits.map((x, j) => (j === i ? { ...x, categoryId: v } : x)))}
                    options={kindCats.map((c) => ({ value: c.id, label: c.name }))}
                  />
                  <input
                    data-testid="tx-split-amount"
                    value={s.amount}
                    placeholder="Split amount"
                    onChange={(e) => setSplits(effSplits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                  />
                </div>
              ))}
              <button type="button" data-testid="tx-split-add" onClick={() => setSplits([...effSplits, { categoryId: '', amount: '' }])}>
                Add split
              </button>
            </div>
          )}
          <button data-testid="tx-save" type="submit">
            {editing ? 'Save changes' : 'Save'}
          </button>
          {editing && (
            <button type="button" onClick={reset}>
              Cancel edit
            </button>
          )}
        </form>
      )}
      <FormError error={error} />
      <ul className="list">
        {txs.map((t) => (
          <li key={t.id} data-testid="tx-row">
            <span>{t.date}</span> <span>{t.type}</span> <span>{formatMoney(t.amount)}</span> <span>{t.payee}</span> <span>{t.note}</span>{' '}
            <small>
              {accById.get(t.accountId)?.name ?? ''}
              {t.type === 'transfer' ? ` → ${accById.get(t.toAccountId)?.name ?? ''}` : ''}
              {t.type !== 'transfer' && (t.splits ?? []).length
                ? ` [${(t.splits as { categoryId: string }[]).map((s) => catById.get(s.categoryId)?.name ?? '?').join(', ')}]`
                : ''}
            </small>
            {store.canWrite && (
              <>
                <button data-testid="tx-edit" onClick={() => edit(t)}>
                  Edit
                </button>
                <button data-testid="tx-delete" onClick={() => remove(t.id)}>
                  Delete
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

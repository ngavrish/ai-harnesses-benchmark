import { useMemo, useState, type ReactNode } from 'react';
import { balances } from '../core/compute';
import { formatAmount, parseAmount } from '../core/money';
import { list } from '../core/model';
import { newId } from '../core/storage';
import type { Account } from '../core/types';
import { useHH } from '../context';
import { FormError, RowBtn } from '../ui';

export function sortByOrder<T extends { id: string }>(items: T[], order: Record<string, number>): T[] {
  return [...items].sort((a, b) => (order[a.id] ?? 0) - (order[b.id] ?? 0) || (a.id < b.id ? -1 : 1));
}

export function Accounts(): ReactNode {
  const { store, snap } = useHH();
  const base = snap.state.household.baseCurrency;
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(base);
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editOpening, setEditOpening] = useState('');

  const accounts = useMemo(
    () => sortByOrder(list<Account>(snap.view, 'account'), snap.state.order),
    [snap.view, snap.state.order],
  );
  const bal = useMemo(() => balances(snap.view), [snap.view]);
  const canWrite = store.canWrite;

  const add = () => {
    const n = name.trim();
    if (!n || n.length > 50) return setError('VALIDATION: account name must be 1–50 characters');
    const c = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) return setError('VALIDATION: currency must be a 3-letter code');
    const ob = opening.trim() === '' ? 0 : parseAmount(opening, true);
    if (ob === null) return setError('VALIDATION: invalid opening balance');
    if (accounts.some((a) => a.name.trim().toLowerCase() === n.toLowerCase()))
      return setError('DUPLICATE_NAME: account name already exists');
    if (!store.create('account', { name: n, currency: c, openingBalance: ob }, newId()))
      return setError('FORBIDDEN: read-only access');
    setError(null);
    setName('');
    setOpening('');
  };

  const startEdit = (a: Account) => {
    setEditing(a.id);
    setEditName(a.name);
    setEditOpening(formatAmount(a.openingBalance ?? 0));
  };

  const saveEdit = (a: Account) => {
    const n = editName.trim();
    if (!n || n.length > 50) return setError('VALIDATION: account name must be 1–50 characters');
    const ob = editOpening.trim() === '' ? 0 : parseAmount(editOpening, true);
    if (ob === null) return setError('VALIDATION: invalid opening balance');
    store.update('account', a.id, { name: n, openingBalance: ob });
    setEditing(null);
    setError(null);
  };

  const del = (a: Account) => {
    const used = Object.values(snap.view.transaction ?? {}).some(
      (t) => t.accountId === a.id || t.toAccountId === a.id,
    );
    if (used) return setError('IN_USE: account has transactions');
    store.remove('account', a.id);
    setError(null);
  };

  return (
    <section>
      <h3>Accounts</h3>
      {canWrite && (
        <div className="form">
          <input data-testid="account-name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            data-testid="account-currency"
            placeholder="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          />
          <input
            data-testid="account-opening"
            placeholder="opening balance"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
          />
          <button data-testid="account-add" onClick={add}>
            Add
          </button>
        </div>
      )}
      <FormError error={error} />
      {accounts.map((a) => (
        <div key={a.id} className="row" data-testid="account-row">
          {editing === a.id ? (
            <>
              <input data-testid="account-edit-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input
                data-testid="account-edit-opening"
                value={editOpening}
                onChange={(e) => setEditOpening(e.target.value)}
              />
              <RowBtn testid="account-edit-save" label="Save" onClick={() => saveEdit(a)} />
            </>
          ) : (
            <span className="name">{a.name}</span>
          )}
          <span className="meta" data-meta={a.currency} />
          <span data-testid="account-balance" className="amount">
            {formatAmount(bal[a.id] ?? 0)}
          </span>
          {canWrite && editing !== a.id && <RowBtn testid="account-edit" label="Edit" onClick={() => startEdit(a)} />}
          {canWrite && <RowBtn testid="account-delete" label="Delete" onClick={() => del(a)} />}
        </div>
      ))}
    </section>
  );
}

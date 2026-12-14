import { FormEvent, useEffect, useRef, useState } from 'react';
import { uuid } from '../api';
import { formatMoney, parseAmount } from '../money';
import { accountBalance } from '../store/compute';
import { FormError, useAction, useStoreVersion, ValidationError } from '../ui';
import type { ScreenProps } from './Shell';
import { ApiError } from '../api';

export function AccountsScreen({ store }: ScreenProps) {
  useStoreVersion(store);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(store.state.info.baseCurrency);
  const [opening, setOpening] = useState('');
  const touched = useRef(false);
  const baseCurrency = store.state.info.baseCurrency;
  useEffect(() => {
    if (!touched.current) setCurrency(baseCurrency);
  }, [baseCurrency]);
  const { run, error } = useAction(store);
  const accounts = store.list('account');
  const txs = store.list('transaction');

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(() => {
      const n = name.trim();
      if (!n || n.length > 50) throw new ValidationError('name must be 1–50 characters');
      const cur = currency.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(cur)) throw new ValidationError('currency must be a 3-letter code');
      const ob = parseAmount(opening, { allowNegative: true, allowEmpty: true });
      if (ob === null) throw new ValidationError('opening balance must be a decimal with at most 2 decimals');
      if (accounts.some((a) => String(a.name).trim().toLowerCase() === n.toLowerCase()))
        throw new ApiError(409, 'DUPLICATE_NAME', 'account name already exists');
      store.mutate('account', 'create', uuid(), { name: n, currency: cur, openingBalance: ob });
      setName('');
      setOpening('');
    });
  };

  const remove = (id: string) =>
    void run(() => {
      if (txs.some((t) => t.accountId === id || t.toAccountId === id)) throw new ApiError(409, 'IN_USE', 'account has transactions');
      store.mutate('account', 'delete', id);
    });

  return (
    <section>
      <h3>Accounts</h3>
      {store.canWrite && (
        <form onSubmit={add}>
          <input data-testid="account-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input data-testid="account-currency" placeholder="Currency" value={currency} onChange={(e) => {
              touched.current = true;
              setCurrency(e.target.value);
            }} />
          <input data-testid="account-opening" placeholder="Opening balance" value={opening} onChange={(e) => setOpening(e.target.value)} />
          <button data-testid="account-add" type="submit">
            Add
          </button>
        </form>
      )}
      <FormError error={error} />
      <ul className="list">
        {accounts.map((a) => (
          <li key={a.id} data-testid="account-row">
            <span>{a.name}</span> <span>{a.currency}</span>{' '}
            <span data-testid="account-balance">{formatMoney(accountBalance(a, txs))}</span>
            {store.canWrite && (
              <button data-testid="account-delete" onClick={() => remove(a.id)}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

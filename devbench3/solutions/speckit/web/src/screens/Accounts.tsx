import { useState } from 'react';
import { computeBalances, sortByOrder } from '../calc';
import { useController, useHousehold } from '../context';
import { formatMoney } from '../money';
import { useCanEdit } from '../ui';

export function AccountsScreen() {
  const c = useController();
  const { data, local } = useHousehold();
  const canEdit = useCanEdit();
  const base = data?.info.baseCurrency ?? '';
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(base);
  const [opening, setOpening] = useState('');
  const accounts = sortByOrder(Object.values(local.account), data?.order ?? {});
  const balances = computeBalances(accounts, Object.values(local.transaction));

  const add = () => {
    if (c.act(() => c.addAccount(name, currency || base, opening))) {
      setName('');
      setOpening('');
    }
  };

  return (
    <div>
      <h2>Accounts</h2>
      {canEdit && (
        <div className="form">
          <input data-testid="account-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            data-testid="account-currency"
            placeholder="Currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
          />
          <input
            data-testid="account-opening"
            placeholder="Opening balance"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
          />
          <button data-testid="account-add" onClick={add}>
            Add account
          </button>
        </div>
      )}
      <ul className="list">
        {accounts.map((a) => (
          <li key={a.id} data-testid="account-row">
            <span className="name">{a.name}</span> <span className="cur">{a.currency}</span>{' '}
            <span data-testid="account-balance">{formatMoney(balances[a.id])}</span>{' '}
            {canEdit && (
              <button data-testid="account-delete" onClick={() => c.act(() => c.deleteAccount(a.id))}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

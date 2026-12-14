import { useEffect, useState } from 'react';
import { request } from '../api';
import { computeBudgets, currentMonth, isValidMonth, sortByOrder } from '../calc';
import { useAppState, useController, useHousehold } from '../context';
import { formatMoney } from '../money';
import type { BudgetView } from '../types';
import { useCanEdit } from '../ui';

export function BudgetsScreen() {
  const c = useController();
  const s = useAppState();
  const { data, local } = useHousehold();
  const canEdit = useCanEdit();
  const [month, setMonth] = useState(currentMonth());
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [rollover, setRollover] = useState(false);
  const order = data?.order ?? {};
  const expenseCats = sortByOrder(
    Object.values(local.category).filter((x) => x.kind === 'expense'),
    order,
  );
  const cat = categoryId && expenseCats.some((x) => x.id === categoryId) ? categoryId : (expenseCats[0]?.id ?? '');
  const hid = s.currentHid;
  const cursor = data?.cursor ?? 0;

  useEffect(() => {
    if (!hid || !isValidMonth(month)) return;
    let cancelled = false;
    request<BudgetView[]>(c.api(), 'GET', `/api/households/${hid}/budgets?month=${month}`)
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        c.store.updateHousehold(hid, (d) => ({ ...d, serverBudgets: { ...d.serverBudgets, [month]: list } }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hid, month, cursor]);

  const views = isValidMonth(month)
    ? computeBudgets(
        {
          budgets: Object.values(local.budget),
          categories: local.category,
          transactions: Object.values(local.transaction),
          accounts: local.account,
          rates: data?.rates ?? [],
          baseCurrency: data?.info.baseCurrency ?? '',
        },
        month,
      )
    : [];
  const serverList = data?.serverBudgets[month] ?? [];
  const serverOf = (id: string) => serverList.find((b) => b.id === id);

  const save = () => {
    if (c.act(() => c.saveBudget(month, cat, limit, rollover))) setLimit('');
  };

  return (
    <div>
      <h2>Budgets</h2>
      <input data-testid="budget-month" placeholder="YYYY-MM" value={month} onChange={(e) => setMonth(e.target.value)} />
      {canEdit && (
        <div className="form">
          <select data-testid="budget-category" value={cat} onChange={(e) => setCategoryId(e.target.value)}>
            {expenseCats.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <input data-testid="budget-limit" placeholder="Limit" value={limit} onChange={(e) => setLimit(e.target.value)} />
          <label>
            <input
              type="checkbox"
              data-testid="budget-rollover"
              checked={rollover}
              onChange={(e) => setRollover(e.target.checked)}
            />{' '}
            rollover
          </label>
          <button data-testid="budget-save" onClick={save}>
            Save budget
          </button>
        </div>
      )}
      <ul className="list">
        {views.map((b) => {
          const sv = serverOf(b.id);
          const spent = b.spent ?? sv?.spent ?? null;
          const remaining = b.remaining ?? sv?.remaining ?? null;
          return (
            <li key={b.id} data-testid="budget-row">
              <span className="name">{local.category[b.categoryId]?.name ?? ''}</span>{' '}
              <span className="limit">limit {formatMoney(b.limit)}</span>{' '}
              <span data-testid="budget-spent">{formatMoney(spent)}</span>{' '}
              <span data-testid="budget-remaining">{formatMoney(remaining)}</span>{' '}
              <span data-testid="budget-status">{remaining === null ? '—' : remaining >= 0 ? 'OK' : 'OVER'}</span>{' '}
              {b.rollover && <span className="rollover">rollover</span>}{' '}
              {canEdit && (
                <button data-testid="budget-delete" onClick={() => c.act(() => c.deleteBudget(b.id))}>
                  Delete
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

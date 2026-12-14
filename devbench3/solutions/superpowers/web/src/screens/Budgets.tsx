import { FormEvent, useEffect, useState } from 'react';
import { formatMoney, monthStr, parseAmount } from '../money';
import { budgetsForMonth } from '../store/compute';
import type { Entity } from '../store/engine';
import { FormError, Select, useAction, useStoreVersion, ValidationError } from '../ui';
import type { ScreenProps } from './Shell';

export function BudgetsScreen({ store, api }: ScreenProps) {
  useStoreVersion(store);
  const [month, setMonth] = useState(monthStr());
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [rollover, setRollover] = useState(false);
  const { run, error } = useAction(store);
  const expenseCats = store.list('category').filter((c) => c.kind === 'expense');
  const effCat = expenseCats.some((c) => c.id === categoryId) ? categoryId : (expenseCats[0]?.id ?? '');
  const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

  useEffect(() => {
    if (!validMonth) return;
    let alive = true;
    store.fetchRates().catch(() => undefined);
    api
      .get<Entity[]>(`${store.base}/budgets?month=${month}`)
      .then((list) => {
        if (alive && Array.isArray(list)) store.setServerBudgets(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, store, month, validMonth]);

  const rows = validMonth ? budgetsForMonth(store.local(), month, store.state.rates, store.state.info.baseCurrency) : [];

  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(() => {
      if (!validMonth) throw new ValidationError('month must be YYYY-MM');
      if (!effCat) throw new ValidationError('expense category is required');
      const lim = parseAmount(limit);
      if (lim === null || lim <= 0) throw new ValidationError('limit must be a positive decimal');
      const id = `${month}:${effCat}`;
      if (store.local().budget?.[id]) store.mutate('budget', 'update', id, { limit: lim, rollover });
      else store.mutate('budget', 'create', id, { month, categoryId: effCat, limit: lim, rollover });
      setLimit('');
    });
  };

  return (
    <section>
      <h3>Budgets</h3>
      <div className="form">
        <input data-testid="budget-month" value={month} onChange={(e) => setMonth(e.target.value)} placeholder="YYYY-MM" />
      </div>
      {store.canWrite && (
        <form onSubmit={save}>
          <Select testid="budget-category" value={effCat} onChange={setCategoryId} options={expenseCats.map((c) => ({ value: c.id, label: c.name }))} />
          <input data-testid="budget-limit" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="Limit" />
          <label>
            <input data-testid="budget-rollover" type="checkbox" checked={rollover} onChange={(e) => setRollover(e.target.checked)} /> rollover
          </label>
          <button data-testid="budget-save" type="submit">
            Save
          </button>
        </form>
      )}
      <FormError error={error} />
      <ul className="list">
        {rows.map((r) => {
          const srv = store.state.serverBudgets[r.budget.id];
          const useSrv = r.missingRate && srv && typeof srv.spent === 'number';
          const spent = useSrv ? srv.spent : r.spent;
          const remaining = useSrv ? srv.remaining : r.remaining;
          return (
            <li key={r.budget.id} data-testid="budget-row">
              <span>{r.categoryName}</span> <span>limit {formatMoney(r.budget.limit)}</span> spent{' '}
              <span data-testid="budget-spent">{formatMoney(spent)}</span> remaining{' '}
              <span data-testid="budget-remaining">{formatMoney(remaining)}</span>{' '}
              <span data-testid="budget-status">{remaining >= 0 ? 'OK' : 'OVER'}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

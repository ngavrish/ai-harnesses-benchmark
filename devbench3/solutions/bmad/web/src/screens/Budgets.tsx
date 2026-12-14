import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { computeBudgets } from '../core/compute';
import { currentMonth, isValidMonth } from '../core/dates';
import { formatAmount, parseAmount } from '../core/money';
import { list } from '../core/model';
import type { Category } from '../core/types';
import { useHH } from '../context';
import { FormError, RowBtn } from '../ui';
import { sortByOrder } from './Accounts';

export function Budgets(): ReactNode {
  const { store, snap } = useHH();
  const [month, setMonth] = useState(currentMonth());
  const [categoryId, setCategoryId] = useState('');
  const [limit, setLimit] = useState('');
  const [rollover, setRollover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canWrite = store.canWrite;

  const expenseCats = useMemo(
    () => sortByOrder(list<Category>(snap.view, 'category'), snap.state.order).filter((c) => c.kind === 'expense'),
    [snap.view, snap.state.order],
  );
  const catId = expenseCats.some((c) => c.id === categoryId) ? categoryId : (expenseCats[0]?.id ?? '');
  const validMonth = isValidMonth(month.trim());
  const m = month.trim();

  useEffect(() => {
    if (validMonth) void store.refreshBudgets(m);
  }, [store, m, validMonth, snap.state.cursor]);

  const rows = useMemo(
    () =>
      validMonth
        ? computeBudgets(snap.view, m, snap.state.household.baseCurrency, snap.state.rates, snap.state.budgetsCache)
        : [],
    [snap.view, m, validMonth, snap.state.household.baseCurrency, snap.state.rates, snap.state.budgetsCache],
  );

  const save = () => {
    if (!validMonth) return setError('VALIDATION: month must be YYYY-MM');
    if (!catId) return setError('VALIDATION: choose an expense category');
    const l = parseAmount(limit);
    if (l === null || l <= 0) return setError('VALIDATION: limit must be a positive amount');
    if (!store.saveBudget(m, catId, l, rollover)) return setError('FORBIDDEN: read-only access');
    setError(null);
    setLimit('');
  };

  return (
    <section>
      <h3>Budgets</h3>
      <div className="form">
        <input data-testid="budget-month" value={month} onChange={(e) => setMonth(e.target.value)} />
        {canWrite && (
          <>
            <select data-testid="budget-category" value={catId} onChange={(e) => setCategoryId(e.target.value)}>
              {expenseCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input data-testid="budget-limit" placeholder="limit" value={limit} onChange={(e) => setLimit(e.target.value)} />
            <label>
              <input
                data-testid="budget-rollover"
                type="checkbox"
                checked={rollover}
                onChange={(e) => setRollover(e.target.checked)}
              />{' '}
              rollover
            </label>
            <button data-testid="budget-save" onClick={save}>
              Save
            </button>
          </>
        )}
      </div>
      <FormError error={error} />
      {rows.map((r) => (
        <div key={r.budget.id} className="row" data-testid="budget-row">
          <span className="name">{r.categoryName}</span>
          <span className="meta" data-meta=" limit " />
          <span data-testid="budget-limit-value" className="amount">
            {formatAmount(r.budget.limit)}
          </span>
          <span className="meta" data-meta=" spent " />
          <span data-testid="budget-spent" className="amount">
            {formatAmount(r.spent)}
          </span>
          <span className="meta" data-meta=" remaining " />
          <span data-testid="budget-remaining" className="amount">
            {formatAmount(r.remaining)}
          </span>
          <span data-testid="budget-status">{r.remaining >= 0 ? 'OK' : 'OVER'}</span>
          {r.budget.rollover && <span className="meta" data-meta=" rollover" />}
          {canWrite && <RowBtn testid="budget-delete" label="Delete" onClick={() => store.remove('budget', r.budget.id)} />}
        </div>
      ))}
    </section>
  );
}

import { useState, type ReactNode } from 'react';
import { currentMonth, isValidMonth } from '../core/dates';
import { formatAmount } from '../core/money';
import { FormError, useApi, useHHRunner } from '../ui';

interface CashflowMonth {
  month: string;
  income: number;
  expense: number;
  net: number;
}

export function Reports(): ReactNode {
  const api = useApi();
  const [from, setFrom] = useState(currentMonth());
  const [to, setTo] = useState(currentMonth());
  const [months, setMonths] = useState<CashflowMonth[]>([]);
  const { error, setError, run } = useHHRunner();

  const show = () => {
    if (!isValidMonth(from.trim()) || !isValidMonth(to.trim())) return setError('VALIDATION: months must be YYYY-MM');
    void run(async () => {
      const res = await api<{ months: CashflowMonth[] }>(
        'GET',
        `/reports/cashflow?from=${encodeURIComponent(from.trim())}&to=${encodeURIComponent(to.trim())}`,
      );
      setMonths(res.months ?? []);
    });
  };

  return (
    <section>
      <h3>Reports</h3>
      <div className="form">
        <input data-testid="report-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input data-testid="report-to" value={to} onChange={(e) => setTo(e.target.value)} />
        <button data-testid="report-show" onClick={show}>
          Show
        </button>
      </div>
      <FormError error={error} />
      {months.map((m) => (
        <div key={m.month} className="row" data-testid="cashflow-row">
          <span>{m.month}</span>
          <span className="meta" data-meta=" income " />
          <span data-testid="cashflow-income" className="amount">
            {formatAmount(m.income)}
          </span>
          <span className="meta" data-meta=" expense " />
          <span data-testid="cashflow-expense" className="amount">
            {formatAmount(m.expense)}
          </span>
          <span className="meta" data-meta=" net " />
          <span data-testid="cashflow-net" className="amount">
            {formatAmount(m.net)}
          </span>
        </div>
      ))}
    </section>
  );
}

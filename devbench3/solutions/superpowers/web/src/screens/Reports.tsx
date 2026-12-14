import { FormEvent, useState } from 'react';
import { formatMoney, monthStr } from '../money';
import { FormError, useAction } from '../ui';
import type { ScreenProps } from './Shell';

interface Row {
  month: string;
  income: number;
  expense: number;
  net: number;
}

export function ReportsScreen({ store, api }: ScreenProps) {
  const [from, setFrom] = useState(monthStr());
  const [to, setTo] = useState(monthStr());
  const [rows, setRows] = useState<Row[]>([]);
  const { run, error } = useAction(store);

  const show = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setRows([]);
      const res = await api.get<{ months: Row[] }>(
        `${store.base}/reports/cashflow?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );
      setRows(res?.months ?? []);
    });
  };

  return (
    <section>
      <h3>Reports</h3>
      <form onSubmit={show}>
        <input data-testid="report-from" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="YYYY-MM" />
        <input data-testid="report-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="YYYY-MM" />
        <button data-testid="report-show" type="submit">
          Show
        </button>
      </form>
      <FormError error={error} />
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month} data-testid="cashflow-row">
              <td>{r.month}</td>
              <td data-testid="cashflow-income">{formatMoney(r.income)}</td>
              <td data-testid="cashflow-expense">{formatMoney(r.expense)}</td>
              <td data-testid="cashflow-net">{formatMoney(r.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

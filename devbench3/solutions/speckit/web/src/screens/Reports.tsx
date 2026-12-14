import { useState } from 'react';
import { request } from '../api';
import { currentMonth, sortByOrder } from '../calc';
import { useController, useHousehold } from '../context';
import { formatMoney } from '../money';
import { useCanEdit } from '../ui';

interface CashflowMonth {
  month: string;
  income: number;
  expense: number;
  net: number;
}

export function ReportsScreen() {
  const c = useController();
  const [from, setFrom] = useState(currentMonth());
  const [to, setTo] = useState(currentMonth());
  const [months, setMonths] = useState<CashflowMonth[] | null>(null);
  const show = async () => {
    const r = await c.online((cfg) =>
      request<{ months: CashflowMonth[] }>(cfg, 'GET', c.H(`/reports/cashflow?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)),
    );
    setMonths(r ? r.months : null);
  };
  return (
    <div>
      <h2>Reports</h2>
      <input data-testid="report-from" placeholder="YYYY-MM" value={from} onChange={(e) => setFrom(e.target.value)} />
      <input data-testid="report-to" placeholder="YYYY-MM" value={to} onChange={(e) => setTo(e.target.value)} />
      <button data-testid="report-show" onClick={show}>
        Show
      </button>
      {months && (
        <table>
          <thead>
            <tr>
              <th>Month</th>
              <th>Income</th>
              <th>Expense</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} data-testid="cashflow-row">
                <td>{m.month}</td>
                <td data-testid="cashflow-income">{formatMoney(m.income)}</td>
                <td data-testid="cashflow-expense">{formatMoney(m.expense)}</td>
                <td data-testid="cashflow-net">{formatMoney(m.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function ImportScreen() {
  const c = useController();
  const { data, local } = useHousehold();
  const canEdit = useCanEdit();
  const order = data?.order ?? {};
  const accounts = sortByOrder(Object.values(local.account), order);
  const cats = sortByOrder(Object.values(local.category), order);
  const inc = cats.filter((x) => x.kind === 'income');
  const exp = cats.filter((x) => x.kind === 'expense');
  const [accountId, setAccountId] = useState('');
  const [incomeId, setIncomeId] = useState('');
  const [expenseId, setExpenseId] = useState('');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const acc = accountId && local.account[accountId] ? accountId : (accounts[0]?.id ?? '');
  const ic = incomeId && inc.some((x) => x.id === incomeId) ? incomeId : (inc[0]?.id ?? '');
  const ec = expenseId && exp.some((x) => x.id === expenseId) ? expenseId : (exp[0]?.id ?? '');

  const run = async () => {
    setResult(null);
    await c.sync();
    const r = await c.online((cfg) =>
      request<{ imported: number; duplicates: number; errors: { line: number; message: string }[] }>(
        cfg,
        'POST',
        c.H(`/accounts/${acc}/import`),
        { csv, incomeCategoryId: ic, expenseCategoryId: ec },
      ),
    );
    if (r) {
      setResult(`imported ${r.imported}, duplicates ${r.duplicates}, errors ${r.errors.length}`);
      void c.sync();
    }
  };

  return (
    <div>
      <h2>Import</h2>
      <select data-testid="import-account" value={acc} onChange={(e) => setAccountId(e.target.value)}>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <select data-testid="import-income-category" value={ic} onChange={(e) => setIncomeId(e.target.value)}>
        {inc.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <select data-testid="import-expense-category" value={ec} onChange={(e) => setExpenseId(e.target.value)}>
        {exp.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <textarea data-testid="import-csv" rows={8} value={csv} onChange={(e) => setCsv(e.target.value)} />
      <button data-testid="import-run" onClick={run} disabled={!canEdit}>
        Import
      </button>
      {result && <div data-testid="import-result">{result}</div>}
    </div>
  );
}

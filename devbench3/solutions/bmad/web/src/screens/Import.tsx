import { useMemo, useState, type ReactNode } from 'react';
import { list } from '../core/model';
import type { Account, Category } from '../core/types';
import { useHH } from '../context';
import { FormError, useApi, useHHRunner } from '../ui';
import { sortByOrder } from './Accounts';

interface ImportResult {
  imported: number;
  duplicates: number;
  errors: { line: number; message: string }[];
}

export function Import(): ReactNode {
  const { store, snap } = useHH();
  const api = useApi();
  const accounts = useMemo(
    () => sortByOrder(list<Account>(snap.view, 'account'), snap.state.order),
    [snap.view, snap.state.order],
  );
  const categories = useMemo(
    () => sortByOrder(list<Category>(snap.view, 'category'), snap.state.order),
    [snap.view, snap.state.order],
  );
  const incomeCats = categories.filter((c) => c.kind === 'income');
  const expenseCats = categories.filter((c) => c.kind === 'expense');
  const [accountId, setAccountId] = useState('');
  const [incomeId, setIncomeId] = useState('');
  const [expenseId, setExpenseId] = useState('');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const { error, run } = useHHRunner('importRows');

  const acc = accounts.some((a) => a.id === accountId) ? accountId : (accounts[0]?.id ?? '');
  const inc = incomeCats.some((c) => c.id === incomeId) ? incomeId : (incomeCats[0]?.id ?? '');
  const exp = expenseCats.some((c) => c.id === expenseId) ? expenseId : (expenseCats[0]?.id ?? '');

  const doImport = () => {
    setResult(null);
    void run(async () => {
      const res = await api<ImportResult>('POST', `/accounts/${encodeURIComponent(acc)}/import`, {
        csv,
        incomeCategoryId: inc,
        expenseCategoryId: exp,
      });
      setResult(res);
      void store.sync();
    });
  };

  return (
    <section>
      <h3>Import CSV</h3>
      <div className="form">
        <select data-testid="import-account" value={acc} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select data-testid="import-income-category" value={inc} onChange={(e) => setIncomeId(e.target.value)}>
          {incomeCats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select data-testid="import-expense-category" value={exp} onChange={(e) => setExpenseId(e.target.value)}>
          {expenseCats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <textarea
        data-testid="import-csv"
        rows={8}
        cols={80}
        placeholder="date,amount,payee,note"
        value={csv}
        onChange={(e) => setCsv(e.target.value)}
      />
      <div className="form">
        {store.canWrite && (
          <button data-testid="import-run" onClick={doImport}>
            Import
          </button>
        )}
      </div>
      <FormError error={error} />
      {result && (
        <div>
          <div data-testid="import-result">
            imported {result.imported}, duplicates {result.duplicates}, errors {result.errors?.length ?? 0}
          </div>
          {(result.errors ?? []).map((e) => (
            <div key={e.line} className="muted">
              line {e.line}: {e.message}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

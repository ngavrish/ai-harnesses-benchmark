import { FormEvent, useState } from 'react';
import { FormError, Select, useAction, useStoreVersion, ValidationError } from '../ui';
import type { ScreenProps } from './Shell';

export function ImportScreen({ store, api }: ScreenProps) {
  useStoreVersion(store);
  const accounts = store.list('account');
  const cats = store.list('category');
  const incomeCats = cats.filter((c) => c.kind === 'income');
  const expenseCats = cats.filter((c) => c.kind === 'expense');
  const [accountId, setAccountId] = useState('');
  const [incomeId, setIncomeId] = useState('');
  const [expenseId, setExpenseId] = useState('');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const { run, error } = useAction(store, 'importRows');
  const pick = (v: string, list: { id: string }[]) => (list.some((x) => x.id === v) ? v : (list[0]?.id ?? ''));
  const effAcc = pick(accountId, accounts);
  const effInc = pick(incomeId, incomeCats);
  const effExp = pick(expenseId, expenseCats);

  const go = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setResult(null);
      if (!effAcc) throw new ValidationError('account is required');
      const res = await api.post<{ imported: number; duplicates: number; errors: unknown[] }>(
        `${store.base}/accounts/${encodeURIComponent(effAcc)}/import`,
        { csv, incomeCategoryId: effInc || null, expenseCategoryId: effExp || null },
      );
      setResult(`imported ${res.imported}, duplicates ${res.duplicates}, errors ${res.errors?.length ?? 0}`);
      void store.sync();
    });
  };

  return (
    <section>
      <h3>Import CSV</h3>
      {store.canWrite ? (
        <form onSubmit={go}>
          <Select testid="import-account" value={effAcc} onChange={setAccountId} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          <Select testid="import-income-category" value={effInc} onChange={setIncomeId} options={incomeCats.map((c) => ({ value: c.id, label: c.name }))} />
          <Select testid="import-expense-category" value={effExp} onChange={setExpenseId} options={expenseCats.map((c) => ({ value: c.id, label: c.name }))} />
          <textarea data-testid="import-csv" rows={8} cols={60} value={csv} onChange={(e) => setCsv(e.target.value)} />
          <button data-testid="import-run" type="submit">
            Import
          </button>
        </form>
      ) : (
        <p>Read-only access.</p>
      )}
      <FormError error={error} />
      {result && <div data-testid="import-result">{result}</div>}
    </section>
  );
}

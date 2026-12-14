import { useState, type ReactNode } from 'react';
import { currentMonth } from '../../core/dates';
import { formatAmount } from '../../core/money';
import { FormError, dash, useApi, useHHRunner } from '../../ui';
import { pick, q, useAccounts } from './common';

interface PerfMonth {
  month: string;
  bmv: number;
  emv: number;
  flows: number;
  return: string | null;
}

interface Perf {
  accountId: string;
  currency: string;
  months: PerfMonth[];
  twr: string | null;
  irr: string | null;
}

export function Performance(): ReactNode {
  const api = useApi();
  const accounts = useAccounts();
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState(currentMonth());
  const [to, setTo] = useState(currentMonth());
  const [perf, setPerf] = useState<Perf | null>(null);
  const { error, run } = useHHRunner();
  const acc = pick(accountId, accounts.map((a) => a.id));

  const show = () =>
    void run(async () => {
      setPerf(await api<Perf>('GET', `/accounts/${q(acc)}/performance?from=${q(from.trim())}&to=${q(to.trim())}`));
    });

  return (
    <section>
      <h3>Performance</h3>
      <div className="form">
        <select data-testid="perf-account" value={acc} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <input data-testid="perf-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input data-testid="perf-to" value={to} onChange={(e) => setTo(e.target.value)} />
        <button data-testid="perf-show" onClick={show}>
          Show
        </button>
      </div>
      <FormError error={error} />
      {perf && (
        <div>
          {perf.months.map((m) => (
            <div key={m.month} className="row" data-testid="perf-row">
              <span data-testid="perf-month">{m.month}</span>
              <span className="meta" data-meta={` BMV ${formatAmount(m.bmv)} EMV ${formatAmount(m.emv)} flows ${formatAmount(m.flows)} return `} />
              <span data-testid="perf-return">{dash(m.return)}</span>
            </div>
          ))}
          <div>
            TWR: <span data-testid="perf-twr">{dash(perf.twr)}</span>
          </div>
          <div>
            IRR: <span data-testid="perf-irr">{dash(perf.irr)}</span>
          </div>
        </div>
      )}
    </section>
  );
}

import { useState, type ReactNode } from 'react';
import { addDays, todayLocal } from '../../core/dates';
import { formatAmount } from '../../core/money';
import { FormError, dash, useApi, useHHRunner } from '../../ui';
import { pick, q, useAccounts } from './common';

interface ForecastRes {
  accountId: string;
  currency: string;
  opening: number;
  closing: number;
  min: { date: string; balance: number };
  firstNegative: string | null;
  points: { date: string; balance: number; events: { source: string; id: string; amount: number }[] }[];
}

export function Forecast(): ReactNode {
  const api = useApi();
  const accounts = useAccounts();
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState(todayLocal());
  const [to, setTo] = useState(addDays(todayLocal(), 30));
  const [fc, setFc] = useState<ForecastRes | null>(null);
  const { error, run } = useHHRunner();
  const acc = pick(accountId, accounts.map((a) => a.id));

  const show = () =>
    void run(async () => {
      setFc(await api<ForecastRes>('GET', `/accounts/${q(acc)}/forecast?from=${q(from.trim())}&to=${q(to.trim())}`));
    });

  return (
    <section>
      <h3>Forecast</h3>
      <div className="form">
        <select data-testid="fc-account" value={acc} onChange={(e) => setAccountId(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <input data-testid="fc-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input data-testid="fc-to" value={to} onChange={(e) => setTo(e.target.value)} />
        <button data-testid="fc-show" onClick={show}>
          Show
        </button>
      </div>
      <FormError error={error} />
      {fc && (
        <div>
          <div>
            Opening: <span data-testid="fc-opening">{formatAmount(fc.opening)}</span>
          </div>
          <div>
            Closing: <span data-testid="fc-closing">{formatAmount(fc.closing)}</span>
          </div>
          <div>
            Min: <span data-testid="fc-min">{formatAmount(fc.min.balance)}</span>{' '}
            <span data-testid="fc-min-date">{fc.min.date}</span>
          </div>
          <div>
            First negative: <span data-testid="fc-first-negative">{dash(fc.firstNegative)}</span>
          </div>
          {fc.points.map((p) => (
            <div key={p.date} className="row" data-testid="fc-point">
              <span>{p.date}</span>
              <span className="meta" data-meta=" " />
              <span data-testid="fc-balance">{formatAmount(p.balance)}</span>
              <span className="meta" data-meta={` (${p.events.map((e) => `${e.source} ${formatAmount(e.amount)}`).join(', ')})`} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

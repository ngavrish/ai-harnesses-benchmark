import { useState } from 'react';
import { request } from '../api';
import { currentMonth, sortByOrder, todayIso } from '../calc';
import { useController, useHousehold } from '../context';
import { formatMoney } from '../money';
import { Btn, Input, Select, enc } from './common';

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

function useAccountOptions() {
  const { data, local } = useHousehold();
  return sortByOrder(Object.values(local.account), data?.order ?? {}).map((a) => ({ value: a.id, label: a.name }));
}

export function PerformanceScreen() {
  const c = useController();
  const accounts = useAccountOptions();
  const [account, setAccount] = useState('');
  const [from, setFrom] = useState(currentMonth());
  const [to, setTo] = useState(currentMonth());
  const [perf, setPerf] = useState<Perf | null>(null);
  const acc = account && accounts.some((a) => a.value === account) ? account : (accounts[0]?.value ?? '');
  const show = async () => {
    const r = await c.online((cfg) =>
      request<Perf>(cfg, 'GET', c.H(`/accounts/${acc}/performance?from=${enc(from.trim())}&to=${enc(to.trim())}`)),
    );
    setPerf(r ?? null);
  };
  return (
    <div>
      <h2>Performance</h2>
      <div className="form">
        <Select testId="perf-account" value={acc} onChange={setAccount} options={accounts} />
        <Input testId="perf-from" value={from} onChange={setFrom} placeholder="YYYY-MM" />
        <Input testId="perf-to" value={to} onChange={setTo} placeholder="YYYY-MM" />
        <Btn testId="perf-show" onClick={() => void show()}>
          Show
        </Btn>
      </div>
      {perf && (
        <div>
          <table>
            <tbody>
              {perf.months.map((m) => (
                <tr key={m.month} data-testid="perf-row">
                  <td data-testid="perf-month">{m.month}</td>
                  <td>{formatMoney(m.bmv)}</td>
                  <td>{formatMoney(m.emv)}</td>
                  <td>{formatMoney(m.flows)}</td>
                  <td data-testid="perf-return">{m.return ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            TWR <span data-testid="perf-twr">{perf.twr ?? '—'}</span> IRR <span data-testid="perf-irr">{perf.irr ?? '—'}</span>
          </div>
        </div>
      )}
    </div>
  );
}

interface Forecast {
  accountId: string;
  currency: string;
  opening: number;
  closing: number;
  min: { date: string; balance: number };
  firstNegative: string | null;
  points: { date: string; balance: number; events: { source: string; id: string; amount: number }[] }[];
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function ForecastScreen() {
  const c = useController();
  const accounts = useAccountOptions();
  const [account, setAccount] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(addDays(todayIso(), 30));
  const [fc, setFc] = useState<Forecast | null>(null);
  const acc = account && accounts.some((a) => a.value === account) ? account : (accounts[0]?.value ?? '');
  const show = async () => {
    const r = await c.online((cfg) =>
      request<Forecast>(cfg, 'GET', c.H(`/accounts/${acc}/forecast?from=${enc(from.trim())}&to=${enc(to.trim())}`)),
    );
    setFc(r ?? null);
  };
  return (
    <div>
      <h2>Forecast</h2>
      <div className="form">
        <Select testId="fc-account" value={acc} onChange={setAccount} options={accounts} />
        <Input testId="fc-from" value={from} onChange={setFrom} placeholder="YYYY-MM-DD" />
        <Input testId="fc-to" value={to} onChange={setTo} placeholder="YYYY-MM-DD" />
        <Btn testId="fc-show" onClick={() => void show()}>
          Show
        </Btn>
      </div>
      {fc && (
        <div>
          <div>
            Opening <span data-testid="fc-opening">{formatMoney(fc.opening)}</span> Closing{' '}
            <span data-testid="fc-closing">{formatMoney(fc.closing)}</span> Min <span data-testid="fc-min">{formatMoney(fc.min?.balance)}</span>{' '}
            <span data-testid="fc-min-date">{fc.min?.date}</span> First negative{' '}
            <span data-testid="fc-first-negative">{fc.firstNegative ?? '—'}</span>
          </div>
          <ul className="list">
            {fc.points.map((p) => (
              <li key={p.date} data-testid="fc-point">
                <span className="date">{p.date}</span> <span data-testid="fc-balance">{formatMoney(p.balance)}</span>{' '}
                <span className="events">{p.events.map((e) => `${e.source} ${formatMoney(e.amount)}`).join(', ')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

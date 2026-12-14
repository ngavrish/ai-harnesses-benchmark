import { useState } from 'react';
import { monthStr, todayStr } from '../../money';
import { FormError, Select, useAction, useStoreVersion } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, enc, Field, money, useOnlineProbe } from './common';

function useAccountPick(store: ScreenProps['store']) {
  useStoreVersion(store);
  const accounts = store.list('account');
  const [acc, setAcc] = useState('');
  const eff = accounts.some((a) => a.id === acc) ? acc : (accounts[0]?.id ?? '');
  return { accounts, eff, setAcc };
}

const dash = (v: unknown) => (v === null || v === undefined ? '—' : String(v));

export function PerformanceScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  useOnlineProbe(run, api, store.base);
  const { accounts, eff, setAcc } = useAccountPick(store);
  const [from, setFrom] = useState(monthStr());
  const [to, setTo] = useState(monthStr());
  const [res, setRes] = useState<any | null>(null);
  const show = () =>
    void run(async () => {
      setRes(null);
      setRes(await api.get(`${store.base}/accounts/${enc(eff)}/performance?from=${enc(from)}&to=${enc(to)}`));
    });
  return (
    <section>
      <h3>Performance</h3>
      <div className="form">
        <Select testid="perf-account" value={eff} onChange={setAcc} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
        <Field testid="perf-from" value={from} onChange={setFrom} placeholder="YYYY-MM" />
        <Field testid="perf-to" value={to} onChange={setTo} placeholder="YYYY-MM" />
        <Btn testid="perf-show" onClick={show}>
          Show
        </Btn>
      </div>
      {res && (
        <div>
          <table>
            <tbody>
              {(res.months ?? []).map((m: any) => (
                <tr key={m.month} data-testid="perf-row">
                  <td data-testid="perf-month">{m.month}</td>
                  <td>BMV {money(m.bmv)}</td>
                  <td>EMV {money(m.emv)}</td>
                  <td>flows {money(m.flows)}</td>
                  <td data-testid="perf-return">{dash(m.return)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>
            TWR <span data-testid="perf-twr">{dash(res.twr)}</span> IRR <span data-testid="perf-irr">{dash(res.irr)}</span>
          </div>
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

export function ForecastScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  useOnlineProbe(run, api, store.base);
  const { accounts, eff, setAcc } = useAccountPick(store);
  const [from, setFrom] = useState(todayStr());
  const [to, setTo] = useState(todayStr());
  const [res, setRes] = useState<any | null>(null);
  const show = () =>
    void run(async () => {
      setRes(null);
      setRes(await api.get(`${store.base}/accounts/${enc(eff)}/forecast?from=${enc(from)}&to=${enc(to)}`));
    });
  return (
    <section>
      <h3>Forecast</h3>
      <div className="form">
        <Select testid="fc-account" value={eff} onChange={setAcc} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
        <Field testid="fc-from" value={from} onChange={setFrom} placeholder="YYYY-MM-DD" />
        <Field testid="fc-to" value={to} onChange={setTo} placeholder="YYYY-MM-DD" />
        <Btn testid="fc-show" onClick={show}>
          Show
        </Btn>
      </div>
      {res && (
        <div>
          <div>
            Opening <span data-testid="fc-opening">{money(res.opening)}</span> Closing <span data-testid="fc-closing">{money(res.closing)}</span> Min{' '}
            <span data-testid="fc-min">{money(res.min?.balance)}</span> ({res.min?.date}) First negative{' '}
            <span data-testid="fc-first-negative">{dash(res.firstNegative)}</span>
          </div>
          <ul className="list">
            {(res.points ?? []).map((p: any) => (
              <li key={p.date} data-testid="fc-point">
                {p.date} <span data-testid="fc-balance">{money(p.balance)}</span>{' '}
                <small>{(p.events ?? []).map((e: any) => `${e.source} ${money(e.amount)}`).join(', ')}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

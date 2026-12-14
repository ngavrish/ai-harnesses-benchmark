import { useCallback, useEffect, useState } from 'react';
import { todayStr } from '../../money';
import { FormError, Select, useAction } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, cents, enc, Field, money } from './common';

const KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];

export function AssetsScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  const B = store.base;
  const [assets, setAssets] = useState<any[]>([]);
  const [values, setValues] = useState<Record<string, any>>({});
  const [name, setName] = useState('');
  const [kind, setKind] = useState('real_estate');
  const [currency, setCurrency] = useState(store.state.info.baseCurrency);
  const [acquired, setAcquired] = useState(todayStr());
  const [cost, setCost] = useState('');
  const [commitment, setCommitment] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [vDate, setVDate] = useState(todayStr());
  const [vValue, setVValue] = useState('');
  const [fDate, setFDate] = useState(todayStr());
  const [fType, setFType] = useState('call');
  const [fAmount, setFAmount] = useState('');
  const [metrics, setMetrics] = useState<any | null>(null);

  const load = useCallback(async () => {
    const list = await api.get<any[]>(`${B}/assets`);
    const arr = Array.isArray(list) ? list : [];
    setAssets(arr);
    const vals: Record<string, any> = {};
    await Promise.all(
      arr.map(async (a) => {
        vals[a.id] = await api.get(`${B}/assets/${enc(a.id)}/value`).catch(() => null);
      }),
    );
    setValues(vals);
  }, [api, B]);
  useEffect(() => void run(load), [run, load]);

  const sel = assets.find((a) => a.id === selected) ?? null;

  const loadFund = useCallback(
    async (id: string) => {
      setMetrics(await api.get(`${B}/assets/${enc(id)}/fund`));
    },
    [api, B],
  );

  const add = () =>
    void run(async () => {
      await api.post(`${B}/assets`, {
        name: name.trim(),
        kind,
        entityId: null,
        currency: currency.trim().toUpperCase(),
        acquiredDate: acquired,
        acquisitionCost: cents(cost, 'cost', { allowEmpty: true }),
        commitment: kind === 'private_fund' ? cents(commitment, 'commitment') : null,
      });
      setName((v) => (v === name ? '' : v));
      setCost((v) => (v === cost ? '' : v));
      setCommitment((v) => (v === commitment ? '' : v));
      await load();
    });

  const select = (id: string) =>
    void run(async () => {
      setSelected(id);
      setMetrics(null);
      const a = assets.find((x) => x.id === id);
      if (a?.kind === 'private_fund') await loadFund(id);
    });

  const addValuation = () =>
    void run(async () => {
      if (!sel) return;
      await api.post(`${B}/valuations`, { assetId: sel.id, date: vDate, value: cents(vValue, 'value', { allowZero: true }) });
      setVValue((v) => (v === vValue ? '' : v));
      await load();
      if (sel.kind === 'private_fund') await loadFund(sel.id);
    });

  const addFlow = () =>
    void run(async () => {
      if (!sel) return;
      await api.post(`${B}/fundflows`, { assetId: sel.id, date: fDate, type: fType, amount: cents(fAmount, 'amount') });
      setFAmount((v) => (v === fAmount ? '' : v));
      await loadFund(sel.id);
    });

  return (
    <section>
      <h3>Assets</h3>
      {store.canWrite && (
        <div className="form">
          <Field testid="asset-name" value={name} onChange={setName} placeholder="Name" />
          <Select testid="asset-kind" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: k }))} />
          <Field testid="asset-currency" value={currency} onChange={setCurrency} placeholder="Currency" />
          <Field testid="asset-acquired" value={acquired} onChange={setAcquired} placeholder="YYYY-MM-DD" />
          <Field testid="asset-cost" value={cost} onChange={setCost} placeholder="Cost" />
          <Field testid="asset-commitment" value={commitment} onChange={setCommitment} placeholder="Commitment (funds)" />
          <Btn testid="asset-add" onClick={add}>
            Add asset
          </Btn>
        </div>
      )}
      <ul className="list">
        {assets.map((a) => (
          <li key={a.id} data-testid="asset-row" onClick={() => select(a.id)} style={{ cursor: 'pointer', fontWeight: a.id === selected ? 'bold' : undefined }}>
            {a.name} <small>{a.kind}</small> <span data-testid="asset-value">{money(values[a.id]?.value)}</span> {a.currency}
          </li>
        ))}
      </ul>
      {sel && store.canWrite && (
        <div>
          <h4>{sel.name}</h4>
          <div className="form">
            <Field testid="valuation-date" value={vDate} onChange={setVDate} placeholder="YYYY-MM-DD" />
            <Field testid="valuation-value" value={vValue} onChange={setVValue} placeholder="Value" />
            <Btn testid="valuation-add" onClick={addValuation}>
              Add valuation
            </Btn>
          </div>
          {sel.kind === 'private_fund' && (
            <div className="form">
              <Field testid="fundflow-date" value={fDate} onChange={setFDate} placeholder="YYYY-MM-DD" />
              <Select
                testid="fundflow-type"
                value={fType}
                onChange={setFType}
                options={['call', 'distribution', 'fee'].map((t) => ({ value: t, label: t }))}
              />
              <Field testid="fundflow-amount" value={fAmount} onChange={setFAmount} placeholder="Amount" />
              <Btn testid="fundflow-add" onClick={addFlow}>
                Add flow
              </Btn>
            </div>
          )}
        </div>
      )}
      {sel && sel.kind === 'private_fund' && metrics && (
        <div data-testid="fund-metrics">
          {`DPI ${metrics.dpi ?? '—'} TVPI ${metrics.tvpi ?? '—'} IRR ${metrics.irr ?? '—'} RVPI ${metrics.rvpi ?? '—'} paid-in ${money(metrics.paidIn)} NAV ${money(metrics.nav)}`}
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

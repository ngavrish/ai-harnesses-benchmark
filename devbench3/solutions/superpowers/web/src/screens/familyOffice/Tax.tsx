import { useState } from 'react';
import { formatMoney } from '../../money';
import { FormError, Select, useAction } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, cents, Check, Field, int, useOnlineProbe } from './common';

type Tab = 'ndfl' | 'ir' | 'ifi';

export function TaxScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  useOnlineProbe(run, api, store.base);
  const [tab, setTab] = useState<Tab>('ndfl');
  const [year, setYear] = useState<Record<Tab, string>>({ ndfl: '2026', ir: '2025', ifi: '2026' });
  const [main, setMain] = useState('');
  const [investment, setInvestment] = useState('');
  const [resident, setResident] = useState(true);
  const [income, setIncome] = useState('');
  const [situation, setSituation] = useState('single');
  const [parts, setParts] = useState('1');
  const [assetValue, setAssetValue] = useState('');
  const [assetMain, setAssetMain] = useState(false);
  const [assets, setAssets] = useState<{ value: number; mainResidence: boolean }[]>([]);
  const [debts, setDebts] = useState('');
  const [result, setResult] = useState<{ text: string; basis: string[] } | null>(null);

  const addAsset = () =>
    void run(() => {
      setAssets([...assets, { value: int(assetValue, 'asset value'), mainResidence: assetMain }]);
      setAssetValue('');
      setAssetMain(false);
    });

  const calc = () =>
    void run(async () => {
      setResult(null);
      const y = int(year[tab], 'year');
      if (tab === 'ndfl') {
        const r = await api.post<any>(`${store.base}/tax/ru/ndfl`, {
          year: y,
          resident,
          main: cents(main, 'main', { allowEmpty: true }),
          investment: cents(investment, 'investment', { allowEmpty: true }),
        });
        setResult({ text: formatMoney(r.total), basis: r.basis ?? [] });
      } else if (tab === 'ir') {
        const r = await api.post<any>(`${store.base}/tax/fr/ir`, { year: y, income: int(income || '0', 'income'), situation, parts: parts.trim() });
        setResult({ text: String(r.net), basis: r.basis ?? [] });
      } else {
        const list = [...assets];
        if (assetValue.trim()) list.push({ value: int(assetValue, 'asset value'), mainResidence: assetMain });
        const r = await api.post<any>(`${store.base}/tax/fr/ifi`, { year: y, assets: list, debts: int(debts || '0', 'debts') });
        setResult({ text: String(r.tax), basis: r.basis ?? [] });
      }
    });

  const tabBtn = (t: Tab, label: string) => (
    <button type="button" data-testid={`tax-tab-${t}`} className={tab === t ? 'active' : ''} onClick={() => { setTab(t); setResult(null); }}>
      {label}
    </button>
  );

  return (
    <section>
      <h3>Tax</h3>
      <div className="form">
        {tabBtn('ndfl', 'НДФЛ')}
        {tabBtn('ir', 'Impôt sur le revenu')}
        {tabBtn('ifi', 'IFI')}
      </div>
      <div className="form">
        <Field testid="tax-year" value={year[tab]} onChange={(v) => setYear({ ...year, [tab]: v })} placeholder="Year" />
        {tab === 'ndfl' && (
          <>
            <Field testid="tax-ndfl-main" value={main} onChange={setMain} placeholder="Main base (RUB)" />
            <Field testid="tax-ndfl-investment" value={investment} onChange={setInvestment} placeholder="Investment base (RUB)" />
            <Check testid="tax-ndfl-resident" checked={resident} onChange={setResident} label="resident" />
          </>
        )}
        {tab === 'ir' && (
          <>
            <Field testid="tax-ir-income" value={income} onChange={setIncome} placeholder="Income (EUR)" />
            <Select testid="tax-ir-situation" value={situation} onChange={setSituation} options={['single', 'couple'].map((s) => ({ value: s, label: s }))} />
            <Field testid="tax-ir-parts" value={parts} onChange={setParts} placeholder="Parts" />
          </>
        )}
        {tab === 'ifi' && (
          <>
            <Field testid="tax-ifi-asset-value" value={assetValue} onChange={setAssetValue} placeholder="Asset value (EUR)" />
            <Check testid="tax-ifi-asset-main" checked={assetMain} onChange={setAssetMain} label="main residence" />
            <Btn testid="tax-ifi-asset-add" onClick={addAsset}>Add asset</Btn>
            <Field testid="tax-ifi-debts" value={debts} onChange={setDebts} placeholder="Debts (EUR)" />
            <ul>
              {assets.map((a, i) => (
                <li key={i}>
                  {a.value}
                  {a.mainResidence ? ' (main residence)' : ''}
                </li>
              ))}
            </ul>
          </>
        )}
        <Btn testid="tax-calc" onClick={calc}>Calculate</Btn>
      </div>
      {result && (
        <div>
          Result: <span data-testid="tax-result">{result.text}</span>
          <div data-testid="tax-basis">
            {result.basis.map((b, i) => (
              <div key={i}>{b}</div>
            ))}
          </div>
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

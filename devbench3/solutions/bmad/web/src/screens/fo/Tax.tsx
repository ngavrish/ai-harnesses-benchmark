import { useState, type ReactNode } from 'react';
import { formatAmount, parseAmount, parseIntStrict } from '../../core/money';
import { FormError, useApi, useHHRunner } from '../../ui';

type Tab = 'ndfl' | 'ir' | 'ifi';

interface IfiAsset {
  value: number;
  mainResidence: boolean;
}

export function Tax(): ReactNode {
  const api = useApi();
  const { error, setError, run } = useHHRunner();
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
  const [assets, setAssets] = useState<IfiAsset[]>([]);
  const [debts, setDebts] = useState('0');
  const [result, setResult] = useState<{ text: string; basis: string[]; detail: string } | null>(null);

  const switchTab = (t: Tab) => {
    setTab(t);
    setResult(null);
    setError(null);
  };

  const addAsset = () => {
    const v = parseIntStrict(assetValue);
    if (v === null) return setError('VALIDATION: asset value must be a whole number of euros');
    setError(null);
    setAssets((a) => [...a, { value: v, mainResidence: assetMain }]);
    setAssetValue('');
    setAssetMain(false);
  };

  const calc = () => {
    setResult(null);
    const y = parseIntStrict(year[tab]);
    if (y === null) return setError('VALIDATION: invalid year');
    if (tab === 'ndfl') {
      const m = main.trim() === '' ? 0 : parseAmount(main);
      const inv = investment.trim() === '' ? 0 : parseAmount(investment);
      if (m === null || inv === null) return setError('VALIDATION: invalid amount');
      void run(async () => {
        const r = await api<{ total: number; basis: string[]; main: { tax: number }; investment: { tax: number } }>(
          'POST',
          '/tax/ru/ndfl',
          { year: y, resident, main: m, investment: inv },
        );
        setResult({
          text: String(Math.round(r.total / 100)),
          basis: r.basis ?? [],
          detail: `main ${formatAmount(r.main?.tax ?? 0)}, investment ${formatAmount(r.investment?.tax ?? 0)}`,
        });
      });
    } else if (tab === 'ir') {
      const inc = parseIntStrict(income);
      if (inc === null) return setError('VALIDATION: income must be a whole number of euros');
      void run(async () => {
        const r = await api<{ net: number; gross: number; decote: number; capApplied: boolean; basis: string[] }>(
          'POST',
          '/tax/fr/ir',
          { year: y, income: inc, situation, parts: parts.trim() },
        );
        setResult({
          text: String(r.net),
          basis: r.basis ?? [],
          detail: `gross ${r.gross}, decote ${r.decote}${r.capApplied ? ', cap applied' : ''}`,
        });
      });
    } else {
      const d = parseIntStrict(debts.trim() === '' ? '0' : debts);
      if (d === null) return setError('VALIDATION: debts must be a whole number of euros');
      const list = [...assets];
      if (assetValue.trim() !== '') {
        const pending = parseIntStrict(assetValue);
        if (pending === null) return setError('VALIDATION: asset value must be a whole number of euros');
        list.push({ value: pending, mainResidence: assetMain });
      }
      void run(async () => {
        const r = await api<{ tax: number; netTaxable: number; gross: number; decote: number; basis: string[] }>(
          'POST',
          '/tax/fr/ifi',
          { year: y, assets: list, debts: d },
        );
        setResult({
          text: String(r.tax),
          basis: r.basis ?? [],
          detail: `net taxable ${r.netTaxable}, gross ${r.gross}, decote ${r.decote}`,
        });
      });
    }
  };

  return (
    <section>
      <h3>Tax</h3>
      <div className="form">
        <button data-testid="tax-tab-ndfl" className={tab === 'ndfl' ? 'active' : ''} onClick={() => switchTab('ndfl')}>
          НДФЛ
        </button>
        <button data-testid="tax-tab-ir" className={tab === 'ir' ? 'active' : ''} onClick={() => switchTab('ir')}>
          IR
        </button>
        <button data-testid="tax-tab-ifi" className={tab === 'ifi' ? 'active' : ''} onClick={() => switchTab('ifi')}>
          IFI
        </button>
      </div>
      <div className="form">
        <label>
          Year{' '}
          <input
            data-testid="tax-year"
            value={year[tab]}
            size={6}
            onChange={(e) => setYear((y) => ({ ...y, [tab]: e.target.value }))}
          />
        </label>
      </div>
      {tab === 'ndfl' && (
        <div className="form">
          <input data-testid="tax-ndfl-main" placeholder="main base, RUB" value={main} onChange={(e) => setMain(e.target.value)} />
          <input
            data-testid="tax-ndfl-investment"
            placeholder="investment base, RUB"
            value={investment}
            onChange={(e) => setInvestment(e.target.value)}
          />
          <label>
            <input
              data-testid="tax-ndfl-resident"
              type="checkbox"
              checked={resident}
              onChange={(e) => setResident(e.target.checked)}
            />{' '}
            resident
          </label>
        </div>
      )}
      {tab === 'ir' && (
        <div className="form">
          <input data-testid="tax-ir-income" placeholder="income, EUR" value={income} onChange={(e) => setIncome(e.target.value)} />
          <select data-testid="tax-ir-situation" value={situation} onChange={(e) => setSituation(e.target.value)}>
            <option value="single">single</option>
            <option value="couple">couple</option>
          </select>
          <input data-testid="tax-ir-parts" placeholder="parts" value={parts} onChange={(e) => setParts(e.target.value)} />
        </div>
      )}
      {tab === 'ifi' && (
        <div>
          <div className="form">
            <input
              data-testid="tax-ifi-asset-value"
              placeholder="asset value, EUR"
              value={assetValue}
              onChange={(e) => setAssetValue(e.target.value)}
            />
            <label>
              <input
                data-testid="tax-ifi-asset-main"
                type="checkbox"
                checked={assetMain}
                onChange={(e) => setAssetMain(e.target.checked)}
              />{' '}
              main residence
            </label>
            <button data-testid="tax-ifi-asset-add" onClick={addAsset}>
              Add asset
            </button>
            <input data-testid="tax-ifi-debts" placeholder="debts, EUR" value={debts} onChange={(e) => setDebts(e.target.value)} />
          </div>
          {assets.map((a, i) => (
            <div key={i} className="row" data-testid="tax-ifi-asset-row">
              {a.value} EUR{a.mainResidence ? ' (main residence)' : ''}
            </div>
          ))}
        </div>
      )}
      <button data-testid="tax-calc" onClick={calc}>
        Calculate
      </button>
      <FormError error={error} />
      {result && (
        <div>
          <div>
            Result: <span data-testid="tax-result">{result.text}</span>
          </div>
          <div className="muted">{result.detail}</div>
          <div data-testid="tax-basis">
            {result.basis.map((b, i) => (
              <div key={i}>{b}</div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

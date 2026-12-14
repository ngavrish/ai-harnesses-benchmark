import { useState } from 'react';
import { request } from '../api';
import { UserError } from '../controller';
import { useController } from '../context';
import { formatMoney, parseIntStrict, parseMoney } from '../money';
import { Btn, Check, Input, Select } from './common';

type Tab = 'ndfl' | 'ir' | 'ifi';

const DEFAULT_YEAR: Record<Tab, string> = { ndfl: '2026', ir: '2025', ifi: '2026' };

function euros(v: string, what: string): number {
  const s = v.trim() === '' ? '0' : v.trim();
  const n = parseIntStrict(s);
  if (n === null || n < 0) throw new UserError(`VALIDATION: ${what} must be a non-negative whole number of euros`);
  return n;
}

function rub(v: string, what: string): number {
  const n = parseMoney(v.trim() === '' ? '0' : v);
  if (n === null) throw new UserError(`VALIDATION: ${what} must be a non-negative decimal amount`);
  return n;
}

export function TaxScreen() {
  const c = useController();
  const [tab, setTab] = useState<Tab>('ndfl');
  const [year, setYear] = useState<Record<Tab, string>>(DEFAULT_YEAR);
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
  const [result, setResult] = useState<{ text: string; basis: string[]; details: string } | null>(null);

  const switchTab = (t: Tab) => {
    setTab(t);
    setResult(null);
  };

  const addAsset = () => {
    c.act(() => {
      const v = euros(assetValue, 'asset value');
      setAssets((l) => [...l, { value: v, mainResidence: assetMain }]);
      setAssetValue('');
      setAssetMain(false);
    });
  };

  const calc = async () => {
    setResult(null);
    const y = Number(year[tab]);
    const r = await c.online(async (cfg) => {
      if (tab === 'ndfl') {
        const res = await request<any>(cfg, 'POST', c.H('/tax/ru/ndfl'), {
          year: y,
          resident,
          main: rub(main, 'main base'),
          investment: rub(investment, 'investment base'),
        });
        return {
          text: formatMoney(res.total),
          basis: res.basis as string[],
          details: `main ${formatMoney(res.main?.tax)}, investment ${formatMoney(res.investment?.tax)}`,
        };
      }
      if (tab === 'ir') {
        const res = await request<any>(cfg, 'POST', c.H('/tax/fr/ir'), {
          year: y,
          income: euros(income, 'income'),
          situation,
          parts: parts.trim(),
        });
        return {
          text: String(res.net),
          basis: res.basis as string[],
          details: `gross ${res.gross}, decote ${res.decote}, cap applied ${res.capApplied ? 'yes' : 'no'}`,
        };
      }
      const list = [...assets];
      if (assetValue.trim() !== '') list.push({ value: euros(assetValue, 'asset value'), mainResidence: assetMain });
      const res = await request<any>(cfg, 'POST', c.H('/tax/fr/ifi'), { year: y, assets: list, debts: euros(debts, 'debts') });
      return {
        text: String(res.tax),
        basis: res.basis as string[],
        details: `net taxable ${res.netTaxable}, gross ${res.gross}, decote ${res.decote}`,
      };
    });
    if (r) setResult(r);
  };

  return (
    <div>
      <h2>Tax</h2>
      <div>
        <Btn testId="tax-tab-ndfl" onClick={() => switchTab('ndfl')}>
          НДФЛ (RU)
        </Btn>
        <Btn testId="tax-tab-ir" onClick={() => switchTab('ir')}>
          IR (FR)
        </Btn>
        <Btn testId="tax-tab-ifi" onClick={() => switchTab('ifi')}>
          IFI (FR)
        </Btn>
      </div>
      <div className="form">
        <Input testId="tax-year" value={year[tab]} onChange={(v) => setYear((m) => ({ ...m, [tab]: v }))} placeholder="Year" />
        {tab === 'ndfl' && (
          <>
            <Input testId="tax-ndfl-main" value={main} onChange={setMain} placeholder="Main base, RUB" />
            <Input testId="tax-ndfl-investment" value={investment} onChange={setInvestment} placeholder="Investment base, RUB" />
            <Check testId="tax-ndfl-resident" checked={resident} onChange={setResident} label="resident" />
          </>
        )}
        {tab === 'ir' && (
          <>
            <Input testId="tax-ir-income" value={income} onChange={setIncome} placeholder="Income, EUR" />
            <Select
              testId="tax-ir-situation"
              value={situation}
              onChange={(v) => {
                setSituation(v);
                if (parts === '1' || parts === '2') setParts(v === 'couple' ? '2' : '1');
              }}
              options={[
                { value: 'single', label: 'single' },
                { value: 'couple', label: 'couple' },
              ]}
            />
            <Input testId="tax-ir-parts" value={parts} onChange={setParts} placeholder="Parts" />
          </>
        )}
        {tab === 'ifi' && (
          <>
            <ul className="list">
              {assets.map((a, i) => (
                <li key={i} data-testid="tax-ifi-asset">
                  {a.value} {a.mainResidence ? '(main residence)' : ''}
                </li>
              ))}
            </ul>
            <Input testId="tax-ifi-asset-value" value={assetValue} onChange={setAssetValue} placeholder="Asset value, EUR" />
            <Check testId="tax-ifi-asset-main" checked={assetMain} onChange={setAssetMain} label="main residence" />
            <Btn testId="tax-ifi-asset-add" onClick={addAsset}>
              Add asset
            </Btn>
            <Input testId="tax-ifi-debts" value={debts} onChange={setDebts} placeholder="Debts, EUR" />
          </>
        )}
        <Btn testId="tax-calc" onClick={() => void calc()}>
          Calculate
        </Btn>
      </div>
      {result && (
        <div>
          Result: <span data-testid="tax-result">{result.text}</span> <span className="details">({result.details})</span>
          <div data-testid="tax-basis" style={{ whiteSpace: 'pre-line' }}>
            {result.basis.join('\n')}
          </div>
        </div>
      )}
    </div>
  );
}

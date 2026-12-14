import { useEffect, useState } from 'react';
import { request } from '../api';
import { todayIso } from '../calc';
import { useController } from '../context';
import { formatMoney, parseMoney } from '../money';
import { UserError } from '../controller';
import { useCanEdit } from '../ui';
import { Btn, Input, Select, enc, useHouseholdInfo } from './common';

interface Asset {
  id: string;
  name: string;
  kind: string;
  entityId: string | null;
  currency: string;
  acquiredDate: string;
  acquisitionCost: number;
  commitment: number | null;
}

interface FundMetrics {
  called: number;
  fees: number;
  paidIn: number;
  distributed: number;
  unfunded: number;
  nav: number;
  dpi: string | null;
  rvpi: string | null;
  tvpi: string | null;
  irr: string | null;
}

const KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];

function money(v: string, what: string, allowZero = true): number {
  const m = parseMoney(v);
  if (m === null || (!allowZero && m <= 0)) throw new UserError(`VALIDATION: ${what} must be a ${allowZero ? 'non-negative' : 'positive'} decimal`);
  return m;
}

export function AssetsScreen() {
  const c = useController();
  const info = useHouseholdInfo();
  const canEdit = useCanEdit();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [values, setValues] = useState<Record<string, number | null>>({});
  const [name, setName] = useState('');
  const [kind, setKind] = useState('real_estate');
  const [currency, setCurrency] = useState(info?.baseCurrency ?? '');
  const [acquired, setAcquired] = useState(todayIso());
  const [cost, setCost] = useState('');
  const [commitment, setCommitment] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [valDate, setValDate] = useState(todayIso());
  const [valValue, setValValue] = useState('');
  const [ffDate, setFfDate] = useState(todayIso());
  const [ffType, setFfType] = useState('call');
  const [ffAmount, setFfAmount] = useState('');
  const [metrics, setMetrics] = useState<FundMetrics | null>(null);

  const loadMetrics = async (a: Asset | undefined) => {
    setMetrics(null);
    if (!a || a.kind !== 'private_fund') return;
    try {
      setMetrics(await request<FundMetrics>(c.api(), 'GET', c.H(`/assets/${a.id}/fund?asOf=${enc(todayIso())}`)));
    } catch (e) {
      c.handleError(e);
    }
  };

  const load = async () => {
    const list = await c.online((cfg) => request<Asset[]>(cfg, 'GET', c.H('/assets')));
    if (!list) return;
    setAssets(list);
    const vals: Record<string, number | null> = {};
    await Promise.all(
      list.map(async (a) => {
        try {
          const v = await request<{ value: number }>(c.api(), 'GET', c.H(`/assets/${a.id}/value?asOf=${enc(todayIso())}`));
          vals[a.id] = v.value;
        } catch {
          vals[a.id] = null;
        }
      }),
    );
    setValues(vals);
    return list;
  };

  useEffect(() => {
    void load();
  }, []);

  const selectedAsset = assets.find((a) => a.id === selected);

  const add = async () => {
    const r = await c.online((cfg) => {
      const body: Record<string, unknown> = {
        name: name.trim(),
        kind,
        currency: currency.trim().toUpperCase(),
        acquiredDate: acquired.trim(),
        acquisitionCost: money(cost, 'cost'),
        entityId: null,
      };
      if (kind === 'private_fund') body.commitment = money(commitment, 'commitment', false);
      return request<Asset>(cfg, 'POST', c.H('/assets'), body);
    });
    if (r) {
      setName('');
      setCost('');
      setCommitment('');
      await load();
    }
  };

  const addValuation = async () => {
    if (!selected) return;
    const r = await c.online((cfg) =>
      request(cfg, 'POST', c.H('/valuations'), { assetId: selected, date: valDate.trim(), value: money(valValue, 'value') }),
    );
    if (r) {
      setValValue('');
      const list = await load();
      await loadMetrics(list?.find((a) => a.id === selected));
    }
  };

  const addFundflow = async () => {
    if (!selected) return;
    const r = await c.online((cfg) =>
      request(cfg, 'POST', c.H('/fundflows'), { assetId: selected, date: ffDate.trim(), type: ffType, amount: money(ffAmount, 'amount', false) }),
    );
    if (r) {
      setFfAmount('');
      await loadMetrics(selectedAsset);
    }
  };

  const select = (a: Asset) => {
    setSelected(a.id);
    void loadMetrics(a);
  };

  return (
    <div>
      <h2>Assets</h2>
      {canEdit && (
        <div className="form">
          <Input testId="asset-name" value={name} onChange={setName} placeholder="Name" />
          <Select testId="asset-kind" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: k }))} />
          <Input testId="asset-currency" value={currency} onChange={(v) => setCurrency(v.toUpperCase())} placeholder="Currency" />
          <Input testId="asset-acquired" value={acquired} onChange={setAcquired} placeholder="Acquired YYYY-MM-DD" />
          <Input testId="asset-cost" value={cost} onChange={setCost} placeholder="Acquisition cost" />
          <Input testId="asset-commitment" value={commitment} onChange={setCommitment} placeholder="Commitment (funds)" />
          <Btn testId="asset-add" onClick={() => void add()}>
            Add asset
          </Btn>
        </div>
      )}
      <ul className="list">
        {assets.map((a) => (
          <li
            key={a.id}
            data-testid="asset-row"
            className={selected === a.id ? 'selected' : ''}
            onClick={() => select(a)}
            style={{ cursor: 'pointer' }}
          >
            <span className="name">{a.name}</span> <span className="kind">{a.kind}</span> <span className="cur">{a.currency}</span>{' '}
            <span data-testid="asset-value">{formatMoney(values[a.id])}</span>
          </li>
        ))}
      </ul>
      {selectedAsset && (
        <div className="details">
          <h4>{selectedAsset.name}</h4>
          {canEdit && (
            <div className="form">
              <Input testId="valuation-date" value={valDate} onChange={setValDate} placeholder="YYYY-MM-DD" />
              <Input testId="valuation-value" value={valValue} onChange={setValValue} placeholder="Value" />
              <Btn testId="valuation-add" onClick={() => void addValuation()}>
                Add valuation
              </Btn>
            </div>
          )}
          {selectedAsset.kind === 'private_fund' && (
            <div>
              {canEdit && (
                <div className="form">
                  <Input testId="fundflow-date" value={ffDate} onChange={setFfDate} placeholder="YYYY-MM-DD" />
                  <Select
                    testId="fundflow-type"
                    value={ffType}
                    onChange={setFfType}
                    options={['call', 'distribution', 'fee'].map((k) => ({ value: k, label: k }))}
                  />
                  <Input testId="fundflow-amount" value={ffAmount} onChange={setFfAmount} placeholder="Amount" />
                  <Btn testId="fundflow-add" onClick={() => void addFundflow()}>
                    Add flow
                  </Btn>
                </div>
              )}
              <div data-testid="fund-metrics">
                {metrics
                  ? `DPI ${metrics.dpi ?? '—'} TVPI ${metrics.tvpi ?? '—'} IRR ${metrics.irr ?? '—'} RVPI ${metrics.rvpi ?? '—'} called ${formatMoney(
                      metrics.called,
                    )} distributed ${formatMoney(metrics.distributed)} NAV ${formatMoney(metrics.nav)} unfunded ${formatMoney(metrics.unfunded)}`
                  : 'DPI — TVPI — IRR —'}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

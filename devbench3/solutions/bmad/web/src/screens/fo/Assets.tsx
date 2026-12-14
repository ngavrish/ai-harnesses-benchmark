import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { todayLocal } from '../../core/dates';
import { formatAmount, parseAmount } from '../../core/money';
import { useHH } from '../../context';
import { FormError, RowBtn, dash, useApi, useHHRunner } from '../../ui';
import { q, useList, type EntityRec } from './common';

const KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];

interface Asset {
  id: string;
  name: string;
  kind: string;
  entityId: string | null;
  currency: string;
  acquiredDate: string;
  acquisitionCost: number;
  disposedDate: string | null;
  disposalProceeds: number | null;
  commitment: number | null;
}

interface AssetValue {
  assetId: string;
  value: number;
  held: boolean;
  gain: number | null;
  realized?: number | null;
}

interface Fund {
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

interface Valuation {
  id: string;
  date: string;
  value: number;
  source: string;
}

interface FundFlow {
  id: string;
  date: string;
  type: string;
  amount: number;
}

export function fundMetricsText(f: Fund): string {
  return `DPI ${dash(f.dpi)} TVPI ${dash(f.tvpi)} RVPI ${dash(f.rvpi)} IRR ${dash(f.irr)}`;
}

export function Assets(): ReactNode {
  const { store, snap } = useHH();
  const api = useApi();
  const { error, run } = useHHRunner();
  const onErr = useMemo(() => (e: unknown) => void run(() => Promise.reject(e)), [run]);
  const [assets, reloadAssets] = useList<Asset>('/assets', onErr);
  const [entities] = useList<EntityRec>('/entities');
  const [values, setValues] = useState<Record<string, AssetValue>>({});
  const [name, setName] = useState('');
  const [kind, setKind] = useState('real_estate');
  const [currency, setCurrency] = useState(snap.state.household.baseCurrency);
  const [acquired, setAcquired] = useState(todayLocal());
  const [cost, setCost] = useState('');
  const [commitment, setCommitment] = useState('');
  const [entityId, setEntityId] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [valDate, setValDate] = useState(todayLocal());
  const [valValue, setValValue] = useState('');
  const [ffDate, setFfDate] = useState(todayLocal());
  const [ffType, setFfType] = useState('call');
  const [ffAmount, setFfAmount] = useState('');
  const [fund, setFund] = useState<Fund | null>(null);
  const [valuations, setValuations] = useState<Valuation[]>([]);
  const [flows, setFlows] = useState<FundFlow[]>([]);
  const canWrite = store.canWrite;
  const sel = assets.find((a) => a.id === selected) ?? null;

  const loadValues = useCallback(async () => {
    const out: Record<string, AssetValue> = {};
    for (const a of assets) {
      try {
        out[a.id] = await api<AssetValue>('GET', `/assets/${q(a.id)}/value`);
      } catch {
        /* shown as — */
      }
    }
    setValues(out);
  }, [assets, api]);

  useEffect(() => {
    void loadValues();
  }, [loadValues]);

  const loadSelected = useCallback(
    async (a: Asset) => {
      const vs = await api<Valuation[]>('GET', `/valuations?assetId=${q(a.id)}`);
      setValuations(vs ?? []);
      if (a.kind === 'private_fund') {
        setFund(await api<Fund>('GET', `/assets/${q(a.id)}/fund`));
        setFlows((await api<FundFlow[]>('GET', `/fundflows?assetId=${q(a.id)}`)) ?? []);
      } else {
        setFund(null);
        setFlows([]);
      }
    },
    [api],
  );

  const select = (a: Asset) => {
    setSelected(a.id);
    void run(() => loadSelected(a));
  };

  const add = () => {
    const c = parseAmount(cost);
    if (c === null) return void run(() => Promise.reject(new Error('VALIDATION: invalid acquisition cost')));
    let commit: number | null = null;
    if (kind === 'private_fund') {
      commit = parseAmount(commitment);
      if (commit === null || commit <= 0) return void run(() => Promise.reject(new Error('VALIDATION: invalid commitment')));
    }
    void run(async () => {
      await api('POST', '/assets', {
        name: name.trim(),
        kind,
        entityId: entityId || null,
        currency: currency.trim().toUpperCase(),
        acquiredDate: acquired.trim(),
        acquisitionCost: c,
        disposedDate: null,
        disposalProceeds: null,
        commitment: commit,
      });
      setName('');
      setCost('');
      setCommitment('');
      await reloadAssets();
    });
  };

  const addValuation = () => {
    if (!sel) return;
    const v = parseAmount(valValue);
    if (v === null) return void run(() => Promise.reject(new Error('VALIDATION: invalid value')));
    void run(async () => {
      await api('POST', '/valuations', { assetId: sel.id, date: valDate.trim(), value: v, source: '' });
      setValValue('');
      await loadValues();
      await loadSelected(sel);
    });
  };

  const addFlow = () => {
    if (!sel) return;
    const v = parseAmount(ffAmount);
    if (v === null || v <= 0) return void run(() => Promise.reject(new Error('VALIDATION: invalid amount')));
    void run(async () => {
      await api('POST', '/fundflows', { assetId: sel.id, date: ffDate.trim(), type: ffType, amount: v });
      setFfAmount('');
      await loadValues();
      await loadSelected(sel);
    });
  };

  const del = (a: Asset) =>
    void run(async () => {
      await api('DELETE', `/assets/${q(a.id)}`);
      if (selected === a.id) setSelected(null);
      await reloadAssets();
    });

  return (
    <section>
      <h3>Assets</h3>
      {canWrite && (
        <div className="form">
          <input data-testid="asset-name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
          <select data-testid="asset-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <input data-testid="asset-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} />
          <input data-testid="asset-acquired" value={acquired} onChange={(e) => setAcquired(e.target.value)} />
          <input data-testid="asset-cost" placeholder="cost" value={cost} onChange={(e) => setCost(e.target.value)} />
          <input
            data-testid="asset-commitment"
            placeholder="commitment (funds)"
            value={commitment}
            onChange={(e) => setCommitment(e.target.value)}
          />
          <select data-testid="asset-entity" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
            <option value="">(no entity)</option>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <button data-testid="asset-add" onClick={add}>
            Add asset
          </button>
        </div>
      )}
      <FormError error={error} />
      {assets.map((a) => (
        <div
          key={a.id}
          className={`row ${selected === a.id ? 'selected' : ''}`}
          data-testid="asset-row"
          role="button"
          style={{ cursor: 'pointer' }}
          onClick={() => select(a)}
        >
          <span className="name">{a.name}</span>
          <span className="meta" data-meta={` ${a.kind} ${a.currency} `} />
          <span data-testid="asset-value" className="amount">
            {values[a.id] ? formatAmount(values[a.id].value) : '—'}
          </span>
          {canWrite && <RowBtn testid="asset-delete" label="Delete" onClick={() => del(a)} />}
        </div>
      ))}
      {sel && (
        <div>
          <h4>{sel.name}</h4>
          {canWrite && (
            <div className="form">
              <input data-testid="valuation-date" value={valDate} onChange={(e) => setValDate(e.target.value)} />
              <input
                data-testid="valuation-value"
                placeholder="value"
                value={valValue}
                onChange={(e) => setValValue(e.target.value)}
              />
              <button data-testid="valuation-add" onClick={addValuation}>
                Add valuation
              </button>
            </div>
          )}
          {valuations.map((v) => (
            <div key={v.id} className="row" data-testid="valuation-row">
              {v.date} {formatAmount(v.value)}
            </div>
          ))}
          {sel.kind === 'private_fund' && (
            <div>
              {canWrite && (
                <div className="form">
                  <input data-testid="fundflow-date" value={ffDate} onChange={(e) => setFfDate(e.target.value)} />
                  <select data-testid="fundflow-type" value={ffType} onChange={(e) => setFfType(e.target.value)}>
                    <option value="call">call</option>
                    <option value="distribution">distribution</option>
                    <option value="fee">fee</option>
                  </select>
                  <input
                    data-testid="fundflow-amount"
                    placeholder="amount"
                    value={ffAmount}
                    onChange={(e) => setFfAmount(e.target.value)}
                  />
                  <button data-testid="fundflow-add" onClick={addFlow}>
                    Add flow
                  </button>
                </div>
              )}
              {flows.map((f) => (
                <div key={f.id} className="row" data-testid="fundflow-row">
                  {f.date} {f.type} {formatAmount(f.amount)}
                </div>
              ))}
              {fund && <div data-testid="fund-metrics">{fundMetricsText(fund)}</div>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

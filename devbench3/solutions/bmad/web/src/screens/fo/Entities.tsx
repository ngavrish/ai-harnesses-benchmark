import { useMemo, useState, type ReactNode } from 'react';
import { todayLocal } from '../../core/dates';
import { effectivePercents, type OwnerEdge } from '../../core/frac';
import { formatAmount } from '../../core/money';
import { useHH } from '../../context';
import { FormError, RowBtn, useApi, useHHRunner } from '../../ui';
import { pick, q, useList, type EntityRec } from './common';

const TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];

interface Ownership {
  id: string;
  ownerId: string;
  ownedId: string;
  percent: string;
  from: string;
  to: string | null;
}

interface StructureEntity {
  id: string;
  name: string;
  type: string;
  owners: { ownerId: string; percent: string }[];
}

interface Networth {
  entityId: string;
  asOf: string;
  direct: number;
  total: number;
  holdings: { entityId: string; effectivePercent: string; value: number }[];
}

export interface StructureRow {
  id: string;
  name: string;
  percent: string;
}

/** Effective share for every structure row, relative to the selected entity or to the ultimate owners. */
export function structureRows(entities: StructureEntity[], rootId: string | null): StructureRow[] {
  const edges: OwnerEdge[] = [];
  for (const e of entities) for (const o of e.owners) edges.push({ ownerId: o.ownerId, ownedId: e.id, percent: o.percent });
  const names = new Map(entities.map((e) => [e.id, e.name]));
  if (rootId && names.has(rootId)) {
    const eff = effectivePercents(rootId, edges);
    return entities.map((e) => ({
      id: e.id,
      name: e.name,
      percent: e.id === rootId ? '100.000000' : (eff.get(e.id)?.toFixed(6) ?? '0.000000'),
    }));
  }
  const roots = entities.filter((e) => e.owners.length === 0).map((e) => e.id);
  const effByRoot = new Map(roots.map((r) => [r, effectivePercents(r, edges)]));
  return entities.map((e) => {
    if (e.owners.length === 0) return { id: e.id, name: e.name, percent: '100.000000' };
    const parts: string[] = [];
    for (const r of roots) {
      const v = effByRoot.get(r)?.get(e.id);
      if (v && !v.isZero()) parts.push(`${names.get(r)} ${v.toFixed(6)}`);
    }
    return { id: e.id, name: e.name, percent: parts.length === 1 ? parts[0].slice(parts[0].lastIndexOf(' ') + 1) : parts.join('; ') || '0.000000' };
  });
}

export function Entities(): ReactNode {
  const { store } = useHH();
  const api = useApi();
  const { error, setError, run } = useHHRunner();
  const onErr = useMemo(() => (e: unknown) => void run(() => Promise.reject(e)), [run]);
  const [entities, reloadEntities] = useList<EntityRec>('/entities', onErr);
  const [ownerships, reloadOwnerships] = useList<Ownership>('/ownerships', onErr);
  const [name, setName] = useState('');
  const [type, setType] = useState('individual');
  const [taxId, setTaxId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [ownedId, setOwnedId] = useState('');
  const [percent, setPercent] = useState('');
  const [from, setFrom] = useState(todayLocal());
  const [to, setTo] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [structure, setStructure] = useState<StructureEntity[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [networth, setNetworth] = useState<Networth | null>(null);
  const canWrite = store.canWrite;
  const ids = entities.map((e) => e.id);
  const owner = pick(ownerId, ids);
  const ownedChoices = entities.filter((e) => e.type !== 'individual' && e.id !== owner).map((e) => e.id);
  const owned = pick(ownedId, ownedChoices);
  const nameOf = (id: string) => entities.find((e) => e.id === id)?.name ?? id;

  const add = () =>
    void run(async () => {
      await api('POST', '/entities', { name: name.trim(), type, taxId: taxId.trim() === '' ? null : taxId.trim() });
      setName('');
      setTaxId('');
      await reloadEntities();
    });

  const addOwnership = () => {
    if (!owner || !owned) return setError('VALIDATION: choose owner and owned entity');
    void run(async () => {
      await api('POST', '/ownerships', {
        ownerId: owner,
        ownedId: owned,
        percent: percent.trim(),
        from: from.trim(),
        to: to.trim() === '' ? null : to.trim(),
      });
      setPercent('');
      await reloadOwnerships();
    });
  };

  const loadNetworth = (id: string, asOf: string) =>
    run(async () => {
      const nw = await api<Networth>('GET', `/entities/${q(id)}/networth?asOf=${q(asOf)}`);
      setNetworth(nw);
    });

  const select = (id: string) => {
    setSelected(id);
    setNetworth(null);
    void loadNetworth(id, date.trim());
  };

  const showStructure = () =>
    void run(async () => {
      const s = await api<{ asOf: string; entities: StructureEntity[] }>('GET', `/structure?asOf=${q(date.trim())}`);
      setStructure(s.entities ?? []);
      if (selected) {
        const nw = await api<Networth>('GET', `/entities/${q(selected)}/networth?asOf=${q(date.trim())}`);
        setNetworth(nw);
      }
    });

  const removeEntity = (id: string) =>
    void run(async () => {
      await api('DELETE', `/entities/${q(id)}`);
      if (selected === id) setSelected(null);
      await reloadEntities();
    });

  const removeOwnership = (id: string) =>
    void run(async () => {
      await api('DELETE', `/ownerships/${q(id)}`);
      await reloadOwnerships();
    });

  const rows = structure ? structureRows(structure, selected) : [];

  return (
    <section>
      <h3>Entities</h3>
      {canWrite && (
        <div className="form">
          <input data-testid="entity-name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
          <select data-testid="entity-type" value={type} onChange={(e) => setType(e.target.value)}>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input data-testid="entity-taxid" placeholder="tax id" value={taxId} onChange={(e) => setTaxId(e.target.value)} />
          <button data-testid="entity-add" onClick={add}>
            Add entity
          </button>
        </div>
      )}
      <FormError error={error} />
      {entities.map((e) => (
        <div
          key={e.id}
          className={`row ${selected === e.id ? 'selected' : ''}`}
          data-testid="entity-row"
          role="button"
          style={{ cursor: 'pointer' }}
          onClick={() => select(e.id)}
        >
          <span className="name">{e.name}</span>
          <span className="meta" data-meta={` ${e.type}${e.taxId ? ` · ${e.taxId}` : ''}`} />
          {canWrite && <RowBtn testid="entity-delete" label="Delete" onClick={() => removeEntity(e.id)} />}
        </div>
      ))}
      {selected && networth && networth.entityId === selected && (
        <div>
          {nameOf(selected)} net worth: <span data-testid="entity-networth">{formatAmount(networth.total)}</span>
          <span className="muted"> (direct {formatAmount(networth.direct)})</span>
          {networth.holdings.map((h) => (
            <div key={h.entityId} className="muted" data-testid="networth-holding">
              {nameOf(h.entityId)} {h.effectivePercent}% {formatAmount(h.value)}
            </div>
          ))}
        </div>
      )}
      <h4>Ownership</h4>
      {canWrite && (
        <div className="form">
          <select data-testid="own-owner" value={owner} onChange={(e) => setOwnerId(e.target.value)}>
            {entities.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <select data-testid="own-owned" value={owned} onChange={(e) => setOwnedId(e.target.value)}>
            {entities
              .filter((e) => ownedChoices.includes(e.id))
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
          <input data-testid="own-percent" placeholder="percent" value={percent} onChange={(e) => setPercent(e.target.value)} />
          <input data-testid="own-from" placeholder="from" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input data-testid="own-to" placeholder="to (optional)" value={to} onChange={(e) => setTo(e.target.value)} />
          <button data-testid="own-add" onClick={addOwnership}>
            Add ownership
          </button>
        </div>
      )}
      {ownerships.map((o) => (
        <div key={o.id} className="row" data-testid="own-row">
          {nameOf(o.ownerId)} → {nameOf(o.ownedId)} {o.percent}% from {o.from}
          {o.to ? ` to ${o.to}` : ''}
          {canWrite && <RowBtn testid="own-delete" label="Delete" onClick={() => removeOwnership(o.id)} />}
        </div>
      ))}
      <h4>Structure</h4>
      <div className="form">
        <input data-testid="structure-date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button data-testid="structure-show" onClick={showStructure}>
          Show structure
        </button>
      </div>
      {rows.map((r) => (
        <div key={r.id} className="row" data-testid="structure-row">
          <span className="name">{r.name}</span> <span data-testid="structure-percent">{r.percent}</span>
        </div>
      ))}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { request } from '../api';
import { todayIso } from '../calc';
import { useController } from '../context';
import { formatMoney } from '../money';
import { effectivePercents, formatRat } from '../rat';
import { useCanEdit } from '../ui';
import { Btn, Input, Select, enc, optStr } from './common';

export interface LegalEntity {
  id: string;
  name: string;
  type: string;
  taxId: string | null;
  version: number;
}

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

export const ENTITY_TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];

export function EntitiesScreen() {
  const c = useController();
  const canEdit = useCanEdit();
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [ownerships, setOwnerships] = useState<Ownership[]>([]);
  const [name, setName] = useState('');
  const [type, setType] = useState('llc');
  const [taxId, setTaxId] = useState('');
  const [owner, setOwner] = useState('');
  const [owned, setOwned] = useState('');
  const [percent, setPercent] = useState('');
  const [from, setFrom] = useState(todayIso());
  const [selected, setSelected] = useState<string | null>(null);
  const [networth, setNetworth] = useState<Networth | null>(null);
  const [structDate, setStructDate] = useState(todayIso());
  const [structure, setStructure] = useState<{ id: string; name: string; percent: string }[] | null>(null);

  const load = async () => {
    const r = await c.online(async (cfg) => {
      const [e, o] = await Promise.all([
        request<LegalEntity[]>(cfg, 'GET', c.H('/entities')),
        request<Ownership[]>(cfg, 'GET', c.H('/ownerships')),
      ]);
      return { e, o };
    });
    if (r) {
      setEntities(r.e);
      setOwnerships(r.o);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const opts = entities.map((e) => ({ value: e.id, label: e.name }));
  const ownerId = owner && entities.some((e) => e.id === owner) ? owner : (entities[0]?.id ?? '');
  const ownedCandidates = entities.filter((e) => e.id !== ownerId && e.type !== 'individual');
  const ownedId = owned && ownedCandidates.some((e) => e.id === owned) ? owned : (ownedCandidates[0]?.id ?? '');

  const add = async () => {
    const r = await c.online((cfg) =>
      request<LegalEntity>(cfg, 'POST', c.H('/entities'), { name: name.trim(), type, taxId: optStr(taxId) }),
    );
    if (r) {
      setName('');
      setTaxId('');
      await load();
    }
  };

  const addOwnership = async () => {
    const r = await c.online((cfg) =>
      request<Ownership>(cfg, 'POST', c.H('/ownerships'), { ownerId, ownedId, percent: percent.trim(), from: from.trim(), to: null }),
    );
    if (r) {
      setPercent('');
      await load();
    }
  };

  const select = async (id: string) => {
    setSelected(id);
    setNetworth(null);
    const r = await c.online((cfg) => request<Networth>(cfg, 'GET', c.H(`/entities/${id}/networth?asOf=${enc(todayIso())}`)));
    if (r) setNetworth(r);
  };

  const showStructure = async () => {
    const r = await c.online((cfg) =>
      request<{ asOf: string; entities: StructureEntity[] }>(cfg, 'GET', c.H(`/structure?asOf=${enc(structDate.trim())}`)),
    );
    if (!r) return;
    let eff: Record<string, string> = {};
    if (selected) {
      let nw: Networth | null;
      try {
        nw = await request<Networth>(c.api(), 'GET', c.H(`/entities/${selected}/networth?asOf=${enc(structDate.trim())}`));
      } catch {
        nw = null;
      }
      if (nw) {
        eff[selected] = '100.000000';
        for (const h of nw.holdings) eff[h.entityId] = h.effectivePercent;
      } else {
        const edges = r.entities.flatMap((e) => e.owners.map((o) => ({ ownerId: o.ownerId, ownedId: e.id, percent: o.percent })));
        const m = effectivePercents(selected, edges);
        eff = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, formatRat(v, 6)]));
      }
    }
    setStructure(
      r.entities.map((e) => {
        let p: string;
        if (selected) p = eff[e.id] ?? '0.000000';
        else {
          const edges = e.owners.map((o) => ({ ownerId: o.ownerId, ownedId: e.id, percent: o.percent }));
          const sum = edges.reduce((acc, x) => acc + Number(x.percent), 0);
          p = sum.toString();
        }
        return { id: e.id, name: e.name, percent: p };
      }),
    );
  };

  const nameOf = (id: string) => entities.find((e) => e.id === id)?.name ?? id;

  return (
    <div>
      <h2>Entities</h2>
      {canEdit && (
        <div className="form">
          <Input testId="entity-name" value={name} onChange={setName} placeholder="Name" />
          <Select testId="entity-type" value={type} onChange={setType} options={ENTITY_TYPES.map((t) => ({ value: t, label: t }))} />
          <Input testId="entity-taxid" value={taxId} onChange={setTaxId} placeholder="Tax ID" />
          <Btn testId="entity-add" onClick={() => void add()}>
            Add entity
          </Btn>
        </div>
      )}
      <ul className="list">
        {entities.map((e) => (
          <li
            key={e.id}
            data-testid="entity-row"
            className={selected === e.id ? 'selected' : ''}
            onClick={() => void select(e.id)}
            style={{ cursor: 'pointer' }}
          >
            <span className="name">{e.name}</span> <span className="type">{e.type}</span>
            {e.taxId ? <span className="taxid"> {e.taxId}</span> : null}
          </li>
        ))}
      </ul>
      {selected && (
        <div>
          Net worth of {nameOf(selected)}:{' '}
          <span data-testid="entity-networth">{networth ? formatMoney(networth.total) : '—'}</span>
          {networth && <span className="direct"> (direct {formatMoney(networth.direct)})</span>}
        </div>
      )}
      {canEdit && (
        <div className="form">
          <h4>Ownership</h4>
          <Select testId="own-owner" value={ownerId} onChange={setOwner} options={opts} />
          <Select
            testId="own-owned"
            value={ownedId}
            onChange={setOwned}
            options={ownedCandidates.map((e) => ({ value: e.id, label: e.name }))}
          />
          <Input testId="own-percent" value={percent} onChange={setPercent} placeholder="Percent" />
          <Input testId="own-from" value={from} onChange={setFrom} placeholder="From YYYY-MM-DD" />
          <Btn testId="own-add" onClick={() => void addOwnership()}>
            Add ownership
          </Btn>
        </div>
      )}
      <ul className="list">
        {ownerships.map((o) => (
          <li key={o.id} data-testid="own-row">
            {nameOf(o.ownerId)} → {nameOf(o.ownedId)}: {o.percent}% from {o.from}
            {o.to ? ` to ${o.to}` : ''}
          </li>
        ))}
      </ul>
      <div className="form">
        <h4>Structure</h4>
        <Input testId="structure-date" value={structDate} onChange={setStructDate} placeholder="YYYY-MM-DD" />
        <Btn testId="structure-show" onClick={() => void showStructure()}>
          Show structure
        </Btn>
      </div>
      {structure && (
        <ul className="list">
          {structure.map((r) => (
            <li key={r.id} data-testid="structure-row">
              <span className="name">{r.name}</span> <span data-testid="structure-percent">{r.percent}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

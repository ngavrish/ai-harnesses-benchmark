import { useCallback, useEffect, useState } from 'react';
import { todayStr } from '../../money';
import { FormError, Select, useAction, ValidationError } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, enc, Field, money } from './common';

const TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];

export function EntitiesScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  const [list, setList] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [type, setType] = useState('llc');
  const [taxId, setTaxId] = useState('');
  const [owner, setOwner] = useState('');
  const [owned, setOwned] = useState('');
  const [percent, setPercent] = useState('');
  const [from, setFrom] = useState(todayStr());
  const [date, setDate] = useState(todayStr());
  const [selected, setSelected] = useState<string | null>(null);
  const [networth, setNetworth] = useState<any | null>(null);
  const [rows, setRows] = useState<{ name: string; percent: string }[]>([]);
  const [ownerships, setOwnerships] = useState<any[]>([]);
  const B = store.base;

  const load = useCallback(async () => {
    const [e, o] = await Promise.all([api.get<any[]>(`${B}/entities`), api.get<any[]>(`${B}/ownerships`).catch(() => [])]);
    setList(Array.isArray(e) ? e : []);
    setOwnerships(Array.isArray(o) ? o : []);
  }, [api, B]);
  useEffect(() => void run(load), [run, load]);

  const opts = list.map((e) => ({ value: e.id, label: e.name }));
  const pickE = (v: string, i = 0) => (list.some((e) => e.id === v) ? v : (list[i]?.id ?? ''));
  const effOwner = pickE(owner);
  const effOwned = pickE(owned, 1);
  const nameOf = (id: string) => list.find((e) => e.id === id)?.name ?? id;

  const add = () =>
    void run(async () => {
      await api.post(`${B}/entities`, { name: name.trim(), type, taxId: taxId.trim() || null });
      setName((v) => (v === name ? '' : v));
      setTaxId((v) => (v === taxId ? '' : v));
      await load();
    });

  const addOwn = () =>
    void run(async () => {
      await api.post(`${B}/ownerships`, { ownerId: effOwner, ownedId: effOwned, percent: percent.trim(), from, to: null });
      setPercent((v) => (v === percent ? '' : v));
      await load();
    });

  const select = (id: string) =>
    void run(async () => {
      setSelected(id);
      setNetworth(null);
      const nw = await api.get(`${B}/entities/${enc(id)}/networth`);
      setNetworth(nw);
    });

  const showStructure = () =>
    void run(async () => {
      const target = selected ?? rootEntity(list, ownerships, date);
      if (!target) throw new ValidationError('no entity selected');
      const nw = await api.get<any>(`${B}/entities/${enc(target)}/networth?asOf=${enc(date)}`);
      setSelected(target);
      setNetworth(nw);
      setRows((nw?.holdings ?? []).map((h: any) => ({ name: nameOf(h.entityId), percent: String(h.effectivePercent) })));
    });

  return (
    <section>
      <h3>Entities</h3>
      {store.canWrite && (
        <div className="form">
          <Field testid="entity-name" value={name} onChange={setName} placeholder="Name" />
          <Select testid="entity-type" value={type} onChange={setType} options={TYPES.map((t) => ({ value: t, label: t }))} />
          <Field testid="entity-taxid" value={taxId} onChange={setTaxId} placeholder="Tax id" />
          <Btn testid="entity-add" onClick={add}>
            Add entity
          </Btn>
        </div>
      )}
      <ul className="list">
        {list.map((e) => (
          <li key={e.id} data-testid="entity-row" onClick={() => select(e.id)} style={{ cursor: 'pointer', fontWeight: e.id === selected ? 'bold' : undefined }}>
            {e.name}
          </li>
        ))}
      </ul>
      {selected && networth && (
        <div>
          {nameOf(selected)} net worth: <span data-testid="entity-networth">{money(networth.total)}</span> (direct {money(networth.direct)})
        </div>
      )}
      {store.canWrite && (
        <div className="form">
          <Select testid="own-owner" value={effOwner} onChange={setOwner} options={opts} />
          <Select testid="own-owned" value={effOwned} onChange={setOwned} options={opts} />
          <Field testid="own-percent" value={percent} onChange={setPercent} placeholder="%" />
          <Field testid="own-from" value={from} onChange={setFrom} placeholder="YYYY-MM-DD" />
          <Btn testid="own-add" onClick={addOwn}>
            Add ownership
          </Btn>
        </div>
      )}
      <ul className="list">
        {ownerships.map((o) => (
          <li key={o.id}>
            {nameOf(o.ownerId)} → {nameOf(o.ownedId)}: {o.percent}% from {o.from}
            {o.to ? ` to ${o.to}` : ''}
          </li>
        ))}
      </ul>
      <div className="form">
        <Field testid="structure-date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" />
        <Btn testid="structure-show" onClick={showStructure}>
          Show structure
        </Btn>
      </div>
      <ul className="list">
        {rows.map((r, i) => (
          <li key={i} data-testid="structure-row">
            {r.name} <span data-testid="structure-percent">{r.percent}</span>
          </li>
        ))}
      </ul>
      <FormError error={error} />
    </section>
  );
}

/** Default perspective for the structure view: the first entity that owns others and is owned by nobody on `date`. */
export function rootEntity(list: { id: string }[], ownerships: { ownerId: string; ownedId: string; from: string; to: string | null }[], date: string): string | undefined {
  const active = ownerships.filter((o) => o.from <= date && (!o.to || o.to >= date));
  const owned = new Set(active.map((o) => o.ownedId));
  const owners = new Set(active.map((o) => o.ownerId));
  return (list.find((e) => owners.has(e.id) && !owned.has(e.id)) ?? list.find((e) => owners.has(e.id)) ?? list[0])?.id;
}

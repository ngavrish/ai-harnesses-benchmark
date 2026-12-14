import { FormEvent, useEffect, useState } from 'react';
import { Api } from '../api';
import { loadHouseholds, saveHouseholds, Session } from '../session';
import type { HouseholdInfo } from '../store/household';
import { FormError, useAction } from '../ui';

export function HouseholdsScreen({
  api,
  session,
  onOpen,
  onLogout,
}: {
  api: Api;
  session: Session;
  onOpen: (hid: string) => void;
  onLogout: () => void;
}) {
  const [list, setList] = useState<HouseholdInfo[]>(() => loadHouseholds(session.user.id));
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const { run, error, setError } = useAction();

  useEffect(() => {
    let alive = true;
    api
      .get<{ households: HouseholdInfo[] }>('/api/me')
      .then((me) => {
        if (!alive || !me) return;
        setList(me.households);
        saveHouseholds(session.user.id, me.households);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api, session.user.id]);

  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!name.trim()) {
        setError('VALIDATION: name is required');
        throw new Error('VALIDATION: name is required');
      }
      const h = await api.post<HouseholdInfo>('/api/households', { name: name.trim(), baseCurrency: currency.trim().toUpperCase() });
      const next = [...list.filter((x) => x.id !== h.id), { ...h, role: h.role ?? 'owner' }];
      setList(next);
      saveHouseholds(session.user.id, next);
      onOpen(h.id);
    });
  };

  return (
    <div className="app">
      <h1>Budgets</h1>
      <div>
        Signed in as {session.user.email}{' '}
        <button data-testid="auth-logout" onClick={onLogout}>
          Log out
        </button>
      </div>
      <ul className="list">
        {list.map((h) => (
          <li key={h.id} data-testid="household-row" onClick={() => onOpen(h.id)} style={{ cursor: 'pointer' }}>
            {h.name}
          </li>
        ))}
      </ul>
      <form onSubmit={create}>
        <input data-testid="household-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input data-testid="household-currency" placeholder="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} />
        <button data-testid="household-create" type="submit">
          Create
        </button>
      </form>
      <FormError error={error} />
    </div>
  );
}

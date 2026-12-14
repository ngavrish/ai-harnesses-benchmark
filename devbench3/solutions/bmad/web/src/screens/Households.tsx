import { useEffect, useState, type ReactNode } from 'react';
import { errorText, request } from '../core/api';
import type { Household, Session } from '../core/types';
import { FormError, useRunner } from '../ui';

interface Me {
  user: { id: string; email: string };
  households: Household[];
}

export function Households({
  session,
  onOpen,
  onLogout,
}: {
  session: Session;
  onOpen: (h: Household) => void;
  onLogout: () => void;
}): ReactNode {
  const [households, setHouseholds] = useState<Household[]>([]);
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const { error, setError, run } = useRunner();
  const conn = { base: session.serverUrl, token: session.token };

  useEffect(() => {
    let alive = true;
    request<Me>({ base: session.serverUrl, token: session.token }, 'GET', '/api/me')
      .then((me) => {
        if (alive) setHouseholds(me.households ?? []);
      })
      .catch((e: unknown) => {
        if (alive) setError(errorText(e));
      });
    return () => {
      alive = false;
    };
  }, [session.serverUrl, session.token, setError]);

  const create = () => {
    const n = name.trim();
    const c = currency.trim().toUpperCase();
    if (!n || n.length > 50) return setError('VALIDATION: name must be 1–50 characters');
    if (!/^[A-Z]{3}$/.test(c)) return setError('VALIDATION: currency must be a 3-letter code');
    void run(async () => {
      const h = await request<Household>(conn, 'POST', '/api/households', { name: n, baseCurrency: c });
      onOpen({ ...h, role: h.role ?? 'owner' });
    });
  };

  return (
    <section>
      <div className="row">
        <h2>Households</h2>
        <span className="muted">{session.email}</span>
        <button data-testid="auth-logout" onClick={onLogout}>
          Log out
        </button>
      </div>
      {households.map((h) => (
        <div
          key={h.id}
          className="row"
          data-testid="household-row"
          role="button"
          style={{ cursor: 'pointer' }}
          onClick={() => onOpen(h)}
        >
          <strong>{h.name}</strong>
          <span className="meta" data-meta={` ${h.baseCurrency} · ${h.role}`} />
        </div>
      ))}
      <div className="form">
        <input data-testid="household-name" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
        <input
          data-testid="household-currency"
          placeholder="USD"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
        />
        <button data-testid="household-create" onClick={create}>
          Create
        </button>
      </div>
      <FormError error={error} />
    </section>
  );
}

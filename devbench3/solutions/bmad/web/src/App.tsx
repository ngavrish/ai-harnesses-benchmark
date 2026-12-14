import { useState, type ReactNode } from 'react';
import { storage } from './core/storage';
import type { Household, Session } from './core/types';
import { Login } from './screens/Login';
import { Households } from './screens/Households';
import { HouseholdShell } from './screens/HouseholdShell';

function initialHousehold(session: Session | null): Household | null {
  if (!session) return null;
  const hid = storage.getSelected();
  if (!hid) return null;
  return storage.getHousehold(session.userId, hid)?.household ?? null;
}

function detectBillingReturn(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('billing') !== 'return') return false;
  try {
    window.history.replaceState(null, '', window.location.pathname || '/');
  } catch {
    /* ignore */
  }
  return true;
}

export function App(): ReactNode {
  const [session, setSession] = useState<Session | null>(() => storage.getSession());
  const [household, setHousehold] = useState<Household | null>(() => initialHousehold(storage.getSession()));
  const [billingReturn, setBillingReturn] = useState<boolean>(() => detectBillingReturn());

  const login = (s: Session) => {
    storage.setSession(s);
    setSession(s);
  };
  const logout = () => {
    storage.setSession(null);
    storage.setSelected(null);
    setHousehold(null);
    setSession(null);
  };
  const open = (h: Household) => {
    storage.setSelected(h.id);
    setBillingReturn(false);
    setHousehold(h);
  };
  const back = () => {
    setBillingReturn(false);
    storage.setSelected(null);
    setHousehold(null);
  };

  let body: ReactNode;
  if (!session) body = <Login onLogin={login} />;
  else if (!household) body = <Households session={session} onOpen={open} onLogout={logout} />;
  else
    body = (
      <HouseholdShell
        key={household.id}
        session={session}
        household={household}
        onBack={back}
        billingReturn={billingReturn}
      />
    );
  return <div className="app">{body}</div>;
}

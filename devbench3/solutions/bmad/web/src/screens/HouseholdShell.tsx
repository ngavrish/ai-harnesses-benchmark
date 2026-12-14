import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { HouseholdStore } from '../core/sync';
import type { Household, Session } from '../core/types';
import { HHContext, type ScreenName } from '../context';
import { Accounts } from './Accounts';
import { Categories } from './Categories';
import { Transactions } from './Transactions';
import { Budgets } from './Budgets';
import { Reports } from './Reports';
import { Import } from './Import';
import { Assistant } from './Assistant';
import { Billing } from './Billing';
import { Entities } from './fo/Entities';
import { Assets } from './fo/Assets';
import { Performance } from './fo/Performance';
import { Payables } from './fo/Payables';
import { Forecast } from './fo/Forecast';
import { Tax } from './fo/Tax';
import { Accounting } from './fo/Accounting';
import { Documents } from './fo/Documents';
import { Calendar } from './fo/Calendar';
import { Legal } from './fo/Legal';

const NAV: [ScreenName, string][] = [
  ['accounts', 'Accounts'],
  ['categories', 'Categories'],
  ['transactions', 'Transactions'],
  ['budgets', 'Budgets'],
  ['reports', 'Reports'],
  ['import', 'Import'],
  ['assistant', 'Assistant'],
  ['billing', 'Billing'],
  ['entities', 'Entities'],
  ['assets', 'Assets'],
  ['performance', 'Performance'],
  ['payables', 'Payables'],
  ['forecast', 'Forecast'],
  ['tax', 'Tax'],
  ['accounting', 'Accounting'],
  ['documents', 'Documents'],
  ['calendar', 'Calendar'],
  ['legal', 'Legal'],
];

const SCREENS: Record<ScreenName, () => ReactNode> = {
  accounts: Accounts,
  categories: Categories,
  transactions: Transactions,
  budgets: Budgets,
  reports: Reports,
  import: Import,
  assistant: Assistant,
  billing: Billing,
  entities: Entities,
  assets: Assets,
  performance: Performance,
  payables: Payables,
  forecast: Forecast,
  tax: Tax,
  accounting: Accounting,
  documents: Documents,
  calendar: Calendar,
  legal: Legal,
};

export interface ShellProps {
  session: Session;
  household: Household;
  onBack: () => void;
  billingReturn?: boolean;
  /** Test hook: disable live socket / timers. */
  storeOptions?: { live?: boolean; timers?: boolean };
}

export function HouseholdShell({ session, household, onBack, billingReturn = false, storeOptions }: ShellProps): ReactNode {
  const [store] = useState(() => new HouseholdStore(session, household));
  const [screen, setScreen] = useState<ScreenName>(billingReturn ? 'billing' : 'accounts');
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useEffect(() => {
    store.start(storeOptions);
    return () => store.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  const go = (s: ScreenName) => {
    if (snap.paywall) store.setPaywall(null);
    setScreen(s);
  };

  const Screen = SCREENS[screen];
  return (
    <HHContext.Provider value={{ store, snap, billingReturn }}>
      <div className="row">
        <h2 style={{ margin: 0 }}>{snap.state.household.name}</h2>
        <span className="muted">
          {snap.state.household.baseCurrency} · {snap.state.household.role}
        </span>
      </div>
      <nav>
        {NAV.map(([key, label]) => (
          <button
            key={key}
            data-testid={`nav-${key}`}
            className={screen === key ? 'active' : ''}
            onClick={() => go(key)}
          >
            {label}
          </button>
        ))}
        <button data-testid="nav-households" onClick={onBack}>
          Households
        </button>
      </nav>
      <div className="syncbar">
        <span>
          Status: <span data-testid="sync-status">{snap.status}</span>
        </span>
        <span>
          Pending: <span data-testid="sync-pending">{snap.state.queue.length}</span>
        </span>
        <button data-testid="sync-now" onClick={() => void store.sync()}>
          Sync now
        </button>
        {snap.syncing && <span className="muted">syncing…</span>}
      </div>
      {snap.conflict && (
        <div className="conflict">
          <span data-testid="sync-conflict">{snap.conflict}</span>{' '}
          <button data-testid="sync-conflict-dismiss" onClick={() => store.dismissConflict()}>
            Dismiss
          </button>
        </div>
      )}
      {snap.paywall && (
        <div className="paywall">
          <span data-testid="paywall">{snap.paywall}</span>{' '}
          <button data-testid="paywall-upgrade" onClick={() => go('billing')}>
            Upgrade
          </button>{' '}
          <button data-testid="paywall-dismiss" onClick={() => store.setPaywall(null)}>
            Dismiss
          </button>
        </div>
      )}
      <Screen key={screen} />
    </HHContext.Provider>
  );
}

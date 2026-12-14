import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Api } from '../api';
import { loadHouseholds, saveHouseholds, Session } from '../session';
import { HouseholdInfo, HouseholdStore } from '../store/household';
import { useStoreVersion } from '../ui';
import { AccountsScreen } from './Accounts';
import { CategoriesScreen } from './Categories';
import { TransactionsScreen } from './Transactions';
import { BudgetsScreen } from './Budgets';
import { ReportsScreen } from './Reports';
import { ImportScreen } from './Import';
import { AssistantScreen } from './Assistant';
import { BillingScreen } from './Billing';
import { FO_SCREENS } from './familyOffice';

export interface ScreenProps {
  store: HouseholdStore;
  api: Api;
}

const CORE: [string, string][] = [
  ['accounts', 'Accounts'],
  ['categories', 'Categories'],
  ['transactions', 'Transactions'],
  ['budgets', 'Budgets'],
  ['reports', 'Reports'],
  ['import', 'Import'],
  ['assistant', 'Assistant'],
  ['billing', 'Billing'],
];

export function HouseholdShell(props: {
  api: Api;
  session: Session;
  hid: string;
  screen: string;
  returnedFromCheckout?: boolean;
  onScreen: (s: string) => void;
  onLeave: () => void;
  onLogout: () => void;
  liveEnabled?: boolean;
  syncIntervalMs?: number;
}) {
  const { api, session, hid, screen, onScreen, onLeave } = props;
  const store = useMemo(() => {
    const cached = loadHouseholds(session.user.id).find((h) => h.id === hid);
    const info: HouseholdInfo = cached ?? { id: hid, name: '', baseCurrency: 'USD', role: 'owner' };
    return new HouseholdStore(api, session.user.id, info);
  }, [api, session.user.id, hid]);
  useStoreVersion(store);

  useEffect(() => {
    store.start(props.syncIntervalMs ?? 3000, props.liveEnabled ?? true);
    api
      .get<HouseholdInfo>(store.base)
      .then((h) => {
        if (!h) return;
        store.updateInfo(h);
        const list = loadHouseholds(session.user.id);
        const next = list.some((x) => x.id === h.id) ? list.map((x) => (x.id === h.id ? { ...x, ...h } : x)) : [...list, h];
        saveHouseholds(session.user.id, next);
      })
      .catch(() => undefined);
    return () => store.stop();
  }, [store, api, session.user.id, props.syncIntervalMs, props.liveEnabled]);

  const [returned] = useState(!!props.returnedFromCheckout);
  const info = store.state.info;

  let body: ReactNode;
  const sp = { store, api };
  switch (screen) {
    case 'categories':
      body = <CategoriesScreen {...sp} />;
      break;
    case 'transactions':
      body = <TransactionsScreen {...sp} />;
      break;
    case 'budgets':
      body = <BudgetsScreen {...sp} />;
      break;
    case 'reports':
      body = <ReportsScreen {...sp} />;
      break;
    case 'import':
      body = <ImportScreen {...sp} />;
      break;
    case 'assistant':
      body = <AssistantScreen {...sp} />;
      break;
    case 'billing':
      body = <BillingScreen {...sp} refresh={returned} />;
      break;
    default: {
      const fo = FO_SCREENS.find((s) => s.key === screen);
      body = fo ? <fo.Component {...sp} /> : <AccountsScreen {...sp} />;
    }
  }
  const current = screen === 'accounts' || CORE.some(([k]) => k === screen) || FO_SCREENS.some((s) => s.key === screen) ? screen : 'accounts';

  return (
    <div className="app">
      <h2>
        {info.name} <small>({info.baseCurrency}, {info.role})</small>
      </h2>
      <nav>
        {CORE.map(([key, label]) => (
          <button key={key} data-testid={`nav-${key}`} className={current === key ? 'active' : ''} onClick={() => onScreen(key)}>
            {label}
          </button>
        ))}
        {FO_SCREENS.map((s) => (
          <button key={s.key} data-testid={`nav-${s.key}`} className={current === s.key ? 'active' : ''} onClick={() => onScreen(s.key)}>
            {s.label}
          </button>
        ))}
        <button data-testid="nav-households" onClick={onLeave}>
          Budgets
        </button>
        <button onClick={props.onLogout}>Log out</button>
      </nav>
      <div className="sync-panel">
        <span>
          Status: <span data-testid="sync-status">{store.status}</span>
        </span>
        <span>
          Pending: <span data-testid="sync-pending">{store.pending}</span>
        </span>
        <button data-testid="sync-now" onClick={() => void store.sync()}>
          Sync now
        </button>
        {store.state.conflict && (
          <span className="conflict">
            <span data-testid="sync-conflict">{store.state.conflict}</span>{' '}
            <button data-testid="sync-conflict-dismiss" onClick={() => store.dismissConflict()}>
              Dismiss
            </button>
          </span>
        )}
      </div>
      {store.state.paywall && (
        <div className="paywall">
          <span data-testid="paywall">{store.state.paywall}</span>{' '}
          <button onClick={() => onScreen('billing')}>Upgrade</button>{' '}
          <button data-testid="paywall-dismiss" onClick={() => store.setPaywall(null)}>
            Close
          </button>
        </div>
      )}
      <main>{body}</main>
    </div>
  );
}

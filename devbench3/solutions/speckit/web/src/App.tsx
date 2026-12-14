import { useState } from 'react';
import { useAppState, useController, useHousehold } from './context';
import { AccountsScreen } from './screens/Accounts';
import { AccountingScreen } from './screens/Accounting';
import { AssetsScreen } from './screens/Assets';
import { AssistantScreen } from './screens/Assistant';
import { BillingScreen } from './screens/Billing';
import { BudgetsScreen } from './screens/Budgets';
import { CalendarScreen } from './screens/Calendar';
import { CategoriesScreen } from './screens/Categories';
import { DocumentsScreen } from './screens/Documents';
import { EntitiesScreen } from './screens/Entities';
import { ForecastScreen, PerformanceScreen } from './screens/Analytics';
import { LegalScreen } from './screens/Legal';
import { PayablesScreen } from './screens/Payables';
import { ImportScreen, ReportsScreen } from './screens/Reports';
import { TaxScreen } from './screens/Tax';
import { TransactionsScreen } from './screens/Transactions';
import type { Screen } from './types';
import { FormError, Paywall } from './ui';

export function LoginScreen() {
  const c = useController();
  const s = useAppState();
  const [url, setUrl] = useState(s.serverUrl);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (register: boolean) => {
    setBusy(true);
    try {
      await c.login(url, email, password, register);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <h1>Family Budget</h1>
      <input data-testid="server-url" placeholder="Server URL" value={url} onChange={(e) => setUrl(e.target.value)} />
      <input data-testid="auth-email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input
        data-testid="auth-password"
        type="password"
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button data-testid="auth-login" disabled={busy} onClick={() => void go(false)}>
        Log in
      </button>
      <button data-testid="auth-register" disabled={busy} onClick={() => void go(true)}>
        Register
      </button>
      <FormError />
    </div>
  );
}

export function HouseholdsScreen() {
  const c = useController();
  const s = useAppState();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('USD');
  const list = s.households.length ? s.households : Object.values(s.data).map((d) => d.info);
  return (
    <div className="households">
      <h1>Households</h1>
      <div>
        Signed in as {s.session?.email}{' '}
        <button data-testid="auth-logout" onClick={() => c.logout()}>
          Log out
        </button>
      </div>
      <ul className="list">
        {list.map((h) => (
          <li key={h.id} data-testid="household-row" onClick={() => c.openHousehold(h.id)} style={{ cursor: 'pointer' }}>
            <span className="name">{h.name}</span> <span className="cur">{h.baseCurrency}</span>{' '}
            <span className="role">{h.role}</span>
          </li>
        ))}
      </ul>
      <div className="form">
        <input data-testid="household-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input
          data-testid="household-currency"
          placeholder="Currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value.toUpperCase())}
        />
        <button data-testid="household-create" onClick={() => void c.createHousehold(name, currency)}>
          Create
        </button>
      </div>
      <FormError />
    </div>
  );
}

const NAV: [Screen, string][] = [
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

export function SyncPanel() {
  const c = useController();
  const s = useAppState();
  const { data } = useHousehold();
  return (
    <div className="sync-panel">
      <span data-testid="sync-status" className={s.syncStatus}>
        {s.syncStatus}
      </span>{' '}
      pending: <span data-testid="sync-pending">{data?.queue.length ?? 0}</span>{' '}
      <button data-testid="sync-now" onClick={() => void c.sync()}>
        Sync now
      </button>
      {s.conflict && (
        <div data-testid="sync-conflict" className="conflict">
          {s.conflict}{' '}
          <button data-testid="sync-conflict-dismiss" onClick={() => c.store.set({ conflict: null })}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}

function CurrentScreen({ screen }: { screen: Screen }) {
  switch (screen) {
    case 'categories':
      return <CategoriesScreen />;
    case 'transactions':
      return <TransactionsScreen />;
    case 'budgets':
      return <BudgetsScreen />;
    case 'reports':
      return <ReportsScreen />;
    case 'import':
      return <ImportScreen />;
    case 'assistant':
      return <AssistantScreen />;
    case 'billing':
      return <BillingScreen />;
    case 'entities':
      return <EntitiesScreen />;
    case 'assets':
      return <AssetsScreen />;
    case 'performance':
      return <PerformanceScreen />;
    case 'payables':
      return <PayablesScreen />;
    case 'forecast':
      return <ForecastScreen />;
    case 'tax':
      return <TaxScreen />;
    case 'accounting':
      return <AccountingScreen />;
    case 'documents':
      return <DocumentsScreen />;
    case 'calendar':
      return <CalendarScreen />;
    case 'legal':
      return <LegalScreen />;
    default:
      return <AccountsScreen />;
  }
}

export function HouseholdView() {
  const c = useController();
  const s = useAppState();
  const { data } = useHousehold();
  return (
    <div className="household">
      <header>
        <strong>{data?.info.name}</strong> <span>({data?.info.baseCurrency}, {data?.info.role})</span>
        <nav>
          {NAV.map(([id, label]) => (
            <button
              key={id}
              data-testid={`nav-${id}`}
              className={s.screen === id ? 'active' : ''}
              onClick={() => c.setScreen(id)}
            >
              {label}
            </button>
          ))}
          <button data-testid="nav-households" onClick={() => c.closeHousehold()}>
            Households
          </button>
        </nav>
        <SyncPanel />
      </header>
      <Paywall />
      <FormError />
      <main key={`${s.currentHid}`}>
        <CurrentScreen screen={s.screen} />
      </main>
    </div>
  );
}

export function App() {
  const s = useAppState();
  if (!s.session) return <LoginScreen />;
  if (!s.currentHid || !s.data[s.currentHid]) return <HouseholdsScreen />;
  return <HouseholdView />;
}

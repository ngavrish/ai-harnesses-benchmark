import { useMemo, useState } from 'react';
import { Api } from './api';
import { consumeReturnParams, loadNav, loadSession, NavState, saveNav, saveSession, Session } from './session';
import { LoginScreen } from './screens/Login';
import { HouseholdsScreen } from './screens/Households';
import { HouseholdShell } from './screens/Shell';

function initialNav(): { nav: NavState; returned: boolean } {
  const ret = consumeReturnParams();
  if (ret) {
    const nav = { hid: ret.hid, screen: ret.screen };
    saveNav(nav);
    return { nav, returned: true };
  }
  return { nav: loadNav(), returned: false };
}

export function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [init] = useState(initialNav);
  const [nav, setNavState] = useState<NavState>(init.nav);
  const api = useMemo(() => (session ? new Api(session.serverUrl, session.token) : null), [session]);

  const setNav = (n: NavState) => {
    saveNav(n);
    setNavState(n);
  };

  if (!session || !api) {
    return (
      <LoginScreen
        onLogin={(s) => {
          saveSession(s);
          setSession(s);
        }}
      />
    );
  }

  const logout = () => {
    saveSession(null);
    setNav({ hid: null, screen: 'accounts' });
    setSession(null);
  };

  if (!nav.hid) {
    return <HouseholdsScreen api={api} session={session} onOpen={(hid) => setNav({ hid, screen: 'accounts' })} onLogout={logout} />;
  }

  return (
    <HouseholdShell
      key={`${session.user.id}:${nav.hid}`}
      api={api}
      session={session}
      hid={nav.hid}
      screen={nav.screen}
      returnedFromCheckout={init.returned}
      onScreen={(screen) => setNav({ hid: nav.hid, screen })}
      onLeave={() => setNav({ hid: null, screen: 'accounts' })}
      onLogout={logout}
    />
  );
}

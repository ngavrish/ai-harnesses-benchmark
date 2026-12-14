import { KEYS, loadJson, saveJson } from './store/storage';
import type { HouseholdInfo } from './store/household';

export interface Session {
  token: string;
  user: { id: string; email: string };
  serverUrl: string;
}

export interface NavState {
  hid: string | null;
  screen: string;
}

export function loadSession(): Session | null {
  return loadJson<Session | null>(KEYS.session, null);
}
export function saveSession(s: Session | null): void {
  saveJson(KEYS.session, s);
}
export function loadNav(): NavState {
  return loadJson<NavState>(KEYS.nav, { hid: null, screen: 'accounts' });
}
export function saveNav(n: NavState): void {
  saveJson(KEYS.nav, n);
}
export function loadHouseholds(userId: string): HouseholdInfo[] {
  return loadJson<HouseholdInfo[]>(KEYS.households(userId), []);
}
export function saveHouseholds(userId: string, list: HouseholdInfo[]): void {
  saveJson(KEYS.households(userId), list);
}

/** Read `?screen=&hid=` (used as PayBill return URL) and strip it from the address bar. */
export function consumeReturnParams(): { screen: string; hid: string } | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const screen = params.get('screen');
  const hid = params.get('hid');
  if (!screen || !hid) return null;
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  } catch {
    /* ignore */
  }
  return { screen, hid };
}

export function returnUrl(hid: string, result: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}?screen=billing&hid=${encodeURIComponent(hid)}&checkout=${result}`;
}

import type { HouseholdState, Session } from './types';

const K_SERVER_URL = 'fb.serverUrl';
const K_SESSION = 'fb.session';
const K_SELECTED = 'fb.selectedHousehold';
const K_CLIENT = 'fb.clientId';
const K_HH = 'fb.hh.';

function get<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function set(key: string, value: unknown): void {
  if (value === null || value === undefined) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // RFC 4122 v4 fallback
  const b = new Uint8Array(16);
  for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const storage = {
  getServerUrl: (): string | null => get<string>(K_SERVER_URL),
  setServerUrl: (url: string): void => set(K_SERVER_URL, url),
  getSession: (): Session | null => get<Session>(K_SESSION),
  setSession: (s: Session | null): void => set(K_SESSION, s),
  getSelected: (): string | null => get<string>(K_SELECTED),
  setSelected: (hid: string | null): void => set(K_SELECTED, hid),
  clientId(): string {
    let id = get<string>(K_CLIENT);
    if (!id) {
      id = newId();
      set(K_CLIENT, id);
    }
    return id;
  },
  hhKey: (userId: string, hid: string): string => `${K_HH}${userId}.${hid}`,
  getHousehold(userId: string, hid: string): HouseholdState | null {
    return get<HouseholdState>(this.hhKey(userId, hid));
  },
  setHousehold(userId: string, state: HouseholdState): void {
    set(this.hhKey(userId, state.household.id), state);
  },
};

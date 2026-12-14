/** Synchronous JSON persistence over localStorage (survives reloads). */
export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    if (value === undefined || value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota exceeded or unavailable: nothing we can do */
  }
}

export const KEYS = {
  serverUrl: 'fb.serverUrl',
  session: 'fb.session',
  clientId: 'fb.clientId',
  nav: 'fb.nav',
  households: (userId: string) => `fb.households.${userId}`,
  household: (userId: string, hid: string) => `fb.hh.${userId}.${hid}`,
};

export const fmt = (cents: number | null | undefined): string => {
  if (cents === null || cents === undefined) return '—';
  const neg = cents < 0;
  const a = Math.abs(cents);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
};

/** Parse "12", "12.5", "-3.40" into cents; null if invalid. */
export function parseMoney(s: string, allowNeg = false): number | null {
  const m = (allowNeg ? /^(-)?(\d+)(?:\.(\d{1,2}))?$/ : /^()(\d+)(?:\.(\d{1,2}))?$/).exec(s.trim());
  if (!m) return null;
  const v = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return m[1] ? -v : v;
}

export const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const thisMonth = (): string => today().slice(0, 7);
export const uuid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public body: any = null) {
    super(message);
  }
}
export class NetworkError extends Error {}

export interface Session {
  serverUrl: string;
  token: string;
  user: { id: string; email: string };
}

export async function api(session: Pick<Session, 'serverUrl' | 'token'>, method: string, path: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(session.serverUrl.replace(/\/$/, '') + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new NetworkError('network error');
  }
  if (res.status === 204) return null;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(e.code ?? `HTTP_${res.status}`, `${e.code ?? res.status}: ${e.message ?? 'request failed'}`, res.status, data);
  }
  return data;
}

export const errText = (e: unknown): string => (e instanceof ApiError ? e.message : e instanceof NetworkError ? 'offline: server unreachable' : String((e as Error)?.message ?? e));
export const isPlanError = (e: unknown): e is ApiError => e instanceof ApiError && (e.code === 'PLAN_LIMIT' || e.code === 'PLAN_REQUIRED');
export function paywallText(code: string, limit?: string): string {
  return code === 'PLAN_REQUIRED' ? `Upgrade required: ${limit ?? 'assistant'} is not available on your plan` : `Plan limit reached: ${limit ?? 'limit'}`;
}

/** REST client. Errors carry the server error code. */

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: unknown;
  constructor(status: number, code: string, body: unknown, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.body = body;
  }
  /** The `error` object of the body, if any. */
  get detail(): Record<string, unknown> {
    const b = this.body as { error?: Record<string, unknown> } | null;
    return b && typeof b === 'object' && b.error && typeof b.error === 'object' ? b.error : {};
  }
}

export class NetworkError extends Error {
  readonly code = 'NETWORK_ERROR';
  constructor(message = 'NETWORK_ERROR offline') {
    super(message);
  }
}

type StatusListener = (online: boolean) => void;
const listeners = new Set<StatusListener>();

export function onNetStatus(l: StatusListener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

function report(online: boolean): void {
  for (const l of listeners) l(online);
}

export function normalizeBase(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export interface Conn {
  base: string;
  token: string | null;
}

export async function rawRequest(
  conn: Conn,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  const h: Record<string, string> = { ...headers };
  if (conn.token) h.Authorization = `Bearer ${conn.token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(normalizeBase(conn.base) + path, {
      method,
      headers: h,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    report(false);
    throw new NetworkError();
  }
  report(true);
  if (!res.ok) {
    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
    const err = (parsed as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    const code = typeof err?.code === 'string' ? err.code : `HTTP_${res.status}`;
    const msg = typeof err?.message === 'string' ? `${code}: ${err.message}` : code;
    throw new ApiError(res.status, code, parsed, msg);
  }
  return res;
}

export async function request<T>(
  conn: Conn,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await rawRequest(conn, method, path, body);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

/** Human readable error text; always contains the server error code. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const d = e.detail;
    const extra: string[] = [];
    for (const k of ['limit', 'max', 'currency', 'date', 'symbol', 'difference', 'entityId']) {
      if (d[k] !== undefined && d[k] !== null) extra.push(`${k}=${String(d[k])}`);
    }
    const msg = typeof d.message === 'string' && d.message ? ` ${d.message}` : '';
    return `${e.code}${extra.length ? ` (${extra.join(', ')})` : ''}${msg}`;
  }
  if (e instanceof NetworkError) return 'NETWORK_ERROR: server unreachable (offline)';
  if (e instanceof Error) return e.message || 'ERROR';
  return String(e);
}

/** Paywall text for PLAN_LIMIT / PLAN_REQUIRED errors, or null. */
export function paywallText(code: string, limit: string | null, fallbackLimit = 'assistant'): string | null {
  if (code === 'PLAN_LIMIT') return `Plan limit reached: ${limit ?? fallbackLimit}. Upgrade your plan (${code}).`;
  if (code === 'PLAN_REQUIRED')
    return `Upgrade required for ${limit ?? fallbackLimit}: not available on your plan (${code}).`;
  return null;
}

export function paywallFromError(e: unknown, fallbackLimit = 'assistant'): string | null {
  if (!(e instanceof ApiError)) return null;
  const limit = typeof e.detail.limit === 'string' ? e.detail.limit : null;
  return paywallText(e.code, limit, fallbackLimit);
}

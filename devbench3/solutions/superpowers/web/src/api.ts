export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message || code);
    this.name = 'ApiError';
  }
}

export class NetworkError extends Error {
  constructor(message = 'Network error') {
    super(message);
    this.name = 'NetworkError';
  }
}

export function normalizeBaseUrl(url: string): string {
  let u = url.trim();
  if (u && !/^https?:\/\//i.test(u)) u = 'http://' + u;
  return u.replace(/\/+$/, '');
}

export function wsUrl(baseUrl: string, path: string): string {
  return normalizeBaseUrl(baseUrl).replace(/^http/i, 'ws') + path;
}

export type ConnectivityListener = (online: boolean) => void;

const connectivityListeners = new Set<ConnectivityListener>();
export function onConnectivity(fn: ConnectivityListener): () => void {
  connectivityListeners.add(fn);
  return () => connectivityListeners.delete(fn);
}
export function reportConnectivity(online: boolean): void {
  for (const fn of connectivityListeners) fn(online);
}

export interface RequestOptions {
  headers?: Record<string, string>;
  raw?: boolean;
}

export class Api {
  constructor(
    public baseUrl: string,
    public token: string | null = null,
  ) {}

  async fetchRaw(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<Response> {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    let res: Response;
    try {
      res = await fetch(normalizeBaseUrl(this.baseUrl) + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      reportConnectivity(false);
      throw new NetworkError(e instanceof Error ? e.message : String(e));
    }
    reportConnectivity(true);
    if (!res.ok) {
      let code = `HTTP_${res.status}`;
      let message = res.statusText;
      let details: Record<string, unknown> = {};
      try {
        const j = await res.json();
        if (j && j.error) {
          code = j.error.code ?? code;
          message = j.error.message ?? message;
          details = j.error;
        }
      } catch {
        /* ignore */
      }
      throw new ApiError(res.status, code, message, details);
    }
    return res;
  }

  async request<T = any>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
    const res = await this.fetchRaw(method, path, body, opts);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  get<T = any>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }
  post<T = any>(path: string, body: unknown = {}): Promise<T> {
    return this.request<T>('POST', path, body);
  }
  put<T = any>(path: string, body: unknown = {}): Promise<T> {
    return this.request<T>('PUT', path, body);
  }
  patch<T = any>(path: string, body: unknown = {}): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }
  del<T = any>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const extra = e.details && typeof e.details.limit === 'string' ? ` (${e.details.limit})` : '';
    return `${e.code}${extra}: ${e.message}`;
  }
  if (e instanceof NetworkError) return 'NETWORK: server unreachable (offline)';
  return e instanceof Error ? e.message : String(e);
}

export function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

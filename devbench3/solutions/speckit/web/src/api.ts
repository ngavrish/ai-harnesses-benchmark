/** Thin fetch wrapper producing typed errors. */

export class ApiError extends Error {
  status: number;
  code: string;
  body: Record<string, unknown>;
  constructor(status: number, code: string, message: string, body: Record<string, unknown>) {
    super(`${code}: ${message}`);
    this.status = status;
    this.code = code;
    this.body = body;
  }
  get limit(): string | undefined {
    const l = this.body.limit;
    return typeof l === 'string' ? l : undefined;
  }
}

export class NetworkError extends Error {
  constructor(message = 'network error') {
    super(`OFFLINE: ${message}`);
  }
}

export interface ApiConfig {
  baseUrl: string;
  token?: string | null;
}

export function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, '') + path;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  /** return the raw Response instead of parsed JSON (status still checked). */
  raw?: boolean;
}

export async function parseError(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  let code = `HTTP_${res.status}`;
  let message = res.statusText || 'request failed';
  try {
    const text = await res.text();
    const json = text ? (JSON.parse(text) as { error?: Record<string, unknown> }) : {};
    if (json && typeof json === 'object' && json.error && typeof json.error === 'object') {
      body = json.error;
      if (typeof body.code === 'string') code = body.code;
      if (typeof body.message === 'string') message = body.message;
    }
  } catch {
    /* not json */
  }
  return new ApiError(res.status, code, message, body);
}

export async function request<T = unknown>(
  cfg: ApiConfig,
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
  let res: Response;
  try {
    res = await fetch(joinUrl(cfg.baseUrl, path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  if (!res.ok) throw await parseError(res);
  if (opts.raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message || 'error';
  return String(e) || 'error';
}

export function isPlanError(e: unknown): e is ApiError {
  return e instanceof ApiError && (e.code === 'PLAN_LIMIT' || e.code === 'PLAN_REQUIRED');
}

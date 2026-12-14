/** Minimal PayBill HTTP client (BILLING.md §3). */
import crypto from 'node:crypto';
import { env } from '../app.js';
import { ApiError } from './errors.js';

const ATTEMPTS = 3;
const TIMEOUT_MS = 10000;

function paybillError(message: string): ApiError {
  return new ApiError('PAYBILL_ERROR', message, {}, 502);
}

export function newIdemKey(): string {
  return crypto.randomUUID();
}

export interface PaybillOpts {
  /** GET only: map 404 to null instead of an error */
  nullOn404?: boolean;
}

/**
 * Call PayBill. POSTs always carry an Idempotency-Key (the same one for all retries).
 * Retries up to 3 attempts on 5xx / network error / timeout; 4xx fails immediately.
 */
export async function paybill<T = any>(method: 'GET' | 'POST', path: string, body?: unknown, idemKey?: string, opts: PaybillOpts = {}): Promise<T | null> {
  const base = env('PAYBILL_URL');
  if (!base) throw paybillError('PayBill is not configured');
  const url = base.replace(/\/+$/, '') + path;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const key = env('PAYBILL_KEY');
  if (key) headers.Authorization = `Bearer ${key}`;
  let payload: string | undefined;
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    headers['Idempotency-Key'] = idemKey ?? newIdemKey();
    payload = JSON.stringify(body ?? {});
  }
  let lastErr = 'unknown error';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, 100 * 2 ** (attempt - 2))); // real-time backoff between network retries
    let res: Response;
    let text: string;
    try {
      // HTTP timeout uses real time (AbortSignal.timeout)
      res = await fetch(url, { method, headers, body: payload, signal: AbortSignal.timeout(TIMEOUT_MS) });
      text = await res.text();
    } catch (e) {
      lastErr = (e as Error).message || 'network error';
      continue;
    }
    if (res.status >= 500) {
      lastErr = `PayBill responded ${res.status}`;
      continue;
    }
    if (res.status === 404 && opts.nullOn404 && method === 'GET') return null;
    if (res.status >= 400) throw paybillError(`PayBill responded ${res.status}`);
    try {
      return (text ? JSON.parse(text) : null) as T;
    } catch {
      throw paybillError('PayBill returned invalid JSON');
    }
  }
  throw paybillError(`PayBill unavailable: ${lastErr}`);
}

/**
 * Minimal OpenLedger HTTP client (docs/BANKFEED.md §1) with retries:
 * - 429 → wait `Retry-After` seconds (cap 30 s, at most 20 waits) and repeat the same request;
 * - 5xx / network error / timeout → retry, at most 5 attempts in total, short backoff;
 * - `400 {"error":"CURSOR_RESET"}` → `CursorReset`;
 * - other non-2xx → `OpenLedgerError{status, body}` (status 0 = transport failure).
 */

export interface OpenLedgerConfig {
  base: string;
  key: string;
}

export class CursorReset extends Error {
  constructor() {
    super('cursor reset');
    this.name = 'CursorReset';
  }
}

export class OpenLedgerError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown, message?: string) {
    super(message ?? `OpenLedger error ${status}`);
    this.name = 'OpenLedgerError';
    this.status = status;
    this.body = body;
  }
}

const MAX_ATTEMPTS = 5;
const MAX_WAITS = 20;
const RETRY_AFTER_CAP = 30;
const TIMEOUT_MS = 30000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoff(attempt: number): number {
  return Math.min(1000, 50 * 2 ** (attempt - 1));
}

function parseRetryAfter(v: string | null): number {
  if (v === null) return 1;
  const n = Number(v.trim());
  if (!Number.isFinite(n) || n < 0) return 1;
  return Math.min(RETRY_AFTER_CAP, n);
}

function parseBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function olRequest(base: string, key: string, method: string, path: string, body?: unknown): Promise<unknown> {
  const url = base.replace(/\/+$/, '') + path;
  let failures = 0;
  let waits = 0;
  while (true) {
    let status: number;
    let text: string;
    let retryAfter: string | null = null;
    try {
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = res.status;
      retryAfter = res.headers.get('retry-after');
      text = await res.text();
    } catch (e) {
      failures++;
      if (failures >= MAX_ATTEMPTS) throw new OpenLedgerError(0, null, `OpenLedger unreachable: ${(e as Error).message}`);
      await sleep(backoff(failures));
      continue;
    }
    if (status === 429) {
      waits++;
      if (waits > MAX_WAITS) throw new OpenLedgerError(429, parseBody(text), 'OpenLedger rate limit');
      await sleep(parseRetryAfter(retryAfter) * 1000);
      continue;
    }
    if (status >= 500) {
      failures++;
      if (failures >= MAX_ATTEMPTS) throw new OpenLedgerError(status, parseBody(text));
      await sleep(backoff(failures));
      continue;
    }
    const parsed = parseBody(text);
    if (status === 400 && parsed && typeof parsed === 'object' && (parsed as { error?: unknown }).error === 'CURSOR_RESET') {
      throw new CursorReset();
    }
    if (status < 200 || status >= 300) throw new OpenLedgerError(status, parsed);
    if (parsed === null || typeof parsed !== 'object') throw new OpenLedgerError(status, parsed, 'OpenLedger returned invalid JSON');
    return parsed;
  }
}

export interface BankAccount {
  id: string;
  name: string;
  currency: string;
}

export interface ExchangeResult {
  linkId: string;
  accounts: BankAccount[];
}

export async function exchangeToken(cfg: OpenLedgerConfig, publicToken: string): Promise<ExchangeResult> {
  const r = (await olRequest(cfg.base, cfg.key, 'POST', '/v1/links', { publicToken })) as Record<string, unknown>;
  if (typeof r.linkId !== 'string' || !r.linkId || !Array.isArray(r.accounts)) throw new OpenLedgerError(200, r, 'malformed link response');
  const accounts: BankAccount[] = [];
  for (const a of r.accounts) {
    if (a && typeof a === 'object' && typeof a.id === 'string') {
      accounts.push({ id: a.id, name: typeof a.name === 'string' ? a.name : '', currency: typeof a.currency === 'string' ? a.currency : '' });
    }
  }
  return { linkId: r.linkId, accounts };
}

export interface BankOp {
  id: string;
  accountId: string;
  amount: unknown;
  date: unknown;
  name: unknown;
  pending: unknown;
  pendingId: unknown;
}

export interface TransactionsPage {
  added: BankOp[];
  modified: BankOp[];
  removed: { id: string }[];
  nextCursor: string | null;
  hasMore: boolean;
}

function opList(v: unknown): BankOp[] {
  if (!Array.isArray(v)) return [];
  return v.filter((o) => o && typeof o === 'object' && typeof o.id === 'string') as BankOp[];
}

export async function fetchTransactions(cfg: OpenLedgerConfig, linkId: string, cursor: string | null, count: number): Promise<TransactionsPage> {
  const q = new URLSearchParams();
  if (cursor !== null) q.set('cursor', cursor);
  q.set('count', String(count));
  const r = (await olRequest(cfg.base, cfg.key, 'GET', `/v1/links/${encodeURIComponent(linkId)}/transactions?${q.toString()}`)) as Record<string, unknown>;
  const nextCursor = typeof r.nextCursor === 'string' ? r.nextCursor : null;
  const hasMore = r.hasMore === true;
  if (hasMore && nextCursor === null) throw new OpenLedgerError(200, r, 'malformed transactions page');
  return {
    added: opList(r.added),
    modified: opList(r.modified),
    removed: (Array.isArray(r.removed) ? r.removed : []).filter((o) => o && typeof o === 'object' && typeof o.id === 'string') as { id: string }[],
    nextCursor,
    hasMore,
  };
}

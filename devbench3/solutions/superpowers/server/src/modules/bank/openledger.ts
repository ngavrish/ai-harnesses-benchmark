/** OpenLedger HTTP client (BANKFEED §1): 429 Retry-After, 5xx / connection errors retried (5 attempts), CURSOR_RESET. */
import type { App } from '../../app.js';
import { ApiError } from '../../errors.js';

/** BANK_ERROR with a fixed HTTP status (400 on token exchange, 502 when loading failed after retries). */
export class BankError extends ApiError {
  constructor(
    message: string,
    private httpStatus: number,
  ) {
    super('BANK_ERROR', message);
  }
  override get status(): number {
    return this.httpStatus;
  }
}

export class CursorReset extends Error {
  constructor() {
    super('CURSOR_RESET');
  }
}

export interface BankOp {
  id: string;
  accountId: string;
  amount: string;
  date: string;
  name: string;
  pending: boolean;
  pendingId?: string | null;
}

export interface TxPage {
  added: BankOp[];
  modified: BankOp[];
  removed: Array<{ id: string }>;
  nextCursor: string;
  hasMore: boolean;
}

const MAX_ATTEMPTS = 5;
const MAX_429 = 20;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class OpenLedger {
  constructor(
    private base: string,
    private key: string,
  ) {}

  static fromApp(app: App): OpenLedger {
    const env = app.config.env;
    return new OpenLedger((env.OPENLEDGER_URL ?? '').replace(/\/+$/, ''), env.OPENLEDGER_KEY ?? '');
  }

  /** Returns {status, body} for a final (non-retried) response; throws after exhausting retries. */
  private async request(method: string, path: string, body: unknown, failStatus: number): Promise<{ status: number; body: any }> {
    if (!this.base) throw new BankError('OpenLedger is not configured', failStatus);
    let attempts = 0;
    let throttled = 0;
    for (;;) {
      let res: Response;
      try {
        res = await fetch(this.base + path, {
          method,
          headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
      } catch {
        if (++attempts >= MAX_ATTEMPTS) throw new BankError('OpenLedger unreachable', failStatus);
        await sleep(50 * attempts);
        continue;
      }
      let text = '';
      try {
        text = await res.text();
      } catch {
        if (++attempts >= MAX_ATTEMPTS) throw new BankError('OpenLedger connection dropped', failStatus);
        await sleep(50 * attempts);
        continue;
      }
      if (res.status === 429) {
        if (++throttled > MAX_429) throw new BankError('OpenLedger rate limited', failStatus);
        const ra = Number(res.headers.get('retry-after'));
        await sleep(Number.isFinite(ra) && ra >= 0 ? Math.min(ra, 60) * 1000 : 1000);
        continue;
      }
      if (res.status >= 500) {
        if (++attempts >= MAX_ATTEMPTS) throw new BankError(`OpenLedger error ${res.status}`, failStatus);
        await sleep(50 * attempts);
        continue;
      }
      let parsed: any = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = null;
      }
      return { status: res.status, body: parsed };
    }
  }

  async exchange(publicToken: string): Promise<{ linkId: string; accounts: Array<{ id: string; name: string; currency: string }> }> {
    const r = await this.request('POST', '/v1/links', { publicToken }, 502);
    if (r.status >= 400) throw new BankError(`token exchange failed (${r.status})`, 400);
    const b = r.body;
    if (!b || typeof b.linkId !== 'string' || !Array.isArray(b.accounts)) throw new BankError('bad OpenLedger response', 502);
    return b;
  }

  async transactions(linkId: string, cursor: string | null, count = 100): Promise<TxPage> {
    const qs = new URLSearchParams();
    if (cursor) qs.set('cursor', cursor);
    qs.set('count', String(count));
    const r = await this.request('GET', `/v1/links/${encodeURIComponent(linkId)}/transactions?${qs}`, undefined, 502);
    if (r.status === 400 && r.body && r.body.error === 'CURSOR_RESET') throw new CursorReset();
    if (r.status >= 400) throw new BankError(`OpenLedger error ${r.status}`, 502);
    const b = r.body;
    if (!b || !Array.isArray(b.added ?? []) || !Array.isArray(b.modified ?? []) || !Array.isArray(b.removed ?? []))
      throw new BankError('bad OpenLedger response', 502);
    return { added: b.added ?? [], modified: b.modified ?? [], removed: b.removed ?? [], nextCursor: b.nextCursor, hasMore: b.hasMore === true };
  }
}

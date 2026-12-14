import { route, res } from '../core/http.js';
import { all, get, readTx, registerSchema, run, writeTx, savepoint } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { nowIso } from '../core/clock.js';
import { addDays, dateToDays, isDate } from '../core/dates.js';
import { parseMoney } from '../core/money.js';
import { isObj, nameKey } from '../core/util.js';
import { loadCtx, requireWriter, systemCtx, type Ctx } from '../core/ctx.js';
import { commit, getLive, listLive, TX } from '../store/store.js';
import { createEntity, deleteEntity, getVisible, updateEntity } from '../domain/ops.js';
import { isClosedDate, txReconciled, isReconciledOn } from '../domain/periods.js';
import { hooks } from '../domain/registry.js';
import { changedSince } from './sync.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS bank_links (hid TEXT, account_id TEXT, link_id TEXT, bank_account_id TEXT, cursor TEXT, last_sync_at TEXT, ord INTEGER, PRIMARY KEY (hid, account_id));
CREATE TABLE IF NOT EXISTS bank_tx (hid TEXT, tx_id TEXT, version INTEGER, PRIMARY KEY (hid, tx_id));
CREATE TABLE IF NOT EXISTS bank_lock (hid TEXT PRIMARY KEY, until INTEGER, pid INTEGER);
`);

class OlError extends Error {
  constructor(public status: number, public body: any) {
    super(`openledger ${status}`);
  }
}

async function ol(method: string, path: string, body?: unknown): Promise<any> {
  const base = (process.env.OPENLEDGER_URL ?? '').replace(/\/$/, '');
  let failures = 0;
  let waits = 0;
  for (;;) {
    let r: Response;
    try {
      r = await fetch(base + path, {
        method,
        headers: { Authorization: `Bearer ${process.env.OPENLEDGER_KEY ?? ''}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      if (++failures >= 5) throw new ApiError('BANK_ERROR', 'bank unavailable', undefined, 502);
      await sleep(50 * failures);
      continue;
    }
    if (r.status === 429) {
      const ra = Number(r.headers.get('retry-after') ?? '1');
      await r.arrayBuffer().catch(() => null);
      if (++waits > 20) throw new ApiError('BANK_ERROR', 'bank rate limited', undefined, 502);
      await sleep(Math.min(Number.isFinite(ra) ? ra : 1, 10) * 1000);
      continue;
    }
    if (r.status >= 500) {
      await r.arrayBuffer().catch(() => null);
      if (++failures >= 5) throw new ApiError('BANK_ERROR', 'bank unavailable', undefined, 502);
      await sleep(50 * failures);
      continue;
    }
    let json: any = null;
    try {
      const txt = await r.text();
      json = txt ? JSON.parse(txt) : null;
    } catch {
      if (r.status < 400) {
        if (++failures >= 5) throw new ApiError('BANK_ERROR', 'bad bank response', undefined, 502);
        continue;
      }
    }
    if (r.status >= 400) throw new OlError(r.status, json);
    return json;
  }
}
const localLocks = new Set<string>();
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e?.code === 'EPERM';
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Link { hid: string; account_id: string; link_id: string; bank_account_id: string; cursor: string | null; last_sync_at: string | null; ord: number }

function linkJson(l: Link): any {
  return { accountId: l.account_id, linkId: l.link_id, bankAccountId: l.bank_account_id, status: 'linked', lastSyncAt: l.last_sync_at, cursorSet: !!l.cursor };
}

route('POST', '/api/households/:hid/accounts/:id/bank-link', async (req) => {
  const hid = req.params.hid;
  const b = req.body;
  const acc = readTx(() => {
    const ctx = loadCtx(hid, req.userId);
    requireWriter(ctx);
    const a = getVisible(ctx, 'account', req.params.id);
    if (!isObj(b) || typeof b.publicToken !== 'string' || !b.publicToken || typeof b.bankAccountId !== 'string' || !b.bankAccountId) validation('publicToken and bankAccountId required');
    if (get('SELECT 1 FROM bank_links WHERE hid = ? AND account_id = ?', hid, a.id)) fail('ALREADY_LINKED', 'account already linked');
    if (get('SELECT 1 FROM bank_links WHERE hid = ? AND bank_account_id = ?', hid, b.bankAccountId)) fail('ALREADY_LINKED', 'bank account already linked');
    const cnt = get<{ c: number }>('SELECT COUNT(*) c FROM bank_links WHERE hid = ?', hid)!.c;
    hooks.checkLimit(ctx, 'bankLinks', cnt);
    return a;
  });
  let link: any;
  try {
    link = await ol('POST', '/v1/links', { publicToken: b.publicToken });
  } catch (e) {
    if (e instanceof OlError) throw new ApiError('BANK_ERROR', 'token exchange failed', undefined, 400);
    throw e;
  }
  const bankAcc = (link?.accounts ?? []).find((x: any) => x.id === b.bankAccountId);
  if (!bankAcc) validation('bank account not found in link');
  if (bankAcc.currency !== acc.currency) validation('currency mismatch');
  return writeTx(() => {
    const ctx = loadCtx(hid, req.userId);
    if (get('SELECT 1 FROM bank_links WHERE hid = ? AND account_id = ?', hid, acc.id)) fail('ALREADY_LINKED', 'account already linked');
    if (get('SELECT 1 FROM bank_links WHERE hid = ? AND bank_account_id = ?', hid, b.bankAccountId)) fail('ALREADY_LINKED', 'bank account already linked');
    hooks.checkLimit(ctx, 'bankLinks', get<{ c: number }>('SELECT COUNT(*) c FROM bank_links WHERE hid = ?', hid)!.c);
    const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM bank_links')?.m ?? 0) + 1;
    run('INSERT INTO bank_links (hid, account_id, link_id, bank_account_id, cursor, last_sync_at, ord) VALUES (?, ?, ?, ?, NULL, NULL, ?)', hid, acc.id, link.linkId, b.bankAccountId, ord);
    return { accountId: acc.id, linkId: link.linkId, bankAccountId: b.bankAccountId, status: 'linked' };
  });
}, { mode: 'async' });

route('GET', '/api/households/:hid/accounts/:id/bank-link', (req) => {
  const ctx = loadCtx(req.params.hid, req.userId);
  const a = getVisible(ctx, 'account', req.params.id);
  const l = get<Link>('SELECT * FROM bank_links WHERE hid = ? AND account_id = ?', ctx.hid, a.id);
  if (!l) fail('NOT_FOUND', 'no bank link');
  return linkJson(l);
});

route('DELETE', '/api/households/:hid/accounts/:id/bank-link', (req) => {
  const ctx = loadCtx(req.params.hid, req.userId);
  requireWriter(ctx);
  const a = getVisible(ctx, 'account', req.params.id);
  if (!get('SELECT 1 FROM bank_links WHERE hid = ? AND account_id = ?', ctx.hid, a.id)) fail('NOT_FOUND', 'no bank link');
  run('DELETE FROM bank_links WHERE hid = ? AND account_id = ?', ctx.hid, a.id);
  return res(204);
});

// ---------- applying operations ----------
interface Counts { added: number; updated: number; removed: number; matched: number }

function uncategorized(ctx: Ctx, kind: string): string {
  const c = listLive(ctx.hid, 'category').find((x) => x.kind === kind && nameKey(x.name) === 'uncategorized');
  if (c) return c.id;
  return createEntity(ctx, 'category', { name: 'Uncategorized', kind }).id;
}

function findByBankId(ctx: Ctx, bankId: string): any | null {
  const r = get<{ data: string }>('SELECT data FROM txs WHERE hid = ? AND bank_id = ? AND deleted = 0', ctx.hid, bankId);
  return r ? JSON.parse(r.data) : null;
}

function markBank(ctx: Ctx, t: any): void {
  run('INSERT INTO bank_tx (hid, tx_id, version) VALUES (?, ?, ?) ON CONFLICT(hid, tx_id) DO UPDATE SET version = excluded.version', ctx.hid, t.id, t.version);
}

function opAmount(op: any): { type: 'income' | 'expense'; amount: number } | null {
  const v = parseMoney(String(op.amount ?? '').trim());
  if (v === null || v === 0) return null;
  return v > 0 ? { type: 'expense', amount: v } : { type: 'income', amount: -v };
}

function bankPayee(op: any): string {
  return String(op.name ?? '').slice(0, 100);
}

function updateFromOp(ctx: Ctx, t: any, op: any, c: Counts, replacePending: boolean): void {
  if (!isDate(op.date)) return;
  if (isClosedDate(ctx, t.date) || isClosedDate(ctx, op.date)) return;
  const am = opAmount(op);
  if (!am) return;
  const bankVersion = get<{ version: number }>('SELECT version FROM bank_tx WHERE hid = ? AND tx_id = ?', ctx.hid, t.id)?.version ?? t.version;
  const userChanged = replacePending ? new Set<string>() : changedSince(ctx, TX, t.id, bankVersion);
  const patch: any = {};
  if (!userChanged.has('date') && op.date !== t.date) patch.date = op.date;
  const payee = bankPayee(op);
  if (!userChanged.has('payee') && payee !== t.payee) patch.payee = payee;
  let resetSplits = false;
  if (am.type === t.type && !userChanged.has('amount') && am.amount !== t.amount) {
    if (t.splits.length === 1) {
      patch.amount = am.amount;
      patch.splits = [{ categoryId: t.splits[0].categoryId, amount: am.amount }];
    } else if (replacePending) {
      patch.amount = am.amount;
      resetSplits = true;
    }
  }
  const server: any = {};
  if (replacePending) {
    server.bankId = op.id;
    server.pending = false;
  }
  if (!Object.keys(patch).length && !Object.keys(server).length) return;
  try {
    savepoint(() => {
      let next: any;
      if (Object.keys(server).length || resetSplits) {
        const merged = { ...t, ...patch, ...server };
        if (resetSplits) {
          merged.splits = [{ categoryId: uncategorized(ctx, t.type), amount: merged.amount }];
          const ruled = hooks.applyRules ? hooks.applyRules(ctx, merged) : merged;
          Object.assign(merged, ruled, server);
        }
        const { id: _i, version: _v, ...rest } = merged;
        const before = getLive(ctx.hid, TX, t.id);
        if (before && JSON.stringify(rest) === JSON.stringify((({ id: _a, version: _b, ...x }) => x)(before))) return;
        const d = defsTx();
        const norm = d.normalize(ctx, rest, before);
        Object.assign(norm, server);
        d.validate!(ctx, norm, before, t.id);
        next = commit(ctx, TX, t.id, before, norm);
      } else next = updateEntity(ctx, TX, t.id, patch);
      if (next.version !== t.version) c.updated++;
      markBank(ctx, next);
    });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
  }
}

import { def } from '../domain/registry.js';
function defsTx() {
  return def(TX);
}

function addOp(ctx: Ctx, accountId: string, op: any, c: Counts): void {
  const existing = findByBankId(ctx, op.id);
  if (existing) {
    updateFromOp(ctx, existing, op, c, false);
    return;
  }
  if (!op.pending && op.pendingId) {
    const p = findByBankId(ctx, op.pendingId);
    if (p) {
      updateFromOp(ctx, p, op, c, true);
      return;
    }
  }
  if (!isDate(op.date)) return;
  const am = opAmount(op);
  if (!am) return;
  if (isClosedDate(ctx, op.date) || isReconciledOn(ctx, accountId, op.date)) return;
  try {
    savepoint(() => {
      if (!op.pending) {
        const lo = addDays(op.date, -3), hi = addDays(op.date, 3);
        const cands = all<{ data: string; ord: number; date: string }>(
          'SELECT data, ord, date FROM txs WHERE hid = ? AND account_id = ? AND deleted = 0 AND type = ? AND amount = ? AND bank_id IS NULL AND date >= ? AND date <= ?',
          ctx.hid, accountId, am.type, am.amount, lo, hi,
        );
        if (cands.length) {
          const target = dateToDays(op.date);
          cands.sort((a, b) => Math.abs(dateToDays(a.date) - target) - Math.abs(dateToDays(b.date) - target) || a.ord - b.ord);
          const t = JSON.parse(cands[0].data);
          const { id: _i, version: _v, ...rest } = t;
          const stored = commit(ctx, TX, t.id, t, { ...rest, bankId: op.id });
          markBank(ctx, stored);
          c.matched++;
          return;
        }
      }
      const cat = uncategorized(ctx, am.type);
      const t = createEntity(
        ctx,
        TX,
        { type: am.type, date: op.date, accountId, amount: am.amount, splits: [{ categoryId: cat, amount: am.amount }], payee: bankPayee(op), note: '' },
        { rules: 'always', server: { bankId: op.id, pending: !!op.pending } },
      );
      markBank(ctx, t);
      c.added++;
    });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
  }
}

function removeOp(ctx: Ctx, op: any, c: Counts): void {
  const t = findByBankId(ctx, op.id);
  if (!t) return;
  if (isClosedDate(ctx, t.date)) return;
  try {
    savepoint(() => {
      if (t.pending) {
        if (txReconciled(ctx, t)) return;
        deleteEntity(ctx, TX, t.id);
        c.removed++;
      } else if (!t.tags.includes('bank-removed')) {
        const tags = [...t.tags, 'bank-removed'];
        if (tags.length > 10) return;
        const n = updateEntity(ctx, TX, t.id, { tags });
        markBank(ctx, n);
        c.removed++;
      }
    });
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
  }
}

export function applyPage(ctx: Ctx, link: Link, page: any, c: Counts): void {
  for (const op of page.added ?? []) if (isObj(op) && op.accountId === link.bank_account_id && typeof op.id === 'string') addOp(ctx, link.account_id, op, c);
  for (const op of page.modified ?? []) if (isObj(op) && op.accountId === link.bank_account_id && typeof op.id === 'string') addOp(ctx, link.account_id, op, c);
  for (const op of page.removed ?? []) if (isObj(op) && typeof op.id === 'string') {
    const t = findByBankId(ctx, op.id);
    if (t && t.accountId === link.account_id) removeOp(ctx, op, c);
  }
}

route('POST', '/api/households/:hid/bank/sync', async (req) => {
  const hid = req.params.hid;
  readTx(() => {
    const ctx = loadCtx(hid, req.userId);
    requireWriter(ctx);
    if (ctx.accounts !== null) fail('FORBIDDEN', 'restricted access');
  });
  writeTx(() => {
    const l = get<{ until: number; pid: number }>('SELECT until, pid FROM bank_lock WHERE hid = ?', hid);
    if (l && l.until > Date.now() && (l.pid === process.pid ? localLocks.has(hid) : alive(l.pid))) fail('BUSY', 'bank sync in progress');
    run('INSERT INTO bank_lock (hid, until, pid) VALUES (?, ?, ?) ON CONFLICT(hid) DO UPDATE SET until = excluded.until, pid = excluded.pid', hid, Date.now() + 600_000, process.pid);
    localLocks.add(hid);
  });
  try {
    const links = readTx(() => all<Link>('SELECT * FROM bank_links WHERE hid = ? ORDER BY ord', hid));
    const out: any[] = [];
    for (const link0 of links) {
      const c: Counts = { added: 0, updated: 0, removed: 0, matched: 0 };
      let cursor = link0.cursor;
      let resets = 0;
      for (let pages = 0; pages < 100000; pages++) {
        let page: any;
        try {
          page = await ol('GET', `/v1/links/${encodeURIComponent(link0.link_id)}/transactions?count=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        } catch (e) {
          if (e instanceof OlError && e.status === 400 && e.body?.error === 'CURSOR_RESET' && resets < 5) {
            resets++;
            cursor = null;
            continue;
          }
          if (e instanceof OlError) throw new ApiError('BANK_ERROR', `bank error ${e.status}`, undefined, 502);
          throw e;
        }
        const next = page?.nextCursor ?? cursor;
        writeTx(() => {
          const still = get<Link>('SELECT * FROM bank_links WHERE hid = ? AND account_id = ?', hid, link0.account_id);
          if (!still) return;
          const ctx = systemCtx(hid, 'bank');
          applyPage(ctx, still, page ?? {}, c);
          run('UPDATE bank_links SET cursor = ?, last_sync_at = ? WHERE hid = ? AND account_id = ?', next, nowIso(), hid, link0.account_id);
        });
        cursor = next;
        if (!page?.hasMore) break;
      }
      out.push({ accountId: link0.account_id, ...c });
    }
    return { accounts: out };
  } finally {
    try {
      writeTx(() => run('DELETE FROM bank_lock WHERE hid = ?', hid));
    } catch {}
    localLocks.delete(hid);
  }
}, { mode: 'async' });

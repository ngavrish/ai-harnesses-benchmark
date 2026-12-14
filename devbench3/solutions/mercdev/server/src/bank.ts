import { App, Ctx, mustEnt, requireWrite, restricted, checkLimit, nowIso, systemCtx, writeEnt, getRow, listEnt, createEnt, now } from './core.js';
import { route, H, hctx, reply, Req } from './http.js';
import { ApiError, fail, v, isObj, isStr, isDate, parseDec, canon, uuid, dateToDays } from './util.js';
import { createTxData, validateTx, isClosedDate, isReconciledTx } from './ledger.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ol(app: App, method: string, path: string, body?: unknown): Promise<{ status: number; body: any; retryAfter?: number }> {
  if (!app.cfg.olUrl) return { status: 0, body: null };
  try {
    const res = await fetch(app.cfg.olUrl.replace(/\/$/, '') + path, {
      method,
      headers: { Authorization: `Bearer ${app.cfg.olKey ?? ''}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    let b: any = null;
    try {
      b = text ? JSON.parse(text) : null;
    } catch {
      b = text;
    }
    return { status: res.status, body: b, retryAfter: Number(res.headers.get('retry-after') ?? 0) };
  } catch {
    return { status: 0, body: null };
  }
}

const linkOut = (l: any) => ({ accountId: l.account_id, linkId: l.link_id, bankAccountId: l.bank_account_id, status: 'linked', lastSyncAt: l.last_sync ?? null, cursorSet: !!l.cursor });

route('POST', H + '/accounts/:id/bank-link', async (r: Req) => {
  const app = r.app;
  const b = r.body;
  const { ctx, acc } = app.db.read(() => {
    const c = hctx(r, 'bank');
    requireWrite(c);
    const a = mustEnt(c, 'account', r.params.id);
    if (!isObj(b) || !isStr(b.publicToken) || !isStr(b.bankAccountId)) v('publicToken and bankAccountId required');
    if (app.db.get('SELECT 1 FROM banklinks WHERE hid=? AND account_id=?', c.hh.id, a.id)) fail('ALREADY_LINKED', 'account already linked');
    if (app.db.get('SELECT 1 FROM banklinks WHERE hid=? AND bank_account_id=?', c.hh.id, b.bankAccountId)) fail('ALREADY_LINKED', 'bank account already linked');
    checkLimit(c, 'bankLinks', app.db.get<{ c: number }>('SELECT COUNT(*) c FROM banklinks WHERE hid=?', c.hh.id)!.c);
    return { ctx: c, acc: a };
  });
  let res = { status: 0, body: null as any };
  for (let i = 0; i < 5; i++) {
    res = await ol(app, 'POST', '/v1/links', { publicToken: b.publicToken });
    if (res.status && res.status < 500 && res.status !== 429) break;
    await sleep(res.status === 429 ? Math.min(2000, (res as any).retryAfter * 1000 || 200) : 150);
  }
  if (res.status < 200 || res.status >= 300 || !isObj(res.body)) throw new ApiError('BANK_ERROR', 'bank link failed', {}, res.status >= 400 && res.status < 500 ? 400 : 502);
  const bankAcc = (res.body.accounts ?? []).find((x: any) => x.id === b.bankAccountId);
  if (!bankAcc) v('bank account not found in link');
  if (bankAcc.currency !== acc.currency) v('currency mismatch');
  return app.db.write(() => {
    if (app.db.get('SELECT 1 FROM banklinks WHERE hid=? AND (account_id=? OR bank_account_id=?)', ctx.hh.id, acc.id, b.bankAccountId)) fail('ALREADY_LINKED', 'already linked');
    app.db.run('INSERT INTO banklinks(hid,account_id,link_id,bank_account_id) VALUES(?,?,?,?)', ctx.hh.id, acc.id, res.body.linkId, b.bankAccountId);
    return linkOut(app.db.get('SELECT * FROM banklinks WHERE hid=? AND account_id=?', ctx.hh.id, acc.id));
  });
}, { async: true });

route('GET', H + '/accounts/:id/bank-link', (r) => {
  const ctx = hctx(r);
  const a = mustEnt(ctx, 'account', r.params.id);
  const l = ctx.db.get('SELECT * FROM banklinks WHERE hid=? AND account_id=?', ctx.hh.id, a.id);
  if (!l) fail('NOT_FOUND', 'no bank link');
  return linkOut(l);
});
route('DELETE', H + '/accounts/:id/bank-link', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const a = mustEnt(ctx, 'account', r.params.id);
  const l = ctx.db.get('SELECT * FROM banklinks WHERE hid=? AND account_id=?', ctx.hh.id, a.id);
  if (!l) fail('NOT_FOUND', 'no bank link');
  ctx.db.run('DELETE FROM banklinks WHERE hid=? AND account_id=?', ctx.hh.id, a.id);
  return reply(204);
});

// ---------------- applying operations ----------------
interface Stats { accountId: string; added: number; updated: number; removed: number; matched: number }

function parseAmount(s: unknown): number | null {
  if (typeof s === 'number') s = String(s);
  if (!isStr(s)) return null;
  const x = parseDec(s.trim(), 2, true);
  return x === null || x === 0n ? null : Number(x);
}
function uncategorized(ctx: Ctx, kindName: string): string {
  const c = listEnt(ctx, 'category').find((x) => x.kind === kindName && x.name.trim().toLowerCase() === 'uncategorized');
  if (c) return c.id;
  return createEnt(ctx, 'category', { name: 'Uncategorized', kind: kindName }).id;
}
function txByBankId(ctx: Ctx, bankId: string): any {
  const r = ctx.db.get<{ id: string }>('SELECT id FROM tx WHERE hid=? AND bank_id=?', ctx.hh.id, bankId);
  return r ? getRow(ctx, 'transaction', r.id)!.data : null;
}
/** fields changed by non-bank writes since the last bank write */
function userTouched(ctx: Ctx, id: string): Set<string> {
  const rows = ctx.db.all<{ data: string | null; source: string }>(`SELECT data, source FROM hist WHERE hid=? AND kind='transaction' AND id=? ORDER BY seq`, ctx.hh.id, id);
  let lastBank = -1;
  rows.forEach((x, i) => {
    if (x.source === 'bank') lastBank = i;
  });
  const res = new Set<string>();
  for (let i = Math.max(lastBank, 0) + 1; i < rows.length; i++) {
    const a = JSON.parse(rows[i - 1].data ?? '{}'), b = JSON.parse(rows[i].data ?? '{}');
    for (const f of Object.keys(b)) if (canon(a[f]) !== canon(b[f])) res.add(f);
  }
  return res;
}
function save(ctx: Ctx, cur: any, next: any): boolean {
  const valid = validateTx(ctx, next);
  const merged = { ...cur, ...valid, bankId: next.bankId, pending: next.pending, recurringId: cur.recurringId ?? null };
  delete merged.version;
  const a = { ...cur };
  delete a.version;
  if (canon(a) === canon(merged)) return false;
  if (isClosedDate(ctx, cur.date) || isClosedDate(ctx, merged.date)) return false;
  writeEnt(ctx, 'transaction', cur.id, merged);
  return true;
}

function applyOp(ctx: Ctx, acc: any, op: any, kindOf: 'added' | 'modified', st: Stats): void {
  if (!isObj(op) || !isStr(op.id) || !isDate(op.date)) return;
  const amt = parseAmount(op.amount);
  if (amt === null) return;
  const type = amt > 0 ? 'expense' : 'income';
  const amount = Math.abs(amt);
  const payee = (isStr(op.name) ? op.name : '').slice(0, 100);
  const pending = !!op.pending;
  const cur = txByBankId(ctx, op.id);
  if (!cur && !pending && isStr(op.pendingId)) {
    const p = txByBankId(ctx, op.pendingId);
    if (p) {
      if (isClosedDate(ctx, p.date) || isReconciledTx(ctx, p)) return;
      const splits = p.splits.length === 1 ? [{ categoryId: p.splits[0].categoryId, amount }] : [{ categoryId: uncategorized(ctx, p.type), amount }];
      let next = { ...p, bankId: op.id, pending: false, amount, date: op.date, payee, splits };
      if (p.splits.length !== 1) next = { ...next, ...ruled(ctx, next) };
      if (p.type !== type) Object.assign(next, { amount: p.amount, splits: p.splits });
      if (save(ctx, p, next)) st.updated++;
      return;
    }
  }
  if (cur) {
    if (isClosedDate(ctx, cur.date) || isReconciledTx(ctx, cur)) return;
    const touched = userTouched(ctx, cur.id);
    const next = { ...cur, pending };
    if (!touched.has('date')) next.date = op.date;
    if (!touched.has('payee')) next.payee = payee;
    if (!touched.has('amount') && cur.type === type && cur.splits.length === 1) {
      next.amount = amount;
      next.splits = [{ ...cur.splits[0], amount }];
    }
    if (isClosedDate(ctx, next.date)) return;
    if (save(ctx, cur, next)) st.updated++;
    return;
  }
  void kindOf;
  if (isClosedDate(ctx, op.date)) return;
  if (!pending) {
    const lo = dateToDays(op.date) - 3;
    const cands = ctx.db.all<any>(
      `SELECT id, date, ord FROM tx WHERE hid=? AND account_id=? AND type=? AND amount=? AND bank_id IS NULL AND date>=? AND date<=?`,
      ctx.hh.id, acc.id, type, amount, new Date((lo) * 86400000).toISOString().slice(0, 10), new Date((lo + 6) * 86400000).toISOString().slice(0, 10),
    );
    if (cands.length) {
      const d0 = dateToDays(op.date);
      cands.sort((a, b) => Math.abs(dateToDays(a.date) - d0) - Math.abs(dateToDays(b.date) - d0) || a.ord - b.ord);
      const m = getRow(ctx, 'transaction', cands[0].id)!.data;
      if (isClosedDate(ctx, m.date)) return;
      const nx = { ...m, bankId: op.id };
      delete nx.version;
      writeEnt(ctx, 'transaction', m.id, nx);
      st.matched++;
      return;
    }
  }
  const input = { type, date: op.date, accountId: acc.id, amount, splits: [{ categoryId: uncategorized(ctx, type), amount }], payee, note: '' };
  const id = uuid();
  const data = createTxData(ctx, input, id, { bankId: op.id, pending });
  if (isReconciledTx(ctx, data)) return;
  writeEnt(ctx, 'transaction', id, data);
  st.added++;
}
function ruled(ctx: Ctx, t: any): any {
  const d = createTxData(ctx, { ...t, payee: t.payee }, t.id, { bankId: t.bankId, pending: t.pending, recurringId: t.recurringId });
  return { splits: d.splits, payee: d.payee, note: d.note, tags: d.tags };
}
function removeOp(ctx: Ctx, op: any, st: Stats): void {
  if (!isObj(op) || !isStr(op.id)) return;
  const cur = txByBankId(ctx, op.id);
  if (!cur || isClosedDate(ctx, cur.date)) return;
  if (cur.pending) {
    writeEnt(ctx, 'transaction', cur.id, null);
    st.removed++;
  } else if (!(cur.tags ?? []).includes('bank-removed')) {
    if ((cur.tags ?? []).length >= 10) return;
    const nx = { ...cur, tags: [...cur.tags, 'bank-removed'].sort() };
    delete nx.version;
    writeEnt(ctx, 'transaction', cur.id, nx);
    st.removed++;
  }
}

const running = new Set<string>();
route('POST', H + '/bank/sync', async (r: Req) => {
  const app = r.app;
  const ctx0 = app.db.read(() => hctx(r, 'bank'));
  requireWrite(ctx0);
  if (restricted(ctx0)) fail('FORBIDDEN', 'restricted members cannot sync banks');
  const hid = ctx0.hh.id;
  const lockKey = 'banklock:' + hid;
  const got = app.db.write(() => {
    const cur = app.db.metaGet(lockKey);
    if (running.has(hid) || (cur && Number(cur) > now(app))) return false;
    app.db.metaSet(lockKey, String(now(app) + 120000));
    return true;
  });
  if (!got) fail('BUSY', 'bank sync already running');
  running.add(hid);
  try {
    const links = app.db.all<any>('SELECT * FROM banklinks WHERE hid=? ORDER BY rowid', hid);
    const result: Stats[] = [];
    for (const l of links) {
      const st: Stats = { accountId: l.account_id, added: 0, updated: 0, removed: 0, matched: 0 };
      let cursor: string | null = l.cursor ?? null;
      for (let page = 0; page < 10000; page++) {
        let res: { status: number; body: any; retryAfter?: number } = { status: 0, body: null };
        let attempts = 0;
        for (;;) {
          const qs = `count=100${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;
          res = await ol(app, 'GET', `/v1/links/${encodeURIComponent(l.link_id)}/transactions?${qs}`);
          if (res.status === 429) {
            await sleep(Math.min(5000, Math.max(0, (res.retryAfter ?? 1) * 1000)));
            if (++attempts > 20) break;
            continue;
          }
          if (res.status === 400 && res.body?.error === 'CURSOR_RESET') {
            cursor = null;
            if (++attempts > 20) break;
            continue;
          }
          if (res.status === 0 || res.status >= 500) {
            if (++attempts >= 5) break;
            await sleep(100 * attempts);
            continue;
          }
          break;
        }
        if (res.status !== 200 || !isObj(res.body)) throw new ApiError('BANK_ERROR', 'bank sync failed', {}, 502);
        const body = res.body;
        app.db.write(() => {
          const ctx = systemCtx({ ...ctx0, hh: app.db.get<any>('SELECT * FROM households WHERE id=?', hid) }, 'bank');
          const acc = getRow(ctx, 'account', l.account_id);
          if (acc && !acc.deleted) {
            const mine = (op: any) => isObj(op) && op.accountId === l.bank_account_id;
            const safe = (fn: () => void) => {
              try {
                ctx.db.savepoint(fn);
              } catch (e) {
                if (!(e instanceof ApiError)) throw e;
              }
            };
            for (const op of (body.added ?? []).filter(mine)) safe(() => applyOp(ctx, acc.data, op, 'added', st));
            for (const op of (body.modified ?? []).filter(mine)) safe(() => applyOp(ctx, acc.data, op, 'modified', st));
            for (const op of body.removed ?? []) safe(() => removeOp(ctx, op, st));
          }
          cursor = body.nextCursor ?? cursor;
          app.db.run('UPDATE banklinks SET cursor=?, last_sync=? WHERE hid=? AND account_id=?', cursor, nowIso(app), hid, l.account_id);
        });
        if (!body.hasMore) break;
      }
      result.push(st);
    }
    return { accounts: result };
  } finally {
    running.delete(hid);
    app.db.write(() => app.db.metaSet(lockKey, null));
  }
}, { async: true });

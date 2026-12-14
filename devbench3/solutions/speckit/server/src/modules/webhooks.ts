import { createHmac, randomBytes } from 'node:crypto';
import { route, res } from '../core/http.js';
import { all, get, onBeforeCommit, registerSchema, run, writeTx, inTx, registerTxState } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { now, nowIso } from '../core/clock.js';
import { dateInTz } from '../core/dates.js';
import { isObj, uuid } from '../core/util.js';
import { requireOwner, systemCtx, type Ctx } from '../core/ctx.js';
import { onChange, TX } from '../store/store.js';
import { events } from './hooks.js';
import { effectivePlan } from './billing.js';
import { hctx } from './households.js';
import { addTask } from './background.js';
import { budgetStatus } from './reports.js';
import { rateListeners } from './entities-rest.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS webhooks (id TEXT PRIMARY KEY, hid TEXT, url TEXT, events TEXT, secret TEXT, active INTEGER, created_at TEXT, ord INTEGER);
CREATE INDEX IF NOT EXISTS webhooks_hid ON webhooks(hid);
CREATE TABLE IF NOT EXISTS wh_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT, webhook_id TEXT, event_id TEXT, type TEXT, payload TEXT,
  status TEXT, attempts INTEGER, last_status INTEGER, last_error TEXT, next_at INTEGER, lease_until INTEGER, order_key INTEGER
);
CREATE INDEX IF NOT EXISTS wh_events_q ON wh_events(webhook_id, status, order_key);
CREATE TABLE IF NOT EXISTS wh_thresholds (hid TEXT, budget_id TEXT, threshold INTEGER, PRIMARY KEY (hid, budget_id, threshold));
`);

export const EVENT_TYPES = [
  'transaction.created', 'transaction.updated', 'transaction.deleted',
  'account.created', 'account.updated', 'account.deleted',
  'budget.threshold', 'member.added', 'member.removed', 'billing.plan_changed',
];

interface Hook { id: string; hid: string; url: string; events: string; secret: string; active: number; created_at: string }

// per-transaction cache (cleared at tx boundaries and on any webhook table write)
let hookCache = new Map<string, Hook[]>();
registerTxState({ snapshot: () => null, restore: () => (hookCache = new Map()), reset: () => (hookCache = new Map()) });
function activeHooks(hid: string): Hook[] {
  if (!inTx()) return all<Hook>('SELECT * FROM webhooks WHERE hid = ? AND active = 1 ORDER BY ord', hid);
  let h = hookCache.get(hid);
  if (!h) hookCache.set(hid, (h = all<Hook>('SELECT * FROM webhooks WHERE hid = ? AND active = 1 ORDER BY ord', hid)));
  return h;
}
function invalidateHooks(): void {
  hookCache = new Map();
}

function subscribed(h: Hook, type: string): boolean {
  const ev: string[] = JSON.parse(h.events);
  return ev.includes('*') || ev.includes(type);
}

export function emitEvent(hid: string, type: string, data: unknown): void {
  const hooksList = activeHooks(hid).filter((h) => subscribed(h, type));
  if (!hooksList.length) return;
  const id = uuid();
  const payload = JSON.stringify({ id, type, created: nowIso(), householdId: hid, data });
  for (const h of hooksList) {
    const ok = (get<{ m: number | null }>('SELECT MAX(order_key) m FROM wh_events WHERE webhook_id = ?', h.id)?.m ?? 0) + 1;
    run(
      `INSERT INTO wh_events (hid, webhook_id, event_id, type, payload, status, attempts, last_status, last_error, next_at, lease_until, order_key)
       VALUES (?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?, 0, ?)`,
      hid, h.id, id, type, payload, now(), ok,
    );
  }
}

events.emit = (ctx: Ctx, type: string, data: unknown) => emitEvent(ctx.hid, type, data);

// ---- thresholds: computed once per transaction ----
let dirty = new Set<string>();
registerTxState({ snapshot: () => new Set(dirty), restore: (s: Set<string>) => (dirty = s), reset: () => (dirty = new Set()) });

function markDirty(hid: string): void {
  if (!inTx()) return;
  if (!dirty.size) onBeforeCommit(flushThresholds);
  dirty.add(hid);
}

function flushThresholds(): void {
  const list = [...dirty];
  dirty = new Set();
  for (const hid of list) {
    try {
      checkThresholds(hid);
    } catch {}
  }
}

function checkThresholds(hid: string): void {
  if (!activeHooks(hid).some((h) => subscribed(h, 'budget.threshold'))) return;
  const ctx = systemCtx(hid, 'rest');
  const today = dateInTz(now(), ctx.h.tz).slice(0, 7);
  const months = all<{ m: string }>(
    "SELECT DISTINCT json_extract(data, '$.month') m FROM ents WHERE hid = ? AND type = 'budget' AND deleted = 0 ORDER BY m",
    hid,
  ).map((r) => r.m).filter((m) => m <= today);
  for (const m of months) {
    let rows: any[];
    try {
      rows = budgetStatus(ctx, m);
    } catch {
      continue;
    }
    for (const b of rows) {
      if (b.available <= 0) continue;
      for (const th of [80, 100]) {
        if (b.spent * 100 >= b.available * th) {
          if (get('SELECT 1 FROM wh_thresholds WHERE hid = ? AND budget_id = ? AND threshold = ?', hid, b.id, th)) continue;
          run('INSERT INTO wh_thresholds (hid, budget_id, threshold) VALUES (?, ?, ?)', hid, b.id, th);
          emitEvent(hid, 'budget.threshold', { budgetId: b.id, month: b.month, categoryId: b.categoryId, threshold: th, spent: b.spent, available: b.available });
        }
      }
    }
  }
}

onChange((ctx, type, _id, before, after) => {
  if (type === TX || type === 'account') {
    const action = !before ? 'created' : !after ? 'deleted' : 'updated';
    const obj = after ?? before;
    if (activeHooks(ctx.hid).length) emitEvent(ctx.hid, `${type}.${action}`, type === TX ? { transaction: obj } : { account: obj });
  }
  if (type === TX || type === 'budget' || type === 'category') markDirty(ctx.hid);
});
rateListeners.push((ctx) => markDirty(ctx.hid));

// ---- REST ----
function hookJson(h: Hook): any {
  return { id: h.id, url: h.url, events: JSON.parse(h.events), active: !!h.active, createdAt: h.created_at };
}

function parseEvents(v: unknown): string[] {
  if (!Array.isArray(v) || v.length === 0) validation('events must be a non-empty list');
  if (v.length === 1 && v[0] === '*') return ['*'];
  for (const e of v) if (typeof e !== 'string' || !EVENT_TYPES.includes(e)) validation('unknown event type');
  return [...new Set(v as string[])];
}

function requirePaid(ctx: Ctx): void {
  if (effectivePlan(ctx.hid) === 'free') throw new ApiError('PLAN_REQUIRED', 'webhooks require a paid plan', { limit: 'webhooks' });
}

route('POST', '/api/households/:hid/webhooks', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  requirePaid(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (typeof b.url !== 'string' || !/^https?:\/\/[^\s]+$/i.test(b.url)) validation('url must be http(s)');
  try {
    new URL(b.url);
  } catch {
    validation('invalid url');
  }
  const evs = parseEvents(b.events);
  const cnt = get<{ c: number }>('SELECT COUNT(*) c FROM webhooks WHERE hid = ?', ctx.hid)!.c;
  if (cnt >= 5) throw new ApiError('PLAN_LIMIT', 'webhook limit reached', { limit: 'webhooks', max: 5 });
  const id = uuid();
  const secret = randomBytes(24).toString('hex');
  const ord = (get<{ m: number | null }>('SELECT MAX(ord) m FROM webhooks')?.m ?? 0) + 1;
  invalidateHooks();
  run('INSERT INTO webhooks (id, hid, url, events, secret, active, created_at, ord) VALUES (?, ?, ?, ?, ?, 1, ?, ?)', id, ctx.hid, b.url, JSON.stringify(evs), secret, nowIso(), ord);
  const h = get<Hook>('SELECT * FROM webhooks WHERE id = ?', id)!;
  return res(201, { ...hookJson(h), secret });
});

route('GET', '/api/households/:hid/webhooks', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  return all<Hook>('SELECT * FROM webhooks WHERE hid = ? ORDER BY ord', ctx.hid).map(hookJson);
});

function loadHook(ctx: Ctx, id: string): Hook {
  const h = get<Hook>('SELECT * FROM webhooks WHERE id = ? AND hid = ?', id, ctx.hid);
  if (!h) fail('NOT_FOUND', 'webhook not found');
  return h;
}

route('GET', '/api/households/:hid/webhooks/:id', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  return hookJson(loadHook(ctx, req.params.id));
});

route('PATCH', '/api/households/:hid/webhooks/:id', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const h = loadHook(ctx, req.params.id);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const evs = b.events !== undefined ? parseEvents(b.events) : JSON.parse(h.events);
  let active = !!h.active;
  if (b.active !== undefined) {
    if (typeof b.active !== 'boolean') validation('active must be boolean');
    active = b.active;
  }
  invalidateHooks();
  run('UPDATE webhooks SET events = ?, active = ? WHERE id = ?', JSON.stringify(evs), active ? 1 : 0, h.id);
  return hookJson(get<Hook>('SELECT * FROM webhooks WHERE id = ?', h.id)!);
});

route('DELETE', '/api/households/:hid/webhooks/:id', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const h = loadHook(ctx, req.params.id);
  invalidateHooks();
  run('DELETE FROM webhooks WHERE id = ?', h.id);
  run('DELETE FROM wh_events WHERE webhook_id = ?', h.id);
  return res(204);
});

route('GET', '/api/households/:hid/webhooks/:id/deliveries', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const h = loadHook(ctx, req.params.id);
  const st = req.query.get('status');
  if (st !== null && !['pending', 'delivered', 'dead'].includes(st)) validation('invalid status');
  const rows = all<any>(
    `SELECT event_id, type, status, attempts, last_status, last_error FROM wh_events WHERE webhook_id = ?${st ? ' AND status = ?' : ''} ORDER BY seq`,
    ...(st ? [h.id, st] : [h.id]),
  );
  return rows.map((r) => ({ eventId: r.event_id, type: r.type, status: r.status, attempts: r.attempts, lastStatus: r.last_status, lastError: r.last_error }));
});

route('POST', '/api/households/:hid/webhooks/:id/deliveries/:eventId/retry', (req) => {
  const ctx = hctx(req);
  requireOwner(ctx);
  const h = loadHook(ctx, req.params.id);
  const ev = get<any>('SELECT seq, status FROM wh_events WHERE webhook_id = ? AND event_id = ?', h.id, req.params.eventId);
  if (!ev) fail('NOT_FOUND', 'event not found');
  if (ev.status !== 'dead') fail('NOT_RETRYABLE', 'only dead events can be retried');
  const ok = (get<{ m: number | null }>('SELECT MAX(order_key) m FROM wh_events WHERE webhook_id = ?', h.id)?.m ?? 0) + 1;
  run("UPDATE wh_events SET status = 'pending', attempts = 0, next_at = ?, lease_until = 0, order_key = ? WHERE seq = ?", now(), ok, ev.seq);
  return { ok: true };
});

// ---- delivery worker ----
const BACKOFF = [1000, 2000, 4000, 8000];
const LEASE_MS = 8000;

interface Claim { seq: number; url: string; secret: string; payload: string; eventId: string; attempts: number; webhookId: string }

function claim(): Claim[] {
  return writeTx(() => {
    const t = now();
    const real = Date.now();
    const heads = all<any>(
      `SELECT e.seq, e.webhook_id, e.event_id, e.payload, e.attempts, e.next_at, e.lease_until, w.url, w.secret
       FROM wh_events e JOIN webhooks w ON w.id = e.webhook_id
       WHERE e.status = 'pending' AND e.order_key = (SELECT MIN(order_key) FROM wh_events x WHERE x.webhook_id = e.webhook_id AND x.status = 'pending')`,
    );
    const out: Claim[] = [];
    for (const h of heads) {
      if (h.next_at > t || h.lease_until > real) continue;
      run('UPDATE wh_events SET lease_until = ? WHERE seq = ?', real + LEASE_MS, h.seq);
      out.push({ seq: h.seq, url: h.url, secret: h.secret, payload: h.payload, eventId: h.event_id, attempts: h.attempts, webhookId: h.webhook_id });
    }
    return out;
  });
}

async function deliver(c: Claim): Promise<void> {
  const ts = Math.floor(now() / 1000);
  const sig = createHmac('sha256', c.secret).update(`${ts}.${c.payload}`).digest('hex');
  let status: number | null = null;
  let error: string | null = null;
  try {
    const r = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Id': c.eventId, 'X-Webhook-Signature': `t=${ts},v1=${sig}` },
      body: c.payload,
      signal: AbortSignal.timeout(5000),
    });
    status = r.status;
    try {
      await r.arrayBuffer();
    } catch {}
  } catch (e: any) {
    error = String(e?.message ?? e);
  }
  writeTx(() => {
    const cur = get<any>('SELECT status, lease_until FROM wh_events WHERE seq = ?', c.seq);
    if (!cur || cur.status !== 'pending') return;
    if (status !== null && status >= 200 && status < 300) {
      run("UPDATE wh_events SET status = 'delivered', attempts = attempts + 1, last_status = ?, last_error = NULL, lease_until = 0 WHERE seq = ?", status, c.seq);
      return;
    }
    if (status === 410) {
      run("UPDATE wh_events SET attempts = attempts + 1, last_status = 410, last_error = 'gone', lease_until = 0 WHERE seq = ?", c.seq);
      invalidateHooks();
      run('UPDATE webhooks SET active = 0 WHERE id = ?', c.webhookId);
      run("UPDATE wh_events SET status = 'dead' WHERE webhook_id = ? AND status = 'pending'", c.webhookId);
      return;
    }
    const attempts = c.attempts + 1;
    const err = error ?? `HTTP ${status}`;
    if (attempts >= 5) {
      run("UPDATE wh_events SET status = 'dead', attempts = ?, last_status = ?, last_error = ?, lease_until = 0 WHERE seq = ?", attempts, status, err, c.seq);
    } else {
      run('UPDATE wh_events SET attempts = ?, last_status = ?, last_error = ?, next_at = ?, lease_until = 0 WHERE seq = ?', attempts, status, err, now() + BACKOFF[attempts - 1], c.seq);
    }
  });
}

const inflight = new Set<number>();
addTask('webhooks', 100, async () => {
  let claims: Claim[];
  try {
    claims = claim();
  } catch {
    return;
  }
  for (const c of claims) {
    if (inflight.has(c.seq)) continue;
    inflight.add(c.seq);
    deliver(c)
      .catch(() => {})
      .finally(() => inflight.delete(c.seq));
  }
});

export function deleteHouseholdWebhooks(hid: string): void {
  run('DELETE FROM wh_events WHERE hid = ?', hid);
  invalidateHooks();
  run('DELETE FROM webhooks WHERE hid = ?', hid);
}

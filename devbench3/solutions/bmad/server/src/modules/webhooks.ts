/** Outgoing webhooks (docs/WEBHOOKS.md). All state in SQLite; delivery via leased claims. */
import crypto from 'node:crypto';
import { db, registerSchema } from '../db.js';
import { now, nowIso } from '../clock.js';
import { route, ok, noContent } from '../http.js';
import { ApiError, invalid, notFound } from '../lib/errors.js';
import { addMonth, isObj, type Obj } from '../lib/validate.js';
import { requireOwner, today, type Ctx } from '../context.js';
import { onWrite } from '../store.js';
import { setEventSink } from '../hooks.js';
import { addBackgroundTask } from '../scheduler.js';
import { checkLimit, requirePlan } from '../plan.js';
import { budgetsForMonth } from '../reports.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS wh_subs (hid TEXT NOT NULL, id TEXT PRIMARY KEY, url TEXT NOT NULL, events TEXT NOT NULL, secret TEXT NOT NULL,
  active INTEGER NOT NULL, created_at TEXT NOT NULL, ord INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS wh_subs_hid ON wh_subs(hid, ord);
CREATE TABLE IF NOT EXISTS wh_deliv (rid INTEGER PRIMARY KEY AUTOINCREMENT, sub_id TEXT NOT NULL, hid TEXT NOT NULL, event_id TEXT NOT NULL,
  type TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL,
  qord INTEGER NOT NULL, last_status INTEGER, last_error TEXT, lease_until INTEGER, lease_owner TEXT, UNIQUE (sub_id, event_id));
CREATE INDEX IF NOT EXISTS wh_deliv_q ON wh_deliv(sub_id, status, qord);
CREATE INDEX IF NOT EXISTS wh_deliv_pending ON wh_deliv(status, next_at);
CREATE TABLE IF NOT EXISTS wh_thresh (hid TEXT NOT NULL, budget_id TEXT NOT NULL, threshold INTEGER NOT NULL, PRIMARY KEY (hid, budget_id, threshold));
`);

const H = '/api/households/:hid';
export const EVENT_TYPES = [
  'transaction.created', 'transaction.updated', 'transaction.deleted',
  'account.created', 'account.updated', 'account.deleted',
  'budget.threshold', 'member.added', 'member.removed', 'billing.plan_changed',
];
const KNOWN = new Set(EVENT_TYPES);
const MAX_SUBS_LIMIT = 'webhooks';
const MAX_ATTEMPTS = 5;
const SEND_TIMEOUT_MS = 5000;
const LEASE_MS = 15000;
const THRESHOLDS = [80, 100];

interface SubRow {
  hid: string;
  id: string;
  url: string;
  events: string;
  secret: string;
  active: number;
  created_at: string;
  ord: number;
}

export interface DelivRow {
  rid: number;
  sub_id: string;
  hid: string;
  event_id: string;
  type: string;
  body: string;
  status: 'pending' | 'delivered' | 'dead';
  attempts: number;
  next_at: number;
  qord: number;
  last_status: number | null;
  last_error: string | null;
  lease_until: number | null;
  lease_owner: string | null;
}

function subView(s: SubRow, withSecret = false): Obj {
  const v: Obj = { id: s.id, url: s.url, events: JSON.parse(s.events), active: !!s.active, createdAt: s.created_at };
  if (withSecret) v.secret = s.secret;
  return v;
}

function delivView(d: DelivRow): Obj {
  return { eventId: d.event_id, type: d.type, status: d.status, attempts: d.attempts, lastStatus: d.last_status, lastError: d.last_error };
}

function wants(events: string, type: string): boolean {
  const list = JSON.parse(events) as string[];
  return list.includes('*') || list.includes(type);
}

const subsCache = new WeakMap<Map<string, unknown>, { hid: string; subs: SubRow[] }>();

function activeSubsFor(hid: string, type: string, ctx?: Ctx): SubRow[] {
  let all: SubRow[];
  const c = ctx ? subsCache.get(ctx.scratch) : undefined;
  if (c && c.hid === hid) all = c.subs;
  else {
    all = db().all<SubRow>('SELECT * FROM wh_subs WHERE hid = ? AND active = 1 ORDER BY ord', hid);
    if (ctx) subsCache.set(ctx.scratch, { hid, subs: all });
  }
  return all.filter((s) => wants(s.events, type));
}

// ---- event creation (inside the caller's write transaction) ----

export function createEvent(ctx: Ctx, type: string, data: Obj): void {
  const subs = activeSubsFor(ctx.hid, type, ctx);
  if (subs.length === 0) return;
  const id = crypto.randomUUID();
  const body = JSON.stringify({ id, type, created: nowIso(), householdId: ctx.hid, data });
  const t = now();
  for (const s of subs) {
    const q = db().get<{ q: number | null }>('SELECT MAX(qord) AS q FROM wh_deliv WHERE sub_id = ?', s.id)!.q ?? 0;
    db().run(
      "INSERT INTO wh_deliv (sub_id, hid, event_id, type, body, status, attempts, next_at, qord) VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?)",
      s.id, ctx.hid, id, type, body, t, q + 1,
    );
  }
  db().onCommit(kick);
}

function stripInternal(o: Obj | null, drop: string[] = []): Obj | null {
  if (!o) return null;
  const out: Obj = {};
  for (const [k, v] of Object.entries(o)) if (!k.startsWith('__') && !drop.includes(k)) out[k] = v;
  return out;
}

// ---- budget thresholds ----

function monthsUpToCurrent(ctx: Ctx, fromMonth: string): string[] {
  const cur = today(ctx).slice(0, 7);
  const out: string[] = [];
  for (let m = fromMonth; m <= cur && out.length < 1200; m = addMonth(m, 1)) out.push(m);
  return out;
}

/** check 80/100 % thresholds for budgets in [fromMonth, current month] (optionally only `cats`) */
export function checkThresholds(ctx: Ctx, fromMonth: string, cats: Set<string> | null): void {
  if (activeSubsFor(ctx.hid, 'budget.threshold', ctx).length === 0) return;
  const cur = today(ctx).slice(0, 7);
  if (fromMonth > cur) return;
  // budgets already past both thresholds never fire again: skip months where every candidate is done
  const done = new Set(
    db().all<{ budget_id: string }>(
      'SELECT budget_id FROM wh_thresh WHERE hid = ? GROUP BY budget_id HAVING COUNT(*) >= ?', ctx.hid, THRESHOLDS.length,
    ).map((r) => r.budget_id),
  );
  const months = new Set(
    db().all<{ data: string }>("SELECT data FROM ent WHERE hid = ? AND type = 'budget' AND deleted = 0", ctx.hid)
      .map((r) => JSON.parse(r.data) as Obj)
      .filter((b) => b.month >= fromMonth && b.month <= cur && (!cats || cats.has(b.categoryId)) && !done.has(b.id))
      .map((b) => b.month as string),
  );
  if (months.size === 0) return;
  for (const m of monthsUpToCurrent(ctx, fromMonth)) {
    if (!months.has(m)) continue;
    let list: Obj[];
    try {
      list = budgetsForMonth(ctx, m);
    } catch (e) {
      if (e instanceof ApiError) continue; // RATE_MISSING: skip silently
      throw e;
    }
    for (const b of list) {
      if (cats && !cats.has(b.categoryId)) continue;
      if (!(b.available > 0)) continue;
      for (const t of THRESHOLDS) {
        if (b.spent * 100 < b.available * t) continue;
        const ins = db().run('INSERT OR IGNORE INTO wh_thresh (hid, budget_id, threshold) VALUES (?, ?, ?)', ctx.hid, b.id, t);
        if (Number(ins.changes) === 0) continue;
        createEvent(ctx, 'budget.threshold', { budgetId: b.id, month: b.month, categoryId: b.categoryId, threshold: t, spent: b.spent, available: b.available });
      }
    }
  }
}

function txThresholds(ctx: Ctx, prev: Obj | null, next: Obj | null): void {
  const cats = new Set<string>();
  let from: string | null = null;
  for (const t of [prev, next]) {
    if (!t || t.type !== 'expense' || typeof t.date !== 'string') continue;
    const m = t.date.slice(0, 7);
    if (!from || m < from) from = m;
    for (const s of (t.splits ?? []) as Obj[]) cats.add(s.categoryId);
  }
  if (from && cats.size > 0) checkThresholds(ctx, from, cats);
}

function onEntityWrite(ctx: Ctx, type: string, _id: string, prev: Obj | null, next: Obj | null): void {
  const action = !prev ? 'created' : !next ? 'deleted' : 'updated';
  if (type === 'transaction') {
    createEvent(ctx, `transaction.${action}`, { transaction: stripInternal(next ?? prev) });
    txThresholds(ctx, prev, next);
  } else if (type === 'account') {
    createEvent(ctx, `account.${action}`, { account: stripInternal(next ?? prev, ['balance']) });
  } else if (type === 'budget') {
    const b = next ?? prev;
    if (b && typeof b.month === 'string') {
      const from = prev && next && prev.month < next.month ? prev.month : b.month;
      checkThresholds(ctx, from, new Set([b.categoryId]));
    }
  }
}

function eventSink(ctx: Ctx, type: string, data: Obj): void {
  if (type === 'rates.changed') {
    if (typeof data.date === 'string') checkThresholds(ctx, data.date.slice(0, 7), null);
    return;
  }
  if (KNOWN.has(type)) createEvent(ctx, type, data);
}

// ---- delivery worker ----

let stopped = true;
let token = crypto.randomUUID();

function kick(): void {
  if (stopped) return;
  setImmediate(() => deliverPass());
}

/** Claim the due head-of-queue delivery of every active subscription not leased by someone else. */
export function claimDue(owner: string): DelivRow[] {
  const t = now();
  // quick read-only check to avoid a write transaction when idle
  if (!db().get("SELECT 1 FROM wh_deliv d JOIN wh_subs s ON s.id = d.sub_id WHERE s.active = 1 AND d.status = 'pending' AND d.next_at <= ? LIMIT 1", t)) return [];
  return db().immediate(() => {
    const heads = db().all<DelivRow>(
      `SELECT d.* FROM wh_deliv d JOIN wh_subs s ON s.id = d.sub_id
       WHERE s.active = 1 AND d.status = 'pending'
         AND d.qord = (SELECT MIN(d2.qord) FROM wh_deliv d2 WHERE d2.sub_id = d.sub_id AND d2.status = 'pending')`,
    );
    const real = Date.now(); // leases use real time (they guard against concurrent processes, not domain time)
    const out: DelivRow[] = [];
    for (const h of heads) {
      if (h.next_at > now()) continue;
      if (h.lease_until !== null && h.lease_until >= real) continue;
      db().run('UPDATE wh_deliv SET lease_until = ?, lease_owner = ? WHERE rid = ?', real + LEASE_MS, owner, h.rid);
      out.push({ ...h, lease_until: real + LEASE_MS, lease_owner: owner });
    }
    return out;
  });
}

function sign(secret: string, t: number, body: string): string {
  return crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
}

async function sendOne(row: DelivRow, owner: string): Promise<void> {
  const sub = db().get<SubRow>('SELECT * FROM wh_subs WHERE id = ?', row.sub_id);
  let status: number | null = null;
  let error: string | null = null;
  if (!sub) return;
  try {
    const t = Math.floor(now() / 1000);
    const res = await fetch(sub.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Id': row.event_id, 'X-Webhook-Signature': `t=${t},v1=${sign(sub.secret, t, row.body)}` },
      body: row.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS), // HTTP timeout uses real time
    });
    status = res.status;
    try {
      await res.body?.cancel();
    } catch {}
  } catch (e) {
    const err = e as Error;
    error = err.name === 'TimeoutError' || err.name === 'AbortError' ? 'timeout' : err.message || 'network error';
  }
  finish(row.rid, owner, status, error);
}

function finish(rid: number, owner: string, status: number | null, error: string | null): void {
  db().immediate(() => {
    const row = db().get<DelivRow>("SELECT * FROM wh_deliv WHERE rid = ? AND lease_owner = ? AND status = 'pending'", rid, owner);
    if (!row) return;
    const attempts = row.attempts + 1;
    if (status !== null && status >= 200 && status < 300) {
      db().run("UPDATE wh_deliv SET status = 'delivered', attempts = ?, last_status = ?, last_error = NULL, lease_until = NULL, lease_owner = NULL WHERE rid = ?", attempts, status, rid);
      return;
    }
    if (status === 410) {
      db().run("UPDATE wh_deliv SET status = 'dead', attempts = ?, last_status = 410, last_error = 'gone', lease_until = NULL, lease_owner = NULL WHERE rid = ?", attempts, rid);
      db().run('UPDATE wh_subs SET active = 0 WHERE id = ?', row.sub_id);
      db().run("UPDATE wh_deliv SET status = 'dead', lease_until = NULL, lease_owner = NULL WHERE sub_id = ? AND status = 'pending'", row.sub_id);
      return;
    }
    const lastError = error ?? `HTTP ${status}`;
    if (attempts >= MAX_ATTEMPTS) {
      db().run("UPDATE wh_deliv SET status = 'dead', attempts = ?, last_status = ?, last_error = ?, lease_until = NULL, lease_owner = NULL WHERE rid = ?", attempts, status, lastError, rid);
    } else {
      const nextAt = now() + 1000 * 2 ** (attempts - 1);
      db().run('UPDATE wh_deliv SET attempts = ?, last_status = ?, last_error = ?, next_at = ?, lease_until = NULL, lease_owner = NULL WHERE rid = ?', attempts, status, lastError, nextAt, rid);
    }
  });
}

/**
 * One worker pass: claim due heads (short tx), send them in parallel outside any tx, record results,
 * then kick again so the next queued event of a subscription goes out right away.
 * Sends are not awaited by the caller, so a slow receiver does not delay other subscriptions.
 */
export function deliverPass(): void {
  if (stopped) return;
  const owner = token;
  let claimed: DelivRow[];
  try {
    claimed = claimDue(owner);
  } catch (e) {
    console.error('webhook claim failed', e);
    return;
  }
  for (const row of claimed) {
    sendOne(row, owner)
      .catch((e) => {
        if (!stopped) console.error('webhook delivery failed', e);
      })
      .finally(() => kick());
  }
}

// ---- REST ----

function validUrl(v: unknown): string {
  if (typeof v !== 'string' || v.length > 2000 || !/^https?:\/\//i.test(v)) invalid('url must be an http:// or https:// URL');
  try {
    new URL(v);
  } catch {
    invalid('url must be a valid URL');
  }
  return v;
}

function validEvents(v: unknown): string[] {
  if (!Array.isArray(v) || v.length === 0) invalid('events must be a non-empty array');
  if (v.length === 1 && v[0] === '*') return ['*'];
  const seen = new Set<string>();
  for (const e of v) {
    if (typeof e !== 'string' || !KNOWN.has(e)) invalid(`unknown event type ${String(e)}`);
    if (seen.has(e)) invalid(`duplicate event type ${e}`);
    seen.add(e);
  }
  return [...seen];
}

function guard(ctx: Ctx): void {
  requireOwner(ctx);
  requirePlan(ctx, ['plus', 'family'], 'webhooks');
}

function loadSub(ctx: Ctx, id: string): SubRow {
  const s = db().get<SubRow>('SELECT * FROM wh_subs WHERE hid = ? AND id = ?', ctx.hid, id);
  if (!s) notFound('webhook not found');
  return s;
}

function registerRoutes(): void {
  route('POST', `${H}/webhooks`, (r) => {
    const ctx = r.ctx;
    guard(ctx);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    const url = validUrl(b.url);
    const events = validEvents(b.events);
    const count = db().get<{ c: number }>('SELECT COUNT(*) AS c FROM wh_subs WHERE hid = ?', ctx.hid)!.c;
    checkLimit(ctx, MAX_SUBS_LIMIT, count);
    const ord = (db().get<{ o: number | null }>('SELECT MAX(ord) AS o FROM wh_subs WHERE hid = ?', ctx.hid)!.o ?? 0) + 1;
    const id = crypto.randomUUID();
    const secret = crypto.randomBytes(24).toString('hex');
    db().run(
      'INSERT INTO wh_subs (hid, id, url, events, secret, active, created_at, ord) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
      ctx.hid, id, url, JSON.stringify(events), secret, nowIso(), ord,
    );
    subsCache.delete(ctx.scratch);
    return ok(subView(loadSub(ctx, id), true), 201);
  });

  route('GET', `${H}/webhooks`, (r) => {
    guard(r.ctx);
    return ok(db().all<SubRow>('SELECT * FROM wh_subs WHERE hid = ? ORDER BY ord', r.ctx.hid).map((s) => subView(s)));
  });

  route('GET', `${H}/webhooks/:id`, (r) => {
    guard(r.ctx);
    return ok(subView(loadSub(r.ctx, r.params.id)));
  });

  route('PATCH', `${H}/webhooks/:id`, (r) => {
    const ctx = r.ctx;
    guard(ctx);
    const s = loadSub(ctx, r.params.id);
    const b = r.body;
    if (!isObj(b)) invalid('body must be an object');
    let events = JSON.parse(s.events) as string[];
    let active = s.active;
    if (b.events !== undefined) events = validEvents(b.events);
    if (b.active !== undefined) {
      if (typeof b.active !== 'boolean') invalid('active must be boolean');
      active = b.active ? 1 : 0;
    }
    db().run('UPDATE wh_subs SET events = ?, active = ? WHERE id = ?', JSON.stringify(events), active, s.id);
    subsCache.delete(ctx.scratch);
    if (active && !s.active) db().onCommit(kick);
    return ok(subView(loadSub(ctx, s.id)));
  });

  route('DELETE', `${H}/webhooks/:id`, (r) => {
    const ctx = r.ctx;
    guard(ctx);
    const s = loadSub(ctx, r.params.id);
    db().run('DELETE FROM wh_deliv WHERE sub_id = ?', s.id);
    db().run('DELETE FROM wh_subs WHERE id = ?', s.id);
    subsCache.delete(ctx.scratch);
    return noContent();
  });

  route('GET', `${H}/webhooks/:id/deliveries`, (r) => {
    const ctx = r.ctx;
    guard(ctx);
    const s = loadSub(ctx, r.params.id);
    const st = r.query.get('status');
    if (st !== null && st !== 'pending' && st !== 'delivered' && st !== 'dead') invalid('status must be pending, delivered or dead');
    const rows = st
      ? db().all<DelivRow>('SELECT * FROM wh_deliv WHERE sub_id = ? AND status = ? ORDER BY rid', s.id, st)
      : db().all<DelivRow>('SELECT * FROM wh_deliv WHERE sub_id = ? ORDER BY rid', s.id);
    return ok(rows.map(delivView));
  });

  route('POST', `${H}/webhooks/:id/deliveries/:eventId/retry`, (r) => {
    const ctx = r.ctx;
    guard(ctx);
    const s = loadSub(ctx, r.params.id);
    const d = db().get<DelivRow>('SELECT * FROM wh_deliv WHERE sub_id = ? AND event_id = ?', s.id, r.params.eventId);
    if (!d) notFound('delivery not found');
    if (d.status !== 'dead') throw new ApiError('NOT_RETRYABLE', 'only dead deliveries can be retried');
    const q = db().get<{ q: number | null }>('SELECT MAX(qord) AS q FROM wh_deliv WHERE sub_id = ?', s.id)!.q ?? 0;
    db().run(
      "UPDATE wh_deliv SET status = 'pending', attempts = 0, next_at = ?, qord = ?, lease_until = NULL, lease_owner = NULL WHERE rid = ?",
      now(), q + 1, d.rid,
    );
    db().onCommit(kick);
    return ok(delivView(db().get<DelivRow>('SELECT * FROM wh_deliv WHERE rid = ?', d.rid)!));
  });
}

export function register(): void {
  setEventSink(eventSink);
  onWrite(onEntityWrite);
  registerRoutes();
  addBackgroundTask(() => deliverPass());
}

export function start(): void {
  stopped = false;
  token = crypto.randomUUID();
  kick();
}

export function stop(): void {
  stopped = true;
}

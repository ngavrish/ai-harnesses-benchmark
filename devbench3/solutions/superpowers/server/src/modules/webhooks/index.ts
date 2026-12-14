import crypto from 'node:crypto';
import type { App } from '../../app.js';
import { procAlive } from '../../procs.js';
import { todayIn } from '../../clock.js';
import { hidTables, q, schemaHooks, writeTx } from '../../db.js';
import { ApiError, notFound, STATUS, validation } from '../../errors.js';
import { changeListeners, memberChangedHooks, workers, type Change, type WriteCtx } from '../../core/registry.js';
import { budgetsReport } from '../../core/reports.js';
import { toRest } from '../../core/store.js';
import { requireObj } from '../../core/validate.js';
import type { Ctx } from '../../http/context.js';
import { created, noContent, type Router } from '../../http/router.js';
import { assertLimit, limitMax } from '../billing/limits.js';
import type { ServerModule } from '../index.js';
import { activeSubsCtx, emitEvent, type SubRow, subWants, WEBHOOK_EVENTS, WEBHOOKS_SCHEMA } from './outbox.js';

const BACKOFF_S = [1, 2, 4, 8];
const DELIVERY_TIMEOUT_MS = 5000;
const LEASE_MS = 15000;

function subView(s: SubRow, withSecret = false): Record<string, unknown> {
  const v: Record<string, unknown> = { id: s.id, url: s.url, events: JSON.parse(s.events), active: !!s.active, createdAt: s.created_at };
  if (withSecret) v.secret = s.secret;
  return v;
}

function parseEvents(v: unknown): string[] {
  if (!Array.isArray(v) || v.length === 0) throw validation('events must be a non-empty array');
  if (v.length === 1 && v[0] === '*') return ['*'];
  const out: string[] = [];
  for (const e of v) {
    if (typeof e !== 'string' || !WEBHOOK_EVENTS.includes(e)) throw validation(`unknown event ${String(e)}`);
    if (!out.includes(e)) out.push(e);
  }
  return out;
}

function parseUrl(v: unknown): string {
  if (typeof v !== 'string' || v.length > 2000) throw validation('url must be an http(s) URL');
  try {
    const u = new URL(v);
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname) throw new Error();
  } catch {
    throw validation('url must be an http(s) URL');
  }
  return v;
}

function getSub(c: { db: any; hid: string }, id: string): SubRow {
  const s = q(c.db, 'SELECT * FROM wh_subs WHERE id = ? AND hid = ?').get(id, c.hid) as SubRow | undefined;
  if (!s) throw notFound('webhook not found');
  return s;
}

// ---------- event production ----------

function sysRead(c: WriteCtx): WriteCtx {
  return { ...c, member: undefined };
}

function stripBalance(a: any): any {
  if (!a || typeof a !== 'object') return a;
  const { balance: _b, ...rest } = a;
  return rest;
}

const TXN_ACTION: Record<string, string> = { create: 'created', update: 'updated', delete: 'deleted' };

function monthOf(d: unknown): string | null {
  return typeof d === 'string' && /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : null;
}

/** budget.threshold: check budgets of months [fromMonth .. current month by household today]. */
function checkThresholds(c: WriteCtx, fromMonth: string): void {
  const cur = todayIn(c.hh.timezone || 'UTC', c.now).slice(0, 7);
  if (fromMonth > cur) return;
  const months = (
    q(
      c.db,
      `SELECT DISTINCT substr(k_date, 1, 7) AS m FROM ent WHERE hid = ? AND type = 'budget' AND deleted = 0 AND k_date >= ? AND k_date <= ?
       AND (SELECT COUNT(*) FROM wh_thresholds t WHERE t.hid = ent.hid AND t.budget_id = ent.id) < 2 ORDER BY m`,
    ).all(c.hid, `${fromMonth}-01`, `${cur}-31`) as Array<{ m: string }>
  ).map((r) => r.m);
  const rc = sysRead(c);
  for (const m of months) {
    let rows: any[];
    try {
      rows = budgetsReport(rc, m);
    } catch {
      continue; // RATE_MISSING etc. — cannot evaluate now
    }
    for (const b of rows) {
      if (!(b.available > 0)) continue;
      for (const th of [80, 100]) {
        if (b.spent * 100 < b.available * th) continue;
        const ins = q(c.db, 'INSERT OR IGNORE INTO wh_thresholds(hid, budget_id, threshold) VALUES (?,?,?)').run(c.hid, b.id, th);
        if (Number(ins.changes) === 0) continue;
        emitEvent(c, 'budget.threshold', {
          budgetId: b.id,
          month: b.month,
          categoryId: b.categoryId,
          threshold: th,
          spent: b.spent,
          available: b.available,
        });
      }
    }
  }
}

function onChange(c: WriteCtx, ch: Change): void {
  if (ch.type !== 'transaction' && ch.type !== 'account' && ch.type !== 'budget') return;
  const subs = activeSubsCtx(c);
  if (subs.length === 0) return;
  if (ch.type === 'transaction' || ch.type === 'account') {
    const type = `${ch.type}.${TXN_ACTION[ch.action]}`;
    if (subs.some((s) => subWants(s, type))) {
      const state = ch.after ?? ch.before;
      const rest = toRest(sysRead(c), ch.type, state);
      emitEvent(c, type, ch.type === 'transaction' ? { transaction: rest } : { account: stripBalance(rest) });
    }
  }
  if ((ch.type === 'transaction' || ch.type === 'budget') && subs.some((s) => subWants(s, 'budget.threshold'))) {
    const months: string[] = [];
    for (const st of [ch.before, ch.after]) {
      if (!st) continue;
      const m = ch.type === 'budget' ? (typeof st.month === 'string' ? st.month : null) : monthOf(st.date);
      if (m) months.push(m);
    }
    if (months.length === 0) return;
    months.sort();
    // later months are re-checked too (rollover carryIn)
    checkThresholds(c, months[0]);
  }
}

// ---------- delivery ----------

const inflight = new WeakMap<App, Set<string>>();

function takeLease(app: App, subId: string): boolean {
  return writeTx(app.db, () => {
    const s = q(app.db, 'SELECT lease_owner, lease_until, active FROM wh_subs WHERE id = ?').get(subId) as
      | { lease_owner: string | null; lease_until: number; active: number }
      | undefined;
    if (!s || !s.active) return false;
    if (s.lease_owner && s.lease_owner !== app.procId && s.lease_until > Date.now() && procAlive(app, s.lease_owner)) return false;
    q(app.db, 'UPDATE wh_subs SET lease_owner = ?, lease_until = ? WHERE id = ?').run(app.procId, Date.now() + LEASE_MS, subId);
    return true;
  });
}

function releaseLease(app: App, subId: string): void {
  try {
    writeTx(app.db, () => q(app.db, 'UPDATE wh_subs SET lease_owner = NULL, lease_until = 0 WHERE id = ? AND lease_owner = ?').run(subId, app.procId));
  } catch {}
}

interface Head {
  sub_id: string;
  event_n: number;
  attempts: number;
  max_attempts: number;
  next_at: number;
  body: string;
  event_id: string;
  url: string;
  secret: string;
}

function headOf(app: App, subId: string): Head | undefined {
  return q(
    app.db,
    `SELECT d.sub_id, d.event_n, d.attempts, d.max_attempts, d.next_at, e.body, e.id AS event_id, s.url, s.secret
     FROM wh_deliveries d JOIN wh_events e ON e.n = d.event_n JOIN wh_subs s ON s.id = d.sub_id
     WHERE d.sub_id = ? AND d.status = 'pending' AND s.active = 1 ORDER BY d.qpos LIMIT 1`,
  ).get(subId) as Head | undefined;
}

export function sign(secret: string, t: number, body: string): string {
  return crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
}

async function post(app: App, h: Head): Promise<{ status: number | null; error: string | null }> {
  const t = Math.floor(app.clock.now().getTime() / 1000);
  try {
    const res = await fetch(h.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Id': h.event_id,
        'X-Webhook-Signature': `t=${t},v1=${sign(h.secret, t, h.body)}`,
      },
      body: h.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    try {
      await res.arrayBuffer();
    } catch {}
    return { status: res.status, error: res.ok ? null : `HTTP ${res.status}` };
  } catch (e) {
    const err = e as Error;
    return { status: null, error: err.name === 'TimeoutError' ? 'timeout' : err.message || 'network error' };
  }
}

async function drainSub(app: App, subId: string): Promise<void> {
  try {
    for (;;) {
      if (app.closing) return;
      // lease + head are read in one write tx: another process cannot deliver the same head in between
      const h = writeTx(app.db, () => {
        const head = headOf(app, subId);
        if (!head || head.next_at > app.clock.now().getTime()) return undefined;
        return takeLease(app, subId) ? head : undefined;
      });
      if (!h) return;
      const r = await post(app, h);
      if (app.closing) return;
      const ok = r.status !== null && r.status >= 200 && r.status < 300;
      writeTx(app.db, () => {
        const d = q(app.db, 'SELECT status, attempts FROM wh_deliveries WHERE sub_id = ? AND event_n = ?').get(subId, h.event_n) as
          | { status: string; attempts: number }
          | undefined;
        if (!d || d.status !== 'pending' || d.attempts !== h.attempts) return;
        const attempts = d.attempts + 1;
        if (ok) {
          q(app.db, "UPDATE wh_deliveries SET status = 'delivered', attempts = ?, last_status = ?, last_error = NULL WHERE sub_id = ? AND event_n = ?").run(
            attempts, r.status, subId, h.event_n,
          );
        } else if (r.status === 410) {
          q(app.db, 'UPDATE wh_deliveries SET attempts = ?, last_status = 410, last_error = ? WHERE sub_id = ? AND event_n = ?').run(
            attempts, r.error, subId, h.event_n,
          );
          q(app.db, "UPDATE wh_deliveries SET status = 'dead' WHERE sub_id = ? AND status = 'pending'").run(subId);
          q(app.db, 'UPDATE wh_subs SET active = 0 WHERE id = ?').run(subId);
        } else if (attempts >= h.max_attempts) {
          q(app.db, "UPDATE wh_deliveries SET status = 'dead', attempts = ?, last_status = ?, last_error = ? WHERE sub_id = ? AND event_n = ?").run(
            attempts, r.status, r.error, subId, h.event_n,
          );
        } else {
          const done = attempts - (h.max_attempts - 5); // attempts within the current round of 5
          const pause = BACKOFF_S[Math.min(Math.max(done, 1), BACKOFF_S.length) - 1] * 1000;
          q(app.db, 'UPDATE wh_deliveries SET attempts = ?, last_status = ?, last_error = ?, next_at = ? WHERE sub_id = ? AND event_n = ?').run(
            attempts, r.status, r.error, app.clock.now().getTime() + pause, subId, h.event_n,
          );
        }
      });
    }
  } finally {
    releaseLease(app, subId);
    inflight.get(app)?.delete(subId);
  }
}

function deliveryWorker(app: App): void {
  let set = inflight.get(app);
  if (!set) {
    set = new Set();
    inflight.set(app, set);
  }
  const now = app.clock.now().getTime();
  const rows = q(
    app.db,
    `SELECT DISTINCT d.sub_id FROM wh_deliveries d JOIN wh_subs s ON s.id = d.sub_id
     WHERE d.status = 'pending' AND s.active = 1 AND d.next_at <= ?`,
  ).all(now) as Array<{ sub_id: string }>;
  for (const r of rows) {
    if (set.has(r.sub_id)) continue;
    set.add(r.sub_id);
    void drainSub(app, r.sub_id).catch((e) => {
      if (!app.closing) console.error('webhook delivery failed', e);
    });
  }
}

export const webhooksModule: ServerModule = {
  name: 'webhooks',
  init() {
    schemaHooks.push(...WEBHOOKS_SCHEMA);
    hidTables.push('wh_subs', 'wh_events', 'wh_deliveries', 'wh_thresholds');
    STATUS.NOT_RETRYABLE = 409;
    changeListeners.push(onChange);
    memberChangedHooks.push((c, action, userId, role) => emitEvent(c, `member.${action}`, { userId, role }));
    workers.push({ name: 'webhooks', intervalMs: 200, run: deliveryWorker });
  },
  register(r: Router, app: App) {
    const H = '/api/households/:hid/webhooks';
    const owner = { minRole: 'owner' as const };
    r.post(
      H,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        limitMax(ctx.rc(), 'webhooks'); // PLAN_REQUIRED on free
        const url = parseUrl(b.url);
        const events = parseEvents(b.events);
        const s = ctx.write((c) => {
          const n = (q(c.db, 'SELECT COUNT(*) AS n FROM wh_subs WHERE hid = ?').get(c.hid) as { n: number }).n;
          assertLimit(c, 'webhooks', n);
          const id = crypto.randomUUID();
          const secret = crypto.randomBytes(24).toString('hex');
          q(c.db, 'INSERT INTO wh_subs(id, hid, url, events, secret, active, created_at) VALUES (?,?,?,?,?,1,?)').run(
            id, c.hid, url, JSON.stringify(events), secret, c.now.toISOString(),
          );
          return getSub(c, id);
        });
        return created(subView(s, true));
      },
      owner,
    );
    r.get(H, (ctx: Ctx) => (q(app.db, 'SELECT * FROM wh_subs WHERE hid = ? ORDER BY ord').all(ctx.hid) as unknown as SubRow[]).map((s) => subView(s)), owner);
    r.get(`${H}/:id`, (ctx: Ctx) => subView(getSub(ctx.rc(), ctx.params.id)), owner);
    r.patch(
      `${H}/:id`,
      (ctx: Ctx) => {
        const b = requireObj(ctx.body);
        const events = b.events !== undefined ? parseEvents(b.events) : undefined;
        if (b.active !== undefined && typeof b.active !== 'boolean') throw validation('active must be a boolean');
        const s = ctx.write((c) => {
          const cur = getSub(c, ctx.params.id);
          if (b.active === true && !cur.active) limitMax(c, 'webhooks');
          if (events) q(c.db, 'UPDATE wh_subs SET events = ? WHERE id = ?').run(JSON.stringify(events), cur.id);
          if (typeof b.active === 'boolean') q(c.db, 'UPDATE wh_subs SET active = ? WHERE id = ?').run(b.active ? 1 : 0, cur.id);
          return getSub(c, cur.id);
        });
        return subView(s);
      },
      owner,
    );
    r.delete(
      `${H}/:id`,
      (ctx: Ctx) => {
        ctx.write((c) => {
          const cur = getSub(c, ctx.params.id);
          q(c.db, 'DELETE FROM wh_deliveries WHERE sub_id = ?').run(cur.id);
          q(c.db, 'DELETE FROM wh_subs WHERE id = ?').run(cur.id);
        });
        return noContent();
      },
      owner,
    );
    r.get(
      `${H}/:id/deliveries`,
      (ctx: Ctx) => {
        const st = ctx.query.status;
        if (st !== undefined && !['pending', 'delivered', 'dead'].includes(st)) throw validation('invalid status');
        const s = getSub(ctx.rc(), ctx.params.id);
        const rows = q(
          app.db,
          `SELECT e.id AS eventId, e.type, d.status, d.attempts, d.last_status AS lastStatus, d.last_error AS lastError
           FROM wh_deliveries d JOIN wh_events e ON e.n = d.event_n WHERE d.sub_id = ? AND (? IS NULL OR d.status = ?) ORDER BY d.event_n`,
        ).all(s.id, st ?? null, st ?? null) as Array<Record<string, unknown>>;
        return rows.map((x) => ({ ...x }));
      },
      owner,
    );
    r.post(
      `${H}/:id/deliveries/:eventId/retry`,
      (ctx: Ctx) => {
        return ctx.write((c) => {
          const s = getSub(c, ctx.params.id);
          const d = q(
            c.db,
            `SELECT d.event_n, d.status, d.attempts FROM wh_deliveries d JOIN wh_events e ON e.n = d.event_n WHERE d.sub_id = ? AND e.id = ?`,
          ).get(s.id, ctx.params.eventId) as { event_n: number; status: string; attempts: number } | undefined;
          if (!d) throw notFound('delivery not found');
          if (d.status !== 'dead') throw new ApiError('NOT_RETRYABLE', 'delivery is not dead');
          const mx = q(c.db, 'SELECT COALESCE(MAX(qpos), 0) AS m FROM wh_deliveries WHERE sub_id = ?').get(s.id) as { m: number };
          q(
            c.db,
            "UPDATE wh_deliveries SET status = 'pending', max_attempts = attempts + 5, next_at = 0, qpos = ? WHERE sub_id = ? AND event_n = ?",
          ).run(mx.m + 1, s.id, d.event_n);
          return { eventId: ctx.params.eventId, status: 'pending' };
        });
      },
      owner,
    );
  },
};

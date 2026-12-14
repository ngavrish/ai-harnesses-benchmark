import { createHmac, randomBytes } from 'node:crypto';
import { App, Ctx, onEntityWrite, out, now, nowIso, today, plan, requireOwner, makeCtx } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { fail, v, isObj, isStr, uuid, monthAdd, isBool } from './util.js';
import { budgetsForMonth } from './ledger.js';

export const EVENT_TYPES = [
  'transaction.created', 'transaction.updated', 'transaction.deleted',
  'account.created', 'account.updated', 'account.deleted',
  'budget.threshold', 'member.added', 'member.removed', 'billing.plan_changed',
];

function hooksFor(ctx: Ctx, type: string): any[] {
  return ctx.db
    .all<any>('SELECT id, events FROM hooks WHERE hid=? AND active=1 ORDER BY ord', ctx.hh.id)
    .filter((h) => {
      const ev: string[] = JSON.parse(h.events);
      return ev.includes('*') || ev.includes(type);
    });
}
const hasHooks = (ctx: Ctx): boolean => !!ctx.db.get('SELECT 1 FROM hooks WHERE hid=? AND active=1 LIMIT 1', ctx.hh.id);

export function emitEvent(ctx: Ctx, type: string, data: unknown): void {
  const hooks = hooksFor(ctx, type);
  if (!hooks.length) return;
  const id = uuid();
  const body = JSON.stringify({ id, type, created: nowIso(ctx.app), householdId: ctx.hh.id, data });
  for (const h of hooks) {
    ctx.db.run('INSERT INTO deliveries(hook,event_id,ord,type,body,status) VALUES(?,?,?,?,?,?)', h.id, id, ctx.db.counter('delivery'), type, body, 'pending');
  }
}

// entity events + dirty budget months
const dirty = new Map<string, { ctx: Ctx; months: Set<string> }>();
function markMonth(ctx: Ctx, m: string): void {
  let d = dirty.get(ctx.hh.id);
  if (!d) dirty.set(ctx.hh.id, (d = { ctx, months: new Set() }));
  d.months.add(m);
}
export function markAllMonths(ctx: Ctx): void {
  markMonth(ctx, '*');
}

onEntityWrite((ctx, k, before, after) => {
  if (k !== 'transaction' && k !== 'account' && k !== 'budget') return;
  if (!hasHooks(ctx)) return;
  if (k === 'budget') {
    markMonth(ctx, (after ?? before).month);
    return;
  }
  const action = !before ? 'created' : !after ? 'deleted' : 'updated';
  const state = after ?? before;
  if (k === 'account') {
    const a = { ...state };
    delete a.balance;
    emitEvent(ctx, `account.${action}`, { account: a });
  } else {
    emitEvent(ctx, `transaction.${action}`, { transaction: out(ctx, 'transaction', state) });
    if (before?.type === 'expense') markMonth(ctx, before.date.slice(0, 7));
    if (after?.type === 'expense') markMonth(ctx, after.date.slice(0, 7));
  }
});

/** Evaluate budget thresholds for dirty months (called before commit). */
export function flushThresholds(): void {
  if (!dirty.size) return;
  const items = [...dirty.values()];
  dirty.clear();
  for (const { ctx, months } of items) {
    try {
      if (!hooksFor(ctx, 'budget.threshold').length) continue;
      const t = today(ctx).slice(0, 7);
      let list: string[];
      if (months.has('*')) list = [...new Set(ctx.db.all<{ data: string }>(`SELECT data FROM ent WHERE hid=? AND kind='budget' AND deleted=0`, ctx.hh.id).map((r) => JSON.parse(r.data).month as string))];
      else {
        const s = new Set<string>();
        for (const m of months) for (let i = 0; i < 3; i++) s.add(monthAdd(m, i));
        list = [...s];
      }
      for (const m of list.sort()) {
        if (m > t) continue;
        let budgets: any[];
        try {
          budgets = budgetsForMonth(ctx, m);
        } catch {
          continue;
        }
        for (const b of budgets) {
          if (b.available <= 0) continue;
          for (const th of [80, 100]) {
            if (b.spent * 100 < b.available * th) continue;
            const r = ctx.db.run('INSERT OR IGNORE INTO thresholds(hid,budget_id,threshold) VALUES(?,?,?)', ctx.hh.id, b.id, th);
            if (Number(r.changes)) emitEvent(ctx, 'budget.threshold', { budgetId: b.id, month: b.month, categoryId: b.categoryId, threshold: th, spent: b.spent, available: b.available });
          }
        }
      }
    } catch (e) {
      console.error('threshold', e);
    }
  }
}

// ---------------- REST ----------------
const hookOut = (h: any, withSecret = false) => ({
  id: h.id, url: h.url, events: JSON.parse(h.events), ...(withSecret ? { secret: h.secret } : {}), active: !!h.active, createdAt: h.created_at,
});
function validEvents(x: unknown): string[] {
  if (!Array.isArray(x) || !x.length) v('events must be a non-empty list');
  for (const e of x as unknown[]) if (!isStr(e) || (e !== '*' && !EVENT_TYPES.includes(e))) v('unknown event type');
  return [...new Set(x as string[])];
}
function getHook(ctx: Ctx, id: string): any {
  const h = ctx.db.get<any>('SELECT * FROM hooks WHERE id=? AND hid=?', id, ctx.hh.id);
  if (!h) fail('NOT_FOUND', 'webhook not found');
  return h;
}
route('POST', H + '/webhooks', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  if (plan(ctx) === 'free') fail('PLAN_REQUIRED', 'webhooks require a paid plan');
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  if (!isStr(b.url) || !/^https?:\/\/[^\s]+$/.test(b.url)) v('url must be http(s)');
  try {
    new URL(b.url);
  } catch {
    v('url invalid');
  }
  const events = validEvents(b.events);
  const cnt = ctx.db.get<{ c: number }>('SELECT COUNT(*) c FROM hooks WHERE hid=?', ctx.hh.id)!.c;
  if (cnt >= 5) fail('PLAN_LIMIT', 'too many webhooks', { limit: 'webhooks', max: 5 });
  const h = { id: uuid(), url: b.url, events: JSON.stringify(events), secret: randomBytes(24).toString('hex'), active: 1, created_at: nowIso(r.app) };
  ctx.db.run('INSERT INTO hooks(id,hid,url,events,secret,active,created_at,ord) VALUES(?,?,?,?,?,?,?,?)', h.id, ctx.hh.id, h.url, h.events, h.secret, 1, h.created_at, ctx.db.counter('hook'));
  return reply(201, hookOut(h, true));
});
route('GET', H + '/webhooks', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  return ctx.db.all<any>('SELECT * FROM hooks WHERE hid=? ORDER BY ord', ctx.hh.id).map((h) => hookOut(h));
});
route('PATCH', H + '/webhooks/:id', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const h = getHook(ctx, r.params.id);
  const b = isObj(r.body) ? r.body : v('body must be an object');
  if ('events' in b) h.events = JSON.stringify(validEvents(b.events));
  if ('active' in b) {
    if (!isBool(b.active)) v('active must be boolean');
    h.active = b.active ? 1 : 0;
  }
  ctx.db.run('UPDATE hooks SET events=?, active=? WHERE id=?', h.events, h.active, h.id);
  return hookOut(h);
});
route('DELETE', H + '/webhooks/:id', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const h = getHook(ctx, r.params.id);
  ctx.db.run('DELETE FROM hooks WHERE id=?', h.id);
  ctx.db.run('DELETE FROM deliveries WHERE hook=?', h.id);
  return reply(204);
});
route('GET', H + '/webhooks/:id/deliveries', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const h = getHook(ctx, r.params.id);
  const st = r.query.status;
  if (st !== undefined && !['pending', 'delivered', 'dead'].includes(st)) v('status invalid');
  return ctx.db
    .all<any>('SELECT * FROM deliveries WHERE hook=? ' + (st ? 'AND status=? ' : '') + 'ORDER BY ord', ...(st ? [h.id, st] : [h.id]))
    .map((d) => ({ eventId: d.event_id, type: d.type, status: d.status, attempts: d.attempts, lastStatus: d.last_status ?? null, lastError: d.last_error ?? null }));
});
route('POST', H + '/webhooks/:id/deliveries/:eid/retry', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const h = getHook(ctx, r.params.id);
  const d = ctx.db.get<any>('SELECT * FROM deliveries WHERE hook=? AND event_id=?', h.id, r.params.eid);
  if (!d) fail('NOT_FOUND', 'delivery not found');
  if (d.status !== 'dead') fail('NOT_RETRYABLE', 'only dead deliveries can be retried');
  ctx.db.run('UPDATE deliveries SET status=?, budget=attempts+5, next_at=0, lease=0, ord=? WHERE hook=? AND event_id=?', 'pending', ctx.db.counter('delivery'), h.id, d.event_id);
  return { eventId: d.event_id, status: 'pending' };
});

// ---------------- delivery worker ----------------
const inflight = new Set<string>();
export async function deliverTick(app: App): Promise<void> {
  const t = now(app);
  const heads = app.db.read(() =>
    app.db.all<any>(
      `SELECT d.* FROM deliveries d JOIN hooks h ON h.id=d.hook WHERE h.active=1 AND d.status='pending' AND d.ord=(SELECT MIN(ord) FROM deliveries x WHERE x.hook=d.hook AND x.status='pending')`,
    ),
  );
  await Promise.all(
    heads
      .filter((d) => d.next_at <= t && d.lease <= t && !inflight.has(d.hook))
      .map(async (d) => {
        const claimed = app.db.write(() => {
          const cur = app.db.get<any>('SELECT * FROM deliveries WHERE hook=? AND event_id=?', d.hook, d.event_id);
          if (!cur || cur.status !== 'pending' || cur.lease > now(app) || cur.next_at > now(app)) return null;
          app.db.run('UPDATE deliveries SET lease=? WHERE hook=? AND event_id=?', now(app) + 20000, d.hook, d.event_id);
          return { ...cur, hook: app.db.get<any>('SELECT * FROM hooks WHERE id=?', d.hook) };
        });
        if (!claimed || !claimed.hook) return;
        inflight.add(d.hook);
        try {
          await attempt(app, claimed);
        } finally {
          inflight.delete(d.hook);
        }
      }),
  );
}

async function attempt(app: App, d: any): Promise<void> {
  const ts = Math.floor(now(app) / 1000);
  const sig = createHmac('sha256', d.hook.secret).update(`${ts}.${d.body}`).digest('hex');
  let status = 0;
  let error: string | null = null;
  try {
    const res = await fetch(d.hook.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Id': d.event_id, 'X-Webhook-Signature': `t=${ts},v1=${sig}` },
      body: d.body,
      signal: AbortSignal.timeout(5000),
    });
    status = res.status;
    await res.arrayBuffer().catch(() => undefined);
  } catch (e) {
    error = (e as Error).message || 'network error';
  }
  app.db.write(() => {
    const attempts = d.attempts + 1;
    if (status >= 200 && status < 300) {
      app.db.run('UPDATE deliveries SET status=?, attempts=?, last_status=?, last_error=NULL, lease=0 WHERE hook=? AND event_id=?', 'delivered', attempts, status, d.hook.id, d.event_id);
    } else if (status === 410) {
      app.db.run('UPDATE deliveries SET status=?, attempts=?, last_status=?, lease=0 WHERE hook=? AND event_id=?', 'dead', attempts, status, d.hook.id, d.event_id);
      app.db.run(`UPDATE deliveries SET status='dead' WHERE hook=? AND status='pending'`, d.hook.id);
      app.db.run('UPDATE hooks SET active=0 WHERE id=?', d.hook.id);
    } else {
      const dead = attempts >= d.budget;
      const backoff = 1000 * 2 ** Math.min(attempts - (d.budget - 5) - 1, 3);
      app.db.run(
        'UPDATE deliveries SET status=?, attempts=?, last_status=?, last_error=?, next_at=?, lease=0 WHERE hook=? AND event_id=?',
        dead ? 'dead' : 'pending', attempts, status || null, error ?? `HTTP ${status}`, now(app) + backoff, d.hook.id, d.event_id,
      );
    }
  });
}

export { makeCtx };

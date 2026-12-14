import { App, makeCtx, effectivePlan, now } from './core.js';
import { runRecurring } from './ledger.js';
import { emitEvent } from './events.js';
import { zoneDate } from './util.js';

/** Persist the effective plan; emits billing.plan_changed when it differs. Call inside a write transaction. */
export function syncPlan(app: App, hid: string): void {
  const h = app.db.get<any>('SELECT id, sub, eff_plan FROM households WHERE id=?', hid);
  if (!h) return;
  const p = effectivePlan(app, h);
  if (p !== h.eff_plan) {
    app.db.run('UPDATE households SET eff_plan=?, billing_ver=billing_ver+1 WHERE id=?', p, hid);
    emitEvent(makeCtx(app, hid, 'system', 'billing'), 'billing.plan_changed', { from: h.eff_plan, to: p });
  }
}

export function backgroundTick(app: App): void {
  const t = now(app);
  const auto = app.db.all<{ id: string; tz: string; sched_date: string | null }>('SELECT id, tz, sched_date FROM households WHERE auto_recurring=1');
  for (const h of auto) {
    const day = zoneDate(t, h.tz);
    if (h.sched_date === day) continue;
    app.db.write(() => {
      const cur = app.db.get<{ sched_date: string | null; auto_recurring: number }>('SELECT sched_date, auto_recurring FROM households WHERE id=?', h.id);
      if (!cur || !cur.auto_recurring || cur.sched_date === day) return;
      const ctx = makeCtx(app, h.id, 'system', 'scheduler');
      runRecurring(ctx, day);
      app.db.run('UPDATE households SET sched_date=? WHERE id=?', day, h.id);
    });
  }
  const subs = app.db.all<{ id: string; sub: string; eff_plan: string }>('SELECT id, sub, eff_plan FROM households WHERE sub IS NOT NULL');
  for (const h of subs) if (effectivePlan(app, h) !== h.eff_plan) app.db.write(() => syncPlan(app, h.id));
}

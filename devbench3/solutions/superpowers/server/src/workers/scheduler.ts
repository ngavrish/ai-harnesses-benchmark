import type { App } from '../app.js';
import { todayIn } from '../clock.js';
import { q, writeTx } from '../db.js';
import { runRecurring } from '../core/recurring-run.js';
import type { Worker } from '../core/registry.js';
import { systemCtx } from '../http/context.js';
import { acquireLease } from './lease.js';

/** Runs due recurring payments for households with autoRecurring (one process at a time via lease). */
export function runSchedulerOnce(app: App): void {
  if (!acquireLease(app, 'scheduler', 5000)) return;
  const rows = q(app.db, 'SELECT id, timezone, last_auto_run FROM households WHERE auto_recurring = 1').all() as Array<{
    id: string;
    timezone: string;
    last_auto_run: string | null;
  }>;
  const now = app.clock.now();
  for (const h of rows) {
    const today = todayIn(h.timezone, now);
    if (h.last_auto_run === today) continue;
    try {
      writeTx(app.db, () => {
        const cur = q(app.db, 'SELECT auto_recurring, last_auto_run FROM households WHERE id = ?').get(h.id) as
          | { auto_recurring: number; last_auto_run: string | null }
          | undefined;
        if (!cur || !cur.auto_recurring || cur.last_auto_run === today) return;
        runRecurring(systemCtx(app, h.id, 'scheduler'), today);
        q(app.db, 'UPDATE households SET last_auto_run = ? WHERE id = ?').run(today, h.id);
      });
    } catch (e) {
      console.error('scheduler failed for', h.id, e);
      // do not retry the same day every tick; the next day (or re-enabling autoRecurring) runs again (idempotent)
      try {
        writeTx(app.db, () => q(app.db, 'UPDATE households SET last_auto_run = ? WHERE id = ?').run(today, h.id));
      } catch {}
    }
  }
}

export const schedulerWorker: Worker = { name: 'scheduler', intervalMs: 500, run: runSchedulerOnce };

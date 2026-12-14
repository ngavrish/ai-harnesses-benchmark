import { db } from './db.js';
import { onClockJump, todayIn } from './clock.js';
import { systemCtx } from './context.js';
import { runRecurring } from './entities/recurring.js';

let timer: NodeJS.Timeout | null = null;
let jumpHooked = false;
const tasks: (() => void | Promise<void>)[] = [];

/** register a periodic background task (runs every tick ~500ms) */
export function addBackgroundTask(fn: () => void | Promise<void>): void {
  tasks.push(fn);
}

export function schedulerTick(): void {
  const rows = db().all<{ id: string; timezone: string; sched_date: string | null }>(
    'SELECT id, timezone, sched_date FROM households WHERE auto_recurring = 1 AND deleted = 0',
  );
  for (const r of rows) {
    try {
      const today = todayIn(r.timezone);
      if (r.sched_date === today) continue;
      db().immediate(() => {
        const cur = db().get<{ sched_date: string | null; auto_recurring: number; timezone: string }>('SELECT sched_date, auto_recurring, timezone FROM households WHERE id = ?', r.id);
        if (!cur || !cur.auto_recurring) return;
        const t = todayIn(cur.timezone);
        if (cur.sched_date === t) return;
        const ctx = systemCtx(r.id, 'scheduler');
        runRecurring(ctx, t);
        db().run('UPDATE households SET sched_date = ? WHERE id = ?', t, r.id);
      });
    } catch (e) {
      console.error('scheduler error', e);
    }
  }
}

let running = false;
async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    try {
      schedulerTick();
    } catch (e) {
      console.error('scheduler error', e);
    }
    for (const t of tasks) {
      try {
        await t();
      } catch (e) {
        console.error('background task error', e);
      }
    }
  } finally {
    running = false;
  }
}

export function startScheduler(): void {
  timer = setInterval(() => void tick(), 500);
  timer.unref();
  if (!jumpHooked) {
    jumpHooked = true;
    onClockJump(() => {
      if (timer) void tick();
    });
  }
  void tick();
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

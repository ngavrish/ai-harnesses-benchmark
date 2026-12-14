import { all, writeTx } from '../core/db.js';
import { now, refreshClock } from '../core/clock.js';
import { dateInTz } from '../core/dates.js';
import { systemCtx } from '../core/ctx.js';
import { runRecurring } from './recurring.js';

type Task = { name: string; every: number; fn: () => void | Promise<void>; last: number; running: boolean };
const tasks: Task[] = [];
let timer: NodeJS.Timeout | null = null;

export function addTask(name: string, every: number, fn: () => void | Promise<void>): void {
  tasks.push({ name, every, fn, last: 0, running: false });
}

export function kickScheduler(): void {
  for (const t of tasks) if (t.name === 'scheduler') t.last = 0;
}

function tick(): void {
  const t = Date.now();
  for (const task of tasks) {
    if (task.running || t - task.last < task.every) continue;
    task.last = t;
    task.running = true;
    Promise.resolve()
      .then(task.fn)
      .catch((e) => console.error(`task ${task.name} failed`, e))
      .finally(() => {
        task.running = false;
      });
  }
}

export function startBackground(): void {
  timer = setInterval(tick, 100);
}
export function stopBackground(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

addTask('clock', 250, () => refreshClock());

export function schedulerRun(): void {
  refreshClock();
  const hs = all<{ id: string; tz: string; last_auto_run: string | null }>('SELECT id, tz, last_auto_run FROM households WHERE auto_recurring = 1');
  for (const h of hs) {
    const today = dateInTz(now(), h.tz);
    if (h.last_auto_run === today) continue;
    writeTx(() => {
      const ctx = systemCtx(h.id, 'scheduler');
      if (!ctx.h.auto_recurring) return;
      const td = dateInTz(now(), ctx.h.tz);
      if (ctx.h.last_auto_run === td) return;
      runRecurring(ctx, td);
      writeTxSetLast(h.id, td);
    });
  }
}
import { run } from '../core/db.js';
function writeTxSetLast(hid: string, d: string): void {
  run('UPDATE households SET last_auto_run = ? WHERE id = ?', d, hid);
}

addTask('scheduler', 1000, schedulerRun);

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import type { App } from './app.js';
import { q } from './db.js';

/**
 * A process whose heartbeat is older than this is considered dead. Deliberately much longer than the longest
 * write transaction (a 10k import can stall every process's event loop / write lock for several seconds), so a
 * live process is never mistaken for a dead one. Fast takeover after kill -9 comes from the OS check below.
 */
export const PROC_DEAD_MS = 30000;

const HOST = os.hostname();

/** ids of app instances created in this very process (tests run two instances in one process) */
const localIds = new Set<string>();

/** Linux process start time (clock ticks since boot) — distinguishes a reused pid; null when unavailable. */
function startTime(pid: number | 'self'): string | null | 'gone' {
  if (process.platform !== 'linux') return null;
  let s: string;
  try {
    s = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
  } catch {
    return 'gone';
  }
  const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
  if (f[0] === 'Z' || f[0] === 'X') return 'gone'; // zombie: killed, not yet reaped
  return f[19] ?? null; // field 22 (starttime); f[0] is field 3
}

/** procId = `<pid>.<starttime>@<host>/<uuid>`; peers on the same host can detect a crashed owner immediately. */
export function newProcId(): string {
  const st = startTime('self');
  const id = `${process.pid}.${typeof st === 'string' && st !== 'gone' ? st : '0'}@${HOST}/${crypto.randomUUID()}`;
  localIds.add(id);
  return id;
}

const ID_RE = /^(\d+)\.(\d+)@([^/]*)\/./;

/** True when the OS proves the owner process no longer exists (same host only). */
function osDead(owner: string): boolean {
  const m = ID_RE.exec(owner);
  if (!m || m[3] !== HOST) return false;
  const pid = Number(m[1]);
  if (pid === process.pid) return !localIds.has(owner); // else: a previous incarnation with our pid (pid 1 in a container)
  const st = startTime(pid);
  if (st === 'gone') return true;
  if (st !== null && m[2] !== '0') return st !== m[2]; // pid reused by another process
  if (st !== null) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

/** Is the process that owns a lease/claim/idempotency key still alive? */
export function procAlive(app: App, owner: string | null | undefined): boolean {
  if (!owner) return false;
  if (owner === app.procId) return true;
  if (osDead(owner)) return false;
  const r = q(app.db, 'SELECT heartbeat FROM procs WHERE id = ?').get(owner) as { heartbeat: number } | undefined;
  return !!r && Date.now() - r.heartbeat < PROC_DEAD_MS;
}

import type { App } from '../app.js';
import { q, writeTx } from '../db.js';

/** Acquire/renew a named DB lease for this process (real time). Returns true if this process holds it. */
export function acquireLease(app: App, name: string, ttlMs: number): boolean {
  return writeTx(app.db, () => {
    const now = Date.now();
    const r = q(app.db, 'SELECT owner, until FROM leases WHERE name = ?').get(name) as { owner: string; until: number } | undefined;
    if (r && r.owner !== app.procId && r.until > now) return false;
    q(app.db, 'INSERT INTO leases(name, owner, until) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, until = excluded.until').run(
      name, app.procId, now + ttlMs,
    );
    return true;
  });
}

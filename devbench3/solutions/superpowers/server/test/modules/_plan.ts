import type { TestServer } from '../helpers.js';

/** Test-only: give a household an active `family` subscription (lifts free-plan limits). */
export function setFamilyPlan(ts: TestServer, hid: string): void {
  ts.app.db
    .prepare(
      `INSERT INTO billing(hid, sub_id, plan, status, current_period_end, eff_plan) VALUES (?, ?, 'family', 'active', '2099-01-01T00:00:00.000Z', 'family')
       ON CONFLICT(hid) DO UPDATE SET sub_id = excluded.sub_id, plan = 'family', status = 'active', current_period_end = excluded.current_period_end, eff_plan = 'family'`,
    )
    .run(hid, `test-sub-${hid}`);
}

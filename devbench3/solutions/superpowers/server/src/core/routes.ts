import type { App } from '../app.js';
import type { Router } from '../http/router.js';
import { registerAuditRoutes } from './audit.js';
import { registerHouseholdRoutes } from './households.js';
import { registerImportRoutes } from './import.js';
import { registerRecurringRoutes } from './recurring-run.js';
import { registerReportRoutes } from './reports.js';
import { registerRestRoutes } from './rest.js';
import { registerSyncRoutes } from './sync.js';

export function registerCoreRoutes(r: Router, app: App): void {
  registerHouseholdRoutes(r, app);
  registerRestRoutes(r, app);
  registerReportRoutes(r, app);
  registerRecurringRoutes(r, app);
  registerImportRoutes(r, app);
  registerSyncRoutes(r, app);
  registerAuditRoutes(r, app);
}

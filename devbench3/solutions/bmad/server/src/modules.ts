/**
 * Feature modules. Each module file registers its schema (registerSchema) and entity definitions
 * at import time and exports `register()` which adds HTTP routes and hooks.
 * Add new modules here (one import + one entry).
 */
import * as core from './routes/core.js';
import * as households from './routes/households.js';
import * as sync from './routes/sync.js';
import * as reportsRoutes from './routes/reports.js';
import * as shared from './modules/shared.js';
import * as periods from './modules/periods.js';
import * as access from './modules/access.js';
import * as accountLifecycle from './modules/account-lifecycle.js';
import * as rules from './modules/rules.js';
import * as search from './modules/search.js';
import * as query from './modules/query.js';
import * as bankfeed from './modules/bankfeed.js';
import * as payables from './modules/payables.js';
import * as calendar from './modules/calendar.js';
import * as documents from './modules/documents.js';
import * as tax from './modules/tax.js';
import * as accounting from './modules/accounting.js';
import * as billing from './modules/billing.js';
import * as webhooks from './modules/webhooks.js';
import * as assistant from './modules/assistant.js';
import * as legal from './modules/legal.js';
import * as invest from './modules/invest.js';
import * as loans from './modules/loans.js';
import * as foEntities from './modules/fo-entities.js';
import * as foFinance from './modules/fo-finance.js';
import * as foFx from './modules/fo-fx.js';
import * as foLease from './modules/fo-lease.js';
import * as assets from './modules/assets.js';
import * as performance from './modules/performance.js';
import * as forecast from './modules/forecast.js';

export interface FeatureModule {
  register(): void;
  /** optional: started after the server listens (background workers) */
  start?(): void;
  stop?(): void;
  /** optional: one-shot data migration run at startup after schema init, before the server listens (idempotent) */
  migrate?(): void;
}

export const modules: FeatureModule[] = [
  { register: households.registerHouseholdRoutes },
  { register: core.registerCoreRoutes },
  { register: sync.registerSyncRoutes },
  { register: reportsRoutes.registerReportRoutes },
  { register: shared.register },
  { register: periods.register },
  { register: access.register },
  { register: accountLifecycle.register },
  { register: rules.register },
  { register: search.register },
  { register: query.register },
  { register: bankfeed.register },
  { register: payables.register },
  { register: calendar.register },
  { register: documents.register },
  { register: tax.register },
  { register: accounting.register },
  { register: billing.register },
  { register: webhooks.register, start: webhooks.start, stop: webhooks.stop },
  { register: assistant.register },
  { register: legal.register },
  { register: invest.register },
  { register: loans.register },
  { register: foEntities.register },
  { register: foFinance.register, migrate: foFinance.migrate },
  { register: foFx.register, migrate: foFx.migrate },
  { register: foLease.register },
  { register: assets.register },
  { register: performance.register },
  { register: forecast.register },
];

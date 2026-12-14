/**
 * Module registration point. Each module adds ONE import and ONE array entry below.
 *
 *   import { periodsModule } from './periods/index.js';
 *   const modules: ServerModule[] = [periodsModule, ...];
 *
 * init(): called once per process BEFORE the DB is opened — register EntityDefs, guards, transforms, listeners,
 *         workers, schemaHooks, STATUS codes here (module-level arrays; never per server instance).
 * register(router, app): called for every server instance — add routes.
 */
import type { App } from '../app.js';
import type { Router } from '../http/router.js';
import { investModule } from './invest/module.js';
import { officeOpsModule } from './accounting/fo.js';
import { accessModule } from './access/index.js';
import { periodsModule } from './periods/index.js';
import { sharedModule } from './shared/index.js';
import { lifecycleModule } from './lifecycle/index.js';
import { rulesModule } from './rules/index.js';
import { searchModule } from './search/index.js';
import { queryModule } from './query/index.js';
import { bankModule } from './bank/index.js';
import { billingModule } from './billing/index.js';
import { assistantModule } from './assistant/index.js';
import { webhooksModule } from './webhooks/index.js';

export interface ServerModule {
  name: string;
  init?(): void;
  register?(router: Router, app: App): void;
}

const modules: ServerModule[] = [
  accessModule,
  periodsModule,
  sharedModule,
  lifecycleModule,
  rulesModule,
  searchModule,
  queryModule,
  bankModule,
  investModule,
  officeOpsModule,
  billingModule,
  assistantModule,
  webhooksModule,
  // add modules here
];

let initialized = false;

export function initModules(): void {
  if (initialized) return;
  initialized = true;
  for (const m of modules) m.init?.();
}

export function registerModules(router: Router, app: App): void {
  for (const m of modules) m.register?.(router, app);
}

/** Task 5 module: INVEST, LOANS, ENTITIES, ASSETS, PERFORMANCE, FORECAST. */
import type { ServerModule } from '../index.js';
import { initAssets, registerAssets } from '../assets/index.js';
import { initEntities, registerEntities } from '../entities/index.js';
import { registerForecast } from '../forecast/index.js';
import { initInvest, registerInvest } from './index.js';
import { initLoans, registerLoans } from '../loans/index.js';
import { registerPerformance } from '../performance/index.js';
import { snapshotHooks } from '../../core/registry.js';
import { snapshotHook } from './snapshot.js';

export const investModule: ServerModule = {
  name: 'family-office',
  init() {
    initInvest();
    initLoans();
    initEntities();
    initAssets();
    snapshotHooks.push(snapshotHook);
  },
  register(router, app) {
    registerInvest(router, app);
    registerLoans(router, app);
    registerEntities(router, app);
    registerAssets(router, app);
    registerPerformance(router, app);
    registerForecast(router, app);
  },
};

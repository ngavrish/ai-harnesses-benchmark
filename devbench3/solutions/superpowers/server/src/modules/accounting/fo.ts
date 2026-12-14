/** Task 6 aggregate: payables, calendar, documents, tax, accounting, legal (one registration entry). */
import type { ServerModule } from '../index.js';
import { payablesModule } from '../payables/index.js';
import { calendarModule } from '../calendar/index.js';
import { documentsModule } from '../documents/index.js';
import { taxModule } from '../tax/index.js';
import { accountingModule } from './index.js';
import { officeModule } from './office.js';
import { legalModule } from '../legal/index.js';

const parts: ServerModule[] = [payablesModule, calendarModule, documentsModule, taxModule, accountingModule, officeModule, legalModule];

export const officeOpsModule: ServerModule = {
  name: 'office-ops',
  init() {
    for (const p of parts) p.init?.();
  },
  register(router, app) {
    for (const p of parts) p.register?.(router, app);
  },
};

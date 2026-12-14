/** TAX.md — stateless tax calculators (any member). */
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { frIfi, frIr, ndfl } from '../../lib/tax.js';
import { addFoStatuses, lib } from '../accounting/common.js';
import type { ServerModule } from '../index.js';

export const taxModule: ServerModule = {
  name: 'tax',
  init() {
    addFoStatuses();
  },
  register(r: Router) {
    const H = '/api/households/:hid';
    r.post(`${H}/tax/ru/ndfl`, (ctx: Ctx) => lib(() => ndfl(ctx.body)));
    r.post(`${H}/tax/fr/ir`, (ctx: Ctx) => lib(() => frIr(ctx.body)));
    r.post(`${H}/tax/fr/ifi`, (ctx: Ctx) => lib(() => frIfi(ctx.body)));
  },
};

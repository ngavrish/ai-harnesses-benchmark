import type { Ctx } from '../core/ctx.js';

export interface EntityDef {
  type: string;
  /** client-settable fields (create and update) */
  fields: string[];
  /** fields that cannot be changed by update → VALIDATION */
  immutable?: string[];
  /** all fields immutable (trades): any update → VALIDATION */
  noUpdate?: boolean;
  /** format-normalize a full candidate object (after merge); returns normalized object without id/version */
  normalize(ctx: Ctx, obj: any, before: any | null): any;
  /** reference/uniqueness/business validation on normalized object */
  validate?(ctx: Ctx, obj: any, before: any | null, id: string): void;
  /** checks before delete (IN_USE etc.) */
  checkDelete?(ctx: Ctx, obj: any): void;
  /** side effects after delete (cascade) */
  afterDelete?(ctx: Ctx, obj: any): void;
  /** side effects after create */
  afterCreate?(ctx: Ctx, obj: any): void;
  visible?(ctx: Ctx, obj: any): boolean;
  /** visibility for modifying (transactions: all accounts must be visible) */
  canModify?(ctx: Ctx, obj: any): boolean;
  createLimit?(ctx: Ctx): void;
  /** REST output decoration */
  output?(ctx: Ctx, obj: any): any;
  /** fields managed only by server (ignored on input) */
  serverFields?: string[];
  /** default values for create */
  defaults?: Record<string, unknown>;
  /** custom id rules: budget ids */
  customId?: boolean;
  syncable: boolean;
  /** write permission check (default: requireWriter) */
  checkWrite?(ctx: Ctx): void;
}

export const defs = new Map<string, EntityDef>();
export function defineEntity(d: EntityDef): void {
  defs.set(d.type, d);
}
export function def(type: string): EntityDef {
  const d = defs.get(type);
  if (!d) throw new Error('unknown entity ' + type);
  return d;
}

/** Hooks implemented by other modules (avoid import cycles). */
export const hooks = {
  checkLimit: (_ctx: Ctx, _limit: string, _current: number): void => {},
  applyRules: null as null | ((ctx: Ctx, tx: any) => any),
  txGuard: [] as Array<(ctx: Ctx, before: any | null, after: any | null) => void>,
  /** sync handlers for server-managed entities outside the generic registry (CHANGE4: `lease`) */
  customSync: new Map<string, { apply(ctx: Ctx, op: any): any; output(ctx: Ctx, id: unknown): any | null }>(),
};

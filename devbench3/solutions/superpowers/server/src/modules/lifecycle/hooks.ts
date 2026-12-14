/**
 * Lifecycle hooks other modules may use (ACCOUNT.md §2–3).
 */
import type { App } from '../../app.js';
import type { ReadCtx } from '../../core/registry.js';

/** GET /api/me/export: add fields to one household element (e.g. assistant pushes `conversations`). c = the user's ReadCtx. */
export const exportHooks: Array<(c: ReadCtx, userId: string, view: Record<string, unknown>) => void> = [];

/** DELETE /api/me: called inside the write tx after the user's households/memberships are gone, before the user row is
 * deleted (e.g. assistant deletes the user's conversations). */
export const userDeleteHooks: Array<(app: App, userId: string) => void> = [];

/** Household deletion (sole-member households on DELETE /api/me): extra cleanup inside the write tx. */
export const householdDeleteHooks: Array<(app: App, hid: string) => void> = [];

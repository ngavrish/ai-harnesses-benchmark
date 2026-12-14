import { db } from './db.js';
import { todayIn } from './clock.js';
import { ApiError, forbidden, notFound } from './lib/errors.js';
import type { User } from './auth.js';

export type Role = 'owner' | 'editor' | 'viewer';
export type Source =
  | 'rest' | 'sync' | 'import' | 'recurring' | 'scheduler' | 'assistant' | 'rules' | 'bank' | 'undo' | 'billing' | 'members';

export interface Household {
  id: string;
  name: string;
  base_currency: string;
  timezone: string;
  auto_recurring: number;
  closed_through: string | null;
  seq: number;
  audit_n: number;
  audit_hash: string;
  created_at: string;
  deleted: number;
  billing_rev: number;
  member_rev: number;
  sched_date: string | null;
}

export interface Member {
  hid: string;
  user_id: string;
  role: Role;
  ord: number;
  accounts: string;
  entities: string;
}

export interface Ctx {
  hid: string;
  hh: Household;
  user: User | null;
  member: Member | null;
  role: Role | 'system';
  actor: string;
  source: Source;
  /** null = all accounts visible */
  access: Set<string> | null;
  entAccess: Set<string> | null;
  /** per-request scratch */
  scratch: Map<string, unknown>;
}

export function loadHousehold(hid: string): Household | null {
  return db().get<Household>('SELECT * FROM households WHERE id = ? AND deleted = 0', hid) ?? null;
}

export function reloadHousehold(ctx: Ctx): void {
  const h = loadHousehold(ctx.hid);
  if (h) ctx.hh = h;
}

function parseAccess(s: string): Set<string> | null {
  const v = JSON.parse(s);
  return v === 'all' ? null : new Set<string>(v as string[]);
}

export function memberCtx(hid: string, user: User, source: Source = 'rest'): Ctx {
  const hh = loadHousehold(hid);
  if (!hh) notFound('household not found');
  const m = db().get<Member>('SELECT * FROM members WHERE hid = ? AND user_id = ?', hid, user.id);
  if (!m) notFound('household not found');
  const owner = m.role === 'owner';
  return {
    hid,
    hh,
    user,
    member: m,
    role: m.role,
    actor: user.id,
    source,
    access: owner ? null : parseAccess(m.accounts),
    entAccess: owner ? null : parseAccess(m.entities),
    scratch: new Map(),
  };
}

export function systemCtx(hid: string, source: Source = 'scheduler'): Ctx {
  const hh = loadHousehold(hid);
  if (!hh) notFound('household not found');
  return { hid, hh, user: null, member: null, role: 'system', actor: 'system', source, access: null, entAccess: null, scratch: new Map() };
}

export function canWrite(ctx: Ctx): boolean {
  return ctx.role === 'owner' || ctx.role === 'editor' || ctx.role === 'system';
}

export function requireWriter(ctx: Ctx): void {
  if (!canWrite(ctx)) forbidden('read-only role');
}

export function requireOwner(ctx: Ctx): void {
  if (ctx.role !== 'owner' && ctx.role !== 'system') forbidden('owner only');
}

export function requireFullAccess(ctx: Ctx): void {
  if (ctx.access !== null) forbidden('restricted access');
}

export function today(ctx: Ctx): string {
  return todayIn(ctx.hh.timezone);
}

export function accountVisible(ctx: Ctx, accountId: string): boolean {
  return ctx.access === null || ctx.access.has(accountId);
}

export function entityVisible(ctx: Ctx, entityId: string): boolean {
  return ctx.entAccess === null || ctx.entAccess.has(entityId);
}

export function closedThroughDate(ctx: Ctx): string | null {
  const ct = ctx.hh.closed_through;
  if (!ct) return null;
  const y = +ct.slice(0, 4), m = +ct.slice(5, 7);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ct}-${String(last).padStart(2, '0')}`;
}

export function isClosedDate(ctx: Ctx, date: string | null | undefined): boolean {
  const c = closedThroughDate(ctx);
  return !!(c && date && date <= c);
}

export function periodClosed(): never {
  throw new ApiError('PERIOD_CLOSED', 'period is closed');
}

export function checkOpenDate(ctx: Ctx, date: string | null | undefined): void {
  if (isClosedDate(ctx, date)) periodClosed();
}

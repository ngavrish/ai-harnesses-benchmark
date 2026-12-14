import { get } from './db.js';
import { ApiError } from './errors.js';

export type Role = 'owner' | 'editor' | 'viewer';
export type Source =
  | 'rest' | 'sync' | 'import' | 'recurring' | 'scheduler' | 'assistant' | 'rules' | 'bank' | 'undo' | 'billing' | 'members';

export interface HouseholdRow {
  id: string;
  name: string;
  base: string;
  tz: string;
  auto_recurring: number;
  closed_through: string | null;
  seq: number;
  audit_n: number;
  audit_hash: string | null;
  created_at: string;
  last_auto_run: string | null;
}

export interface Ctx {
  hid: string;
  h: HouseholdRow;
  userId: string; // 'system' for background
  role: Role;
  accounts: Set<string> | null; // null = all
  entities: Set<string> | null;
  source: Source;
  system: boolean;
}

export function loadHousehold(hid: string): HouseholdRow | undefined {
  return get<HouseholdRow>('SELECT * FROM households WHERE id = ?', hid);
}

export function loadCtx(hid: string, userId: string, source: Source = 'rest'): Ctx {
  const h = loadHousehold(hid);
  if (!h) throw new ApiError('NOT_FOUND', 'household not found');
  const m = get<{ role: Role; accounts: string; entities: string }>('SELECT role, accounts, entities FROM members WHERE hid = ? AND user_id = ?', hid, userId);
  if (!m) throw new ApiError('NOT_FOUND', 'household not found');
  const acc = m.role === 'owner' ? 'all' : JSON.parse(m.accounts);
  const ent = m.role === 'owner' ? 'all' : JSON.parse(m.entities);
  return {
    hid,
    h,
    userId,
    role: m.role,
    accounts: acc === 'all' ? null : new Set<string>(acc),
    entities: ent === 'all' ? null : new Set<string>(ent),
    source,
    system: false,
  };
}

export function systemCtx(hid: string, source: Source): Ctx {
  const h = loadHousehold(hid);
  if (!h) throw new ApiError('NOT_FOUND', 'household not found');
  return { hid, h, userId: 'system', role: 'owner', accounts: null, entities: null, source, system: true };
}

export function requireWriter(ctx: Ctx): void {
  if (ctx.role === 'viewer') throw new ApiError('FORBIDDEN', 'read-only role');
}
export function requireOwner(ctx: Ctx): void {
  if (ctx.role !== 'owner') throw new ApiError('FORBIDDEN', 'owner only');
}
export function restricted(ctx: Ctx): boolean {
  return ctx.accounts !== null;
}
export function accountVisible(ctx: Ctx, id: string | null | undefined): boolean {
  if (!id) return false;
  return ctx.accounts === null || ctx.accounts.has(id);
}

import { Db, Clock } from './db.js';
import { ApiError, canon, fail, sha256, zoneDate, clone, isUuid, v, uuid, deepEqual } from './util.js';

export interface Config {
  dataDir: string;
  paybillUrl?: string;
  paybillKey?: string;
  paybillSecret?: string;
  llmUrl?: string;
  llmKey?: string;
  llmModel?: string;
  olUrl?: string;
  olKey?: string;
  rateLimit: number;
  testClock: boolean;
}

export interface App {
  db: Db;
  clock: Clock;
  cfg: Config;
  secret: string;
}

export interface HH {
  id: string;
  name: string;
  base: string;
  tz: string;
  seq: number;
  closed_through: string | null;
  auto_recurring: number;
  audit_n: number;
  audit_hash: string | null;
  billing_ver: number;
  sub: string | null;
  customer: string | null;
  created_at: string;
  eff_plan: string;
}

export type Role = 'owner' | 'editor' | 'viewer';

export interface Ctx {
  app: App;
  db: Db;
  hh: HH;
  uid: string; // 'system' for background
  role: Role;
  accounts: Set<string> | null; // null = all
  entities: Set<string> | null;
  source: string;
}

export const now = (app: App): number => app.clock.now();
export const nowIso = (app: App): string => new Date(app.clock.now()).toISOString();
export const today = (ctx: Ctx): string => zoneDate(now(ctx.app), ctx.hh.tz);

// ---------------- plans ----------------
export const PLAN_LIMITS: Record<string, Record<string, number | null>> = {
  free: { members: 2, accounts: 5, recurring: 2, importRows: 500, assistantMessages: 0, rules: 3, bankLinks: 1, webhooks: 5 },
  plus: { members: 5, accounts: null, recurring: null, importRows: 10000, assistantMessages: 50, rules: null, bankLinks: null, webhooks: 5 },
  family: { members: 10, accounts: null, recurring: null, importRows: 10000, assistantMessages: 500, rules: null, bankLinks: null, webhooks: 5 },
};

export function effectivePlan(app: App, hh: { sub: string | null }): string {
  if (!hh.sub) return 'free';
  const s = JSON.parse(hh.sub);
  const t = now(app);
  if (s.status === 'canceled') return 'free';
  if (s.cancelAtPeriodEnd && s.currentPeriodEnd && Date.parse(s.currentPeriodEnd) <= t) return 'free';
  if (s.status === 'active') return PLAN_LIMITS[s.plan] ? s.plan : 'free';
  if (s.status === 'past_due') {
    const since = s.pastDueSince ? Date.parse(s.pastDueSince) : t;
    return t - since <= 7 * 86400000 && PLAN_LIMITS[s.plan] ? s.plan : 'free';
  }
  return 'free';
}
export const plan = (ctx: Ctx): string => effectivePlan(ctx.app, ctx.hh);
export function checkLimit(ctx: Ctx, limit: string, current: number, adding = 1): void {
  const max = PLAN_LIMITS[plan(ctx)][limit];
  if (max !== null && max !== undefined && current + adding > max) fail('PLAN_LIMIT', `plan limit ${limit} reached`, { limit, max });
}

// ---------------- household & ctx ----------------
export function loadHH(db: Db, hid: string): HH | undefined {
  return db.get<HH>('SELECT * FROM households WHERE id=?', hid);
}

export function parseAccess(s: string | null | undefined): Set<string> | null {
  if (!s) return null;
  const a = JSON.parse(s);
  return a === 'all' ? null : new Set<string>(a);
}

export function makeCtx(app: App, hid: string, uid: string, source = 'rest'): Ctx {
  if (!isUuid(hid)) fail('NOT_FOUND', 'household not found');
  const hh = loadHH(app.db, hid);
  if (!hh) fail('NOT_FOUND', 'household not found');
  if (uid === 'system') return { app, db: app.db, hh, uid, role: 'owner', accounts: null, entities: null, source };
  const m = app.db.get<{ role: Role; accounts: string; entities: string }>('SELECT role, accounts, entities FROM members WHERE hid=? AND user_id=?', hid, uid);
  if (!m) fail('NOT_FOUND', 'household not found');
  const own = m.role === 'owner';
  return {
    app, db: app.db, hh, uid, role: m.role, source,
    accounts: own ? null : parseAccess(m.accounts),
    entities: own ? null : parseAccess(m.entities),
  };
}
export const systemCtx = (ctx: Ctx, source: string): Ctx => ({ ...ctx, uid: 'system', role: 'owner', accounts: null, entities: null, source });

export function requireWrite(ctx: Ctx): void {
  if (ctx.role === 'viewer') fail('FORBIDDEN', 'viewer cannot modify data');
}
export function requireOwner(ctx: Ctx): void {
  if (ctx.role !== 'owner') fail('FORBIDDEN', 'owner only');
}
export const restricted = (ctx: Ctx): boolean => ctx.accounts !== null;
export const accountVisible = (ctx: Ctx, id: string | null | undefined): boolean => !id || ctx.accounts === null || ctx.accounts.has(id);

// ---------------- entity kinds ----------------
export interface KindDef {
  name: string;
  plural: string;
  fields: string[];
  create(ctx: Ctx, input: any, id: string): any;
  update(ctx: Ctx, cur: any, patch: any): any;
  remove?(ctx: Ctx, cur: any): void;
  visible?(ctx: Ctx, data: any): boolean;
  out?(ctx: Ctx, data: any): any;
  limit?(ctx: Ctx): void;
  onWrite?(ctx: Ctx, before: any, after: any): void;
  /** check whether a write touching before/after state is allowed (periods, reconciliation) */
  guard?(ctx: Ctx, before: any, after: any): void;
  noUpdate?: boolean;
  /** sync accepts only `create`; update/delete are rejected with VALIDATION */
  syncCreateOnly?: boolean;
  idFrom?(input: any): string;
  order?: (a: any, b: any) => number;
}
export const KINDS = new Map<string, KindDef>();
export const defineKind = (k: KindDef): KindDef => {
  KINDS.set(k.name, k);
  return k;
};
export function kind(name: string): KindDef {
  const k = KINDS.get(name);
  if (!k) v(`unknown entity ${name}`);
  return k!;
}

export interface EntRow {
  data: any;
  version: number;
  seq: number;
  deleted: number;
  ord: number;
}
export function getRow(ctx: Ctx, k: string, id: string): EntRow | undefined {
  const r = ctx.db.get<any>('SELECT data, version, seq, deleted, ord FROM ent WHERE hid=? AND kind=? AND id=?', ctx.hh.id, k, id);
  if (r) r.data = JSON.parse(r.data);
  return r;
}
/** Live entity or undefined. Respects visibility. */
export function getEnt(ctx: Ctx, k: string, id: unknown): any {
  if (typeof id !== 'string') return undefined;
  const r = getRow(ctx, k, id);
  if (!r || r.deleted) return undefined;
  const def = KINDS.get(k);
  if (def?.visible && !def.visible(ctx, r.data)) return undefined;
  return r.data;
}
export function mustEnt(ctx: Ctx, k: string, id: unknown): any {
  const e = getEnt(ctx, k, id);
  if (!e) fail('NOT_FOUND', `${k} not found`);
  return e;
}
export function listEnt(ctx: Ctx, k: string, all = false): any[] {
  const rows = ctx.db.all<{ data: string }>('SELECT data FROM ent WHERE hid=? AND kind=? AND deleted=0 ORDER BY ord', ctx.hh.id, k);
  const def = KINDS.get(k);
  let res = rows.map((r) => JSON.parse(r.data));
  if (!all && def?.visible) res = res.filter((d) => def.visible!(ctx, d));
  return res;
}
export function countEnt(ctx: Ctx, k: string): number {
  return ctx.db.get<{ c: number }>('SELECT COUNT(*) c FROM ent WHERE hid=? AND kind=? AND deleted=0', ctx.hh.id, k)!.c;
}
export const out = (ctx: Ctx, k: string, data: any): any => {
  const def = KINDS.get(k);
  return def?.out ? def.out(ctx, data) : data;
};

// ---------------- write pipeline ----------------
type WriteHook = (ctx: Ctx, k: string, before: any, after: any) => void;
const writeHooks: WriteHook[] = [];
export const onEntityWrite = (h: WriteHook): void => {
  writeHooks.push(h);
};

export function nextSeq(ctx: Ctx): number {
  ctx.db.run('UPDATE households SET seq=seq+1 WHERE id=?', ctx.hh.id);
  const s = ctx.db.get<{ seq: number }>('SELECT seq FROM households WHERE id=?', ctx.hh.id)!.seq;
  ctx.hh.seq = s;
  return s;
}

/** Persist a change of one entity: version, seq, history, audit, hooks. before/after are stored states (or null). */
export function writeEnt(ctx: Ctx, k: string, id: string, after: any | null, opts: { audit?: boolean; version?: number } = {}): any {
  const def = kind(k);
  const row = getRow(ctx, k, id);
  const before = row && !row.deleted ? row.data : null;
  if (!before && !after) return null;
  const seq = nextSeq(ctx);
  let stored: any = null;
  if (after) {
    const version = opts.version ?? (row ? row.version + 1 : 1);
    stored = { ...after, id, version };
    if ('version' in after === false) {
      /* keep key order: id first */
    }
  }
  const version = stored ? stored.version : row!.version;
  const data = stored ?? row!.data;
  if (row) {
    ctx.db.run('UPDATE ent SET data=?, version=?, seq=?, deleted=? WHERE hid=? AND kind=? AND id=?', JSON.stringify(data), version, seq, stored ? 0 : 1, ctx.hh.id, k, id);
  } else {
    const ord = ctx.db.counter('ord');
    ctx.db.run('INSERT INTO ent(hid,kind,id,data,version,seq,deleted,ord) VALUES(?,?,?,?,?,?,0,?)', ctx.hh.id, k, id, JSON.stringify(data), version, seq, ord);
  }
  ctx.db.run('INSERT INTO hist(hid,seq,kind,id,version,data,source) VALUES(?,?,?,?,?,?,?)', ctx.hh.id, seq, k, id, version, stored ? JSON.stringify(stored) : null, ctx.source);
  def.onWrite?.(ctx, before, stored);
  if (opts.audit !== false) audit(ctx, k, id, before ? 'update' : 'create', before, stored);
  for (const h of writeHooks) h(ctx, k, before, stored);
  return stored;
}

export function audit(ctx: Ctx, entity: string, id: string, action: string, before: any, after: any): void {
  const act = !before ? 'create' : !after ? 'delete' : action === 'create' ? 'update' : action;
  const r = ctx.db.get<{ audit_n: number; audit_hash: string | null }>('SELECT audit_n, audit_hash FROM households WHERE id=?', ctx.hh.id)!;
  const n = r.audit_n + 1;
  const prevHash = r.audit_hash ?? '0'.repeat(64);
  const e: any = { n, at: nowIso(ctx.app), actor: ctx.uid, source: ctx.source, entity, id, action: act, before: before ?? null, after: after ?? null, prevHash };
  e.hash = sha256(prevHash + '\n' + canon(e));
  ctx.db.run('INSERT INTO audit(hid,n,entry) VALUES(?,?,?)', ctx.hh.id, n, JSON.stringify(e));
  ctx.db.run('UPDATE households SET audit_n=?, audit_hash=? WHERE id=?', n, e.hash, ctx.hh.id);
}

// -------- generic operations used by REST, sync, undo, assistant --------
export function resolveId(input: any, def: KindDef): string {
  if (def.idFrom) return def.idFrom(input);
  if (input.id === undefined || input.id === null) return uuid();
  if (!isUuid(input.id)) v('id must be a UUID');
  return (input.id as string).toLowerCase();
}

export function createEnt(ctx: Ctx, k: string, input: any, idGiven?: string, reuseDeleted = false): any {
  requireWrite(ctx);
  const def = kind(k);
  const id = idGiven ?? resolveId(input, def);
  const data = def.create(ctx, input, id);
  def.guard?.(ctx, null, data);
  const existing = getRow(ctx, k, id);
  if (existing && !(reuseDeleted && existing.deleted)) fail('ID_TAKEN', 'id already used');
  def.limit?.(ctx);
  return writeEnt(ctx, k, id, data);
}

export function pickFields(def: KindDef, body: any): any {
  const p: any = {};
  for (const f of def.fields) if (body && f in body) p[f] = body[f];
  return p;
}

/** Apply a patch to entity (full validation). Returns stored state; no version bump when nothing changed. */
export function updateEnt(ctx: Ctx, k: string, cur: any, patch: any): any {
  requireWrite(ctx);
  const def = kind(k);
  if (def.noUpdate) v(`${k} is immutable`);
  const next = def.update(ctx, cur, patch);
  const curCmp = { ...cur };
  delete curCmp.version;
  const nextCmp = { ...next, id: cur.id };
  delete nextCmp.version;
  if (deepEqual(curCmp, nextCmp)) return cur;
  def.guard?.(ctx, cur, nextCmp);
  return writeEnt(ctx, k, cur.id, nextCmp);
}

export function deleteEnt(ctx: Ctx, k: string, cur: any): void {
  requireWrite(ctx);
  const def = kind(k);
  def.remove?.(ctx, cur);
  def.guard?.(ctx, cur, null);
  writeEnt(ctx, k, cur.id, null);
}

export function checkBaseVersion(ctx: Ctx, k: string, cur: any, base: unknown, ifMatch?: string): void {
  if (base !== undefined && base !== null) {
    if (typeof base !== 'number' && typeof base !== 'string') v('baseVersion invalid');
    const n = Number(base);
    if (!Number.isInteger(n)) v('baseVersion must be an integer');
    if (n !== cur.version) throw new ApiError('VERSION_CONFLICT', 'version conflict', { entity: out(ctx, k, cur) });
  }
  if (ifMatch !== undefined) {
    const et = etagOf(out(ctx, k, cur));
    if (ifMatch.trim() !== et && ifMatch.trim() !== '*') throw new ApiError('PRECONDITION_FAILED', 'precondition failed', { entity: out(ctx, k, cur) });
  }
}
export const etagOf = (body: unknown): string => '"' + sha256(JSON.stringify(body)).slice(0, 32) + '"';

export const stripVersion = (d: any): any => {
  const c = clone(d);
  delete c.version;
  return c;
};

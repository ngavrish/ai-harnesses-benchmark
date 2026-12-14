/** ASSETS.md — assets, valuations, private fund flows, asset value, fund metrics, networth integration. */
import type { App } from '../../app.js';
import { q } from '../../db.js';
import { ApiError, notFound, STATUS, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import { isDate } from '../../core/dates.js';
import { networthHooks, registerEntity, type EntityDef, type ReadCtx } from '../../core/registry.js';
import { bindCrud } from '../../core/rest.js';
import { getEntity, listEntities } from '../../core/store.js';
import { isCurrency, optStr, reqIdStr, reqInt, reqName } from '../../core/validate.js';
import { fundMetrics } from '../../lib/irr.js';
import { asOfParam, restoreItems, stripVersion } from '../invest/index.js';
import { backupSections } from '../lifecycle/backup.js';

export const ASSET_KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];

export interface Asset {
  id: string;
  name: string;
  kind: string;
  entityId: string | null;
  currency: string;
  acquiredDate: string;
  acquisitionCost: number;
  disposedDate: string | null;
  disposalProceeds: number | null;
  commitment: number | null;
  version: number;
}

export interface Valuation {
  id: string;
  assetId: string;
  date: string;
  value: number;
  source: string;
  version: number;
}

export interface FundFlowRow {
  id: string;
  assetId: string;
  date: string;
  type: 'call' | 'distribution' | 'fee';
  amount: number;
  version: number;
}

function normAsset(c: ReadCtx, d: Record<string, any>, cur: Asset | null): Omit<Asset, 'id' | 'version'> {
  const name = reqName(d.name, 'name');
  if (!ASSET_KINDS.includes(d.kind)) throw validation(`kind must be one of ${ASSET_KINDS.join(', ')}`);
  let entityId: string | null = null;
  if (d.entityId !== undefined && d.entityId !== null) entityId = reqIdStr(d.entityId, 'entityId');
  if (!isCurrency(d.currency)) throw validation('currency must match ^[A-Z]{3}$');
  if (!isDate(d.acquiredDate)) throw validation('acquiredDate must be YYYY-MM-DD');
  const acquisitionCost = reqInt(d.acquisitionCost, 'acquisitionCost', 0);
  const hasDisp = d.disposedDate !== undefined && d.disposedDate !== null;
  const hasProc = d.disposalProceeds !== undefined && d.disposalProceeds !== null;
  if (hasDisp !== hasProc) throw validation('disposedDate and disposalProceeds must be both null or both set');
  let disposedDate: string | null = null;
  let disposalProceeds: number | null = null;
  if (hasDisp) {
    if (!isDate(d.disposedDate)) throw validation('disposedDate must be YYYY-MM-DD');
    if (d.disposedDate < d.acquiredDate) throw validation('disposedDate must be ≥ acquiredDate');
    disposedDate = d.disposedDate;
    disposalProceeds = reqInt(d.disposalProceeds, 'disposalProceeds', 0);
  }
  let commitment: number | null = null;
  if (d.kind === 'private_fund') commitment = reqInt(d.commitment, 'commitment', 1);
  else if (d.commitment !== undefined && d.commitment !== null) throw validation('commitment only for private_fund');
  if (entityId !== null && entityId !== cur?.entityId && !getEntity(c.db, c.hid, 'entity', entityId)) throw notFound('entity not found');
  return { name, kind: d.kind, entityId, currency: d.currency, acquiredDate: d.acquiredDate, acquisitionCost, disposedDate, disposalProceeds, commitment };
}

function merge<T extends object>(cur: T, p: Record<string, any>): Record<string, any> {
  const m: Record<string, any> = { ...cur };
  for (const [k, v] of Object.entries(p)) if (k in m) m[k] = v;
  return m;
}

export const assetDef: EntityDef<Asset> = {
  type: 'asset',
  syncable: true,
  mergeFields: ['name', 'kind', 'entityId', 'currency', 'acquiredDate', 'acquisitionCost', 'disposedDate', 'disposalProceeds', 'commitment'],
  immutable: ['kind', 'currency'],
  normalizeCreate(c, d) {
    return normAsset(c, d, null) as Asset;
  },
  normalizeUpdate(c, cur, p) {
    return normAsset(c, merge(cur, p), cur) as Asset;
  },
  checkUnique(c, obj, selfId) {
    const n = obj.name.trim().toLowerCase();
    for (const a of listEntities(c.db, c.hid, 'asset')) {
      if (a.id !== selfId && String(a.name).trim().toLowerCase() === n) throw new ApiError('DUPLICATE_NAME', 'asset name taken');
    }
  },
  checkDelete(c, cur) {
    const ref = q(c.db, `SELECT 1 AS x FROM ent WHERE hid = ? AND type IN ('valuation', 'fundflow') AND k_acc = ? AND deleted = 0 LIMIT 1`).get(c.hid, cur.id);
    if (ref) throw new ApiError('IN_USE', 'asset has valuations or fund flows');
    for (const l of listEntities(c.db, c.hid, 'loan')) if (l.assetId === cur.id) throw new ApiError('IN_USE', 'asset is a loan collateral');
  },
  keys(a) {
    return { k_acc: a.entityId, k_date: a.acquiredDate, k_kind: a.kind };
  },
};

function normValuation(c: ReadCtx, d: Record<string, any>, cur: Valuation | null): Omit<Valuation, 'id' | 'version'> {
  const assetId = reqIdStr(d.assetId, 'assetId');
  if (!isDate(d.date)) throw validation('date must be YYYY-MM-DD');
  const value = reqInt(d.value, 'value', 0);
  const source = optStr(d.source, 'source', 100);
  if (!cur && !getEntity(c.db, c.hid, 'asset', assetId)) throw notFound('asset not found');
  return { assetId, date: d.date, value, source };
}

export const valuationDef: EntityDef<Valuation> = {
  type: 'valuation',
  syncable: true,
  mergeFields: ['assetId', 'date', 'value', 'source'],
  immutable: ['assetId'],
  normalizeCreate(c, d) {
    return normValuation(c, d, null) as Valuation;
  },
  normalizeUpdate(c, cur, p) {
    return normValuation(c, merge(cur, p), cur) as Valuation;
  },
  checkUnique(c, obj) {
    const dup = q(c.db, `SELECT 1 AS x FROM ent WHERE hid = ? AND type = 'valuation' AND k_acc = ? AND k_date = ? AND deleted = 0 AND id <> ? LIMIT 1`).get(
      c.hid,
      obj.assetId,
      obj.date,
      obj.id,
    );
    if (dup) throw new ApiError('DUPLICATE', 'asset already has a valuation on this date');
  },
  keys(v) {
    return { k_acc: v.assetId, k_date: v.date, k_amount: v.value };
  },
};

const FLOW_TYPES = ['call', 'distribution', 'fee'];

function normFlow(c: ReadCtx, d: Record<string, any>, cur: FundFlowRow | null): Omit<FundFlowRow, 'id' | 'version'> {
  const assetId = reqIdStr(d.assetId, 'assetId');
  if (!isDate(d.date)) throw validation('date must be YYYY-MM-DD');
  if (!FLOW_TYPES.includes(d.type)) throw validation('type must be call, distribution or fee');
  const amount = reqInt(d.amount, 'amount', 1);
  if (!cur) {
    const a = getEntity(c.db, c.hid, 'asset', assetId);
    if (!a) throw notFound('asset not found');
    if (a.kind !== 'private_fund') throw validation('fund flows only for private_fund assets');
  }
  return { assetId, date: d.date, type: d.type, amount };
}

export const fundflowDef: EntityDef<FundFlowRow> = {
  type: 'fundflow',
  syncable: true,
  mergeFields: ['assetId', 'date', 'type', 'amount'],
  immutable: ['assetId', 'type'],
  normalizeCreate(c, d) {
    return normFlow(c, d, null) as FundFlowRow;
  },
  normalizeUpdate(c, cur, p) {
    return normFlow(c, merge(cur, p), cur) as FundFlowRow;
  },
  keys(f) {
    return { k_acc: f.assetId, k_date: f.date, k_kind: f.type, k_amount: f.amount };
  },
};

/** Value of an asset on D in asset currency (ASSETS.md §1). */
export function assetValueOn(c: ReadCtx, a: Asset, D: string): number {
  if (D < a.acquiredDate) return 0;
  if (a.disposedDate !== null && D >= a.disposedDate) return 0;
  const r = q(
    c.db,
    `SELECT k_amount AS v FROM ent WHERE hid = ? AND type = 'valuation' AND k_acc = ? AND deleted = 0 AND k_date <= ? AND k_date >= ? ORDER BY k_date DESC LIMIT 1`,
  ).get(c.hid, a.id, D, a.acquiredDate) as { v: number } | undefined;
  return r ? r.v : a.acquisitionCost;
}

function listByAsset(c: ReadCtx, type: string, assetId: string | undefined): any[] {
  let sql = `SELECT data FROM ent WHERE hid = ? AND type = ? AND deleted = 0`;
  const args: string[] = [c.hid, type];
  if (assetId !== undefined) {
    sql += ' AND k_acc = ?';
    args.push(assetId);
  }
  sql += ' ORDER BY k_date, ord';
  return (c.db.prepare(sql).all(...args) as Array<{ data: string }>).map((r) => JSON.parse(r.data));
}

export function initAssets(): void {
  STATUS.DUPLICATE = 409;
  registerEntity(assetDef);
  registerEntity(valuationDef);
  registerEntity(fundflowDef);
  networthHooks.push((c, ends, book) => {
    const assets = listEntities(c.db, c.hid, 'asset') as Asset[];
    return ends.map((d) => {
      let s = 0;
      for (const a of assets) {
        const v = assetValueOn(c, a, d);
        if (v !== 0) s += book.toBase(v, a.currency, d);
      }
      return s;
    });
  });
  backupSections.push({
    name: 'assets',
    order: 3,
    dump: (c) => listEntities(c.db, c.hid, 'asset').map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'asset', items, idMap, ['entityId']),
  });
  backupSections.push({
    name: 'valuations',
    order: 4,
    dump: (c) => listEntities(c.db, c.hid, 'valuation').map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'valuation', items, idMap, ['assetId']),
  });
  backupSections.push({
    name: 'fundflows',
    order: 4,
    dump: (c) => listEntities(c.db, c.hid, 'fundflow').map(stripVersion),
    restore: (c, items, idMap) => restoreItems(c, 'fundflow', items, idMap, ['assetId']),
  });
}

export function registerAssets(r: Router, _app: App): void {
  const H = '/api/households/:hid';
  r.get(`${H}/assets`, (ctx: Ctx) => {
    const c = ctx.rc();
    const list = listEntities(c.db, c.hid, 'asset') as Asset[];
    return list.sort((a, b) => {
      const x = a.name.toLowerCase();
      const y = b.name.toLowerCase();
      return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  });
  bindCrud(r, { type: 'asset', path: `${H}/assets`, list: false });
  r.get(`${H}/valuations`, (ctx: Ctx) => listByAsset(ctx.rc(), 'valuation', ctx.query.assetId));
  bindCrud(r, { type: 'valuation', path: `${H}/valuations`, list: false });
  r.get(`${H}/fundflows`, (ctx: Ctx) => listByAsset(ctx.rc(), 'fundflow', ctx.query.assetId));
  bindCrud(r, { type: 'fundflow', path: `${H}/fundflows`, list: false });

  r.get(`${H}/assets/:id/value`, (ctx: Ctx) => {
    const c = ctx.rc();
    const asOf = asOfParam(c, ctx.query.asOf);
    const a = getEntity(c.db, c.hid, 'asset', ctx.params.id) as Asset | null;
    if (!a) throw notFound('asset not found');
    const value = assetValueOn(c, a, asOf);
    const disposed = a.disposedDate !== null && asOf >= a.disposedDate;
    const held = asOf >= a.acquiredDate && !disposed;
    return {
      assetId: a.id,
      asOf,
      currency: a.currency,
      value,
      held,
      gain: held ? value - a.acquisitionCost : null,
      realized: disposed ? (a.disposalProceeds ?? 0) - a.acquisitionCost : null,
    };
  });

  r.get(`${H}/assets/:id/fund`, (ctx: Ctx) => {
    const c = ctx.rc();
    const asOf = asOfParam(c, ctx.query.asOf);
    const a = getEntity(c.db, c.hid, 'asset', ctx.params.id) as Asset | null;
    if (!a) throw notFound('asset not found');
    if (a.kind !== 'private_fund') throw validation('asset is not a private_fund');
    const flows = listByAsset(c, 'fundflow', a.id) as FundFlowRow[];
    return fundMetrics({ commitment: a.commitment ?? 0, flows, nav: assetValueOn(c, a, asOf), asOf });
  });
}

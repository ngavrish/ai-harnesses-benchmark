/** ASSETS.md — assets, valuations, private fund flows, liabilities in net worth. */
import { route, ok } from '../http.js';
import { fail, invalid, notFound } from '../lib/errors.js';
import { Frac } from '../lib/frac.js';
import { convertMicro, MissingRate } from '../lib/money.js';
import { dateToDays, isInt, isValidDate, optNullStr, reqCurrency, reqDate, reqName, type Obj } from '../lib/validate.js';
import { isClosedDate, today, type Ctx } from '../context.js';
import { defineEntity, listEnt, loadEnt } from '../store.js';
import { getVisible, listVisible } from '../crud.js';
import { restEntity } from '../routes/rest.js';
import { nameKey } from '../entities/account.js';
import { addInUse, addNetworthContribution, checkInUse, runGuards } from '../hooks.js';
import { rateTable } from '../reports.js';
import { loanBalanceAt, loanSchedule } from './loans.js';

const KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];
const FLOW_TYPES = ['call', 'distribution', 'fee'];

const cmpNameId = (a: Obj, b: Obj): number => {
  const x = nameKey(a.name), y = nameKey(b.name);
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};
const byDate = (a: Obj, b: Obj): number => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

function closedGuard(ctx: Ctx, prev: Obj | null, next: Obj | null): void {
  for (const t of [prev, next]) if (t && isClosedDate(ctx, t.date)) fail('PERIOD_CLOSED', 'period is closed');
}

export const assetDef = defineEntity({
  type: 'asset',
  plural: 'assets',
  immutable: ['kind', 'currency'],
  normalize(_ctx, input) {
    const name = reqName(input.name);
    if (!KINDS.includes(input.kind)) invalid(`kind must be one of ${KINDS.join(', ')}`);
    let entityId: string | null = null;
    if (input.entityId !== undefined && input.entityId !== null) {
      if (typeof input.entityId !== 'string') invalid('entityId must be a string or null');
      entityId = input.entityId;
    }
    const currency = reqCurrency(input.currency);
    const acquiredDate = reqDate(input.acquiredDate, 'acquiredDate');
    if (!isInt(input.acquisitionCost) || input.acquisitionCost < 0) invalid('acquisitionCost must be an integer >= 0');
    const disposedDate = input.disposedDate === undefined || input.disposedDate === null ? null : reqDate(input.disposedDate, 'disposedDate');
    const dp = input.disposalProceeds === undefined ? null : input.disposalProceeds;
    if (dp !== null && (!isInt(dp) || dp < 0)) invalid('disposalProceeds must be an integer >= 0');
    if ((disposedDate === null) !== (dp === null)) invalid('disposedDate and disposalProceeds must be set together');
    if (disposedDate !== null && disposedDate < acquiredDate) invalid('disposedDate must be >= acquiredDate');
    const cm = input.commitment === undefined ? null : input.commitment;
    if (input.kind === 'private_fund') {
      if (!isInt(cm) || cm <= 0) invalid('commitment must be an integer > 0');
    } else if (cm !== null) invalid('commitment only for private_fund');
    return { name, kind: input.kind, entityId, currency, acquiredDate, acquisitionCost: input.acquisitionCost, disposedDate, disposalProceeds: dp, commitment: cm };
  },
  refs(ctx, next) {
    if (next.entityId !== null && !loadEnt(ctx.hid, 'entity', next.entityId)) notFound('entity not found');
  },
  guard(ctx, prev, next) {
    runGuards(ctx, 'asset', prev, next);
  },
  conflicts(ctx, prev, next) {
    const key = nameKey(next.name);
    if (prev && nameKey(prev.name) === key) return;
    for (const a of listEnt(ctx.hid, 'asset')) if (a.id !== prev?.id && nameKey(a.name) === key) fail('DUPLICATE_NAME', 'asset name taken');
  },
  canDelete(ctx, prev) {
    if (listEnt(ctx.hid, 'valuation').some((v) => v.assetId === prev.id)) fail('IN_USE', 'asset has valuations');
    if (listEnt(ctx.hid, 'fundflow').some((v) => v.assetId === prev.id)) fail('IN_USE', 'asset has fund flows');
    checkInUse(ctx, 'asset', prev.id, prev);
  },
  sort: cmpNameId,
  remapIds(data, map) {
    return { ...data, entityId: data.entityId ? map(data.entityId) : null };
  },
});

function reqAsset(ctx: Ctx, id: unknown): Obj {
  if (typeof id !== 'string') invalid('assetId must be a string');
  const a = loadEnt(ctx.hid, 'asset', id);
  if (!a) notFound('asset not found');
  return a;
}

export const valuationDef = defineEntity({
  type: 'valuation',
  plural: 'valuations',
  immutable: ['assetId'],
  normalize(_ctx, input) {
    if (typeof input.assetId !== 'string') invalid('assetId must be a string');
    const date = reqDate(input.date);
    if (!isInt(input.value) || input.value < 0) invalid('value must be an integer >= 0');
    const source = optNullStr(input.source, 'source', 100) ?? '';
    return { assetId: input.assetId, date, value: input.value, source };
  },
  refs(ctx, next) {
    reqAsset(ctx, next.assetId);
  },
  guard(ctx, prev, next) {
    closedGuard(ctx, prev, next);
    runGuards(ctx, 'valuation', prev, next);
  },
  conflicts(ctx, prev, next) {
    for (const v of listEnt(ctx.hid, 'valuation')) {
      if (v.id !== prev?.id && v.assetId === next.assetId && v.date === next.date) fail('DUPLICATE', 'valuation for this date exists');
    }
  },
  sort: byDate,
  remapIds(data, map) {
    return { ...data, assetId: map(data.assetId) };
  },
});

export const fundflowDef = defineEntity({
  type: 'fundflow',
  plural: 'fundflows',
  immutable: ['assetId', 'type'],
  normalize(_ctx, input) {
    if (typeof input.assetId !== 'string') invalid('assetId must be a string');
    const date = reqDate(input.date);
    if (!FLOW_TYPES.includes(input.type)) invalid('type must be call, distribution or fee');
    if (!isInt(input.amount) || input.amount <= 0) invalid('amount must be an integer > 0');
    return { assetId: input.assetId, date, type: input.type, amount: input.amount };
  },
  refs(ctx, next) {
    const a = reqAsset(ctx, next.assetId);
    if (a.kind !== 'private_fund') invalid('fund flows only for private_fund assets');
  },
  guard(ctx, prev, next) {
    closedGuard(ctx, prev, next);
    runGuards(ctx, 'fundflow', prev, next);
  },
  sort: byDate,
  remapIds(data, map) {
    return { ...data, assetId: map(data.assetId) };
  },
});

/** §1 value of asset on date D in asset currency */
export function assetValueAt(asset: Obj, date: string, valuations: Obj[]): number {
  if (date < asset.acquiredDate) return 0;
  if (asset.disposedDate !== null && date >= asset.disposedDate) return 0;
  let best: Obj | null = null;
  for (const v of valuations) {
    if (v.assetId !== asset.id || v.date > date || v.date < asset.acquiredDate) continue;
    if (!best || v.date > best.date) best = v;
  }
  return best ? best.value : asset.acquisitionCost;
}

export function assetValue(hid: string, asset: Obj, date: string): number {
  return assetValueAt(asset, date, listEnt(hid, 'valuation').filter((v) => v.assetId === asset.id));
}

/** IRR by bisection on [-0.99, 10] (200 iterations, doubles). flows: days from first date + amount. */
export function irr(flows: { days: number; amount: number }[]): string | null {
  const fl = flows.filter((f) => f.amount !== 0);
  if (fl.length < 2) return null;
  const t0 = Math.min(...fl.map((f) => f.days));
  const f = (r: number): number => fl.reduce((s, x) => s + x.amount / Math.pow(1 + r, (x.days - t0) / 365), 0);
  let lo = -0.99, hi = 10;
  const flo = f(lo), fhi = f(hi);
  if (Math.sign(flo) === Math.sign(fhi)) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  const r = (lo + hi) / 2;
  const v = Math.sign(r) * Math.round(Math.abs(r) * 10000);
  return (v === 0 ? 0 : v / 10000).toFixed(4);
}

function ratio(n: number, d: number): string | null {
  return d === 0 ? null : new Frac(BigInt(n), BigInt(d)).toFixed(4, 'up');
}

function fundReport(ctx: Ctx, asset: Obj, asOf: string): Obj {
  const flows = listEnt(ctx.hid, 'fundflow').filter((x) => x.assetId === asset.id && x.date <= asOf);
  let called = 0, fees = 0, distributed = 0;
  for (const x of flows) {
    if (x.type === 'call') called += x.amount;
    else if (x.type === 'fee') fees += x.amount;
    else distributed += x.amount;
  }
  const paidIn = called + fees;
  const nav = assetValue(ctx.hid, asset, asOf);
  const cfs = flows.map((x) => ({ days: dateToDays(x.date), amount: x.type === 'distribution' ? x.amount : -x.amount }));
  if (nav > 0) cfs.push({ days: dateToDays(asOf), amount: nav });
  return {
    assetId: asset.id,
    asOf,
    currency: asset.currency,
    commitment: asset.commitment,
    called,
    fees,
    paidIn,
    distributed,
    unfunded: Math.max(0, asset.commitment - called),
    nav,
    dpi: ratio(distributed, paidIn),
    rvpi: ratio(nav, paidIn),
    tvpi: ratio(distributed + nav, paidIn),
    irr: cfs.length < 2 ? null : irr(cfs),
  };
}

function asOfParam(ctx: Ctx, q: URLSearchParams): string {
  const v = q.get('asOf');
  if (v === null) return today(ctx);
  if (!isValidDate(v)) invalid('asOf must be a date');
  return v;
}

addInUse('entity', (ctx, id) => listEnt(ctx.hid, 'asset').some((a) => a.entityId === id));

/** §4: assets (converted per asset, rounded) minus loan balances, per date (base currency) */
addNetworthContribution((ctx, dates) => {
  const assets = listEnt(ctx.hid, 'asset');
  const loans = listEnt(ctx.hid, 'loan');
  if (!assets.length && !loans.length) return dates.map(() => 0);
  const vals = listEnt(ctx.hid, 'valuation');
  const rates = rateTable(ctx);
  const miss = new MissingRate();
  const out = dates.map(() => 0);
  dates.forEach((d, i) => {
    for (const a of assets) {
      const v = assetValueAt(a, d, vals);
      if (v === 0) continue;
      const r = rates.get(a.currency, d);
      if (r === null) {
        miss.note(a.currency, d);
        continue;
      }
      out[i] += convertMicro(v, r);
    }
  });
  miss.throwIf();
  for (const l of loans) {
    const s = loanSchedule(l);
    dates.forEach((d, i) => (out[i] -= loanBalanceAt(l, d, s)));
  }
  return out;
});

export function register(): void {
  const H = '/api/households/:hid';
  restEntity('asset', 'assets');
  restEntity('valuation', 'valuations', {
    listFn: (r) => {
      const a = r.query.get('assetId');
      return listVisible(r.ctx, 'valuation').filter((v) => a === null || v.assetId === a);
    },
  });
  restEntity('fundflow', 'fundflows', {
    listFn: (r) => {
      const a = r.query.get('assetId');
      return listVisible(r.ctx, 'fundflow').filter((v) => a === null || v.assetId === a);
    },
  });

  route('GET', `${H}/assets/:id/value`, (r) => {
    const a = getVisible(r.ctx, 'asset', r.params.id);
    const asOf = asOfParam(r.ctx, r.query);
    const held = asOf >= a.acquiredDate && (a.disposedDate === null || asOf < a.disposedDate);
    const disposed = a.disposedDate !== null && asOf >= a.disposedDate;
    const value = assetValue(r.ctx.hid, a, asOf);
    return ok({
      assetId: a.id,
      asOf,
      currency: a.currency,
      value,
      held,
      gain: held ? value - a.acquisitionCost : null,
      realized: disposed ? a.disposalProceeds - a.acquisitionCost : null,
    });
  });

  route('GET', `${H}/assets/:id/fund`, (r) => {
    const a = getVisible(r.ctx, 'asset', r.params.id);
    if (a.kind !== 'private_fund') invalid('asset is not a private fund');
    return ok(fundReport(r.ctx, a, asOfParam(r.ctx, r.query)));
  });
}

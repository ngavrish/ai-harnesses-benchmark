// ASSETS.md — assets, valuations, private fund flows, fund metrics, networth contribution.
import { route } from '../core/http.js';
import { fail, validation } from '../core/errors.js';
import { dateToDays, isDate } from '../core/dates.js';
import { Rat } from '../core/money.js';
import { isCurrency, isInt, nameKey } from '../core/util.js';
import type { Ctx } from '../core/ctx.js';
import { getLive, listLive } from '../store/store.js';
import { defineEntity } from '../domain/registry.js';
import { getVisible } from '../domain/ops.js';
import { assertOpenDate } from '../domain/periods.js';
import { crud } from './crud.js';
import { hctx, todayOf } from './households.js';
import { networthRateExtras } from './hooks.js';

const KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];

function nullableRef(o: any, k: string): string | null {
  const v = o[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || !v) validation(`${k} must be a string id`);
  return v;
}

function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---------------- asset ----------------
defineEntity({
  type: 'asset',
  syncable: true,
  fields: ['name', 'kind', 'entityId', 'currency', 'acquiredDate', 'acquisitionCost', 'disposedDate', 'disposalProceeds', 'commitment'],
  immutable: ['kind', 'currency'],
  normalize(_ctx, o) {
    if (typeof o.name !== 'string') validation('name must be a string');
    const name = o.name.trim();
    if (name.length < 1 || name.length > 50) validation('name must be 1-50 characters');
    if (!KINDS.includes(o.kind)) validation('kind invalid');
    if (!isCurrency(o.currency)) validation('currency must be ISO code');
    if (!isDate(o.acquiredDate)) validation('acquiredDate must be a date');
    if (!isInt(o.acquisitionCost) || o.acquisitionCost < 0) validation('acquisitionCost must be a non-negative integer');
    const disposedDate = o.disposedDate ?? null;
    const disposalProceeds = o.disposalProceeds ?? null;
    if ((disposedDate === null) !== (disposalProceeds === null)) validation('disposedDate and disposalProceeds must be set together');
    if (disposedDate !== null) {
      if (!isDate(disposedDate) || disposedDate < o.acquiredDate) validation('disposedDate invalid');
      if (!isInt(disposalProceeds) || disposalProceeds < 0) validation('disposalProceeds must be a non-negative integer');
    }
    const commitment = o.commitment ?? null;
    if (o.kind === 'private_fund') {
      if (!isInt(commitment) || commitment <= 0) validation('commitment must be a positive integer');
    } else if (commitment !== null) validation('commitment only for private_fund');
    return {
      name,
      kind: o.kind,
      entityId: nullableRef(o, 'entityId'),
      currency: o.currency,
      acquiredDate: o.acquiredDate,
      acquisitionCost: o.acquisitionCost,
      disposedDate,
      disposalProceeds,
      commitment,
    };
  },
  validate(ctx, a, _before, id) {
    if (a.entityId && !getLive(ctx.hid, 'entity', a.entityId)) fail('NOT_FOUND', 'entity not found');
    const key = nameKey(a.name);
    for (const x of listLive(ctx.hid, 'asset')) if (x.id !== id && nameKey(x.name) === key) fail('DUPLICATE_NAME', 'asset name taken');
  },
  checkDelete(ctx, a) {
    const used =
      listLive(ctx.hid, 'valuation').some((v) => v.assetId === a.id) ||
      listLive(ctx.hid, 'fundflow').some((f) => f.assetId === a.id) ||
      listLive(ctx.hid, 'loan').some((l) => l.assetId === a.id);
    if (used) fail('IN_USE', 'asset is in use');
  },
});

route('GET', '/api/households/:hid/assets', (req) => {
  const ctx = hctx(req);
  return [...listLive(ctx.hid, 'asset')].sort((a, b) => cmpStr(a.name.toLowerCase(), b.name.toLowerCase()) || cmpStr(a.id, b.id));
});
crud('/api/households/:hid/assets', 'asset');

// ---------------- valuation ----------------
defineEntity({
  type: 'valuation',
  syncable: true,
  fields: ['assetId', 'date', 'value', 'source'],
  immutable: ['assetId'],
  normalize(_ctx, o) {
    if (typeof o.assetId !== 'string' || !o.assetId) validation('assetId required');
    if (!isDate(o.date)) validation('date must be a date');
    if (!isInt(o.value) || o.value < 0) validation('value must be a non-negative integer');
    const source = o.source ?? '';
    if (typeof source !== 'string' || source.length > 100) validation('source must be a string up to 100');
    return { assetId: o.assetId, date: o.date, value: o.value, source };
  },
  validate(ctx, v, before, id) {
    if (!getLive(ctx.hid, 'asset', v.assetId)) fail('NOT_FOUND', 'asset not found');
    assertOpenDate(ctx, v.date, before?.date);
    for (const x of listLive(ctx.hid, 'valuation')) if (x.id !== id && x.assetId === v.assetId && x.date === v.date) fail('DUPLICATE', 'valuation for this date exists');
  },
  checkDelete(ctx, v) {
    assertOpenDate(ctx, v.date);
  },
});

route('GET', '/api/households/:hid/valuations', (req) => {
  const ctx = hctx(req);
  const assetId = req.query.get('assetId');
  const list = listLive(ctx.hid, 'valuation').filter((v) => assetId === null || v.assetId === assetId);
  return [...list].sort((a, b) => cmpStr(a.date, b.date));
});
crud('/api/households/:hid/valuations', 'valuation');

// ---------------- fund flows ----------------
defineEntity({
  type: 'fundflow',
  syncable: true,
  fields: ['assetId', 'date', 'type', 'amount'],
  immutable: ['assetId', 'type'],
  normalize(_ctx, o) {
    if (typeof o.assetId !== 'string' || !o.assetId) validation('assetId required');
    if (!isDate(o.date)) validation('date must be a date');
    if (!['call', 'distribution', 'fee'].includes(o.type)) validation('type must be call, distribution or fee');
    if (!isInt(o.amount) || o.amount <= 0) validation('amount must be a positive integer');
    return { assetId: o.assetId, date: o.date, type: o.type, amount: o.amount };
  },
  validate(ctx, f, before) {
    const a = getLive(ctx.hid, 'asset', f.assetId);
    if (!a) fail('NOT_FOUND', 'asset not found');
    if (a.kind !== 'private_fund') validation('fund flows only for private_fund assets');
    assertOpenDate(ctx, f.date, before?.date);
  },
  checkDelete(ctx, f) {
    assertOpenDate(ctx, f.date);
  },
});

route('GET', '/api/households/:hid/fundflows', (req) => {
  const ctx = hctx(req);
  const assetId = req.query.get('assetId');
  const list = listLive(ctx.hid, 'fundflow').filter((f) => assetId === null || f.assetId === assetId);
  return [...list].sort((a, b) => cmpStr(a.date, b.date));
});
crud('/api/households/:hid/fundflows', 'fundflow');

// ---------------- value ----------------
/** value of asset on date D in asset currency (ASSETS.md §1) */
export function assetValueOn(asset: any, valuations: any[], d: string): number {
  if (d < asset.acquiredDate || (asset.disposedDate && d >= asset.disposedDate)) return 0;
  let best: any = null;
  for (const v of valuations) {
    if (v.assetId !== asset.id || v.date > d || v.date < asset.acquiredDate) continue;
    if (!best || v.date > best.date) best = v;
  }
  return best ? best.value : asset.acquisitionCost;
}

function asOfParam(ctx: Ctx, req: any): string {
  const q = req.query.get('asOf');
  if (q !== null && !isDate(q)) validation('asOf must be a date');
  return q ?? todayOf(ctx);
}

route('GET', '/api/households/:hid/assets/:id/value', (req) => {
  const ctx = hctx(req);
  const asOf = asOfParam(ctx, req);
  const a = getVisible(ctx, 'asset', req.params.id);
  const value = assetValueOn(a, listLive(ctx.hid, 'valuation'), asOf);
  const disposed = !!a.disposedDate && asOf >= a.disposedDate;
  const held = asOf >= a.acquiredDate && !disposed;
  return {
    assetId: a.id,
    asOf,
    currency: a.currency,
    value,
    held,
    gain: held ? value - a.acquisitionCost : null,
    realized: disposed ? a.disposalProceeds - a.acquisitionCost : null,
  };
});

// ---------------- IRR (shared with performance) ----------------
/** annual IRR by bisection on [−0.99, 10], 200 iterations (ASSETS.md §2). flows: [date, amount]; zero amounts dropped */
export function irr(flows: Array<[string, number]>): string | null {
  const fl = flows.filter(([, a]) => a !== 0);
  if (fl.length < 2) return null;
  const t0 = Math.min(...fl.map(([d]) => dateToDays(d)));
  const pts = fl.map(([d, a]) => [dateToDays(d) - t0, a] as const);
  const f = (r: number) => {
    let s = 0;
    for (const [t, a] of pts) s += a / Math.pow(1 + r, t / 365);
    return s;
  };
  let lo = -0.99;
  let hi = 10;
  const flo = f(lo);
  const fhi = f(hi);
  if (Math.sign(flo) === Math.sign(fhi)) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm > 0) lo = mid; // the sum decreases in r
    else hi = mid;
  }
  return fmt4((lo + hi) / 2);
}

function fmt4(x: number): string {
  const s = x.toFixed(4);
  return s === '-0.0000' ? '0.0000' : s;
}

function ratio(n: number, d: number): string | null {
  if (d === 0) return null;
  return new Rat(BigInt(n), BigInt(d)).toFixed(4, 'up');
}

route('GET', '/api/households/:hid/assets/:id/fund', (req) => {
  const ctx = hctx(req);
  const asOf = asOfParam(ctx, req);
  const a = getVisible(ctx, 'asset', req.params.id);
  if (a.kind !== 'private_fund') validation('asset is not a private fund');
  const flows = listLive(ctx.hid, 'fundflow')
    .filter((f) => f.assetId === a.id && f.date <= asOf)
    .sort((x, y) => cmpStr(x.date, y.date));
  let called = 0, fees = 0, distributed = 0;
  for (const f of flows) {
    if (f.type === 'call') called += f.amount;
    else if (f.type === 'fee') fees += f.amount;
    else distributed += f.amount;
  }
  const paidIn = called + fees;
  const nav = assetValueOn(a, listLive(ctx.hid, 'valuation'), asOf);
  const cfs: Array<[string, number]> = flows.map((f) => [f.date, f.type === 'distribution' ? f.amount : -f.amount]);
  if (nav > 0) cfs.push([asOf, nav]);
  return {
    assetId: a.id,
    asOf,
    currency: a.currency,
    commitment: a.commitment,
    called,
    fees,
    paidIn,
    distributed,
    unfunded: Math.max(0, a.commitment - called),
    nav,
    dpi: ratio(distributed, paidIn),
    rvpi: ratio(nav, paidIn),
    tvpi: ratio(distributed + nav, paidIn),
    irr: irr(cfs),
  };
});

// ---------------- networth ----------------
networthRateExtras.push((ctx, dates, rate, missing) => {
  const out = new Map<string, number>();
  const assets = listLive(ctx.hid, 'asset');
  if (!assets.length) return out;
  const vals = listLive(ctx.hid, 'valuation');
  for (const d of dates) {
    let v = 0;
    for (const a of assets) {
      const x = assetValueOn(a, vals, d);
      if (x === 0) continue;
      const r = rate(a.currency, d);
      if (r === null) {
        missing.add(a.currency, d);
        continue;
      }
      v += Number(new Rat(BigInt(x) * BigInt(r), 1_000_000n).roundHalfAway());
    }
    if (v) out.set(d, v);
  }
  return out;
});

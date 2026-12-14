import { Ctx, defineKind, getEnt, listEnt, mustEnt, today } from './core.js';
import { route, H, hctx } from './http.js';
import { fail, v, isObj, isStr, isInt, isDate, reqStr, reqDate, reqInt, Q, addDays, dateToDays, irr, ApiError } from './util.js';
import { RateBook, balanceOf, uniqueName, guardClosedDate, CUR_RE } from './ledger.js';
import { restCrud } from './api.js';
import { holdings, priceMissing } from './invest.js';
import { loanBalanceAt } from './loans.js';
import { networthHooks } from './reports.js';

const PCT_RE = /^\d{1,3}(\.\d{1,4})?$/;
const normPct = (s: string): string => {
  const [i, f = ''] = s.split('.');
  const fr = f.replace(/0+$/, '');
  return String(Number(i)) + (fr ? '.' + fr : '');
};
const pctQ = (s: string): Q => Q.dec(s);

// ---------------- entities ----------------
const ENTITY_TYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];
function inUseBy(ctx: Ctx, id: string, kinds: string[]): boolean {
  return !!ctx.db.get(`SELECT 1 FROM ent WHERE hid=? AND deleted=0 AND kind IN (${kinds.map(() => '?').join(',')}) AND instr(data, ?)>0 LIMIT 1`, ctx.hh.id, ...kinds, id);
}
function checkResidence(x: unknown): string | null {
  if (x !== null && (!isStr(x) || !/^[A-Z]{2}$/.test(x))) v('residence must be an ISO 3166-1 alpha-2 code or null');
  return x as string | null;
}
defineKind({
  name: 'entity',
  plural: 'entities',
  fields: ['name', 'type', 'taxId', 'residence'],
  create(ctx, inp) {
    if (!isObj(inp)) v('body must be an object');
    const name = reqStr(inp, 'name', 1, 50);
    if (!ENTITY_TYPES.includes(inp.type)) v('type invalid');
    const taxId = inp.taxId ?? null;
    if (taxId !== null && (!isStr(taxId) || taxId.length > 30)) v('taxId invalid');
    const residence = checkResidence(inp.residence ?? null);
    uniqueName(ctx, 'entity', name, null);
    return { name, type: inp.type, taxId, residence };
  },
  update(ctx, cur, p) {
    if ('type' in p && p.type !== cur.type) v('type cannot be changed');
    const name = 'name' in p ? reqStr(p, 'name', 1, 50) : cur.name;
    const taxId = 'taxId' in p ? p.taxId : cur.taxId;
    if (taxId !== null && (!isStr(taxId) || taxId.length > 30)) v('taxId invalid');
    const residence = 'residence' in p ? checkResidence(p.residence) : cur.residence ?? null;
    if (name !== cur.name) uniqueName(ctx, 'entity', name, cur.id);
    return { ...cur, name, taxId, residence };
  },
  out: (_ctx, d) => (d && !('residence' in d) ? { ...d, residence: null } : d),
  remove(ctx, cur) {
    // Books (with their entries, fixed assets, dividends and leases) and partner/recipient references keep the entity alive too.
    const referenced = (sql: string) => ctx.db.get(sql, ctx.hh.id, cur.id);
    if (inUseBy(ctx, cur.id, ['account', 'asset', 'ownership', 'loan', 'event', 'bill'])
      || referenced('SELECT 1 FROM docs WHERE hid=? AND deleted=0 AND instr(data, ?)>0')
      || referenced('SELECT 1 FROM books WHERE hid=? AND entity_id=?')
      || referenced('SELECT 1 FROM entries WHERE hid=? AND instr(data, ?)>0')
      || referenced('SELECT 1 FROM dividends WHERE hid=? AND instr(data, ?)>0'))
      fail('IN_USE', 'entity is in use');
  },
});
restCrud('entity', '/entities');

// ---------------- ownerships ----------------
function checkOwnershipGraph(list: any[]): void {
  const dates = new Set<string>();
  for (const o of list) {
    dates.add(o.from);
    if (o.to) dates.add(addDays(o.to, 1));
  }
  let exceeds = false;
  for (const d of dates) {
    const act = list.filter((o) => o.from <= d && (!o.to || d <= o.to));
    const adj = new Map<string, string[]>();
    const sums = new Map<string, Q>();
    for (const o of act) {
      adj.set(o.ownerId, [...(adj.get(o.ownerId) ?? []), o.ownedId]);
      sums.set(o.ownedId, (sums.get(o.ownedId) ?? new Q(0)).add(pctQ(o.percent)));
    }
    const state = new Map<string, number>();
    const dfs = (n: string): boolean => {
      state.set(n, 1);
      for (const m of adj.get(n) ?? []) {
        const s = state.get(m);
        if (s === 1 || (!s && dfs(m))) return true;
      }
      state.set(n, 2);
      return false;
    };
    for (const n of adj.keys()) if (!state.get(n) && dfs(n)) fail('OWNERSHIP_CYCLE', 'ownership cycle');
    for (const s of sums.values()) if (s.cmp(100) > 0) exceeds = true;
  }
  if (exceeds) fail('OWNERSHIP_EXCEEDS', 'ownership exceeds 100%');
}
function validOwnership(ctx: Ctx, d: any): any {
  if (!isObj(d)) v('body must be an object');
  if (!isStr(d.ownerId) || !isStr(d.ownedId)) v('ownerId and ownedId required');
  if (d.ownerId === d.ownedId) v('ownerId must differ from ownedId');
  if (!isStr(d.percent) || !PCT_RE.test(d.percent) || pctQ(d.percent).cmp(0) <= 0 || pctQ(d.percent).cmp(100) > 0) v('percent invalid');
  const from = reqDate(d, 'from');
  const to = d.to ?? null;
  if (to !== null && (!isDate(to) || to < from)) v('to invalid');
  mustEnt(ctx, 'entity', d.ownerId);
  const owned = mustEnt(ctx, 'entity', d.ownedId);
  if (owned.type === 'individual') v('individual cannot be owned');
  return { ownerId: d.ownerId, ownedId: d.ownedId, percent: normPct(d.percent), from, to };
}
defineKind({
  name: 'ownership',
  plural: 'ownerships',
  fields: ['ownerId', 'ownedId', 'percent', 'from', 'to'],
  create: (ctx, inp) => validOwnership(ctx, inp),
  update: (ctx, cur, p) => ({ ...cur, ...validOwnership(ctx, { ...cur, ...p }) }),
  guard(ctx, before, after) {
    if (!after) return;
    const list = listEnt(ctx, 'ownership', true).filter((o) => o.id !== (before ?? after).id && o.id !== after.id);
    checkOwnershipGraph([...list, after]);
  },
});
restCrud('ownership', '/ownerships', {
  list: (ctx) => listEnt(ctx, 'ownership').sort((a, b) => (a.ownedId < b.ownedId ? -1 : a.ownedId > b.ownedId ? 1 : a.from < b.from ? -1 : a.from > b.from ? 1 : 0)),
});

const activeOwnerships = (ctx: Ctx, d: string) => listEnt(ctx, 'ownership', true).filter((o) => o.from <= d && (!o.to || d <= o.to));
const asOfParam = (ctx: Ctx, x: string | undefined): string => {
  const d = x ?? today(ctx);
  if (!isDate(d)) v('asOf invalid');
  return d;
};

route('GET', H + '/structure', (r) => {
  const ctx = hctx(r);
  const d = asOfParam(ctx, r.query.asOf);
  const act = activeOwnerships(ctx, d);
  const ents = listEnt(ctx, 'entity').sort((a, b) => {
    const x = a.name.toLowerCase(), y = b.name.toLowerCase();
    return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1;
  });
  return {
    asOf: d,
    entities: ents.map((e) => ({
      id: e.id, name: e.name, type: e.type,
      owners: act.filter((o) => o.ownedId === e.id).sort((a, b) => (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0)).map((o) => ({ ownerId: o.ownerId, percent: o.percent })),
    })),
  };
});

// ---------------- assets ----------------
const ASSET_KINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];
function validAsset(ctx: Ctx, d: any, cur?: any): any {
  if (!isObj(d)) v('body must be an object');
  const name = reqStr(d, 'name', 1, 50);
  if (!ASSET_KINDS.includes(d.kind)) v('kind invalid');
  if (!isStr(d.currency) || !CUR_RE.test(d.currency)) v('currency invalid');
  const acquiredDate = reqDate(d, 'acquiredDate');
  const acquisitionCost = reqInt(d, 'acquisitionCost', 0);
  const disposedDate = d.disposedDate ?? null;
  const disposalProceeds = d.disposalProceeds ?? null;
  if ((disposedDate === null) !== (disposalProceeds === null)) v('disposedDate and disposalProceeds go together');
  if (disposedDate !== null && (!isDate(disposedDate) || disposedDate < acquiredDate)) v('disposedDate invalid');
  if (disposalProceeds !== null && (!isInt(disposalProceeds) || disposalProceeds < 0)) v('disposalProceeds invalid');
  const commitment = d.commitment ?? null;
  if (d.kind === 'private_fund') {
    if (!isInt(commitment) || commitment <= 0) v('commitment required for private_fund');
  } else if (commitment !== null) v('commitment only for private_fund');
  let entityId = d.entityId ?? null;
  if (entityId !== null) entityId = mustEnt(ctx, 'entity', entityId).id;
  uniqueName(ctx, 'asset', name, cur?.id ?? null);
  return { name, kind: d.kind, entityId, currency: d.currency, acquiredDate, acquisitionCost, disposedDate, disposalProceeds, commitment };
}
defineKind({
  name: 'asset',
  plural: 'assets',
  fields: ['name', 'kind', 'entityId', 'currency', 'acquiredDate', 'acquisitionCost', 'disposedDate', 'disposalProceeds', 'commitment'],
  create: (ctx, inp) => validAsset(ctx, inp),
  update(ctx, cur, p) {
    if ('kind' in p && p.kind !== cur.kind) v('kind cannot be changed');
    if ('currency' in p && p.currency !== cur.currency) v('currency cannot be changed');
    return { ...cur, ...validAsset(ctx, { ...cur, ...p }, cur) };
  },
  remove(ctx, cur) {
    if (inUseBy(ctx, cur.id, ['valuation', 'fundflow', 'loan'])) fail('IN_USE', 'asset is in use');
  },
});
const byName = (a: any, b: any) => {
  const x = a.name.toLowerCase(), y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1;
};
restCrud('asset', '/assets', { list: (ctx) => listEnt(ctx, 'asset').sort(byName) });

defineKind({
  name: 'valuation',
  plural: 'valuations',
  fields: ['assetId', 'date', 'value', 'source'],
  create(ctx, inp) {
    if (!isObj(inp)) v('body must be an object');
    if (!isStr(inp.assetId)) v('assetId required');
    const date = reqDate(inp, 'date');
    const value = reqInt(inp, 'value', 0);
    const source = inp.source ?? '';
    if (!isStr(source) || source.length > 100) v('source invalid');
    mustEnt(ctx, 'asset', inp.assetId);
    if (listEnt(ctx, 'valuation', true).some((x) => x.assetId === inp.assetId && x.date === date)) fail('DUPLICATE', 'valuation already exists for this date');
    return { assetId: inp.assetId, date, value, source };
  },
  update(ctx, cur, p) {
    if ('assetId' in p && p.assetId !== cur.assetId) v('assetId cannot be changed');
    const date = 'date' in p ? reqDate(p, 'date') : cur.date;
    const value = 'value' in p ? reqInt(p, 'value', 0) : cur.value;
    const source = 'source' in p ? p.source ?? '' : cur.source;
    if (!isStr(source) || source.length > 100) v('source invalid');
    if (date !== cur.date && listEnt(ctx, 'valuation', true).some((x) => x.assetId === cur.assetId && x.date === date)) fail('DUPLICATE', 'valuation already exists for this date');
    return { ...cur, date, value, source };
  },
  guard(ctx, before, after) {
    guardClosedDate(ctx, before?.date, after?.date);
  },
});
restCrud('valuation', '/valuations', {
  noGetOne: false,
  list: (ctx, r) => listEnt(ctx, 'valuation').filter((x) => !r.query.assetId || x.assetId === r.query.assetId).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
});

defineKind({
  name: 'fundflow',
  plural: 'fundflows',
  fields: ['assetId', 'date', 'type', 'amount'],
  create(ctx, inp) {
    if (!isObj(inp)) v('body must be an object');
    if (!isStr(inp.assetId)) v('assetId required');
    const date = reqDate(inp, 'date');
    if (!['call', 'distribution', 'fee'].includes(inp.type)) v('type invalid');
    const amount = reqInt(inp, 'amount', 1);
    const a = mustEnt(ctx, 'asset', inp.assetId);
    if (a.kind !== 'private_fund') v('asset is not a private fund');
    return { assetId: inp.assetId, date, type: inp.type, amount };
  },
  update(_ctx, cur, p) {
    for (const f of ['assetId', 'type']) if (f in p && p[f] !== cur[f]) v(`${f} cannot be changed`);
    const date = 'date' in p ? reqDate(p, 'date') : cur.date;
    const amount = 'amount' in p ? reqInt(p, 'amount', 1) : cur.amount;
    return { ...cur, date, amount };
  },
  guard(ctx, before, after) {
    guardClosedDate(ctx, before?.date, after?.date);
  },
});
restCrud('fundflow', '/fundflows', {
  list: (ctx, r) => listEnt(ctx, 'fundflow').filter((x) => !r.query.assetId || x.assetId === r.query.assetId).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
});

export function assetValue(ctx: Ctx, a: any, d: string): number {
  if (d < a.acquiredDate || (a.disposedDate && d >= a.disposedDate)) return 0;
  const vals = listEnt(ctx, 'valuation', true).filter((x) => x.assetId === a.id && x.date <= d && x.date >= a.acquiredDate).sort((x, y) => (x.date < y.date ? -1 : 1));
  return vals.length ? vals[vals.length - 1].value : a.acquisitionCost;
}
route('GET', H + '/assets/:id/value', (r) => {
  const ctx = hctx(r);
  const a = mustEnt(ctx, 'asset', r.params.id);
  const d = asOfParam(ctx, r.query.asOf);
  const value = assetValue(ctx, a, d);
  const disposed = !!a.disposedDate && d >= a.disposedDate;
  const held = d >= a.acquiredDate && !disposed;
  return { assetId: a.id, asOf: d, currency: a.currency, value, held, gain: held ? value - a.acquisitionCost : null, realized: disposed ? a.disposalProceeds - a.acquisitionCost : null };
});
route('GET', H + '/assets/:id/fund', (r) => {
  const ctx = hctx(r);
  const a = mustEnt(ctx, 'asset', r.params.id);
  if (a.kind !== 'private_fund') v('asset is not a private fund');
  const d = asOfParam(ctx, r.query.asOf);
  const flows = listEnt(ctx, 'fundflow', true).filter((f) => f.assetId === a.id && f.date <= d);
  const sum = (t: string) => flows.filter((f) => f.type === t).reduce((s, f) => s + f.amount, 0);
  const called = sum('call'), fees = sum('fee'), distributed = sum('distribution');
  const paidIn = called + fees;
  const nav = assetValue(ctx, a, d);
  const ratio = (n: number) => (paidIn === 0 ? null : new Q(n, paidIn).toFixed(4, 'up'));
  const cf = flows.map((f) => ({ t: dateToDays(f.date), a: f.type === 'distribution' ? f.amount : -f.amount }));
  if (nav > 0) cf.push({ t: dateToDays(d), a: nav });
  return {
    assetId: a.id, asOf: d, commitment: a.commitment, called, fees, paidIn, distributed, unfunded: Math.max(0, a.commitment - called), nav,
    dpi: ratio(distributed), rvpi: ratio(nav), tvpi: ratio(distributed + nav), irr: cf.length < 2 ? null : irr(cf),
  };
});

// ---------------- net worth contributions ----------------
networthHooks.globalExtra = (ctx, d, rb) => {
  let x = 0;
  for (const a of listEnt(ctx, 'asset', true)) {
    const val = assetValue(ctx, a, d);
    if (val) x += rb.conv(val, a.currency, d);
  }
  for (const l of listEnt(ctx, 'loan', true)) x -= loanBalanceAt(l, d);
  return x;
};

// ---------------- entity look-through ----------------
function exactConv(rb: RateBook, amount: number, cur: string, d: string): Q {
  if (amount === 0) return new Q(0);
  const r = rb.at(cur, d);
  return r === null ? new Q(0) : new Q(BigInt(amount) * r, 1000000n);
}
export function directValue(ctx: Ctx, e: string, d: string, rb: RateBook, missing: { symbol: string; date: string }[]): Q {
  const all: Ctx = { ...ctx, accounts: null };
  let x = new Q(0);
  for (const a of listEnt(all, 'account').filter((a) => a.entityId === e)) {
    const h = holdings(all, a.id, d, missing);
    const mv = h.positions.reduce((s, p) => s + (p.marketValue ?? 0), 0);
    x = x.add(exactConv(rb, balanceOf(all, a, d) + mv, a.currency, d));
  }
  for (const a of listEnt(all, 'asset').filter((a) => a.entityId === e)) x = x.add(exactConv(rb, assetValue(all, a, d), a.currency, d));
  for (const l of listEnt(all, 'loan').filter((l) => l.entityId === e)) x = x.sub(loanBalanceAt(l, d));
  return x;
}

route('GET', H + '/entities/:id/networth', (r) => {
  const ctx = hctx(r);
  const e = mustEnt(ctx, 'entity', r.params.id);
  const d = asOfParam(ctx, r.query.asOf);
  const act = activeOwnerships(ctx, d);
  const rb = new RateBook(ctx);
  const missing: { symbol: string; date: string }[] = [];
  const direct = new Map<string, Q>();
  const dv = (id: string) => {
    let x = direct.get(id);
    if (!x) direct.set(id, (x = directValue(ctx, id, d, rb, missing)));
    return x;
  };
  const eff = new Map<string, Q>(); // fraction
  const walk = (id: string, frac: Q, depth: number) => {
    if (depth > 100) return;
    for (const o of act.filter((x) => x.ownerId === id)) {
      const f = frac.mul(pctQ(o.percent)).div(100);
      eff.set(o.ownedId, (eff.get(o.ownedId) ?? new Q(0)).add(f));
      walk(o.ownedId, f, depth + 1);
    }
  };
  walk(e.id, new Q(1), 0);
  let total = dv(e.id);
  const hold = [...eff.keys()].sort().map((id) => {
    const f = eff.get(id)!;
    const val = f.mul(dv(id));
    total = total.add(val);
    return { entityId: id, effectivePercent: f.mul(100).toFixed(6), value: val };
  });
  priceMissing(missing);
  rb.check();
  return {
    entityId: e.id, asOf: d, direct: Number(dv(e.id).round()), total: Number(total.round()),
    holdings: hold.map((h) => ({ entityId: h.entityId, effectivePercent: h.effectivePercent, value: Number(h.value.round()) })),
  };
});

export { getEnt, ApiError, activeOwnerships, pctQ };

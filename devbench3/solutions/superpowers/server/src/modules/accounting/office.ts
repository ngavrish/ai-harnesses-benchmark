/** CHANGE.md §3–5 — fixed assets and depreciation postings; dividends live in dividends.ts and are registered here. */
import crypto from 'node:crypto';
import { hidTables, q, schemaHooks } from '../../db.js';
import { ApiError, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, type Router } from '../../http/router.js';
import type { ReadCtx, WriteCtx } from '../../core/registry.js';
import { isObj, requireObj } from '../../core/validate.js';
import { isDate } from '../../core/dates.js';
import { isLeaf, isUnder, type Entry, type Framework } from '../../lib/accounting.js';
import { depreciationSchedule, type Period } from '../../lib/depreciation.js';
import { backupSections } from '../lifecycle/backup.js';
import { addFoStatuses, CONTROL_RE, cpLen, lib } from './common.js';
import { entriesOf, fullChart, makeEntry, requireBooks, type Books } from './index.js';
import { initDividends, registerDividends } from './dividends.js';
import { registerFx, registerFxRevaluation } from './fx.js';
import { initLeases, registerLeases } from './leases.js';
import type { ServerModule } from '../index.js';

// ---------------------------------------------------------------- fixed assets

interface FixedAsset {
  id: string;
  entityId: string;
  name: string;
  account: string;
  cost: number;
  inServiceDate: string;
  usefulLifeMonths: number;
  /** period → entry id (null = posted with zero amount, no entry). */
  posted: Record<string, string | null>;
}

const assetView = (a: FixedAsset) => ({
  id: a.id,
  entityId: a.entityId,
  name: a.name,
  account: a.account,
  cost: a.cost,
  inServiceDate: a.inServiceDate,
  usefulLifeMonths: a.usefulLifeMonths,
});

function assetsOf(c: ReadCtx, entityId: string): Array<{ ord: number; a: FixedAsset }> {
  return (q(c.db, 'SELECT ord, data FROM fo_fixed_assets WHERE hid = ? AND entity_id = ? ORDER BY ord').all(c.hid, entityId) as Array<{ ord: number; data: string }>).map(
    (r) => ({ ord: r.ord, a: JSON.parse(r.data) as FixedAsset }),
  );
}

function insertAsset(c: WriteCtx, a: FixedAsset): void {
  q(c.db, 'INSERT INTO fo_fixed_assets(hid, entity_id, id, data) VALUES (?,?,?,?)').run(c.hid, a.entityId, a.id, JSON.stringify(a));
}

function updateAsset(c: WriteCtx, a: FixedAsset): void {
  q(c.db, 'UPDATE fo_fixed_assets SET data = ? WHERE hid = ? AND id = ?').run(JSON.stringify(a), c.hid, a.id);
}

const okName = (v: unknown): v is string => typeof v === 'string' && cpLen(v) >= 1 && cpLen(v) <= 100 && !CONTROL_RE.test(v) && !v.includes('|');

const assetRoot = (fw: Framework): string => (fw === 'ru' ? '01' : '213');

/** Validates `POST …/fixed-assets` body against the entity's books. */
function validateAsset(body: Record<string, any>, fw: Framework, chartCodes: string[]): Omit<FixedAsset, 'id' | 'entityId' | 'posted'> {
  const { name, account, cost, inServiceDate, usefulLifeMonths } = body;
  if (!okName(name)) throw validation('name must be 1–100 characters without "|" or control characters', { field: 'name' });
  if (typeof account !== 'string' || !chartCodes.includes(account) || !isUnder(fw, account, assetRoot(fw)) || !isLeaf(fw, account, chartCodes)) {
    throw validation(`account must be a leaf account under ${assetRoot(fw)}`, { field: 'account' });
  }
  if (typeof cost !== 'number' || !Number.isSafeInteger(cost) || cost <= 0) throw validation('cost must be an integer > 0', { field: 'cost' });
  if (typeof usefulLifeMonths !== 'number' || !Number.isInteger(usefulLifeMonths) || usefulLifeMonths < 1 || usefulLifeMonths > 1200) {
    throw validation('usefulLifeMonths must be an integer 1–1200', { field: 'usefulLifeMonths' });
  }
  if (!isDate(inServiceDate)) throw validation('inServiceDate must be YYYY-MM-DD', { field: 'inServiceDate' });
  return { name, account, cost, inServiceDate, usefulLifeMonths };
}

const scheduleOf = (fw: Framework, a: FixedAsset): Period[] => lib(() => depreciationSchedule(fw, a.cost, a.inServiceDate, a.usefulLifeMonths));

// ---------------------------------------------------------------- depreciation

const DEP_ACCOUNTS: Record<Framework, { debit: string; credit: string; word: string }> = {
  ru: { debit: '91.02', credit: '02', word: 'Амортизация' },
  fr: { debit: '6811', credit: '2813', word: 'Dotation' },
};

function postDepreciation(c: WriteCtx, b: Books, through: string): Entry[] {
  const fw = b.framework;
  const cands: Array<{ ord: number; a: FixedAsset; p: Period }> = [];
  const assets = assetsOf(c, b.entityId);
  for (const { ord, a } of assets) {
    for (const p of scheduleOf(fw, a)) if (p.date <= through && !(p.period in a.posted)) cands.push({ ord, a, p });
  }
  cands.sort((x, y) => (x.p.date < y.p.date ? -1 : x.p.date > y.p.date ? 1 : x.ord - y.ord));
  for (const { p } of cands) {
    if (b.closedYears.includes(Number(p.date.slice(0, 4)))) throw new ApiError('YEAR_CLOSED', 'year is closed');
  }
  const acc = DEP_ACCOUNTS[fw];
  if (cands.some((x) => x.p.amount > 0)) {
    const codes = fullChart(c, b).map((x) => x.code);
    for (const code of [acc.debit, acc.credit]) {
      if (!isLeaf(fw, code, codes)) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${code} is not a leaf`, { account: code });
    }
  }
  const existing = entriesOf(c, b.entityId);
  const out: Entry[] = [];
  for (const { a, p } of cands) {
    let entryId: string | null = null;
    if (p.amount > 0) {
      const label = `${acc.word} ${a.name} ${p.period}`;
      const e = makeEntry(
        c,
        b.entityId,
        {
          date: p.date,
          journal: 'OD',
          label,
          pieceRef: `AM${p.period.replace('-', '')}`,
          lines: [
            { account: acc.debit, debit: p.amount, credit: 0, label, partnerId: null },
            { account: acc.credit, debit: 0, credit: p.amount, label, partnerId: null },
          ],
        },
        existing,
        null,
      );
      out.push(e);
      entryId = e.id;
    }
    a.posted[p.period] = entryId;
  }
  const touched = new Set(cands.map((x) => x.a));
  for (const a of touched) updateAsset(c, a);
  return out;
}

// ---------------------------------------------------------------- module

export const officeModule: ServerModule = {
  name: 'office',
  init() {
    addFoStatuses();
    schemaHooks.push(
      `CREATE TABLE IF NOT EXISTS fo_fixed_assets(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, entity_id TEXT NOT NULL,
        id TEXT NOT NULL UNIQUE, data TEXT NOT NULL)`,
      'CREATE INDEX IF NOT EXISTS fo_fixed_assets_ent ON fo_fixed_assets(hid, entity_id, ord)',
    );
    hidTables.push('fo_fixed_assets');
    initDividends();
    initLeases();
    backupSections.push({
      name: 'fixedAssets',
      order: 550,
      dump: (c) =>
        (q(c.db, 'SELECT data FROM fo_fixed_assets WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ data: string }>).map((r) => {
          const a = JSON.parse(r.data) as FixedAsset;
          return { ...assetView(a), posted: Object.entries(a.posted).map(([period, entryId]) => ({ period, entryId })) };
        }),
      restore(c, items, idMap) {
        for (const it of items) {
          if (!isObj(it) || typeof it.id !== 'string' || typeof it.entityId !== 'string' || !Array.isArray(it.posted)) {
            throw validation('bad fixed asset in backup');
          }
          const entityId = idMap.get(it.entityId);
          if (!entityId) throw validation('dangling entityId in fixedAssets');
          if (!okName(it.name) || typeof it.account !== 'string' || !isDate(it.inServiceDate)) throw validation('bad fixed asset in backup');
          if (!Number.isSafeInteger(it.cost) || it.cost <= 0) throw validation('bad fixed asset in backup');
          if (!Number.isInteger(it.usefulLifeMonths) || it.usefulLifeMonths < 1 || it.usefulLifeMonths > 1200) throw validation('bad fixed asset in backup');
          const posted: Record<string, string | null> = {};
          for (const p of it.posted) {
            if (!isObj(p) || typeof p.period !== 'string') throw validation('bad fixed asset period in backup');
            let entryId: string | null = null;
            if (p.entryId !== null && p.entryId !== undefined) {
              entryId = idMap.get(p.entryId) ?? null;
              if (!entryId) throw validation('dangling entryId in fixedAssets');
            }
            posted[p.period] = entryId;
          }
          const a: FixedAsset = {
            id: crypto.randomUUID(),
            entityId,
            name: it.name,
            account: it.account,
            cost: it.cost,
            inServiceDate: it.inServiceDate,
            usefulLifeMonths: it.usefulLifeMonths,
            posted,
          };
          insertAsset(c, a);
          idMap.set(it.id, a.id);
        }
      },
    });
  },
  register(r: Router) {
    const E = '/api/households/:hid/entities/:id';
    registerDividends(r, E);
    registerFx(r, E);
    registerFxRevaluation(r, E);
    registerLeases(r, E);

    r.post(
      `${E}/fixed-assets`,
      (ctx: Ctx) => {
        const body = requireObj(ctx.body);
        const a = ctx.write((c) => {
          const b = requireBooks(c, ctx.params.id);
          const v = validateAsset(body, b.framework, fullChart(c, b).map((x) => x.code));
          const asset: FixedAsset = { id: crypto.randomUUID(), entityId: b.entityId, ...v, posted: {} };
          insertAsset(c, asset);
          return asset;
        });
        return created(assetView(a));
      },
      { minRole: 'editor' },
    );
    r.get(`${E}/fixed-assets`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      return assetsOf(c, b.entityId).map((x) => assetView(x.a));
    });
    r.get(`${E}/fixed-assets/:aid/schedule`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      const a = assetsOf(c, b.entityId).find((x) => x.a.id === ctx.params.aid)?.a;
      if (!a) throw notFound('fixed asset not found');
      return scheduleOf(b.framework, a).map((p) => ({ ...p, entryId: a.posted[p.period] ?? null }));
    });
    r.post(
      `${E}/depreciation`,
      (ctx: Ctx) => {
        const body = requireObj(ctx.body);
        return ctx.write((c) => {
          const b = requireBooks(c, ctx.params.id);
          if (!isDate(body.through)) throw validation('through must be YYYY-MM-DD', { field: 'through' });
          return { entries: postDepreciation(c, b, body.through) };
        });
      },
      { minRole: 'editor' },
    );
  },
};

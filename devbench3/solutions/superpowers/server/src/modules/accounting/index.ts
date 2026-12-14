/** ACCOUNTING.md — books, chart, immutable entries, reports, year close, VAT, FEC, consolidation. */
import crypto from 'node:crypto';
import { addColumnIfMissing, dataMigrations, type Db, hidTables, metaGet, metaSet, q, schemaHooks } from '../../db.js';
import { ApiError, forbidden, notFound, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import { created, reply, type Router } from '../../http/router.js';
import type { ReadCtx, WriteCtx } from '../../core/registry.js';
import { listEntities } from '../../core/store.js';
import { isObj, requireObj } from '../../core/validate.js';
import { isDate } from '../../core/dates.js';
import { todayIn } from '../../clock.js';
import {
  buildReversal, builtinChart, chartRows, checkCloseYear, closeYearEntries, consolidate, filterEntries, generateFec, fecFilename,
  incomeStatement, nextEntryNumber, normalizeLine, trialBalance, validateBooks, validateCustomAccount, validateEntry, vatReport,
  type ChartAccount, type Entry, type EntryDraft, type Framework,
} from '../../lib/accounting.js';
import { backupSections } from '../lifecycle/backup.js';
import { RateBook } from '../../core/rates.js';
import type { RateFn } from '../../lib/fx.js';
import { addFoStatuses, entityAllowed, entityScope, findEntity, lib } from './common.js';
import type { ServerModule } from '../index.js';

export interface Books {
  entityId: string;
  framework: Framework;
  currency: string;
  closedYears: number[];
}

// ---------------------------------------------------------------- storage

export function readBooks(c: ReadCtx, entityId: string): Books | null {
  const r = q(c.db, 'SELECT framework, currency, closed_years FROM fo_books WHERE hid = ? AND entity_id = ?').get(c.hid, entityId) as
    | { framework: Framework; currency: string; closed_years: string }
    | undefined;
  if (!r) return null;
  return { entityId, framework: r.framework, currency: r.currency, closedYears: (JSON.parse(r.closed_years) as number[]).sort((a, b) => a - b) };
}

function writeBooks(c: WriteCtx, b: Books): void {
  q(
    c.db,
    `INSERT INTO fo_books(hid, entity_id, framework, currency, closed_years) VALUES (?,?,?,?,?)
     ON CONFLICT(hid, entity_id) DO UPDATE SET framework = excluded.framework, currency = excluded.currency, closed_years = excluded.closed_years`,
  ).run(c.hid, b.entityId, b.framework, b.currency, JSON.stringify([...b.closedYears].sort((x, y) => x - y)));
}

export function customChart(c: ReadCtx, entityId: string): ChartAccount[] {
  return (q(c.db, 'SELECT code, name, currency FROM fo_chart WHERE hid = ? AND entity_id = ? ORDER BY ord').all(c.hid, entityId) as unknown as ChartAccount[]).map(
    (r) => (r.currency ? { code: r.code, name: r.name, currency: r.currency } : { code: r.code, name: r.name }),
  );
}

/** CHANGE2 §2: code → currency of the entity's currency subaccounts. */
export function currencyAccounts(c: ReadCtx, entityId: string): Map<string, string> {
  return new Map(customChart(c, entityId).filter((a) => a.currency).map((a) => [a.code, a.currency as string] as [string, string]));
}

export function fullChart(c: ReadCtx, b: Books): ChartAccount[] {
  return [...builtinChart(b.framework), ...customChart(c, b.entityId)];
}

export function entriesOf(c: ReadCtx, entityId: string): Entry[] {
  const rows = q(c.db, 'SELECT data FROM fo_entries WHERE hid = ? AND entity_id = ? ORDER BY ord').all(c.hid, entityId) as Array<{ data: string }>;
  let cur: string | null | undefined;
  return rows.map((r) => {
    const e = JSON.parse(r.data) as Entry;
    if (e.lines.some((l) => l.currency === undefined || l.currencyAmount === undefined)) {
      if (cur === undefined) cur = readBooks(c, entityId)?.currency ?? null;
      if (cur) e.lines = e.lines.map((l) => normalizeLine(l, cur as string));
    }
    return e;
  });
}

function insertEntry(c: WriteCtx, e: Entry): void {
  q(c.db, 'INSERT INTO fo_entries(hid, entity_id, id, date, number, data) VALUES (?,?,?,?,?,?)').run(
    c.hid,
    e.entityId,
    e.id,
    e.date,
    e.number,
    JSON.stringify(e),
  );
}

export function makeEntry(c: WriteCtx, entityId: string, draft: EntryDraft, existing: Entry[], reversalOf: string | null): Entry {
  const needCur = draft.lines.some((l) => l.currency === undefined || l.currencyAmount === undefined);
  const bookCurrency = needCur ? readBooks(c, entityId)?.currency ?? '' : '';
  const e: Entry = {
    id: crypto.randomUUID(),
    entityId,
    number: nextEntryNumber(existing, draft.date),
    date: draft.date,
    journal: draft.journal,
    label: draft.label,
    pieceRef: draft.pieceRef,
    lines: draft.lines.map((l) =>
      normalizeLine({ account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId: l.partnerId, currency: l.currency, currencyAmount: l.currencyAmount }, bookCurrency),
    ),
    validDate: todayIn(c.hh.timezone, c.now),
    reversalOf,
  };
  insertEntry(c, e);
  existing.push(e);
  return e;
}

/**
 * CHANGE2 §7 migration (meta `mig_fx_lines`): `fo_chart.currency` column (existing subaccounts are not currency ones) and
 * `currency`/`currencyAmount` on every stored entry line (books currency, line amount). Touches no version/seq/history/audit.
 */
export function migrateFxLines(db: Db): void {
  addColumnIfMissing(db, 'fo_chart', 'currency', 'TEXT');
  if (metaGet(db, 'mig_fx_lines') === '1') return;
  const cur = new Map<string, string>();
  for (const r of q(db, 'SELECT hid, entity_id, currency FROM fo_books').all() as Array<{ hid: string; entity_id: string; currency: string }>) {
    cur.set(`${r.hid}\u0000${r.entity_id}`, r.currency);
  }
  const upd = q(db, 'UPDATE fo_entries SET data = ? WHERE ord = ?');
  for (const r of q(db, 'SELECT ord, hid, entity_id, data FROM fo_entries ORDER BY ord').all() as Array<{ ord: number; hid: string; entity_id: string; data: string }>) {
    const bc = cur.get(`${r.hid}\u0000${r.entity_id}`);
    if (!bc) continue;
    const e = JSON.parse(r.data) as Entry;
    if (e.lines.every((l) => typeof l.currency === 'string' && typeof l.currencyAmount === 'number')) continue;
    e.lines = e.lines.map((l) => normalizeLine(l, bc));
    upd.run(JSON.stringify(e), r.ord);
  }
  metaSet(db, 'mig_fx_lines', '1');
}

/** CHANGE2 §1: household rates (micro-units of base per unit) as a RateFn; base currency → 1e6. */
export function rateFn(c: ReadCtx): RateFn {
  const book = new RateBook(c.db, c.hid, c.hh.base_currency);
  return (cur, date) => book.rate(cur, date);
}

// ---------------------------------------------------------------- access helpers

/** Entity for a books route: missing, invisible or outside the member's entity list → 404. */
export function bookEntity(c: ReadCtx, id: string): any {
  const e = findEntity(c, id);
  if (!e || !entityAllowed(c, id)) throw notFound('entity not found');
  return e;
}

export function requireBooks(c: ReadCtx, id: string): Books {
  bookEntity(c, id);
  const b = readBooks(c, id);
  if (!b) throw notFound('books not found');
  return b;
}

function parseYear(v: unknown): number {
  const n = typeof v === 'string' && /^\d{1,4}$/.test(v) ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1 || n > 9999) throw validation('year must be YYYY');
  return n;
}

function parseRange(qy: Record<string, string>): { from: string; to: string } {
  if (!isDate(qy.from) || !isDate(qy.to)) throw validation('from and to must be YYYY-MM-DD');
  if (qy.from > qy.to) throw validation('from must be <= to');
  return { from: qy.from, to: qy.to };
}

const booksView = (b: Books) => ({ entityId: b.entityId, framework: b.framework, currency: b.currency, closedYears: b.closedYears });

// ---------------------------------------------------------------- module

export const accountingModule: ServerModule = {
  name: 'accounting',
  init() {
    addFoStatuses();
    schemaHooks.push(
      `CREATE TABLE IF NOT EXISTS fo_books(hid TEXT NOT NULL, entity_id TEXT NOT NULL, framework TEXT NOT NULL, currency TEXT NOT NULL,
        closed_years TEXT NOT NULL DEFAULT '[]', PRIMARY KEY(hid, entity_id))`,
      `CREATE TABLE IF NOT EXISTS fo_chart(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, entity_id TEXT NOT NULL, code TEXT NOT NULL,
        name TEXT NOT NULL, UNIQUE(hid, entity_id, code))`,
      `CREATE TABLE IF NOT EXISTS fo_entries(ord INTEGER PRIMARY KEY AUTOINCREMENT, hid TEXT NOT NULL, entity_id TEXT NOT NULL,
        id TEXT NOT NULL UNIQUE, date TEXT NOT NULL, number INTEGER NOT NULL, data TEXT NOT NULL)`,
      'CREATE INDEX IF NOT EXISTS fo_entries_ent ON fo_entries(hid, entity_id, ord)',
    );
    if (!dataMigrations.includes(migrateFxLines)) dataMigrations.push(migrateFxLines);
    hidTables.push('fo_books', 'fo_chart', 'fo_entries');
    backupSections.push(
      {
        name: 'books',
        order: 530,
        dump: (c) =>
          (q(c.db, 'SELECT entity_id FROM fo_books WHERE hid = ? ORDER BY rowid').all(c.hid) as Array<{ entity_id: string }>).map((r) => {
            const b = readBooks(c, r.entity_id)!;
            return { ...booksView(b), chart: customChart(c, r.entity_id) };
          }),
        restore(c, items, idMap) {
          for (const it of items) {
            if (!isObj(it) || typeof it.entityId !== 'string') throw validation('bad books in backup');
            const entityId = idMap.get(it.entityId);
            if (!entityId) throw validation('dangling entityId in books');
            if (it.framework !== 'ru' && it.framework !== 'fr') throw validation('bad framework in backup');
            if (typeof it.currency !== 'string' || !/^[A-Z]{3}$/.test(it.currency)) throw validation('bad currency in backup');
            const closed = Array.isArray(it.closedYears) ? it.closedYears : [];
            if (!closed.every((y: unknown) => Number.isSafeInteger(y))) throw validation('bad closedYears in backup');
            writeBooks(c, { entityId, framework: it.framework, currency: it.currency, closedYears: closed });
            for (const a of Array.isArray(it.chart) ? it.chart : []) {
              if (!isObj(a) || typeof a.code !== 'string' || typeof a.name !== 'string') throw validation('bad chart in backup');
              const cur = a.currency === undefined || a.currency === null ? null : a.currency;
              if (cur !== null && (typeof cur !== 'string' || !/^[A-Z]{3}$/.test(cur))) throw validation('bad chart currency in backup');
              q(c.db, 'INSERT INTO fo_chart(hid, entity_id, code, name, currency) VALUES (?,?,?,?,?)').run(c.hid, entityId, a.code, a.name, cur);
            }
          }
        },
      },
      {
        name: 'entries',
        order: 540,
        dump: (c) =>
          (q(c.db, 'SELECT data FROM fo_entries WHERE hid = ? ORDER BY ord').all(c.hid) as Array<{ data: string }>).map((r) => JSON.parse(r.data)),
        restore(c, items, idMap) {
          for (const it of items) {
            if (!isObj(it) || typeof it.id !== 'string' || typeof it.entityId !== 'string' || !Array.isArray(it.lines)) {
              throw validation('bad entry in backup');
            }
            if (!isDate(it.date) || !isDate(it.validDate) || !Number.isSafeInteger(it.number)) throw validation('bad entry in backup');
            const entityId = idMap.get(it.entityId);
            if (!entityId) throw validation('dangling entityId in entries');
            let reversalOf: string | null = null;
            if (it.reversalOf !== null && it.reversalOf !== undefined) {
              reversalOf = idMap.get(it.reversalOf) ?? null;
              if (!reversalOf) throw validation('dangling reversalOf in entries');
            }
            const bookCurrency = readBooks(c, entityId)?.currency ?? '';
            const lines = it.lines.map((l: any) => {
              if (!isObj(l)) throw validation('bad entry line in backup');
              const hasCur = l.currency !== undefined && l.currency !== null;
              if (hasCur && (typeof l.currency !== 'string' || !Number.isSafeInteger(l.currencyAmount))) throw validation('bad entry line currency in backup');
              let partnerId: string | null = null;
              if (l.partnerId !== null && l.partnerId !== undefined) {
                partnerId = idMap.get(l.partnerId) ?? null;
                if (!partnerId) throw validation('dangling partnerId in entries');
              }
              return normalizeLine(
                hasCur
                  ? { account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId, currency: l.currency, currencyAmount: l.currencyAmount }
                  : { account: l.account, debit: l.debit, credit: l.credit, label: l.label, partnerId },
                bookCurrency,
              );
            });
            const e: Entry = {
              id: crypto.randomUUID(),
              entityId,
              number: it.number,
              date: it.date,
              journal: it.journal,
              label: it.label,
              pieceRef: it.pieceRef,
              lines,
              validDate: it.validDate,
              reversalOf,
            };
            insertEntry(c, e);
            idMap.set(it.id, e.id);
          }
        },
      },
    );
  },
  register(r: Router) {
    const E = '/api/households/:hid/entities/:id';

    r.get(`${E}/books`, (ctx: Ctx) => booksView(requireBooks(ctx.rc(), ctx.params.id)));
    r.put(
      `${E}/books`,
      (ctx: Ctx) => {
        const body = requireObj(ctx.body);
        return booksView(
          ctx.write((c) => {
            const ent = bookEntity(c, ctx.params.id);
            const cur = readBooks(c, ent.id);
            const hasEntries = cur ? entriesOf(c, ent.id).length > 0 : false;
            const v = lib(() => validateBooks(body, { type: ent.type, taxId: ent.taxId ?? null }, cur, hasEntries));
            if (cur && cur.framework !== v.framework && q(c.db, 'SELECT 1 FROM fo_fixed_assets WHERE hid = ? AND entity_id = ? LIMIT 1').get(c.hid, ent.id))
              throw new ApiError('IN_USE', 'entity has fixed assets');
            if (cur && cur.framework !== v.framework) q(c.db, 'DELETE FROM fo_chart WHERE hid = ? AND entity_id = ?').run(c.hid, ent.id);
            const b: Books = { entityId: ent.id, framework: v.framework, currency: v.currency, closedYears: cur?.closedYears ?? [] };
            writeBooks(c, b);
            return b;
          }),
        );
      },
      { minRole: 'owner' },
    );

    r.get(`${E}/chart`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      return chartRows(b.framework, customChart(c, b.entityId));
    });
    r.post(
      `${E}/chart`,
      (ctx: Ctx) => {
        const body = requireObj(ctx.body);
        const row = ctx.write((c) => {
          const b = requireBooks(c, ctx.params.id);
          const codes = fullChart(c, b).map((a) => a.code);
          const used = new Set<string>();
          for (const e of entriesOf(c, b.entityId)) for (const l of e.lines) used.add(l.account);
          const v = lib(() => validateCustomAccount(b.framework, body, codes, used, b.currency));
          q(c.db, 'INSERT INTO fo_chart(hid, entity_id, code, name, currency) VALUES (?,?,?,?,?)').run(c.hid, b.entityId, v.code, v.name, v.currency);
          return v.currency ? { code: v.code, name: v.name, custom: true, currency: v.currency } : { code: v.code, name: v.name, custom: true };
        });
        return created(row);
      },
      { minRole: 'editor' },
    );

    r.post(
      `${E}/entries`,
      (ctx: Ctx) => {
        const body = ctx.body;
        const e = ctx.write((c) => {
          const b = requireBooks(c, ctx.params.id);
          const partnerIds = listEntities(c.db, c.hid, 'entity').map((x) => x.id as string);
          const draft = lib(() =>
            validateEntry(body, {
              framework: b.framework,
              chartCodes: fullChart(c, b).map((a) => a.code),
              entityId: b.entityId,
              partnerIds,
              closedYears: b.closedYears,
              bookCurrency: b.currency,
              currencyOf: currencyAccounts(c, b.entityId),
              rate: rateFn(c),
            }),
          );
          return makeEntry(c, b.entityId, draft, entriesOf(c, b.entityId), null);
        });
        return created(e);
      },
      { minRole: 'editor' },
    );
    r.get(`${E}/entries`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      const qy = ctx.query;
      for (const k of ['from', 'to'] as const) if (qy[k] !== undefined && !isDate(qy[k])) throw validation(`${k} must be YYYY-MM-DD`);
      return filterEntries(entriesOf(c, b.entityId), { from: qy.from, to: qy.to, account: qy.account });
    });
    r.get(`${E}/entries/:eid`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      const e = entriesOf(c, b.entityId).find((x) => x.id === ctx.params.eid);
      if (!e) throw notFound('entry not found');
      return e;
    });
    const immutable = (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      if (!entriesOf(c, b.entityId).some((x) => x.id === ctx.params.eid)) throw notFound('entry not found');
      throw new ApiError('ENTRY_IMMUTABLE', 'entries are immutable; post a reversal instead');
    };
    r.patch(`${E}/entries/:eid`, immutable, { minRole: 'editor' });
    r.put(`${E}/entries/:eid`, immutable, { minRole: 'editor' });
    r.delete(`${E}/entries/:eid`, immutable, { minRole: 'editor' });
    r.post(
      `${E}/entries/:eid/reverse`,
      (ctx: Ctx) => {
        const body = isObj(ctx.body) ? ctx.body : {};
        const e = ctx.write((c) => {
          const b = requireBooks(c, ctx.params.id);
          const all = entriesOf(c, b.entityId);
          const orig = all.find((x) => x.id === ctx.params.eid);
          if (!orig) throw notFound('entry not found');
          const alreadyReversed = all.some((x) => x.reversalOf === orig.id);
          const draft = lib(() => buildReversal(orig, body.date, b.framework, { alreadyReversed, closedYears: b.closedYears }));
          return makeEntry(c, b.entityId, draft, all, orig.id);
        });
        return created(e);
      },
      { minRole: 'editor' },
    );

    r.get(`${E}/trial-balance`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      const { from, to } = parseRange(ctx.query);
      return lib(() => trialBalance(b.framework, fullChart(c, b), entriesOf(c, b.entityId), from, to));
    });
    r.get(`${E}/income-statement`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      const year = parseYear(ctx.query.year);
      return lib(() => incomeStatement(b.framework, entriesOf(c, b.entityId), year));
    });
    r.post(
      `${E}/close-year`,
      (ctx: Ctx) => {
        const body = requireObj(ctx.body);
        return ctx.write((c) => {
          const b = requireBooks(c, ctx.params.id);
          const year = parseYear(body.year);
          const all = entriesOf(c, b.entityId);
          lib(() => checkCloseYear(year, b.closedYears, new Set(all.map((e) => Number(e.date.slice(0, 4))))));
          const drafts = lib(() => closeYearEntries(b.framework, all, year));
          const created_ = drafts.map((d) => makeEntry(c, b.entityId, d, all, null));
          writeBooks(c, { ...b, closedYears: [...b.closedYears, year] });
          return { year, entries: created_ };
        });
      },
      { minRole: 'owner' },
    );
    r.get(`${E}/vat`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      const { from, to } = parseRange(ctx.query);
      return lib(() => vatReport(b.framework, entriesOf(c, b.entityId), from, to));
    });
    r.get(`${E}/fec`, (ctx: Ctx) => {
      const c = ctx.rc();
      const b = requireBooks(c, ctx.params.id);
      if (b.framework !== 'fr') throw new ApiError('UNSUPPORTED', 'FEC is only available for fr books');
      const year = parseYear(ctx.query.year);
      if (!b.closedYears.includes(year)) throw new ApiError('YEAR_OPEN', 'year is not closed');
      const ent = findEntity(c, b.entityId);
      const accountNames = new Map(fullChart(c, b).map((a) => [a.code, a.name] as [string, string]));
      const partnerNames = new Map(listEntities(c.db, c.hid, 'entity').map((x) => [x.id, x.name] as [string, string]));
      const text = generateFec({ entries: entriesOf(c, b.entityId), year, accountNames, partnerNames, bookCurrency: b.currency });
      return reply(200, text, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fecFilename(String(ent?.taxId ?? ''), year)}"`,
      });
    });

    r.get('/api/households/:hid/consolidation', (ctx: Ctx) => {
      const c = ctx.rc();
      if (entityScope(c)) throw forbidden('restricted entity access');
      const parentId = ctx.query.parentId;
      if (typeof parentId !== 'string' || parentId === '') throw validation('parentId required');
      const year = parseYear(ctx.query.year);
      const currency = ctx.query.currency;
      if (currency !== undefined && !/^[A-Z]{3}$/.test(currency)) throw validation('currency must be 3 uppercase letters');
      if (!findEntity(c, parentId)) throw notFound('entity not found');
      const books: Record<string, Books | undefined> = {};
      const entries: Record<string, Entry[]> = {};
      for (const e of listEntities(c.db, c.hid, 'entity')) {
        books[e.id] = readBooks(c, e.id) ?? undefined;
        entries[e.id] = entriesOf(c, e.id);
      }
      const ownerships = listEntities(c.db, c.hid, 'ownership').map((o) => ({
        ownerId: o.ownerId,
        ownedId: o.ownedId,
        percent: String(o.percent),
        from: o.from,
        to: o.to ?? null,
      }));
      return lib(() => consolidate({ parentId, year, ownerships, books, entries, currency, rate: rateFn(c) }));
    });
  },
};

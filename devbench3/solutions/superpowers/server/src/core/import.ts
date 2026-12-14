import type { App } from '../app.js';
import { inTx, q, writeTx } from '../db.js';
import { ApiError, notFound, validation } from '../errors.js';
import type { Ctx } from '../http/context.js';
import type { Router } from '../http/router.js';
import { isDate } from './dates.js';
import { parseCents } from './money.js';
import { SKIP_AS_DONE } from './recurring-run.js';
import { type WriteCtx, writeGuards, importRowsHooks } from './registry.js';
import { createEntity, getVisible } from './store.js';
import { reqIdStr, requireObj } from './validate.js';

export interface CsvRecord {
  line: number;
  fields: string[];
  error?: string;
}

/** RFC 4180 parser. Blank lines skipped. `line` = 1-based line where the record starts. */
export function parseCsv(s: string): CsvRecord[] {
  const out: CsvRecord[] = [];
  const n = s.length;
  let i = 0;
  let line = 1;
  while (i < n) {
    const start = line;
    const fields: string[] = [];
    let error: string | undefined;
    for (;;) {
      let field = '';
      if (s[i] === '"') {
        i++;
        let closed = false;
        while (i < n) {
          const ch = s[i];
          if (ch === '"') {
            if (s[i + 1] === '"') {
              field += '"';
              i += 2;
              continue;
            }
            i++;
            closed = true;
            break;
          }
          if (ch === '\n') line++;
          field += ch;
          i++;
        }
        if (!closed) error = 'unterminated quote';
        while (i < n && s[i] !== ',' && s[i] !== '\n' && !(s[i] === '\r' && s[i + 1] === '\n')) {
          error = error ?? 'invalid quoting';
          i++;
        }
      } else {
        const st = i;
        while (i < n && s[i] !== ',' && s[i] !== '\n' && !(s[i] === '\r' && s[i + 1] === '\n')) {
          if (s[i] === '"') error = error ?? 'invalid quoting';
          i++;
        }
        field = s.slice(st, i);
      }
      fields.push(field);
      if (i < n && s[i] === ',') {
        i++;
        continue;
      }
      if (i < n && s[i] === '\r') i += 2;
      else if (i < n && s[i] === '\n') i++;
      line++;
      break;
    }
    if (fields.length === 1 && fields[0] === '' && !error) continue;
    out.push({ line: start, fields, error });
  }
  return out;
}

interface Row {
  line: number;
  date: string;
  cents: number;
  payee: string;
  note: string;
  key: string;
}

export function importCsv(
  c: WriteCtx,
  accountId: string,
  csv: string,
  incomeCategoryId: string,
  expenseCategoryId: string,
): { imported: number; duplicates: number; errors: Array<{ line: number; message: string }> } {
  const recs = parseCsv(csv);
  if (recs.length === 0) throw validation('missing header');
  const header = recs[0];
  if (header.error || header.fields.length !== 4 || header.fields.map((f) => f.toLowerCase()).join(',') !== 'date,amount,payee,note')
    throw validation('header must be date,amount,payee,note');
  const data = recs.slice(1);
  if (data.length > 10000) throw validation('too many rows (max 10000)');
  for (const h of importRowsHooks) h(c, data.length);
  const acc = getVisible(c, 'account', accountId);
  if (!acc) throw notFound('account not found');
  const inc = getVisible(c, 'category', incomeCategoryId);
  const exp = getVisible(c, 'category', expenseCategoryId);
  if (!inc || !exp) throw notFound('category not found');
  if (inc.kind !== 'income' || exp.kind !== 'expense') throw validation('category kinds mismatch');

  const errors: Array<{ line: number; message: string }> = [];
  const rows: Row[] = [];
  for (const r of data) {
    if (r.error) {
      errors.push({ line: r.line, message: r.error });
      continue;
    }
    if (r.fields.length !== 4) {
      errors.push({ line: r.line, message: 'expected 4 fields' });
      continue;
    }
    const [date, amount, payee, note] = r.fields;
    const cents = parseCents(amount);
    let msg: string | null = null;
    if (!isDate(date)) msg = 'invalid date';
    else if (cents === null || cents === 0) msg = 'invalid amount';
    else if (payee.length > 100) msg = 'payee too long';
    else if (note.length > 200) msg = 'note too long';
    if (msg) {
      errors.push({ line: r.line, message: msg });
      continue;
    }
    const d = date;
    const synthetic = {
      id: '', type: cents! < 0 ? 'expense' : 'income', date: d, accountId, amount: Math.abs(cents!),
      splits: [], toAccountId: null, toAmount: null, payee, note, recurringId: null, tags: [], shared: null, bankId: null, pending: false, version: 1,
    };
    try {
      for (const g of writeGuards) g(c, 'transaction', null, synthetic);
    } catch (e) {
      if (e instanceof ApiError && SKIP_AS_DONE.has(e.code)) {
        errors.push({ line: r.line, message: e.message });
        continue;
      }
    }
    rows.push({ line: r.line, date: d, cents: cents!, payee, note, key: `${d}|${cents}|${payee.trim().toLowerCase()}` });
  }
  // duplicates
  const existing = new Map<string, number>();
  if (rows.length) {
    // candidate (kind, amount) per date; one covering-index range per distinct date, matched in SQL
    const byDate = new Map<string, Set<string>>();
    for (const r of rows) {
      const kind = r.cents < 0 ? 'expense' : 'income';
      let set = byDate.get(r.date);
      if (!set) byDate.set(r.date, (set = new Set()));
      set.add(`${kind}:${Math.abs(r.cents)}`);
    }
    // covering: lower(payee + '\n' + note) is in k_text, so the payee comes from the index unless a newline makes it
    // ambiguous (then read the row)
    const seek = q(
      c.db,
      `SELECT ord, k_date, k_kind, k_amount, k_text FROM ent INDEXED BY ent_txn_search
       WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_date = ? AND k_acc = ?
         AND (k_kind || ':' || k_amount) IN (SELECT value FROM json_each(?))`,
    );
    const payeeOf = q(c.db, `SELECT json_extract(data, '$.payee') AS payee FROM ent WHERE ord = ?`);
    const ex: Array<{ k_date: string; k_kind: string; k_amount: number; payee: string }> = [];
    // dates in index order: consecutive ranges share B-tree pages
    for (const date of [...byDate.keys()].sort()) {
      const found = seek.all(c.hid, date, accountId, JSON.stringify([...byDate.get(date)!])) as Array<{
        ord: number;
        k_date: string;
        k_kind: string;
        k_amount: number;
        k_text: string | null;
      }>;
      for (const r of found) {
        const t = r.k_text ?? '';
        const nl = t.indexOf('\n');
        const payee =
          nl >= 0 && t.indexOf('\n', nl + 1) < 0 ? t.slice(0, nl) : String((payeeOf.get(r.ord) as { payee: unknown } | undefined)?.payee ?? '');
        ex.push({ k_date: r.k_date, k_kind: r.k_kind, k_amount: r.k_amount, payee });
      }
    }
    for (const e of ex) {
      const key = `${e.k_date}|${e.k_kind === 'expense' ? -e.k_amount : e.k_amount}|${String(e.payee ?? '').trim().toLowerCase()}`;
      existing.set(key, (existing.get(key) ?? 0) + 1);
    }
  }
  let imported = 0;
  let duplicates = 0;
  const seen = new Map<string, number>();
  // Insert in date order (stable: rows of one date keep their file order, so listings — date, then creation order —
  // and duplicate counting are unchanged). The date-keyed indexes then fill page by page instead of dirtying a random
  // page per row, which at 500 k transactions overflows the page cache and multiplies WAL writes.
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const r of rows) {
    const k = (seen.get(r.key) ?? 0) + 1;
    seen.set(r.key, k);
    if (k <= (existing.get(r.key) ?? 0)) {
      duplicates++;
      continue;
    }
    const amount = Math.abs(r.cents);
    const cat = r.cents < 0 ? expenseCategoryId : incomeCategoryId;
    const create = () =>
      createEntity(c, 'transaction', {
        type: r.cents < 0 ? 'expense' : 'income',
        date: r.date,
        accountId,
        amount,
        splits: [{ categoryId: cat, amount }],
        payee: r.payee,
        note: r.note,
      });
    const seq0 = c.hh.seq;
    try {
      // Inside the request's transaction no per-row SAVEPOINT: SQLite copies every page a savepoint touches into a
      // sub-journal temp file (~40 page writes per row). createEntity only writes from recordChange on, after all its
      // checks; a rejection after a write (seq moved) cannot be isolated, so it aborts the whole import.
      if (inTx(c.db)) create();
      else writeTx(c.db, create);
      imported++;
    } catch (e) {
      if (!(e instanceof ApiError) || (inTx(c.db) && c.hh.seq !== seq0)) throw e;
      errors.push({ line: r.line, message: e.message });
    }
  }
  errors.sort((a, b) => a.line - b.line);
  return { imported, duplicates, errors };
}

export function registerImportRoutes(r: Router, _app: App): void {
  r.post(
    '/api/households/:hid/accounts/:id/import',
    (ctx: Ctx) => {
      const b = requireObj(ctx.body);
      if (typeof b.csv !== 'string') throw validation('csv must be a string');
      const inc = reqIdStr(b.incomeCategoryId, 'incomeCategoryId');
      const exp = reqIdStr(b.expenseCategoryId, 'expenseCategoryId');
      return ctx.write((c) => importCsv(c, ctx.params.id, b.csv, inc, exp), 'import');
    },
    { minRole: 'editor' },
  );
}

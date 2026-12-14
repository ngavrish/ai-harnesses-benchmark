import { route } from '../core/http.js';
import { all, get, iterate, run } from '../core/db.js';
import { ApiError, fail, validation } from '../core/errors.js';
import { addDays, addMonthsClamp, isDate } from '../core/dates.js';
import { isObj } from '../core/util.js';
import { parseMoney } from '../core/money.js';
import { requireWriter, type Ctx } from '../core/ctx.js';
import { getLive, listLive } from '../store/store.js';
import { createEntity, getVisible } from '../domain/ops.js';
import { isClosedDate, isReconciledOn } from '../domain/periods.js';
import { hooks } from '../domain/registry.js';
import { hctx } from './households.js';

export function occurrences(r: any, until: string): string[] {
  const out: string[] = [];
  const end = r.endDate && r.endDate < until ? r.endDate : until;
  const startDay = Number(r.startDate.slice(8, 10));
  for (let k = 0; ; k++) {
    let d: string;
    if (r.frequency === 'daily') d = addDays(r.startDate, k * r.interval);
    else if (r.frequency === 'weekly') d = addDays(r.startDate, 7 * k * r.interval);
    else d = addMonthsClamp(r.startDate, k * r.interval, startDay);
    if (d > end) break;
    out.push(d);
    if (k > 200000) break;
  }
  return out;
}

export function runRecurring(ctx: Ctx, until: string): any[] {
  const rules = listLive(ctx.hid, 'recurring');
  const created: Array<{ t: any; d: string; i: number }> = [];
  rules.forEach((r, i) => {
    const done = new Set(all<{ date: string }>('SELECT date FROM rec_done WHERE hid = ? AND rule_id = ?', ctx.hid, r.id).map((x) => x.date));
    for (const d of occurrences(r, until)) {
      if (done.has(d)) continue;
      const tpl = r.template;
      if (isClosedDate(ctx, d) || isReconciledOn(ctx, tpl.accountId, d) || (tpl.toAccountId && isReconciledOn(ctx, tpl.toAccountId, d))) {
        run('INSERT OR IGNORE INTO rec_done (hid, rule_id, date) VALUES (?, ?, ?)', ctx.hid, r.id, d);
        continue;
      }
      try {
        const t = createEntity(ctx, 'transaction', { ...tpl, date: d }, { rules: 'always', server: { recurringId: r.id } });
        run('INSERT OR IGNORE INTO rec_done (hid, rule_id, date) VALUES (?, ?, ?)', ctx.hid, r.id, d);
        created.push({ t, d, i });
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
      }
    }
  });
  created.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i));
  return created.map((c) => c.t);
}

route('POST', '/api/households/:hid/recurring/run', (req) => {
  const ctx = hctx(req, 'recurring');
  requireWriter(ctx);
  if (ctx.accounts !== null) fail('FORBIDDEN', 'restricted access');
  const b = req.body;
  if (!isObj(b) || !isDate(b.until)) validation('until must be a date');
  return { created: runRecurring(ctx, b.until) };
});

// ---------------- CSV import ----------------
export interface CsvRecord { line: number; fields: string[] }

export function parseCsv(text: string): CsvRecord[] {
  const out: CsvRecord[] = [];
  let i = 0;
  let line = 1;
  const n = text.length;
  while (i < n) {
    const startLine = line;
    const fields: string[] = [];
    let field = '';
    let inQuotes = false;
    let quotedField = false;
    let ended = false;
    while (i < n) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i++;
          continue;
        }
        if (ch === '\n') line++;
        field += ch;
        i++;
        continue;
      }
      if (ch === '"' && field === '' && !quotedField) {
        inQuotes = true;
        quotedField = true;
        i++;
        continue;
      }
      if (ch === ',') {
        fields.push(field);
        field = '';
        quotedField = false;
        i++;
        continue;
      }
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 2;
        line++;
        ended = true;
        break;
      }
      if (ch === '\n') {
        i++;
        line++;
        ended = true;
        break;
      }
      field += ch;
      i++;
    }
    fields.push(field);
    void ended;
    if (fields.length === 1 && fields[0] === '' && !quotedField) continue; // empty line
    out.push({ line: startLine, fields });
  }
  return out;
}

route('POST', '/api/households/:hid/accounts/:id/import', (req) => {
  const ctx = hctx(req, 'import');
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (typeof b.csv !== 'string') validation('csv required');
  if (typeof b.incomeCategoryId !== 'string' || typeof b.expenseCategoryId !== 'string') validation('category ids required');
  const acc = getVisible(ctx, 'account', req.params.id);
  const recs = parseCsv(b.csv);
  if (!recs.length) validation('header required');
  const header = recs[0].fields.map((f) => f.trim().toLowerCase());
  if (header.join(',') !== 'date,amount,payee,note' || recs[0].fields.length !== 4) validation('header must be date,amount,payee,note');
  const data = recs.slice(1);
  if (data.length > 10000) validation('at most 10000 rows');
  hooks.checkLimit(ctx, 'importRows', data.length - 1);
  const inc = getLive(ctx.hid, 'category', b.incomeCategoryId);
  const exp = getLive(ctx.hid, 'category', b.expenseCategoryId);
  if (!inc || !exp) fail('NOT_FOUND', 'category not found');
  if (inc.kind !== 'income' || exp.kind !== 'expense') validation('category kinds mismatch');
  const errors: Array<{ line: number; message: string }> = [];
  interface Row { line: number; date: string; amount: number; payee: string; note: string; key: string }
  const good: Row[] = [];
  for (const r of data) {
    if (r.fields.length !== 4) {
      errors.push({ line: r.line, message: 'expected 4 fields' });
      continue;
    }
    const [date, amountS, payee, note] = r.fields;
    if (!isDate(date)) {
      errors.push({ line: r.line, message: 'invalid date' });
      continue;
    }
    const amt = parseMoney(amountS.trim());
    if (amt === null || amt === 0) {
      errors.push({ line: r.line, message: 'invalid amount' });
      continue;
    }
    if (payee.length > 100) {
      errors.push({ line: r.line, message: 'payee too long' });
      continue;
    }
    if (note.length > 200) {
      errors.push({ line: r.line, message: 'note too long' });
      continue;
    }
    if (isClosedDate(ctx, date)) {
      errors.push({ line: r.line, message: 'PERIOD_CLOSED: date is in a closed period' });
      continue;
    }
    if (isReconciledOn(ctx, acc.id, date)) {
      errors.push({ line: r.line, message: 'RECONCILED: date is reconciled' });
      continue;
    }
    good.push({ line: r.line, date, amount: amt, payee, note, key: `${date}|${amt}|${payee.trim().toLowerCase()}` });
  }
  // duplicates
  const existing = new Map<string, number>();
  if (good.length) {
    let min = good[0].date, max = good[0].date;
    for (const g of good) {
      if (g.date < min) min = g.date;
      if (g.date > max) max = g.date;
    }
    const fileKeys = new Set(good.map((g) => g.key));
    for (const t of iterate<{ date: string; type: string; amount: number; payee: string | null }>(
      "SELECT date, type, amount, payee FROM txs WHERE hid = ? AND account_id = ? AND deleted = 0 AND date >= ? AND date <= ? AND type != 'transfer'",
      ctx.hid, acc.id, min, max,
    )) {
      const signed = t.type === 'income' ? t.amount : -t.amount;
      const key = `${t.date}|${signed}|${String(t.payee ?? '').trim().toLowerCase()}`;
      if (!fileKeys.has(key)) continue;
      existing.set(key, (existing.get(key) ?? 0) + 1);
    }
  }
  const fileCount = new Map<string, number>();
  for (const g of good) fileCount.set(g.key, (fileCount.get(g.key) ?? 0) + 1);
  const seen = new Map<string, number>();
  let imported = 0;
  let duplicates = 0;
  for (const g of good) {
    const k = seen.get(g.key) ?? 0;
    seen.set(g.key, k + 1);
    const dupCount = Math.min(fileCount.get(g.key)!, existing.get(g.key) ?? 0);
    if (k < dupCount) {
      duplicates++;
      continue;
    }
    const type = g.amount > 0 ? 'income' : 'expense';
    const abs = Math.abs(g.amount);
    try {
      createEntity(
        ctx,
        'transaction',
        { type, date: g.date, accountId: acc.id, amount: abs, splits: [{ categoryId: type === 'income' ? inc.id : exp.id, amount: abs }], payee: g.payee, note: g.note },
        { rules: 'always' },
      );
      imported++;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      errors.push({ line: g.line, message: `${e.code}: ${e.message}` });
    }
  }
  errors.sort((a, b) => a.line - b.line);
  return { imported, duplicates, errors };
});

void get;

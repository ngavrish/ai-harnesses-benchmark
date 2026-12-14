// Change request №1 (docs/CHANGE.md): dividends through the ownership chain with withholding (§3),
// fixed assets and depreciation (§4), backups (§5).
import { route, res } from '../core/http.js';
import { all, get, registerSchema, run } from '../core/db.js';
import { fail, notFound, validation } from '../core/errors.js';
import { requireOwner, requireWriter, type Ctx } from '../core/ctx.js';
import { addDays, addMonthsToMonth, isDate, lastDayOfMonth } from '../core/dates.js';
import { Rat } from '../core/money.js';
import { isObj, uuid } from '../core/util.js';
import { getLive, listLive } from '../store/store.js';
import { hctx } from './households.js';
import { backupParts, householdDeleters } from './hooks.js';
import {
  type Books, type Framework, type Line, chartOf, closedYear, entriesOf, entryJson, inAccount, insertEntry, leavesOf,
  loadBooks, readBooks, text,
} from './accounting.js';

registerSchema(`
CREATE TABLE IF NOT EXISTS fo_dividends (hid TEXT, id TEXT, entity_id TEXT, ord INTEGER, fw TEXT, date TEXT, data TEXT, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS fo_dividends_ent ON fo_dividends(hid, entity_id, date, ord);
CREATE TABLE IF NOT EXISTS fo_assets (hid TEXT, id TEXT, entity_id TEXT, ord INTEGER, data TEXT, PRIMARY KEY (hid, id));
CREATE INDEX IF NOT EXISTS fo_assets_ent ON fo_assets(hid, entity_id, ord);
CREATE TABLE IF NOT EXISTS fo_asset_posted (hid TEXT, asset_id TEXT, period TEXT, entry_id TEXT, PRIMARY KEY (hid, asset_id, period));
`);

const B = '/api/households/:hid/entities/:id';
const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const R = (x: Rat): number => Number(x.roundHalfAway());

function nextOrd(table: string, hid: string): number {
  return (get<{ m: number | null }>(`SELECT MAX(ord) m FROM ${table} WHERE hid = ?`, hid)?.m ?? 0) + 1;
}

/** percent string as in ENTITIES.md: no trailing zeros after the point */
function pctString(r: Rat): string {
  const s = r.toFixed(4);
  return s.replace(/0+$/, '').replace(/\.$/, '');
}

const activeOn = (o: any, d: string): boolean => o.from <= d && (o.to === null || o.to === undefined || d <= o.to);

// ======================= dividends =======================
interface Withholding { kind: string; rate: string; amount: number }
interface Recipient { entityId: string; percent: string; gross: number; withholding: Withholding[]; net: number; basis: string[] }

const NDFL_LIMIT = 240_000_000n;
/** НК РФ ст. 224 п. 1.1: 13 % up to the limit, 15 % above */
function ndflT(x: Rat): Rat {
  const lim = new Rat(NDFL_LIMIT);
  if (x.cmp(lim) <= 0) return x.mul(new Rat(13n, 100n));
  return lim.mul(new Rat(13n, 100n)).add(x.sub(lim).mul(new Rat(15n, 100n)));
}
/** НК РФ ст. 52 п. 6: round to whole roubles (amounts in kopecks), < 50 kopecks dropped, ≥ 50 up */
function Rr(x: Rat): number {
  return Number(x.div(100).add(new Rat(1n, 2n)).floor() * 100n);
}
const pctOf = (g: number, rate: string): number => R(new Rat(BigInt(g)).mul(Rat.parse(rate)).div(100));

/** gross of earlier dividends of ru payers to `recipientId` dated in `year` (creation order: all stored ones) */
function ndflBase(hid: string, recipientId: string, year: string): number {
  let s = 0;
  for (const r of all<{ data: string }>("SELECT data FROM fo_dividends WHERE hid = ? AND fw = 'ru' AND substr(date, 1, 4) = ? ORDER BY ord", hid, year)) {
    const d = JSON.parse(r.data);
    for (const x of d.recipients) if (x.entityId === recipientId) s += x.gross;
  }
  return s;
}

/** direct share ≥ 50 % on every day from date − 365 days to date inclusive */
function heldHalfAllYear(owns: any[], ownerId: string, payerId: string, date: string): boolean {
  const mine = owns.filter((o) => o.ownerId === ownerId && o.ownedId === payerId);
  for (let d = addDays(date, -365); d <= date; d = addDays(d, 1)) {
    let s = new Rat(0n);
    for (const o of mine) if (activeOn(o, d)) s = s.add(Rat.parse(o.percent));
    if (s.cmp(50) < 0) return false;
  }
  return true;
}

function withholdingRu(ctx: Ctx, owner: any, gross: number, payerId: string, date: string, owns: any[]): { w: Withholding[]; basis: string[] } {
  if (owner.type === 'individual') {
    if (owner.residence === 'RU') {
      const b = ndflBase(ctx.hid, owner.id, date.slice(0, 4));
      const B0 = new Rat(BigInt(b));
      const B1 = B0.add(BigInt(gross));
      const amount = Rr(ndflT(B1)) - Rr(ndflT(B0));
      const rate = B1.cmp(new Rat(NDFL_LIMIT)) <= 0 ? '13' : B0.cmp(new Rat(NDFL_LIMIT)) >= 0 ? '15' : '13/15';
      return { w: [{ kind: 'ndfl', rate, amount }], basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
    }
    const amount = Rr(new Rat(BigInt(gross)).mul(new Rat(15n, 100n)));
    return { w: [{ kind: 'ndfl', rate: '15', amount }], basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
  }
  if (owner.residence === 'RU') {
    if (heldHalfAllYear(owns, owner.id, payerId, date)) {
      return { w: [{ kind: 'profit_tax', rate: '0', amount: 0 }], basis: ['НК РФ ст. 284 п. 3 пп. 1'] };
    }
    return { w: [{ kind: 'profit_tax', rate: '13', amount: pctOf(gross, '13') }], basis: ['НК РФ ст. 284 п. 3 пп. 2'] };
  }
  return { w: [{ kind: 'profit_tax', rate: '15', amount: pctOf(gross, '15') }], basis: ['НК РФ ст. 284 п. 3 пп. 3'] };
}

function withholdingFr(owner: any, gross: number, date: string): { w: Withholding[]; basis: string[] } {
  if (owner.type === 'individual') {
    if (owner.residence === 'FR') {
      const social = Number(date.slice(0, 4)) <= 2025 ? '17.2' : '18.6';
      return {
        w: [
          { kind: 'pfnl', rate: '12.8', amount: pctOf(gross, '12.8') },
          { kind: 'social', rate: social, amount: pctOf(gross, social) },
        ],
        basis: ['CGI art. 117 quater', 'CSS art. L136-8'],
      };
    }
    return { w: [{ kind: 'wht', rate: '12.8', amount: pctOf(gross, '12.8') }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
  }
  if (owner.residence === 'FR') return { w: [], basis: ['CGI art. 119 bis 2'] };
  return { w: [{ kind: 'wht', rate: '25', amount: pctOf(gross, '25') }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
}

/** credit balance (C − D) at the end of `date` over the given accounts and their sub-accounts */
function creditBalance(hid: string, books: Books, codes: string[], date: string): number {
  let s = 0;
  for (const e of entriesOf(hid, books.entityId)) {
    if (e.date > date) continue;
    for (const l of e.lines) if (codes.some((c) => inAccount(books.framework, c, l.account))) s += l.credit - l.debit;
  }
  return s;
}

interface PlannedEntry { books: Books; journal: string; label: string; lines: Line[] }

const ACC = {
  ru: { profit: '84', partners: '75', bank: '51', ndfl: '68.01', profit_tax: '68.04', income: '91.01' },
  fr: { profit: '120', partners: '457', bank: '512', tax: '442', income: '761' },
};

function line(account: string, debit: number, credit: number, label: string, partnerId: string | null): Line {
  return { account, debit, credit, label, partnerId };
}

function dividendJson(d: any): any {
  return {
    id: d.id,
    entityId: d.entityId,
    date: d.date,
    amount: d.amount,
    pieceRef: d.pieceRef,
    recipients: d.recipients,
    totalGross: d.totalGross,
    totalWithholding: d.totalWithholding,
    totalNet: d.totalNet,
    entryIds: d.entryIds,
  };
}

function checkLeaves(ctx: Ctx, planned: PlannedEntry[]): void {
  const cache = new Map<string, Map<string, unknown>>();
  for (const p of planned) {
    let leaves = cache.get(p.books.entityId);
    if (!leaves) cache.set(p.books.entityId, (leaves = leavesOf(chartOf(ctx.hid, p.books.entityId, p.books.framework), p.books.framework)));
    for (const l of p.lines) if (!leaves.has(l.account)) fail('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: l.account });
  }
}

route('POST', `${B}/dividends`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireOwner(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  if (!isDate(b.date)) validation('date must be YYYY-MM-DD');
  if (!Number.isSafeInteger(b.amount) || b.amount <= 0) validation('amount must be a positive integer');
  const pieceRef = text(b.pieceRef, 'pieceRef', 1, 50);
  const date: string = b.date;
  const amount: number = b.amount;
  const fw = books.framework;
  const payerId = books.entityId;
  // currency of books
  if ((fw === 'ru' && books.currency !== 'RUB') || (fw === 'fr' && books.currency !== 'EUR')) {
    fail('UNSUPPORTED', 'dividends require RUB (ru) or EUR (fr) books');
  }
  // year (fr only)
  if (fw === 'fr' && Number(date.slice(0, 4)) < 2025) fail('UNSUPPORTED_YEAR', 'year not supported');
  // recipients
  const owns = listLive(ctx.hid, 'ownership');
  const shares = new Map<string, Rat>();
  for (const o of owns) {
    if (o.ownedId !== payerId || !activeOn(o, date)) continue;
    shares.set(o.ownerId, (shares.get(o.ownerId) ?? new Rat(0n)).add(Rat.parse(o.percent)));
  }
  if (shares.size === 0) fail('NO_OWNERS', 'no owners on date');
  const ownerIds = [...shares.keys()].sort(cmpStr);
  const owners = ownerIds.map((id) => getLive(ctx.hid, 'entity', id));
  const grosses = ownerIds.map((id) => R(new Rat(BigInt(amount)).mul(shares.get(id)!).div(100)));
  const totalGross = grosses.reduce((s, g) => s + g, 0);
  // distributable profit
  const profitCodes = fw === 'ru' ? ['84'] : ['120', '106'];
  const available = creditBalance(ctx.hid, books, profitCodes, date);
  if (totalGross > available) fail('INSUFFICIENT_PROFIT', 'insufficient distributable profit', { available });
  // residence of recipients
  for (let i = 0; i < ownerIds.length; i++) {
    const o = owners[i];
    if (!o || o.residence === null || o.residence === undefined) fail('RESIDENCE_REQUIRED', 'recipient residence required', { entityId: ownerIds[i] });
  }
  // withholding
  const recipients: Recipient[] = ownerIds.map((id, i) => {
    const g = grosses[i];
    const { w, basis } = fw === 'ru' ? withholdingRu(ctx, owners[i], g, payerId, date, owns) : withholdingFr(owners[i], g, date);
    const net = g - w.reduce((s, x) => s + x.amount, 0);
    return { entityId: id, percent: pctString(shares.get(id)!), gross: g, withholding: w, net, basis };
  });
  // planned entries
  const planned: PlannedEntry[] = [];
  const a = fw === 'ru' ? ACC.ru : ACC.fr;
  {
    const label = fw === 'ru' ? 'Начисление дивидендов' : 'Distribution de dividendes';
    const lines: Line[] = [];
    if (fw === 'ru') {
      if (totalGross > 0) lines.push(line('84', totalGross, 0, label, null));
    } else {
      const bal120 = creditBalance(ctx.hid, books, ['120'], date);
      const d120 = Math.min(totalGross, Math.max(bal120, 0));
      const d106 = totalGross - d120;
      if (d120 > 0) lines.push(line('120', d120, 0, label, null));
      if (d106 > 0) lines.push(line('106', d106, 0, label, null));
    }
    for (const r of recipients) if (r.gross > 0) lines.push(line(a.partners, 0, r.gross, label, r.entityId));
    for (const r of recipients) {
      for (const w of r.withholding) {
        if (w.amount <= 0) continue;
        const taxAcc = fw === 'ru' ? (w.kind === 'ndfl' ? ACC.ru.ndfl : ACC.ru.profit_tax) : ACC.fr.tax;
        lines.push(line(a.partners, w.amount, 0, label, r.entityId));
        lines.push(line(taxAcc, 0, w.amount, label, null));
      }
    }
    if (lines.length) planned.push({ books, journal: 'OD', label, lines });
  }
  const totalNet = recipients.reduce((s, r) => s + r.net, 0);
  {
    const label = fw === 'ru' ? 'Выплата дивидендов' : 'Paiement de dividendes';
    const lines: Line[] = [];
    for (const r of recipients) if (r.net > 0) lines.push(line(a.partners, r.net, 0, label, r.entityId));
    if (lines.length) {
      lines.push(line(a.bank, 0, totalNet, label, null));
      planned.push({ books, journal: 'BQ', label, lines });
    }
  }
  recipients.forEach((r, i) => {
    const o = owners[i];
    if (o.type === 'individual' || r.net <= 0) return;
    const rb = readBooks(ctx.hid, r.entityId);
    if (!rb || rb.currency !== books.currency) return;
    const ra = rb.framework === 'ru' ? ACC.ru : ACC.fr;
    const label = rb.framework === 'ru' ? 'Дивиденды получены' : 'Dividendes reçus';
    planned.push({
      books: rb,
      journal: 'BQ',
      label,
      lines: [line(ra.bank, r.net, 0, label, null), line(ra.income, 0, r.net, label, payerId)],
    });
  });
  // closed year (payer, then recipients with an entry)
  if (closedYear(books, date)) fail('YEAR_CLOSED', 'year is closed');
  for (const p of planned) if (closedYear(p.books, date)) fail('YEAR_CLOSED', 'year is closed');
  // leaves
  checkLeaves(ctx, planned);
  // create
  const entryIds = planned.map(
    (p) => insertEntry(ctx, { entityId: p.books.entityId, date, journal: p.journal, label: p.label, pieceRef, lines: p.lines, reversalOf: null }).id,
  );
  const d = {
    id: uuid(),
    entityId: payerId,
    date,
    amount,
    pieceRef,
    recipients,
    totalGross,
    totalWithholding: totalGross - totalNet,
    totalNet,
    entryIds,
  };
  storeDividend(ctx, d, fw);
  return res(201, dividendJson(d));
});

function storeDividend(ctx: Ctx, d: any, fw: Framework): void {
  run('INSERT INTO fo_dividends (hid, id, entity_id, ord, fw, date, data) VALUES (?,?,?,?,?,?,?)', ctx.hid, d.id, d.entityId, nextOrd('fo_dividends', ctx.hid), fw, d.date, JSON.stringify(dividendJson(d)));
}

route('GET', `${B}/dividends`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  return all<{ data: string }>('SELECT data FROM fo_dividends WHERE hid = ? AND entity_id = ? ORDER BY date, ord', ctx.hid, books.entityId).map((r) => JSON.parse(r.data));
});

// ======================= fixed assets =======================
interface Asset { id: string; entityId: string; name: string; account: string; cost: number; inServiceDate: string; usefulLifeMonths: number }
interface SchedRow { period: string; date: string; amount: number; cumulative: number; netBookValue: number }

function assetsOf(hid: string, entityId: string): Asset[] {
  return all<{ data: string }>('SELECT data FROM fo_assets WHERE hid = ? AND entity_id = ? ORDER BY ord', hid, entityId).map((r) => JSON.parse(r.data));
}

/** cumulative bases c_0 = 0 .. c_n = N with period labels and dates */
export function schedule(fw: Framework, a: Asset): SchedRow[] {
  const n = a.usefulLifeMonths;
  const periods: Array<{ period: string; date: string; c: number }> = [];
  let N: number;
  if (fw === 'ru') {
    N = n;
    const start = addMonthsToMonth(a.inServiceDate.slice(0, 7), 1);
    for (let k = 1; k <= n; k++) {
      const m = addMonthsToMonth(start, k - 1);
      periods.push({ period: m, date: lastDayOfMonth(m), c: k });
    }
  } else {
    N = 30 * n;
    const y0 = Number(a.inServiceDate.slice(0, 4));
    const month = Number(a.inServiceDate.slice(5, 7));
    const day = Number(a.inServiceDate.slice(8, 10));
    const s = 30 * (month - 1) + Math.min(day, 30) - 1;
    let c = Math.min(360 - s, N);
    let y = y0;
    for (;;) {
      const p = String(y).padStart(4, '0');
      periods.push({ period: p, date: `${p}-12-31`, c });
      if (c >= N) break;
      c = Math.min(c + 360, N);
      y++;
    }
  }
  const cost = BigInt(a.cost);
  const out: SchedRow[] = [];
  let prev = 0;
  let cum = 0;
  for (const p of periods) {
    const cur = R(new Rat(cost * BigInt(p.c), BigInt(N)));
    const amount = cur - prev;
    prev = cur;
    cum += amount;
    out.push({ period: p.period, date: p.date, amount, cumulative: cum, netBookValue: a.cost - cum });
  }
  return out;
}

function postedOf(hid: string, assetId: string): Map<string, string | null> {
  return new Map(all<{ period: string; entry_id: string | null }>('SELECT period, entry_id FROM fo_asset_posted WHERE hid = ? AND asset_id = ? ORDER BY rowid', hid, assetId).map((r) => [r.period, r.entry_id ?? null]));
}

route('POST', `${B}/fixed-assets`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b)) validation('body required');
  const name = text(b.name, 'name', 1, 100);
  const fw = books.framework;
  if (typeof b.account !== 'string') validation('account must be a string');
  const leaves = leavesOf(chartOf(ctx.hid, books.entityId, fw), fw);
  const rootOk = fw === 'ru' ? inAccount('ru', '01', b.account) : b.account.startsWith('213');
  if (!rootOk || !leaves.has(b.account)) validation(`account must be a leaf under ${fw === 'ru' ? '01' : '213'}`);
  if (!Number.isSafeInteger(b.cost) || b.cost <= 0) validation('cost must be a positive integer');
  if (!isDate(b.inServiceDate)) validation('inServiceDate must be YYYY-MM-DD');
  if (!Number.isSafeInteger(b.usefulLifeMonths) || b.usefulLifeMonths < 1 || b.usefulLifeMonths > 1200) validation('usefulLifeMonths must be 1..1200');
  const a: Asset = { id: uuid(), entityId: books.entityId, name, account: b.account, cost: b.cost, inServiceDate: b.inServiceDate, usefulLifeMonths: b.usefulLifeMonths };
  run('INSERT INTO fo_assets (hid, id, entity_id, ord, data) VALUES (?,?,?,?,?)', ctx.hid, a.id, a.entityId, nextOrd('fo_assets', ctx.hid), JSON.stringify(a));
  return res(201, a);
});

route('GET', `${B}/fixed-assets`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  return assetsOf(ctx.hid, books.entityId);
});

route('GET', `${B}/fixed-assets/:aid/schedule`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  const r = get<{ data: string }>('SELECT data FROM fo_assets WHERE hid = ? AND entity_id = ? AND id = ?', ctx.hid, books.entityId, req.params.aid);
  if (!r) notFound('fixed asset not found');
  const a: Asset = JSON.parse(r.data);
  const posted = postedOf(ctx.hid, a.id);
  return schedule(books.framework, a).map((x) => ({ ...x, entryId: posted.get(x.period) ?? null }));
});

route('POST', `${B}/depreciation`, (req) => {
  const ctx = hctx(req);
  const { books } = loadBooks(ctx, req.params.id);
  requireWriter(ctx);
  const b = req.body;
  if (!isObj(b) || !isDate(b.through)) validation('through must be YYYY-MM-DD');
  const through: string = b.through;
  const fw = books.framework;
  const todo: Array<{ a: Asset; ord: number; row: SchedRow }> = [];
  assetsOf(ctx.hid, books.entityId).forEach((a, ord) => {
    const posted = postedOf(ctx.hid, a.id);
    for (const row of schedule(fw, a)) {
      if (row.date > through) break;
      if (!posted.has(row.period)) todo.push({ a, ord, row });
    }
  });
  todo.sort((x, y) => cmpStr(x.row.date, y.row.date) || x.ord - y.ord);
  for (const t of todo) if (closedYear(books, t.row.date)) fail('YEAR_CLOSED', 'year is closed');
  const [dr, cr] = fw === 'ru' ? ['91.02', '02'] : ['6811', '2813'];
  if (todo.some((t) => t.row.amount > 0)) {
    const leaves = leavesOf(chartOf(ctx.hid, books.entityId, fw), fw);
    for (const acc of [dr, cr]) if (!leaves.has(acc)) fail('ACCOUNT_NOT_LEAF', 'account is not a leaf', { account: acc });
  }
  const entries: any[] = [];
  for (const t of todo) {
    let entryId: string | null = null;
    if (t.row.amount > 0) {
      const label = `${fw === 'ru' ? 'Амортизация' : 'Dotation'} ${t.a.name} ${t.row.period}`;
      const e = insertEntry(ctx, {
        entityId: books.entityId,
        date: t.row.date,
        journal: 'OD',
        label,
        pieceRef: 'AM' + t.row.period.replace('-', ''),
        lines: [line(dr, t.row.amount, 0, label, null), line(cr, 0, t.row.amount, label, null)],
        reversalOf: null,
      });
      entryId = e.id;
      entries.push(entryJson(e));
    }
    run('INSERT INTO fo_asset_posted (hid, asset_id, period, entry_id) VALUES (?,?,?,?)', ctx.hid, t.a.id, t.row.period, entryId);
  }
  return { entries };
});

// ======================= backup / restore (CHANGE.md §5) =======================
function mapEntryId(ctx: Ctx, id: unknown): string | null {
  if (id === null || id === undefined) return null;
  const m: Map<string, string> | undefined = (ctx as any).entryIdMap;
  const n = typeof id === 'string' ? m?.get(id) : undefined;
  if (!n) validation('reference to an unknown entry');
  return n;
}

backupParts.push({
  key: 'fixedAssets',
  dump(ctx) {
    return all<{ id: string; data: string }>('SELECT id, data FROM fo_assets WHERE hid = ? ORDER BY ord', ctx.hid).map((r) => ({
      ...JSON.parse(r.data),
      posted: [...postedOf(ctx.hid, r.id)].map(([period, entryId]) => ({ period, entryId })),
    }));
  },
  restore(ctx, data) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) validation('fixedAssets must be an array');
    for (const x of data) {
      if (!isObj(x) || typeof x.entityId !== 'string' || !readBooks(ctx.hid, x.entityId)) validation('invalid fixed asset');
      if (typeof x.name !== 'string' || typeof x.account !== 'string' || !Number.isSafeInteger(x.cost) || x.cost <= 0 || !isDate(x.inServiceDate)) validation('invalid fixed asset');
      if (!Number.isSafeInteger(x.usefulLifeMonths) || x.usefulLifeMonths < 1 || x.usefulLifeMonths > 1200) validation('invalid fixed asset');
      const a: Asset = { id: uuid(), entityId: x.entityId, name: x.name, account: x.account, cost: x.cost, inServiceDate: x.inServiceDate, usefulLifeMonths: x.usefulLifeMonths };
      run('INSERT INTO fo_assets (hid, id, entity_id, ord, data) VALUES (?,?,?,?,?)', ctx.hid, a.id, a.entityId, nextOrd('fo_assets', ctx.hid), JSON.stringify(a));
      for (const p of Array.isArray(x.posted) ? x.posted : []) {
        if (!isObj(p) || typeof p.period !== 'string') validation('invalid posted period');
        run('INSERT OR IGNORE INTO fo_asset_posted (hid, asset_id, period, entry_id) VALUES (?,?,?,?)', ctx.hid, a.id, p.period, mapEntryId(ctx, p.entryId));
      }
    }
  },
});

backupParts.push({
  key: 'dividends',
  dump(ctx) {
    return all<{ data: string }>('SELECT data FROM fo_dividends WHERE hid = ? ORDER BY ord', ctx.hid).map((r) => JSON.parse(r.data));
  },
  restore(ctx, data) {
    if (data === undefined || data === null) return;
    if (!Array.isArray(data)) validation('dividends must be an array');
    for (const x of data) {
      if (!isObj(x) || typeof x.entityId !== 'string' || !isDate(x.date) || !Array.isArray(x.recipients) || !Array.isArray(x.entryIds)) validation('invalid dividend');
      const books = readBooks(ctx.hid, x.entityId);
      if (!books) validation('dividend references unknown books');
      const d = { ...x, id: uuid(), entryIds: x.entryIds.map((e: unknown) => mapEntryId(ctx, e)) };
      storeDividend(ctx, d, books.framework);
    }
  },
});

householdDeleters.push((hid) => {
  run('DELETE FROM fo_dividends WHERE hid = ?', hid);
  run('DELETE FROM fo_assets WHERE hid = ?', hid);
  run('DELETE FROM fo_asset_posted WHERE hid = ?', hid);
});

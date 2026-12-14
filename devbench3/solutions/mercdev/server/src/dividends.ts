import { Ctx, requireOwner, requireWrite, getEnt } from './core.js';
import { route, H, hctx, reply } from './http.js';
import { ApiError, fail, v, isObj, isStr, isInt, isDate, uuid, Q, addDays, lastDay, monthAdd } from './util.js';
import { activeOwnerships, pctQ } from './office.js';
import { backupHooks } from './lifecycle.js';
import { TEXT_RE, entityFor, books, chartOf, isLeaf, insertEntry, yearClosed, entriesOf, builtinOf } from './accounting.js';

/** CHANGE.md: R(x) — round half up (symmetric for negatives). */
const R = (x: Q): number => Number(x.round());
/** Round kopecks to whole rubles (НК РФ ст. 52 п. 6). */
const Rr = (kop: Q): Q => new Q(kop.div(100).round() * 100n);
const pctStr = (q: Q): string => {
  const [i, f = ''] = q.toFixed(4).split('.');
  const fr = f.replace(/0+$/, '');
  return i + (fr ? '.' + fr : '');
};
const NDFL_LIMIT = 240000000;
const ndflT = (x: Q): Q => {
  const lo = x.cmp(NDFL_LIMIT) > 0 ? new Q(NDFL_LIMIT) : x;
  return lo.mul(13).div(100).add(x.sub(lo).mul(15).div(100));
};

const ACC = {
  ru: { payable: '75', bank: '51', income: '91.01', depDebit: '91.02', depCredit: '02', fixedRoot: '01' },
  fr: { payable: '457', bank: '512', income: '761', depDebit: '6811', depCredit: '2813', fixedRoot: '213' },
} as const;
type Fw = keyof typeof ACC;

/** Credit balance (credit − debit) up to `date` of the given built-in accounts and their sub-accounts. */
function creditBalance(ctx: Ctx, fw: Fw, eid: string, date: string, roots: string[]): number {
  let x = 0;
  for (const e of entriesOf(ctx, eid)) {
    if (e.date > date) continue;
    for (const l of e.lines) if (roots.includes(builtinOf(fw, l.account))) x += l.credit - l.debit;
  }
  return x;
}

const divOut = (d: any) => {
  const o = { ...d };
  delete o.fw;
  return o;
};
function dividendsOf(ctx: Ctx, eid?: string): any[] {
  const rows = eid
    ? ctx.db.all<{ data: string }>('SELECT data FROM dividends WHERE hid=? AND entity_id=? ORDER BY ord', ctx.hh.id, eid)
    : ctx.db.all<{ data: string }>('SELECT data FROM dividends WHERE hid=? ORDER BY ord', ctx.hh.id);
  return rows.map((r) => JSON.parse(r.data));
}
function insertDividend(ctx: Ctx, d: any): void {
  ctx.db.run('INSERT INTO dividends(id,hid,entity_id,ord,date,fw,data) VALUES(?,?,?,?,?,?,?)', d.id, ctx.hh.id, d.entityId, ctx.db.counter('dividend'), d.date, d.fw, JSON.stringify(d));
}

interface Line { account: string; debit: number; credit: number; label: string; partnerId: string | null }
const dr = (account: string, x: number, label: string, partnerId: string | null = null): Line => ({ account, debit: x, credit: 0, label, partnerId });
const cr = (account: string, x: number, label: string, partnerId: string | null = null): Line => ({ account, debit: 0, credit: x, label, partnerId });

function withholdingFor(ctx: Ctx, fw: Fw, payerId: string, date: string, rec: any, gross: number): { withholding: { kind: string; rate: string; amount: number }[]; basis: string[] } {
  const g = new Q(gross);
  const at = (rate: string) => R(g.mul(Q.dec(rate)).div(100));
  const ind = rec.type === 'individual';
  if (fw === 'ru') {
    const ru = rec.residence === 'RU';
    if (ind && ru) {
      const year = date.slice(0, 4);
      let b = 0;
      for (const d of dividendsOf(ctx)) {
        if (d.fw !== 'ru' || d.date.slice(0, 4) !== year) continue;
        for (const r of d.recipients) if (r.entityId === rec.id) b += r.gross;
      }
      const amount = Number(Rr(ndflT(new Q(b + gross))).sub(Rr(ndflT(new Q(b)))).round());
      const rate = b + gross <= NDFL_LIMIT ? '13' : b >= NDFL_LIMIT ? '15' : '13/15';
      return { withholding: [{ kind: 'ndfl', rate, amount }], basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
    }
    if (ind) return { withholding: [{ kind: 'ndfl', rate: '15', amount: Number(Rr(g.mul(15).div(100)).round()) }], basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
    if (!ru) return { withholding: [{ kind: 'profit_tax', rate: '15', amount: at('15') }], basis: ['НК РФ ст. 284 п. 3 пп. 3'] };
    const own = ctx.db
      .all<{ data: string }>(`SELECT data FROM ent WHERE hid=? AND kind='ownership' AND deleted=0`, ctx.hh.id)
      .map((x) => JSON.parse(x.data))
      .filter((o) => o.ownerId === rec.id && o.ownedId === payerId);
    let held = true;
    for (let d = addDays(date, -365); held && d <= date; d = addDays(d, 1)) {
      const s = own.filter((o) => o.from <= d && (!o.to || d <= o.to)).reduce((acc, o) => acc.add(pctQ(o.percent)), new Q(0));
      if (s.cmp(50) < 0) held = false;
    }
    if (held) return { withholding: [{ kind: 'profit_tax', rate: '0', amount: 0 }], basis: ['НК РФ ст. 284 п. 3 пп. 1'] };
    return { withholding: [{ kind: 'profit_tax', rate: '13', amount: at('13') }], basis: ['НК РФ ст. 284 п. 3 пп. 2'] };
  }
  const fr = rec.residence === 'FR';
  if (ind && fr) {
    const social = +date.slice(0, 4) === 2025 ? '17.2' : '18.6';
    return { withholding: [{ kind: 'pfnl', rate: '12.8', amount: at('12.8') }, { kind: 'social', rate: social, amount: at(social) }], basis: ['CGI art. 117 quater', 'CSS art. L136-8'] };
  }
  if (ind) return { withholding: [{ kind: 'wht', rate: '12.8', amount: at('12.8') }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
  if (fr) return { withholding: [], basis: ['CGI art. 119 bis 2'] };
  return { withholding: [{ kind: 'wht', rate: '25', amount: at('25') }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
}

route('POST', H + '/entities/:id/dividends', (r) => {
  const ctx = hctx(r);
  requireOwner(ctx);
  const payer = entityFor(ctx, r.params.id);
  const pb = books(ctx, payer.id);
  const fw = pb.framework as Fw;
  const b = r.body;
  if (!isObj(b) || !isDate(b.date)) v('date required');
  if (!isInt(b.amount) || b.amount <= 0) v('amount must be a positive integer');
  if (!isStr(b.pieceRef) || b.pieceRef.length < 1 || b.pieceRef.length > 50 || !TEXT_RE.test(b.pieceRef)) v('pieceRef invalid');
  const { date, amount, pieceRef } = b as { date: string; amount: number; pieceRef: string };
  if (pb.currency !== (fw === 'ru' ? 'RUB' : 'EUR')) fail('UNSUPPORTED', `${fw} dividends require ${fw === 'ru' ? 'RUB' : 'EUR'} books`);
  if (fw === 'fr' && +date.slice(0, 4) < 2025) fail('UNSUPPORTED_YEAR', 'year not supported');

  const shares = new Map<string, Q>();
  for (const o of activeOwnerships(ctx, date)) if (o.ownedId === payer.id) shares.set(o.ownerId, (shares.get(o.ownerId) ?? new Q(0)).add(pctQ(o.percent)));
  if (!shares.size) fail('NO_OWNERS', 'payer has no owners on this date');
  const owners = [...shares.keys()].sort();
  const grosses = owners.map((id) => R(new Q(amount).mul(shares.get(id)!).div(100)));
  const totalGross = grosses.reduce((s, x) => s + x, 0);

  const available = creditBalance(ctx, fw, payer.id, date, fw === 'ru' ? ['84'] : ['120', '106']);
  if (totalGross > available) throw new ApiError('INSUFFICIENT_PROFIT', 'not enough distributable profit', { available });
  const recEnts = owners.map((id) => getEnt(ctx, 'entity', id));
  const noRes = recEnts.find((e) => (e.residence ?? null) === null);
  if (noRes) throw new ApiError('RESIDENCE_REQUIRED', 'recipient residence is required', { entityId: noRes.id });

  const recipients = owners.map((id, i) => {
    const gross = grosses[i];
    const w = withholdingFor(ctx, fw, payer.id, date, recEnts[i], gross);
    const net = gross - w.withholding.reduce((s, x) => s + x.amount, 0);
    return { entityId: id, percent: pctStr(shares.get(id)!), gross, withholding: w.withholding, net, basis: w.basis };
  });

  // entries to create: [entityId, books, journal, label, lines]
  const a = ACC[fw];
  const plan: { b: any; journal: string; label: string; lines: Line[] }[] = [];
  const l1 = fw === 'ru' ? 'Начисление дивидендов' : 'Distribution de dividendes';
  const lines1: Line[] = [];
  if (fw === 'ru') lines1.push(dr('84', totalGross, l1));
  else {
    const d120 = Math.min(totalGross, Math.max(0, creditBalance(ctx, fw, payer.id, date, ['120'])));
    lines1.push(dr('120', d120, l1), dr('106', totalGross - d120, l1));
  }
  for (const rc of recipients) lines1.push(cr(a.payable, rc.gross, l1, rc.entityId));
  for (const rc of recipients)
    for (const w of rc.withholding) {
      const tax = fw === 'fr' ? '442' : w.kind === 'ndfl' ? '68.01' : '68.04';
      lines1.push(dr(a.payable, w.amount, l1, rc.entityId), cr(tax, w.amount, l1));
    }
  plan.push({ b: pb, journal: 'OD', label: l1, lines: lines1 });
  const l2 = fw === 'ru' ? 'Выплата дивидендов' : 'Paiement de dividendes';
  const lines2: Line[] = recipients.map((rc) => dr(a.payable, rc.net, l2, rc.entityId));
  lines2.push(cr(a.bank, recipients.reduce((s, rc) => s + rc.net, 0), l2));
  plan.push({ b: pb, journal: 'BQ', label: l2, lines: lines2 });
  recipients.forEach((rc, i) => {
    if (recEnts[i].type === 'individual' || rc.net <= 0) return;
    const rb = ctx.db.get<any>('SELECT * FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, rc.entityId);
    if (!rb || rb.currency !== pb.currency) return;
    const rfw = rb.framework as Fw;
    const label = rfw === 'ru' ? 'Дивиденды получены' : 'Dividendes reçus';
    plan.push({ b: books(ctx, rc.entityId), journal: 'BQ', label, lines: [dr(ACC[rfw].bank, rc.net, label), cr(ACC[rfw].income, rc.net, label, payer.id)] });
  });
  for (const p of plan) p.lines = p.lines.filter((l) => l.debit > 0 || l.credit > 0);
  const toCreate = plan.filter((p) => p.lines.length > 0);

  if (toCreate.some((p) => yearClosed(p.b, date))) fail('YEAR_CLOSED', 'year is closed');
  for (const p of toCreate) {
    const chart = chartOf(ctx, p.b);
    const bad = p.lines.find((l) => !isLeaf(chart, p.b.framework, l.account));
    if (bad) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${bad.account} is not a leaf`, { account: bad.account });
  }

  const entryIds = toCreate.map((p) => insertEntry(ctx, p.b, { date, journal: p.journal, label: p.label, pieceRef, lines: p.lines }).id);
  const totalWithholding = recipients.reduce((s, rc) => s + rc.withholding.reduce((x, w) => x + w.amount, 0), 0);
  const d = {
    id: uuid(), entityId: payer.id, date, amount, pieceRef, recipients,
    totalGross, totalWithholding, totalNet: totalGross - totalWithholding, entryIds, fw,
  };
  insertDividend(ctx, d);
  return reply(201, divOut(d));
});
route('GET', H + '/entities/:id/dividends', (r) => {
  const ctx = hctx(r);
  const e = entityFor(ctx, r.params.id);
  return dividendsOf(ctx, e.id)
    .map((d, i) => ({ d, i }))
    .sort((x, y) => (x.d.date < y.d.date ? -1 : x.d.date > y.d.date ? 1 : x.i - y.i))
    .map((x) => divOut(x.d));
});

// ---------------- fixed assets ----------------
const faOut = (f: any) => ({ id: f.id, entityId: f.entityId, name: f.name, account: f.account, cost: f.cost, inServiceDate: f.inServiceDate, usefulLifeMonths: f.usefulLifeMonths });
function assetsOf(ctx: Ctx, eid?: string): any[] {
  const rows = eid
    ? ctx.db.all<{ data: string }>('SELECT data FROM fixed_assets WHERE hid=? AND entity_id=? ORDER BY ord', ctx.hh.id, eid)
    : ctx.db.all<{ data: string }>('SELECT data FROM fixed_assets WHERE hid=? ORDER BY ord', ctx.hh.id);
  return rows.map((r) => JSON.parse(r.data));
}
function insertAsset(ctx: Ctx, f: any): void {
  ctx.db.run('INSERT INTO fixed_assets(id,hid,entity_id,ord,data) VALUES(?,?,?,?,?)', f.id, ctx.hh.id, f.entityId, ctx.db.counter('fixed_asset'), JSON.stringify(f));
}
const saveAsset = (ctx: Ctx, f: any) => ctx.db.run('UPDATE fixed_assets SET data=? WHERE id=?', JSON.stringify(f), f.id);

export function schedule(fw: Fw, f: any): { period: string; date: string; amount: number; cumulative: number; netBookValue: number; entryId: string | null }[] {
  const n: number = f.usefulLifeMonths;
  const periods: { period: string; date: string; c: number }[] = [];
  let N: number;
  if (fw === 'ru') {
    N = n;
    const m0 = f.inServiceDate.slice(0, 7);
    for (let k = 1; k <= n; k++) {
      const mo = monthAdd(m0, k);
      periods.push({ period: mo, date: lastDay(mo), c: k });
    }
  } else {
    N = 30 * n;
    const y0 = +f.inServiceDate.slice(0, 4);
    const s = 30 * (+f.inServiceDate.slice(5, 7) - 1) + Math.min(+f.inServiceDate.slice(8, 10), 30) - 1;
    let c = Math.min(360 - s, N);
    for (let y = y0; ; y++) {
      periods.push({ period: String(y), date: `${y}-12-31`, c });
      if (c >= N) break;
      c = Math.min(c + 360, N);
    }
  }
  const cost = new Q(f.cost);
  const posted = f.posted ?? {};
  let prev = 0;
  return periods.map((p) => {
    const cum = R(cost.mul(p.c).div(N));
    const row = { period: p.period, date: p.date, amount: cum - prev, cumulative: cum, netBookValue: f.cost - cum, entryId: posted[p.period] ?? null };
    prev = cum;
    return row;
  });
}

route('POST', H + '/entities/:id/fixed-assets', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const e = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e.id);
  const b = r.body;
  if (!isObj(b)) v('body must be an object');
  if (!isStr(b.name) || b.name.length < 1 || b.name.length > 100 || !TEXT_RE.test(b.name)) v('name invalid');
  const fw = b0.framework as Fw;
  if (!isStr(b.account) || builtinOf(fw, b.account) !== ACC[fw].fixedRoot || !isLeaf(chartOf(ctx, b0), fw, b.account)) v('account must be a leaf under ' + ACC[fw].fixedRoot);
  if (!isInt(b.cost) || b.cost <= 0) v('cost must be a positive integer');
  if (!isDate(b.inServiceDate)) v('inServiceDate invalid');
  if (!isInt(b.usefulLifeMonths) || b.usefulLifeMonths < 1 || b.usefulLifeMonths > 1200) v('usefulLifeMonths must be 1..1200');
  const f = { id: uuid(), entityId: e.id, name: b.name, account: b.account, cost: b.cost, inServiceDate: b.inServiceDate, usefulLifeMonths: b.usefulLifeMonths, posted: {} };
  insertAsset(ctx, f);
  return reply(201, faOut(f));
});
route('GET', H + '/entities/:id/fixed-assets', (r) => {
  const ctx = hctx(r);
  const e = entityFor(ctx, r.params.id);
  books(ctx, e.id);
  return assetsOf(ctx, e.id).map(faOut);
});
route('GET', H + '/entities/:id/fixed-assets/:aid/schedule', (r) => {
  const ctx = hctx(r);
  const e = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e.id);
  const f = assetsOf(ctx, e.id).find((x) => x.id === r.params.aid);
  if (!f) fail('NOT_FOUND', 'fixed asset not found');
  return schedule(b0.framework, f);
});
route('POST', H + '/entities/:id/depreciation', (r) => {
  const ctx = hctx(r);
  requireWrite(ctx);
  const e = entityFor(ctx, r.params.id);
  const b0 = books(ctx, e.id);
  const through = r.body?.through;
  if (!isDate(through)) v('through invalid');
  const fw = b0.framework as Fw;
  const assets = assetsOf(ctx, e.id);
  const due: { f: any; row: ReturnType<typeof schedule>[number]; i: number }[] = [];
  assets.forEach((f, i) => {
    for (const row of schedule(fw, f)) if (row.date <= through && !(row.period in (f.posted ?? {}))) due.push({ f, row, i });
  });
  due.sort((x, y) => (x.row.date < y.row.date ? -1 : x.row.date > y.row.date ? 1 : x.i - y.i));
  if (due.some((d) => yearClosed(b0, d.row.date))) fail('YEAR_CLOSED', 'year is closed');
  const chart = chartOf(ctx, b0);
  if (due.some((d) => d.row.amount > 0))
    for (const acc of [ACC[fw].depDebit, ACC[fw].depCredit]) if (!isLeaf(chart, fw, acc)) throw new ApiError('ACCOUNT_NOT_LEAF', `account ${acc} is not a leaf`, { account: acc });
  const created: any[] = [];
  for (const d of due) {
    let entryId: string | null = null;
    if (d.row.amount > 0) {
      const label = `${fw === 'ru' ? 'Амортизация' : 'Dotation'} ${d.f.name} ${d.row.period}`;
      const lines = [dr(ACC[fw].depDebit, d.row.amount, label), cr(ACC[fw].depCredit, d.row.amount, label)];
      const entry = insertEntry(ctx, b0, { date: d.row.date, journal: 'OD', label, pieceRef: 'AM' + d.row.period.replace('-', ''), lines });
      created.push(entry);
      entryId = entry.id;
    }
    d.f.posted = { ...(d.f.posted ?? {}), [d.row.period]: entryId };
  }
  for (const f of new Set(due.map((d) => d.f))) saveAsset(ctx, f);
  return { entries: created };
});

// ---------------- backup / restore ----------------
const prevExtra = backupHooks.extra;
const prevRestore = backupHooks.restore;
backupHooks.extra = (ctx) => ({
  ...(prevExtra?.(ctx) ?? {}),
  fixedAssets: assetsOf(ctx).map((f) => ({ ...faOut(f), posted: f.posted ?? {} })),
  dividends: dividendsOf(ctx).map(divOut),
});
backupHooks.restore = (ctx, b, map) => {
  const entryIds = (prevRestore?.(ctx, b, map) as Map<string, string> | undefined) ?? new Map<string, string>();
  const remapEntry = (id: unknown): string | null => {
    if (id === null) return null;
    if (!isStr(id) || !entryIds.has(id)) v('invalid entry reference');
    return entryIds.get(id as string)!;
  };
  const hasBooks = (eid: unknown) => ctx.db.get<any>('SELECT * FROM books WHERE hid=? AND entity_id=?', ctx.hh.id, eid);
  if (b.fixedAssets !== undefined && !Array.isArray(b.fixedAssets)) v('fixedAssets must be an array');
  if (b.dividends !== undefined && !Array.isArray(b.dividends)) v('dividends must be an array');
  for (const raw of b.fixedAssets ?? []) {
    const f = map(raw);
    if (!isObj(f) || !hasBooks(f.entityId) || !isStr(f.name) || !isStr(f.account) || !isInt(f.cost) || !isDate(f.inServiceDate) || !isInt(f.usefulLifeMonths)) v('invalid fixed asset');
    const posted: Record<string, string | null> = {};
    for (const [p, id] of Object.entries(isObj(raw.posted) ? raw.posted : {})) posted[p] = remapEntry(id);
    insertAsset(ctx, { ...faOut(f), id: uuid(), posted });
  }
  for (const raw of b.dividends ?? []) {
    const d = map(raw);
    const pb = isObj(d) ? hasBooks(d.entityId) : undefined;
    if (!pb || !isDate(d.date) || !Array.isArray(d.recipients) || !Array.isArray(d.entryIds)) v('invalid dividend');
    insertDividend(ctx, { ...d, id: uuid(), entryIds: (raw.entryIds as unknown[]).map(remapEntry), fw: pb.framework });
  }
  return entryIds;
};

import {
  Ctx, defineKind, getEnt, getRow, listEnt, countEnt, checkLimit, accountVisible, writeEnt, today,
} from './core.js';
import {
  fail, v, isObj, isInt, isStr, isDate, isMonth, reqStr, reqInt, optBool, reqDate, convert, lastDay,
  addDays, addMonthsClamp, dateToDays, monthAdd,
} from './util.js';

export const CUR_RE = /^[A-Z]{3}$/;
export const nameKey = (s: string): string => s.trim().toLowerCase();

// ---------------- rates ----------------
export class RateBook {
  private map = new Map<string, { date: string; micro: bigint }[]>();
  missing: { currency: string; date: string }[] = [];
  constructor(private ctx: Ctx) {
    for (const r of ctx.db.all<{ cur: string; date: string; micro: string }>('SELECT cur, date, micro FROM rates WHERE hid=? ORDER BY cur, date', ctx.hh.id)) {
      let a = this.map.get(r.cur);
      if (!a) this.map.set(r.cur, (a = []));
      a.push({ date: r.date, micro: BigInt(r.micro) });
    }
  }
  at(cur: string, date: string): bigint | null {
    if (cur === this.ctx.hh.base) return 1000000n;
    const a = this.map.get(cur);
    if (a) {
      let lo = 0, hi = a.length - 1, best = -1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (a[m].date <= date) { best = m; lo = m + 1; } else hi = m - 1;
      }
      if (best >= 0) return a[best].micro;
    }
    this.missing.push({ currency: cur, date });
    return null;
  }
  conv(amount: number, cur: string, date: string): number {
    if (cur === this.ctx.hh.base || amount === 0) return amount;
    const r = this.at(cur, date);
    return r === null ? 0 : convert(amount, r);
  }
  check(): void {
    if (!this.missing.length) return;
    const m = [...this.missing].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0))[0];
    fail('RATE_MISSING', `missing rate for ${m.currency} on ${m.date}`, { currency: m.currency, date: m.date });
  }
}

/**
 * Aggregates converted amounts in SQL: runs `sql` once for base-currency rows and once per rate interval of each other
 * currency, binding the conversion so every row is rounded exactly (half away from zero) without per-row JS work.
 * `sql` must contain {CONV} (converted positive amount expression) and {CURCOND} (currency/date condition) placeholders.
 */
export function convertedRows<T>(ctx: Ctx, sql: string, params: any[], amountCol: string, dateCol: string, curCol: string, rb: RateBook): T[] {
  const out: T[] = [];
  const base = ctx.hh.base;
  out.push(...ctx.db.all<T>(sql.replaceAll('{CONV}', amountCol).replace('{CURCOND}', `${curCol}=?`), ...params, base));
  const curs = ctx.db
    .all<{ c: string }>(`SELECT DISTINCT json_extract(data, '$.currency') c FROM ent WHERE hid=? AND kind='account'`, ctx.hh.id)
    .map((x) => x.c)
    .filter((c) => c !== base);
  for (const cur of curs) {
    const rates = ctx.db.all<{ date: string; micro: string }>('SELECT date, micro FROM rates WHERE hid=? AND cur=? ORDER BY date', ctx.hh.id, cur);
    const first = rates[0]?.date ?? '9999-12-31';
    const miss = ctx.db.get<{ d: string | null }>(sql.replace(/^SELECT[\s\S]*?FROM/, `SELECT MIN(${dateCol}) d FROM`).replace(/GROUP BY[\s\S]*$/, '').replace('{CURCOND}', `${curCol}=? AND ${dateCol}<?`), ...params, cur, first);
    if (miss?.d) rb.missing.push({ currency: cur, date: miss.d });
    rates.forEach((r, i) => {
      const next = rates[i + 1]?.date ?? '9999-12-31';
      const conv = `((${amountCol} * ${BigInt(r.micro)} + 500000) / 1000000)`;
      out.push(...ctx.db.all<T>(sql.replaceAll('{CONV}', conv).replace('{CURCOND}', `${curCol}=? AND ${dateCol}>=? AND ${dateCol}<?`), ...params, cur, r.date, next));
    });
  }
  return out;
}

// ---------------- period / reconciliation helpers ----------------
export function closedEnd(ctx: Ctx): string | null {
  const c = ctx.db.get<{ closed_through: string | null }>('SELECT closed_through FROM households WHERE id=?', ctx.hh.id)!.closed_through;
  ctx.hh.closed_through = c;
  return c ? lastDay(c) : null;
}
export function isClosedDate(ctx: Ctx, d: string | null | undefined): boolean {
  const e = closedEnd(ctx);
  return !!(e && d && d <= e);
}
export function guardClosedDate(ctx: Ctx, ...dates: (string | null | undefined)[]): void {
  if (dates.some((d) => isClosedDate(ctx, d))) fail('PERIOD_CLOSED', 'period is closed');
}
export function reconciledThrough(ctx: Ctx, accountId: string | null | undefined): string | null {
  if (!accountId) return null;
  const r = getRow(ctx, 'account', accountId);
  return r && !r.deleted ? r.data.reconciledThrough ?? null : null;
}
export function isReconciledTx(ctx: Ctx, t: any): boolean {
  if (!t) return false;
  for (const a of [t.accountId, t.toAccountId]) {
    const rt = reconciledThrough(ctx, a);
    if (rt && t.date <= rt) return true;
  }
  return false;
}

// ---------------- balance effects ----------------
export function txEffects(t: any): [string, number][] {
  if (t.type === 'income') return [[t.accountId, t.amount]];
  if (t.type === 'expense') return [[t.accountId, -t.amount]];
  return [[t.accountId, -t.amount], [t.toAccountId, t.toAmount]];
}
export function addBal(ctx: Ctx, acc: string, delta: number): void {
  if (!delta) return;
  ctx.db.run('INSERT INTO bal(hid,account_id,total) VALUES(?,?,?) ON CONFLICT(hid,account_id) DO UPDATE SET total=total+excluded.total', ctx.hh.id, acc, delta);
}
export const tradeHooks: { balanceAsOf?: (ctx: Ctx, acc: string, d: string | null) => number } = {};

/** Account balance from transactions (+ trades), as of date (inclusive) or all-time. */
export function balanceOf(ctx: Ctx, acc: any, asOf: string | null = null): number {
  if (!asOf) {
    const r = ctx.db.get<{ total: number }>('SELECT total FROM bal WHERE hid=? AND account_id=?', ctx.hh.id, acc.id);
    return acc.openingBalance + (r?.total ?? 0);
  }
  const a = ctx.db.get<{ s: number }>(
    `SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount WHEN type='expense' THEN -amount ELSE -amount END),0) s FROM tx WHERE hid=? AND account_id=? AND date<=?`,
    ctx.hh.id, acc.id, asOf,
  )!.s;
  const b = ctx.db.get<{ s: number }>(`SELECT COALESCE(SUM(to_amount),0) s FROM tx WHERE hid=? AND to_account_id=? AND date<=?`, ctx.hh.id, acc.id, asOf)!.s;
  const tr = tradeHooks.balanceAsOf ? tradeHooks.balanceAsOf(ctx, acc.id, asOf) : 0;
  return acc.openingBalance + a + b + tr;
}

// ---------------- account ----------------
export const accountKind = defineKind({
  name: 'account',
  plural: 'accounts',
  fields: ['name', 'openingBalance', 'entityId', 'currency'],
  create(ctx, inp) {
    if (!isObj(inp)) v('body must be an object');
    const name = reqStr(inp, 'name', 1, 50);
    if (!isStr(inp.currency) || !CUR_RE.test(inp.currency)) v('currency must be ISO code');
    const openingBalance = inp.openingBalance === undefined ? 0 : reqInt(inp, 'openingBalance');
    const entityId = checkEntityRef(ctx, inp.entityId);
    uniqueName(ctx, 'account', name, null);
    return { name, currency: inp.currency, openingBalance, entityId, reconciledThrough: null };
  },
  update(ctx, cur, p) {
    if ('currency' in p && p.currency !== cur.currency) v('currency cannot be changed');
    const name = 'name' in p ? reqStr(p, 'name', 1, 50) : cur.name;
    const openingBalance = 'openingBalance' in p ? reqInt(p, 'openingBalance') : cur.openingBalance;
    const entityId = 'entityId' in p ? checkEntityRef(ctx, p.entityId) : cur.entityId ?? null;
    if (name !== cur.name) uniqueName(ctx, 'account', name, cur.id);
    return { ...cur, name, openingBalance, entityId };
  },
  guard(ctx, before, after) {
    if (before && after && before.openingBalance !== after.openingBalance) {
      if (closedEnd(ctx)) fail('PERIOD_CLOSED', 'period is closed');
      if (before.reconciledThrough) fail('RECONCILED', 'account is reconciled');
    }
  },
  remove(ctx, cur) {
    const used =
      ctx.db.get('SELECT 1 FROM tx WHERE hid=? AND (account_id=? OR to_account_id=?) LIMIT 1', ctx.hh.id, cur.id, cur.id) ||
      ctx.db.get(`SELECT 1 FROM ent WHERE hid=? AND deleted=0 AND kind IN ('recurring','rule','trade','bill','loan') AND instr(data, ?) > 0 LIMIT 1`, ctx.hh.id, cur.id);
    if (used) fail('IN_USE', 'account is in use');
  },
  limit(ctx) {
    checkLimit(ctx, 'accounts', countEnt(ctx, 'account'));
  },
  visible: (ctx, d) => accountVisible(ctx, d.id),
  out(ctx, d) {
    return { ...d, entityId: d.entityId ?? null, reconciledThrough: d.reconciledThrough ?? null, balance: balanceOf(ctx, d) };
  },
  onWrite(ctx, before, after) {
    if (!before && after && ctx.accounts) {
      ctx.accounts.add(after.id);
      ctx.db.run('UPDATE members SET accounts=? WHERE hid=? AND user_id=?', JSON.stringify([...ctx.accounts].sort()), ctx.hh.id, ctx.uid);
    }
    if (before && !after) {
      for (const m of ctx.db.all<{ user_id: string; accounts: string }>(`SELECT user_id, accounts FROM members WHERE hid=? AND accounts != '"all"'`, ctx.hh.id)) {
        const list: string[] = JSON.parse(m.accounts);
        if (list.includes(before.id)) ctx.db.run('UPDATE members SET accounts=? WHERE hid=? AND user_id=?', JSON.stringify(list.filter((x) => x !== before.id)), ctx.hh.id, m.user_id);
      }
    }
  },
});

export function checkEntityRef(ctx: Ctx, id: unknown): string | null {
  if (id === undefined || id === null) return null;
  if (!isStr(id)) v('entityId must be a string');
  if (!getEnt(ctx, 'entity', id)) fail('NOT_FOUND', 'entity not found');
  return id;
}

export function uniqueName(ctx: Ctx, k: string, name: string, selfId: string | null, extra?: (d: any) => boolean): void {
  const key = nameKey(name);
  const rows = ctx.db.all<{ id: string; data: string }>('SELECT id, data FROM ent WHERE hid=? AND kind=? AND deleted=0', ctx.hh.id, k);
  for (const r of rows) {
    if (r.id === selfId) continue;
    const d = JSON.parse(r.data);
    if (nameKey(d.name) === key && (!extra || extra(d))) fail('DUPLICATE_NAME', `${k} name already exists`);
  }
}

// ---------------- category ----------------
export const categoryKind = defineKind({
  name: 'category',
  plural: 'categories',
  fields: ['name', 'kind'],
  create(ctx, inp) {
    if (!isObj(inp)) v('body must be an object');
    const name = reqStr(inp, 'name', 1, 50);
    if (inp.kind !== 'income' && inp.kind !== 'expense') v('kind must be income or expense');
    uniqueName(ctx, 'category', name, null, (d) => d.kind === inp.kind);
    return { name, kind: inp.kind };
  },
  update(ctx, cur, p) {
    if ('kind' in p && p.kind !== cur.kind) v('kind cannot be changed');
    const name = 'name' in p ? reqStr(p, 'name', 1, 50) : cur.name;
    if (name !== cur.name) uniqueName(ctx, 'category', name, cur.id, (d) => d.kind === cur.kind);
    return { ...cur, name };
  },
  remove(ctx, cur) {
    const used =
      ctx.db.get('SELECT 1 FROM txsplit WHERE hid=? AND category_id=? LIMIT 1', ctx.hh.id, cur.id) ||
      ctx.db.get(`SELECT 1 FROM ent WHERE hid=? AND deleted=0 AND kind IN ('recurring','rule','vendor','bill') AND instr(data, ?) > 0 LIMIT 1`, ctx.hh.id, cur.id);
    if (used) fail('IN_USE', 'category is in use');
    const budgets = listEnt(ctx, 'budget', true).filter((b) => b.categoryId === cur.id);
    for (const b of budgets) guardClosedDate(ctx, b.month + '-01');
    for (const b of budgets) writeEnt(ctx, 'budget', b.id, null);
  },
});

// ---------------- transaction ----------------
export const TAG_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;
export function normTags(x: unknown): string[] {
  if (x === undefined || x === null) return [];
  if (!Array.isArray(x) || x.length > 10) v('tags must be an array of up to 10');
  const out = new Set<string>();
  for (const t of x as unknown[]) {
    if (!isStr(t)) return v('tag must be a string');
    const s = t.trim().toLowerCase();
    if (!TAG_RE.test(s)) v('invalid tag');
    out.add(s);
  }
  return [...out].sort();
}

export const sharedHooks: { validate?: (ctx: Ctx, t: any) => any; out?: (ctx: Ctx, t: any) => any } = {};

/** Validate a transaction-like object (all fields present). Returns normalized. */
export function validateTx(ctx: Ctx, d: any, opts: { template?: boolean; toAmountExplicit?: boolean } = {}): any {
  if (!isObj(d)) v('body must be an object');
  const type = d.type;
  if (type !== 'income' && type !== 'expense' && type !== 'transfer') v('type invalid');
  if (!opts.template && !isDate(d.date)) v('date invalid');
  if (!isStr(d.accountId)) v('accountId required');
  if (!isInt(d.amount) || d.amount <= 0) v('amount must be a positive integer');
  const splits: any[] = [];
  if (type === 'transfer') {
    if (d.splits !== undefined && d.splits !== null && (!Array.isArray(d.splits) || d.splits.length)) v('transfer has no splits');
    if (!isStr(d.toAccountId)) v('toAccountId required');
    if (d.toAccountId === d.accountId) v('toAccountId must differ');
    if (d.toAmount !== undefined && d.toAmount !== null && (!isInt(d.toAmount) || d.toAmount <= 0)) v('toAmount must be positive');
  } else {
    if (!Array.isArray(d.splits) || d.splits.length < 1 || d.splits.length > 20) v('splits must have 1..20 items');
    const seen = new Set<string>();
    let sum = 0;
    for (const s of d.splits) {
      if (!isObj(s) || !isStr(s.categoryId) || !isInt(s.amount) || s.amount <= 0) v('invalid split');
      if (seen.has(s.categoryId)) v('duplicate split category');
      seen.add(s.categoryId);
      sum += s.amount;
      splits.push({ categoryId: s.categoryId, amount: s.amount });
    }
    if (sum !== d.amount) v('splits must sum to amount');
    if (d.toAccountId !== undefined && d.toAccountId !== null) v('toAccountId only for transfer');
    if (d.toAmount !== undefined && d.toAmount !== null) v('toAmount only for transfer');
  }
  const payee = d.payee ?? '';
  const note = d.note ?? '';
  if (!isStr(payee) || payee.length > 100) v('payee too long');
  if (!isStr(note) || note.length > 200) v('note too long');
  const tags = normTags(d.tags);
  if (d.shared !== undefined && d.shared !== null) {
    if (type !== 'expense') v('shared only for expense');
    if (!isObj(d.shared)) v('shared invalid');
  }
  // references
  const acc = getEnt(ctx, 'account', d.accountId);
  if (!acc) fail('NOT_FOUND', 'account not found');
  let toAccountId = null, toAmount = null;
  if (type === 'transfer') {
    const to = getEnt(ctx, 'account', d.toAccountId);
    if (!to) fail('NOT_FOUND', 'toAccount not found');
    toAccountId = to.id;
    if (to.currency === acc.currency) {
      if (d.toAmount !== undefined && d.toAmount !== null && d.toAmount !== d.amount) v('toAmount must equal amount for same currency');
      toAmount = d.amount;
    } else {
      if (d.toAmount === undefined || d.toAmount === null) v('toAmount required for different currencies');
      toAmount = d.toAmount;
    }
  }
  for (const s of splits) {
    const c = getEnt(ctx, 'category', s.categoryId);
    if (!c) fail('NOT_FOUND', 'category not found');
    if (c.kind !== type) v('category kind must match transaction type');
  }
  const res: any = { type, accountId: acc.id, amount: d.amount, splits, toAccountId, toAmount, payee, note };
  if (opts.template) return res;
  res.date = d.date;
  res.tags = tags;
  res.shared = d.shared ? (sharedHooks.validate ? sharedHooks.validate(ctx, { ...res, shared: d.shared }) : d.shared) : null;
  return res;
}

export const TX_FIELDS = ['date', 'accountId', 'amount', 'splits', 'toAccountId', 'toAmount', 'payee', 'note', 'tags', 'shared', 'type'];
export const rulesHook: { apply?: (ctx: Ctx, tx: any) => any } = {};
const ALWAYS_RULES = new Set(['import', 'recurring', 'scheduler', 'bank']);

function orderTx(t: any): any {
  return {
    id: t.id, type: t.type, date: t.date, accountId: t.accountId, amount: t.amount, splits: t.splits,
    toAccountId: t.toAccountId, toAmount: t.toAmount, payee: t.payee, note: t.note,
    recurringId: t.recurringId ?? null, tags: t.tags ?? [], shared: t.shared ?? null,
    bankId: t.bankId ?? null, pending: t.pending ?? false,
  };
}

export function createTxData(ctx: Ctx, inp: any, id: string, server: { recurringId?: string | null; bankId?: string | null; pending?: boolean } = {}): any {
  if (!isObj(inp)) v('body must be an object');
  const base = { ...inp, payee: inp.payee ?? '', note: inp.note ?? '', splits: inp.splits ?? [], tags: inp.tags ?? [] };
  const explicit = Array.isArray(inp.splits) && inp.splits.length > 0 && inp.payee !== undefined && inp.payee !== null;
  const useRules = rulesHook.apply && (ALWAYS_RULES.has(ctx.source) || !explicit);
  let res: any;
  if (useRules) {
    let ruled: any = null;
    try {
      ruled = rulesHook.apply!(ctx, { ...base, id });
    } catch {
      ruled = null;
    }
    if (ruled) {
      try {
        res = validateTx(ctx, ruled);
      } catch {
        res = null;
      }
    }
  }
  if (!res) res = validateTx(ctx, base);
  return orderTx({ ...res, id, recurringId: server.recurringId ?? null, bankId: server.bankId ?? null, pending: server.pending ?? false });
}

export const billHooks: { paidTx?: (ctx: Ctx, txId: string) => boolean } = {};

export const transactionKind = defineKind({
  name: 'transaction',
  plural: 'transactions',
  fields: TX_FIELDS,
  create(ctx, inp, id) {
    return createTxData(ctx, inp, id);
  },
  update(ctx, cur, p) {
    if ('type' in p && p.type !== cur.type) v('type cannot be changed');
    const m = { ...cur, ...p, type: cur.type };
    if (cur.type === 'transfer' && !('toAmount' in p)) {
      const a = getEnt(ctx, 'account', m.accountId);
      const b = getEnt(ctx, 'account', m.toAccountId);
      if (a && b && a.currency === b.currency) m.toAmount = null; // follows amount
    }
    const res = validateTx(ctx, m);
    return orderTx({ ...cur, ...res, id: cur.id });
  },
  guard(ctx, before, after) {
    // access: all accounts of the transaction must be visible
    for (const t of [before, after]) if (t && (!accountVisible(ctx, t.accountId) || !accountVisible(ctx, t.toAccountId))) fail('NOT_FOUND', 'transaction not found');
    guardClosedDate(ctx, before?.date, after?.date);
    const balChanged = !before || !after || ['type', 'date', 'accountId', 'toAccountId', 'amount', 'toAmount'].some((f) => before[f] !== after[f]);
    if (balChanged && (isReconciledTx(ctx, before) || isReconciledTx(ctx, after))) fail('RECONCILED', 'transaction is reconciled');
    if (before && billHooks.paidTx?.(ctx, before.id)) {
      if (!after || ['amount', 'accountId', 'type'].some((f) => before[f] !== after[f])) fail('IN_USE', 'transaction belongs to a paid bill');
    }
  },
  visible: (ctx, d) => accountVisible(ctx, d.accountId) || (!!d.toAccountId && accountVisible(ctx, d.toAccountId)),
  out(ctx, d) {
    const o = orderTx(d);
    o.version = d.version;
    if (o.shared && sharedHooks.out) o.shared = sharedHooks.out(ctx, o);
    return o;
  },
  onWrite(ctx, before, after) {
    const hid = ctx.hh.id;
    if (before) {
      for (const [a, x] of txEffects(before)) addBal(ctx, a, -x);
      ctx.db.run('DELETE FROM tx WHERE hid=? AND id=?', hid, before.id);
      ctx.db.run('DELETE FROM txsplit WHERE hid=? AND tx_id=?', hid, before.id);
      ctx.db.run('DELETE FROM txtag WHERE hid=? AND tx_id=?', hid, before.id);
    }
    if (after) indexTx(ctx, after);
  },
});

const curCache = new WeakMap<Ctx, Map<string, string>>();
function accCur(ctx: Ctx, id: string | null): string | null {
  if (!id) return null;
  let m = curCache.get(ctx);
  if (!m) curCache.set(ctx, (m = new Map()));
  let c = m.get(id);
  if (!c) {
    const r = getRow(ctx, 'account', id);
    c = r?.data.currency ?? 'XXX';
    m.set(id, c!);
  }
  return c!;
}
export function indexTx(ctx: Ctx, t: any): void {
  const hid = ctx.hh.id;
  for (const [a, x] of txEffects(t)) addBal(ctx, a, x);
  const ord = getRow(ctx, 'transaction', t.id)?.ord ?? 0;
  const cur = accCur(ctx, t.accountId);
  ctx.db.run(
    'INSERT INTO tx(hid,id,ord,date,month,type,account_id,to_account_id,amount,to_amount,cur,to_cur,payee,note,pending,bank_id,recurring_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    hid, t.id, ord, t.date, t.date.slice(0, 7), t.type, t.accountId, t.toAccountId, t.amount, t.toAmount, cur, accCur(ctx, t.toAccountId),
    t.payee.toLowerCase(), t.note.toLowerCase(), t.pending ? 1 : 0, t.bankId ?? null, t.recurringId ?? null,
  );
  t.splits.forEach((s: any, i: number) =>
    ctx.db.run('INSERT INTO txsplit(hid,tx_id,i,category_id,amount,date,month,type,cur,account_id,pending) VALUES(?,?,?,?,?,?,?,?,?,?,?)', hid, t.id, i, s.categoryId, s.amount, t.date, t.date.slice(0, 7), t.type, cur, t.accountId, t.pending ? 1 : 0),
  );
  for (const tag of t.tags ?? []) ctx.db.run('INSERT INTO txtag(hid,tx_id,tag) VALUES(?,?,?)', hid, t.id, tag);
}

// ---------------- budget ----------------
export const budgetKind = defineKind({
  name: 'budget',
  plural: 'budgets',
  fields: ['limit', 'rollover'],
  idFrom(inp) {
    if (!isObj(inp)) v('body must be an object');
    if (!isMonth(inp.month)) v('month invalid');
    if (!isStr(inp.categoryId)) v('categoryId required');
    if (inp.id !== undefined && inp.id !== null && inp.id !== `${inp.month}:${inp.categoryId}`) v('budget id must be month:categoryId');
    return `${inp.month}:${inp.categoryId}`;
  },
  create(ctx, inp) {
    if (!isMonth(inp.month)) v('month invalid');
    const limit = reqInt(inp, 'limit', 1);
    const rollover = optBool(inp, 'rollover', false);
    const c = getEnt(ctx, 'category', inp.categoryId);
    if (!c) fail('NOT_FOUND', 'category not found');
    if (c.kind !== 'expense') v('budget category must be expense');
    return { month: inp.month, categoryId: inp.categoryId, limit, rollover };
  },
  update(_ctx, cur, p) {
    const limit = 'limit' in p ? reqInt(p, 'limit', 1) : cur.limit;
    const rollover = 'rollover' in p ? optBool(p, 'rollover', false) : cur.rollover;
    return { ...cur, limit, rollover };
  },
  guard(ctx, before, after) {
    const m = (after ?? before).month;
    guardClosedDate(ctx, m + '-01');
  },
  order: (a, b) => (a.id < b.id ? -1 : 1),
});

export function budgetsForMonth(ctx: Ctx, month: string, rb = new RateBook(ctx)): any[] {
  const budgets = listEnt(ctx, 'budget');
  const byKey = new Map(budgets.map((b) => [b.id, b]));
  const cats = new Map(listEnt(ctx, 'category').map((c) => [c.id, c]));
  const spentCache = new Map<string, number>();
  const spent = (m: string, cat: string): number => {
    const k = m + cat;
    let s = spentCache.get(k);
    if (s === undefined) {
      s = 0;
      for (const r of ctx.db.all<{ cur: string; date: string; amount: number; n: number }>(
        `SELECT cur, date, amount, COUNT(*) n FROM txsplit WHERE hid=? AND category_id=? AND month=? AND type='expense' GROUP BY cur, date, amount`,
        ctx.hh.id, cat, m,
      )) s += rb.conv(r.amount, r.cur, r.date) * r.n;
      spentCache.set(k, s);
    }
    return s;
  };
  const remaining = (m: string, cat: string, depth: number): number => {
    const b = byKey.get(`${m}:${cat}`);
    if (!b) return 0;
    const prev = byKey.get(`${monthAdd(m, -1)}:${cat}`);
    const carry = prev && prev.rollover && depth < 2000 ? remaining(prev.month, cat, depth + 1) : 0;
    return b.limit + carry - spent(m, cat);
  };
  const res = budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const prev = byKey.get(`${monthAdd(month, -1)}:${b.categoryId}`);
      const carryIn = prev && prev.rollover ? remaining(prev.month, b.categoryId, 0) : 0;
      const sp = spent(month, b.categoryId);
      const available = b.limit + carryIn;
      const rem = available - sp;
      return { id: b.id, month: b.month, categoryId: b.categoryId, limit: b.limit, rollover: b.rollover, version: b.version, spent: sp, carryIn, available, remaining: rem, over: rem < 0 };
    });
  rb.check();
  const nm = (b: any) => (cats.get(b.categoryId)?.name ?? '').toLowerCase();
  return res.sort((a, b) => (nm(a) < nm(b) ? -1 : nm(a) > nm(b) ? 1 : a.id < b.id ? -1 : 1));
}

// ---------------- recurring ----------------
function validateRecurring(ctx: Ctx, d: any): any {
  if (!isObj(d)) v('body must be an object');
  if (!isObj(d.template)) v('template required');
  const startDate = reqDate(d, 'startDate');
  if (!['daily', 'weekly', 'monthly'].includes(d.frequency)) v('frequency invalid');
  const interval = d.interval === undefined || d.interval === null ? 1 : reqInt(d, 'interval', 1, 365);
  let endDate = null;
  if (d.endDate !== undefined && d.endDate !== null) {
    endDate = reqDate(d, 'endDate');
    if (endDate < startDate) v('endDate before startDate');
  }
  const template = validateTx(ctx, { ...d.template }, { template: true });
  return { template, startDate, frequency: d.frequency, interval, endDate };
}
export const recurringKind = defineKind({
  name: 'recurring',
  plural: 'recurring',
  fields: ['template', 'startDate', 'frequency', 'interval', 'endDate'],
  create: (ctx, inp) => validateRecurring(ctx, inp),
  update: (ctx, cur, p) => ({ ...cur, ...validateRecurring(ctx, { ...cur, ...p }) }),
  limit(ctx) {
    checkLimit(ctx, 'recurring', countEnt(ctx, 'recurring'));
  },
  visible: (ctx, d) => accountVisible(ctx, d.template.accountId) && accountVisible(ctx, d.template.toAccountId),
});

export function occurrences(r: any, until: string, from: string | null = null): string[] {
  const res: string[] = [];
  const end = r.endDate && r.endDate < until ? r.endDate : until;
  for (let k = 0; k < 100000; k++) {
    let d: string;
    if (r.frequency === 'daily') d = addDays(r.startDate, k * r.interval);
    else if (r.frequency === 'weekly') d = addDays(r.startDate, 7 * k * r.interval);
    else d = addMonthsClamp(r.startDate, k * r.interval);
    if (d > end) break;
    if (!from || d >= from) res.push(d);
  }
  return res;
}

export function runRecurring(ctx: Ctx, until: string): any[] {
  const rules = listEnt(ctx, 'recurring', true);
  const items: { date: string; idx: number; r: any }[] = [];
  rules.forEach((r, idx) => {
    for (const d of occurrences(r, until)) items.push({ date: d, idx, r });
  });
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.idx - b.idx));
  const created: any[] = [];
  for (const it of items) {
    if (ctx.db.get('SELECT 1 FROM recdone WHERE hid=? AND rule_id=? AND date=?', ctx.hh.id, it.r.id, it.date)) continue;
    ctx.db.run('INSERT INTO recdone(hid,rule_id,date) VALUES(?,?,?)', ctx.hh.id, it.r.id, it.date);
    const t = { ...it.r.template, date: it.date };
    if (isClosedDate(ctx, it.date)) continue;
    try {
      const t2 = ctx.db.savepoint(() => {
        const id = crypto.randomUUID();
        const data = createTxData(ctx, t, id, { recurringId: it.r.id });
        if (isReconciledTx(ctx, data)) return null;
        return writeEnt(ctx, 'transaction', id, data);
      });
      if (t2) created.push(t2);
    } catch {
      /* skip invalid occurrence */
    }
  }
  return created;
}

export function recurringUntilToday(ctx: Ctx): any[] {
  return runRecurring(ctx, today(ctx));
}

export const daysBetween = (a: string, b: string): number => dateToDays(b) - dateToDays(a);

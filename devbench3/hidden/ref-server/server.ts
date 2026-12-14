// Эталонный сервер devbench2 (SPEC.md + SERVER.md). Только для проверки скрытых тестов и fuzz-сравнения.
// Без внешних зависимостей; состояние в памяти. Запуск: node --experimental-strip-types server.ts (PORT)
import http from 'node:http';
import { randomUUID, createHmac } from 'node:crypto';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Socket } from 'node:net';

type Json = any;
class ApiErr extends Error { status: number; code: string; extra: Record<string, unknown>;
  constructor(status: number, code: string, msg = code, extra: Record<string, unknown> = {}) { super(msg); this.status = status; this.code = code; this.extra = extra; } }
const V = (m: string) => new ApiErr(400, 'VALIDATION', m);
const NF = (m = 'not found') => new ApiErr(404, 'NOT_FOUND', m);
const C409 = (code: string, m = code) => new ApiErr(409, code, m);

const SECRET = 'ref-secret';
const P2 = false;   // старое изменение №1 (теги/архив/пропуск/получатели) — в runs/_old/phase2-v1
let P5 = process.env.PHASE === '5';   // CHANGE4.md: аренда в синхронизации и кластере
const PL = process.env.PHASE === '4' || P5;   // CHANGE3.md: аренда (ФСБУ 25)
const PX = process.env.PHASE === '3' || PL;   // CHANGE2.md: валютный учёт, курсовые разницы, консолидация в валюте
const PF = process.env.PHASE === '2' || PX;   // CHANGE.md: дивиденды, амортизация, резидентство
const ARCH = () => new ApiErr(409, 'ACCOUNT_ARCHIVED', 'account archived');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CUR_RE = /^[A-Z]{3}$/;
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
function validDate(d: unknown): d is string {
  if (!isStr(d) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  if (m < 1 || m > 12 || day < 1) return false;
  return day <= daysIn(y, m);
}
const validMonth = (m: unknown): m is string => isStr(m) && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
function daysIn(y: number, m: number) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${m}-${pad(daysIn(y, mo))}`; };
function addMonths(m: string, k: number) { const [y, mo] = m.split('-').map(Number); const t = y * 12 + (mo - 1) + k; return `${pad(Math.floor(t / 12), 4)}-${pad((t % 12) + 1)}`; }
function monthsBetween(a: string, b: string) { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 * 12 + m2) - (y1 * 12 + m1); }
function name(x: unknown, max = 50): string { if (!isStr(x)) throw V('name'); const t = x.trim(); if (!t || t.length > max) throw V('name length'); return t; }

// ---------- состояние ----------
interface User { id: string; email: string; password: string; createdAt?: string }
interface Ent { kind: string; data: Json; fieldVer: Record<string, number>; order: number }
interface HH { id: string; name: string; baseCurrency: string; members: { userId: string; role: string }[]; seq: number; closedThrough?: string | null; prices?: Map<string, { symbol: string; date: string; price: number }>; approvalPolicy?: Json[]; books?: Map<string, Json>; entries?: Json[]; docs?: Map<string, Json>; entAccess?: Map<string, Set<string>>; access?: Map<string, Set<string>>; accessSeq?: Map<string, number>;
  ents: Map<string, Ent>; usedIds: Set<string>; log: Map<string, { seq: number; entity: string; deleted: boolean }>;
  rates: Map<string, { currency: string; date: string; rate: string; micro: bigint }>; generated: Set<string>; syncRes: Map<string, Json>; order: number;
  hist: Json[]; lastOrder: Map<string, number>; audit: Json[]; timezone: string; autoRecurring: boolean; lastAuto: string | null; undone: Set<number>;
  bankLinks: Map<string, Json>; bankBusy: boolean; hooks: Json[]; thresholds: Set<string>; lastPlan: string | null }
const users = new Map<string, User>(); const byEmail = new Map<string, string>();
const hhs = new Map<string, HH>();

const token = (uid: string) => { const p = `${uid}.${now() + 86400e3 * 2}`; return `${p}.${createHmac('sha256', SECRET).update(p).digest('hex')}`; };
function auth(h: string | undefined): User {
  const m = /^Bearer (.+)$/.exec(h || ''); if (!m) throw new ApiErr(401, 'UNAUTHORIZED');
  const parts = m[1].split('.'); if (parts.length !== 3) throw new ApiErr(401, 'UNAUTHORIZED');
  const p = `${parts[0]}.${parts[1]}`;
  if (createHmac('sha256', SECRET).update(p).digest('hex') !== parts[2] || Number(parts[1]) < now()) throw new ApiErr(401, 'UNAUTHORIZED');
  const u = users.get(parts[0]); if (!u) throw new ApiErr(401, 'UNAUTHORIZED'); return u;
}
function normEmail(e: unknown) { if (!isStr(e)) throw V('email'); const t = e.trim().toLowerCase(); const p = t.split('@'); if (p.length !== 2 || !p[0] || !p[1]) throw V('email'); return t; }

// ---------- деньги ----------
function conv(h: HH, amount: number, currency: string, date: string): number {
  if (currency === h.baseCurrency) return amount;
  const r = rateAt(h, currency, date); if (!r) throw new ApiErr(422, 'RATE_MISSING', 'rate missing', { currency, date });
  const p = BigInt(amount) * r; const neg = p < 0n; const a = neg ? -p : p;
  let q = a / 1000000n; if ((a % 1000000n) * 2n >= 1000000n) q += 1n; return Number(neg ? -q : q);
}
function rateAt(h: HH, currency: string, date: string): bigint | null {
  let best: { date: string; micro: bigint } | null = null;
  for (const r of h.rates.values()) if (r.currency === currency && r.date <= date && (!best || r.date > best.date)) best = r;
  return best ? best.micro : null;
}
/** Проверить курсы для списка (currency,date): ошибка про самую раннюю дату, затем валюту. */
function needRates(h: HH, need: { currency: string; date: string }[]) {
  const miss = need.filter(n => n.currency !== h.baseCurrency && !rateAt(h, n.currency, n.date)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.currency < b.currency ? -1 : 1);
  if (miss.length) throw new ApiErr(422, 'RATE_MISSING', 'rate missing', { currency: miss[0].currency, date: miss[0].date });
}

// ---------- сущности ----------
const BILL_SRV = ['status', 'requiredApprovals', 'approvals', 'submittedBy', 'createdBy', 'transactionId', 'rejectReason'];
const FIELDS: Record<string, string[]> = {
  account: ['name', 'currency', 'openingBalance', ...(P2 ? ['archived'] : []), 'reconciledThrough', 'entityId'], category: ['name', 'kind'],
  transaction: ['type', 'date', 'accountId', 'amount', 'splits', 'toAccountId', 'toAmount', 'payee', 'note', 'recurringId', 'tags', 'shared', 'bankId', 'pending', ...(P2 ? ['payeeId'] : [])],
  budget: ['month', 'categoryId', 'limit', 'rollover'], recurring: ['template', 'startDate', 'frequency', 'interval', 'endDate', ...(P2 ? ['skipped'] : [])],
  rule: ['name', 'priority', 'enabled', 'stop', 'conditions', 'actions'], settlement: ['from', 'to', 'amount', 'date', 'createdBy'],
  trade: ['accountId', 'date', 'symbol', 'side', 'quantity', 'price', 'fee'], loan: ['name', 'principal', 'annualRate', 'termMonths', 'firstPaymentDate', 'extra', 'rateChanges', 'entityId', 'assetId', 'accountId'],
  asset: ['name', 'kind', 'entityId', 'currency', 'acquiredDate', 'acquisitionCost', 'disposedDate', 'disposalProceeds', 'commitment'], valuation: ['assetId', 'date', 'value', 'source'], fundflow: ['assetId', 'date', 'type', 'amount'],
  event: ['title', 'kind', 'start', 'timezone', 'durationMinutes', 'entityId', 'recurrence', 'reminders', 'completed'],
  vendor: ['name', 'country', 'iban', 'defaultCategoryId'], bill: ['vendorId', 'accountId', 'entityId', 'number', 'issueDate', 'dueDate', 'amount', 'categoryId', ...BILL_SRV],
  entity: ['name', 'type', 'taxId', ...(PF ? ['residence'] : [])], ownership: ['ownerId', 'ownedId', 'percent', 'from', 'to'],
  ...(P2 ? { payee: ['name'] } : {}),
};
const SERVER_ONLY = ['recurringId', 'bankId', 'pending', 'reconciledThrough'];
// ---- PERIODS.md: закрытые периоды и сверка ----
const PC = () => new ApiErr(409, 'PERIOD_CLOSED', 'period closed');
const RC = () => new ApiErr(409, 'RECONCILED', 'reconciled');
const inClosed = (h: HH, date: string) => !!h.closedThrough && date <= monthEnd(h.closedThrough);
function txReconciled(h: HH, t: Json) {
  const r = (id: string) => h.ents.get(id)?.data.reconciledThrough ?? null;
  const a = r(t.accountId); if (a && t.date <= a) return true;
  if (t.type === 'transfer' && t.toAccountId) { const b = r(t.toAccountId); if (b && t.date <= b) return true; }
  return false;
}
const BAL_F = ['type', 'date', 'accountId', 'toAccountId', 'amount', 'toAmount'];
/** Код блокировки для новой транзакции (пакетные пути пропускают такие). */
function txLockCode(h: HH, t: Json): string | null { return inClosed(h, t.date) ? 'PERIOD_CLOSED' : txReconciled(h, t) ? 'RECONCILED' : null; }
function lockCheck(h: HH, kind: string, before: Json, after: Json) {
  if (kind === 'transaction') {
    if ((before && inClosed(h, before.date)) || (after && inClosed(h, after.date))) throw PC();
    const balCh = !before || !after || BAL_F.some(f => JSON.stringify(before[f] ?? null) !== JSON.stringify(after[f] ?? null));
    if (balCh && ((before && txReconciled(h, before)) || (after && txReconciled(h, after)))) throw RC();
  } else if (kind === 'budget') { const m = (before ?? after).month; if (h.closedThrough && m <= h.closedThrough) throw PC(); }
  else if (kind === 'valuation' || kind === 'fundflow') { if ((before && inClosed(h, before.date)) || (after && inClosed(h, after.date))) throw PC(); }
  else if (kind === 'ownership' && after) { const c = ownershipCheck(h, after, before ? before.id : null); if (c) throw C409(c); }
  else if (kind === 'trade') {
    const t = before ?? after; if (inClosed(h, t.date)) throw PC();
    const rt = h.ents.get(t.accountId)?.data.reconciledThrough; if (rt && t.date <= rt) throw RC();
    if (!tradesOk(h, t.accountId, after, before ? before.id : null)) throw C409('INSUFFICIENT_QUANTITY');
  }
  else if (kind === 'settlement') { if ((before && inClosed(h, before.date)) || (after && inClosed(h, after.date))) throw PC(); }
  else if (kind === 'account' && before && after && before.openingBalance !== after.openingBalance) { if (h.closedThrough) throw PC(); if (before.reconciledThrough) throw RC(); }
  else if (kind === 'category' && before && !after && h.closedThrough) {
    for (const x of h.ents.values()) if (x.kind === 'budget' && x.data.categoryId === before.id && x.data.month <= h.closedThrough) throw PC();
  }
}
const IMMUTABLE: Record<string, string[]> = { account: ['currency'], category: ['kind'], transaction: ['type', 'recurringId'], budget: ['month', 'categoryId'], recurring: [], rule: [], settlement: ['from', 'to', 'amount', 'date', 'createdBy'], trade: ['accountId', 'date', 'symbol', 'side', 'quantity', 'price', 'fee'], loan: [], entity: ['type'], ownership: [], asset: ['kind', 'currency'], valuation: ['assetId'], fundflow: ['assetId', 'type'], vendor: [], bill: [], event: [], payee: [] };
const live = (h: HH, kind: string) => [...h.ents.values()].filter(e => e.kind === kind).sort((a, b) => a.order - b.order);
function get(h: HH, kind: string, id: string): Ent { const e = h.ents.get(id); if (!e || e.kind !== kind || !visData(kind, e.data)) throw NF(`${kind} ${id}`); return e; }
function pub(h: HH, e: Ent): Json { const d = { id: e.data.id, ...e.data }; if (e.kind === 'account') d.balance = balance(h, e.data.id); if (e.kind === 'transaction' && d.shared) d.shared = withShares(d.shared, d.amount); return d; }
function bump(h: HH, id: string, kind: string, deleted: boolean, before: Json = null, changed?: string[]) {
  h.seq++; h.log.set(id, { seq: h.seq, entity: kind, deleted });
  const e = h.ents.get(id); const after = deleted || !e ? null : JSON.parse(JSON.stringify(e.data));
  const ch = changed ?? FIELDS[kind].filter(f => JSON.stringify(before?.[f]) !== JSON.stringify(after?.[f]));
  h.hist.push({ seq: h.seq, id, kind, before, after, changed: ch, order: e ? e.order : (h.lastOrder.get(id) ?? 0) });
  if (e) h.lastOrder.set(id, e.order);
  const action = before === null ? 'create' : deleted ? 'delete' : 'update';
  audit(h, kind, id, action, before, after);
  entityEvent(h, kind, action, after ?? before);
  liveNotify(h, { type: 'changes' });
}

function balance(h: HH, accId: string, asOf?: string) {
  const a = get(h, 'account', accId).data; let b = a.openingBalance;
  for (const e of h.ents.values()) {
    if (e.kind !== 'transaction') continue; const t = e.data; if (asOf && t.date > asOf) continue;
    if (t.accountId === accId) b += t.type === 'income' ? t.amount : -t.amount;
    if (t.type === 'transfer' && t.toAccountId === accId) b += t.toAmount;
  }
  for (const e of h.ents.values()) if (e.kind === 'trade' && e.data.accountId === accId && (!asOf || e.data.date <= asOf)) b += tradeDelta(e.data);
  return b;
}

/** Полная валидация данных сущности (формат → ссылки → семантика). Возвращает нормализованные данные. */
function validate(h: HH, kind: string, d: Json, selfId: string | null): Json {
  if (kind === 'account') {
    const n = name(d.name); if (!isStr(d.currency) || !CUR_RE.test(d.currency)) throw V('currency');
    const ob = d.openingBalance ?? 0; if (!isInt(ob)) throw V('openingBalance');
    for (const e of live(h, 'account')) if (e.data.id !== selfId && e.data.name.toLowerCase() === n.toLowerCase()) throw C409('DUPLICATE_NAME');
    const ar = d.archived ?? false; if (P2 && typeof ar !== 'boolean') throw V('archived');
    const ent = d.entityId ?? null; if (ent !== null) { if (!isStr(ent)) throw V('entityId'); get(h, 'entity', ent); }
    return P2 ? { name: n, currency: d.currency, openingBalance: ob, archived: ar, entityId: ent } : { name: n, currency: d.currency, openingBalance: ob, entityId: ent };
  }
  if (kind === 'category') {
    const n = name(d.name); if (d.kind !== 'income' && d.kind !== 'expense') throw V('kind');
    for (const e of live(h, 'category')) if (e.data.id !== selfId && e.data.kind === d.kind && e.data.name.toLowerCase() === n.toLowerCase()) throw C409('DUPLICATE_NAME');
    return { name: n, kind: d.kind };
  }
  if (kind === 'transaction') return validateTx(h, d, true);
  if (kind === 'trade') return validateTrade(h, d);
  if (kind === 'entity') return validateEntity(h, d, selfId);
  if (kind === 'ownership') return validateOwnership(h, d);
  if (kind === 'loan') return validateLoan(h, d);
  if (kind === 'asset') return validateAsset(h, d, selfId);
  if (kind === 'vendor') return validateVendor(h, d, selfId);
  if (kind === 'event') return validateEvent(h, d);
  if (kind === 'payee') { const n = isStr(d.name) ? d.name.trim() : ''; if (!n || n.length > 100) throw V('name'); for (const e of live(h, 'payee')) if (e.data.id !== selfId && e.data.name.toLowerCase() === n.toLowerCase()) throw C409('DUPLICATE_NAME'); return { name: n }; }
  if (kind === 'bill') return validateBill(h, d, selfId);
  if (kind === 'valuation') return validateValuation(h, d, selfId);
  if (kind === 'fundflow') return validateFundflow(h, d);
  if (kind === 'rule') return validateRule(h, d);
  if (kind === 'settlement') return validateSettlement(h, d);
  if (kind === 'budget') {
    if (!validMonth(d.month)) throw V('month'); if (!isStr(d.categoryId)) throw V('categoryId');
    if (!isInt(d.limit) || d.limit <= 0) throw V('limit'); const ro = d.rollover ?? false; if (typeof ro !== 'boolean') throw V('rollover');
    const c = get(h, 'category', d.categoryId); if (c.data.kind !== 'expense') throw V('budget on income');
    return { month: d.month, categoryId: d.categoryId, limit: d.limit, rollover: ro };
  }
  if (kind === 'recurring') {
    if (!validDate(d.startDate)) throw V('startDate'); if (!['daily', 'weekly', 'monthly'].includes(d.frequency)) throw V('frequency');
    const iv = d.interval ?? 1; if (!isInt(iv) || iv < 1 || iv > 365) throw V('interval');
    const end = d.endDate ?? null; if (end !== null && (!validDate(end) || end < d.startDate)) throw V('endDate');
    if (!d.template || typeof d.template !== 'object') throw V('template');
    const t = validateTx(h, { ...d.template, date: d.startDate }, true); delete t.date; delete t.recurringId; delete t.tags; delete t.shared; delete t.bankId; delete t.pending;
    const r: Json = { template: t, startDate: d.startDate, frequency: d.frequency, interval: iv, endDate: end };
    if (P2) { const sk = d.skipped ?? []; if (!Array.isArray(sk) || !sk.every(validDate)) throw V('skipped'); r.skipped = [...new Set(sk as string[])].sort(); }
    return r;
  }
  throw V('entity');
}
function validateTx(h: HH, d: Json, _full: boolean): Json {
  if (!['income', 'expense', 'transfer'].includes(d.type)) throw V('type');
  if (!validDate(d.date)) throw V('date');
  if (!isStr(d.accountId)) throw V('accountId');
  if (!isInt(d.amount) || d.amount <= 0) throw V('amount');
  const payee = d.payee ?? ''; const note = d.note ?? '';
  if (!isStr(payee) || payee.length > 100) throw V('payee'); if (!isStr(note) || note.length > 200) throw V('note');
  let splits: Json[] = d.splits ?? []; let toAccountId = d.toAccountId ?? null; let toAmount = d.toAmount ?? null;
  let tags: string[] = [];
  { const tg = d.tags ?? []; if (!Array.isArray(tg) || !tg.every(isStr)) throw V('tags'); tags = [...new Set(tg.map((x: string) => x.trim().toLowerCase()))].sort(); if (tags.length > 10 || tags.some(x => !TAG_RE.test(x))) throw V('tags'); }
  if (!Array.isArray(splits)) throw V('splits');
  if (d.type === 'transfer') {
    if (splits.length) throw V('splits on transfer');
    if (!isStr(toAccountId)) throw V('toAccountId'); if (toAccountId === d.accountId) throw V('same account');
    if (toAmount !== null && (!isInt(toAmount) || toAmount <= 0)) throw V('toAmount');
  } else {
    if (toAccountId !== null || toAmount !== null) throw V('toAccount on non-transfer');
    if (splits.length < 1 || splits.length > 20) throw V('splits count');
    const seen = new Set<string>(); let sum = 0;
    for (const s of splits) {
      if (!s || !isStr(s.categoryId) || !isInt(s.amount) || s.amount <= 0) throw V('split');
      if (seen.has(s.categoryId)) throw V('dup split'); seen.add(s.categoryId); sum += s.amount;
    }
    if (sum !== d.amount) throw V('split sum');
    splits = splits.map(s => ({ categoryId: s.categoryId, amount: s.amount }));
  }
  const acc = get(h, 'account', d.accountId).data;
  if (d.type === 'transfer') {
    const to = get(h, 'account', toAccountId).data;
    if (to.currency === acc.currency) { if (toAmount === null) toAmount = d.amount; else if (toAmount !== d.amount) throw V('toAmount != amount'); }
    else if (toAmount === null) throw V('toAmount required');
  } else for (const s of splits) { const c = get(h, 'category', s.categoryId).data; if (c.kind !== d.type) throw V('category kind'); }
  const shared = validateShared(h, d.type, d.amount, d.shared ?? null);
  const out: Json = { type: d.type, date: d.date, accountId: d.accountId, amount: d.amount, splits, toAccountId, toAmount, payee, note, recurringId: d.recurringId ?? null, tags, shared, bankId: d.bankId ?? null, pending: d.pending ?? false };
  return out;
}

function create(h: HH, kind: string, d: Json, id?: unknown): Ent {
  if (id !== undefined && id !== null && (!isStr(id) || (kind !== 'budget' && !UUID_RE.test(id)))) throw V('id');
  let data: Json;
  if (kind === 'trade' && !d.__noLimits && effPlan(h) !== 'family') throw new ApiErr(402, 'PLAN_REQUIRED', 'plan required');
  const explicitTx = kind === 'transaction' && Array.isArray(d.splits) && d.splits.length > 0 && 'payee' in d && !d.__forceRules;
  if (kind === 'transaction' && !explicitTx && !d.__noRules && live(h, 'rule').some(e => e.data.enabled)) {
    const loose = { ...d, payee: d.payee ?? '', note: d.note ?? '', splits: Array.isArray(d.splits) ? d.splits : [], tags: Array.isArray(d.tags) ? d.tags.map((x: unknown) => String(x).trim().toLowerCase()) : [] };
    const ruled = rulesOn(h, loose);
    try { data = validate(h, kind, ruled, null); } catch (e) { if (!(e instanceof ApiErr)) throw e; data = validate(h, kind, d, null); }
  } else data = validate(h, kind, d, null);
  if (kind === 'account') data.reconciledThrough = d.__reconciledThrough ?? null;
  if (kind === 'event') data.completed = d.__completed ?? [];
  if (kind === 'bill') Object.assign(data, { status: 'draft', requiredApprovals: 0, approvals: [], submittedBy: null, createdBy: CTX.actor, transactionId: null, rejectReason: null }, d.__bill ?? {});
  lockCheck(h, kind, null, data);
  if (P2 && kind === 'transaction') data.payeeId = payeeFor(h, data.payee, true);
  if (!d.__noLimits && (kind === 'account' || kind === 'recurring' || kind === 'rule')) limitCheck(h, kind === 'account' ? 'accounts' : kind === 'recurring' ? 'recurring' : 'rules', live(h, kind).length + 1);
  const data2 = data;
  if (kind === 'transaction') { data.recurringId = d.__recurringId ?? null; data.bankId = d.__bankId ?? null; data.pending = d.__pending ?? false; }
  if (P2 && kind === 'transaction' && [data.accountId, data.toAccountId].some(a => a && h.ents.get(a)?.data.archived)) throw ARCH();
  let eid = isStr(id) ? id : randomUUID();
  if (kind === 'budget') { const bid = `${data.month}:${data.categoryId}`; if (isStr(id) && id !== bid) throw V('budget id'); eid = bid; }
  if (h.usedIds.has(eid) && !(kind === 'budget' && !h.ents.has(eid))) throw C409('ID_TAKEN');
  h.usedIds.add(eid);
  const e: Ent = { kind, data: { id: eid, ...data2, version: 1 }, fieldVer: Object.fromEntries(FIELDS[kind].map(f => [f, 1])), order: ++h.order };
  if (kind === 'account' && CTX.vis) CTX.vis.add(eid);
  h.ents.set(eid, e); bump(h, eid, kind, false); return e;
}
/** Применить патч (уже отфильтрованный по полям). Возвращает изменённые поля. */
function applyPatch(h: HH, e: Ent, patch: Json, internal = false): string[] {
  const kind = e.kind; const cur = e.data;
  if (kind === 'transaction' && !txAllVis(cur)) throw NF('transaction'); const before = JSON.parse(JSON.stringify(cur));
  if (!internal) { patch = { ...patch }; for (const f of SERVER_ONLY) delete patch[f]; delete patch.payeeId; }
  for (const f of IMMUTABLE[kind]) if (f in patch && JSON.stringify(patch[f]) !== JSON.stringify(cur[f])) throw V(`${f} immutable`);
  const merged: Json = { ...cur };
  for (const f of FIELDS[kind]) if (f in patch && !IMMUTABLE[kind].includes(f)) merged[f] = patch[f];
  if (kind === 'transaction' && merged.type === 'transfer' && !('toAmount' in patch) && 'amount' in patch) {
    const a = h.ents.get(merged.accountId)?.data; const t = h.ents.get(merged.toAccountId)?.data;
    if (a && t && a.currency === t.currency) merged.toAmount = merged.amount;
  }
  const v = validate(h, kind, merged, cur.id);
  if (kind === 'transaction') { v.recurringId = cur.recurringId; v.bankId = 'bankId' in patch && internal ? patch.bankId : cur.bankId; v.pending = 'pending' in patch && internal ? patch.pending : cur.pending; }
  if (P2 && kind === 'transaction') for (const f of ['accountId', 'toAccountId']) if (v[f] && v[f] !== cur[f] && h.ents.get(v[f])?.data.archived) throw ARCH();
  if (kind === 'account') v.reconciledThrough = internal && 'reconciledThrough' in patch ? patch.reconciledThrough : (cur.reconciledThrough ?? null);
  if (kind === 'bill') for (const f of BILL_SRV) v[f] = internal && f in patch ? patch[f] : cur[f];
  if (kind === 'event') v.completed = internal && 'completed' in patch ? patch.completed : cur.completed;
  if (P2 && kind === 'transaction') v.payeeId = payeeFor(h, v.payee, false);
  if (P2 && kind === 'payee' && v.name !== cur.name) { const sv = CTX.vis; CTX.vis = null; try { for (const t of live(h, 'transaction')) if (t.data.payeeId === cur.id) lockCheck(h, 'transaction', t.data, { ...t.data, payee: v.name }); } finally { CTX.vis = sv; } }
  const changed = FIELDS[kind].filter(f => JSON.stringify(v[f]) !== JSON.stringify(cur[f]));
  if (!changed.length) return [];
  if (kind === 'bill' && !internal && cur.status !== 'draft') throw C409('BILL_LOCKED');
  if (kind === 'transaction' && !internal && billOfTx(h, cur.id) && ['amount', 'accountId', 'type'].some(f => changed.includes(f))) throw C409('IN_USE');
  lockCheck(h, kind, cur, v);
  if (P2 && kind === 'transaction' && v.payeeId === '__new') v.payeeId = payeeFor(h, v.payee, true);
  const nv = cur.version + 1; e.data = { id: cur.id, ...v, version: nv };
  for (const f of changed) e.fieldVer[f] = nv;
  bump(h, cur.id, kind, false, before, changed);
  if (P2 && kind === 'payee' && changed.includes('name')) { const sv = CTX.vis; CTX.vis = null; try { for (const t of live(h, 'transaction')) if (t.data.payeeId === cur.id) applyPatch(h, t, { payee: v.name }, true); } finally { CTX.vis = sv; } }
  return changed;
}
function remove(h: HH, e: Ent) {
  const id = e.data.id;
  if (e.kind === 'transaction' && !txAllVis(e.data)) throw NF('transaction');
  if (e.kind !== 'category') lockCheck(h, e.kind, e.data, null);
  if (e.kind === 'account') for (const st of h.access?.values() ?? []) st.delete(id);
  if (e.kind === 'account') {
    for (const x of h.ents.values()) if ((x.kind === 'transaction' && (x.data.accountId === id || x.data.toAccountId === id)) || (x.kind === 'recurring' && (x.data.template.accountId === id || x.data.template.toAccountId === id)) || (x.kind === 'rule' && ruleRefs(x.data).includes(id)) || (x.kind === 'trade' && x.data.accountId === id)) throw C409('IN_USE');
  }
  if (e.kind === 'payee' && live(h, 'transaction').some(t => t.data.payeeId === id)) throw C409('IN_USE');
  if (e.kind === 'entity' && (h.books?.has(id) || [...(h.docs?.values() ?? [])].some(d => d.meta.entityId === id) || live(h, 'event').some(x => x.data.entityId === id))) throw C409('IN_USE');
  if (e.kind === 'vendor' && live(h, 'bill').some(b => b.data.vendorId === id)) throw C409('IN_USE');
  if (e.kind === 'bill' && !['draft', 'rejected', 'canceled'].includes(e.data.status)) throw C409('BILL_LOCKED');
  if (e.kind === 'transaction' && billOfTx(h, id)) throw C409('IN_USE');
  if (e.kind === 'asset') for (const x of h.ents.values()) if (((x.kind === 'valuation' || x.kind === 'fundflow') && x.data.assetId === id) || (x.kind === 'loan' && x.data.assetId === id)) throw C409('IN_USE');
  if (e.kind === 'entity') for (const x of h.ents.values()) if ((x.kind === 'account' && x.data.entityId === id) || (x.kind === 'ownership' && (x.data.ownerId === id || x.data.ownedId === id)) || (x.kind === 'asset' && x.data.entityId === id) || (x.kind === 'loan' && x.data.entityId === id)) throw C409('IN_USE');
  if (e.kind === 'category') {
    for (const x of h.ents.values()) if ((x.kind === 'transaction' && x.data.splits.some((s: Json) => s.categoryId === id)) || (x.kind === 'recurring' && x.data.template.splits.some((s: Json) => s.categoryId === id)) || (x.kind === 'rule' && ruleRefs(x.data).includes(id))) throw C409('IN_USE');
    lockCheck(h, 'category', e.data, null);
    for (const x of [...h.ents.values()]) if (x.kind === 'budget' && x.data.categoryId === id) { const b = JSON.parse(JSON.stringify(x.data)); h.ents.delete(x.data.id); bump(h, x.data.id, 'budget', true, b); }
  }
  if (e.kind === 'account') for (const [k, l] of h.bankLinks) if (l.accountId === id) h.bankLinks.delete(k);
  const before = JSON.parse(JSON.stringify(e.data)); h.ents.delete(id); bump(h, id, e.kind, true, before);
}

// ---------- вычисления ----------
function txList(h: HH, q: URLSearchParams) {
  for (const k of ['from', 'to']) if (q.get(k) !== null && !validDate(q.get(k))) throw V(k);
  const lim = q.get('limit') === null ? 1000 : Number(q.get('limit')); const off = q.get('offset') === null ? 0 : Number(q.get('offset'));
  if (!Number.isInteger(lim) || lim < 0 || lim > 1000 || !Number.isInteger(off) || off < 0) throw V('limit/offset');
  const acc = q.get('accountId'), from = q.get('from'), to = q.get('to'), cat = q.get('categoryId'); const tag = P2 && q.get('tag') !== null ? q.get('tag')!.trim().toLowerCase() : null;
  return visEnts(h, 'transaction').filter(e => {
    const t = e.data;
    if (acc && t.accountId !== acc && t.toAccountId !== acc) return false;
    if (from && t.date < from) return false; if (to && t.date > to) return false;
    if (cat && !t.splits.some((s: Json) => s.categoryId === cat)) return false; if (tag !== null && !t.tags.includes(tag)) return false; return true;
  }).sort((a, b) => a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.order - a.order).slice(off, off + lim).map(e => pub(h, e));
}
function spent(h: HH, month: string, catId: string, onlyVis = false) {
  const txs = (onlyVis ? visEnts(h, 'transaction') : live(h, 'transaction')).filter(e => e.data.type === 'expense' && e.data.date.startsWith(month + '-'));
  const need = txs.filter(e => e.data.splits.some((s: Json) => s.categoryId === catId)).map(e => ({ currency: h.ents.get(e.data.accountId)!.data.currency, date: e.data.date }));
  needRates(h, need);
  let sum = 0;
  for (const e of txs) for (const s of e.data.splits) if (s.categoryId === catId) sum += conv(h, s.amount, h.ents.get(e.data.accountId)!.data.currency, e.data.date);
  return sum;
}
function budgetStatus(h: HH, month: string, catId: string): Json {
  const b = h.ents.get(`${month}:${catId}`)!.data; const prev = h.ents.get(`${addMonths(month, -1)}:${catId}`);
  const carryIn = prev && prev.data.rollover ? budgetStatus(h, addMonths(month, -1), catId).remaining : 0;
  const sp = spent(h, month, catId); const available = b.limit + carryIn; const remaining = available - sp;
  return { ...b, spent: sp, carryIn, available, remaining, over: remaining < 0 };
}
function monthRange(q: URLSearchParams) {
  const from = q.get('from'), to = q.get('to'); if (!validMonth(from) || !validMonth(to)) throw V('month');
  const n = monthsBetween(from, to); if (n < 0 || n >= 120) throw V('range'); return Array.from({ length: n + 1 }, (_, i) => addMonths(from, i));
}
function cashflow(h: HH, months: string[]) {
  const txs = visEnts(h, 'transaction').filter(e => e.data.type !== 'transfer' && e.data.date >= months[0] + '-01' && e.data.date <= monthEnd(months[months.length - 1]));
  needRates(h, txs.map(e => ({ currency: h.ents.get(e.data.accountId)!.data.currency, date: e.data.date })));
  const m = new Map(months.map(x => [x, { month: x, income: 0, expense: 0, net: 0 }]));
  for (const e of txs) { const r = m.get(e.data.date.slice(0, 7))!; const v = conv(h, e.data.amount, h.ents.get(e.data.accountId)!.data.currency, e.data.date); if (e.data.type === 'income') r.income += v; else r.expense += v; }
  for (const r of m.values()) r.net = r.income - r.expense; return [...m.values()];
}
function networth(h: HH, months: string[]) {
  const accs = visEnts(h, 'account'); const need: { currency: string; date: string }[] = []; const bals = new Map<string, number>();
  const missP: { symbol: string; date: string }[] = [];
  for (const m of months) for (const a of accs) { const ho = holdings(h, a.data.id, monthEnd(m)); for (const p of ho.positions) if (p.price === null) missP.push({ symbol: p.symbol, date: monthEnd(m) }); }
  if (missP.length) { missP.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.symbol < y.symbol ? -1 : 1); throw new ApiErr(422, 'PRICE_MISSING', 'price missing', missP[0]); }
  for (const m of months) for (const a of accs) { const b = balance(h, a.data.id, monthEnd(m)) + holdings(h, a.data.id, monthEnd(m)).positions.reduce((s: number, p: Json) => s + p.marketValue, 0); bals.set(`${m}|${a.data.id}`, b); if (b !== 0) need.push({ currency: a.data.currency, date: monthEnd(m) }); }
  const assets = live(h, 'asset').map(e => e.data); const loans = live(h, 'loan').map(e => e.data);
  for (const m of months) for (const a of assets) if (a.currency !== h.baseCurrency && assetValue(h, a, monthEnd(m))) need.push({ currency: a.currency, date: monthEnd(m) });
  needRates(h, need);
  return months.map(m => ({ month: m, value: accs.reduce((s, a) => { const b = bals.get(`${m}|${a.data.id}`)!; return s + (b === 0 ? 0 : conv(h, b, a.data.currency, monthEnd(m))); }, 0)
    + assets.reduce((s, a) => { const v = assetValue(h, a, monthEnd(m)); return s + (v ? conv(h, v, a.currency, monthEnd(m)) : 0); }, 0) - loans.reduce((s, l) => s + loanBalanceAt(l, monthEnd(m)), 0) }));
}

// ---------- регулярные ----------
function occurrences(r: Json, until: string): string[] {
  const out: string[] = []; const [y, m, d] = r.startDate.split('-').map(Number);
  for (let k = 0; k < 100000; k++) {
    let ds: string;
    if (r.frequency === 'monthly') { const mm = addMonths(`${pad(y, 4)}-${pad(m)}`, k * r.interval); const [yy, mo] = mm.split('-').map(Number); ds = `${mm}-${pad(Math.min(d, daysIn(yy, mo)))}`; }
    else { const dt = new Date(Date.UTC(y, m - 1, d + k * r.interval * (r.frequency === 'weekly' ? 7 : 1))); ds = dt.toISOString().slice(0, 10); }
    if (ds > until || (r.endDate && ds > r.endDate)) break; out.push(ds);
  }
  return out;
}
function runRecurring(h: HH, until: string) {
  const todo: { date: string; ord: number; r: Json }[] = [];
  for (const e of live(h, 'recurring')) {
    if (P2 && [e.data.template.accountId, e.data.template.toAccountId].some((a: string) => a && h.ents.get(a)?.data.archived)) continue;
    for (const ds of occurrences(e.data, until)) if (!h.generated.has(`${e.data.id}|${ds}`) && !(P2 && e.data.skipped.includes(ds))) {
      if (txLockCode(h, { ...e.data.template, date: ds })) { h.generated.add(`${e.data.id}|${ds}`); continue; }
      todo.push({ date: ds, ord: e.order, r: e.data });
    }
  }
  todo.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.ord - b.ord);
  return todo.map(t => { h.generated.add(`${t.r.id}|${t.date}`); return pub(h, create(h, 'transaction', { ...t.r.template, date: t.date, __recurringId: t.r.id, __forceRules: true })); });
}

// ---------- импорт ----------
function parseCsv(s: string): { line: number; fields: string[] }[] {
  const recs: { line: number; fields: string[] }[] = []; let i = 0, line = 1;
  while (i < s.length) {
    const start = line; const fields: string[] = []; let f = ''; let inQ = false; let quotedField = false;
    for (;;) {
      if (i >= s.length) { fields.push(f); break; }
      const ch = s[i];
      if (inQ) { if (ch === '"') { if (s[i + 1] === '"') { f += '"'; i += 2; continue; } inQ = false; i++; continue; } if (ch === '\n') line++; f += ch; i++; continue; }
      if (ch === '"' && f === '' && !quotedField) { inQ = true; quotedField = true; i++; continue; }
      if (ch === ',') { fields.push(f); f = ''; quotedField = false; i++; continue; }
      if (ch === '\r' && s[i + 1] === '\n') { i++; continue; }
      if (ch === '\n') { fields.push(f); i++; line++; break; }
      f += ch; i++;
    }
    if (!(fields.length === 1 && fields[0] === '' )) recs.push({ line: start, fields });
  }
  return recs;
}
function importCsv(h: HH, accId: string, b: Json) {
  const acc = get(h, 'account', accId);
  if (P2 && acc.data.archived) throw ARCH();
  if (!isStr(b.csv) || !isStr(b.incomeCategoryId) || !isStr(b.expenseCategoryId)) throw V('body');
  const ic = get(h, 'category', b.incomeCategoryId).data, ec = get(h, 'category', b.expenseCategoryId).data;
  if (ic.kind !== 'income' || ec.kind !== 'expense') throw V('category kind');
  const recs = parseCsv(b.csv); if (!recs.length || recs[0].fields.map(x => x.toLowerCase()).join(',') !== 'date,amount,payee,note') throw V('header');
  const rows = recs.slice(1); if (rows.length > 10000) throw V('too many rows'); limitCheck(h, 'importRows', rows.length);
  const errors: Json[] = []; const good: { date: string; cents: number; payee: string; note: string; key: string }[] = [];
  for (const r of rows) {
    const [date, amount, payee, note] = r.fields;
    if (r.fields.length !== 4) { errors.push({ line: r.line, message: 'expected 4 fields' }); continue; }
    if (!validDate(date)) { errors.push({ line: r.line, message: 'bad date' }); continue; }
    const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(amount); if (!m) { errors.push({ line: r.line, message: 'bad amount' }); continue; }
    const cents = (Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0'))) * (m[1] ? -1 : 1);
    if (cents === 0) { errors.push({ line: r.line, message: 'zero amount' }); continue; }
    if (payee.length > 100 || note.length > 200) { errors.push({ line: r.line, message: 'too long' }); continue; }
    { const lc = txLockCode(h, { type: 'expense', date, accountId: accId }); if (lc) { errors.push({ line: r.line, message: lc === 'PERIOD_CLOSED' ? 'period closed' : 'reconciled' }); continue; } }
    good.push({ date, cents, payee, note, key: `${date}|${cents}|${payee.trim().toLowerCase()}` });
  }
  const existing = new Map<string, number>();
  for (const e of live(h, 'transaction')) if (e.data.accountId === accId && e.data.type !== 'transfer') {
    const k = `${e.data.date}|${e.data.type === 'expense' ? -e.data.amount : e.data.amount}|${e.data.payee.trim().toLowerCase()}`; existing.set(k, (existing.get(k) || 0) + 1);
  }
  const fileCount = new Map<string, number>(); for (const g of good) fileCount.set(g.key, (fileCount.get(g.key) || 0) + 1);
  const seen = new Map<string, number>(); let imported = 0;
  for (const g of good) {
    const idx = (seen.get(g.key) || 0) + 1; seen.set(g.key, idx);
    const skip = (fileCount.get(g.key)! - Math.max(0, fileCount.get(g.key)! - (existing.get(g.key) || 0)));
    if (idx <= skip) continue;
    const type = g.cents < 0 ? 'expense' : 'income'; const amt = Math.abs(g.cents);
    create(h, 'transaction', { type, date: g.date, accountId: acc.data.id, amount: amt, payee: g.payee, note: g.note, splits: [{ categoryId: type === 'expense' ? ec.id : ic.id, amount: amt }], __forceRules: true }); imported++;
  }
  return { imported, duplicates: good.length - imported, errors };
}

// ---------- синхронизация ----------
function syncOp(h: HH, role: string, o: Json): Json {
  const res = (status: string, entity: Json, extra: Json = {}) => ({ opId: o.opId, status, ...extra, entity });
  const cur = () => { const e = h.ents.get(o.id); return e && e.kind === o.entity && visData(e.kind, e.data) ? pub(h, e) : null; };
  if (P5 && o && o.entity === 'lease') return syncLease(h, role, o, res);
  try {
    if (!o || !isStr(o.opId) || !FIELDS[o.entity] || !['create', 'update', 'delete'].includes(o.action) || !isStr(o.id)) throw V('op');
    if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
    if (o.action === 'create') { const dd = { ...(o.data || {}) }; for (const k of Object.keys(dd)) if (k.startsWith('__')) delete dd[k]; if (o.entity === 'settlement') dd.createdBy = CTX.actor; return res('applied', pub(h, create(h, o.entity, dd, o.id))); }
    if (o.action === 'update' && o.entity === 'settlement') throw V('settlement immutable');
    if (!isInt(o.baseVersion)) throw V('baseVersion');
    const e = h.ents.get(o.id);
    if (e && e.kind === o.entity && !visData(e.kind, e.data)) throw NF();
    if (o.action === 'delete') { if (!e || e.kind !== o.entity) return res('applied', null); remove(h, e); return res('applied', null); }
    if (!e || e.kind !== o.entity) throw NF();
    if (o.baseVersion > e.data.version) throw V('baseVersion ahead');
    const patch: Json = {}; const conflicts: string[] = []; const d = o.data || {};
    for (const f of Object.keys(d)) {
      if (!FIELDS[o.entity].includes(f)) continue;
      if (e.fieldVer[f] > o.baseVersion) conflicts.push(f); else patch[f] = d[f];
    }
    applyPatch(h, e, patch);
    return conflicts.length ? res('merged', pub(h, e), { conflicts }) : res('applied', pub(h, e));
  } catch (x) {
    if (!(x instanceof ApiErr)) throw x;
    return res('rejected', cur(), { code: x.code });
  }
}

// ---------- HTTP ----------
function member(h: HH | undefined, u: User) { const m = h?.members.find(x => x.userId === u.id); if (!h || !m) throw NF('household'); return m.role; }
const writer = (role: string) => { if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN'); };
function baseVer(e: Ent, v: unknown) { if (v === undefined || v === null) return; const n = Number(v); if (!Number.isInteger(n)) throw V('baseVersion'); if (n !== e.data.version) throw new ApiErr(409, 'VERSION_CONFLICT', 'version', { entity: null }); }

async function route(method: string, path: string, q: URLSearchParams, body: Json, authz: string | undefined): Promise<[number, Json]> {
  if (path === '/api/health' && method === 'GET') return [200, { ok: true }];
  if (path === '/api/auth/register' && method === 'POST') {
    const email = normEmail(body?.email); if (!isStr(body.password) || body.password.length < 8) throw V('password');
    if (byEmail.has(email)) throw C409('EMAIL_TAKEN');
    const u = { id: randomUUID(), email, password: body.password, createdAt: new Date(now()).toISOString() }; users.set(u.id, u); byEmail.set(email, u.id);
    return [201, { user: { id: u.id, email }, token: token(u.id) }];
  }
  if (path === '/api/auth/login' && method === 'POST') {
    const key = isStr(body?.email) ? body.email.trim().toLowerCase() : ''; const fl = (loginFails.get(key) || []).filter(t => t > now() - 60000); loginFails.set(key, fl);
    if (fl.length >= 20) throw new ApiErr(429, 'RATE_LIMITED', 'too many', { retryAfter: Math.max(1, Math.ceil((fl[0] + 60000 - now()) / 1000)) });
    const u = isStr(body?.email) ? users.get(byEmail.get(key) || '') : undefined;
    if (!u || u.password !== body.password) { fl.push(now()); throw new ApiErr(401, 'UNAUTHORIZED'); } return [200, { user: { id: u.id, email: u.email }, token: token(u.id) }];
  }
  const u = auth(authz); CTX.vis = null;
  if (path === '/api/me' && method === 'GET') return [200, { user: { id: u.id, email: u.email }, households: [...hhs.values()].filter(h => h.members.some(m => m.userId === u.id)).map(h => ({ id: h.id, name: h.name, baseCurrency: h.baseCurrency, timezone: h.timezone, role: h.members.find(m => m.userId === u.id)!.role, closedThrough: h.closedThrough ?? null })) }];
  if (path === '/api/me/export' && method === 'GET') return [200, exportUser(u)];
  if (path === '/api/me' && method === 'DELETE') { await deleteUser(u, body?.password); return [204, null]; }
  if (path === '/api/households/restore' && method === 'POST') return [201, restore(u, body)];
  if (path === '/api/households' && method === 'POST') {
    const n = name(body?.name); if (!isStr(body.baseCurrency) || !CUR_RE.test(body.baseCurrency)) throw V('currency');
    const tz = body.timezone ?? 'UTC'; if (!validTz(tz)) throw V('timezone');
    const h = newHH(n, body.baseCurrency, u.id, tz);
    return [201, { id: h.id, name: n, baseCurrency: h.baseCurrency, role: 'owner', timezone: tz }];
  }
  const m = /^\/api\/households\/([^/]+)(\/.*)?$/.exec(path); if (!m) throw NF('route');
  const h = hhs.get(m[1]); const role = member(h, u); const hh = h!; const p = m[2] || ''; const seg = p.split('/').filter(Boolean);
  CTX.vis = visOf(hh, u.id);
  const R = (s: number, b: Json): [number, Json] => [s, b];
  if (p === '' && method === 'GET') return R(200, hhView(hh, role));
  { const r4 = await route4(method, seg, q, body, u, hh, role); if (r4) return r4; }
  // участники
  if (seg[0] === 'members') {
    const out = (x: { userId: string; role: string }) => ({ userId: x.userId, email: users.get(x.userId)!.email, role: x.role });
    if (seg.length === 1 && method === 'GET') return R(200, hh.members.map(out));
    if (role !== 'owner') throw new ApiErr(403, 'FORBIDDEN');
    if (seg.length === 1 && method === 'POST') {
      const email = normEmail(body?.email); if (body.role !== 'editor' && body.role !== 'viewer') throw V('role');
      const uid = byEmail.get(email); if (!uid) throw NF('user'); if (hh.members.some(x => x.userId === uid)) throw C409('ALREADY_MEMBER'); limitCheck(hh, 'members', hh.members.length + 1);
      const x = { userId: uid, role: body.role }; hh.members.push(x); memberChanged(hh, uid, null, { ...x }); return R(201, out(x));
    }
    const x = hh.members.find(y => y.userId === seg[1]); if (!x) throw NF('member');
    if (method === 'PATCH') { if (x.role === 'owner' || (body?.role !== 'editor' && body?.role !== 'viewer')) throw V('role'); const b = { ...x }; x.role = body.role; memberChanged(hh, x.userId, b, { ...x }); return R(200, out(x)); }
    if (method === 'DELETE') { if (x.role === 'owner') throw V('owner'); if (sharedRefs(hh, x.userId)) throw C409('IN_USE'); removeMember(hh, x.userId); return R(204, null); }
  }
  const kindOf: Record<string, string> = { accounts: 'account', categories: 'category', transactions: 'transaction', recurring: 'recurring', rules: 'rule', trades: 'trade', loans: 'loan', entities: 'entity', ownerships: 'ownership', assets: 'asset', valuations: 'valuation', fundflows: 'fundflow', vendors: 'vendor', bills: 'bill', events: 'event', ...(P2 ? { payees: 'payee' } : {}) };
  if (seg[0] === 'transactions' && seg.length === 1 && method === 'GET') return R(200, txPage(hh, q));
  if (P2 && seg[0] === 'recurring' && seg.length === 3 && seg[2] === 'skip' && method === 'POST') {
    writer(role); const e = get(hh, 'recurring', seg[1]); if (!validDate(body?.date)) throw V('date');
    if (!occurrences(e.data, body.date).includes(body.date)) throw V('not an occurrence');
    applyPatch(hh, e, { skipped: [...e.data.skipped, body.date] }); return R(200, pub(hh, e));
  }
  if (seg[0] === 'recurring' && seg[1] === 'run' && method === 'POST') { writer(role); if (CTX.vis) throw new ApiErr(403, 'FORBIDDEN'); if (!validDate(body?.until)) throw V('until'); CTX.source = 'recurring'; return R(200, { created: runRecurring(hh, body.until) }); }
  if (seg[0] === 'accounts' && seg.length === 3 && seg[2] === 'balance' && method === 'GET') {
    const asOf = q.get('asOf'); if (asOf !== null && !validDate(asOf)) throw V('asOf'); const a = get(hh, 'account', seg[1]);
    return R(200, { accountId: a.data.id, currency: a.data.currency, balance: balance(hh, a.data.id, asOf ?? undefined) });
  }
  if (seg[0] === 'accounts' && seg.length === 3 && seg[2] === 'import' && method === 'POST') { writer(role); CTX.source = 'import'; return R(200, importCsv(hh, seg[1], body || {})); }
  if (kindOf[seg[0]]) {
    const kind = kindOf[seg[0]];
    if (seg.length === 1 && method === 'GET') { const l = visEnts(hh, kind).filter(e => !(P2 && kind === 'account' && e.data.archived && q.get('includeArchived') !== 'true'));
      if (kind === 'rule') l.sort((a, b) => a.data.priority - b.data.priority || a.order - b.order); return R(200, l.map(e => pub(hh, e))); }
    if (seg.length === 1 && method === 'POST') { writer(role); const bd = { ...(body || {}) }; for (const k of Object.keys(bd)) if (k.startsWith('__')) delete bd[k]; return R(201, pub(hh, create(hh, kind, bd, bd.id))); }
    if (seg.length === 2) {
      if (method === 'GET') return R(200, pub(hh, get(hh, kind, seg[1])));
      writer(role); const e = get(hh, kind, seg[1]);
      try {
        if (method === 'PATCH' && kind !== 'recurring') { baseVer(e, body?.baseVersion); ifMatch(hh, e); if (kind === 'transaction' && body && 'type' in body) throw V('type immutable'); const pt = { ...(body || {}) }; delete pt.baseVersion; delete pt.id; delete pt.version; applyPatch(hh, e, pt); return R(200, pub(hh, e)); }
        if (method === 'DELETE') { baseVer(e, q.get('baseVersion') ?? undefined); ifMatch(hh, e); remove(hh, e); return R(204, null); }
      } catch (x) { if (x instanceof ApiErr && (x.code === 'VERSION_CONFLICT' || x.code === 'PRECONDITION_FAILED')) x.extra = { entity: pub(hh, e) }; throw x; }
    }
  }
  if (seg[0] === 'rates') {
    if (seg.length === 1 && method === 'GET') return R(200, [...hh.rates.values()].sort((a, b) => a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : a.date < b.date ? -1 : 1).map(r => ({ currency: r.currency, date: r.date, rate: r.rate })));
    writer(role); const [cur, date] = [seg[1], seg[2]];
    if (!CUR_RE.test(cur || '') || !validDate(date) || cur === hh.baseCurrency) throw V('rate key');
    if (method === 'PUT') {
      const r = body?.rate; if (!isStr(r)) throw V('rate'); const mm = /^(\d+)(?:\.(\d{1,6}))?$/.exec(r); if (!mm) throw V('rate');
      const micro = BigInt(mm[1]) * 1000000n + BigInt((mm[2] || '').padEnd(6, '0')); if (micro <= 0n) throw V('rate');
      if (inClosed(hh, date)) throw PC();
      const str = `${BigInt(mm[1])}.${(mm[2] || '').padEnd(6, '0')}`; hh.rates.set(`${cur}|${date}`, { currency: cur, date, rate: str, micro });
      return R(200, { currency: cur, date, rate: str });
    }
    if (method === 'DELETE') { if (!hh.rates.has(`${cur}|${date}`)) throw NF('rate'); if (inClosed(hh, date)) throw PC(); hh.rates.delete(`${cur}|${date}`); return R(204, null); }
  }
  if (seg[0] === 'budgets') {
    if (seg.length === 1 && method === 'GET') { const mo = q.get('month'); if (!validMonth(mo)) throw V('month');
      return R(200, live(hh, 'budget').filter(e => e.data.month === mo).sort((a, b) => { const na = hh.ents.get(a.data.categoryId)!.data.name.toLowerCase(), nb = hh.ents.get(b.data.categoryId)!.data.name.toLowerCase(); return na < nb ? -1 : na > nb ? 1 : a.data.categoryId < b.data.categoryId ? -1 : 1; }).map(e => budgetStatus(hh, mo, e.data.categoryId))); }
    writer(role); const [mo, cat] = [seg[1], seg[2]]; if (!validMonth(mo)) throw V('month'); const id = `${mo}:${cat}`;
    if (method === 'PUT') { const ex = hh.ents.get(id); if (ex) { applyPatch(hh, ex, { limit: body?.limit, rollover: body?.rollover ?? false }); return R(200, pub(hh, ex)); } return R(200, pub(hh, create(hh, 'budget', { month: mo, categoryId: cat, limit: body?.limit, rollover: body?.rollover }))); }
    if (method === 'DELETE') { const ex = hh.ents.get(id); if (!ex) throw NF('budget'); baseVer(ex, q.get('baseVersion') ?? undefined); remove(hh, ex); return R(204, null); }
  }
  if (seg[0] === 'reports' && method === 'GET') {
    if (seg[1] === 'cashflow') return R(200, { baseCurrency: hh.baseCurrency, months: cashflow(hh, monthRange(q)) });
    if (seg[1] === 'networth') return R(200, { baseCurrency: hh.baseCurrency, months: networth(hh, monthRange(q)) });
    if (P2 && seg[1] === 'tags') { const mo = q.get('month'); if (!validMonth(mo)) throw V('month');
      const txs = live(hh, 'transaction').filter(e => e.data.type === 'expense' && e.data.date.startsWith(mo + '-') && e.data.tags.length);
      needRates(hh, txs.map(e => ({ currency: hh.ents.get(e.data.accountId)!.data.currency, date: e.data.date })));
      const m = new Map<string, number>(); for (const e of txs) { const v = conv(hh, e.data.amount, hh.ents.get(e.data.accountId)!.data.currency, e.data.date); for (const t of e.data.tags) m.set(t, (m.get(t) || 0) + v); }
      const tags = [...m.entries()].filter(([, v]) => v > 0).map(([tag, spent]) => ({ tag, spent })).sort((a, b) => b.spent - a.spent || (a.tag < b.tag ? -1 : 1));
      return R(200, { baseCurrency: hh.baseCurrency, tags }); }
    if (seg[1] === 'categories') { const mo = q.get('month'); if (!validMonth(mo)) throw V('month');
      const cats = live(hh, 'category').filter(e => e.data.kind === 'expense').map(e => ({ categoryId: e.data.id, name: e.data.name, spent: spent(hh, mo, e.data.id, true) })).filter(x => x.spent > 0);
      cats.sort((a, b) => b.spent - a.spent || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)); return R(200, { baseCurrency: hh.baseCurrency, categories: cats }); }
  }
  if (seg[0] === 'changes' && method === 'GET') {
    const since = Number(q.get('since') ?? 0); if (!Number.isInteger(since) || since < 0) throw V('since');
    const as = hh.accessSeq?.get(u.id); if (since > 0 && as !== undefined && since < as) throw new ApiErr(410, 'RESYNC_REQUIRED', 'resync');
    const ch = [...hh.log.entries()].filter(([, v]) => v.seq > since).sort((a, b) => a[1].seq - b[1].seq)
      .filter(([id, v]) => v.entity === 'access' || v.deleted || (v.entity === 'lease' ? entVis(hh, u.id, LEASES(hh).find(l => l.id === id)!.entityId) : visData(v.entity, hh.ents.get(id)!.data)))
      .map(([id, v]) => v.entity === 'access' ? { seq: v.seq, entity: 'access', id: id.slice(7), deleted: false, data: accessView(hh, id.slice(7)) }
        : v.entity === 'lease' ? { seq: v.seq, entity: 'lease', id, deleted: false, data: leaseOut(LEASES(hh).find(l => l.id === id)!) }
        : ({ seq: v.seq, entity: v.entity, id, deleted: v.deleted, data: v.deleted ? null : pub(hh, hh.ents.get(id)!) }));
    return R(200, { cursor: hh.seq, changes: ch });
  }
  if (seg[0] === 'sync' && method === 'POST') {
    CTX.source = 'sync';
    if (!isStr(body?.clientId) || !Array.isArray(body.ops) || body.ops.length > 500) throw V('sync body');
    const results = body.ops.map((o: Json) => { const key = `${body.clientId}|${o?.opId}`; if (hh.syncRes.has(key)) return hh.syncRes.get(key); const r = syncOp(hh, role, o); hh.syncRes.set(key, r); return r; });
    return R(200, { results, cursor: hh.seq });
  }
  throw NF('route');
}

// ======================= v4: платформа, аудит, правила, поиск, банк, доли, вебхуки, аккаунт =======================
// ---- время и контекст ----
let clockOffset = 0;
function now() { return Date.now() + clockOffset; }
const CTX: { actor: string; source: string; vis: Set<string> | null } = { actor: 'system', source: 'rest', vis: null };
// ---- ACCESS.md ----
function visOf(h: HH, uid: string): Set<string> | null { if (h.members.find(m => m.userId === uid)?.role === 'owner') return null; return h.access?.get(uid) ?? null; }
function visData(kind: string, d: Json, vis: Set<string> | null = CTX.vis): boolean {
  if (!vis || !d) return true;
  if (kind === 'account') return vis.has(d.id);
  if (kind === 'transaction') return vis.has(d.accountId) || (d.type === 'transfer' && vis.has(d.toAccountId));
  if (kind === 'trade') return vis.has(d.accountId);
  if (kind === 'recurring') return vis.has(d.template.accountId) && (!d.template.toAccountId || vis.has(d.template.toAccountId));
  if (kind === 'rule') return d.conditions.filter((c: Json) => c.field === 'accountId').every((c: Json) => vis.has(c.value));
  return true;
}
const txAllVis = (d: Json, vis: Set<string> | null = CTX.vis) => !vis || (vis.has(d.accountId) && (!d.toAccountId || vis.has(d.toAccountId)));
const visEnts = (h: HH, kind: string) => live(h, kind).filter(e => visData(kind, e.data));
function withCtx<T>(actor: string, source: string, f: () => T): T { const a = CTX.actor, s = CTX.source, v = CTX.vis; CTX.actor = actor; CTX.source = source; if (actor === 'system') CTX.vis = null; try { return f(); } finally { CTX.actor = a; CTX.source = s; CTX.vis = v; } }
const TAG_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;
function validTz(tz: unknown): tz is string { if (!isStr(tz) || !tz) return false; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } }
function todayOf(h: HH) { const f = new Intl.DateTimeFormat('en-CA', { timeZone: h.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }); return f.format(new Date(now())); }
function newHH(n: string, base: string, owner: string, tz: string): HH {
  const h: HH = { id: randomUUID(), name: n, baseCurrency: base, members: [{ userId: owner, role: 'owner' }], seq: 0, ents: new Map(), usedIds: new Set(), log: new Map(), rates: new Map(), generated: new Set(), syncRes: new Map(), order: 0,
    hist: [], lastOrder: new Map(), audit: [], timezone: tz, autoRecurring: false, lastAuto: null, undone: new Set(), bankLinks: new Map(), bankBusy: false, hooks: [], thresholds: new Set(), lastPlan: 'free' };
  hhs.set(h.id, h); return h;
}
const hhView = (h: HH, role: string) => ({ id: h.id, name: h.name, baseCurrency: h.baseCurrency, role, timezone: h.timezone, autoRecurring: h.autoRecurring, closedThrough: h.closedThrough ?? null });

// ---- аудит ----
function canon(x: Json): string {
  if (x === null || typeof x !== 'object') return JSON.stringify(x);
  if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
  return '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}';
}
function audit(h: HH, entity: string, id: string, action: string, before: Json, after: Json) {
  const prevHash = h.audit.length ? h.audit[h.audit.length - 1].hash : '0'.repeat(64);
  const e: Json = { n: h.audit.length + 1, at: new Date(now()).toISOString(), actor: CTX.actor, source: CTX.source, entity, id, action, before: before ?? null, after: after ?? null, prevHash };
  e.hash = createHash('sha256').update(prevHash + '\n' + canon(e)).digest('hex'); h.audit.push(e);
}
function memberChanged(h: HH, userId: string, before: Json, after: Json) {
  withCtx(CTX.actor, 'members', () => audit(h, 'member', userId, before ? (after ? 'update' : 'delete') : 'create', before, after));
  if (!before && after) hookEvent(h, 'member.added', { userId, role: after.role });
  if (before && !after) hookEvent(h, 'member.removed', { userId, role: before.role });
}
function removeMember(h: HH, userId: string) { const x = h.members.find(y => y.userId === userId); if (!x) return; h.access?.delete(userId); h.members = h.members.filter(y => y !== x); memberChanged(h, userId, { ...x }, null); liveKick(h, userId); }
const deletedUsers = new Set<string>();

// ---- состояние в прошлом ----
function snapshot(h: HH, n: number): Json {
  const st = new Map<string, Json>();
  for (const x of h.hist) { if (x.seq > n) break; st.set(x.id, x.after ? { kind: x.kind, data: x.after, order: x.order } : null); }
  const of = (k: string) => [...st.values()].filter(v => v && v.kind === k).sort((a, b) => a.order - b.order);
  const txs = of('transaction');
  const trs = of('trade');
  const bal = (aid: string, ob: number) => trs.reduce((b, t) => b + (t.data.accountId === aid ? tradeDelta(t.data) : 0), txs.reduce((b, t) => b + (t.data.accountId === aid ? (t.data.type === 'income' ? t.data.amount : -t.data.amount) : 0) + (t.data.type === 'transfer' && t.data.toAccountId === aid ? t.data.toAmount : 0), ob));
  const sh = (d: Json) => d.shared ? { ...d, shared: withShares(d.shared, d.amount) } : d;
  return { seq: n, accounts: of('account').map(a => ({ ...a.data, balance: bal(a.data.id, a.data.openingBalance) })), categories: of('category').map(c => c.data),
    transactions: txs.sort((a, b) => a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.order - a.order).map(t => sh(t.data)),
    budgets: of('budget').map(b => b.data).sort((a, b) => a.id < b.id ? -1 : 1), recurring: of('recurring').map(r => r.data), trades: trs.map(t => t.data), loans: of('loan').map(l => l.data),
    entities: of('entity').map(x => x.data), ownerships: of('ownership').map(x => x.data), assets: of('asset').map(x => x.data), valuations: of('valuation').map(x => x.data), fundflows: of('fundflow').map(x => x.data),
    ...(P5 ? { leases: of('lease').filter(x => entVis(h, CTX.actor, x.data.entityId)).map(x => x.data) } : {}) };
}
function undo(h: HH, n: number, role: string): Json {
  if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
  if (!Number.isInteger(n) || n < 1 || n > h.seq) throw V('seq');
  const x = h.hist.find(y => y.seq === n); if (!x) throw V('seq');
  if ((x.before && !visData(x.kind, x.before)) || (x.after && !visData(x.kind, x.after)) || (x.kind === 'transaction' && ((x.before && !txAllVis(x.before)) || (x.after && !txAllVis(x.after))))) throw NF();
  if (!['account', 'category', 'transaction', 'budget', 'recurring', 'rule', 'trade', 'loan', 'entity', 'ownership', 'asset', 'valuation', 'fundflow', 'vendor', 'bill', 'event', 'payee'].includes(x.kind)) throw V('kind');
  if (h.undone.has(n)) throw C409('ALREADY_UNDONE');
  const later = h.hist.filter(y => y.seq > n && y.id === x.id);
  const fields = x.before === null ? FIELDS[x.kind] : x.after === null ? [] : x.changed;
  if (x.after !== null && later.some(y => y.after === null)) throw new ApiErr(409, 'UNDO_CONFLICT', 'deleted later', { conflicts: ['deleted'] });
  const conf = [...new Set(later.flatMap(y => y.changed.filter((f: string) => fields.includes(f))))];
  if (x.after === null) { /* undo delete: сущность не должна существовать */ if (h.ents.has(x.id)) throw new ApiErr(409, 'UNDO_CONFLICT', 'exists', { conflicts: ['id'] }); }
  else if (conf.length) throw new ApiErr(409, 'UNDO_CONFLICT', 'conflict', { conflicts: conf });
  return withCtx(CTX.actor, 'undo', () => {
    let out: Json = null;
    if (x.before === null) { remove(h, h.ents.get(x.id)!); }
    else if (x.after === null) {
      const d = x.before; const kind = x.kind;
      const data = validate(h, kind, d, x.id);
      if (kind === 'account' || kind === 'recurring' || kind === 'rule') limitCheck(h, kind === 'account' ? 'accounts' : kind === 'recurring' ? 'recurring' : 'rules', live(h, kind).length + 1);
      if (kind === 'transaction') { data.recurringId = d.recurringId; data.bankId = d.bankId; data.pending = d.pending; }
      if (kind === 'account') data.reconciledThrough = d.reconciledThrough ?? null;
      lockCheck(h, kind, null, data);
      const nv = d.version + 1;
      const e: Ent = { kind, data: { id: x.id, ...data, version: nv }, fieldVer: Object.fromEntries(FIELDS[kind].map(f => [f, nv])), order: x.order || ++h.order };
      h.ents.set(x.id, e); bump(h, x.id, kind, false, null, FIELDS[kind]);
      // bump считает create — поправить action в аудите/истории не требуется спецификацией
      out = pub(h, e);
    } else {
      const e = h.ents.get(x.id)!; const patch: Json = {}; for (const f of x.changed) patch[f] = x.before[f];
      applyPatch(h, e, patch, true); out = pub(h, e);
    }
    h.undone.add(n); return { reverted: [out], seq: h.seq };
  });
}

// ---- регулярные выражения (линейное время: NFA Томпсона) ----
type RNode = { t: 'char'; c: (ch: string) => boolean } | { t: 'cat'; a: RNode[] } | { t: 'alt'; a: RNode[] } | { t: 'rep'; n: RNode; min: number; max: number } | { t: 'bol' } | { t: 'eol' } | { t: 'empty' };
function parseRe(src: string): RNode {
  let i = 0; const fail = () => { throw V('regex'); };
  const lc = (c: string) => c.toLowerCase();
  const esc = (c: string): (ch: string) => boolean => {
    if (c === 'd') return ch => /[0-9]/.test(ch); if (c === 'D') return ch => !/[0-9]/.test(ch);
    if (c === 'w') return ch => /[A-Za-z0-9_]/.test(ch); if (c === 'W') return ch => !/[A-Za-z0-9_]/.test(ch);
    if (c === 's') return ch => /\s/.test(ch); if (c === 'S') return ch => !/\s/.test(ch);
    if (/[A-Za-z0-9]/.test(c)) fail(); return ch => lc(ch) === lc(c);
  };
  function alt(): RNode { const a = [cat()]; while (src[i] === '|') { i++; a.push(cat()); } return a.length === 1 ? a[0] : { t: 'alt', a }; }
  function cat(): RNode { const a: RNode[] = []; while (i < src.length && src[i] !== '|' && src[i] !== ')') a.push(rep()); return a.length === 1 ? a[0] : a.length ? { t: 'cat', a } : { t: 'empty' }; }
  function num(): number { const st = i; while (/\d/.test(src[i] || '')) i++; if (st === i) fail(); const n = Number(src.slice(st, i)); if (n > 100) fail(); return n; }
  function rep(): RNode {
    let n = atom();
    for (;;) {
      const c = src[i];
      if (c === '*') { i++; n = { t: 'rep', n, min: 0, max: Infinity }; }
      else if (c === '+') { i++; n = { t: 'rep', n, min: 1, max: Infinity }; }
      else if (c === '?') { i++; n = { t: 'rep', n, min: 0, max: 1 }; }
      else if (c === '{') { i++; const mn = num(); let mx = mn; if (src[i] === ',') { i++; mx = src[i] === '}' ? Infinity : num(); } if (src[i] !== '}' || mx < mn) fail(); i++; n = { t: 'rep', n, min: mn, max: mx }; }
      else break;
      if ('*+?{'.includes(src[i] ?? '')) fail();
    }
    return n;
  }
  function atom(): RNode {
    const c = src[i++]; if (c === undefined) fail();
    if (c === '(') { if (src[i] === '?') { if (src[i + 1] !== ':') fail(); i += 2; } const n = alt(); if (src[i++] !== ')') fail(); return n; }
    if (c === '[') {
      let neg = false; if (src[i] === '^') { neg = true; i++; } const items: ((ch: string) => boolean)[] = []; let first = true;
      while (src[i] !== ']' || first) {
        first = false; let a = src[i++]; if (a === undefined) fail();
        if (a === '\\') { const e = src[i++]; if (e === undefined) fail(); items.push(esc(e)); continue; }
        if (src[i] === '-' && src[i + 1] !== ']' && src[i + 1] !== undefined) { i++; let b = src[i++]; if (b === '\\') b = src[i++]; if (b < a) fail(); const lo = a, hi = b; items.push(ch => [ch, ch.toLowerCase(), ch.toUpperCase()].some(x => x >= lo && x <= hi)); }
        else { const lit = a; items.push(ch => lc(ch) === lc(lit)); }
      }
      i++; return { t: 'char', c: ch => items.some(f => f(ch)) !== neg };
    }
    if (c === '.') return { t: 'char', c: ch => ch !== '\n' };
    if (c === '^') return { t: 'bol' }; if (c === '$') return { t: 'eol' };
    if (c === '\\') { const e = src[i++]; if (e === undefined) fail(); if (/[1-9bBkpPu]/.test(e)) fail(); return { t: 'char', c: esc(e) }; }
    if ('*+?{})|'.includes(c)) fail();
    return { t: 'char', c: ch => lc(ch) === lc(c) };
  }
  if (src.length > 200) fail();
  const r = alt(); if (i !== src.length) fail(); return r;
}
type St = { k: 'char'; f: (ch: string) => boolean; out: number } | { k: 'split'; a: number; b: number } | { k: 'bol'; out: number } | { k: 'eol'; out: number } | { k: 'match' } | { k: 'jmp'; out: number };
function compileRe(src: string) {
  const ast = parseRe(src); const S: St[] = [];
  const add = (s: St) => { S.push(s); return S.length - 1; };
  // компиляция в фрагменты: возвращает [start, патчи (функции, задающие выход)]
  function comp(n: RNode): [number, ((to: number) => void)[]] {
    if (n.t === 'char') { const k = add({ k: 'char', f: n.c, out: -1 }); return [k, [to => ((S[k] as Json).out = to)]]; }
    if (n.t === 'bol' || n.t === 'eol') { const k = add({ k: n.t, out: -1 } as St); return [k, [to => ((S[k] as Json).out = to)]]; }
    if (n.t === 'empty') { const k = add({ k: 'jmp', out: -1 }); return [k, [to => ((S[k] as Json).out = to)]]; }
    if (n.t === 'cat') { let [st, outs] = comp(n.a[0]); for (const x of n.a.slice(1)) { const [s2, o2] = comp(x); outs.forEach(f => f(s2)); outs = o2; } return [st, outs]; }
    if (n.t === 'alt') { const fr = n.a.map(comp); let st = fr[fr.length - 1][0]; const outs = fr.flatMap(f => f[1]);
      for (let j = fr.length - 2; j >= 0; j--) st = add({ k: 'split', a: fr[j][0], b: st }); return [st, outs]; }
    // rep: развернуть min копий + (max-min) необязательных или звезду
    const parts: [number, ((to: number) => void)[]][] = [];
    for (let j = 0; j < n.min; j++) parts.push(comp(n.n));
    if (n.max === Infinity) { const [s1, o1] = comp(n.n); const sp = add({ k: 'split', a: s1, b: -1 }); o1.forEach(f => f(sp)); parts.push([sp, [to => ((S[sp] as Json).b = to)]]); }
    else for (let j = n.min; j < n.max; j++) { const [s1, o1] = comp(n.n); const sp = add({ k: 'split', a: s1, b: -1 }); parts.push([sp, [...o1, to => ((S[sp] as Json).b = to)]]); }
    if (!parts.length) return comp({ t: 'empty' });
    let [st, outs] = parts[0]; for (const [s2, o2] of parts.slice(1)) { outs.forEach(f => f(s2)); outs = o2; } return [st, outs];
  }
  const [st, outs] = comp(ast); const m = add({ k: 'match' }); outs.forEach(f => f(m));
  return (text: string): boolean => {
    let cur = new Set<number>();
    const close = (set: Set<number>, k: number, pos: number) => {
      if (k < 0 || set.has(k)) return; set.add(k); const x = S[k];
      if (x.k === 'split') { close(set, x.a, pos); close(set, x.b, pos); }
      else if (x.k === 'jmp') close(set, x.out, pos);
      else if (x.k === 'bol') { if (pos === 0) close(set, x.out, pos); }
      else if (x.k === 'eol') { if (pos === text.length) close(set, x.out, pos); }
    };
    for (let pos = 0; pos <= text.length; pos++) {
      close(cur, st, pos);   // поиск вхождения: новый старт на каждой позиции
      for (const k of cur) if (S[k].k === 'match') return true;
      if (pos === text.length) break;
      const nx = new Set<number>(); for (const k of cur) { const x = S[k]; if (x.k === 'char' && x.f(text[pos])) close(nx, x.out, pos + 1); }
      cur = nx;
    }
    return false;
  };
}
const reCache = new Map<string, (t: string) => boolean>();
const reOf = (src: string) => { if (!reCache.has(src)) reCache.set(src, compileRe(src)); return reCache.get(src)!; };

// ---- правила ----
const COND_OPS: Record<string, string[]> = { payee: ['eq', 'contains', 'startsWith', 'regex'], note: ['eq', 'contains', 'startsWith', 'regex'], amount: ['eq', 'gt', 'gte', 'lt', 'lte'], type: ['eq'], accountId: ['eq'], weekday: ['in'] };
function validateRule(h: HH, d: Json): Json {
  const n = name(d.name); const pr = d.priority ?? 0; if (!isInt(pr) || pr < 0 || pr > 1000) throw V('priority');
  const en = d.enabled ?? true, st = d.stop ?? false; if (typeof en !== 'boolean' || typeof st !== 'boolean') throw V('flags');
  if (!Array.isArray(d.conditions) || d.conditions.length < 1 || d.conditions.length > 10) throw V('conditions');
  if (!Array.isArray(d.actions) || d.actions.length < 1 || d.actions.length > 10) throw V('actions');
  const conditions = d.conditions.map((c: Json) => {
    if (!c || !COND_OPS[c.field] || !COND_OPS[c.field].includes(c.op)) throw V('condition');
    if (c.field === 'payee' || c.field === 'note') { if (!isStr(c.value) || c.value.length > (c.op === 'regex' ? 200 : 100)) throw V('value'); if (c.op === 'regex') parseRe(c.value); }
    if (c.field === 'amount' && (!isInt(c.value) || c.value < 0)) throw V('value');
    if (c.field === 'type' && !['income', 'expense', 'transfer'].includes(c.value)) throw V('value');
    if (c.field === 'accountId') { if (!isStr(c.value) || h.ents.get(c.value)?.kind !== 'account' || !visData('account', h.ents.get(c.value)!.data)) throw V('accountId'); }
    if (c.field === 'weekday' && (!Array.isArray(c.value) || !c.value.length || !c.value.every((x: unknown) => isInt(x) && x >= 1 && x <= 7))) throw V('value');
    return { field: c.field, op: c.op, value: c.value };
  });
  const cat = (id: unknown) => { if (!isStr(id) || h.ents.get(id)?.kind !== 'category') throw V('categoryId'); return id; };
  const actions = d.actions.map((a: Json) => {
    if (a?.type === 'setCategory') return { type: a.type, categoryId: cat(a.categoryId) };
    if (a?.type === 'splitPercent') {
      if (!Array.isArray(a.parts) || !a.parts.length || a.parts.length > 20) throw V('parts');
      const seen = new Set(); let sum = 0;
      const parts = a.parts.map((x: Json) => { if (!isInt(x?.percent) || x.percent <= 0) throw V('percent'); cat(x.categoryId); if (seen.has(x.categoryId)) throw V('dup'); seen.add(x.categoryId); sum += x.percent; return { categoryId: x.categoryId, percent: x.percent }; });
      if (sum !== 100) throw V('percent sum'); return { type: a.type, parts };
    }
    if (a?.type === 'setPayee') { if (!isStr(a.value) || a.value.length > 100) throw V('value'); return { type: a.type, value: a.value }; }
    if (a?.type === 'addTag' || a?.type === 'removeTag') { if (!isStr(a.tag) || !TAG_RE.test(a.tag.trim().toLowerCase())) throw V('tag'); return { type: a.type, tag: a.tag.trim().toLowerCase() }; }
    if (a?.type === 'appendNote') { if (!isStr(a.text) || a.text.length > 200) throw V('text'); return { type: a.type, text: a.text }; }
    throw V('action');
  });
  return { name: n, priority: pr, enabled: en, stop: st, conditions, actions };
}
function ruleRefs(r: Json): string[] { return [...r.conditions.filter((c: Json) => c.field === 'accountId').map((c: Json) => c.value), ...r.actions.flatMap((a: Json) => a.type === 'setCategory' ? [a.categoryId] : a.type === 'splitPercent' ? a.parts.map((p: Json) => p.categoryId) : [])]; }
function isoWeekday(d: string) { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w === 0 ? 7 : w; }
function condOk(c: Json, t: Json): boolean {
  if (c.field === 'payee' || c.field === 'note') {
    const v = String(t[c.field]);
    if (c.op === 'regex') return reOf(c.value)(v);
    const a = v.trim().toLowerCase(), b = String(c.value).trim().toLowerCase();
    return c.op === 'eq' ? a === b : c.op === 'contains' ? a.includes(b) : a.startsWith(b);
  }
  if (c.field === 'amount') { const a = t.amount, b = c.value; return c.op === 'eq' ? a === b : c.op === 'gt' ? a > b : c.op === 'gte' ? a >= b : c.op === 'lt' ? a < b : a <= b; }
  if (c.field === 'type') return t.type === c.value;
  if (c.field === 'accountId') return t.accountId === c.value;
  return c.value.includes(isoWeekday(t.date));
}
function applyActions(h: HH, r: Json, t0: Json): Json {
  const t = JSON.parse(JSON.stringify(t0));
  for (const a of r.actions) {
    if (a.type === 'setCategory') { const c = h.ents.get(a.categoryId)?.data; if (t.type !== 'transfer' && c && c.kind === t.type) t.splits = [{ categoryId: a.categoryId, amount: t.amount }]; }
    else if (a.type === 'splitPercent') {
      if (t.type === 'transfer' || !a.parts.every((p: Json) => h.ents.get(p.categoryId)?.data.kind === t.type)) continue;
      const sp = a.parts.map((p: Json) => ({ categoryId: p.categoryId, amount: Math.floor(t.amount * p.percent / 100) }));
      const rest = t.amount - sp.reduce((s: number, x: Json) => s + x.amount, 0);
      let bi = 0; a.parts.forEach((p: Json, i: number) => { if (p.percent > a.parts[bi].percent) bi = i; }); sp[bi].amount += rest;
      t.splits = sp.filter((x: Json) => x.amount > 0);
    }
    else if (a.type === 'setPayee') t.payee = a.value;
    else if (a.type === 'addTag') t.tags = [...new Set([...t.tags, a.tag])].sort();
    else if (a.type === 'removeTag') t.tags = t.tags.filter((x: string) => x !== a.tag);
    else if (a.type === 'appendNote') t.note = (t.note + a.text).slice(0, 200);
  }
  return t;
}
function rulesOn(h: HH, t0: Json): Json {
  const rules = live(h, 'rule').filter(e => e.data.enabled).sort((a, b) => a.data.priority - b.data.priority || a.order - b.order);
  let t = t0;
  for (const r of rules) { if (!r.data.conditions.every((c: Json) => { try { return condOk(c, t); } catch { return false; } })) continue; t = applyActions(h, r.data, t); if (r.data.stop) break; }
  return t;
}
function applyRules(h: HH, t0: Json): Json {
  const rules = live(h, 'rule').filter(e => e.data.enabled).sort((a, b) => a.data.priority - b.data.priority || a.order - b.order);
  if (!rules.length) return t0;
  let t = t0;
  for (const r of rules) { if (!r.data.conditions.every((c: Json) => condOk(c, t))) continue; t = applyActions(h, r.data, t); if (r.data.stop) break; }
  if (JSON.stringify(t) === JSON.stringify(t0)) return t0;
  try { const v = validateTx(h, t, true); return { ...v, recurringId: t0.recurringId, bankId: t0.bankId, pending: t0.pending }; } catch (e) { if (e instanceof ApiErr) return t0; throw e; }
}

// ---- постраничный обход и поиск ----
const CUR_KEY = 'cursor-secret';
function encCur(o: Json) { const p = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${p}.${createHmac('sha256', CUR_KEY).update(p).digest('hex').slice(0, 16)}`; }
function decCur(c: string): Json { const [p, sig] = c.split('.'); if (!p || !sig || createHmac('sha256', CUR_KEY).update(p).digest('hex').slice(0, 16) !== sig) throw V('cursor'); try { return JSON.parse(Buffer.from(p, 'base64url').toString()); } catch { throw V('cursor'); } }
const txCmp = (a: Ent, b: Ent) => a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : b.order - a.order;
const afterKey = (e: Ent, k: Json) => e.data.date < k.d || (e.data.date === k.d && e.order < k.o);
function txPage(h: HH, q: URLSearchParams): Json {
  if (q.get('cursor') === null) {
    const lim = q.get('limit') === null ? 1000 : Number(q.get('limit'));
    const r = txList(h, q);
    if (q.get('offset') === null && Number.isInteger(lim) && lim >= 1 && r.length === lim) {   // заголовок для первой страницы
      const last = h.ents.get(r[r.length - 1].id)!; const more = filtered(h, q).some(e => afterKey(e, { d: last.data.date, o: last.order }));
      if (more) RESP_HEADERS['X-Next-Cursor'] = encCur({ d: last.data.date, o: last.order });
    }
    return r;
  }
  if (q.get('offset') !== null) throw V('cursor+offset');
  const lim = q.get('limit') === null ? 1000 : Number(q.get('limit')); if (!Number.isInteger(lim) || lim < 1 || lim > 1000) throw V('limit');
  const k = decCur(q.get('cursor')!); if (!isStr(k.d) || !isInt(k.o)) throw V('cursor');
  const all = filtered(h, q).filter(e => afterKey(e, k)).sort(txCmp);
  const page = all.slice(0, lim);
  if (all.length > lim) { const l = page[page.length - 1]; RESP_HEADERS['X-Next-Cursor'] = encCur({ d: l.data.date, o: l.order }); }
  return page.map(e => pub(h, e));
}
function filtered(h: HH, q: URLSearchParams): Ent[] {
  for (const k of ['from', 'to']) if (q.get(k) !== null && !validDate(q.get(k))) throw V(k);
  const acc = q.get('accountId'), from = q.get('from'), to = q.get('to'), cat = q.get('categoryId');
  return visEnts(h, 'transaction').filter(e => { const t = e.data;
    if (acc && t.accountId !== acc && t.toAccountId !== acc) return false; if (from && t.date < from) return false; if (to && t.date > to) return false;
    if (cat && !t.splits.some((s: Json) => s.categoryId === cat)) return false; return true; });
}
type QN = { t: 'and' | 'or'; a: QN[] } | { t: 'not'; a: QN } | { t: 'term'; f: (t: Json) => boolean };
function parseQuery(h: HH, src: string): QN {
  const toks: { k: string; v: string }[] = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '(' || c === ')') { toks.push({ k: c, v: c }); i++; continue; }
    if (c === '-' && (i === 0 || /[\s(]/.test(src[i - 1])) && src[i + 1] && !/[\s)]/.test(src[i + 1])) { toks.push({ k: '-', v: '-' }); i++; continue; }
    let v = ''; const quoted = src[i] === '"'; let anyQ = false;
    while (i < src.length && !/[\s()]/.test(src[i])) {
      if (src[i] === '"') { anyQ = true; i++; while (i < src.length && src[i] !== '"') { if (src[i] === '\\' && src[i + 1] === '"') { v += '"'; i += 2; continue; } v += src[i++]; } if (src[i] !== '"') throw V('quote'); i++; continue; }
      v += src[i++];
    }
    toks.push({ k: !anyQ && v === 'OR' ? 'OR' : 'w', v: quoted ? '\u0000' + v : v });
  }
  let p = 0;
  const money = (s: string) => { const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s); if (!m) throw V('amount'); return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')); };
  const name1 = (k: string, s: string) => { const l = live(h, k).filter(e => e.data.name.toLowerCase() === s.toLowerCase()); if (!l.length) throw V(k); return new Set(l.map(e => e.data.id)); };
  function term(raw: string): QN {
    const plain = raw.startsWith('\u0000'); const s = plain ? raw.slice(1) : raw;
    const ci = (x: string, y: string) => x.toLowerCase().includes(y.toLowerCase());
    const m = plain ? null : /^([a-z]+):(.*)$/.exec(s);
    if (!m) { if (!s || (!plain && /^-+$/.test(s))) throw V('empty'); return { t: 'term', f: t => ci(t.payee, s) || ci(t.note, s) }; }
    let [, key, val] = m; if (val.startsWith('\u0000')) val = val.slice(1);
    // значение в кавычках после префикса: payee:"a b" — токенайзер уже снял кавычки
    if (!val) throw V('empty value');
    if (key === 'payee' || key === 'note') return { t: 'term', f: t => ci(t[key], val) };
    if (key === 'tag') { const tg = val.toLowerCase(); return { t: 'term', f: t => t.tags.includes(tg) }; }
    if (key === 'type') { if (!['income', 'expense', 'transfer'].includes(val)) throw V('type'); return { t: 'term', f: t => t.type === val }; }
    if (key === 'account') { const ids = name1('account', val); return { t: 'term', f: t => ids.has(t.accountId) || ids.has(t.toAccountId) }; }
    if (key === 'category') { const ids = name1('category', val); return { t: 'term', f: t => t.splits.some((x: Json) => ids.has(x.categoryId)) }; }
    if (key === 'amount') {
      const r = /^(\d+(?:\.\d{1,2})?)\.\.(\d+(?:\.\d{1,2})?)$/.exec(val); if (r) { const a = money(r[1]), b = money(r[2]); return { t: 'term', f: t => t.amount >= a && t.amount <= b }; }
      const o = /^(>=|<=|>|<)?(.+)$/.exec(val)!; const n = money(o[2]); const op = o[1] || '=';
      return { t: 'term', f: t => op === '=' ? t.amount === n : op === '>' ? t.amount > n : op === '>=' ? t.amount >= n : op === '<' ? t.amount < n : t.amount <= n };
    }
    if (key === 'date') {
      if (validDate(val)) return { t: 'term', f: t => t.date === val };
      if (validMonth(val)) return { t: 'term', f: t => t.date.startsWith(val + '-') };
      const r = /^([^.]*)\.\.([^.]*)$/.exec(val); if (!r || (!r[1] && !r[2]) || (r[1] && !validDate(r[1])) || (r[2] && !validDate(r[2]))) throw V('date');
      return { t: 'term', f: t => (!r[1] || t.date >= r[1]) && (!r[2] || t.date <= r[2]) };
    }
    throw V('prefix');
  }
  function orE(): QN { const a = [andE()]; while (toks[p]?.k === 'OR') { p++; a.push(andE()); } return a.length === 1 ? a[0] : { t: 'or', a }; }
  function andE(): QN { const a: QN[] = []; while (p < toks.length && toks[p].k !== ')' && toks[p].k !== 'OR') a.push(un()); if (!a.length) throw V('empty'); return a.length === 1 ? a[0] : { t: 'and', a }; }
  function un(): QN { const tk = toks[p++]; if (tk.k === '-') { if (p >= toks.length) throw V('dangling -'); return { t: 'not', a: un() }; } if (tk.k === '(') { const e = orE(); if (toks[p++]?.k !== ')') throw V('paren'); return e; } if (tk.k === 'w') return term(tk.v); throw V('syntax'); }
  if (!toks.length) throw V('empty query');
  const e = orE(); if (p !== toks.length) throw V('syntax'); return e;
}
const evalQ = (n: QN, t: Json): boolean => n.t === 'term' ? n.f(t) : n.t === 'not' ? !evalQ(n.a, t) : n.t === 'and' ? n.a.every(x => evalQ(x, t)) : n.a.some(x => evalQ(x, t));
function search(h: HH, q: URLSearchParams): Json {
  const qs = q.get('q'); if (!isStr(qs)) throw V('q'); const lim = q.get('limit') === null ? 50 : Number(q.get('limit')); if (!Number.isInteger(lim) || lim < 1 || lim > 200) throw V('limit');
  const ast = parseQuery(h, qs);
  let all = visEnts(h, 'transaction').filter(e => evalQ(ast, e.data)).sort(txCmp); const total = all.length;
  if (q.get('cursor') !== null) { const k = decCur(q.get('cursor')!); all = all.filter(e => afterKey(e, k)); }
  const page = all.slice(0, lim); const l = page[page.length - 1];
  return { items: page.map(e => pub(h, e)), total, nextCursor: all.length > lim ? encCur({ d: l.data.date, o: l.order }) : null };
}

// ---- общие расходы ----
function validateShared(h: HH, type: string, amount: number, s: Json): Json {
  if (s === null) return null;
  if (type !== 'expense' || typeof s !== 'object' || Array.isArray(s)) throw V('shared');
  const mem = new Map(h.members.map(m => [m.userId, m.role]));
  if (!isStr(s.paidBy) || !mem.has(s.paidBy) || mem.get(s.paidBy) === 'viewer') throw V('paidBy');
  if (!['equal', 'exact', 'percent', 'weights'].includes(s.mode)) throw V('mode');
  if (!Array.isArray(s.parts) || s.parts.length < 1 || s.parts.length > 10) throw V('parts');
  const seen = new Set();
  const parts = s.parts.map((x: Json) => { if (!x || !isStr(x.userId) || !mem.has(x.userId) || seen.has(x.userId)) throw V('part'); seen.add(x.userId);
    if (s.mode === 'equal') return { userId: x.userId };
    const v = x.value;
    if (s.mode === 'exact' && (!isInt(v) || v < 0)) throw V('value');
    if (s.mode === 'weights' && (!isInt(v) || v <= 0)) throw V('value');
    if (s.mode === 'percent' && (typeof v !== 'number' || v <= 0 || Math.round(v * 100) !== Math.round(v * 100 * 1e6) / 1e6 || Math.abs(v * 100 - Math.round(v * 100)) > 1e-9)) throw V('value');
    return { userId: x.userId, value: v }; });
  if (s.mode === 'exact' && parts.reduce((a: number, x: Json) => a + x.value, 0) !== amount) throw V('exact sum');
  if (s.mode === 'percent' && parts.reduce((a: number, x: Json) => a + Math.round(x.value * 100), 0) !== 10000) throw V('percent sum');
  return { paidBy: s.paidBy, mode: s.mode, parts };
}
function shares(s: Json, amount: number): number[] {
  const P = s.parts;
  if (s.mode === 'exact') return P.map((x: Json) => x.value);
  if (s.mode === 'equal') { const k = P.length; const b = Math.floor(amount / k); let r = amount - b * k; return P.map(() => b + (r-- > 0 ? 1 : 0)); }
  const w = P.map((x: Json) => s.mode === 'percent' ? Math.round(x.value * 100) : x.value); const W = s.mode === 'percent' ? 10000 : w.reduce((a: number, b: number) => a + b, 0);
  const base = w.map((x: number) => Math.floor(amount * x / W)); const frac = w.map((x: number) => (amount * x) % W);
  let r = amount - base.reduce((a: number, b: number) => a + b, 0);
  const ord = P.map((_: Json, i: number) => i).sort((a: number, b: number) => frac[b] - frac[a] || a - b);
  for (const i of ord) { if (r <= 0) break; base[i]++; r--; }
  return base;
}
function withShares(s: Json, amount: number): Json { const sh = shares(s, amount); return { ...s, parts: s.parts.map((p: Json, i: number) => ({ ...p, share: sh[i] })) }; }
function sharedRefs(h: HH, uid: string) { return live(h, 'transaction').some(e => e.data.shared && (e.data.shared.paidBy === uid || e.data.shared.parts.some((p: Json) => p.userId === uid))); }
function validateSettlement(h: HH, d: Json): Json {
  const mem = new Set(h.members.map(m => m.userId));
  if (!isStr(d.from) || !isStr(d.to) || !mem.has(d.from) || !mem.has(d.to) || d.from === d.to) throw V('from/to');
  if (!isInt(d.amount) || d.amount <= 0) throw V('amount'); if (!validDate(d.date)) throw V('date');
  return { from: d.from, to: d.to, amount: d.amount, date: d.date, createdBy: d.createdBy ?? CTX.actor };
}
function settle(h: HH): Json {
  const txs = live(h, 'transaction').filter(e => e.data.shared);
  needRates(h, txs.map(e => ({ currency: h.ents.get(e.data.accountId)!.data.currency, date: e.data.date })));
  const bal = new Map(h.members.map(m => [m.userId, { userId: m.userId, paid: 0, owed: 0, net: 0 }]));
  const g = (u: string) => { if (!bal.has(u)) bal.set(u, { userId: u, paid: 0, owed: 0, net: 0 }); return bal.get(u)!; };
  for (const e of txs) {
    const t = e.data; const cur = h.ents.get(t.accountId)!.data.currency; const sh = shares(t.shared, t.amount);
    const tb = conv(h, t.amount, cur, t.date); const cb = sh.map(x => conv(h, x, cur, t.date));
    let bi = 0; cb.forEach((x, i) => { if (x > cb[bi]) bi = i; }); cb[bi] += tb - cb.reduce((a, b) => a + b, 0);
    g(t.shared.paidBy).paid += tb; t.shared.parts.forEach((p: Json, i: number) => (g(p.userId).owed += cb[i]));
  }
  for (const e of live(h, 'settlement')) { g(e.data.from).paid += e.data.amount; g(e.data.to).owed += e.data.amount; }
  for (const b of bal.values()) b.net = b.paid - b.owed;
  const order = h.members.map(m => m.userId);
  const balances = [...bal.values()].filter(b => order.includes(b.userId) || b.paid || b.owed).sort((a, b) => { const ia = order.indexOf(a.userId), ib = order.indexOf(b.userId); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
  const net = new Map(balances.map(b => [b.userId, b.net])); const transfers: Json[] = [];
  for (let guard = 0; guard < 1000; guard++) {
    const ds = [...net.entries()].filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
    const cs = [...net.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    if (!ds.length || !cs.length) break;
    const amt = Math.min(-ds[0][1], cs[0][1]); transfers.push({ from: ds[0][0], to: cs[0][0], amount: amt });
    net.set(ds[0][0], ds[0][1] + amt); net.set(cs[0][0], cs[0][1] - amt);
  }
  return { baseCurrency: h.baseCurrency, balances, transfers };
}

// ---- исходящие вебхуки ----
const HOOK_EVENTS = ['transaction.created', 'transaction.updated', 'transaction.deleted', 'account.created', 'account.updated', 'account.deleted', 'budget.threshold', 'member.added', 'member.removed', 'billing.plan_changed'];
function hookEvent(h: HH, type: string, data: Json) {
  const ev = { id: `evt_${randomUUID()}`, type, created: new Date(now()).toISOString(), householdId: h.id, data };
  for (const w of h.hooks) if (w.active && (w.events.includes('*') || w.events.includes(type))) w.queue.push({ ev, status: 'pending', attempts: 0, lastStatus: null, lastError: null, nextAt: 0 });
}
function entityEvent(h: HH, kind: string, action: string, data: Json) {
  if (kind === 'transaction' || kind === 'account') { const d = { ...data }; delete d.balance; if (kind === 'transaction' && d.shared) d.shared = withShares(d.shared, d.amount);
    hookEvent(h, `${kind}.${action === 'create' ? 'created' : action === 'update' ? 'updated' : 'deleted'}`, { [kind]: d }); }
  if (kind === 'transaction' || kind === 'budget' || kind === 'category') thresholdCheck(h);
}
function thresholdCheck(h: HH) {
  if (!h.hooks.some(w => w.active && (w.events.includes('*') || w.events.includes('budget.threshold')))) return;
  const tm = todayOf(h).slice(0, 7);
  for (const e of live(h, 'budget')) {
    if (e.data.month > tm) continue;
    let st: Json; try { st = budgetStatus(h, e.data.month, e.data.categoryId); } catch { continue; }
    if (st.available <= 0) continue;
    for (const th of [80, 100]) { const k = `${e.data.id}|${th}`; if (!h.thresholds.has(k) && st.spent * 100 >= st.available * th) { h.thresholds.add(k);
      hookEvent(h, 'budget.threshold', { budgetId: e.data.id, month: e.data.month, categoryId: e.data.categoryId, threshold: th, spent: st.spent, available: st.available }); } }
  }
}
function planCheck(h: HH) { const p = effPlan(h); if (h.lastPlan !== p) { const f = h.lastPlan; h.lastPlan = p; hookEvent(h, 'billing.plan_changed', { from: f, to: p }); } }
const BACKOFF = [1000, 2000, 4000, 8000];
async function deliverTick() {
  for (const h of hhs.values()) for (const w of h.hooks) {
    if (w.inflight || !w.active) continue;
    const d = w.queue.find((x: Json) => x.status === 'pending'); if (!d || d.nextAt > now()) continue;
    w.inflight = true;
    (async () => {
      const raw = JSON.stringify(d.ev); const t = Math.floor(now() / 1000);
      const sig = createHmac('sha256', w.secret).update(`${t}.${raw}`).digest('hex');
      let st = -1, er: string | null = null;
      try { const r = await fetch(w.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Webhook-Id': d.ev.id, 'X-Webhook-Signature': `t=${t},v1=${sig}` }, body: raw, signal: AbortSignal.timeout(5000) }); st = r.status; await r.text().catch(() => ''); }
      catch (e) { er = String((e as Error).message || e); }
      d.attempts++; d.lastStatus = st < 0 ? null : st; d.lastError = er ?? (st >= 200 && st < 300 ? null : `HTTP ${st}`);
      if (st >= 200 && st < 300) d.status = 'delivered';
      else if (st === 410) { w.active = false; for (const x of w.queue) if (x.status === 'pending') x.status = 'dead'; }
      else if (d.attempts >= 5) d.status = 'dead';
      else d.nextAt = now() + BACKOFF[d.attempts - 1];
    })().finally(() => { w.inflight = false; });
  }
}
setInterval(() => { void deliverTick(); }, 100);

// ---- банк (OpenLedger) ----
const OL = process.env.OPENLEDGER_URL || process.env.PAYBILL_URL || '', OL_KEY = process.env.OPENLEDGER_KEY || 'ol_test_key';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function ol(method: string, path: string, body?: Json): Promise<[number, Json]> {
  let tries = 0, waits = 0;
  for (;;) {
    let r: Response;
    try { r = await fetch(OL + path, { method, headers: { Authorization: `Bearer ${OL_KEY}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { if (++tries >= 5) throw new ApiErr(502, 'BANK_ERROR', 'network'); await sleep(100); continue; }
    if (r.status === 429 && waits++ < 10) { await sleep(Number(r.headers.get('retry-after') || 1) * 1000); continue; }
    if (r.status >= 500) { if (++tries >= 5) throw new ApiErr(502, 'BANK_ERROR', 'server'); await sleep(100); continue; }
    return [r.status, await r.json().catch(() => null)];
  }
}
function uncategorized(h: HH, kind: string): string {
  const ex = live(h, 'category').find(e => e.data.kind === kind && e.data.name.toLowerCase() === 'uncategorized'); if (ex) return ex.data.id;
  return create(h, 'category', { name: 'Uncategorized', kind }).data.id;
}
function opTx(op: Json) {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(op.amount)); if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0')); if (!cents) return null;
  return { type: m[1] ? 'income' : 'expense', amount: cents, date: op.date, payee: String(op.name ?? '').slice(0, 100) };
}
function bankApply(h: HH, L: Json, page: Json, cnt: Json) {
  const acc = h.ents.get(L.accountId); if (!acc) return;
  const byBank = (id: string) => live(h, 'transaction').find(e => e.data.bankId === id && e.data.accountId === L.accountId);
  const sig = (op: Json) => JSON.stringify([op.amount, op.date, op.name, op.pending, op.pendingId ?? null]);
  const newTx = (op: Json, o: Json) => {
    if (txLockCode(h, { ...o, accountId: L.accountId })) return;
    const cat = uncategorized(h, o.type);
    const e = create(h, 'transaction', { ...o, accountId: L.accountId, note: '', splits: [{ categoryId: cat, amount: o.amount }], __bankId: op.id, __pending: !!op.pending, __forceRules: true });
    e.bankVer = e.data.version; cnt.added++;
  };
  const upd = (e: Ent, op: Json, o: Json, opts: { force?: boolean } = {}) => {
    const patch: Json = { bankId: op.id, pending: !!op.pending }; const bv = e.bankVer ?? 0;
    const free = (f: string) => opts.force || !(e.fieldVer[f] > bv);
    if (free('payee')) patch.payee = o.payee; if (free('date')) patch.date = o.date;
    if (free('amount') && o.type === e.data.type) {
      if (e.data.splits.length === 1) { patch.amount = o.amount; patch.splits = [{ categoryId: e.data.splits[0].categoryId, amount: o.amount }]; }
      else if (opts.force) { patch.amount = o.amount; patch.splits = [{ categoryId: uncategorized(h, o.type), amount: o.amount }]; }
    }
    const ch = applyPatch(h, e, patch, true);
    if (opts.force && patch.splits && e.data.splits.length === 1 && e.data.splits[0].categoryId === uncategorized(h, o.type)) { const r = applyRules(h, e.data); if (r !== e.data) applyPatch(h, e, { splits: r.splits, payee: r.payee, note: r.note, tags: r.tags }, true); }
    e.bankVer = e.data.version; if (ch.length) cnt.updated++;
  };
  const doAdded = (op: Json) => {
    if (op.accountId !== L.bankAccountId) return; const o = opTx(op); if (!o) return;
    const seen = L.seen.get(op.id);
    if (seen !== undefined) { if (seen === sig(op)) return; const e = byBank(op.id); L.seen.set(op.id, sig(op)); if (e) upd(e, op, o); return; }
    L.seen.set(op.id, sig(op));
    if (!op.pending && op.pendingId) { const e = byBank(op.pendingId); if (e) { upd(e, op, o, { force: true }); return; } }
    if (!op.pending) {
      const cands = live(h, 'transaction').filter(e => !inClosed(h, e.data.date) && e.data.accountId === L.accountId && e.data.bankId === null && e.data.type === o.type && e.data.amount === o.amount
        && Math.abs(Date.parse(e.data.date) - Date.parse(o.date)) <= 3 * 86400e3);
      cands.sort((a, b) => Math.abs(Date.parse(a.data.date) - Date.parse(o.date)) - Math.abs(Date.parse(b.data.date) - Date.parse(o.date)) || a.order - b.order);
      if (cands.length) { applyPatch(h, cands[0], { bankId: op.id }, true); cands[0].bankVer = cands[0].data.version; cnt.matched++; return; }
    }
    newTx(op, o);
  };
  const skipLocked = (f: () => void) => { try { f(); } catch (x) { if (!(x instanceof ApiErr) || !['PERIOD_CLOSED', 'RECONCILED'].includes(x.code)) throw x; } };
  for (const op of page.added || []) skipLocked(() => doAdded(op));
  for (const op of page.modified || []) skipLocked(() => {
    if (op.accountId !== L.bankAccountId) return; const e = byBank(op.id);
    if (!e) { doAdded(op); return; } const o = opTx(op); if (!o) return;
    if (L.seen.get(op.id) === sig(op)) return; L.seen.set(op.id, sig(op)); upd(e, op, o);
  });
  for (const r of page.removed || []) skipLocked(() => {
    const e = byBank(r.id); if (!e) return;
    if (e.data.pending) { remove(h, e); cnt.removed++; }
    else if (!e.data.tags.includes('bank-removed')) { applyPatch(h, e, { tags: [...e.data.tags, 'bank-removed'] }, true); e.bankVer = e.data.version; cnt.removed++; }
  });
}
async function bankSync(h: HH): Promise<Json> {
  if (h.bankBusy) throw C409('BUSY'); h.bankBusy = true;
  try {
    const out: Json[] = [];
    for (const L of h.bankLinks.values()) {
      const cnt = { accountId: L.accountId, added: 0, updated: 0, removed: 0, matched: 0 };
      for (let guard = 0; guard < 10000; guard++) {
        const [st, b] = await ol('GET', `/v1/links/${L.linkId}/transactions?count=100${L.cursor ? `&cursor=${encodeURIComponent(L.cursor)}` : ''}`);
        if (st === 400 && b?.error === 'CURSOR_RESET') { L.cursor = null; continue; }
        if (st !== 200) throw new ApiErr(502, 'BANK_ERROR', `status ${st}`);
        withCtx('system', 'bank', () => bankApply(h, L, b, cnt)); L.cursor = b.nextCursor;
        if (!b.hasMore) break;
      }
      L.lastSyncAt = new Date(now()).toISOString(); out.push(cnt);
    }
    return { accounts: out };
  } finally { h.bankBusy = false; }
}

// ---- аккаунт ----
function exportUser(u: User): Json {
  return { user: { id: u.id, email: u.email, createdAt: u.createdAt }, households: [...hhs.values()].filter(h => h.members.some(m => m.userId === u.id)).map(h => ({
    id: h.id, name: h.name, role: h.members.find(m => m.userId === u.id)!.role, baseCurrency: h.baseCurrency, timezone: h.timezone,
    ...((v) => ({ accounts: live(h, 'account').filter(e => visData('account', e.data, v)).map(e => pub(h, e)), transactions: live(h, 'transaction').filter(e => visData('transaction', e.data, v)).sort(txCmp).map(e => pub(h, e)),
      recurring: live(h, 'recurring').filter(e => visData('recurring', e.data, v)).map(e => pub(h, e)), rules: live(h, 'rule').filter(e => visData('rule', e.data, v)).map(e => pub(h, e)) }))(visOf(h, u.id)),
    categories: live(h, 'category').map(e => pub(h, e)), budgets: live(h, 'budget').map(e => pub(h, e)), settlements: live(h, 'settlement').map(e => pub(h, e)),
    conversations: [...convs.values()].filter(c => c.hid === h.id && c.userId === u.id).map(c => ({ id: c.id, createdAt: c.createdAt, messages: c.msgs })) })) };
}
async function deleteUser(u: User, password: unknown) {
  if (password !== u.password) throw new ApiErr(401, 'UNAUTHORIZED');
  const mine = [...hhs.values()].filter(h => h.members.some(m => m.userId === u.id));
  const blocked = mine.filter(h => h.members.find(m => m.userId === u.id)!.role === 'owner' && h.members.length > 1);
  if (blocked.length) throw new ApiErr(409, 'OWNER_MUST_TRANSFER', 'transfer first', { households: blocked.map(h => h.id) });
  for (const h of mine) {
    if (h.members.length === 1) { const b = bill(h); if (b.sub && b.sub.status !== 'canceled') { try { await pb('POST', `/v1/subscriptions/${b.sub.id}/cancel`, { atPeriodEnd: false }, randomUUID()); } catch { /* провайдер недоступен */ } }
      liveKick(h, u.id); hhs.delete(h.id); }
    else removeMember(h, u.id);
  }
  for (const [id, c] of convs) if (c.userId === u.id) convs.delete(id);
  users.delete(u.id); byEmail.delete(u.email); deletedUsers.add(u.id);
}
function backup(h: HH): Json {
  const strip = (e: Ent) => { const d = { ...e.data }; delete d.version; return d; };
  return { format: 'fb-backup/1', household: { name: h.name, baseCurrency: h.baseCurrency, timezone: h.timezone },
    accounts: live(h, 'account').map(strip), categories: live(h, 'category').map(strip), transactions: live(h, 'transaction').map(strip), ...(P2 ? { payees: live(h, 'payee').map(strip) } : {}), budgets: live(h, 'budget').map(strip),
    recurring: live(h, 'recurring').map(strip), rules: live(h, 'rule').map(strip), rates: [...h.rates.values()].map(r => ({ currency: r.currency, date: r.date, rate: r.rate })), settlements: live(h, 'settlement').map(strip),
    trades: live(h, 'trade').map(strip), prices: [...(h.prices?.values() ?? [])].sort((a, b) => a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : a.date < b.date ? -1 : 1).map(x => ({ ...x })), loans: live(h, 'loan').map(strip),
    entities: live(h, 'entity').map(strip), ownerships: live(h, 'ownership').map(strip), assets: live(h, 'asset').map(strip), valuations: live(h, 'valuation').map(strip), fundflows: live(h, 'fundflow').map(strip), vendors: live(h, 'vendor').map(strip), bills: live(h, 'bill').map(strip), events: live(h, 'event').map(strip), approvalPolicy: h.approvalPolicy ?? [],
    books: [...(h.books ?? new Map()).entries()].map(([entityId, b]) => ({ entityId, ...JSON.parse(JSON.stringify(b)) })), entries: JSON.parse(JSON.stringify(h.entries ?? [])),
    ...(PF ? { fixedAssets: FAS(h).map(x => JSON.parse(JSON.stringify(x))), dividends: DIVS(h).map(x => JSON.parse(JSON.stringify(pubDiv(x)))) } : {}), ...(PL ? { leases: LEASES(h).map(x => JSON.parse(JSON.stringify(P5 ? { ...x, version: x.version ?? 1, postedThrough: leasePT(x) } : x))) } : {}) };
}
function restore(u: User, b: Json): Json {
  if (!b || b.format !== 'fb-backup/1' || !b.household) throw V('format');
  for (const k of ['accounts', 'categories', 'transactions', 'budgets', 'recurring', 'rules', 'rates', 'settlements']) if (!Array.isArray(b[k])) throw V(k);
  const hn = name(b.household.name); if (!isStr(b.household.baseCurrency) || !CUR_RE.test(b.household.baseCurrency)) throw V('currency');
  const tz = b.household.timezone ?? 'UTC'; if (!validTz(tz)) throw V('timezone');
  const h = newHH(hn, b.household.baseCurrency, u.id, tz);
  const map = new Map<string, string>(); const m = (id: unknown) => { if (!isStr(id) || !map.has(id)) throw V('dangling ref'); return map.get(id)!; };
  const mo = (id: unknown) => (id === null || id === undefined ? null : m(id));
  try {
    withCtx(u.id, 'rest', () => {
      for (const k of ['entities', 'ownerships', 'assets', 'valuations', 'fundflows']) if (b[k] !== undefined && !Array.isArray(b[k])) throw V(k);
      for (const x of b.entities ?? []) { const e = create(h, 'entity', x); map.set(x.id, e.data.id); }
      for (const x of b.ownerships ?? []) create(h, 'ownership', { ...x, ownerId: m(x.ownerId), ownedId: m(x.ownedId) });
      for (const a of b.accounts) { const e = create(h, 'account', { ...a, entityId: mo(a.entityId), __noLimits: true }); map.set(a.id, e.data.id); }
      for (const x of b.assets ?? []) { const e = create(h, 'asset', { ...x, entityId: mo(x.entityId) }); map.set(x.id, e.data.id); }
      for (const x of b.valuations ?? []) create(h, 'valuation', { ...x, assetId: m(x.assetId) });
      for (const x of b.fundflows ?? []) create(h, 'fundflow', { ...x, assetId: m(x.assetId) });
      for (const c of b.categories) { const e = create(h, 'category', c); map.set(c.id, e.data.id); }
      if (P2) for (const x of b.payees ?? []) { const e = create(h, 'payee', x); map.set(x.id, e.data.id); }
      for (const r of b.rates) { const mm = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(r.rate)); if (!mm || !validDate(r.date) || !CUR_RE.test(r.currency)) throw V('rate');
        const micro = BigInt(mm[1]) * 1000000n + BigInt((mm[2] || '').padEnd(6, '0')); h.rates.set(`${r.currency}|${r.date}`, { currency: r.currency, date: r.date, rate: `${BigInt(mm[1])}.${(mm[2] || '').padEnd(6, '0')}`, micro }); }
      const ruleData = (r: Json) => ({ ...r, conditions: r.conditions.map((c: Json) => c.field === 'accountId' ? { ...c, value: m(c.value) } : c),
        actions: r.actions.map((a: Json) => a.type === 'setCategory' ? { ...a, categoryId: m(a.categoryId) } : a.type === 'splitPercent' ? { ...a, parts: a.parts.map((p: Json) => ({ ...p, categoryId: m(p.categoryId) })) } : a) });
      for (const r of b.rules) { const e = create(h, 'rule', { ...ruleData(r), __noLimits: true }); map.set(r.id, e.data.id); }
      const txd = (t: Json) => ({ ...t, accountId: m(t.accountId), toAccountId: mo(t.toAccountId), splits: (t.splits || []).map((s: Json) => ({ ...s, categoryId: m(s.categoryId) })) });
      for (const r of b.recurring) { const e = create(h, 'recurring', { ...r, template: txd(r.template), __noLimits: true }); map.set(r.id, e.data.id); }
      const mem = new Set(h.members.map(x => x.userId));
      for (const t of b.transactions) {
        const sh = t.shared && [t.shared.paidBy, ...t.shared.parts.map((p: Json) => p.userId)].every((x: string) => mem.has(x)) ? { ...t.shared, parts: t.shared.parts.map((p: Json) => { const q = { ...p }; delete q.share; return q; }) } : null;
        const e = create(h, 'transaction', { ...txd(t), shared: sh, __recurringId: mo(t.recurringId), __bankId: t.bankId ?? null, __pending: !!t.pending, __noRules: true });
        if (e.data.recurringId) h.generated.add(`${e.data.recurringId}|${e.data.date}`); map.set(t.id, e.data.id);
      }
      for (const x of b.budgets) create(h, 'budget', { ...x, categoryId: m(x.categoryId) });
      for (const x of b.settlements) if (mem.has(x.from) && mem.has(x.to)) create(h, 'settlement', x);
      for (const k of ['trades', 'prices', 'loans']) if (b[k] !== undefined && !Array.isArray(b[k])) throw V(k);
      for (const x of b.prices ?? []) { if (!SYM_RE.test(x?.symbol ?? '') || !validDate(x.date) || !isInt(x.price) || x.price <= 0) throw V('price'); (h.prices ??= new Map()).set(`${x.symbol}|${x.date}`, { symbol: x.symbol, date: x.date, price: x.price }); }
      for (const x of b.trades ?? []) create(h, 'trade', { ...x, accountId: m(x.accountId), __noLimits: true });
      for (const k of ['vendors', 'bills']) if (b[k] !== undefined && !Array.isArray(b[k])) throw V(k);
      for (const x of b.vendors ?? []) { const e = create(h, 'vendor', { ...x, defaultCategoryId: mo(x.defaultCategoryId) }); map.set(x.id, e.data.id); }
      for (const x of b.bills ?? []) { const srv: Json = {}; for (const f of BILL_SRV) srv[f] = x[f]; srv.transactionId = mo(x.transactionId);
        create(h, 'bill', { ...x, vendorId: m(x.vendorId), accountId: m(x.accountId), entityId: mo(x.entityId), categoryId: m(x.categoryId), __bill: srv }); }
      if (b.events !== undefined && !Array.isArray(b.events)) throw V('events');
      for (const x of b.events ?? []) create(h, 'event', { ...x, entityId: mo(x.entityId), __completed: x.completed ?? [] });
      for (const k of ['books', 'entries']) if (b[k] !== undefined && !Array.isArray(b[k])) throw V(k);
      for (const x of b.books ?? []) { (h.books ??= new Map()).set(m(x.entityId), { framework: x.framework, currency: x.currency, closedYears: [...x.closedYears], custom: [...x.custom] }); }
      for (const x of b.entries ?? []) (h.entries ??= []).push({ ...x, id: randomUUID(), entityId: m(x.entityId), reversalOf: null, __old: x.id, lines: x.lines.map((l: Json) => ({ ...l, partnerId: mo(l.partnerId) })) });
      if (PF) { const em = new Map((h.entries ?? []).filter(x => x.__old).map(x => [x.__old, x.id])); const me = (id: string | null) => id === null ? null : em.get(id) ?? null;
        for (const x of b.fixedAssets ?? []) FAS(h).push({ ...x, id: randomUUID(), entityId: m(x.entityId), posted: Object.fromEntries(Object.entries(x.posted ?? {}).map(([k, v]) => [k, me(v as string | null)])) });
        for (const x of b.dividends ?? []) DIVS(h).push({ ...x, id: randomUUID(), entityId: m(x.entityId), recipients: x.recipients.map((r: Json) => ({ ...r, entityId: m(r.entityId) })), entryIds: x.entryIds.map(me), __fw: x.__fw ?? h.books?.get(m(x.entityId))?.framework });
        if (PL) for (const x of b.leases ?? []) { const nl: Json = { ...x, order: undefined, id: randomUUID(), entityId: m(x.entityId), recognized: x.recognized === undefined ? undefined : me(x.recognized), posted: Object.fromEntries(Object.entries(x.posted ?? {}).map(([k, v]) => [k, me(v as string | null)])), mods: (x.mods ?? []).map((md: Json) => ({ ...md, entryId: me(md.entryId) })) }; LEASES(h).push(nl); leaseBump(h, nl, null); } }
      for (const x of h.entries ?? []) if (x.__old) { const src = (b.entries ?? []).find((y: Json) => y.id === x.__old); if (src?.reversalOf) x.reversalOf = h.entries!.find(z => z.__old === src.reversalOf)?.id ?? null; }
      for (const x of h.entries ?? []) delete x.__old;
      if (b.approvalPolicy !== undefined) { if (!Array.isArray(b.approvalPolicy)) throw V('approvalPolicy'); h.approvalPolicy = b.approvalPolicy.map((r: Json) => ({ minAmount: r.minAmount, approvals: r.approvals })); }
      for (const x of b.loans ?? []) create(h, 'loan', { ...x, entityId: mo(x.entityId), assetId: mo(x.assetId), accountId: mo(x.accountId) });
      for (const a of b.accounts) if (a.reconciledThrough) { if (!validDate(a.reconciledThrough)) throw V('reconciledThrough'); h.ents.get(map.get(a.id)!)!.data.reconciledThrough = a.reconciledThrough; }
    });
  } catch (e) { hhs.delete(h.id); throw e; }
  return { id: h.id, name: h.name, baseCurrency: h.baseCurrency, role: 'owner', timezone: h.timezone, closedThrough: null };
}

function accessView(h: HH, uid: string) { const m = h.members.find(x => x.userId === uid); const st = m && m.role !== 'owner' ? h.access?.get(uid) : undefined; const se = m && m.role !== 'owner' ? h.entAccess?.get(uid) : undefined; return { userId: uid, accounts: st ? [...st].sort() : 'all', entities: se ? [...se].sort() : 'all' }; }
// ---- ASSETS.md ----
const AKINDS = ['real_estate', 'private_fund', 'art', 'vehicle', 'other'];
function refOpt(h: HH, kind: string, v: unknown): string | null { if (v === undefined || v === null) return null; if (!isStr(v)) throw V(kind); get(h, kind, v); return v; }
function validateAsset(h: HH, d: Json, selfId: string | null): Json {
  const n = name(d.name); if (!AKINDS.includes(d.kind)) throw V('kind'); if (!isStr(d.currency) || !CUR_RE.test(d.currency)) throw V('currency');
  if (!validDate(d.acquiredDate)) throw V('acquiredDate'); if (!isInt(d.acquisitionCost) || d.acquisitionCost < 0) throw V('acquisitionCost');
  const dd = d.disposedDate ?? null, dp = d.disposalProceeds ?? null;
  if ((dd === null) !== (dp === null)) throw V('disposal'); if (dd !== null && (!validDate(dd) || dd < d.acquiredDate || !isInt(dp) || dp < 0)) throw V('disposal');
  const cm = d.commitment ?? null; if (d.kind === 'private_fund' ? !(isInt(cm) && cm > 0) : cm !== null) throw V('commitment');
  const ent = refOpt(h, 'entity', d.entityId);
  for (const e of live(h, 'asset')) if (e.data.id !== selfId && e.data.name.toLowerCase() === n.toLowerCase()) throw C409('DUPLICATE_NAME');
  return { name: n, kind: d.kind, entityId: ent, currency: d.currency, acquiredDate: d.acquiredDate, acquisitionCost: d.acquisitionCost, disposedDate: dd, disposalProceeds: dp, commitment: cm };
}
function validateValuation(h: HH, d: Json, selfId: string | null): Json {
  if (!isStr(d.assetId)) throw V('assetId'); if (!validDate(d.date)) throw V('date'); if (!isInt(d.value) || d.value < 0) throw V('value');
  const src = d.source ?? ''; if (!isStr(src) || src.length > 100) throw V('source'); get(h, 'asset', d.assetId);
  for (const e of live(h, 'valuation')) if (e.data.id !== selfId && e.data.assetId === d.assetId && e.data.date === d.date) throw C409('DUPLICATE');
  return { assetId: d.assetId, date: d.date, value: d.value, source: src };
}
function validateFundflow(h: HH, d: Json): Json {
  if (!isStr(d.assetId)) throw V('assetId'); if (!validDate(d.date)) throw V('date'); if (!['call', 'distribution', 'fee'].includes(d.type)) throw V('type');
  if (!isInt(d.amount) || d.amount <= 0) throw V('amount'); if (get(h, 'asset', d.assetId).data.kind !== 'private_fund') throw V('not a fund');
  return { assetId: d.assetId, date: d.date, type: d.type, amount: d.amount };
}
function assetValue(h: HH, a: Json, D: string): number {
  if (D < a.acquiredDate || (a.disposedDate && D >= a.disposedDate)) return 0;
  let best: Json = null; for (const e of live(h, 'valuation')) { const v = e.data; if (v.assetId === a.id && v.date <= D && v.date >= a.acquiredDate && (!best || v.date > best.date)) best = v; }
  return best ? best.value : a.acquisitionCost;
}
function loanBalanceAt(l: Json, D: string): number { const s = loanSchedule(l); let b = l.principal; for (const r of s.rows) if (r.date <= D) b = r.balance; return b; }
const ratio4 = (n: number, d: number) => { const q = (2n * BigInt(n) * 10000n + BigInt(d)) / (2n * BigInt(d)); return `${q / 10000n}.${String(q % 10000n).padStart(4, '0')}`; };
function fundMetrics(h: HH, a: Json, D: string): Json {
  const fl = live(h, 'fundflow').map(e => e.data).filter(f => f.assetId === a.id && f.date <= D).sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
  const sum = (t: string) => fl.filter(f => f.type === t).reduce((s, f) => s + f.amount, 0);
  const called = sum('call'), fees = sum('fee'), paidIn = called + fees, distributed = sum('distribution'), nav = assetValue(h, a, D);
  const cfs = fl.map(f => ({ d: f.date, v: f.type === 'distribution' ? f.amount : -f.amount })); if (nav > 0) cfs.push({ d: D, v: nav });
  let irr: string | null = null;
  if (cfs.length >= 2) {
    const d0 = Date.parse(cfs.reduce((m, c) => c.d < m ? c.d : m, cfs[0].d)); const npv = (r: number) => cfs.reduce((s, c) => s + c.v / Math.pow(1 + r, (Date.parse(c.d) - d0) / 86400e3 / 365), 0);
    let lo = -0.99, hi = 10; const flo = npv(lo), fhi = npv(hi);
    if (Math.sign(flo) !== Math.sign(fhi) && flo !== 0 && fhi !== 0) { for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; const fm = npv(mid); if (Math.sign(fm) === Math.sign(flo)) lo = mid; else hi = mid; } const r = (lo + hi) / 2; const q = Math.round(Math.abs(r) * 10000) * Math.sign(r); irr = (q / 10000).toFixed(4); if (irr === '-0.0000') irr = '0.0000'; }
  }
  return { assetId: a.id, asOf: D, commitment: a.commitment, called, fees, paidIn, distributed, unfunded: Math.max(0, a.commitment - called), nav,
    dpi: paidIn ? ratio4(distributed, paidIn) : null, rvpi: paidIn ? ratio4(nav, paidIn) : null, tvpi: paidIn ? ratio4(distributed + nav, paidIn) : null, irr };
}
(globalThis as Json).assetDirect = (h: HH, eid: string, D: string, miss: { price: Json[]; rate: Json[] }): Rat => {
  let v = rat(0n);
  for (const e of live(h, 'asset')) { const a = e.data; if (a.entityId !== eid) continue; const val = assetValue(h, a, D); if (!val) continue;
    if (a.currency === h.baseCurrency) { v = radd(v, rat(BigInt(val))); continue; } const r = rateAt(h, a.currency, D); if (!r) { miss.rate.push({ currency: a.currency, date: D }); continue; } v = radd(v, rat(BigInt(val) * r, 1000000n)); }
  for (const e of live(h, 'loan')) if (e.data.entityId === eid) v = radd(v, rat(BigInt(-loanBalanceAt(e.data, D))));
  return v;
};
// ---- PAYABLES.md ----
function ibanOk(s: string) { const r = s.slice(4) + s.slice(0, 4); let m = 0; for (const ch of r) { const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch; for (const c of v) m = (m * 10 + Number(c)) % 97; } return m === 1; }
function validateVendor(h: HH, d: Json, selfId: string | null): Json {
  const n = name(d.name); if (!isStr(d.country) || !/^[A-Z]{2}$/.test(d.country)) throw V('country');
  let ib = d.iban ?? null; if (ib !== null) { if (!isStr(ib)) throw V('iban'); ib = ib.replace(/ /g, '').toUpperCase(); if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(ib) || !ibanOk(ib)) throw V('iban'); }
  const dc = refOpt(h, 'category', d.defaultCategoryId); if (dc && h.ents.get(dc)!.data.kind !== 'expense') throw V('defaultCategoryId');
  for (const e of live(h, 'vendor')) if (e.data.id !== selfId && e.data.name.toLowerCase() === n.toLowerCase()) throw C409('DUPLICATE_NAME');
  return { name: n, country: d.country, iban: ib, defaultCategoryId: dc };
}
function validateBill(h: HH, d: Json, selfId: string | null): Json {
  if (!isStr(d.vendorId) || !isStr(d.accountId)) throw V('ids'); if (!isStr(d.number) || !d.number.length || d.number.length > 50) throw V('number');
  if (!validDate(d.issueDate) || !validDate(d.dueDate) || d.dueDate < d.issueDate) throw V('dates'); if (!isInt(d.amount) || d.amount <= 0) throw V('amount');
  const ven = get(h, 'vendor', d.vendorId).data; get(h, 'account', d.accountId); const ent = refOpt(h, 'entity', d.entityId);
  const cat = d.categoryId ?? ven.defaultCategoryId; if (!isStr(cat)) throw V('categoryId'); if (get(h, 'category', cat).data.kind !== 'expense') throw V('categoryId');
  for (const e of live(h, 'bill')) if (e.data.id !== selfId && e.data.vendorId === d.vendorId && e.data.number === d.number) throw C409('DUPLICATE');
  return { vendorId: d.vendorId, accountId: d.accountId, entityId: ent, number: d.number, issueDate: d.issueDate, dueDate: d.dueDate, amount: d.amount, categoryId: cat };
}
const billOfTx = (h: HH, txId: string) => live(h, 'bill').some(b => b.data.transactionId === txId);
function billAction(h: HH, e: Ent, act: string, body: Json, uid: string): Json {
  const b = e.data; const st = (...ok: string[]) => { if (!ok.includes(b.status)) throw C409('INVALID_STATE'); };
  const set = (patch: Json) => { applyPatch(h, e, patch, true); return pub(h, e); };
  if (act === 'submit') { st('draft');
    const acc = h.ents.get(b.accountId)!.data; const base = acc.currency === h.baseCurrency ? b.amount : (needRates(h, [{ currency: acc.currency, date: b.issueDate }]), conv(h, b.amount, acc.currency, b.issueDate));
    const rule = (h.approvalPolicy ?? []).filter((r: Json) => r.minAmount <= base).pop(); const req = rule ? rule.approvals : 0;
    return set({ status: req ? 'pending' : 'approved', submittedBy: uid, requiredApprovals: req }); }
  if (act === 'approve' || act === 'reject') { st('pending'); if (uid === b.createdBy || uid === b.submittedBy) throw new ApiErr(403, 'SELF_APPROVAL', 'self');
    if (act === 'reject') { if (!isStr(body.reason) || !body.reason.length || body.reason.length > 200) throw V('reason'); return set({ status: 'rejected', rejectReason: body.reason }); }
    if (b.approvals.some((a: Json) => a.userId === uid)) throw C409('ALREADY_APPROVED');
    const ap = [...b.approvals, { userId: uid, at: new Date(now()).toISOString() }]; return set({ approvals: ap, status: ap.length >= b.requiredApprovals ? 'approved' : 'pending' }); }
  if (act === 'cancel') { st('draft', 'pending', 'approved'); return set({ status: 'canceled' }); }
  if (act === 'pay') { st('approved'); if (!validDate(body.date)) throw V('date');
    const t = create(h, 'transaction', { type: 'expense', accountId: b.accountId, amount: b.amount, date: body.date, payee: h.ents.get(b.vendorId)!.data.name, note: `Bill ${b.number}`, splits: [{ categoryId: b.categoryId, amount: b.amount }], __noRules: true });
    return set({ status: 'paid', transactionId: t.data.id }); }
  throw NF('action');
}
// ---- FORECAST.md ----
const addDays = (d: string, k: number) => new Date(Date.parse(d + 'T00:00:00Z') + k * 86400e3).toISOString().slice(0, 10);
function forecast(h: HH, a: Json, D1: string | null, D2: string | null): Json {
  if (!validDate(D1) || !validDate(D2) || D1! > D2! || (Date.parse(D2!) - Date.parse(D1!)) / 86400e3 + 1 > 366) throw V('range');
  const ev: { date: string; src: number; ord: number; sub: number; e: Json }[] = [];
  const opening = balance(h, a.id, addDays(D1!, -1));
  for (const e of live(h, 'transaction')) { const t = e.data; if (t.date < D1! || t.date > D2!) continue; let v = 0;
    if (t.accountId === a.id) v += t.type === 'income' ? t.amount : -t.amount; if (t.type === 'transfer' && t.toAccountId === a.id) v += t.toAmount;
    if (t.accountId === a.id || t.toAccountId === a.id) ev.push({ date: t.date, src: 1, ord: e.order, sub: 0, e: { source: 'transaction', id: t.id, amount: v } }); }
  for (const e of live(h, 'trade')) { const t = e.data; if (t.accountId === a.id && t.date >= D1! && t.date <= D2!) ev.push({ date: t.date, src: 1, ord: 1e12 + e.order, sub: 0, e: { source: 'transaction', id: t.id, amount: tradeDelta(t) } }); }
  for (const e of live(h, 'recurring')) { const r = e.data; const tp = r.template;
    if (tp.accountId !== a.id && tp.toAccountId !== a.id) continue;
    for (const ds of occurrences(r, D2!)) { if (ds < D1! || h.generated.has(`${r.id}|${ds}`) || (P2 && r.skipped?.includes(ds)) || txLockCode(h, { ...tp, date: ds })) continue;
      let v = 0; if (tp.accountId === a.id) v += tp.type === 'income' ? tp.amount : -tp.amount; if (tp.type === 'transfer' && tp.toAccountId === a.id) v += tp.toAmount ?? tp.amount;
      ev.push({ date: ds, src: 2, ord: e.order, sub: 0, e: { source: 'recurring', id: r.id, amount: v } }); } }
  for (const e of live(h, 'loan')) { if (e.data.accountId !== a.id) continue; for (const row of loanSchedule(e.data).rows) if (row.date >= D1! && row.date <= D2!) ev.push({ date: row.date, src: 3, ord: e.order, sub: row.n, e: { source: 'loan', id: e.data.id, amount: -(row.payment + row.extra) } }); }
  for (const e of live(h, 'bill')) { const b = e.data; if (b.accountId !== a.id || !['pending', 'approved'].includes(b.status)) continue; const d = b.dueDate < D1! ? D1! : b.dueDate; if (d > D2!) continue;
    ev.push({ date: d, src: 4, ord: e.order, sub: 0, e: { source: 'bill', id: b.id, amount: -b.amount } }); }
  ev.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.src - y.src || x.ord - y.ord || x.sub - y.sub);
  const points: Json[] = []; let bal = opening; let min = { date: D1!, balance: opening }; let neg: string | null = opening < 0 ? D1! : null;
  for (const x of ev) { let p = points[points.length - 1]; if (!p || p.date !== x.date) { p = { date: x.date, balance: bal, events: [] }; points.push(p); } p.events.push(x.e); bal += x.e.amount; p.balance = bal; }
  for (const p of points) { if (p.balance < min.balance) min = { date: p.date, balance: p.balance }; if (neg === null && p.balance < 0) neg = p.date; }
  return { accountId: a.id, currency: a.currency, opening, closing: bal, min, firstNegative: neg, points };
}
// ---- CHANGE.md §6: получатели ----
function payeeFor(h: HH, payee: any, mk: boolean): string | null {
  const n = isStr(payee) ? payee.trim() : ''; if (!n) return null;
  const ex = live(h, 'payee').find(e => e.data.name.toLowerCase() === n.toLowerCase()); if (ex) return ex.data.id;
  return mk ? create(h, 'payee', { name: n }).data.id : '__new';
}
// ---- DOCUMENTS.md ----
const entAll = (h: HH, uid: string) => { const m = h.members.find(x => x.userId === uid); return !m || m.role === 'owner' || !h.entAccess?.has(uid); };
const entVis = (h: HH, uid: string, eid: string | null) => eid === null || entAll(h, uid) || h.entAccess!.get(uid)!.has(eid);
const B64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const SEG_OK = (x: string) => x.length >= 1 && x.length <= 50 && !/[/\x00-\x1f\x7f]/.test(x);
function docRoute(h: HH, method: string, seg: string[], q: URLSearchParams, body: Json, role: string, uid: string): [number, Json] {
  const D = (h.docs ??= new Map()); const wr = () => { if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN'); };
  const used = () => [...D.values()].reduce((s, d) => s + d.versions.reduce((a: number, v: Json) => a + v.size, 0), 0);
  const decode = (c: any) => { if (!isStr(c) || !c.length || c.length % 4 || !/^[A-Za-z0-9+/]*(?:==?)?$/.test(c)) throw V('content'); const buf = Buffer.from(c, 'base64'); if (!buf.length) throw V('content'); if (buf.length > 5242880) throw new ApiErr(413, 'TOO_LARGE', 'too large'); return buf; };
  const okName = (n: any) => isStr(n) && n.length >= 1 && n.length <= 200 && !/[/\x00-\x1f\x7f]/.test(n);
  const okFolder = (f: any) => isStr(f) && (f === '/' || (f.startsWith('/') && f.slice(1).split('/').every(SEG_OK)));
  const okMime = (m: any) => isStr(m) && /^[a-z]+\/[a-z0-9.+-]+$/.test(m);
  const dup = (folder: string, name: string, self: string | null) => { for (const d of D.values()) if (d.meta.id !== self && d.meta.folder === folder && d.meta.name.toLowerCase() === name.toLowerCase()) throw C409('DUPLICATE_NAME'); };
  const view = (d: Json) => ({ ...d.meta });
  const ver = (buf: Buffer, mime: string) => ({ size: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), mime, createdBy: uid, createdAt: new Date(now()).toISOString(), bytes: buf });
  const find = (id: string) => { const d = D.get(id); if (!d || !entVis(h, uid, d.meta.entityId)) throw NF('document'); return d; };
  if (seg.length === 1 && method === 'POST') { wr(); const b = body || {}; const folder = b.folder ?? '/'; const ent = b.entityId ?? null; const hold = b.legalHold ?? false;
    if (!okName(b.name) || !okFolder(folder) || !okMime(b.mime) || typeof hold !== 'boolean') throw V('document'); if (ent !== null) { if (!isStr(ent)) throw V('entityId'); get(h, 'entity', ent); if (!entVis(h, uid, ent)) throw NF('entity'); }
    const buf = decode(b.content); dup(folder, b.name, null); if (used() + buf.length > 52428800) throw new ApiErr(413, 'QUOTA_EXCEEDED', 'quota');
    const v = { version: 1, ...ver(buf, b.mime) }; const t = v.createdAt; const id = randomUUID();
    const d = { meta: { id, name: b.name, folder, entityId: ent, mime: b.mime, size: v.size, sha256: v.sha256, version: 1, legalHold: hold, createdBy: uid, createdAt: t, updatedAt: t }, versions: [v] }; D.set(id, d); return [201, view(d)]; }
  if (seg.length === 1 && method === 'GET') { const f = q.get('folder'), rec = q.get('recursive') === 'true', en = q.get('entityId');
    const L = [...D.values()].map(d => d.meta).filter(m => entVis(h, uid, m.entityId) && (!en || m.entityId === en) && (!f || m.folder === f || (rec && m.folder.startsWith(f === '/' ? '/' : f + '/'))));
    return [200, L.sort((a, b) => cmpS(a.folder, b.folder) || cmpS(a.name.toLowerCase(), b.name.toLowerCase()) || cmpS(a.id, b.id)).map(m => ({ ...m }))]; }
  const d = find(seg[1]);
  if (seg.length === 2 && method === 'GET') return [200, view(d)];
  if (seg.length === 2 && method === 'PATCH') { wr(); const b = body || {}; const nm = b.name ?? d.meta.name, fo = b.folder ?? d.meta.folder; const en = 'entityId' in b ? b.entityId : d.meta.entityId;
    if (!okName(nm) || !okFolder(fo)) throw V('document'); if ('legalHold' in b) { if (typeof b.legalHold !== 'boolean') throw V('legalHold'); if (b.legalHold !== d.meta.legalHold && role !== 'owner') throw new ApiErr(403, 'FORBIDDEN'); }
    if (en !== null) { if (!isStr(en)) throw V('entityId'); get(h, 'entity', en); if (!entVis(h, uid, en)) throw NF('entity'); } dup(fo, nm, d.meta.id);
    Object.assign(d.meta, { name: nm, folder: fo, entityId: en, legalHold: b.legalHold ?? d.meta.legalHold, updatedAt: new Date(now()).toISOString() }); return [200, view(d)]; }
  if (seg.length === 2 && method === 'DELETE') { wr(); if (d.meta.legalHold) throw C409('LEGAL_HOLD'); D.delete(d.meta.id); return [204, null]; }
  if (seg.length === 3 && seg[2] === 'versions' && method === 'GET') return [200, d.versions.map((v: Json) => ({ version: v.version, size: v.size, sha256: v.sha256, mime: v.mime, createdBy: v.createdBy, createdAt: v.createdAt }))];
  if (seg.length === 3 && seg[2] === 'content' && method === 'PUT') { wr(); const b = body || {}; const mime = b.mime ?? d.meta.mime; if (!okMime(mime)) throw V('mime'); const buf = decode(b.content);
    const nv = ver(buf, mime); if (nv.sha256 === d.meta.sha256) return [200, view(d)]; if (used() + buf.length > 52428800) throw new ApiErr(413, 'QUOTA_EXCEEDED', 'quota');
    const n = d.meta.version + 1; d.versions.push({ version: n, ...nv }); Object.assign(d.meta, { version: n, size: nv.size, sha256: nv.sha256, mime, updatedAt: nv.createdAt }); return [200, view(d)]; }
  if (seg.length === 3 && seg[2] === 'content' && method === 'GET') { const vs = q.get('version'); const v = vs === null ? d.versions[d.versions.length - 1] : d.versions.find((x: Json) => String(x.version) === vs); if (!v) throw NF('version');
    const et = `"${v.sha256}"`; RESP_HEADERS.ETag = et; if (REQ_HEADERS['if-none-match'] === et) return [304, null];
    return [200, { __text: v.bytes, __headers: { 'Content-Type': v.mime, ETag: et } }]; }
  throw NF('route');
}
// ---- CALENDAR.md ----
const LDT_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/;
function validateEvent(h: HH, d: Json): Json {
  if (!isStr(d.title) || !d.title.length || d.title.length > 200) throw V('title'); if (!['deadline', 'meeting', 'task'].includes(d.kind)) throw V('kind');
  const m = isStr(d.start) ? LDT_RE.exec(d.start) : null; if (!m || !validDate(m[1])) throw V('start'); if (!validTz(d.timezone)) throw V('timezone');
  const dur = d.durationMinutes ?? 0; if (!isInt(dur) || dur < 0 || dur > 1440 || (d.kind === 'deadline' && dur !== 0)) throw V('durationMinutes');
  const r = d.recurrence ?? null; if (r !== null) { if (typeof r !== 'object' || !['weekly', 'monthly', 'yearly'].includes(r.freq) || !isInt(r.interval) || r.interval < 1 || r.interval > 12) throw V('recurrence');
    const until = r.until ?? null, count = r.count ?? null; if (until !== null && count !== null) throw V('recurrence'); if (until !== null && (!validDate(until) || until < m[1])) throw V('until'); if (count !== null && (!isInt(count) || count < 1 || count > 500)) throw V('count'); }
  const rem = d.reminders ?? []; if (!Array.isArray(rem) || rem.length > 5 || !rem.every((x: any) => isInt(x) && x >= 0 && x <= 43200) || new Set(rem).size !== rem.length) throw V('reminders');
  return { title: d.title, kind: d.kind, start: d.start, timezone: d.timezone, durationMinutes: dur, entityId: refOpt(h, 'entity', d.entityId),
    recurrence: r === null ? null : { freq: r.freq, interval: r.interval, until: r.until ?? null, count: r.count ?? null }, reminders: [...rem].sort((a, b) => b - a) };
}
const TZF = new Map<string, Intl.DateTimeFormat>();
function tzOff(tz: string, ms: number) { let f = TZF.get(tz); if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); TZF.set(tz, f); }
  const p: Json = {}; for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value; return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000; }
function localToUtc(tz: string, local: string): number { const L = Date.parse(local + ':00Z'); const oA = tzOff(tz, L - 86400e3), oB = tzOff(tz, L + 86400e3);
  const c = [L - oA, L - oB].filter(u => tzOff(tz, u) === L - u); return c.length ? Math.min(...c) : L - oA; }
const utcToLocal = (tz: string, ms: number) => new Date(ms + tzOff(tz, ms)).toISOString().slice(0, 16);
function occDate(start: string, r: Json, k: number): string {
  if (!r) return start; const [y, m, d] = start.split('-').map(Number);
  if (r.freq === 'weekly') return addDays(start, 7 * r.interval * k);
  if (r.freq === 'monthly') { const t = y * 12 + (m - 1) + r.interval * k; const Y = Math.floor(t / 12), M = t % 12 + 1; return `${Y}-${String(M).padStart(2, '0')}-${String(Math.min(d, daysIn(Y, M))).padStart(2, '0')}`; }
  const Y = y + r.interval * k; return `${Y}-${String(m).padStart(2, '0')}-${String(Math.min(d, daysIn(Y, m))).padStart(2, '0')}`;
}
function* occs(ev: Json, untilMs: number) {
  const [date, hm] = ev.start.split('T'); const r = ev.recurrence;
  for (let k = 0; k < 100000; k++) { if (!r && k > 0) return; if (r?.count !== null && r?.count !== undefined && k >= r.count) return; const dd = occDate(date, r, k); if (r?.until && dd > r.until) return;
    const local = `${dd}T${hm}`; const u = localToUtc(ev.timezone, local); if (u >= untilMs) return; yield { k, local, u }; }
}
function calRange(from: string | null, to: string | null) { const f = isStr(from) ? Date.parse(from!) : NaN, t = isStr(to) ? Date.parse(to!) : NaN; if (!Number.isFinite(f) || !Number.isFinite(t) || f >= t || t - f > 366 * 86400e3) throw V('range'); return [f, t]; }
function calendar(h: HH, from: string | null, to: string | null): Json[] {
  const [f, t] = calRange(from, to); const out: { s: number; src: number; ord: number; k: number; x: Json }[] = [];
  for (const e of live(h, 'event')) { const ev = e.data; for (const o of occs(ev, t)) if (o.u >= f) out.push({ s: o.u, src: 0, ord: e.order, k: o.k, x: { source: 'event', id: ev.id, title: ev.title, kind: ev.kind, occurrence: o.k, localStart: o.local, timezone: ev.timezone, startUtc: new Date(o.u).toISOString(), endUtc: new Date(o.u + ev.durationMinutes * 60e3).toISOString(), done: ev.completed.includes(o.k) } }); }
  for (const e of live(h, 'bill')) { const b = e.data; if (!['pending', 'approved'].includes(b.status)) continue; const local = `${b.dueDate}T09:00`; const u = localToUtc(h.timezone, local); if (u < f || u >= t) continue;
    out.push({ s: u, src: 1, ord: e.order, k: 0, x: { source: 'bill', id: b.id, title: `Bill ${b.number}`, kind: 'deadline', occurrence: 0, localStart: local, timezone: h.timezone, startUtc: new Date(u).toISOString(), endUtc: new Date(u).toISOString(), done: false } }); }
  return out.sort((a, b) => a.s - b.s || a.src - b.src || a.ord - b.ord || a.k - b.k).map(x => x.x);
}
function reminders(h: HH, from: string | null, to: string | null): Json[] {
  const [f, t] = calRange(from, to); const out: { at: number; ord: number; m: number; x: Json }[] = [];
  for (const e of live(h, 'event')) { const ev = e.data; if (!ev.reminders.length) continue; for (const o of occs(ev, t + 43200 * 60e3 + 1)) { if (ev.completed.includes(o.k)) continue;
    for (const mb of ev.reminders) { const at = o.u - mb * 60e3; if (at >= f && at < t) out.push({ at, ord: e.order, m: mb, x: { eventId: ev.id, occurrence: o.k, minutesBefore: mb, fireAt: new Date(at).toISOString() } }); } } }
  return out.sort((a, b) => a.at - b.at || a.ord - b.ord || b.m - a.m).map(x => x.x);
}
function completeEvent(h: HH, e: Ent, k: any, on: boolean): Json {
  const ev = e.data; if (!isInt(k) || k < 0) throw V('occurrence'); const r = ev.recurrence;
  if (!r ? k !== 0 : (r.count !== null && k >= r.count) || (r.until !== null && occDate(ev.start.slice(0, 10), r, k) > r.until)) throw V('occurrence');
  const has = ev.completed.includes(k); if (has === on) return pub(h, e);
  applyPatch(h, e, { completed: on ? [...ev.completed, k].sort((a: number, b: number) => a - b) : ev.completed.filter((x: number) => x !== k) }, true); return pub(h, e);
}
// ---- LEGAL.md ----
const NORMS: [string, string, string, string][] = [
  ['ru.gk.1111', 'ru', 'ГК РФ ст. 1111. Основания наследования', 'наследован, наследств, завещан'],
  ['ru.gk.1118', 'ru', 'ГК РФ ст. 1118. Общие положения о завещании', 'завещан'],
  ['ru.gk.1140.1', 'ru', 'ГК РФ ст. 1140.1. Наследственный договор', 'наследственный, договор'],
  ['ru.gk.1142', 'ru', 'ГК РФ ст. 1142. Наследники первой очереди', 'наследник, очеред, дети, супруг'],
  ['ru.gk.1149', 'ru', 'ГК РФ ст. 1149. Право на обязательную долю в наследстве', 'обязательн, дол, нетрудоспособн'],
  ['ru.gk.1154', 'ru', 'ГК РФ ст. 1154. Срок принятия наследства', 'срок, принят, шесть, месяц'],
  ['ru.gk.123.20-4', 'ru', 'ГК РФ ст. 123.20-4. Личный фонд (п. 2 — наследственный фонд; ред. 287-ФЗ от 01.07.2021)', 'фонд, наследственный, личный'],
  ['ru.nk.207', 'ru', 'НК РФ ст. 207. Налогоплательщики (налоговое резидентство)', 'резидент, 183, дн'],
  ['ru.nk.217', 'ru', 'НК РФ ст. 217. Доходы, не подлежащие налогообложению (п. 18 — наследство, п. 18.1 — дарение от членов семьи)', 'наследств, дарен, освобожд, ндфл'],
  ['ru.nk.224', 'ru', 'НК РФ ст. 224. Налоговые ставки', 'ставк, ндфл, прогрессивн'],
  ['fr.cc.720', 'fr', 'Code civil art. 720. Ouverture des successions', 'succession, ouverture, domicile, наследств'],
  ['fr.cc.912', 'fr', 'Code civil art. 912. Réserve héréditaire', 'réserve, réservataire, héritier, обязательн'],
  ['fr.cc.913', 'fr', 'Code civil art. 913. Quotité disponible', 'quotité, disponible, enfant, дол'],
  ['fr.cc.2011', 'fr', 'Code civil art. 2011. Définition de la fiducie', 'fiducie, trust, траст'],
  ['fr.cc.2013', 'fr', 'Code civil art. 2013. Nullité de la fiducie-libéralité', 'fiducie, libéralité, донац'],
  ['fr.cgi.4b', 'fr', 'CGI art. 4 B. Domicile fiscal', 'domicile, résident, resident, резидент'],
  ['fr.cgi.750ter', 'fr', 'CGI art. 750 ter. Territorialité des droits de mutation à titre gratuit', 'territorial, donation, succession, дарен'],
  ['fr.cgi.777', 'fr', 'CGI art. 777. Tarif des droits de mutation à titre gratuit', 'droits, tarif, barème, налог'],
  ['fr.cgi.779', 'fr', 'CGI art. 779. Abattements', 'abattement, вычет'],
  ['eu.650.21', 'fr', 'Règlement (UE) n° 650/2012 art. 21. Loi applicable : résidence habituelle', 'loi, applicable, résidence, habituelle, право, применим'],
  ['eu.650.22', 'fr', 'Règlement (UE) n° 650/2012 art. 22. Choix de loi', 'choix, nationalité, гражданств']];
const normView = (n: [string, string, string, string]) => ({ id: n[0], jurisdiction: n[1], title: n[2], keywords: n[3].split(', ') });
const toks = (q: string) => q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const hasKw = (t: string[], kw: string) => { const w = kw.split(' '); for (let i = 0; i + w.length <= t.length; i++) if (w.every((x, j) => t[i + j].startsWith(x))) return true; return false; };
const LAWYERS = [{ id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 },
  { id: 'moscow-1', name: 'Адвокатское бюро Москва 1', jurisdiction: 'ru', timezone: 'Europe/Moscow', currency: 'RUB', hourlyRate: 1500000 }];
const BOOKINGS: Json[] = [];
const DISCL: Record<string, string> = { ru: 'Это не юридическая консультация. Для решения по вашему делу обратитесь к адвокату.', fr: "Ceci n'est pas un conseil juridique. Consultez un avocat pour votre situation." };
async function legalRoute(h: HH, method: string, seg: string[], q: URLSearchParams, body: Json, role: string, uid: string): Promise<[number, Json]> {
  const C = ((h as Json).consults ??= []) as Json[];
  if (seg[1] === 'norms' && seg.length === 2 && method === 'GET') { const j = q.get('jurisdiction'); if (j !== 'ru' && j !== 'fr') throw V('jurisdiction'); return [200, NORMS.filter(n => n[1] === j).sort((a, b) => cmpS(a[0], b[0])).map(normView)]; }
  if (seg[1] === 'consultations' && seg.length === 2 && method === 'GET') return [200, C];
  if (seg[1] === 'consultations' && seg.length === 3 && method === 'GET') { const c = C.find(x => x.id === seg[2]); if (!c) throw NF('consultation'); return [200, c]; }
  if (seg[1] === 'consultations' && seg.length === 2 && method === 'POST') {
    const b = body || {}; if (!isStr(b.question) || b.question.length < 5 || b.question.length > 2000) throw V('question'); const jIn = b.jurisdiction ?? null; if (jIn !== null && jIn !== 'ru' && jIn !== 'fr') throw V('jurisdiction');
    const t = toks(b.question); const any = (l: string[]) => l.some(k => hasKw(t, k));
    const ru = any(['росси', 'рф', 'москв', 'russia', 'russie']), fr = any(['франц', 'france', 'franç', 'french', 'париж', 'paris']); const det = ru !== fr ? (ru ? 'ru' : 'fr') : null;
    const mk = (x: Json) => { const c = { id: randomUUID(), question: b.question, jurisdiction: null, status: '', answer: null, citations: [], invalidCitations: [], norms: [], disclaimer: null, createdBy: uid, createdAt: new Date(now()).toISOString(), ...x }; c.disclaimer = c.jurisdiction ? DISCL[c.jurisdiction] : null; C.push(c); return [201, c] as [number, Json]; };
    if (any(['уклон', 'обнал', 'фиктивн', 'отмыв', 'fraud', 'dissimul', 'blanchi'])) return mk({ status: 'refused', jurisdiction: jIn ?? det });
    const j = jIn ?? det; if (!j) throw new ApiErr(422, 'JURISDICTION_REQUIRED', 'jurisdiction');
    const sc = NORMS.filter(n => n[1] === j).map(n => ({ id: n[0], title: n[2], s: n[3].split(', ').filter(k => hasKw(t, k)).length })).filter(x => x.s > 0).sort((a, c) => c.s - a.s || cmpS(a.id, c.id)).slice(0, 3);
    if (!sc.length) return mk({ status: 'escalated', jurisdiction: j });
    const system = `You are a legal information assistant. Jurisdiction: ${j}. Answer only from these norms and cite them as [id]:\n` + sc.map(x => `[${x.id}] ${x.title}`).join('\n');
    const resp = await callLlm({ model: LLM_MODEL, max_tokens: 1024, system, messages: [{ role: 'user', content: b.question }] });
    let text = (resp.content || []).filter((x: Json) => x.type === 'text').map((x: Json) => x.text).join('');
    const ids = [...text.matchAll(/\[((?:ru|fr|eu)\.[a-z0-9.\-]+)\]/g)].map(m => m[1]); const allowed = new Set(sc.map(x => x.id));
    const cit = [...new Set(ids.filter(i => allowed.has(i)))], bad = [...new Set(ids.filter(i => !allowed.has(i)))];
    for (const i of bad) text = text.split(`[${i}]`).join('');
    return mk({ status: cit.length ? 'answered' : 'escalated', jurisdiction: j, answer: text, citations: cit, invalidCitations: bad, norms: sc.map(x => x.id) });
  }
  if (seg[1] === 'lawyers' && seg.length === 2 && method === 'GET') return [200, LAWYERS];
  const active = (lid: string) => BOOKINGS.filter(x => x.lawyerId === lid && x.status === 'booked');
  const overlap = (lid: string, s: number, e: number) => active(lid).some(x => Date.parse(x.start) < e && s < Date.parse(x.end));
  if (seg[1] === 'lawyers' && seg.length === 4 && seg[3] === 'slots' && method === 'GET') { const L = LAWYERS.find(x => x.id === seg[2]); if (!L) throw NF('lawyer'); const d = q.get('date'); if (!validDate(d)) throw V('date');
    const wd = new Date(d + 'T00:00:00Z').getUTCDay(); if (wd === 0 || wd === 6) return [200, []]; const out: string[] = [];
    for (let mn = 540; mn <= 1050; mn += 30) { const u = localToUtc(L.timezone, `${d}T${String(Math.floor(mn / 60)).padStart(2, '0')}:${String(mn % 60).padStart(2, '0')}`); if (u >= now() + 86400e3 && !overlap(L.id, u, u + 1800e3)) out.push(new Date(u).toISOString()); }
    return [200, out]; }
  if (seg[1] === 'bookings' && seg.length === 2 && method === 'GET') return [200, BOOKINGS.filter(x => x.__h === h.id).sort((a, b) => cmpS(a.start, b.start)).map(({ __h, ...x }) => x)];
  if (seg[1] === 'bookings' && seg.length === 2 && method === 'POST') { const b = body || {}; const L = LAWYERS.find(x => x.id === b.lawyerId); if (!L) throw NF('lawyer');
    const dur = b.durationMinutes; if (!isInt(dur) || dur < 30 || dur > 240 || dur % 30) throw V('durationMinutes'); const s = isStr(b.start) ? Date.parse(b.start) : NaN; if (!Number.isFinite(s) || s % 1800e3) throw V('start');
    const cid = b.consultationId ?? null; if (cid !== null) { const c = C.find(x => x.id === cid); if (!c || c.jurisdiction !== L.jurisdiction) throw V('consultationId'); }
    const loc = utcToLocal(L.timezone, s); const wd = new Date(loc.slice(0, 10) + 'T00:00:00Z').getUTCDay(); const mn = Number(loc.slice(11, 13)) * 60 + Number(loc.slice(14, 16));
    if (wd === 0 || wd === 6 || mn < 540 || mn + dur > 1080) throw new ApiErr(422, 'OUTSIDE_HOURS', 'outside hours'); if (s < now() + 86400e3) throw new ApiErr(422, 'TOO_SOON', 'too soon');
    if (overlap(L.id, s, s + dur * 60e3)) throw C409('SLOT_TAKEN');
    const x = { id: randomUUID(), lawyerId: L.id, start: new Date(s).toISOString(), end: new Date(s + dur * 60e3).toISOString(), localStart: loc, timezone: L.timezone, durationMinutes: dur, price: Math.round(L.hourlyRate * dur / 60), currency: L.currency, consultationId: cid, status: 'booked', cancellationFee: null, createdBy: uid, __h: h.id };
    BOOKINGS.push(x); const { __h, ...o } = x; return [201, o]; }
  if (seg[1] === 'bookings' && seg.length === 4 && seg[3] === 'cancel' && method === 'POST') { const x = BOOKINGS.find(y => y.id === seg[2] && y.__h === h.id); if (!x) throw NF('booking');
    if (x.status !== 'booked' || now() >= Date.parse(x.start)) throw C409('INVALID_STATE'); x.status = 'canceled'; x.cancellationFee = Date.parse(x.start) - now() >= 48 * 3600e3 ? 0 : Math.round(x.price / 2); const { __h, ...o } = x; return [200, o]; }
  throw NF('route');
}
// ---- ACCOUNTING.md ----
const COA: Record<string, [string, string][]> = {
  ru: [['01', 'Основные средства'], ['19', 'НДС по приобретённым ценностям'], ['41', 'Товары'], ['50', 'Касса'], ['51', 'Расчётные счета'], ['52', 'Валютные счета'], ['58', 'Финансовые вложения'],
    ['60', 'Расчёты с поставщиками и подрядчиками'], ['62', 'Расчёты с покупателями и заказчиками'], ['66', 'Расчёты по краткосрочным кредитам и займам'], ['67', 'Расчёты по долгосрочным кредитам и займам'],
    ['68.01', 'НДФЛ'], ['68.02', 'НДС'], ['68.04', 'Налог на прибыль'], ['70', 'Расчёты с персоналом по оплате труда'], ['75', 'Расчёты с учредителями'], ['76', 'Расчёты с разными дебиторами и кредиторами'],
    ['80', 'Уставный капитал'], ['84', 'Нераспределённая прибыль (непокрытый убыток)'], ['90.01', 'Выручка'], ['90.02', 'Себестоимость продаж'], ['90.03', 'НДС'], ['91.01', 'Прочие доходы'], ['91.02', 'Прочие расходы'], ['99', 'Прибыли и убытки']],
  fr: [['101', 'Capital'], ['106', 'Réserves'], ['120', "Résultat de l'exercice (bénéfice)"], ['129', "Résultat de l'exercice (perte)"], ['164', 'Emprunts auprès des établissements de crédit'], ['211', 'Terrains'], ['213', 'Constructions'],
    ['261', 'Titres de participation'], ['401', 'Fournisseurs'], ['411', 'Clients'], ['421', 'Personnel - rémunérations dues'], ['44566', 'TVA sur autres biens et services'], ['44571', 'TVA collectée'], ['455', 'Associés - comptes courants'],
    ['512', 'Banques'], ['530', 'Caisse'], ['606', 'Achats non stockés de matière et fournitures'], ['613', 'Locations'], ['622', "Rémunérations d'intermédiaires et honoraires"], ['641', 'Rémunérations du personnel'], ['661', "Charges d'intérêts"],
    ['706', 'Prestations de services'], ['761', 'Produits de participations']] };
if (PF) { COA.ru.push(['02', 'Амортизация основных средств']);
  COA.fr.push(['2813', 'Amortissements des constructions'], ['442', "Contributions, impôts et taxes recouvrés pour le compte de l'État"], ['457', 'Associés - dividendes à payer'], ['6811', 'Dotations aux amortissements sur immobilisations incorporelles et corporelles']); }
if (PX) COA.fr.push(['1515', 'Provisions pour pertes de change'], ['476', 'Différence de conversion - Actif'], ['477', 'Différence de conversion - Passif'], ['666', 'Pertes de change financières'], ['6865', 'Dotations aux provisions financières'], ['766', 'Gains de change financiers']);
const ACCT_SEGS = ['books', 'chart', 'entries', 'trial-balance', 'income-statement', 'close-year', 'vat', 'fec', ...(PX ? ['currency-balances', 'fx-revaluation'] : [])];
const JLIB: Record<string, string> = { AC: 'Achats', VE: 'Ventes', BQ: 'Banque', OD: 'Opérations diverses', CL: 'Clôture' };
const luhn = (s: string) => { let sum = 0; for (let i = 0; i < s.length; i++) { let d = Number(s[s.length - 1 - i]); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; } sum += d; } return sum % 10 === 0; };
const safeTxt = (v: any, max: number) => isStr(v) && v.length >= 1 && v.length <= max && !/[|\x00-\x1f\x7f]/.test(v);
const cmpS = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const ENT = (h: HH) => (h.entries ??= []);
function booksOf(h: HH, eid: string) { get(h, 'entity', eid); const b = h.books?.get(eid); if (!b) throw NF('books'); return b; }
const chartOf = (b: Json) => [...COA[b.framework].map(([code, name]) => ({ code, name, custom: false })), ...b.custom.map((c: Json) => ({ code: c.code, name: c.name, custom: true, ...(PX && c.currency ? { currency: c.currency } : {}) }))].sort((x, y) => cmpS(x.code, y.code));
const rootOf = (b: Json, code: string) => b.custom.find((c: Json) => c.code === code)?.parent ?? code;
const isLeaf = (b: Json, code: string) => chartOf(b).some(c => c.code === code) && !b.custom.some((c: Json) => c.parent === code);
const linesOf = (h: HH, eid: string) => ENT(h).filter(e => e.entityId === eid).flatMap(e => e.lines.map((l: Json) => ({ e, l })));
function postEntry(h: HH, eid: string, b: Json, d: Json, opt: { cl?: boolean; reversalOf?: string; raw?: boolean } = {}) {
  if (!d || typeof d !== 'object' || !validDate(d.date)) throw V('date');
  if (!['AC', 'VE', 'BQ', 'OD', ...(opt.cl ? ['CL'] : [])].includes(d.journal)) throw V('journal'); if (!safeTxt(d.label, 200)) throw V('label'); if (!safeTxt(d.pieceRef, 50)) throw V('pieceRef');
  if (!Array.isArray(d.lines) || d.lines.length < 2) throw V('lines'); let sd = 0, sc = 0;
  const raw = d.lines.map((l: Json) => { if (!l || typeof l !== 'object') throw V('line'); const de = l.debit ?? 0, cr = l.credit ?? 0;
    if (!isInt(de) || !isInt(cr) || de < 0 || cr < 0 || (de > 0) === (cr > 0)) throw V('amount'); if (!isStr(l.account) || (!opt.cl && !isLeaf(b, l.account))) throw V('account');
    const lb = l.label ?? null; if (lb !== null && !safeTxt(lb, 200)) throw V('label'); const p = l.partnerId ?? null; if (p !== null) { if (!isStr(p) || p === eid) throw V('partnerId'); get(h, 'entity', p); }
    return { l, de, cr, lb, p }; });
  const lines = raw.map(({ l, de, cr, lb, p }: Json) => {
    if (!PX) { sd += de; sc += cr; return { account: l.account, debit: de, credit: cr, label: lb ?? d.label, partnerId: p }; }
    let cur = b.currency, ca = de || cr;
    if (opt.raw) { cur = l.currency ?? b.currency; ca = l.currencyAmount ?? ca; }
    else { const v = fxCur(b, l.account); if (v) { const k = kx(h, v, b.currency, d.date); cur = v; const amt = Number(rround(rmul(rat(BigInt(ca)), k))); if (amt === 0) throw V('amount'); if (de) de = amt; else cr = amt; } }
    sd += de; sc += cr; return { account: l.account, debit: de, credit: cr, label: lb ?? d.label, partnerId: p, currency: cur, currencyAmount: ca }; });
  if (sd !== sc) throw new ApiErr(422, 'UNBALANCED', 'unbalanced', { difference: sd - sc });
  const yr = Number(d.date.slice(0, 4)); if (b.closedYears.includes(yr)) throw C409('YEAR_CLOSED');
  const number = ENT(h).filter(e => e.entityId === eid && e.date.startsWith(d.date.slice(0, 5))).length + 1;
  const e = { id: randomUUID(), entityId: eid, number, date: d.date, journal: d.journal, label: d.label, pieceRef: d.pieceRef, lines, validDate: todayOf(h), reversalOf: opt.reversalOf ?? null };
  ENT(h).push(e); return e;
}
const sideRow = (v: number) => [v > 0 ? v : 0, v < 0 ? -v : 0];
function acctRoute(h: HH, method: string, seg: string[], q: URLSearchParams, body: Json, role: string): [number, Json] {
  const eid = seg[1]; const what = seg[2]; const wr = () => { if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN'); }; const own = () => { if (role !== 'owner') throw new ApiErr(403, 'FORBIDDEN'); };
  const view = (b: Json) => ({ entityId: eid, framework: b.framework, currency: b.currency, closedYears: [...b.closedYears].sort() });
  if (what === 'books' && seg.length === 3) {
    if (method === 'GET') return [200, view(booksOf(h, eid))];
    if (method === 'PUT') { own(); const en = get(h, 'entity', eid).data; const d = body || {};
      if (en.type === 'individual' || !['ru', 'fr'].includes(d.framework) || !isStr(d.currency) || !/^[A-Z]{3}$/.test(d.currency) || (d.framework === 'fr' && d.currency !== 'EUR')) throw V('books');
      if (d.framework === 'fr' && !(isStr(en.taxId) && /^\d{9}$/.test(en.taxId) && luhn(en.taxId))) throw new ApiErr(422, 'SIREN_INVALID', 'siren');
      const cur = h.books?.get(eid); if (cur && (cur.framework !== d.framework || cur.currency !== d.currency) && ENT(h).some(e => e.entityId === eid)) throw C409('IN_USE');
      const nb = cur && cur.framework === d.framework ? { ...cur, currency: d.currency } : { framework: d.framework, currency: d.currency, closedYears: [], custom: [] };
      (h.books ??= new Map()).set(eid, nb); return [200, view(nb)]; }
  }
  const b = booksOf(h, eid);
  if (PF) { if (what === 'dividends' && seg.length === 3 && method === 'POST') { own(); return [201, declareDividend(h, eid, b, body)]; }
    const fr2 = faRoute(h, method, seg, q, body, wr, eid, b); if (fr2) return fr2; }
  if (PL && what === 'leases') return leaseRoute(h, method, seg, q, body, wr, eid, b);
  if (what === 'chart' && seg.length === 3) {
    if (method === 'GET') return [200, chartOf(b)];
    if (method === 'POST') { wr(); const d = body || {}; if (!isStr(d.code) || !safeTxt(d.name, 100)) throw V('chart');
      const base = COA[b.framework].map(x => x.code === undefined ? x[0] : x[0]);
      let parent: string | undefined;
      if (b.framework === 'ru') { const m2 = /^(.+)\.(\d{2})$/.exec(d.code); parent = m2 && base.includes(m2[1]) ? m2[1] : undefined; }
      else if (/^\d+$/.test(d.code)) parent = base.find(c => d.code.length > c.length && d.code.startsWith(c));
      if (!parent) throw V('code'); if (chartOf(b).some(c => c.code === d.code)) throw C409('DUPLICATE');
      const cy = PX ? (d.currency ?? null) : null;
      if (cy !== null && (!isStr(cy) || !/^[A-Z]{3}$/.test(cy) || cy === b.currency || !(b.framework === 'ru' ? ['52', '58', '60', '62', '66', '67', '76'] : ['164', '401', '411', '455', '512']).includes(parent))) throw V('currency');
      if (linesOf(h, eid).some(x => x.l.account === parent)) throw C409('IN_USE');
      b.custom.push({ code: d.code, name: d.name, parent, ...(cy ? { currency: cy } : {}) }); return [201, { code: d.code, name: d.name, custom: true, ...(cy ? { currency: cy } : {}) }]; }
  }
  if (what === 'entries') {
    if (seg.length === 3 && method === 'POST') { wr(); return [201, postEntry(h, eid, b, body)]; }
    if (seg.length === 3 && method === 'GET') { const f = q.get('from'), t = q.get('to'), a = q.get('account');
      return [200, ENT(h).filter(e => e.entityId === eid && (!f || e.date >= f) && (!t || e.date <= t) && (!a || e.lines.some((l: Json) => l.account === a))).sort((x, y) => cmpS(x.date, y.date) || x.number - y.number)]; }
    if (seg.length === 4) { const e = ENT(h).find(x => x.id === seg[3] && x.entityId === eid); if (!e) throw NF('entry');
      if (method === 'GET') return [200, e]; if (method === 'PATCH' || method === 'DELETE') { wr(); throw C409('ENTRY_IMMUTABLE'); } }
    if (seg.length === 5 && seg[4] === 'reverse' && method === 'POST') { wr(); const e = ENT(h).find(x => x.id === seg[3] && x.entityId === eid); if (!e) throw NF('entry');
      if (ENT(h).some(x => x.reversalOf === e.id)) throw C409('ALREADY_REVERSED');
      const lbl = `${b.framework === 'fr' ? 'Extourne' : 'Сторно'} ${e.number}`;
      return [201, postEntry(h, eid, b, { date: body?.date, journal: e.journal, label: lbl, pieceRef: e.pieceRef, lines: e.lines.map((l: Json) => ({ account: l.account, debit: l.credit, credit: l.debit, label: l.label, partnerId: l.partnerId, currency: l.currency, currencyAmount: l.currencyAmount })) }, { reversalOf: e.id, cl: e.journal === 'CL', raw: true })]; }
  }
  if (PX && what === 'currency-balances' && seg.length === 3 && method === 'GET') { const D = q.get('date'); if (!validDate(D)) throw V('date'); return [200, curBals(h, eid, b, D!)]; }
  if (PX && what === 'fx-revaluation' && seg.length === 3 && method === 'POST') { wr(); return [200, fxReval(h, eid, b, body)]; }
  if (what === 'trial-balance' && method === 'GET') { const D1 = q.get('from'), D2 = q.get('to'); if (!validDate(D1) || !validDate(D2) || D1! > D2!) throw V('range');
    const L = linesOf(h, eid); const tot = [0, 0, 0, 0, 0, 0]; const rows: Json[] = [];
    for (const c of chartOf(b)) { if (!isLeaf(b, c.code)) continue; let o = 0, dt = 0, ct = 0;
      for (const { e, l } of L) if (l.account === c.code) { if (e.date < D1!) o += l.debit - l.credit; else if (e.date <= D2!) { dt += l.debit; ct += l.credit; } }
      const v = [...sideRow(o), dt, ct, ...sideRow(o + dt - ct)]; if (v.every(x => x === 0)) continue; v.forEach((x, i) => (tot[i] += x));
      rows.push({ code: c.code, name: c.name, openingDebit: v[0], openingCredit: v[1], debit: v[2], credit: v[3], closingDebit: v[4], closingCredit: v[5] }); }
    return [200, { rows, totals: { openingDebit: tot[0], openingCredit: tot[1], debit: tot[2], credit: tot[3], closingDebit: tot[4], closingCredit: tot[5] } }]; }
  if (what === 'income-statement' && method === 'GET') { const y = Number(q.get('year')); if (!Number.isInteger(y) || y < 1900 || y > 2999) throw V('year'); return [200, incomeStmt(h, eid, b, y)]; }
  if (what === 'close-year' && method === 'POST') { own(); const y = body?.year; if (!isInt(y) || y < 1900 || y > 2999) throw V('year'); return [200, closeYear(h, eid, b, y)]; }
  if (what === 'vat' && method === 'GET') { const D1 = q.get('from'), D2 = q.get('to'); if (!validDate(D1) || !validDate(D2) || D1! > D2!) throw V('range');
    let col = 0, ded = 0; for (const { e, l } of linesOf(h, eid)) { if (e.date < D1! || e.date > D2!) continue; const r = rootOf(b, l.account);
      if (b.framework === 'fr') { if (r === '44571') col += l.credit - l.debit; if (r === '44566') ded += l.debit - l.credit; } else { if (r === '68.02') col += l.credit; if (r === '19') ded += l.credit; } }
    return [200, { collected: col, deductible: ded, net: col - ded }]; }
  if (what === 'fec' && method === 'GET') { const y = Number(q.get('year')); if (!Number.isInteger(y) || y < 1900 || y > 2999) throw V('year');
    if (b.framework !== 'fr') throw new ApiErr(422, 'UNSUPPORTED', 'fr only'); if (!b.closedYears.includes(y)) throw new ApiErr(422, 'YEAR_OPEN', 'open');
    const en = get(h, 'entity', eid).data; const names = new Map(chartOf(b).map(c => [c.code, c.name]));
    const amt = (v: number) => `${Math.floor(v / 100)},${String(v % 100).padStart(2, '0')}`; const dd = (d: string) => d.replace(/-/g, '');
    const out = ['JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit|EcritureLet|DateLet|ValidDate|Montantdevise|Idevise'];
    for (const e of ENT(h).filter(x => x.entityId === eid && x.date.startsWith(`${y}-`)).sort((x, z) => cmpS(x.date, z.date) || x.number - z.number))
      for (const l of e.lines) { const p = l.partnerId ? h.ents.get(l.partnerId)?.data : null;
        out.push([e.journal, JLIB[e.journal], e.number, dd(e.date), l.account, names.get(l.account) ?? '', p ? p.id : '', p ? p.name : '', e.pieceRef, dd(e.date), l.label, amt(l.debit), amt(l.credit), '', '', dd(e.validDate), PX && l.currency && l.currency !== b.currency ? amt(l.currencyAmount) : '', PX && l.currency && l.currency !== b.currency ? l.currency : ''].join('|')); }
    return [200, { __text: out.join('\r\n') + '\r\n', __headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${en.taxId}FEC${y}1231.txt"` } }]; }
  throw NF('route');
}
function incomeStmt(h: HH, eid: string, b: Json, y: number) {
  let rev = 0, exp = 0;
  for (const { e, l } of linesOf(h, eid)) { if (!e.date.startsWith(`${y}-`) || e.journal === 'CL') continue; const r = rootOf(b, l.account);
    if (b.framework === 'fr') { if (r[0] === '7') rev += l.credit - l.debit; if (r[0] === '6') exp += l.debit - l.credit; }
    else { if (r === '90.01' || r === '91.01') rev += l.credit - l.debit; if (r === '90.03') rev -= l.debit - l.credit; if (r === '90.02' || r === '91.02') exp += l.debit - l.credit; } }
  return { year: y, revenue: rev, expenses: exp, result: rev - exp };
}
function closeYear(h: HH, eid: string, b: Json, y: number) {
  if (b.closedYears.includes(y)) throw C409('YEAR_CLOSED');
  for (const e of ENT(h)) if (e.entityId === eid && Number(e.date.slice(0, 4)) < y && !b.closedYears.includes(Number(e.date.slice(0, 4)))) throw C409('PREVIOUS_YEAR_OPEN');
  const fr = b.framework === 'fr'; const D = `${y}-12-31`; const label = `${fr ? 'Clôture' : 'Закрытие'} ${y}`; const made: Json[] = [];
  const balances = (pred: (r: string) => boolean) => { const m = new Map<string, number>(); for (const { e, l } of linesOf(h, eid)) if (e.date.startsWith(`${y}-`) && pred(rootOf(b, l.account))) m.set(l.account, (m.get(l.account) ?? 0) + l.debit - l.credit); return [...m.entries()].filter(([, v]) => v !== 0).sort((a, c) => cmpS(a[0], c[0])); };
  const mk = (bals: [string, number][], resultLine: (net: number) => Json | null) => { const lines = bals.map(([a, v]) => ({ account: a, debit: v < 0 ? -v : 0, credit: v > 0 ? v : 0 }));
    const net = bals.reduce((s, [, v]) => s + v, 0); const rl = net !== 0 ? resultLine(net) : null; if (rl) lines.push(rl); if (!lines.length) return;
    made.push(postEntry(h, eid, b, { date: D, journal: 'CL', label, pieceRef: `CL${y}`, lines }, { cl: true })); };
  if (fr) mk(balances(r => r[0] === '6' || r[0] === '7'), net => net < 0 ? { account: '120', debit: 0, credit: -net } : { account: '129', debit: net, credit: 0 });
  else { mk(balances(r => r.startsWith('90.') || r.startsWith('91.')), net => ({ account: '99', debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 }));
    const b99 = balances(r => r === '99').reduce((s, [, v]) => s + v, 0);
    if (b99 !== 0) made.push(postEntry(h, eid, b, { date: D, journal: 'CL', label, pieceRef: `CL${y}`, lines: [{ account: '99', debit: b99 < 0 ? -b99 : 0, credit: b99 > 0 ? b99 : 0 }, { account: '84', debit: b99 > 0 ? b99 : 0, credit: b99 < 0 ? -b99 : 0 }] }, { cl: true })); }
  b.closedYears.push(y); return { year: y, entries: made };
}

// ---- CHANGE2.md: валютный учёт ----
const fxCur = (b: Json, code: string): string | null => b.custom.find((c: Json) => c.code === code)?.currency ?? null;
const rMicro = (h: HH, c: string, D: string) => c === h.baseCurrency ? 1000000n : rateAt(h, c, D);
function kx(h: HH, X: string, Y: string, D: string): Rat {
  if (X === Y) return rat(1n); const a = rMicro(h, X, D); if (a === null) throw new ApiErr(422, 'RATE_MISSING', 'rate missing', { currency: X, date: D });
  const c = rMicro(h, Y, D); if (c === null) throw new ApiErr(422, 'RATE_MISSING', 'rate missing', { currency: Y, date: D }); return rat(a, c);
}
const Rn = (v: number, k: Rat) => Number(rround(rmul(rat(BigInt(v)), k)));
function curBals(h: HH, eid: string, b: Json, D: string) {
  const out: Json[] = [];
  for (const c of [...b.custom].filter((x: Json) => x.currency).sort((x: Json, y: Json) => cmpS(x.code, y.code))) {
    const L = linesOf(h, eid).filter(({ e, l }) => e.date <= D && l.account === c.code); if (!L.length) continue;
    out.push({ account: c.code, currency: c.currency, currencyBalance: L.reduce((s, { l }) => s + (l.debit > 0 ? 1 : -1) * (l.currencyAmount ?? 0), 0), bookBalance: L.reduce((s, { l }) => s + l.debit - l.credit, 0) }); }
  return out;
}
function fxReval(h: HH, eid: string, b: Json, d: Json) {
  const D = d?.date; if (!validDate(D)) throw V('date'); const fr = b.framework === 'fr';
  if (fr && !D.endsWith('-12-31')) throw new ApiErr(422, 'NOT_YEAR_END', 'not year end');
  const accounts = curBals(h, eid, b, D).map(x => { const rv = Rn(x.currencyBalance, kx(h, x.currency, b.currency, D)); return { ...x, revalued: rv, difference: rv - x.bookBalance }; });
  const bc = b.currency; const L1: Json[] = []; const ext: Json[] = []; let loss = 0;
  const acc = (a: string, de: number, cr: number, cur: string) => ({ account: a, debit: de, credit: cr, currency: cur, currencyAmount: cur === bc ? de || cr : 0 });
  for (const x of accounts) { const v = x.difference; if (v === 0) continue; const m = Math.abs(v);
    let pair: Json[];
    if (!fr) pair = v > 0 ? [acc(x.account, m, 0, x.currency), acc('91.01', 0, m, bc)] : [acc('91.02', m, 0, bc), acc(x.account, 0, m, x.currency)];
    else if (rootOf(b, x.account) === '512') pair = v > 0 ? [acc(x.account, m, 0, x.currency), acc('766', 0, m, bc)] : [acc('666', m, 0, bc), acc(x.account, 0, m, x.currency)];
    else { pair = v > 0 ? [acc(x.account, m, 0, x.currency), acc('477', 0, m, bc)] : [acc('476', m, 0, bc), acc(x.account, 0, m, x.currency)]; if (v < 0) loss += m;
      ext.push(...pair.map(l => ({ ...l, debit: l.credit, credit: l.debit }))); }
    L1.push(...pair); }
  if (fr && loss > 0) L1.push(acc('6865', loss, 0, bc), acc('1515', 0, loss, bc));
  for (const l of [...L1, ...ext]) if (!isLeaf(b, l.account)) throw NOT_LEAF(l.account);
  const y = Number(D.slice(0, 4)); if (L1.length && b.closedYears.includes(y)) throw C409('YEAR_CLOSED'); if (ext.length && b.closedYears.includes(y + 1)) throw C409('YEAR_CLOSED');
  const pr = `FX${D.replace(/-/g, '')}`; const ids: string[] = [];
  if (L1.length) ids.push(postEntry(h, eid, b, { date: D, journal: 'OD', label: fr ? 'Écarts de conversion' : 'Переоценка валютных статей', pieceRef: pr, lines: L1 }, { raw: true }).id);
  if (ext.length) ids.push(postEntry(h, eid, b, { date: `${y + 1}-01-01`, journal: 'OD', label: 'Extourne écarts de conversion', pieceRef: pr, lines: ext }, { raw: true }).id);
  return { date: D, accounts, entryIds: ids };
}
function consolidate(h: HH, parentId: string | null, ys: string | null) {
  if (!isStr(parentId)) throw V('parentId'); const y = Number(ys); if (!Number.isInteger(y) || y < 1900 || y > 2999) throw V('year'); get(h, 'entity', parentId!);
  const D = `${y}-12-31`; const own = live(h, 'ownership').map(e => e.data).filter(o => activeAt(o, D));
  const ctrl = new Set([parentId!]); for (let ch = true; ch;) { ch = false; for (const e of live(h, 'entity')) { const id = e.data.id; if (ctrl.has(id)) continue;
    const s = own.filter(o => o.ownedId === id && ctrl.has(o.ownerId)).reduce((a, o) => a + pctScaled(o.percent), 0n); if (s > 500000n) { ctrl.add(id); ch = true; } } }
  const per = [parentId!, ...[...ctrl].filter(x => x !== parentId).sort(cmpS)]; const pb = h.books?.get(parentId!);
  for (const id of per) { const bb = h.books?.get(id); if (!pb || !bb || bb.framework !== pb.framework || bb.currency !== pb.currency) throw new ApiErr(422, 'CONSOLIDATION_MISMATCH', 'mismatch', { entityId: id }); }
  const eff = new Map<string, Rat>(); const walk = (v: string, f: Rat) => { for (const o of own.filter(x => x.ownerId === v)) { const g = rmul(f, rat(pctScaled(o.percent), 1000000n)); eff.set(o.ownedId, radd(eff.get(o.ownedId) ?? rat(0n), g)); walk(o.ownedId, g); } };
  walk(parentId!, rat(1n)); eff.set(parentId!, rat(1n));
  const acc = new Map<string, number>(); const ic = new Map<string, number>(); const eq = new Map<string, number>(); const inPer = new Set(per);
  const eqPref = pb!.framework === 'fr' ? ['10', '11', '12'] : null;
  for (const id of per) { const bb = h.books!.get(id)!; for (const { e, l } of linesOf(h, id)) { if (e.date > D) continue; const v = l.debit - l.credit;
    if (l.partnerId && inPer.has(l.partnerId)) { const [a, c] = [id, l.partnerId].sort(cmpS); const k = `${a}|${c}`; ic.set(k, (ic.get(k) ?? 0) + v); continue; }
    acc.set(l.account, (acc.get(l.account) ?? 0) + v); const r = rootOf(bb, l.account);
    if (eqPref ? eqPref.some(p => l.account.startsWith(p)) : ['80', '84', '99'].includes(r)) eq.set(id, (eq.get(id) ?? 0) - v); } }
  const pct6 = (f: Rat) => { const ep = rround(f, 100000000n); return `${ep / 1000000n}.${String(ep % 1000000n).padStart(6, '0')}`; };
  const mi = per.filter(id => id !== parentId).sort(cmpS).map(id => { const f = eff.get(id) ?? rat(0n); return { id, f }; }).filter(x => x.f.n < x.f.d)
    .map(x => ({ entityId: x.id, amount: Number(rround(rmul(radd(rat(1n), rat(-x.f.n, x.f.d)), rat(BigInt(eq.get(x.id) ?? 0))))) }));
  return { parentId, year: y, perimeter: per.map(id => ({ entityId: id, interest: pct6(eff.get(id) ?? rat(0n)) })),
    accounts: [...acc.entries()].filter(([, v]) => v !== 0).sort((a, c) => cmpS(a[0], c[0])).map(([code, balance]) => ({ code, balance })),
    intercompany: [...ic.entries()].filter(([, v]) => v !== 0).sort((a, c) => cmpS(a[0], c[0])).map(([k, v]) => { const [a, c] = k.split('|'); return { a, b: c, difference: v }; }),
    minorityInterests: mi, totalMinority: mi.reduce((s, x) => s + x.amount, 0) };
}

function consolidate3(h: HH, parentId: string | null, ys: string | null, cq: string | null) {
  if (!isStr(parentId)) throw V('parentId'); const y = Number(ys); if (!Number.isInteger(y) || y < 1900 || y > 2999) throw V('year');
  if (cq !== null && !/^[A-Z]{3}$/.test(cq)) throw V('currency'); get(h, 'entity', parentId!);
  const D = `${y}-12-31`; const own = live(h, 'ownership').map(e => e.data).filter(o => activeAt(o, D));
  const ctrl = new Set([parentId!]); for (let ch = true; ch;) { ch = false; for (const e of live(h, 'entity')) { const id = e.data.id; if (ctrl.has(id)) continue;
    const sm = own.filter(o => o.ownedId === id && ctrl.has(o.ownerId)).reduce((a, o) => a + pctScaled(o.percent), 0n); if (sm > 500000n) { ctrl.add(id); ch = true; } } }
  const per = [parentId!, ...[...ctrl].filter(x => x !== parentId).sort(cmpS)]; const pb = h.books?.get(parentId!);
  for (const id of per) { const bb = h.books?.get(id); if (!pb || !bb || bb.framework !== pb.framework) throw new ApiErr(422, 'CONSOLIDATION_MISMATCH', 'mismatch', { entityId: id }); }
  const P = cq ?? pb!.currency;
  const eff = new Map<string, Rat>(); const walk = (v: string, f: Rat) => { for (const o of own.filter(x => x.ownerId === v)) { const g = rmul(f, rat(pctScaled(o.percent), 1000000n)); eff.set(o.ownedId, radd(eff.get(o.ownedId) ?? rat(0n), g)); walk(o.ownedId, g); } };
  walk(parentId!, rat(1n)); eff.set(parentId!, rat(1n));
  const inPer = new Set(per);
  const isPL = (bb: Json, code: string) => bb.framework === 'fr' ? ['10', '11', '12', '6', '7'].some(p => code.startsWith(p)) : ['80', '84', '90.01', '90.02', '90.03', '91.01', '91.02', '99'].includes(rootOf(bb, code));
  const isEq = (bb: Json, code: string) => bb.framework === 'fr' ? ['10', '11', '12'].some(p => code.startsWith(p)) : ['80', '84', '99'].includes(rootOf(bb, code));
  const assoc = live(h, 'entity').map(e => e.data.id).filter((id: string) => !inPer.has(id) && h.books?.get(id) && eff.has(id) && rcmpGe(eff.get(id)!, rat(1n, 5n))).sort(cmpS);
  // курсы: собрать все недостающие
  const miss: { currency: string; date: string }[] = []; const need = (c: string, d: string) => { if (rMicro(h, c, d) === null && !miss.some(m => m.currency === c && m.date === d)) miss.push({ currency: c, date: d }); };
  for (const id of per) { const bb = h.books!.get(id)!; if (bb.currency === P) continue;
    for (const { e, l } of linesOf(h, id)) { if (e.date > D) continue; const dd = isPL(bb, l.account) ? e.date : D; need(bb.currency, dd); need(P, dd); } }
  for (const id of assoc) { const bb = h.books!.get(id)!; if (bb.currency === P) continue; if (linesOf(h, id).some(({ e, l }) => e.date <= D && isEq(bb, l.account))) { need(bb.currency, D); need(P, D); } }
  if (miss.length) { miss.sort((a, c) => cmpS(a.date, c.date) || cmpS(a.currency, c.currency)); throw new ApiErr(422, 'RATE_MISSING', 'rate missing', miss[0]); }
  const acc = new Map<string, number>(); const ic = new Map<string, number>(); const eq = new Map<string, number>(); const S = new Map<string, number>();
  const icAdd = (a0: string, b0: string, v: number) => { const [a, c] = [a0, b0].sort(cmpS); const k = `${a}|${c}`; ic.set(k, (ic.get(k) ?? 0) + v); };
  for (const id of per) { const bb = h.books!.get(id)!; const k31 = () => kx(h, bb.currency, P, D); const keptBS = new Map<string, number>(); const elimBS = new Map<string, number>(); let st = 0;
    for (const { e, l } of linesOf(h, id)) { if (e.date > D) continue; const v = l.debit - l.credit; const el = !!(l.partnerId && inPer.has(l.partnerId));
      if (isPL(bb, l.account)) { const t = Rn(v, kx(h, bb.currency, P, e.date)); st += t;
        if (el) icAdd(id, l.partnerId, t); else { acc.set(l.account, (acc.get(l.account) ?? 0) + t); if (isEq(bb, l.account)) eq.set(id, (eq.get(id) ?? 0) - t); } }
      else if (el) { const k = `${l.account}|${l.partnerId}`; elimBS.set(k, (elimBS.get(k) ?? 0) + v); }
      else keptBS.set(l.account, (keptBS.get(l.account) ?? 0) + v); }
    for (const [code, v] of keptBS) { const t = Rn(v, k31()); st += t; acc.set(code, (acc.get(code) ?? 0) + t); }
    for (const [k, v] of elimBS) { const t = Rn(v, k31()); st += t; icAdd(id, k.split('|')[1], t); }
    S.set(id, st); }
  const pct6 = (f: Rat) => { const ep = rround(f, 100000000n); return `${ep / 1000000n}.${String(ep % 1000000n).padStart(6, '0')}`; };
  const mi = per.filter(id => id !== parentId).sort(cmpS).map(id => ({ id, f: eff.get(id) ?? rat(0n) })).filter(x => x.f.n < x.f.d)
    .map(x => ({ entityId: x.id, amount: Number(rround(rmul(radd(rat(1n), rat(-x.f.n, x.f.d)), rat(BigInt((eq.get(x.id) ?? 0) + (S.get(x.id) ?? 0)))))) }));
  const tr = per.filter(id => (S.get(id) ?? 0) !== 0).map(id => ({ entityId: id, amount: S.get(id)! }));
  const as = assoc.map(id => { const bb = h.books!.get(id)!; const f = eff.get(id)!; const L = linesOf(h, id).filter(({ e, l }) => e.date <= D && isEq(bb, l.account));
    const sum = L.reduce((a, { l }) => a + l.debit - l.credit, 0); const equity = L.length ? -Rn(sum, kx(h, bb.currency, P, D)) : 0;
    return { entityId: id, interest: pct6(f), equity, share: Number(rround(rmul(rat(BigInt(equity)), f))) }; });
  return { parentId, year: y, currency: P, perimeter: per.map(id => ({ entityId: id, interest: pct6(eff.get(id) ?? rat(0n)) })),
    accounts: [...acc.entries()].filter(([, v]) => v !== 0).sort((a, c) => cmpS(a[0], c[0])).map(([code, balance]) => ({ code, balance })),
    intercompany: [...ic.entries()].filter(([, v]) => v !== 0).sort((a, c) => cmpS(a[0], c[0])).map(([k, v]) => { const [a, c] = k.split('|'); return { a, b: c, difference: v }; }),
    minorityInterests: mi, totalMinority: mi.reduce((a, x) => a + x.amount, 0), translation: tr, totalTranslation: tr.reduce((a, x) => a + x.amount, 0),
    associates: as, totalAssociates: as.reduce((a, x) => a + x.share, 0) };
}
const rcmpGe = (a: Rat, b: Rat) => a.n * b.d >= b.n * a.d;
// ---- CHANGE.md: дивиденды, основные средства, амортизация ----
const dshift = (D: string, n: number) => new Date(Date.parse(D + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const NOT_LEAF = (a: string) => new ApiErr(422, 'ACCOUNT_NOT_LEAF', 'not leaf', { account: a });
const DIVS = (h: HH) => ((h as Json).dividends ??= []) as Json[];
const FAS = (h: HH) => ((h as Json).fixedAssets ??= []) as Json[];
const pubDiv = (x: Json) => { const o = { ...x }; delete o.__fw; return o; };
const pubFa = (x: Json) => ({ id: x.id, entityId: x.entityId, name: x.name, account: x.account, cost: x.cost, inServiceDate: x.inServiceDate, usefulLifeMonths: x.usefulLifeMonths });
const credBal = (h: HH, eid: string, b: Json, roots: string[], D: string) => linesOf(h, eid).filter(({ e, l }) => e.date <= D && roots.includes(rootOf(b, l.account))).reduce((s, { l }) => s + l.credit - l.debit, 0);
function withholdFor(h: HH, b: Json, payer: string, rc: Json, D: string): { wh: Json[]; basis: string[] } {
  const e = rc.ent; const ind = e.type === 'individual'; const g = BigInt(rc.gross); const pct = (num: bigint, den: bigint) => Number(rround(rat(g * num, den * 100n)));
  const rub = (r: Rat) => Number(rround(rat(r.n, r.d * 100n)) * 100n);   // п. 6 ст. 52: до рубля
  if (b.framework === 'ru') {
    if (ind && e.residence === 'RU') {
      const yr = D.slice(0, 4); const B = DIVS(h).filter(x => x.__fw === 'ru' && x.date.startsWith(yr)).flatMap(x => x.recipients).filter((r: Json) => r.entityId === e.id).reduce((s: bigint, r: Json) => s + BigInt(r.gross), 0n);
      const T = (x: bigint): Rat => x <= 240000000n ? rat(x * 13n, 100n) : radd(rat(240000000n * 13n, 100n), rat((x - 240000000n) * 15n, 100n));
      const amt = rub(T(B + g)) - rub(T(B)); const rate = B + g <= 240000000n ? '13' : B >= 240000000n ? '15' : '13/15';
      return { wh: [{ kind: 'ndfl', rate, amount: amt }], basis: ['НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] };
    }
    if (ind) return { wh: [{ kind: 'ndfl', rate: '15', amount: rub(rat(g * 15n, 100n)) }], basis: ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
    if (e.residence === 'RU') {
      const D0 = dshift(D, -365); const recs = live(h, 'ownership').map(x => x.data).filter(o => o.ownerId === e.id && o.ownedId === payer);
      const pts = new Set([D0]); for (const o of recs) { if (o.from > D0 && o.from <= D) pts.add(o.from); if (o.to !== null) { const n = dshift(o.to, 1); if (n > D0 && n <= D) pts.add(n); } }
      const ok = [...pts].every(p => recs.filter(o => activeAt(o, p)).reduce((s, o) => s + pctScaled(o.percent), 0n) >= 500000n);
      return ok ? { wh: [{ kind: 'profit_tax', rate: '0', amount: 0 }], basis: ['НК РФ ст. 284 п. 3 пп. 1'] } : { wh: [{ kind: 'profit_tax', rate: '13', amount: pct(13n, 1n) }], basis: ['НК РФ ст. 284 п. 3 пп. 2'] };
    }
    return { wh: [{ kind: 'profit_tax', rate: '15', amount: pct(15n, 1n) }], basis: ['НК РФ ст. 284 п. 3 пп. 3'] };
  }
  if (ind && e.residence === 'FR') { const y26 = D.slice(0, 4) >= '2026';
    return { wh: [{ kind: 'pfnl', rate: '12.8', amount: pct(128n, 10n) }, { kind: 'social', rate: y26 ? '18.6' : '17.2', amount: y26 ? pct(186n, 10n) : pct(172n, 10n) }], basis: ['CGI art. 117 quater', 'CSS art. L136-8'] }; }
  if (ind) return { wh: [{ kind: 'wht', rate: '12.8', amount: pct(128n, 10n) }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
  if (e.residence === 'FR') return { wh: [], basis: ['CGI art. 119 bis 2'] };
  return { wh: [{ kind: 'wht', rate: '25', amount: pct(25n, 1n) }], basis: ['CGI art. 119 bis 2', 'CGI art. 187 1'] };
}
function declareDividend(h: HH, eid: string, b: Json, d: Json): Json {
  if (!d || typeof d !== 'object' || !validDate(d.date) || !isInt(d.amount) || d.amount <= 0 || !safeTxt(d.pieceRef, 50)) throw V('dividend');
  const D: string = d.date; const fr = b.framework === 'fr';
  if (b.currency !== (fr ? 'EUR' : 'RUB')) throw new ApiErr(422, 'UNSUPPORTED', 'currency');
  if (fr && D.slice(0, 4) < '2025') throw new ApiErr(422, 'UNSUPPORTED_YEAR', 'year');
  const own = live(h, 'ownership').map(e => e.data).filter(o => o.ownedId === eid && activeAt(o, D));
  if (!own.length) throw new ApiErr(422, 'NO_OWNERS', 'no owners');
  const recs = [...new Set(own.map(o => o.ownerId as string))].sort(cmpS).map(id => { const p = own.filter(o => o.ownerId === id).reduce((s, o) => s + pctScaled(o.percent), 0n);
    return { id, p, gross: Number(rround(rat(BigInt(d.amount) * p, 1000000n))), ent: h.ents.get(id)!.data } as Json; });
  const G = recs.reduce((s, r) => s + r.gross, 0);
  const avail = credBal(h, eid, b, fr ? ['120', '106'] : ['84'], D); if (G > avail) throw new ApiErr(422, 'INSUFFICIENT_PROFIT', 'profit', { available: avail });
  const nr = recs.find(r => r.ent.residence === null || r.ent.residence === undefined); if (nr) throw new ApiErr(422, 'RESIDENCE_REQUIRED', 'residence', { entityId: nr.id });
  for (const r of recs) { const w = withholdFor(h, b, eid, r, D); r.wh = w.wh; r.basis = w.basis; r.net = r.gross - w.wh.reduce((s: number, x: Json) => s + x.amount, 0); }
  const A = fr ? { pay: '457', bank: '512' } : { pay: '75', bank: '51' }; const taxAcc = (k: string) => fr ? '442' : k === 'ndfl' ? '68.01' : '68.04';
  const L1: Json[] = [];
  if (fr) { const t120 = Math.max(0, Math.min(G, credBal(h, eid, b, ['120'], D))); if (t120) L1.push({ account: '120', debit: t120, credit: 0, partnerId: null }); if (G - t120) L1.push({ account: '106', debit: G - t120, credit: 0, partnerId: null }); }
  else L1.push({ account: '84', debit: G, credit: 0, partnerId: null });
  for (const r of recs) if (r.gross) L1.push({ account: A.pay, debit: 0, credit: r.gross, partnerId: r.id });
  for (const r of recs) for (const w of r.wh) if (w.amount > 0) L1.push({ account: A.pay, debit: w.amount, credit: 0, partnerId: r.id }, { account: taxAcc(w.kind), debit: 0, credit: w.amount, partnerId: null });
  const L2: Json[] = recs.filter(r => r.net > 0).map(r => ({ account: A.pay, debit: r.net, credit: 0, partnerId: r.id })); const N = recs.reduce((s, r) => s + r.net, 0);
  if (N > 0) L2.push({ account: A.bank, debit: 0, credit: N, partnerId: null });
  const RE = recs.filter(r => r.ent.type !== 'individual' && r.net > 0 && h.books?.get(r.id)?.currency === b.currency).map(r => { const rb = h.books!.get(r.id)!; const rf = rb.framework === 'fr';
    return { r, rb, lines: [{ account: rf ? '512' : '51', debit: r.net, credit: 0, partnerId: null }, { account: rf ? '761' : '91.01', debit: 0, credit: r.net, partnerId: eid }] }; });
  const yr = Number(D.slice(0, 4)); if (b.closedYears.includes(yr) || RE.some(x => x.rb.closedYears.includes(yr))) throw C409('YEAR_CLOSED');
  for (const l of [...L1, ...L2]) if (!isLeaf(b, l.account)) throw NOT_LEAF(l.account);
  for (const x of RE) for (const l of x.lines) if (!isLeaf(x.rb, l.account)) throw NOT_LEAF(l.account);
  const ids: string[] = [];
  ids.push(postEntry(h, eid, b, { date: D, journal: 'OD', label: fr ? 'Distribution de dividendes' : 'Начисление дивидендов', pieceRef: d.pieceRef, lines: L1 }).id);
  if (L2.length) ids.push(postEntry(h, eid, b, { date: D, journal: 'BQ', label: fr ? 'Paiement de dividendes' : 'Выплата дивидендов', pieceRef: d.pieceRef, lines: L2 }).id);
  for (const x of RE) ids.push(postEntry(h, x.r.id, x.rb, { date: D, journal: 'BQ', label: x.rb.framework === 'fr' ? 'Dividendes reçus' : 'Дивиденды получены', pieceRef: d.pieceRef, lines: x.lines }).id);
  const tw = recs.reduce((s, r) => s + r.gross - r.net, 0);
  const dv = { id: randomUUID(), entityId: eid, date: D, amount: d.amount, pieceRef: d.pieceRef, recipients: recs.map(r => ({ entityId: r.id, percent: pctStr(r.p), gross: r.gross, withholding: r.wh, net: r.net, basis: r.basis })),
    totalGross: G, totalWithholding: tw, totalNet: G - tw, entryIds: ids, __fw: b.framework };
  DIVS(h).push(dv); return pubDiv(dv);
}
function faPeriods(fa: Json, fw: string): { period: string; date: string; amount: number }[] {
  const n = fa.usefulLifeMonths; const cost = BigInt(fa.cost); const out: { period: string; date: string; amount: number }[] = []; const [y0, m0, d0] = fa.inServiceDate.split('-').map(Number);
  const Rd = (c: number, N: number) => (2n * cost * BigInt(c) + BigInt(N)) / (2n * BigInt(N));
  if (fw === 'ru') { for (let k = 1; k <= n; k++) { const mi = (m0 - 1) + k; const y = y0 + Math.floor(mi / 12), m = mi % 12 + 1; const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      out.push({ period: `${y}-${String(m).padStart(2, '0')}`, date: `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`, amount: Number(Rd(k, n) - Rd(k - 1, n)) }); } return out; }
  const N = 30 * n; const s = 30 * (m0 - 1) + Math.min(d0, 30) - 1; let c = Math.min(360 - s, N), prev = 0, y = y0;
  for (;;) { out.push({ period: String(y), date: `${y}-12-31`, amount: Number(Rd(c, N) - Rd(prev, N)) }); if (c >= N) break; prev = c; c = Math.min(c + 360, N); y++; }
  return out;
}
function faRoute(h: HH, method: string, seg: string[], q: URLSearchParams, body: Json, wr: () => void, eid: string, b: Json): [number, Json] | null {
  const fr = b.framework === 'fr';
  if (seg[2] === 'dividends' && seg.length === 3 && method === 'GET') return [200, DIVS(h).filter(x => x.entityId === eid).map((x, i) => ({ x, i })).sort((a, c) => cmpS(a.x.date, c.x.date) || a.i - c.i).map(({ x }) => pubDiv(x))];
  if (seg[2] === 'fixed-assets' && seg.length === 3) {
    if (method === 'GET') return [200, FAS(h).filter(x => x.entityId === eid).map(pubFa)];
    if (method === 'POST') { wr(); const d = body || {};
      if (!safeTxt(d.name, 100) || !isStr(d.account) || !isLeaf(b, d.account) || rootOf(b, d.account) !== (fr ? '213' : '01') || !isInt(d.cost) || d.cost <= 0 || !validDate(d.inServiceDate) || !isInt(d.usefulLifeMonths) || d.usefulLifeMonths < 1 || d.usefulLifeMonths > 1200) throw V('fixed asset');
      const fa = { id: randomUUID(), entityId: eid, name: d.name, account: d.account, cost: d.cost, inServiceDate: d.inServiceDate, usefulLifeMonths: d.usefulLifeMonths, posted: {} as Record<string, string | null> };
      FAS(h).push(fa); return [201, pubFa(fa)]; }
  }
  if (seg[2] === 'fixed-assets' && seg.length === 5 && seg[4] === 'schedule' && method === 'GET') { const fa = FAS(h).find(x => x.id === seg[3] && x.entityId === eid); if (!fa) throw NF('fixed asset');
    let cum = 0; return [200, faPeriods(fa, b.framework).map(p => { cum += p.amount; return { period: p.period, date: p.date, amount: p.amount, cumulative: cum, netBookValue: fa.cost - cum, entryId: fa.posted[p.period] ?? null }; })]; }
  if (seg[2] === 'depreciation' && seg.length === 3 && method === 'POST') { wr(); const T = body?.through; if (!validDate(T)) throw V('through');
    const due = FAS(h).filter(x => x.entityId === eid).flatMap((fa, i) => faPeriods(fa, b.framework).filter(p => p.date <= T && !(p.period in fa.posted)).map(p => ({ fa, i, p })))
      .sort((a, c) => cmpS(a.p.date, c.p.date) || a.i - c.i);
    if (due.some(x => b.closedYears.includes(Number(x.p.date.slice(0, 4))))) throw C409('YEAR_CLOSED');
    const [de, cr] = fr ? ['6811', '2813'] : ['91.02', '02']; if (due.some(x => x.p.amount > 0)) for (const a of [de, cr]) if (!isLeaf(b, a)) throw NOT_LEAF(a);
    const made: Json[] = [];
    for (const { fa, p } of due) { if (p.amount === 0) { fa.posted[p.period] = null; continue; }
      const e = postEntry(h, eid, b, { date: p.date, journal: 'OD', label: `${fr ? 'Dotation' : 'Амортизация'} ${fa.name} ${p.period}`, pieceRef: `AM${p.period.replace('-', '')}`, lines: [{ account: de, debit: p.amount, credit: 0 }, { account: cr, debit: 0, credit: p.amount }] });
      fa.posted[p.period] = e.id; made.push(e); }
    return [200, { entries: made }]; }
  return null;
}
// ---- CHANGE3.md: аренда (ФСБУ 25/2018) ----
const LEASES = (h: HH) => ((h as Json).leases ??= []) as Json[];
const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;
const curOf = (b: Json, a: string) => fxCur(b, a) ?? b.currency;
function dPlus(start: string, k: number) { const [y, mo, d] = start.split('-').map(Number); const t = y * 12 + (mo - 1) + k; const Y = Math.floor(t / 12), M = t % 12 + 1; return `${Y}-${pad(M)}-${pad(Math.min(d, daysIn(Y, M)))}`; }
function pvR(P: number, a: bigint, m: number): number {
  if (a === 0n) return P * m; const X = (LD + a) ** BigInt(m), Y = LD ** BigInt(m);
  return Number(rround(rat(BigInt(P) * LD * (X - Y), a * X)));
}
const leaseOut = (l: Json) => ({ id: l.id, entityId: l.entityId, name: l.name, assetAccount: l.assetAccount, liabilityAccount: l.liabilityAccount, cashAccount: l.cashAccount, currency: l.currency, startDate: l.startDate, termMonths: l.termMonths, payment: l.payment, annualRate: l.annualRate, initialLiability: l.initialLiability,
  modifications: l.mods.map((m: Json) => ({ date: m.date, payment: m.payment, annualRate: m.annualRate, termMonths: m.termMonths, liability: m.liability, difference: m.difference, entryId: m.entryId })),
  ...(P5 ? { version: l.version ?? 1, postedThrough: leasePT(l) } : {}) });
function leasePT(l: Json): string | null { const ks = Object.keys(l.posted ?? {}).map(Number); if (ks.length) return dPlus(l.startDate, Math.max(...ks)); return l.recognized !== undefined ? l.startDate : null; }
/** CHANGE4.md §1: изменение договора — seq, журнал, аудит, live. */
function leaseBump(h: HH, l: Json, before: Json) {
  if (!P5) return;
  if (before) l.version = (l.version ?? 1) + 1; else l.version = 1;
  l.order ??= ++h.order;
  h.seq++; h.log.set(l.id, { seq: h.seq, entity: 'lease', deleted: false });
  const after = JSON.parse(JSON.stringify(leaseOut(l)));
  h.hist.push({ seq: h.seq, id: l.id, kind: 'lease', before, after, changed: [], order: l.order });
  audit(h, 'lease', l.id, before ? 'update' : 'create', before, after);
  liveNotify(h, { type: 'changes' });
}
/** CHANGE4.md §2: договор аренды в sync. */
function syncLease(h: HH, role: string, o: Json, res: (st: string, e: Json, x?: Json) => Json): Json {
  const curL = () => { const l = LEASES(h).find(x => x.id === o.id); return l && entVis(h, CTX.actor, l.entityId) ? leaseOut(l) : null; };
  try {
    if (!isStr(o.opId) || !['create', 'update', 'delete'].includes(o.action) || !isStr(o.id)) throw V('op');
    if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
    if (o.action !== 'create') throw V('lease immutable');
    if (!UUID_RE.test(o.id)) throw V('id');
    const d = o.data && typeof o.data === 'object' ? o.data : {};
    const eid = d.entityId;
    if (!isStr(eid) || !h.ents.has(eid) || h.ents.get(eid)!.kind !== 'entity' || !entVis(h, CTX.actor, eid) || !h.books?.get(eid)) throw NF('entity');
    const b = booksOf(h, eid);
    if (b.framework !== 'ru') throw new ApiErr(422, 'UNSUPPORTED', 'ru only');
    if (h.ents.has(o.id) || LEASES(h).some(x => x.id === o.id)) throw C409('ID_TAKEN');
    return res('applied', leaseCreate(h, b, eid, d, o.id));
  } catch (x) {
    if (!(x instanceof ApiErr)) throw x;
    return res('rejected', o.action === 'create' && x.code !== 'ID_TAKEN' ? null : curL(), { code: x.code });
  }
}
const leaseSnap = (l: Json) => JSON.parse(JSON.stringify(leaseOut(l)));
const curN = (l: Json) => l.mods.length ? l.mods[l.mods.length - 1].termMonths : l.termMonths;
/** Строки обязательства (без курсов). */
function liabRows(l: Json): Json[] {
  const segs = [{ start: 1, n: l.termMonths, L: l.initialLiability, a: rateScaled(l.annualRate), P: l.payment }, ...l.mods.map((m: Json) => ({ start: m.j + 1, n: m.termMonths, L: m.liability, a: rateScaled(m.annualRate), P: m.payment }))];
  const rows: Json[] = [];
  segs.forEach((s, si) => { const end = si + 1 < segs.length ? segs[si + 1].start - 1 : s.n; let op = s.L;
    for (let k = s.start; k <= end; k++) { const I = Number(rround(rat(BigInt(op) * s.a, LD))); const pay = k === s.n ? op + I : Math.min(s.P, op + I); const cl = op + I - pay;
      rows.push({ n: k, date: dPlus(l.startDate, k), opening: op, interest: I, payment: pay, principal: pay - I, closing: cl }); op = cl; } });
  return rows;
}
function rouCostOf(h: HH, b: Json, l: Json) { return l.currency === b.currency ? l.initialLiability : Rn(l.initialLiability, kx(h, l.currency, b.currency, l.startDate)); }
/** Полный график: обязательство + амортизация ППА. */
function leaseSched(h: HH, b: Json, l: Json) {
  const rows = liabRows(l); const rou = rouCostOf(h, b, l);
  const segs = [{ start: 1, n: l.termMonths, adj: 0 }, ...l.mods.map((m: Json) => ({ start: m.j + 1, n: m.termMonths, adj: m.adj }))];
  let ca = rou; let si = 0; let base = rou, s0 = 1, m = l.termMonths;
  for (const r of rows) {
    while (si + 1 < segs.length && segs[si + 1].start === r.n) { si++; ca += segs[si].adj; base = ca; s0 = segs[si].start; m = segs[si].n - s0 + 1; }
    const i = r.n - s0 + 1; r.depreciation = Number(rround(rat(BigInt(base) * BigInt(i), BigInt(m)))) - Number(rround(rat(BigInt(base) * BigInt(i - 1), BigInt(m)))); ca -= r.depreciation;
    r.entryId = l.posted[r.n] ?? null; }
  return { rou, rows };
}
function leaseCreate(h: HH, b: Json, eid: string, d: Json, id?: string): Json {
    const leaf = (a: unknown, roots: string[]) => isStr(a) && isLeaf(b, a) && roots.includes(rootOf(b, a));
    if (!safeTxt(d.name, 100) || !leaf(d.assetAccount, ['01']) || !leaf(d.liabilityAccount, ['76']) || !leaf(d.cashAccount, ['51', '52'])) throw V('lease');
    if (curOf(b, d.cashAccount) !== curOf(b, d.liabilityAccount)) throw V('cash currency');
    if (!validDate(d.startDate) || !isInt(d.termMonths) || d.termMonths < 1 || d.termMonths > 600 || !isInt(d.payment) || d.payment <= 0 || !isStr(d.annualRate) || !LRATE_RE.test(d.annualRate)) throw V('lease');
    const l = { id: id ?? randomUUID(), entityId: eid, name: d.name, assetAccount: d.assetAccount, liabilityAccount: d.liabilityAccount, cashAccount: d.cashAccount, currency: curOf(b, d.liabilityAccount), startDate: d.startDate, termMonths: d.termMonths, payment: d.payment, annualRate: d.annualRate,
      initialLiability: pvR(d.payment, rateScaled(d.annualRate), d.termMonths), mods: [] as Json[], posted: {} as Record<string, string | null> } as Json;
    LEASES(h).push(l); leaseBump(h, l, null); return leaseOut(l);
}
function leaseRoute(h: HH, method: string, seg: string[], q: URLSearchParams, body: Json, wr: () => void, eid: string, b: Json): [number, Json] {
  if (b.framework !== 'ru') throw new ApiErr(422, 'UNSUPPORTED', 'ru only');
  const find = (id: string) => { const l = LEASES(h).find(x => x.id === id && x.entityId === eid); if (!l) throw NF('lease'); return l; };
  if (seg.length === 3 && method === 'GET') return [200, LEASES(h).filter(x => x.entityId === eid).map(leaseOut)];
  if (seg.length === 3 && method === 'POST') { wr(); return [201, leaseCreate(h, b, eid, body || {})]; }
  if (seg.length === 4 && seg[3] === 'post' && method === 'POST') { wr(); return [200, leasePost(h, eid, b, body)]; }
  if (seg.length === 4 && method === 'GET') return [200, leaseOut(find(seg[3]))];
  if (seg.length === 5 && seg[4] === 'schedule' && method === 'GET') { const l = find(seg[3]); const s = leaseSched(h, b, l); return [200, { currency: l.currency, initialLiability: l.initialLiability, rouCost: s.rou, rows: s.rows }]; }
  if (seg.length === 5 && seg[4] === 'liability' && method === 'GET') { const l = find(seg[3]); const D = q.get('date'); if (!validDate(D)) throw V('date');
    leaseSched(h, b, l); const rows = liabRows(l); const past = rows.filter(r => r.date <= D!);
    const bal = past.length ? past[past.length - 1].closing : D! >= l.startDate ? l.initialLiability : 0; const D12 = dPlus(D!, 12);
    const st = Math.min(bal, rows.filter(r => r.date > D! && r.date <= D12).reduce((s, r) => s + r.principal, 0));
    return [200, { currency: l.currency, balance: bal, shortTerm: st, longTerm: bal - st }]; }
  if (seg.length === 5 && seg[4] === 'modify' && method === 'POST') { wr(); const l = find(seg[3]); return [200, leaseModify(h, eid, b, l, body)]; }
  throw NF('route');
}
const bk = (h: HH, b: Json, V: string, amt: number, D: string) => V === b.currency ? amt : Rn(amt, kx(h, V, b.currency, D));
function vline(b: Json, l: Json, account: string, side: 'd' | 'c', amt: number, book: number): Json {
  const cur = fxCur(b, account) ? l.currency : b.currency; const ca = cur === b.currency ? book : amt;
  return { account, debit: side === 'd' ? book : 0, credit: side === 'c' ? book : 0, currency: cur, currencyAmount: ca };
}
const bline = (b: Json, account: string, side: 'd' | 'c', book: number) => ({ account, debit: side === 'd' ? book : 0, credit: side === 'c' ? book : 0, currency: b.currency, currencyAmount: book });
function leaseModify(h: HH, eid: string, b: Json, l: Json, d: Json): Json {
  d = d || {}; const rows = liabRows(l); const n = curN(l); const j = rows.findIndex(r => r.date === d.date) + 1;
  if (!validDate(d.date) || j < 1 || j >= n || !isInt(d.payment) || d.payment <= 0 || !isStr(d.annualRate) || !LRATE_RE.test(d.annualRate) || !isInt(d.termMonths) || d.termMonths < 1 || d.termMonths > 600 || d.termMonths <= j) throw V('modify');
  const postedN = l.recognized === undefined ? -1 : Object.keys(l.posted).length;
  if (postedN !== j || !rows.slice(0, j).every(r => String(r.n) in l.posted)) throw C409('LEASE_PERIODS');
  const m = d.termMonths - j; const L2 = pvR(d.payment, rateScaled(d.annualRate), m); const delta = L2 - rows[j - 1].closing;
  let db = 0, adj = 0; const lines: Json[] = [];
  if (delta !== 0) { db = bk(h, b, l.currency, Math.abs(delta), d.date);
    if (db > 0) {
      if (delta > 0) { adj = db; lines.push(bline(b, l.assetAccount, 'd', db), vline(b, l, l.liabilityAccount, 'c', delta, db)); }
      else { const s = leaseSched(h, b, l); const ca = s.rou + l.mods.reduce((x: number, md: Json) => x + md.adj, 0) - s.rows.slice(0, j).reduce((x: number, r: Json) => x + r.depreciation, 0);
        const red = Math.min(db, Math.max(ca, 0)); adj = -red; lines.push(vline(b, l, l.liabilityAccount, 'd', -delta, db)); if (red > 0) lines.push(bline(b, l.assetAccount, 'c', red)); if (db - red > 0) lines.push(bline(b, '91.01', 'c', db - red)); } } }
  for (const x of lines) if (!isLeaf(b, x.account)) throw NOT_LEAF(x.account);
  if (lines.length && b.closedYears.includes(Number(d.date.slice(0, 4)))) throw C409('YEAR_CLOSED');
  let entryId: string | null = null;
  if (lines.length) { const lb = `Модификация аренды ${l.name}`; entryId = postEntry(h, eid, b, { date: d.date, journal: 'OD', label: lb, pieceRef: `LM${d.date.replace(/-/g, '')}`, lines: lines.map(x => ({ ...x, label: lb })) }, { raw: true }).id; }
  const before = P5 ? leaseSnap(l) : null;
  l.mods.push({ date: d.date, j, payment: d.payment, annualRate: d.annualRate, termMonths: d.termMonths, liability: L2, difference: delta, entryId, adj });
  if (P5) leaseBump(h, l, before);
  return leaseOut(l);
}
function leasePost(h: HH, eid: string, b: Json, d: Json): Json {
  const T = d?.through; if (!validDate(T)) throw V('through');
  const ls = LEASES(h).filter(x => x.entityId === eid);
  const items: { date: string; i: number; ord: number; l: Json; k: number }[] = [];
  ls.forEach((l, i) => { if (l.recognized === undefined && l.startDate <= T) items.push({ date: l.startDate, i, ord: 0, l, k: 0 });
    for (const r of liabRows(l)) if (r.date <= T && !(String(r.n) in l.posted)) items.push({ date: r.date, i, ord: r.n, l, k: r.n }); });
  items.sort((x, y) => cmpS(x.date, y.date) || x.i - y.i || x.ord - y.ord);
  const plans: { it: Json; lines: Json[]; label: string }[] = []; const sc = new Map<string, Json>();
  for (const it of items) { const l = it.l; const lines: Json[] = [];
    if (it.k === 0) { const rou = rouCostOf(h, b, l); if (rou > 0) lines.push(bline(b, l.assetAccount, 'd', rou), vline(b, l, l.liabilityAccount, 'c', l.initialLiability, rou));
      plans.push({ it, lines, label: `Признание аренды ${l.name}` }); continue; }
    if (!sc.has(l.id)) sc.set(l.id, leaseSched(h, b, l)); const r = sc.get(l.id)!.rows[it.k - 1];
    const bi = r.interest > 0 ? bk(h, b, l.currency, r.interest, r.date) : 0; if (bi > 0) lines.push(bline(b, '91.02', 'd', bi), vline(b, l, l.liabilityAccount, 'c', r.interest, bi));
    const bp = r.payment > 0 ? bk(h, b, l.currency, r.payment, r.date) : 0; if (bp > 0) lines.push(vline(b, l, l.liabilityAccount, 'd', r.payment, bp), vline(b, l, l.cashAccount, 'c', r.payment, bp));
    if (r.depreciation > 0) lines.push(bline(b, '91.02', 'd', r.depreciation), bline(b, '02', 'c', r.depreciation));
    plans.push({ it, lines, label: `Аренда ${l.name} ${it.k}` }); }
  for (const p of plans) for (const x of p.lines) if (!isLeaf(b, x.account)) throw NOT_LEAF(x.account);
  if (plans.some(p => p.lines.length && b.closedYears.includes(Number(p.it.date.slice(0, 4))))) throw C409('YEAR_CLOSED');
  const made: Json[] = []; const befores = new Map<Json, Json>(); if (P5) for (const p of plans) if (!befores.has(p.it.l)) befores.set(p.it.l, leaseSnap(p.it.l));
  for (const p of plans) { let id: string | null = null;
    if (p.lines.length) { const e = postEntry(h, eid, b, { date: p.it.date, journal: 'OD', label: p.label, pieceRef: `LS${p.it.date.replace(/-/g, '')}`, lines: p.lines.map(x => ({ ...x, label: p.label })) }, { raw: true }); id = e.id; made.push(e); }
    if (p.it.k === 0) p.it.l.recognized = id; else p.it.l.posted[p.it.k] = id; }
  if (P5) for (const l of ls) if (befores.has(l)) leaseBump(h, l, befores.get(l));
  return { entries: made };
}
// ---- TAX.md ----
type Br = [bigint | null, bigint, bigint][]; // [верхняя граница (вкл.), числитель ставки, знаменатель]
function scale(x: Rat, br: Br): { tax: Rat; parts: { lo: bigint; amt: Rat; num: bigint; den: bigint }[] } {
  let lo = 0n; let tax = rat(0n); const parts: any[] = [];
  for (const [hi, num, den] of br) { const top = hi === null ? x : (x.n <= hi * x.d ? x : rat(hi)); const amt = radd(top, rat(-lo));
    if (amt.n > 0n) { tax = radd(tax, rmul(amt, rat(num, den))); parts.push({ lo, amt, num, den }); } if (hi === null || x.n <= hi * x.d) break; lo = hi; }
  return { tax, parts };
}
const nonNegInt = (v: any) => isInt(v) && v >= 0;
function taxCalc(kind: string, b: Json): Json {
  if (!b || typeof b !== 'object') throw V('body');
  const yr = (ok: number[]) => { if (!isInt(b.year)) throw V('year'); if (!ok.includes(b.year)) throw new ApiErr(422, 'UNSUPPORTED_YEAR', 'year'); };
  if (kind === 'ru/ndfl') {
    if (typeof b.resident !== 'boolean' || !nonNegInt(b.main) || !nonNegInt(b.investment)) throw V('body'); yr([2025, 2026]);
    const M = 100n; const rub = (r: Rat) => Number(rround(rmul(r, rat(1n, 100n))) * 100n);
    const one = (base: number, br: Br) => { const s = scale(rat(BigInt(base)), br); return { base, tax: rub(s.tax), parts: s.parts.map(p => ({ rate: Number(p.num), amount: Number(p.amt.n / p.amt.d) })) }; };
    let main, inv;
    if (b.resident) { main = one(b.main, [[2400000n * M, 13n, 100n], [5000000n * M, 15n, 100n], [20000000n * M, 18n, 100n], [50000000n * M, 20n, 100n], [null, 22n, 100n]]); inv = one(b.investment, [[2400000n * M, 13n, 100n], [null, 15n, 100n]]); }
    else { if (b.investment !== 0) throw new ApiErr(422, 'UNSUPPORTED', 'investment'); main = one(b.main, [[null, 30n, 100n]]); inv = one(0, [[null, 30n, 100n]]); }
    return { year: b.year, main, investment: inv, total: main.tax + inv.tax, basis: b.resident ? ['НК РФ ст. 224 п. 1', 'НК РФ ст. 224 п. 1.1', 'НК РФ ст. 52 п. 6'] : ['НК РФ ст. 224 п. 3', 'НК РФ ст. 52 п. 6'] };
  }
  if (kind === 'fr/ir') {
    if (!nonNegInt(b.income) || !['single', 'couple'].includes(b.situation) || !isStr(b.parts) || !/^\d{1,2}(\.[05])?$/.test(b.parts)) throw V('body'); yr([2025]);
    const half = BigInt(Math.round(Number(b.parts) * 2)); const baseHalf = b.situation === 'couple' ? 4n : 2n; if (half < baseHalf || half > 40n) throw V('parts');
    const br: Br = [[11600n, 0n, 1n], [29579n, 11n, 100n], [84577n, 30n, 100n], [181917n, 41n, 100n], [null, 45n, 100n]];
    const I = (h: bigint) => { const p = rat(h, 2n); return rmul(p, scale(rmul(rat(BigInt(b.income)), rat(2n, h)), br).tax); };
    const full = I(half), capped = radd(I(baseHalf), rat(-1807n * (half - baseHalf)));
    const capApplied = capped.n * full.d > full.n * capped.d; const brut = capApplied ? capped : full;
    const gross = Number(rround(brut)); const F = b.situation === 'couple' ? 1483n : 897n;
    let dec = radd(rat(F), rmul(rat(BigInt(-gross)), rat(4525n, 10000n))); let decote = dec.n > 0n ? Number(rround(dec)) : 0; if (decote > gross) decote = gross;
    return { year: b.year, income: b.income, parts: b.parts, gross, decote, net: gross - decote, capApplied, basis: ['CGI art. 197 I 1', 'CGI art. 197 I 2', 'CGI art. 197 I 4 a'] };
  }
  if (kind === 'fr/ifi') {
    if (!Array.isArray(b.assets) || !nonNegInt(b.debts) || !b.assets.every((a: Json) => a && nonNegInt(a.value) && typeof a.mainResidence === 'boolean') || b.assets.filter((a: Json) => a.mainResidence).length > 1) throw V('body'); yr([2026]);
    let tot = rat(-BigInt(b.debts)); for (const a of b.assets) tot = radd(tot, rmul(rat(BigInt(a.value)), a.mainResidence ? rat(7n, 10n) : rat(1n)));
    let net = tot.n <= 0n ? 0n : tot.n / tot.d; const out = (g: number, d: number, t: number) => ({ year: b.year, netTaxable: Number(net), gross: g, decote: d, tax: t, basis: ['CGI art. 964', 'CGI art. 973', 'CGI art. 977'] });
    if (net <= 1300000n) return out(0, 0, 0);
    const g = scale(rat(net), [[800000n, 0n, 1n], [1300000n, 5n, 1000n], [2570000n, 7n, 1000n], [5000000n, 1n, 100n], [10000000n, 125n, 10000n], [null, 15n, 1000n]]).tax;
    const d = net < 1400000n ? radd(rat(17500n), rmul(rat(-net), rat(125n, 10000n))) : rat(0n); const t = radd(g, rmul(d, rat(-1n)));
    return out(Number(rround(g)), Number(rround(d)), t.n <= 0n ? 0 : Number(rround(t)));
  }
  throw NF('tax');
}
// ---- PERFORMANCE.md ----
function xirr(cfs: { d: string; v: number }[]): string | null {
  const f = cfs.filter(c => c.v !== 0); if (f.length < 2) return null;
  const d0 = Date.parse(f.reduce((m, c) => c.d < m ? c.d : m, f[0].d)); const npv = (r: number) => f.reduce((s, c) => s + c.v / Math.pow(1 + r, (Date.parse(c.d) - d0) / 86400e3 / 365), 0);
  let lo = -0.99, hi = 10; const flo = npv(lo), fhi = npv(hi); if (!(Math.sign(flo) !== Math.sign(fhi) && flo !== 0 && fhi !== 0)) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (Math.sign(npv(mid)) === Math.sign(flo)) lo = mid; else hi = mid; }
  const r = (lo + hi) / 2; const q = Math.round(Math.abs(r) * 10000) * Math.sign(r); const out = (q / 10000).toFixed(4); return out === '-0.0000' ? '0.0000' : out;
}
const rstr6 = (r: Rat) => { const q = rround(r, 1000000n); const neg = q < 0n; const a = neg ? -q : q; return `${neg ? '-' : ''}${a / 1000000n}.${String(a % 1000000n).padStart(6, '0')}`; };
function performance(h: HH, a: Json, months: string[]): Json {
  const miss: Json[] = [];
  const V = (d: string) => { const ho = holdings(h, a.id, d); for (const p of ho.positions) if (p.price === null) miss.push({ symbol: p.symbol, date: d }); return balance(h, a.id, d) + ho.positions.reduce((s: number, p: Json) => s + (p.marketValue ?? 0), 0); };
  const flows = live(h, 'transaction').map(e => e.data).filter(t => t.type === 'transfer' && (t.accountId === a.id || t.toAccountId === a.id))
    .map(t => ({ d: t.date, v: (t.toAccountId === a.id ? t.toAmount : 0) - (t.accountId === a.id ? t.amount : 0) }));
  const rows: Json[] = []; let link: Rat | null = rat(1n); const cfs: { d: string; v: number }[] = [];
  const prevEnd = (m: string) => monthEnd(addMonths(m, -1));
  for (const m of months) {
    const bmv = V(prevEnd(m)), emv = V(monthEnd(m)); const N = daysIn(...(m.split('-').map(Number) as [number, number]));
    const fl = flows.filter(f => f.d.startsWith(m + '-')); const CF = fl.reduce((s, f) => s + f.v, 0);
    const W = fl.reduce((s, f) => radd(s, rat(BigInt(f.v) * BigInt(N - Number(f.d.slice(8))), BigInt(N))), rat(0n));
    const den = radd(rat(BigInt(bmv)), W); let R: Rat | null = null;
    if (den.n > 0n) R = rmul(rat(BigInt(emv - bmv - CF)), rat(den.d, den.n));
    link = R && link ? rmul(link, radd(rat(1n), R)) : null;
    rows.push({ month: m, bmv, emv, flows: CF, return: R ? rstr6(R) : null });
  }
  if (miss.length) { miss.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.symbol < y.symbol ? -1 : 1); throw new ApiErr(422, 'PRICE_MISSING', 'price missing', miss[0]); }
  cfs.push({ d: prevEnd(months[0]), v: -rows[0].bmv });
  for (const f of flows.filter(f => f.d > prevEnd(months[0]) && f.d <= monthEnd(months[months.length - 1]))) cfs.push({ d: f.d, v: -f.v });
  cfs.push({ d: monthEnd(months[months.length - 1]), v: rows[rows.length - 1].emv });
  return { accountId: a.id, currency: a.currency, months: rows, twr: link ? rstr6(radd(link, rat(-1n))) : null, irr: xirr(cfs) };
}
// ---- ENTITIES.md ----
const ETYPES = ['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'];
const PCT_RE = /^\d{1,3}(\.\d{1,4})?$/;
const pctScaled = (p: string) => { const [a, b = ''] = p.split('.'); return BigInt(a) * 10000n + BigInt(b.padEnd(4, '0')); };
const pctStr = (v: bigint) => { const i = v / 10000n, f = v % 10000n; return f === 0n ? String(i) : `${i}.${String(f).padStart(4, '0').replace(/0+$/, '')}`; };
function validateEntity(h: HH, d: Json, selfId: string | null): Json {
  const n = name(d.name); if (!ETYPES.includes(d.type)) throw V('type'); const tax = d.taxId ?? null; if (tax !== null && (!isStr(tax) || tax.length > 30)) throw V('taxId');
  for (const e of live(h, 'entity')) if (e.data.id !== selfId && e.data.name.toLowerCase() === n.toLowerCase()) throw C409('DUPLICATE_NAME');
  if (PF) { const r = d.residence ?? null; if (r !== null && !(isStr(r) && /^[A-Z]{2}$/.test(r))) throw V('residence'); return { name: n, type: d.type, taxId: tax, residence: r }; }
  return { name: n, type: d.type, taxId: tax };
}
function validateOwnership(h: HH, d: Json): Json {
  if (!isStr(d.ownerId) || !isStr(d.ownedId)) throw V('ids'); if (!isStr(d.percent) || !PCT_RE.test(d.percent)) throw V('percent');
  const p = pctScaled(d.percent); if (p <= 0n || p > 1000000n) throw V('percent'); if (!validDate(d.from)) throw V('from');
  const to = d.to ?? null; if (to !== null && (!validDate(to) || to < d.from)) throw V('to');
  get(h, 'entity', d.ownerId); const od = get(h, 'entity', d.ownedId).data; if (d.ownerId === d.ownedId || od.type === 'individual') throw V('owned');
  return { ownerId: d.ownerId, ownedId: d.ownedId, percent: pctStr(p), from: d.from, to };
}
const activeAt = (o: Json, D: string) => o.from <= D && (o.to === null || D <= o.to);
function ownershipCheck(h: HH, after: Json, without: string | null): string | null {
  const all = live(h, 'ownership').map(e => e.data).filter(o => o.id !== without && o.id !== after.id).concat([after]);
  const dates = [...new Set(all.map(o => o.from))];
  for (const D of dates) {
    const act = all.filter(o => activeAt(o, D)); const adj = new Map<string, string[]>(); for (const o of act) adj.set(o.ownerId, [...(adj.get(o.ownerId) ?? []), o.ownedId]);
    const st = new Map<string, number>(); const dfs = (v: string): boolean => { st.set(v, 1); for (const w of adj.get(v) ?? []) { if (st.get(w) === 1) return true; if (!st.get(w) && dfs(w)) return true; } st.set(v, 2); return false; };
    for (const v of adj.keys()) if (!st.get(v) && dfs(v)) return 'OWNERSHIP_CYCLE';
  }
  for (const D of dates) { const sum = all.filter(o => o.ownedId === after.ownedId && activeAt(o, D)).reduce((s, o) => s + pctScaled(o.percent), 0n); if (sum > 1000000n) return 'OWNERSHIP_EXCEEDS'; }
  return null;
}
function structure(h: HH, D: string): Json {
  const own = live(h, 'ownership').map(e => e.data).filter(o => activeAt(o, D));
  return { asOf: D, entities: live(h, 'entity').map(e => e.data).sort((a, b) => { const x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1; })
    .map(e => ({ id: e.id, name: e.name, type: e.type, owners: own.filter(o => o.ownedId === e.id).sort((a, b) => a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0).map(o => ({ ownerId: o.ownerId, percent: o.percent })) })) };
}
type Rat = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; while (b) { [a, b] = [b, a % b]; } return a || 1n; };
const rat = (n: bigint, d = 1n): Rat => { const g = gcd(n, d); return { n: n / g, d: d / g }; };
const radd = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d); const rmul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d);
const rround = (r: Rat, scale = 1n) => { const n = r.n * scale; const neg = n < 0n; const a = neg ? -n : n; let q = a / r.d; if ((a % r.d) * 2n >= r.d) q += 1n; return neg ? -q : q; };
/** Прямая стоимость юрлица (точно) + проверки цен/курсов. assetValue/loanBalance — из ASSETS.md (если есть). */
function entDirect(h: HH, eid: string, D: string, miss: { price: Json[]; rate: Json[] }): Rat {
  let v = rat(0n);
  for (const a of live(h, 'account').filter(x => x.data.entityId === eid)) {
    const ho = holdings(h, a.data.id, D); for (const p of ho.positions) if (p.price === null) miss.price.push({ symbol: p.symbol, date: D });
    const amt = balance(h, a.data.id, D) + ho.positions.reduce((s: number, p: Json) => s + (p.marketValue ?? 0), 0);
    if (a.data.currency === h.baseCurrency || amt === 0) { v = radd(v, rat(BigInt(amt))); continue; }
    const r = rateAt(h, a.data.currency, D); if (!r) { miss.rate.push({ currency: a.data.currency, date: D }); continue; }
    v = radd(v, rat(BigInt(amt) * r, 1000000n));
  }
  if (typeof (globalThis as Json).assetDirect === 'function') v = radd(v, (globalThis as Json).assetDirect(h, eid, D, miss));
  return v;
}
function entNetworth(h: HH, eid: string, D: string): Json {
  const own = live(h, 'ownership').map(e => e.data).filter(o => activeAt(o, D));
  const miss = { price: [] as Json[], rate: [] as Json[] }; const direct = new Map<string, Rat>();
  const eff = new Map<string, Rat>();                       // эффективные доли (доля 0..1) по всем путям
  const walk = (v: string, f: Rat) => { for (const o of own.filter(x => x.ownerId === v)) { const g = rmul(f, rat(pctScaled(o.percent), 1000000n)); eff.set(o.ownedId, radd(eff.get(o.ownedId) ?? rat(0n), g)); walk(o.ownedId, g); } };
  walk(eid, rat(1n));
  for (const x of [eid, ...eff.keys()]) direct.set(x, entDirect(h, x, D, miss));
  if (miss.price.length) { miss.price.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.symbol < b.symbol ? -1 : 1); throw new ApiErr(422, 'PRICE_MISSING', 'price missing', miss.price[0]); }
  if (miss.rate.length) { miss.rate.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.currency < b.currency ? -1 : 1); throw new ApiErr(422, 'RATE_MISSING', 'rate missing', miss.rate[0]); }
  let total = direct.get(eid)!; const hold: Json[] = [];
  for (const [o, f] of [...eff.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1)) { const val = rmul(f, direct.get(o)!); total = radd(total, val);
    const ep = rround(f, 100000000n); hold.push({ entityId: o, effectivePercent: `${ep / 1000000n}.${String(ep % 1000000n).padStart(6, '0')}`, value: Number(rround(val)) }); }
  return { entityId: eid, asOf: D, direct: Number(rround(direct.get(eid)!)), total: Number(rround(total)), holdings: hold };
}
// ---- INVEST.md ----
const SYM_RE = /^[A-Z][A-Z0-9.]{0,9}$/;
const qMicro = (q: string) => { const [a, b = ''] = q.split('.'); return BigInt(a) * 1000000n + BigInt(b.padEnd(6, '0')); };
const qStr = (m: bigint) => `${m / 1000000n}.${String(m % 1000000n).padStart(6, '0')}`;
const mulRound = (micro: bigint, price: number) => { const p = micro * BigInt(price); let q = p / 1000000n; if ((p % 1000000n) * 2n >= 1000000n) q += 1n; return Number(q); };
const tradeCash = (t: Json) => mulRound(qMicro(t.quantity), t.price);
const tradeDelta = (t: Json) => t.side === 'buy' ? -(tradeCash(t) + t.fee) : tradeCash(t) - t.fee;
function validateTrade(h: HH, d: Json): Json {
  if (!isStr(d.accountId)) throw V('accountId'); if (!validDate(d.date)) throw V('date'); if (!isStr(d.symbol) || !SYM_RE.test(d.symbol)) throw V('symbol');
  if (d.side !== 'buy' && d.side !== 'sell') throw V('side'); if (!isStr(d.quantity) || !/^\d+(\.\d{1,6})?$/.test(d.quantity) || qMicro(d.quantity) <= 0n) throw V('quantity');
  if (!isInt(d.price) || d.price <= 0) throw V('price'); const fee = d.fee ?? 0; if (!isInt(fee) || fee < 0) throw V('fee');
  get(h, 'account', d.accountId);
  return { accountId: d.accountId, date: d.date, symbol: d.symbol, side: d.side, quantity: qStr(qMicro(d.quantity)), price: d.price, fee };
}
function tradeLine(h: HH, accId: string, extra: Json, without: string | null, asOf?: string) {
  const l = live(h, 'trade').filter(e => e.data.accountId === accId && e.data.id !== without).map(e => ({ d: e.data, o: e.order }));
  if (extra) l.push({ d: extra, o: Infinity });
  return l.filter(x => !asOf || x.d.date <= asOf).sort((a, b) => a.d.date < b.d.date ? -1 : a.d.date > b.d.date ? 1 : a.o - b.o).map(x => x.d);
}
function tradesOk(h: HH, accId: string, extra: Json, without: string | null) {
  const q = new Map<string, bigint>();
  for (const t of tradeLine(h, accId, extra, without)) { const v = (q.get(t.symbol) ?? 0n) + (t.side === 'buy' ? 1n : -1n) * qMicro(t.quantity); if (v < 0n) return false; q.set(t.symbol, v); }
  return true;
}
function priceAt(h: HH, sym: string, date: string): number | null { let best: { date: string; price: number } | null = null; for (const x of h.prices?.values() ?? []) if (x.symbol === sym && x.date <= date && (!best || x.date > best.date)) best = x; return best ? best.price : null; }
function holdings(h: HH, accId: string, asOf: string): Json {
  const lots = new Map<string, { date: string; q: bigint; c: number }[]>(); let realized = 0;
  for (const t of tradeLine(h, accId, null, null, asOf)) {
    const L = lots.get(t.symbol) ?? []; lots.set(t.symbol, L); const qm = qMicro(t.quantity); const cash = tradeCash(t);
    if (t.side === 'buy') { L.push({ date: t.date, q: qm, c: cash + t.fee }); continue; }
    let left = qm; let removed = 0;
    while (left > 0n && L.length) {
      const lot = L[0]; const x = left < lot.q ? left : lot.q; let rc: number;
      if (x === lot.q) rc = lot.c; else { const p = BigInt(lot.c) * x; const neg = p < 0n; const a = neg ? -p : p; let qq = a / lot.q; if ((a % lot.q) * 2n >= lot.q) qq += 1n; rc = Number(neg ? -qq : qq); }
      removed += rc; lot.q -= x; lot.c -= rc; left -= x; if (lot.q === 0n) L.shift();
    }
    realized += cash - t.fee - removed;
  }
  const positions = [...lots.entries()].filter(([, L]) => L.length).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([sym, L]) => {
    const qty = L.reduce((s, l) => s + l.q, 0n); const cost = L.reduce((s, l) => s + l.c, 0); const price = priceAt(h, sym, asOf);
    const mv = price === null ? null : mulRound(qty, price);
    return { symbol: sym, quantity: qStr(qty), cost, price, marketValue: mv, unrealized: mv === null ? null : mv - cost, lots: L.map(l => ({ date: l.date, quantity: qStr(l.q), cost: l.c })) };
  });
  return { asOf, positions, realized };
}
// ---- LOANS.md ----
const LRATE_RE = /^\d{1,2}(\.\d{1,4})?$/;
function validateLoan(h: HH, d: Json): Json {
  const n = name(d.name); if (!isInt(d.principal) || d.principal <= 0) throw V('principal'); if (!isStr(d.annualRate) || !RATE_RE.test(d.annualRate)) throw V('annualRate');
  if (!isInt(d.termMonths) || d.termMonths < 1 || d.termMonths > 600) throw V('termMonths'); if (!validDate(d.firstPaymentDate)) throw V('firstPaymentDate');
  const ex = d.extra ?? []; if (!Array.isArray(ex) || ex.length > 100 || !ex.every((x: Json) => x && validDate(x.date) && isInt(x.amount) && x.amount > 0)) throw V('extra');
  const rc = d.rateChanges ?? []; if (!Array.isArray(rc) || rc.length > 50 || !rc.every((x: Json) => x && validDate(x.date) && isStr(x.annualRate) && RATE_RE.test(x.annualRate)) || new Set(rc.map((x: Json) => x.date)).size !== rc.length) throw V('rateChanges');
  const byDate = (a: Json, b: Json) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  return { name: n, principal: d.principal, annualRate: d.annualRate, termMonths: d.termMonths, firstPaymentDate: d.firstPaymentDate,
    extra: ex.map((x: Json) => ({ date: x.date, amount: x.amount })).sort(byDate), rateChanges: rc.map((x: Json) => ({ date: x.date, annualRate: x.annualRate })).sort(byDate),
    entityId: refOpt(h, 'entity', d.entityId), assetId: refOpt(h, 'asset', d.assetId), accountId: refOpt(h, 'account', d.accountId) };
}
const rateScaled = (s: string) => { const [a, b = ''] = s.split('.'); return BigInt(a) * 10000n + BigInt(b.padEnd(4, '0')); };
const LD = 12000000n;
const rdiv = (num: bigint, den: bigint) => (2n * num + den) / (2n * den);   // num, den ≥ 0: половина вверх
function annuity(B: bigint, a: bigint, m: number): bigint {
  if (a === 0n) return rdiv(B, BigInt(m));
  const X = (LD + a) ** BigInt(m), Y = LD ** BigInt(m); return rdiv(B * a * X, LD * (X - Y));
}
function loanSchedule(l: Json): Json {
  const [y, mo, d] = l.firstPaymentDate.split('-').map(Number);
  const dateK = (k: number) => { const mm = addMonths(`${pad(y, 4)}-${pad(mo)}`, k - 1); const [yy, m2] = mm.split('-').map(Number); return `${mm}-${pad(Math.min(d, daysIn(yy, m2)))}`; };
  let B = BigInt(l.principal); let a = rateScaled(l.annualRate); let A = annuity(B, a, l.termMonths); const payment = Number(A);
  const rows: Json[] = []; let prev: string | null = null; let ti = 0n, tp = 0n;
  for (let k = 1; k <= l.termMonths; k++) {
    const dk = dateK(k); const inWin = (x: string) => x <= dk && (prev === null || x > prev);
    const ch = l.rateChanges.filter((x: Json) => inWin(x.date)); if (ch.length) { a = rateScaled(ch[ch.length - 1].annualRate); A = annuity(B, a, l.termMonths - k + 1); }
    const I = rdiv(B * a, LD); let pay: bigint, ex = 0n, rest: bigint;
    if (k === l.termMonths) { pay = B + I; rest = 0n; }
    else { pay = A < B + I ? A : B + I; const B1 = B + I - pay; const E = l.extra.filter((x: Json) => inWin(x.date)).reduce((s: bigint, x: Json) => s + BigInt(x.amount), 0n); ex = E < B1 ? E : B1; rest = B1 - ex; }
    rows.push({ n: k, date: dk, payment: Number(pay), interest: Number(I), principal: Number(pay - I), extra: Number(ex), balance: Number(rest) });
    ti += I; tp += pay + ex; B = rest; prev = dk; if (B === 0n) break;
  }
  return { payment, rows, totalInterest: Number(ti), totalPaid: Number(tp), payoffDate: rows[rows.length - 1].date };
}

// ---- QUERY.md: конструктор отчётов ----
const DIMS = ['month', 'week', 'category', 'account', 'payee', 'tag', 'type']; const MEAS = ['sum', 'count', 'avg', 'min', 'max'];
function isoWeek(d: string) {
  const dt = new Date(d + 'T00:00:00Z'); const wd = dt.getUTCDay() || 7; dt.setUTCDate(dt.getUTCDate() + 4 - wd);
  const y = dt.getUTCFullYear(); const w = Math.floor((dt.getTime() - Date.UTC(y, 0, 1)) / 86400e3 / 7) + 1; return `${y}-W${pad(w)}`;
}
function avgOf(sum: number, cnt: number) { const neg = sum < 0; const a = Math.abs(sum); let q = Math.floor(a / cnt); if ((a % cnt) * 2 >= cnt) q++; return neg ? -q : q; }
const keyCmp = (a: string | null, b: string | null) => a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1;
function reportQuery(h: HH, b: Json): Json {
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw V('body');
  for (const k of Object.keys(b)) if (!['from', 'to', 'filter', 'groupBy', 'measures', 'sort', 'limit'].includes(k)) throw V(`unknown ${k}`);
  if (!validDate(b.from) || !validDate(b.to) || b.from > b.to || (Date.parse(b.to) - Date.parse(b.from)) / 86400e3 + 1 > 3660) throw V('range');
  const filter = b.filter ?? ''; if (!isStr(filter) || filter.length > 500) throw V('filter');
  const gb: string[] = b.groupBy ?? []; if (!Array.isArray(gb) || gb.length > 3 || !gb.every(x => DIMS.includes(x)) || new Set(gb).size !== gb.length) throw V('groupBy');
  const ms: string[] = b.measures; if (!Array.isArray(ms) || !ms.length || !ms.every(x => MEAS.includes(x)) || new Set(ms).size !== ms.length) throw V('measures');
  const sort: Json[] = b.sort ?? []; if (!Array.isArray(sort)) throw V('sort');
  const seenBy = new Set<string>();
  for (const x of sort) { if (!x || typeof x !== 'object' || Object.keys(x).some(k => k !== 'by' && k !== 'dir') || !(gb.includes(x.by) || ms.includes(x.by)) || !['asc', 'desc'].includes(x.dir) || seenBy.has(x.by)) throw V('sort'); seenBy.add(x.by); }
  const lim = b.limit ?? 1000; if (!isInt(lim) || lim < 1 || lim > 1000) throw V('limit');
  const ast = filter === '' ? null : parseQuery(h, filter);
  const txs = visEnts(h, 'transaction').filter(e => e.data.type !== 'transfer' && e.data.date >= b.from && e.data.date <= b.to && e.data.pending !== true && (!ast || evalQ(ast, e.data)));
  needRates(h, txs.map(e => ({ currency: h.ents.get(e.data.accountId)!.data.currency, date: e.data.date })));
  type Acc = { keys: (string | null)[]; sum: number; count: number; min: number; max: number };
  const groups = new Map<string, Acc>(); const tot = { sum: 0, count: 0, min: Infinity, max: -Infinity };
  const add = (g: Acc | typeof tot, v: number) => { g.sum += v; g.count++; if (v < g.min) g.min = v; if (v > g.max) g.max = v; };
  for (const e of txs) {
    const t = e.data; const cur = h.ents.get(t.accountId)!.data.currency;
    for (const sp of t.splits) {
      const v = conv(h, sp.amount, cur, t.date) * (t.type === 'income' ? 1 : -1); add(tot, v);
      const base: Record<string, string | null> = { month: t.date.slice(0, 7), week: isoWeek(t.date), category: sp.categoryId, account: t.accountId, payee: t.payee.trim().toLowerCase() || null, type: t.type };
      const tagKeys: (string | null)[] = gb.includes('tag') ? (t.tags.length ? t.tags : [null]) : [null];
      for (const tg of tagKeys) {
        const keys = gb.map(d => d === 'tag' ? tg : base[d]); const k = JSON.stringify(keys);
        let g = groups.get(k); if (!g) { g = { keys, sum: 0, count: 0, min: Infinity, max: -Infinity }; groups.set(k, g); } add(g, v);
      }
    }
  }
  const mv = (g: { sum: number; count: number; min: number; max: number }, m: string) => m === 'sum' ? g.sum : m === 'count' ? g.count : g.count === 0 ? null : m === 'avg' ? avgOf(g.sum, g.count) : m === 'min' ? g.min : g.max;
  const rows = [...groups.values()].sort((x, y) => {
    for (const sp of sort) {
      const i = gb.indexOf(sp.by); const c = i >= 0 ? keyCmp(x.keys[i], y.keys[i]) : (mv(x, sp.by) as number) - (mv(y, sp.by) as number);
      if (c) return sp.dir === 'asc' ? c : -c;
    }
    for (let i = 0; i < gb.length; i++) { const c = keyCmp(x.keys[i], y.keys[i]); if (c) return c; }
    return 0;
  });
  const out = rows.slice(0, lim).map(g => { const r: Json = { keys: Object.fromEntries(gb.map((d, i) => [d, g.keys[i]])) }; for (const m of ms) r[m] = mv(g, m); return r; });
  const totals: Json = {}; for (const m of ms) totals[m] = m === 'sum' ? tot.sum : m === 'count' ? tot.count : tot.count === 0 ? null : mv(tot, m);
  return { rows: out, totals, truncated: rows.length > lim };
}

// ---- маршруты v4 внутри бюджета ----
function ifMatch(h: HH, e: Ent) {
  const im = REQ_HEADERS['if-match']; if (!im) return;
  const et = etagOf(pub(h, e)); if (im !== et) throw new ApiErr(412, 'PRECONDITION_FAILED', 'etag');
}
const etagOf = (b: Json) => `"${createHash('sha1').update(JSON.stringify(b)).digest('hex')}"`;
async function route4(method: string, seg: string[], q: URLSearchParams, body: Json, u: User, h: HH, role: string): Promise<[number, Json] | null> {
  const R = (s: number, b: Json): [number, Json] => [s, b];
  const owner = () => { if (role !== 'owner') throw new ApiErr(403, 'FORBIDDEN'); };
  if (seg.length === 0 && method === 'PATCH') {
    owner(); const nn = body?.name !== undefined ? name(body.name) : h.name; const tz = body?.timezone !== undefined ? body.timezone : h.timezone; if (!validTz(tz)) throw V('timezone');
    const ar = body?.autoRecurring ?? h.autoRecurring; if (typeof ar !== 'boolean') throw V('autoRecurring');
    h.name = nn; h.timezone = tz; const turnOn = ar && !h.autoRecurring; h.autoRecurring = ar; if (turnOn) { h.lastAuto = null; schedTick(); }
    return R(200, hhView(h, role));
  }
  if (seg[0] === 'audit' && method === 'GET') {
    owner();
    if (seg[1] === 'verify') { let prev = '0'.repeat(64); for (const e of h.audit) { const c = { ...e }; delete c.hash; if (c.prevHash !== prev || createHash('sha256').update(prev + '\n' + canon(c)).digest('hex') !== e.hash) return R(200, { ok: false, brokenAt: e.n }); prev = e.hash; } return R(200, { ok: true, last: h.audit.length }); }
    const after = Number(q.get('after') ?? 0), lim = Number(q.get('limit') ?? 100); if (!Number.isInteger(after) || after < 0 || !Number.isInteger(lim) || lim < 1 || lim > 1000) throw V('paging');
    return R(200, { entries: h.audit.slice(after, after + lim).map(e => deletedUsers.has(e.actor) ? { ...e, actor: 'deleted-user' } : e), last: h.audit.length });
  }
  if (seg[0] === 'snapshot' && method === 'GET') { if (role !== 'owner') throw new ApiErr(403, 'FORBIDDEN', 'owner only'); const n = Number(q.get('seq')); if (!Number.isInteger(n) || n < 0 || n > h.seq) throw V('seq'); return R(200, snapshot(h, n)); }
  if (seg[0] === 'undo' && method === 'POST') return R(200, undo(h, body?.seq, role));
  if (seg[0] === 'tags' && method === 'GET') { const m = new Map<string, number>(); for (const e of live(h, 'transaction')) for (const t of e.data.tags) m.set(t, (m.get(t) || 0) + 1);
    return R(200, [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : 1))); }
  if (seg[0] === 'rules' && seg[1] === 'apply' && method === 'POST') {
    if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
    if (!validDate(body?.from) || !validDate(body?.to)) throw V('range'); const dry = body.dryRun ?? true; if (typeof dry !== 'boolean') throw V('dryRun');
    const txs = live(h, 'transaction').filter(e => e.data.date >= body.from && e.data.date <= body.to).sort(txCmp);
    const matched = txs.map(e => ({ e, after: applyRules(h, e.data) })).filter(x => x.after !== x.e.data && FIELDS.transaction.some(f => JSON.stringify(x.after[f]) !== JSON.stringify(x.e.data[f])));
    const out = matched.map(x => ({ transactionId: x.e.data.id, before: pub(h, x.e), after: { ...pub(h, x.e), ...x.after, id: x.e.data.id, version: x.e.data.version } }));
    if (!dry) withCtx(CTX.actor, 'rules', () => { for (const x of matched) applyPatch(h, x.e, { splits: x.after.splits, payee: x.after.payee, note: x.after.note, tags: x.after.tags }, true); });
    if (!dry) out.forEach((o, i) => (o.after = pub(h, matched[i].e)));
    return R(200, { matched: out });
  }
  if (seg[0] === 'search' && method === 'GET') return R(200, search(h, q));
  if (seg[0] === 'members' && seg.length === 1 && method === 'GET')
    return R(200, h.members.map(x => ({ userId: x.userId, email: users.get(x.userId)!.email, role: x.role, accounts: accessView(h, x.userId).accounts, entities: accessView(h, x.userId).entities })));
  if (seg[0] === 'members' && seg.length === 3 && seg[2] === 'access' && method === 'PUT') {
    owner(); const x = h.members.find(y => y.userId === seg[1]); if (!x) throw NF('member'); if (x.role === 'owner') throw V('owner');
    const a = body?.accounts;
    if (a !== 'all') { if (!Array.isArray(a) || !a.every(isStr) || new Set(a).size !== a.length || !a.every((id: string) => h.ents.get(id)?.kind === 'account')) throw V('accounts'); (h.access ??= new Map()).set(x.userId, new Set(a)); }
    else h.access?.delete(x.userId);
    if (body?.entities !== undefined) { const en = body.entities; if (en !== 'all') { if (!Array.isArray(en) || !en.every(isStr) || new Set(en).size !== en.length || !en.every((id: string) => h.ents.get(id)?.kind === 'entity' && !h.ents.get(id)!.deleted)) throw V('entities'); (h.entAccess ??= new Map()).set(x.userId, new Set(en)); } else h.entAccess?.delete(x.userId); }
    h.seq++; h.log.set(`access:${x.userId}`, { seq: h.seq, entity: 'access', deleted: false }); (h.accessSeq ??= new Map()).set(x.userId, h.seq); liveNotify(h, { type: 'changes' });
    return R(200, accessView(h, x.userId));
  }
  if (seg[0] === 'period' && seg.length === 1 && method === 'PUT') {
    owner(); if (!body || typeof body !== 'object' || Object.keys(body).some(k => k !== 'closedThrough') || !('closedThrough' in body)) throw V('body');
    const ct = body.closedThrough;
    if (ct !== null) {
      if (!validMonth(ct) || ct >= todayOf(h).slice(0, 7)) throw V('closedThrough');
      if (live(h, 'transaction').some(e => e.data.pending && e.data.date <= monthEnd(ct))) throw C409('PENDING_TRANSACTIONS');
    }
    h.closedThrough = ct; return R(200, { closedThrough: ct });
  }
  if (seg[0] === 'accounts' && seg.length === 3 && seg[2] === 'reconcile' && (method === 'POST' || method === 'DELETE')) {
    if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
    const e = get(h, 'account', seg[1]);
    if (method === 'DELETE') { owner(); applyPatch(h, e, { reconciledThrough: null }, true); return R(200, pub(h, e)); }
    if (!body || !validDate(body.date) || !isInt(body.balance)) throw V('body');
    if (body.date > todayOf(h) || (e.data.reconciledThrough && body.date <= e.data.reconciledThrough)) throw V('date');
    if (live(h, 'transaction').some(t => t.data.pending && t.data.date <= body.date && (t.data.accountId === e.data.id || t.data.toAccountId === e.data.id))) throw C409('PENDING_TRANSACTIONS');
    const expected = balance(h, e.data.id, body.date);
    if (expected !== body.balance) throw new ApiErr(422, 'RECONCILE_MISMATCH', 'mismatch', { expected, difference: body.balance - expected });
    applyPatch(h, e, { reconciledThrough: body.date }, true); return R(200, pub(h, e));
  }
  if (seg[0] === 'reports' && seg[1] === 'query' && seg.length === 2 && method === 'POST') return R(200, reportQuery(h, body));
  if (seg[0] === 'approval-policy' && seg.length === 1) {
    if (method === 'GET') return R(200, { rules: h.approvalPolicy ?? [] });
    if (method === 'PUT') { owner(); const rs = body?.rules; if (!Array.isArray(rs) || !rs.every((r: Json) => r && isInt(r.minAmount) && r.minAmount >= 0 && isInt(r.approvals) && r.approvals >= 1 && r.approvals <= 5) || new Set(rs.map((r: Json) => r.minAmount)).size !== rs.length) throw V('rules');
      h.approvalPolicy = rs.map((r: Json) => ({ minAmount: r.minAmount, approvals: r.approvals })).sort((a: Json, b: Json) => a.minAmount - b.minAmount); return R(200, { rules: h.approvalPolicy }); }
  }
  if (seg[0] === 'vendors' && seg.length === 1 && method === 'GET') return R(200, live(h, 'vendor').sort((a, b) => { const x = a.data.name.toLowerCase(), y = b.data.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : a.data.id < b.data.id ? -1 : 1; }).map(e => pub(h, e)));
  if (seg[0] === 'bills' && seg.length === 1 && method === 'GET') { const st = q.get('status'), od = q.get('overdue') === 'true'; const today = todayOf(h);
    return R(200, live(h, 'bill').filter(e => (!st || e.data.status === st) && (!od || (['pending', 'approved'].includes(e.data.status) && e.data.dueDate < today))).sort((a, b) => a.data.dueDate < b.data.dueDate ? -1 : a.data.dueDate > b.data.dueDate ? 1 : a.order - b.order).map(e => pub(h, e))); }
  if (seg[0] === 'bills' && seg.length === 3 && method === 'POST') { if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN'); const e = get(h, 'bill', seg[1]); return R(200, billAction(h, e, seg[2], body || {}, u.id)); }
  if (seg[0] === 'assets' && seg.length === 1 && method === 'GET')
    return R(200, live(h, 'asset').sort((a, b) => { const x = a.data.name.toLowerCase(), y = b.data.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : a.data.id < b.data.id ? -1 : 1; }).map(e => pub(h, e)));
  if ((seg[0] === 'valuations' || seg[0] === 'fundflows') && seg.length === 1 && method === 'GET') { const aid = q.get('assetId');
    return R(200, live(h, seg[0] === 'valuations' ? 'valuation' : 'fundflow').filter(e => !aid || e.data.assetId === aid).sort((a, b) => a.data.date < b.data.date ? -1 : a.data.date > b.data.date ? 1 : a.order - b.order).map(e => pub(h, e))); }
  if (seg[0] === 'assets' && seg.length === 3 && method === 'GET' && (seg[2] === 'value' || seg[2] === 'fund')) {
    const a = get(h, 'asset', seg[1]).data; const D = q.get('asOf') ?? todayOf(h); if (!validDate(D)) throw V('asOf');
    if (seg[2] === 'value') { const held = D >= a.acquiredDate && !(a.disposedDate && D >= a.disposedDate); const v = assetValue(h, a, D);
      return R(200, { assetId: a.id, asOf: D, currency: a.currency, value: v, held, gain: held ? v - a.acquisitionCost : null, realized: a.disposedDate && D >= a.disposedDate ? a.disposalProceeds - a.acquisitionCost : null }); }
    if (a.kind !== 'private_fund') throw V('kind'); return R(200, fundMetrics(h, a, D));
  }
  if (seg[0] === 'accounts' && seg.length === 3 && seg[2] === 'performance' && method === 'GET') { const a = get(h, 'account', seg[1]).data; return R(200, performance(h, a, monthRange(q))); }
  if (seg[0] === 'accounts' && seg.length === 3 && seg[2] === 'forecast' && method === 'GET') { const a = get(h, 'account', seg[1]).data; return R(200, forecast(h, a, q.get('from'), q.get('to'))); }
  if (seg[0] === 'documents') return R(...docRoute(h, method, seg, q, body, role, u.id));
  if (seg[0] === 'calendar' && seg.length === 1 && method === 'GET') return R(200, calendar(h, q.get('from'), q.get('to')));
  if (seg[0] === 'reminders' && seg.length === 1 && method === 'GET') return R(200, reminders(h, q.get('from'), q.get('to')));
  if (seg[0] === 'events' && seg.length === 3 && (seg[2] === 'complete' || seg[2] === 'reopen') && method === 'POST') { if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN'); return R(200, completeEvent(h, get(h, 'event', seg[1]), body?.occurrence, seg[2] === 'complete')); }
  if (seg[0] === 'legal') return R(...await legalRoute(h, method, seg, q, body, role, u.id));
  if (seg[0] === 'consolidation' && !entAll(h, u.id)) throw new ApiErr(403, 'FORBIDDEN');
  if (seg[0] === 'entities' && seg.length >= 3 && [...ACCT_SEGS, ...(PF ? ['dividends', 'fixed-assets', 'depreciation'] : []), ...(PL ? ['leases'] : [])].includes(seg[2]) && !entVis(h, u.id, seg[1])) throw NF('entity');
  if (seg[0] === 'entities' && seg.length >= 3 && [...ACCT_SEGS, ...(PF ? ['dividends', 'fixed-assets', 'depreciation'] : []), ...(PL ? ['leases'] : [])].includes(seg[2])) return R(...acctRoute(h, method, seg, q, body, role));
  if (seg[0] === 'consolidation' && seg.length === 1 && method === 'GET') return R(200, PX ? consolidate3(h, q.get('parentId'), q.get('year'), q.get('currency')) : consolidate(h, q.get('parentId'), q.get('year')));
  if (seg[0] === 'tax' && seg.length === 3 && method === 'POST') return R(200, taxCalc(seg[1] + '/' + seg[2], body));
  if (seg[0] === 'ownerships' && seg.length === 1 && method === 'GET')
    return R(200, live(h, 'ownership').sort((a, b) => a.data.ownedId < b.data.ownedId ? -1 : a.data.ownedId > b.data.ownedId ? 1 : a.data.from < b.data.from ? -1 : a.data.from > b.data.from ? 1 : a.order - b.order).map(e => pub(h, e)));
  if (seg[0] === 'structure' && seg.length === 1 && method === 'GET') { const D = q.get('asOf') ?? todayOf(h); if (!validDate(D)) throw V('asOf'); return R(200, structure(h, D)); }
  if (seg[0] === 'entities' && seg.length === 3 && seg[2] === 'networth' && method === 'GET') { const e = get(h, 'entity', seg[1]); const D = q.get('asOf') ?? todayOf(h); if (!validDate(D)) throw V('asOf'); return R(200, entNetworth(h, e.data.id, D)); }
  if (seg[0] === 'trades' && seg.length === 1 && method === 'GET') { const aid = q.get('accountId');
    return R(200, visEnts(h, 'trade').filter(e => !aid || e.data.accountId === aid).sort((a, b) => a.data.date < b.data.date ? -1 : a.data.date > b.data.date ? 1 : a.order - b.order).map(e => pub(h, e))); }
  if (seg[0] === 'accounts' && seg.length === 3 && seg[2] === 'holdings' && method === 'GET') {
    get(h, 'account', seg[1]); const asOf = q.get('asOf') ?? todayOf(h); if (!validDate(asOf)) throw V('asOf'); return R(200, holdings(h, seg[1], asOf)); }
  if (seg[0] === 'loans' && seg.length === 3 && seg[2] === 'schedule' && method === 'GET') return R(200, loanSchedule(get(h, 'loan', seg[1]).data));
  if (seg[0] === 'prices') {
    const P = (h.prices ??= new Map());
    if (seg.length === 1 && method === 'GET') { const sy = q.get('symbol'); return R(200, [...P.values()].filter(x => !sy || x.symbol === sy).sort((a, b) => a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : a.date < b.date ? -1 : 1)); }
    if (seg.length === 3 && (method === 'PUT' || method === 'DELETE')) {
      if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN'); const [, sym, date] = seg; if (!SYM_RE.test(sym) || !validDate(date)) throw V('price key');
      if (method === 'DELETE') { if (!P.has(`${sym}|${date}`)) throw NF('price'); if (inClosed(h, date)) throw PC(); P.delete(`${sym}|${date}`); return R(204, null); }
      if (!body || !isInt(body.price) || body.price <= 0) throw V('price'); if (inClosed(h, date)) throw PC();
      const x = { symbol: sym, date, price: body.price }; P.set(`${sym}|${date}`, x); return R(200, x);
    }
  }
  if (seg[0] === 'settle') {
    if (seg.length === 1 && method === 'GET') return R(200, settle(h));
    if (seg[1] === 'payments') {
      if (seg.length === 2 && method === 'GET') return R(200, live(h, 'settlement').sort((a, b) => a.data.date < b.data.date ? -1 : a.data.date > b.data.date ? 1 : a.order - b.order).map(e => pub(h, e)));
      writer(role);
      if (seg.length === 2 && method === 'POST') { const d = { ...(body || {}) }; delete d.createdBy; return R(201, pub(h, create(h, 'settlement', { ...d, createdBy: u.id }, d.id))); }
      if (seg.length === 3 && method === 'DELETE') { remove(h, get(h, 'settlement', seg[2])); return R(204, null); }
    }
  }
  if (seg[0] === 'webhooks') {
    owner(); if (LIMITS[effPlan(h)].assistantMessages === 0) throw new ApiErr(402, 'PLAN_REQUIRED', 'plan required');
    const view = (w: Json) => ({ id: w.id, url: w.url, events: w.events, active: w.active, createdAt: w.createdAt });
    const evs = (x: unknown) => { if (!Array.isArray(x) || !x.length || !x.every(e => e === '*' || HOOK_EVENTS.includes(e as string))) throw V('events'); return [...x] as string[]; };
    if (seg.length === 1 && method === 'POST') {
      if (!isStr(body?.url) || !/^https?:\/\/[^\s/]+/.test(body.url)) throw V('url'); const events = evs(body.events);
      if (h.hooks.length >= 5) throw new ApiErr(402, 'PLAN_LIMIT', 'plan limit', { limit: 'webhooks', max: 5 });
      const w = { id: randomUUID(), url: body.url, events, secret: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''), active: true, createdAt: new Date(now()).toISOString(), queue: [] as Json[], inflight: false };
      h.hooks.push(w); return R(201, { ...view(w), secret: w.secret });
    }
    if (seg.length === 1 && method === 'GET') return R(200, h.hooks.map(view));
    const w = h.hooks.find(x => x.id === seg[1]); if (!w) throw NF('webhook');
    if (seg.length === 2 && method === 'PATCH') { if (body?.events !== undefined) w.events = evs(body.events); if (body?.active !== undefined) { if (typeof body.active !== 'boolean') throw V('active'); w.active = body.active; } return R(200, view(w)); }
    if (seg.length === 2 && method === 'DELETE') { h.hooks = h.hooks.filter(x => x !== w); return R(204, null); }
    if (seg[2] === 'deliveries' && seg.length === 3 && method === 'GET') { const st = q.get('status'); return R(200, w.queue.filter((d: Json) => !st || d.status === st).map((d: Json) => ({ eventId: d.ev.id, type: d.ev.type, status: d.status, attempts: d.attempts, lastStatus: d.lastStatus, lastError: d.lastError }))); }
    if (seg[2] === 'deliveries' && seg[4] === 'retry' && method === 'POST') {
      const d = w.queue.find((x: Json) => x.ev.id === seg[3]); if (!d) throw NF('event'); if (d.status !== 'dead') throw C409('NOT_RETRYABLE');
      w.queue = w.queue.filter((x: Json) => x !== d); w.queue.push({ ...d, status: 'pending', attempts: 0, nextAt: 0 }); w.active = true; return R(200, { ok: true });
    }
  }
  if (seg[0] === 'accounts' && seg[2] === 'bank-link' && seg.length === 3) {
    const a = get(h, 'account', seg[1]); const L = h.bankLinks.get(a.data.id);
    if (method === 'GET') { if (!L) throw NF('link'); return R(200, { accountId: L.accountId, linkId: L.linkId, bankAccountId: L.bankAccountId, status: 'linked', lastSyncAt: L.lastSyncAt, cursorSet: !!L.cursor }); }
    writer(role);
    if (method === 'DELETE') { if (!L) throw NF('link'); h.bankLinks.delete(a.data.id); return R(204, null); }
    if (method === 'POST') {
      if (!isStr(body?.publicToken) || !isStr(body?.bankAccountId)) throw V('body');
      if (L || [...h.bankLinks.values()].some(x => x.bankAccountId === body.bankAccountId)) throw C409('ALREADY_LINKED');
      limitCheck(h, 'bankLinks', h.bankLinks.size + 1);
      const [st, ex] = await ol('POST', '/v1/links', { publicToken: body.publicToken }); if (st !== 200) throw new ApiErr(400, 'BANK_ERROR', JSON.stringify(ex));
      const ba = ex.accounts.find((x: Json) => x.id === body.bankAccountId); if (!ba) throw V('bankAccountId'); if (ba.currency !== a.data.currency) throw V('currency');
      const nl = { accountId: a.data.id, linkId: ex.linkId, bankAccountId: ba.id, cursor: null, lastSyncAt: null, seen: new Map<string, string>() }; h.bankLinks.set(a.data.id, nl);
      return R(200, { accountId: nl.accountId, linkId: nl.linkId, bankAccountId: nl.bankAccountId, status: 'linked' });
    }
  }
  if (seg[0] === 'bank' && seg[1] === 'sync' && method === 'POST') { writer(role); if (CTX.vis) throw new ApiErr(403, 'FORBIDDEN'); return R(200, await bankSync(h)); }
  if (seg[0] === 'transfer-ownership' && method === 'POST') {
    owner(); const x = h.members.find(y => y.userId === body?.userId); if (!x || x.userId === u.id) throw NF('member');
    const me = h.members.find(y => y.userId === u.id)!; const b1 = { ...me }, b2 = { ...x }; me.role = 'editor'; x.role = 'owner'; h.access?.delete(x.userId); h.access?.delete(u.id);
    h.members = [x, ...h.members.filter(y => y !== x)];
    memberChanged(h, u.id, b1, { ...me }); memberChanged(h, x.userId, b2, { ...x }); return R(200, hhView(h, 'editor'));
  }
  if (seg[0] === 'leave' && method === 'POST') { if (role === 'owner') throw C409('OWNER_MUST_TRANSFER'); removeMember(h, u.id); return R(204, null); }
  if (seg[0] === 'backup' && method === 'GET') { owner(); return R(200, backup(h)); }
  return null;
}

// ---- планировщик ----
function schedTick() {
  for (const h of hhs.values()) {
    planCheck(h);
    if (!h.autoRecurring) continue; const t = todayOf(h); if (h.lastAuto === t) continue;
    withCtx('system', 'scheduler', () => { try { runRecurring(h, t); } catch (e) { if (!(e instanceof ApiErr)) throw e; } }); h.lastAuto = t;
  }
}
setInterval(schedTick, 300);

// ---- платформа: идемпотентность, лимит частоты, ETag ----
let RESP_HEADERS: Record<string, string> = {}; let REQ_HEADERS: http.IncomingHttpHeaders = {};
const idemStore = new Map<string, Json>();
const rateWin = new Map<string, number[]>(); const loginFails = new Map<string, number[]>();
const RATE_LIMIT = Number(process.env.RATE_LIMIT || 600);
function userIdOf(authz: string | undefined): string | null { try { return auth(authz).id; } catch { return null; } }

// ======================= v3: подписки, ассистент, live =======================
const PAYBILL = process.env.PAYBILL_URL || '', PB_KEY = process.env.PAYBILL_KEY || '', WH_SECRET = process.env.PAYBILL_WEBHOOK_SECRET || '';
const LLM = process.env.LLM_BASE_URL || '', LLM_KEY = process.env.LLM_API_KEY || '', LLM_MODEL = process.env.LLM_MODEL || 'claude-test';
const LIMITS: Record<string, Record<string, number | null>> = {
  free: { members: 2, accounts: 5, recurring: 2, importRows: 500, assistantMessages: 0, rules: 3, bankLinks: 1 },
  plus: { members: 5, accounts: null, recurring: null, importRows: 10000, assistantMessages: 50, rules: null, bankLinks: null },
  family: { members: 10, accounts: null, recurring: null, importRows: 10000, assistantMessages: 500, rules: null, bankLinks: null },
};
interface Bill { customerId: string | null; sub: Json | null; seen: Set<string>; usage: Map<string, number> }
const bills = new Map<string, Bill>();
const bill = (h: HH): Bill => { if (!bills.has(h.id)) bills.set(h.id, { customerId: null, sub: null, seen: new Set(), usage: new Map() }); return bills.get(h.id)!; };
function effPlan(h: HH): string {
  const s = bill(h).sub; if (!s) return 'free';
  if (s.status === 'canceled') return 'free';
  if (s.cancelAtPeriodEnd && Date.parse(s.currentPeriodEnd) <= now()) return 'free';
  if (s.status === 'active') return s.plan;
  if (s.status === 'past_due') return s.pastDueSince && now() - Date.parse(s.pastDueSince) <= 7 * 86400e3 ? s.plan : 'free';
  return 'free';
}
function limitCheck(h: HH, name: string, want: number) {
  const max = LIMITS[effPlan(h)][name]; if (max === null) return;
  if (name === 'assistantMessages' && max === 0) throw new ApiErr(402, 'PLAN_REQUIRED', 'plan required');
  if (want > max) throw new ApiErr(402, 'PLAN_LIMIT', 'plan limit', { limit: name, max });
}
const month = () => new Date(now()).toISOString().slice(0, 7);
function billingView(h: HH) {
  const b = bill(h); const pl = effPlan(h); const L = LIMITS[pl];
  return { plan: pl, status: b.sub ? b.sub.status : 'none', currentPeriodEnd: b.sub?.currentPeriodEnd ?? null, cancelAtPeriodEnd: b.sub?.cancelAtPeriodEnd ?? false, subscriptionId: b.sub?.id ?? null,
    usage: { members: h.members.length, accounts: live(h, 'account').length, recurring: live(h, 'recurring').length, assistantMessages: b.usage.get(month()) || 0 },
    limits: { members: L.members, accounts: L.accounts, recurring: L.recurring, assistantMessages: L.assistantMessages, importRows: L.importRows } };
}
function applySub(h: HH, s: Json) { const b = bill(h); if (b.sub && b.sub.id === s.id && s.version <= b.sub.version) return false; const before = b.sub; b.sub = { ...s }; withCtx('system', 'billing', () => audit(h, 'subscription', h.id, before ? 'update' : 'create', before, b.sub)); planCheck(h); liveNotify(h, { type: 'billing' }); return true; }
async function pb(method: string, path: string, body: Json | undefined, idemKey?: string): Promise<Json> {
  let last: unknown = null;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(PAYBILL + path, { method, headers: { Authorization: `Bearer ${PB_KEY}`, 'Content-Type': 'application/json', ...(idemKey ? { 'Idempotency-Key': idemKey } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.status >= 500) { last = r.status; continue; }
      const j = await r.json(); if (!r.ok) throw new ApiErr(502, 'PAYBILL_ERROR', JSON.stringify(j)); return j;
    } catch (e) { if (e instanceof ApiErr) throw e; last = e; }
  }
  throw new ApiErr(502, 'PAYBILL_ERROR', String(last));
}
function webhook(raw: string, sigHeader: string | undefined): [number, Json] {
  const m = /^t=(\d+),v1=([0-9a-f]+)$/.exec(sigHeader || ''); const bad: [number, Json] = [400, { error: { code: 'BAD_SIGNATURE', message: 'bad signature' } }];
  if (!m) return bad;
  const t = Number(m[1]); if (Math.abs(now() / 1000 - t) > 300) return bad;
  const exp = createHmac('sha256', WH_SECRET).update(`${t}.${raw}`).digest('hex');
  if (exp.length !== m[2].length || !timingSafeEqual(Buffer.from(exp), Buffer.from(m[2]))) return bad;
  let ev: Json; try { ev = JSON.parse(raw); } catch { return bad; }
  const s = ev?.data?.subscription; const h = s ? hhs.get(s.reference) : undefined;
  if (!h || !['subscription.created', 'subscription.updated', 'subscription.deleted'].includes(ev.type)) return [200, { ok: true }];
  const b = bill(h); if (b.seen.has(ev.id)) return [200, { ok: true }]; b.seen.add(ev.id);
  applySub(h, s); return [200, { ok: true }];
}

// ---- live (WebSocket без зависимостей) ----
const lives = new Map<string, Set<{ sock: Socket; userId: string }>>();
const pendingNotify = new Map<string, NodeJS.Timeout>();
function wsFrame(text: string) { const p = Buffer.from(text); const hdr = p.length < 126 ? Buffer.from([0x81, p.length]) : Buffer.from([0x81, 126, p.length >> 8, p.length & 255]); return Buffer.concat([hdr, p]); }
function liveNotify(h: HH, msg: Json) {
  if (msg.type === 'billing') { for (const c of lives.get(h.id) || []) c.sock.write(wsFrame(JSON.stringify({ type: 'billing' }))); return; }
  if (pendingNotify.has(h.id)) return;
  pendingNotify.set(h.id, setTimeout(() => { pendingNotify.delete(h.id); for (const c of lives.get(h.id) || []) c.sock.write(wsFrame(JSON.stringify({ type: 'changes', cursor: h.seq }))); }, 50));
}
function liveKick(h: HH, userId: string) { for (const c of [...(lives.get(h.id) || [])]) if (c.userId === userId) { c.sock.write(Buffer.from([0x88, 2, 0x11, 0x34])); c.sock.end(); lives.get(h.id)!.delete(c); } }
function liveUpgrade(req: http.IncomingMessage, sock: Socket) {
  const url = new URL(req.url || '/', 'http://x'); const m = /^\/api\/households\/([^/]+)\/live$/.exec(url.pathname);
  const fail = (code: number) => { sock.end(`HTTP/1.1 ${code} ${code === 401 ? 'Unauthorized' : 'Not Found'}\r\nConnection: close\r\n\r\n`); };
  if (!m) return fail(404);
  let u: User; try { u = auth(`Bearer ${url.searchParams.get('token') || ''}`); } catch { return fail(401); }
  const h = hhs.get(m[1]); if (!h || !h.members.some(x => x.userId === u.id)) return fail(404);
  const acc = createHash('sha1').update(String(req.headers['sec-websocket-key']) + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  const c = { sock, userId: u.id }; if (!lives.has(h.id)) lives.set(h.id, new Set()); lives.get(h.id)!.add(c);
  sock.on('data', (d: Buffer) => { if ((d[0] & 0x0f) === 0x8) { sock.end(); lives.get(h.id)?.delete(c); } });
  sock.on('close', () => lives.get(h.id)?.delete(c)); sock.on('error', () => lives.get(h.id)?.delete(c));
}

// ---- ассистент ----
const TOOLS = [
  { name: 'list_accounts', description: 'List accounts with balances', input_schema: { type: 'object', properties: {} } },
  { name: 'get_balance', description: 'Balance of an account', input_schema: { type: 'object', properties: { accountId: { type: 'string' }, asOf: { type: 'string' } }, required: ['accountId'] } },
  { name: 'search_transactions', description: 'Search transactions', input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, accountId: { type: 'string' }, categoryId: { type: 'string' }, text: { type: 'string' }, limit: { type: 'integer' } } } },
  { name: 'cashflow_report', description: 'Monthly cashflow', input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] } },
  { name: 'budget_status', description: 'Budgets of a month', input_schema: { type: 'object', properties: { month: { type: 'string' } }, required: ['month'] } },
  { name: 'create_transaction', description: 'Propose a new transaction (needs user confirmation)', input_schema: { type: 'object', properties: { type: { type: 'string' }, accountId: { type: 'string' }, amount: { type: 'integer' }, date: { type: 'string' } }, required: ['type', 'accountId', 'amount', 'date'] } },
];
interface Conv { id: string; hid: string; userId: string; createdAt: string; msgs: Json[]; llm: Json[]; busy: boolean; actions: Map<string, Json>; outcomes: string[] }
const convs = new Map<string, Conv>();
function runTool(h: HH, role: string, conv: Conv, name: string, input: Json): [Json, boolean] {
  const E = (code: string): [Json, boolean] => [{ error: { code } }, true]; CTX.vis = visOf(h, conv.userId);
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return E('VALIDATION');
    if (name === 'list_accounts') return [visEnts(h, 'account').map(e => ({ id: e.data.id, name: e.data.name, currency: e.data.currency, balance: balance(h, e.data.id) })), false];
    if (name === 'get_balance') { if (!isStr(input.accountId)) return E('VALIDATION'); if (input.asOf !== undefined && !validDate(input.asOf)) return E('VALIDATION'); const a = get(h, 'account', input.accountId); return [{ accountId: a.data.id, currency: a.data.currency, balance: balance(h, a.data.id, input.asOf) }, false]; }
    if (name === 'search_transactions') {
      const q = new URLSearchParams(); for (const k of ['from', 'to', 'accountId', 'categoryId']) if (input[k] !== undefined) { if (!isStr(input[k])) return E('VALIDATION'); q.set(k, input[k]); }
      const lim = input.limit ?? 20; if (!isInt(lim) || lim < 1 || lim > 50) return E('VALIDATION');
      if (input.text !== undefined && !isStr(input.text)) return E('VALIDATION');
      const t = (input.text ?? '').toLowerCase();
      return [txList(h, q).filter((x: Json) => !t || x.payee.toLowerCase().includes(t) || x.note.toLowerCase().includes(t)).slice(0, lim), false];
    }
    if (name === 'cashflow_report') return [cashflow(h, monthRange(new URLSearchParams({ from: String(input.from), to: String(input.to) }))), false];
    if (name === 'budget_status') { if (!validMonth(input.month)) return E('VALIDATION'); return [live(h, 'budget').filter(e => e.data.month === input.month).sort((a, b) => { const na = h.ents.get(a.data.categoryId)!.data.name.toLowerCase(), nb = h.ents.get(b.data.categoryId)!.data.name.toLowerCase(); return na < nb ? -1 : na > nb ? 1 : a.data.categoryId < b.data.categoryId ? -1 : 1; }).map(e => budgetStatus(h, input.month, e.data.categoryId)), false]; }
    if (name === 'create_transaction') {
      if (role === 'viewer') return E('FORBIDDEN');
      validateTx(h, input, true);
      const id = randomUUID(); conv.actions.set(id, { id, status: 'pending', input }); return [{ status: 'pending_confirmation', actionId: id }, false];
    }
    return E('VALIDATION');
  } catch (e) { if (e instanceof ApiErr) return E(e.code); throw e; }
}
async function callLlm(body: Json): Promise<Json> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(LLM + '/v1/messages', { method: 'POST', headers: { 'x-api-key': LLM_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (r.ok) return await r.json();
      if (r.status !== 429 && r.status < 500) break;
    } catch { /* сеть */ }
    if (i < 2) await new Promise(r => setTimeout(r, 300 * (i + 1)));
  }
  throw new ApiErr(503, 'ASSISTANT_UNAVAILABLE', 'llm unavailable');
}
async function assistantTurn(h: HH, role: string, conv: Conv, text: string, emit: (ev: string, data: Json) => void): Promise<Json> {
  const userBlocks: Json[] = conv.outcomes.map(o => ({ type: 'text', text: o })); userBlocks.push({ type: 'text', text });
  const llmMsgs = [...conv.llm, { role: 'user', content: userBlocks }];
  const system = `You are a family budget assistant. Base currency: ${h.baseCurrency}. Today: ${todayOf(h)}. User role: ${role}.`;
  const toolCalls: Json[] = []; let finalText = ''; let stop = 'end_turn'; let pending: Json = null;
  for (let iter = 0; iter < 8; iter++) {
    const resp = await callLlm({ model: LLM_MODEL, max_tokens: 1024, system, tools: TOOLS, messages: llmMsgs });
    llmMsgs.push({ role: 'assistant', content: resp.content });
    const uses = resp.content.filter((b: Json) => b.type === 'tool_use');
    finalText = resp.content.filter((b: Json) => b.type === 'text').map((b: Json) => b.text).join('');
    if (!uses.length) break;
    if (iter === 7) { stop = 'tool_limit'; break; }
    const results: Json[] = [];
    for (const u of uses) {
      const [res, isErr] = runTool(h, role, conv, u.name, u.input);
      toolCalls.push({ name: u.name, input: u.input, isError: isErr }); emit('tool', { name: u.name, input: u.input, isError: isErr });
      if (!isErr && res?.status === 'pending_confirmation') pending = { id: res.actionId, status: 'pending', input: u.input };
      results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(res), is_error: isErr });
    }
    llmMsgs.push({ role: 'user', content: results });
  }
  conv.llm = llmMsgs; conv.outcomes = [];
  const nowIso = new Date(now()).toISOString();
  conv.msgs.push({ id: randomUUID(), role: 'user', text, toolCalls: [], pendingAction: null, stopReason: null, createdAt: nowIso });
  const msg = { id: randomUUID(), role: 'assistant', text: finalText, toolCalls, pendingAction: pending, stopReason: stop, createdAt: nowIso };
  conv.msgs.push(msg); return msg;
}
/** Обработчик v3-путей. Возвращает true, если ответ отправлен. */
async function ext(req: http.IncomingMessage, res: http.ServerResponse, raw: string, url: URL): Promise<boolean> {
  const p = url.pathname; const method = req.method || 'GET';
  const json = (s: number, b: Json) => { res.writeHead(s, { ...CORS, 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); return true; };
  const errOut = (e: unknown) => { if (e instanceof ApiErr) return json(e.status, { error: { code: e.code, message: e.message, ...e.extra } }); console.error(e); return json(500, { error: { code: 'INTERNAL', message: String(e) } }); };
  if (p === '/api/billing/webhook' && method === 'POST') { const [s, b] = webhook(raw, req.headers['paybill-signature'] as string | undefined); return json(s, b); }
  const m = /^\/api\/households\/([^/]+)\/(billing|assistant)(\/.*)?$/.exec(p); if (!m) return false;
  try {
    let body: Json = undefined; if (raw) { try { body = JSON.parse(raw); } catch { throw V('bad json'); } }
    const u = auth(req.headers.authorization); const h = hhs.get(m[1]); const role = member(h, u); const hh = h!; const rest = m[3] || '';
    if (m[2] === 'billing') {
      if (rest === '' && method === 'GET') {
        if (url.searchParams.get('refresh') === 'true' && bill(hh).sub) applySub(hh, await pb('GET', `/v1/subscriptions/${bill(hh).sub!.id}`, undefined));
        return json(200, billingView(hh));
      }
      if (role !== 'owner') throw new ApiErr(403, 'FORBIDDEN');
      if (rest === '/checkout' && method === 'POST') {
        if (!['plus', 'family'].includes(body?.plan) || !isStr(body.successUrl) || !isStr(body.cancelUrl)) throw V('checkout');
        const b = bill(hh);
        if (!b.customerId) b.customerId = (await pb('POST', '/v1/customers', { email: u.email, reference: hh.id }, `customer-${hh.id}`)).id;
        const ck = await pb('POST', '/v1/checkout', { customer: b.customerId, plan: body.plan, successUrl: body.successUrl, cancelUrl: body.cancelUrl, reference: hh.id }, randomUUID());
        return json(200, { url: ck.url });
      }
      if (rest === '/cancel' && method === 'POST') {
        const b = bill(hh); if (!b.sub) throw NF('subscription'); if (typeof body?.atPeriodEnd !== 'boolean') throw V('atPeriodEnd');
        applySub(hh, await pb('POST', `/v1/subscriptions/${b.sub.id}/cancel`, { atPeriodEnd: body.atPeriodEnd }, randomUUID()));
        return json(200, billingView(hh));
      }
      throw NF('route');
    }
    // ассистент
    if (rest === '/conversations' && method === 'POST') { const c: Conv = { id: randomUUID(), hid: hh.id, userId: u.id, createdAt: new Date(now()).toISOString(), msgs: [], llm: [], busy: false, actions: new Map(), outcomes: [] }; convs.set(c.id, c); return json(201, { id: c.id, createdAt: c.createdAt }); }
    if (rest === '/conversations' && method === 'GET') return json(200, [...convs.values()].filter(c => c.hid === hh.id && c.userId === u.id).reverse().map(c => ({ id: c.id, createdAt: c.createdAt })));
    const cm = /^\/conversations\/([^/]+)(\/messages|\/actions\/([^/]+)\/(confirm|reject))?$/.exec(rest); if (!cm) throw NF('route');
    const conv = convs.get(cm[1]); if (!conv || conv.hid !== hh.id || conv.userId !== u.id) throw NF('conversation');
    const view = (msg: Json) => ({ ...msg, pendingAction: msg.pendingAction ? { ...conv.actions.get(msg.pendingAction.id) } : null });
    if (!cm[2] && method === 'GET') return json(200, { id: conv.id, messages: conv.msgs.map(view) });
    if (cm[2] === '/messages' && method === 'POST') {
      if (!isStr(body?.text) || body.text.length < 1 || body.text.length > 4000) throw V('text');
      limitCheck(hh, 'assistantMessages', (bill(hh).usage.get(month()) || 0) + 1);
      if (conv.busy) throw C409('BUSY');
      const sse = String(req.headers.accept || '').includes('text/event-stream');
      conv.busy = true;
      if (sse) {
        res.writeHead(200, { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
        const emit = (ev: string, d: Json) => res.write(`event: ${ev}\ndata: ${JSON.stringify(d)}\n\n`);
        try { const msg = await assistantTurn(hh, role, conv, body.text, emit); bill(hh).usage.set(month(), (bill(hh).usage.get(month()) || 0) + 1);
          for (let i = 0; i < msg.text.length; i += 20) emit('delta', { text: msg.text.slice(i, i + 20) }); emit('done', { message: view(msg) }); }
        catch (e) { emit('error', { code: e instanceof ApiErr ? e.code : 'INTERNAL' }); }
        finally { conv.busy = false; res.end(); }
        return true;
      }
      try { const msg = await assistantTurn(hh, role, conv, body.text, () => {}); bill(hh).usage.set(month(), (bill(hh).usage.get(month()) || 0) + 1); return json(200, { message: view(msg) }); }
      finally { conv.busy = false; }
    }
    if (cm[4] && method === 'POST') {
      const a = conv.actions.get(cm[3]); if (!a) throw NF('action'); if (a.status !== 'pending') throw C409('ALREADY_RESOLVED');
      if (cm[4] === 'reject') { a.status = 'rejected'; conv.outcomes.push(`Action ${a.id}: rejected`); return json(200, { status: 'rejected' }); }
      try {
        if (role === 'viewer') throw new ApiErr(403, 'FORBIDDEN');
        CTX.source = 'assistant'; const ai = { ...a.input }; for (const k of Object.keys(ai)) if (k.startsWith('__')) delete ai[k]; const t = pub(hh, create(hh, 'transaction', ai)); a.status = 'done'; conv.outcomes.push(`Action ${a.id}: done`); return json(200, { status: 'done', result: t });
      } catch (e) { if (e instanceof ApiErr) { a.status = 'failed'; conv.outcomes.push(`Action ${a.id}: failed ${e.code}`); } throw e; }
    }
    throw NF('route');
  } catch (e) { return errOut(e); }
}
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key, If-Match, If-None-Match', 'Access-Control-Expose-Headers': 'ETag, X-Next-Cursor, Retry-After, Idempotent-Replayed' };
const ETAG_RE = /^\/api\/households\/[^/]+\/(accounts|categories|transactions)(\/[^/]+)?$/;
async function handle(req: http.IncomingMessage, res: http.ServerResponse, raw: string) {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  const url = new URL(req.url || '/', 'http://x'); const method = req.method || 'GET'; const path = url.pathname;
  const send = (st: number, b: Json, hd: Record<string, string> = {}) => { if (b && b.__text !== undefined) { res.writeHead(st, { ...CORS, ...hd, ...b.__headers }); res.end(b.__text); return; } if (st === 204 || st === 304) { res.writeHead(st, { ...CORS, ...hd }); res.end(); } else { res.writeHead(st, { ...CORS, 'Content-Type': 'application/json', ...hd }); res.end(JSON.stringify(b)); } };
  const errB = (e: ApiErr) => ({ error: { code: e.code, message: e.message, ...e.extra } });
  // тестовые часы
  if (path === '/api/__test/clock') {
    if (process.env.TEST_CLOCK !== '1') return send(404, { error: { code: 'NOT_FOUND', message: 'no' } });
    if (method === 'PUT') { let b: Json; try { b = JSON.parse(raw); } catch { b = null; } const t = Date.parse(b?.now); if (!isStr(b?.now) || !Number.isFinite(t)) return send(400, errB(V('now'))); clockOffset = t - Date.now(); schedTick(); return send(200, { now: new Date(now()).toISOString() }); }
    if (method === 'DELETE') { clockOffset = 0; return send(204, null); }
  }
  const uid = path.startsWith('/api/') && !path.startsWith('/api/auth/') && path !== '/api/health' && path !== '/api/billing/webhook' ? userIdOf(req.headers.authorization) : null;
  // лимит частоты
  if (uid) {
    const w = (rateWin.get(uid) || []).filter(t => t > now() - 10000); rateWin.set(uid, w);
    if (w.length >= RATE_LIMIT) { const ra = Math.max(1, Math.ceil((w[0] + 10000 - now()) / 1000)); return send(429, { error: { code: 'RATE_LIMITED', message: 'slow down', retryAfter: ra } }, { 'Retry-After': String(ra) }); }
    w.push(now());
  }
  // идемпотентность
  if (process.env.PHASE === '4' && req.method === 'POST' && req.url === '/api/__test/phase5') { P5 = true; return send(200, { phase: 5 }); }   // только эталон: имитация миграции 4 → 5 в одном процессе
  const ik = req.headers['idempotency-key'] as string | undefined;
  let idemKey: string | null = null;
  if (ik !== undefined && uid && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && path !== '/api/billing/webhook') {
    if (!/^[\x21-\x7e]{1,128}$/.test(ik)) return send(400, errB(V('Idempotency-Key')));
    let bc: string; try { bc = raw ? canon(JSON.parse(raw)) : ''; } catch { bc = raw; }
    idemKey = `${uid}|${ik}`; const ex = idemStore.get(idemKey);
    if (ex && ex.at > now() - 86400e3) {
      if (ex.method !== method || ex.path !== path || ex.body !== bc) return send(422, { error: { code: 'IDEMPOTENCY_MISMATCH', message: 'mismatch' } });
      if (ex.inProgress) return send(409, { error: { code: 'IDEMPOTENCY_IN_PROGRESS', message: 'in progress' } });
      return send(ex.status, ex.out, { ...ex.headers, 'Idempotent-Replayed': 'true' });
    }
    idemStore.set(idemKey, { method, path, body: bc, inProgress: true, at: now() });
  }
  RESP_HEADERS = {}; REQ_HEADERS = req.headers; CTX.actor = uid || 'system'; CTX.source = 'rest';
  // ext (биллинг/ассистент) пишет ответ сам — перехватываем для идемпотентности
  if (idemKey) { const k = idemKey; const ow = res.writeHead.bind(res); let st = 200, hd: Json = {};
    (res as Json).writeHead = (a: number, b?: Json) => { st = a; hd = b || {}; return ow(a, b); };
    const oe = res.end.bind(res); (res as Json).end = (chunk?: Json) => { if (st < 500) { let o: Json = null; try { o = chunk ? JSON.parse(String(chunk)) : null; } catch { o = null; } const hh2 = { ...hd }; delete hh2['Content-Type']; for (const c of Object.keys(CORS)) delete hh2[c]; idemStore.set(k, { ...idemStore.get(k), inProgress: false, status: st, out: o, headers: hh2 }); } else idemStore.delete(k); return oe(chunk); }; }
  if (await ext(req, res, raw, url)) return;
  let status = 200, out: Json = null;
  try {
    let body: Json = undefined; if (raw) { try { body = JSON.parse(raw); } catch { throw V('bad json'); } }
    [status, out] = await route(method, path, url.searchParams, body, req.headers.authorization);
  } catch (e) {
    if (e instanceof ApiErr) { status = e.status; out = errB(e); if (e.code === 'RATE_LIMITED') RESP_HEADERS['Retry-After'] = String(e.extra.retryAfter); }
    else { status = 500; out = { error: { code: 'INTERNAL', message: String(e) } }; console.error(e); }
  }
  const hd: Record<string, string> = { ...RESP_HEADERS };
  if (method === 'GET' && status === 200 && ETAG_RE.test(path)) { const et = etagOf(out); hd.ETag = et; if (req.headers['if-none-match'] === et) return send(304, null, hd); }
  send(status, out, hd);
}
http.createServer((req, res) => {
  let raw = ''; req.on('data', c => (raw += c)); req.on('end', () => { void handle(req, res, raw); });
}).on('upgrade', (req, sock) => liveUpgrade(req, sock as Socket)).listen(Number(process.env.PORT || 8080), '127.0.0.1', () => console.log('ref listening', process.env.PORT || 8080));

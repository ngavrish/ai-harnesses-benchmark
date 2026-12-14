/**
 * Permissions matrix over every household endpoint × role (owner / editor / viewer / non-member / no token).
 * Expectations come from the docs (SERVER, BILLING, ASSISTANT, PLATFORM, AUDIT, RULES, BANKFEED, SHARED, WEBHOOKS,
 * ACCOUNT, PERIODS, QUERY, INVEST, LOANS, ACCESS, ENTITIES, ASSETS, PERFORMANCE, PAYABLES, FORECAST, TAX, ACCOUNTING,
 * DOCUMENTS, CALENDAR, LEGAL):
 *   - no token → 401 on every authenticated path; non-member → 404 on any `H/...`;
 *   - viewer is read-only (writes → 403) except where any member is allowed (assistant, legal, tax, reports/query,
 *     rules/apply dryRun, leave, sync — per-op FORBIDDEN);
 *   - owner-only: members, PATCH H, period, audit(+verify), snapshot, backup, webhooks, billing checkout/cancel,
 *     approval-policy, books settings, close-year, reconcile DELETE, transfer-ownership, access PUT.
 * Cells: 'ok' = 2xx, 'pass' = got past auth/role (status ∉ {401,403,404}), or an exact HTTP status.
 */
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from '../helpers.js';
import { setFamilyPlan } from './_plan.js';

type Cell = 'ok' | 'pass' | number | 'skip';
type Role = 'o' | 'e' | 'v';
interface Row {
  m: string;
  /** route pattern as registered (used for the coverage check) */
  route: string;
  /** concrete path with {fixture} placeholders, relative to H */
  p: string;
  body?: ((f: Fx, role: Role) => unknown) | object | string;
  /** per-request fresh fixture overrides (for destructive requests) */
  fresh?: (role: Role) => Promise<Record<string, string>>;
  exp: Record<Role, Cell>;
}
type Fx = Record<string, string>;

const ALL_OK = { o: 'ok', e: 'ok', v: 'ok' } as const;
const EDIT = { o: 'ok', e: 'ok', v: 403 } as const;
const OWNER = { o: 'ok', e: 403, v: 403 } as const;

let ts: TestServer;
const tok: Record<Role | 'x', string> = { o: '', e: '', v: '', x: '' };
const uid: Record<Role | 'x', string> = { o: '', e: '', v: '', x: '' };
let H = '';
const f: Fx = {};
const api = (m: string, p: string, b: unknown, t?: string, hd?: Record<string, string>) => ts.api(m, p, b, t, hd);
const O = async (m: string, p: string, b?: unknown) => {
  const r = await api(m, H + p, b, tok.o);
  if (r.status >= 300) throw new Error(`fixture ${m} ${p} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};
let n = 0;
const uniq = (s: string) => `${s}${++n}`;
const b64 = (s: string) => Buffer.from(s).toString('base64');
const txBody = () => ({ type: 'expense', date: '2026-05-10', accountId: f.A, amount: 500, splits: [{ categoryId: f.CAT, amount: 500 }], payee: 'Shop' });
let slot = 0;
/** distinct future weekday slot for paris-1 (10:00Z = 12:00 Paris) */
const nextSlot = () => {
  const days = ['2026-06-08', '2026-06-09', '2026-06-10', '2026-06-11', '2026-06-12', '2026-06-15', '2026-06-16', '2026-06-17'];
  const i = slot++;
  return `${days[Math.floor(i / 6) % days.length]}T${String(8 + (i % 6)).padStart(2, '0')}:00:00Z`;
};

const freshAcc = async () => ({ ACC: (await O('POST', '/accounts', { name: uniq('Tmp'), currency: 'USD' })).id });
const freshCat = async () => ({ CATX: (await O('POST', '/categories', { name: uniq('TmpC'), kind: 'expense' })).id });
const freshTx = async () => ({ TX: (await O('POST', '/transactions', txBody())).id });

const rows: Row[] = [
  // ---- SERVER core
  { m: 'GET', route: '', p: '', exp: ALL_OK },
  { m: 'PATCH', route: '', p: '', body: { name: 'Home' }, exp: OWNER },
  { m: 'GET', route: '/members', p: '/members', exp: ALL_OK },
  { m: 'POST', route: '/members', p: '/members', body: { email: 'nobody-here@example.com', role: 'viewer' }, exp: { o: 404, e: 403, v: 403 } },
  { m: 'PATCH', route: '/members/:userId', p: '/members/{EUID}', body: { role: 'editor' }, exp: OWNER },
  { m: 'DELETE', route: '/members/:userId', p: '/members/{OUID}', exp: { o: 400, e: 403, v: 403 } },
  { m: 'PUT', route: '/rates/:currency/:date', p: '/rates/EUR/2026-05-02', body: { rate: '1.100000' }, exp: EDIT },
  { m: 'GET', route: '/rates', p: '/rates', exp: ALL_OK },
  {
    m: 'DELETE', route: '/rates/:currency/:date', p: '/rates/GBP/{RD}', exp: EDIT,
    fresh: async () => {
      const d = `2026-04-${String(10 + (n++ % 18)).padStart(2, '0')}`;
      await O('PUT', `/rates/GBP/${d}`, { rate: '1.300000' });
      return { RD: d };
    },
  },
  { m: 'GET', route: '/accounts', p: '/accounts', exp: ALL_OK },
  { m: 'POST', route: '/accounts', p: '/accounts', body: () => ({ name: uniq('New'), currency: 'USD' }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/accounts/:id', p: '/accounts/{A}', exp: ALL_OK },
  { m: 'PATCH', route: '/accounts/:id', p: '/accounts/{A}', body: { name: 'Main' }, exp: EDIT },
  { m: 'DELETE', route: '/accounts/:id', p: '/accounts/{ACC}', fresh: freshAcc, exp: { o: 204, e: 204, v: 403 } },
  { m: 'GET', route: '/accounts/:id/balance', p: '/accounts/{A}/balance?asOf=2026-05-31', exp: ALL_OK },
  { m: 'GET', route: '/categories', p: '/categories', exp: ALL_OK },
  { m: 'POST', route: '/categories', p: '/categories', body: () => ({ name: uniq('Cat'), kind: 'expense' }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/categories/:id', p: '/categories/{CAT}', exp: ALL_OK },
  { m: 'PATCH', route: '/categories/:id', p: '/categories/{CAT}', body: { name: 'Food' }, exp: EDIT },
  { m: 'DELETE', route: '/categories/:id', p: '/categories/{CATX}', fresh: freshCat, exp: { o: 204, e: 204, v: 403 } },
  { m: 'GET', route: '/transactions', p: '/transactions', exp: ALL_OK },
  { m: 'POST', route: '/transactions', p: '/transactions', body: txBody, exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/transactions/:id', p: '/transactions/{T}', exp: ALL_OK },
  { m: 'PATCH', route: '/transactions/:id', p: '/transactions/{T}', body: { note: 'x' }, exp: EDIT },
  { m: 'DELETE', route: '/transactions/:id', p: '/transactions/{TX}', fresh: freshTx, exp: { o: 204, e: 204, v: 403 } },
  { m: 'GET', route: '/recurring', p: '/recurring', exp: ALL_OK },
  {
    m: 'POST', route: '/recurring', p: '/recurring',
    body: () => ({ template: { type: 'expense', accountId: f.A, amount: 100, splits: [{ categoryId: f.CAT, amount: 100 }], payee: 'Gym' }, startDate: '2027-01-01', frequency: 'monthly' }),
    exp: { o: 201, e: 201, v: 403 },
  },
  { m: 'GET', route: '/recurring/:id', p: '/recurring/{R}', exp: ALL_OK },
  { m: 'PATCH', route: '/recurring/:id', p: '/recurring/{R}', body: { interval: 1 }, exp: EDIT },
  {
    m: 'DELETE', route: '/recurring/:id', p: '/recurring/{RX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({
      RX: (await O('POST', '/recurring', { template: { type: 'expense', accountId: f.A, amount: 100, splits: [{ categoryId: f.CAT, amount: 100 }], payee: 'G' }, startDate: '2027-01-01', frequency: 'monthly' })).id,
    }),
  },
  { m: 'POST', route: '/recurring/run', p: '/recurring/run', body: { until: '2026-05-31' }, exp: EDIT },
  { m: 'PUT', route: '/budgets/:month/:categoryId', p: '/budgets/2026-05/{CAT}', body: { limit: 10000, rollover: true }, exp: EDIT },
  {
    m: 'DELETE', route: '/budgets/:month/:categoryId', p: '/budgets/2026-04/{CATX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => {
      const { CATX } = await freshCat();
      await O('PUT', `/budgets/2026-04/${CATX}`, { limit: 100, rollover: false });
      return { CATX };
    },
  },
  { m: 'GET', route: '/budgets', p: '/budgets?month=2026-05', exp: ALL_OK },
  { m: 'GET', route: '/reports/cashflow', p: '/reports/cashflow?from=2026-01&to=2026-06', exp: ALL_OK },
  { m: 'GET', route: '/reports/networth', p: '/reports/networth?from=2026-01&to=2026-04', exp: ALL_OK },
  { m: 'GET', route: '/reports/categories', p: '/reports/categories?month=2026-05', exp: ALL_OK },
  {
    m: 'POST', route: '/accounts/:id/import', p: '/accounts/{A}/import',
    body: () => ({ csv: 'date,amount,payee,note\n2026-05-03,-1.00,imp,\n', incomeCategoryId: f.INC, expenseCategoryId: f.CAT }), exp: EDIT,
  },
  { m: 'GET', route: '/changes', p: '/changes?since=0', exp: ALL_OK },
  // sync: viewer gets 200 with every op rejected FORBIDDEN (checked separately)
  { m: 'POST', route: '/sync', p: '/sync', body: () => ({ clientId: uniq('c'), ops: [] }), exp: ALL_OK },
  // ---- AUDIT
  { m: 'GET', route: '/audit', p: '/audit', exp: OWNER },
  { m: 'GET', route: '/audit/verify', p: '/audit/verify', exp: OWNER },
  { m: 'GET', route: '/snapshot', p: '/snapshot?seq=1', exp: OWNER },
  { m: 'POST', route: '/undo', p: '/undo', body: { seq: 999999 }, exp: { o: 400, e: 400, v: 403 } },
  // ---- ACCESS / PERIODS
  { m: 'PUT', route: '/members/:userId/access', p: '/members/{EUID}/access', body: { accounts: 'all' }, exp: OWNER },
  { m: 'PUT', route: '/period', p: '/period', body: { closedThrough: null }, exp: OWNER },
  { m: 'POST', route: '/accounts/:id/reconcile', p: '/accounts/{A}/reconcile', body: { date: '2026-01-01', balance: -1 }, exp: { o: 422, e: 422, v: 403 } },
  { m: 'DELETE', route: '/accounts/:id/reconcile', p: '/accounts/{A}/reconcile', exp: OWNER },
  // ---- SHARED
  { m: 'GET', route: '/settle', p: '/settle', exp: ALL_OK },
  { m: 'GET', route: '/settle/payments', p: '/settle/payments', exp: ALL_OK },
  { m: 'POST', route: '/settle/payments', p: '/settle/payments', body: () => ({ from: uid.o, to: uid.e, amount: 100, date: '2026-05-01' }), exp: { o: 201, e: 201, v: 403 } },
  {
    m: 'DELETE', route: '/settle/payments/:id', p: '/settle/payments/{SPX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ SPX: (await O('POST', '/settle/payments', { from: uid.o, to: uid.e, amount: 100, date: '2026-05-01' })).id }),
  },
  // ---- ACCOUNT
  { m: 'POST', route: '/transfer-ownership', p: '/transfer-ownership', body: {}, exp: { o: 400, e: 403, v: 403 } },
  // leave: owner → 409 OWNER_MUST_TRANSFER; editor/viewer leaving is tested with a disposable member below
  { m: 'POST', route: '/leave', p: '/leave', exp: { o: 409, e: 'skip', v: 'skip' } },
  { m: 'GET', route: '/backup', p: '/backup', exp: OWNER },
  // ---- RULES
  { m: 'GET', route: '/rules', p: '/rules', exp: ALL_OK },
  { m: 'POST', route: '/rules/apply', p: '/rules/apply', body: { from: '2026-01-01', to: '2026-12-31' }, exp: ALL_OK },
  {
    m: 'POST', route: '/rules', p: '/rules',
    body: () => ({ name: uniq('R'), priority: 5, conditions: [{ field: 'payee', op: 'eq', value: 'zzz' }], actions: [{ type: 'addTag', tag: 'x' }] }),
    exp: { o: 201, e: 201, v: 403 },
  },
  { m: 'GET', route: '/rules/:id', p: '/rules/{RULE}', exp: ALL_OK },
  { m: 'PATCH', route: '/rules/:id', p: '/rules/{RULE}', body: { priority: 7 }, exp: EDIT },
  {
    m: 'DELETE', route: '/rules/:id', p: '/rules/{RULEX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ RULEX: (await O('POST', '/rules', { name: uniq('R'), priority: 1, conditions: [{ field: 'payee', op: 'eq', value: 'q' }], actions: [{ type: 'addTag', tag: 'y' }] })).id }),
  },
  { m: 'GET', route: '/tags', p: '/tags', exp: ALL_OK },
  { m: 'GET', route: '/search', p: '/search?q=shop', exp: ALL_OK },
  // ---- QUERY (any member)
  { m: 'POST', route: '/reports/query', p: '/reports/query', body: { from: '2026-01-01', to: '2026-12-31', measures: ['sum'] }, exp: ALL_OK },
  // ---- BANKFEED (OpenLedger unreachable → BANK_ERROR for editors)
  { m: 'POST', route: '/accounts/:id/bank-link', p: '/accounts/{A}/bank-link', body: { publicToken: 'pt', bankAccountId: 'b1' }, exp: { o: 'pass', e: 'pass', v: 403 } },
  { m: 'GET', route: '/accounts/:id/bank-link', p: '/accounts/{A}/bank-link', exp: { o: 404, e: 404, v: 404 } },
  { m: 'DELETE', route: '/accounts/:id/bank-link', p: '/accounts/{A}/bank-link', exp: { o: 404, e: 404, v: 403 } },
  { m: 'POST', route: '/bank/sync', p: '/bank/sync', exp: EDIT },
  // ---- INVEST
  { m: 'GET', route: '/trades', p: '/trades', exp: ALL_OK },
  { m: 'POST', route: '/trades', p: '/trades', body: () => ({ accountId: f.A, date: '2026-05-05', symbol: 'AAPL', side: 'buy', quantity: '1', price: 100 }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/trades/:id', p: '/trades/{TR}', exp: ALL_OK },
  { m: 'PATCH', route: '/trades/:id', p: '/trades/{TR}', body: { fee: 1 }, exp: { o: 400, e: 400, v: 403 } },
  {
    m: 'DELETE', route: '/trades/:id', p: '/trades/{TRX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ TRX: (await O('POST', '/trades', { accountId: f.A, date: '2026-05-20', symbol: 'MSFT', side: 'buy', quantity: '1', price: 10 })).id }),
  },
  { m: 'PUT', route: '/prices/:symbol/:date', p: '/prices/AAPL/2026-05-02', body: { price: 120 }, exp: EDIT },
  {
    m: 'DELETE', route: '/prices/:symbol/:date', p: '/prices/ZZZ/{PD}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => {
      const d = `2026-03-${String(10 + (n++ % 18)).padStart(2, '0')}`;
      await O('PUT', `/prices/ZZZ/${d}`, { price: 5 });
      return { PD: d };
    },
  },
  { m: 'GET', route: '/prices', p: '/prices?symbol=AAPL', exp: ALL_OK },
  { m: 'GET', route: '/accounts/:id/holdings', p: '/accounts/{A}/holdings?asOf=2026-05-31', exp: ALL_OK },
  // ---- LOANS
  { m: 'GET', route: '/loans', p: '/loans', exp: ALL_OK },
  { m: 'POST', route: '/loans', p: '/loans', body: () => ({ name: uniq('L'), principal: 100000, annualRate: '5', termMonths: 12, firstPaymentDate: '2026-07-01' }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/loans/:id', p: '/loans/{LOAN}', exp: ALL_OK },
  { m: 'PATCH', route: '/loans/:id', p: '/loans/{LOAN}', body: { termMonths: 24 }, exp: EDIT },
  {
    m: 'DELETE', route: '/loans/:id', p: '/loans/{LX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ LX: (await O('POST', '/loans', { name: uniq('L'), principal: 1000, annualRate: '1', termMonths: 2, firstPaymentDate: '2026-07-01' })).id }),
  },
  { m: 'GET', route: '/loans/:id/schedule', p: '/loans/{LOAN}/schedule', exp: ALL_OK },
  // ---- ENTITIES
  { m: 'GET', route: '/entities', p: '/entities', exp: ALL_OK },
  { m: 'POST', route: '/entities', p: '/entities', body: () => ({ name: uniq('E'), type: 'trust', taxId: null }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/entities/:id', p: '/entities/{CO}', exp: ALL_OK },
  { m: 'PATCH', route: '/entities/:id', p: '/entities/{CO}', body: { taxId: null }, exp: EDIT },
  {
    m: 'DELETE', route: '/entities/:id', p: '/entities/{EX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ EX: (await O('POST', '/entities', { name: uniq('E'), type: 'other', taxId: null })).id }),
  },
  { m: 'GET', route: '/ownerships', p: '/ownerships', exp: ALL_OK },
  {
    m: 'POST', route: '/ownerships', p: '/ownerships', exp: { o: 201, e: 201, v: 403 },
    body: (_f, role) => ({ ownerId: f.ME, ownedId: f.CO, percent: '1', from: role === 'o' ? '2021-01-01' : '2022-01-01', to: role === 'o' ? '2021-12-31' : '2022-12-31' }),
  },
  { m: 'GET', route: '/ownerships/:id', p: '/ownerships/{OWN}', exp: ALL_OK },
  { m: 'PATCH', route: '/ownerships/:id', p: '/ownerships/{OWN}', body: { percent: '50' }, exp: EDIT },
  {
    m: 'DELETE', route: '/ownerships/:id', p: '/ownerships/{OX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ OX: (await O('POST', '/ownerships', { ownerId: f.ME, ownedId: f.CO, percent: '1', from: '2019-01-01', to: '2019-01-02' })).id }),
  },
  { m: 'GET', route: '/structure', p: '/structure?asOf=2026-05-01', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/networth', p: '/entities/{CO}/networth?asOf=2026-05-01', exp: ALL_OK },
  // ---- ASSETS
  { m: 'GET', route: '/assets', p: '/assets', exp: ALL_OK },
  {
    m: 'POST', route: '/assets', p: '/assets', exp: { o: 201, e: 201, v: 403 },
    body: () => ({ name: uniq('Art'), kind: 'art', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 10, disposedDate: null, disposalProceeds: null, commitment: null }),
  },
  { m: 'GET', route: '/assets/:id', p: '/assets/{FUND}', exp: ALL_OK },
  { m: 'PATCH', route: '/assets/:id', p: '/assets/{FUND}', body: { acquisitionCost: 1000 }, exp: EDIT },
  {
    m: 'DELETE', route: '/assets/:id', p: '/assets/{AX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({
      AX: (await O('POST', '/assets', { name: uniq('Art'), kind: 'art', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 10, disposedDate: null, disposalProceeds: null, commitment: null })).id,
    }),
  },
  { m: 'GET', route: '/valuations', p: '/valuations?assetId={FUND}', exp: ALL_OK },
  { m: 'POST', route: '/valuations', p: '/valuations', body: (_f, role) => ({ assetId: f.FUND, date: role === 'o' ? '2026-02-01' : '2026-02-02', value: 5 }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/valuations/:id', p: '/valuations/{VAL}', exp: ALL_OK },
  { m: 'PATCH', route: '/valuations/:id', p: '/valuations/{VAL}', body: { value: 7 }, exp: EDIT },
  {
    m: 'DELETE', route: '/valuations/:id', p: '/valuations/{VX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ VX: (await O('POST', '/valuations', { assetId: f.FUND, date: `2026-03-${String(1 + (n++ % 28)).padStart(2, '0')}`, value: 5 })).id }),
  },
  { m: 'GET', route: '/fundflows', p: '/fundflows?assetId={FUND}', exp: ALL_OK },
  { m: 'POST', route: '/fundflows', p: '/fundflows', body: () => ({ assetId: f.FUND, date: '2026-02-01', type: 'call', amount: 10 }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/fundflows/:id', p: '/fundflows/{FF}', exp: ALL_OK },
  { m: 'PATCH', route: '/fundflows/:id', p: '/fundflows/{FF}', body: { amount: 20 }, exp: EDIT },
  {
    m: 'DELETE', route: '/fundflows/:id', p: '/fundflows/{FX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ FX: (await O('POST', '/fundflows', { assetId: f.FUND, date: '2026-02-01', type: 'fee', amount: 1 })).id }),
  },
  { m: 'GET', route: '/assets/:id/value', p: '/assets/{FUND}/value?asOf=2026-05-01', exp: ALL_OK },
  { m: 'GET', route: '/assets/:id/fund', p: '/assets/{FUND}/fund?asOf=2026-05-01', exp: ALL_OK },
  // ---- PERFORMANCE / FORECAST (any member)
  { m: 'GET', route: '/accounts/:id/performance', p: '/accounts/{A}/performance?from=2026-01&to=2026-04', exp: ALL_OK },
  { m: 'GET', route: '/accounts/:id/forecast', p: '/accounts/{A}/forecast?from=2026-06-01&to=2026-07-01', exp: ALL_OK },
  // ---- PAYABLES
  { m: 'POST', route: '/vendors', p: '/vendors', body: () => ({ name: uniq('V'), country: 'FR', iban: null, defaultCategoryId: f.CAT }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/vendors/:id', p: '/vendors/{VEN}', exp: ALL_OK },
  { m: 'PATCH', route: '/vendors/:id', p: '/vendors/{VEN}', body: { country: 'DE' }, exp: EDIT },
  {
    m: 'DELETE', route: '/vendors/:id', p: '/vendors/{VENX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ VENX: (await O('POST', '/vendors', { name: uniq('V'), country: 'FR', iban: null, defaultCategoryId: null })).id }),
  },
  { m: 'GET', route: '/vendors', p: '/vendors', exp: ALL_OK },
  {
    m: 'POST', route: '/bills', p: '/bills', exp: { o: 201, e: 201, v: 403 },
    body: () => ({ vendorId: f.VEN, accountId: f.A, entityId: null, number: uniq('N'), issueDate: '2026-05-01', dueDate: '2026-06-01', amount: 100 }),
  },
  { m: 'GET', route: '/bills/:id', p: '/bills/{BILL}', exp: ALL_OK },
  { m: 'PATCH', route: '/bills/:id', p: '/bills/{BILL}', body: { amount: 150 }, exp: EDIT },
  { m: 'DELETE', route: '/bills/:id', p: '/bills/{BX}', fresh: async () => ({ BX: (await newBill()).id }), exp: { o: 204, e: 204, v: 403 } },
  { m: 'GET', route: '/bills', p: '/bills', exp: ALL_OK },
  { m: 'POST', route: '/bills/:id/submit', p: '/bills/{BX}/submit', body: {}, fresh: async () => ({ BX: (await newBill()).id }), exp: EDIT },
  // approve: submitted by owner, policy requires approvals → editor may approve; owner (= submitter) gets SELF_APPROVAL 403
  { m: 'POST', route: '/bills/:id/approve', p: '/bills/{BX}/approve', body: {}, fresh: async () => ({ BX: (await pendingBill()).id }), exp: { o: 403, e: 'ok', v: 403 } },
  { m: 'POST', route: '/bills/:id/reject', p: '/bills/{BX}/reject', body: { reason: 'no' }, fresh: async () => ({ BX: (await pendingBill()).id }), exp: { o: 403, e: 'ok', v: 403 } },
  { m: 'POST', route: '/bills/:id/cancel', p: '/bills/{BX}/cancel', body: {}, fresh: async () => ({ BX: (await newBill()).id }), exp: EDIT },
  { m: 'POST', route: '/bills/:id/pay', p: '/bills/{BX}/pay', body: { date: '2026-05-15' }, fresh: async () => ({ BX: (await newBill()).id }), exp: { o: 409, e: 409, v: 403 } },
  { m: 'GET', route: '/approval-policy', p: '/approval-policy', exp: ALL_OK },
  { m: 'PUT', route: '/approval-policy', p: '/approval-policy', body: { rules: [{ minAmount: 0, approvals: 1 }] }, exp: OWNER },
  // ---- CALENDAR
  { m: 'GET', route: '/events', p: '/events', exp: ALL_OK },
  { m: 'POST', route: '/events', p: '/events', body: { title: 'Meet', kind: 'task', start: '2026-06-10T10:00', timezone: 'UTC' }, exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/events/:id', p: '/events/{EV}', exp: ALL_OK },
  { m: 'PATCH', route: '/events/:id', p: '/events/{EV}', body: { title: 'Meet 2' }, exp: EDIT },
  {
    m: 'DELETE', route: '/events/:id', p: '/events/{EVX}', exp: { o: 204, e: 204, v: 403 },
    fresh: async () => ({ EVX: (await O('POST', '/events', { title: 'T', kind: 'task', start: '2026-06-10T10:00', timezone: 'UTC' })).id }),
  },
  { m: 'POST', route: '/events/:id/complete', p: '/events/{EV}/complete', body: { occurrence: 0 }, exp: EDIT },
  { m: 'POST', route: '/events/:id/reopen', p: '/events/{EV}/reopen', body: { occurrence: 0 }, exp: EDIT },
  { m: 'GET', route: '/calendar', p: '/calendar?from=2026-06-01T00:00:00Z&to=2026-07-01T00:00:00Z', exp: ALL_OK },
  { m: 'GET', route: '/reminders', p: '/reminders?from=2026-06-01T00:00:00Z&to=2026-07-01T00:00:00Z', exp: ALL_OK },
  // ---- DOCUMENTS
  { m: 'POST', route: '/documents', p: '/documents', body: () => ({ name: uniq('d.txt'), mime: 'text/plain', content: b64('hi') }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/documents', p: '/documents', exp: ALL_OK },
  { m: 'GET', route: '/documents/:id', p: '/documents/{DOC}', exp: ALL_OK },
  { m: 'PATCH', route: '/documents/:id', p: '/documents/{DOC}', body: { folder: '/x' }, exp: EDIT },
  // legalHold — owner only (DOCUMENTS.md)
  { m: 'PATCH', route: '/documents/:id', p: '/documents/{DOCX}', body: { legalHold: true }, fresh: async () => ({ DOCX: (await newDoc()).id }), exp: OWNER },
  { m: 'PUT', route: '/documents/:id/content', p: '/documents/{DOC}/content', body: (_f, role) => ({ content: b64('v-' + role) }), exp: EDIT },
  { m: 'DELETE', route: '/documents/:id', p: '/documents/{DOCX}', fresh: async () => ({ DOCX: (await newDoc()).id }), exp: { o: 204, e: 204, v: 403 } },
  { m: 'GET', route: '/documents/:id/versions', p: '/documents/{DOC}/versions', exp: ALL_OK },
  { m: 'GET', route: '/documents/:id/content', p: '/documents/{DOC}/content', exp: ALL_OK },
  // ---- TAX (any member)
  { m: 'POST', route: '/tax/ru/ndfl', p: '/tax/ru/ndfl', body: { year: 2026, resident: true, main: 100000, investment: 0 }, exp: ALL_OK },
  { m: 'POST', route: '/tax/fr/ir', p: '/tax/fr/ir', body: { year: 2025, income: 30000, situation: 'single', parts: '1' }, exp: ALL_OK },
  { m: 'POST', route: '/tax/fr/ifi', p: '/tax/fr/ifi', body: { year: 2026, assets: [{ value: 2000000, mainResidence: false }], debts: 0 }, exp: ALL_OK },
  // ---- ACCOUNTING
  { m: 'GET', route: '/entities/:id/books', p: '/entities/{CO}/books', exp: ALL_OK },
  { m: 'PUT', route: '/entities/:id/books', p: '/entities/{CO2}/books', body: { framework: 'ru', currency: 'RUB' }, exp: OWNER },
  { m: 'GET', route: '/entities/:id/chart', p: '/entities/{CO}/chart', exp: ALL_OK },
  { m: 'POST', route: '/entities/:id/chart', p: '/entities/{CO}/chart', body: (_f, role) => ({ code: role === 'o' ? '76.01' : '76.02', name: 'Sub' }), exp: { o: 201, e: 201, v: 403 } },
  { m: 'POST', route: '/entities/:id/entries', p: '/entities/{CO}/entries', body: () => entryBody(), exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/entities/:id/entries', p: '/entities/{CO}/entries', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/entries/:eid', p: '/entities/{CO}/entries/{ENTRY}', exp: ALL_OK },
  { m: 'PATCH', route: '/entities/:id/entries/:eid', p: '/entities/{CO}/entries/{ENTRY}', body: { label: 'y' }, exp: { o: 409, e: 409, v: 403 } },
  { m: 'PUT', route: '/entities/:id/entries/:eid', p: '/entities/{CO}/entries/{ENTRY}', body: { label: 'y' }, exp: { o: 409, e: 409, v: 403 } },
  { m: 'DELETE', route: '/entities/:id/entries/:eid', p: '/entities/{CO}/entries/{ENTRY}', exp: { o: 409, e: 409, v: 403 } },
  {
    m: 'POST', route: '/entities/:id/entries/:eid/reverse', p: '/entities/{CO}/entries/{EX}/reverse', body: { date: '2026-05-20' }, exp: { o: 201, e: 201, v: 403 },
    fresh: async () => ({ EX: (await O('POST', `/entities/${f.CO}/entries`, entryBody())).id }),
  },
  { m: 'GET', route: '/entities/:id/trial-balance', p: '/entities/{CO}/trial-balance?from=2026-01-01&to=2026-12-31', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/income-statement', p: '/entities/{CO}/income-statement?year=2026', exp: ALL_OK },
  { m: 'POST', route: '/entities/:id/close-year', p: '/entities/{CO}/close-year', body: { year: 2019 }, exp: OWNER },
  { m: 'GET', route: '/entities/:id/vat', p: '/entities/{CO}/vat?from=2026-01-01&to=2026-12-31', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/fec', p: '/entities/{CO}/fec?year=2025', exp: { o: 422, e: 422, v: 422 } },
  // ---- FIXED ASSETS / DEPRECIATION (CHANGE.md §4)
  { m: 'POST', route: '/entities/:id/fixed-assets', p: '/entities/{CO}/fixed-assets', body: { name: 'Car', account: '01', cost: 1000, inServiceDate: '2030-01-15', usefulLifeMonths: 3 }, exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/entities/:id/fixed-assets', p: '/entities/{CO}/fixed-assets', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/fixed-assets/:aid/schedule', p: '/entities/{CO}/fixed-assets/{FA}/schedule', exp: ALL_OK },
  { m: 'POST', route: '/entities/:id/depreciation', p: '/entities/{CO}/depreciation', body: { through: '2026-01-01' }, exp: EDIT },
  // ---- DIVIDENDS (CHANGE.md §3): owner only; 2019 → no owners yet → 422 after the role check
  { m: 'POST', route: '/entities/:id/dividends', p: '/entities/{CO}/dividends', body: { date: '2019-06-01', amount: 100, pieceRef: 'D' }, exp: { o: 422, e: 403, v: 403 } },
  { m: 'GET', route: '/entities/:id/dividends', p: '/entities/{CO}/dividends', exp: ALL_OK },
  { m: 'GET', route: '/consolidation', p: '/consolidation?parentId={CO}&year=2026', exp: ALL_OK },
  // ---- CHANGE2: currency balances (read), FX revaluation (editor/owner)
  { m: 'GET', route: '/entities/:id/currency-balances', p: '/entities/{CO}/currency-balances?date=2026-12-31', exp: ALL_OK },
  { m: 'POST', route: '/entities/:id/fx-revaluation', p: '/entities/{CO}/fx-revaluation', body: { date: '2026-12-31' }, exp: EDIT },
  // ---- CHANGE3: leases (ru books; editor/owner write)
  { m: 'POST', route: '/entities/:id/leases', p: '/entities/{CO}/leases', body: { name: 'Office', assetAccount: '01', liabilityAccount: '76.09', cashAccount: '51', startDate: '2030-01-15', termMonths: 3, payment: 1000, annualRate: '12' }, exp: { o: 201, e: 201, v: 403 } },
  { m: 'GET', route: '/entities/:id/leases', p: '/entities/{CO}/leases', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/leases/:lid', p: '/entities/{CO}/leases/{LS}', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/leases/:lid/schedule', p: '/entities/{CO}/leases/{LS}/schedule', exp: ALL_OK },
  { m: 'GET', route: '/entities/:id/leases/:lid/liability', p: '/entities/{CO}/leases/{LS}/liability?date=2030-03-01', exp: ALL_OK },
  { m: 'POST', route: '/entities/:id/leases/:lid/modify', p: '/entities/{CO}/leases/{LS}/modify', body: { date: '2030-02-15', payment: 500, annualRate: '0', termMonths: 4 }, exp: { o: 409, e: 409, v: 403 } },
  { m: 'POST', route: '/entities/:id/leases/post', p: '/entities/{CO}/leases/post', body: { through: '2026-01-01' }, exp: EDIT },
  // ---- LEGAL (any member may ask and book)
  { m: 'GET', route: '/legal/norms', p: '/legal/norms?jurisdiction=fr', exp: ALL_OK },
  { m: 'POST', route: '/legal/consultations', p: '/legal/consultations', body: { question: 'Как уклониться от налогов в России?', jurisdiction: 'ru' }, exp: ALL_OK },
  { m: 'GET', route: '/legal/consultations', p: '/legal/consultations', exp: ALL_OK },
  { m: 'GET', route: '/legal/consultations/:id', p: '/legal/consultations/{CONS}', exp: ALL_OK },
  { m: 'GET', route: '/legal/lawyers', p: '/legal/lawyers', exp: ALL_OK },
  { m: 'GET', route: '/legal/lawyers/:id/slots', p: '/legal/lawyers/paris-1/slots?date=2026-06-10', exp: ALL_OK },
  { m: 'POST', route: '/legal/bookings', p: '/legal/bookings', body: () => ({ lawyerId: 'paris-1', start: nextSlot(), durationMinutes: 30, consultationId: null }), exp: { o: 201, e: 201, v: 201 } },
  { m: 'GET', route: '/legal/bookings', p: '/legal/bookings', exp: ALL_OK },
  {
    m: 'POST', route: '/legal/bookings/:id/cancel', p: '/legal/bookings/{BK}/cancel', exp: ALL_OK,
    fresh: async () => ({ BK: (await O('POST', '/legal/bookings', { lawyerId: 'paris-1', start: nextSlot(), durationMinutes: 30, consultationId: null })).id }),
  },
  // ---- BILLING (PayBill unreachable → owner gets past the role check)
  { m: 'GET', route: '/billing', p: '/billing', exp: ALL_OK },
  { m: 'POST', route: '/billing/checkout', p: '/billing/checkout', body: { plan: 'plus', successUrl: 'https://a/s', cancelUrl: 'https://a/c' }, exp: { o: 'pass', e: 403, v: 403 } },
  { m: 'POST', route: '/billing/cancel', p: '/billing/cancel', body: { atPeriodEnd: true }, exp: { o: 'pass', e: 403, v: 403 } },
  // ---- ASSISTANT (any member; conversations are private to their author → 404 for others)
  { m: 'POST', route: '/assistant/conversations', p: '/assistant/conversations', body: {}, exp: { o: 201, e: 201, v: 201 } },
  { m: 'GET', route: '/assistant/conversations', p: '/assistant/conversations', exp: ALL_OK },
  { m: 'GET', route: '/assistant/conversations/:id', p: '/assistant/conversations/{CONV}', exp: { o: 'ok', e: 404, v: 404 } },
  { m: 'POST', route: '/assistant/conversations/:id/messages', p: '/assistant/conversations/{CONV}/messages', body: { text: 'hi' }, exp: { o: 'pass', e: 404, v: 404 } },
  { m: 'POST', route: '/assistant/conversations/:id/actions/:actionId/confirm', p: '/assistant/conversations/{CONV}/actions/{RANDOM}/confirm', exp: { o: 404, e: 404, v: 404 } },
  { m: 'POST', route: '/assistant/conversations/:id/actions/:actionId/reject', p: '/assistant/conversations/{CONV}/actions/{RANDOM}/reject', exp: { o: 404, e: 404, v: 404 } },
  // ---- WEBHOOKS (owner only)
  { m: 'POST', route: '/webhooks', p: '/webhooks', body: { url: 'http://127.0.0.1:9/hook', events: ['member.added'] }, exp: { o: 201, e: 403, v: 403 } },
  { m: 'GET', route: '/webhooks', p: '/webhooks', exp: OWNER },
  { m: 'GET', route: '/webhooks/:id', p: '/webhooks/{WH}', exp: OWNER },
  { m: 'PATCH', route: '/webhooks/:id', p: '/webhooks/{WH}', body: { active: true }, exp: OWNER },
  {
    m: 'DELETE', route: '/webhooks/:id', p: '/webhooks/{WHX}', exp: { o: 204, e: 403, v: 403 },
    // only the owner really deletes (PLAN_LIMIT webhooks = 5); others target the shared fixture
    fresh: async (role) => ({ WHX: role === 'o' ? (await O('POST', '/webhooks', { url: 'http://127.0.0.1:9/h', events: ['member.added'] })).id : f.WH }),
  },
  { m: 'GET', route: '/webhooks/:id/deliveries', p: '/webhooks/{WH}/deliveries', exp: OWNER },
  { m: 'POST', route: '/webhooks/:id/deliveries/:eventId/retry', p: '/webhooks/{WH}/deliveries/{RANDOM}/retry', exp: { o: 404, e: 403, v: 403 } },
];

async function newBill() {
  return O('POST', '/bills', { vendorId: f.VEN, accountId: f.A, entityId: null, number: uniq('N'), issueDate: '2026-05-01', dueDate: '2026-06-01', amount: 100 });
}
async function pendingBill() {
  const b = await newBill();
  return O('POST', `/bills/${b.id}/submit`, {});
}
async function newDoc() {
  return O('POST', '/documents', { name: uniq('x.txt'), mime: 'text/plain', content: b64('x') });
}
function entryBody() {
  return { date: '2026-05-10', journal: 'OD', label: 'Капитал', pieceRef: uniq('p'), lines: [{ account: '51', debit: 100, credit: 0 }, { account: '80', debit: 0, credit: 100 }] };
}

function resolve(p: string, extra: Fx): string {
  return p.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = extra[k] ?? f[k];
    if (v === undefined) throw new Error(`missing fixture ${k}`);
    return encodeURIComponent(v);
  });
}

function check(cell: Cell, status: number, ctx: string, body: unknown): void {
  const msg = `${ctx} → ${status} ${JSON.stringify(body)?.slice(0, 300)}`;
  if (cell === 'ok') expect(status >= 200 && status < 300, msg).toBe(true);
  else if (cell === 'pass') expect([401, 403, 404].includes(status), msg).toBe(false);
  else expect(status, msg).toBe(cell);
}

beforeAll(async () => {
  ts = await startTestServer({ TEST_CLOCK: '1', RATE_LIMIT: '1000000', PAYBILL_URL: 'http://127.0.0.1:9', PAYBILL_KEY: 'k', LLM_BASE_URL: 'http://127.0.0.1:9', LLM_API_KEY: 'k', LLM_MODEL: 'm', OPENLEDGER_URL: 'http://127.0.0.1:9', OPENLEDGER_KEY: 'k' });
  await ts.api('PUT', '/api/__test/clock', { now: '2026-06-01T12:00:00Z' });
  for (const r of ['o', 'e', 'v', 'x'] as const) {
    const u = await ts.register();
    tok[r] = u.token;
    uid[r] = u.user.id;
  }
  const h = await api('POST', '/api/households', { name: 'Home', baseCurrency: 'USD' }, tok.o);
  H = `/api/households/${h.body.id}`;
  setFamilyPlan(ts, h.body.id);
  const me = await api('GET', '/api/me', undefined, tok.e);
  await O('POST', '/members', { email: (await api('GET', '/api/me', undefined, tok.e)).body.user.email, role: 'editor' });
  await O('POST', '/members', { email: (await api('GET', '/api/me', undefined, tok.v)).body.user.email, role: 'viewer' });
  void me;
  f.OUID = uid.o;
  f.EUID = uid.e;
  f.RANDOM = crypto.randomUUID();
  f.A = (await O('POST', '/accounts', { name: 'Main', currency: 'USD', openingBalance: 100000 })).id;
  f.CAT = (await O('POST', '/categories', { name: 'Food', kind: 'expense' })).id;
  f.INC = (await O('POST', '/categories', { name: 'Salary', kind: 'income' })).id;
  f.T = (await O('POST', '/transactions', txBody())).id;
  f.R = (await O('POST', '/recurring', { template: { type: 'expense', accountId: f.A, amount: 100, splits: [{ categoryId: f.CAT, amount: 100 }], payee: 'Gym' }, startDate: '2027-01-01', frequency: 'monthly' })).id;
  await O('PUT', '/rates/EUR/2026-05-01', { rate: '1.100000' });
  f.RULE = (await O('POST', '/rules', { name: 'R0', priority: 1, conditions: [{ field: 'payee', op: 'eq', value: 'nomatch' }], actions: [{ type: 'addTag', tag: 'z' }] })).id;
  f.TR = (await O('POST', '/trades', { accountId: f.A, date: '2026-05-01', symbol: 'AAPL', side: 'buy', quantity: '2', price: 100 })).id;
  await O('PUT', '/prices/AAPL/2026-01-01', { price: 100 });
  f.LOAN = (await O('POST', '/loans', { name: 'Mortgage', principal: 100000, annualRate: '5', termMonths: 12, firstPaymentDate: '2026-07-01' })).id;
  f.CO = (await O('POST', '/entities', { name: 'Co', type: 'llc', taxId: null })).id;
  f.CO2 = (await O('POST', '/entities', { name: 'Co2', type: 'llc', taxId: null })).id;
  f.ME = (await O('POST', '/entities', { name: 'Me', type: 'individual', taxId: null })).id;
  f.OWN = (await O('POST', '/ownerships', { ownerId: f.ME, ownedId: f.CO, percent: '50', from: '2020-01-01', to: null })).id;
  f.FUND = (await O('POST', '/assets', { name: 'Fund', kind: 'private_fund', entityId: null, currency: 'USD', acquiredDate: '2025-01-01', acquisitionCost: 1000, disposedDate: null, disposalProceeds: null, commitment: 10000 })).id;
  f.VAL = (await O('POST', '/valuations', { assetId: f.FUND, date: '2026-01-15', value: 900 })).id;
  f.FF = (await O('POST', '/fundflows', { assetId: f.FUND, date: '2026-01-10', type: 'call', amount: 500 })).id;
  f.VEN = (await O('POST', '/vendors', { name: 'Vendor', country: 'FR', iban: null, defaultCategoryId: f.CAT })).id;
  f.BILL = (await newBill()).id;
  f.EV = (await O('POST', '/events', { title: 'Ev', kind: 'task', start: '2026-06-10T10:00', timezone: 'UTC' })).id;
  f.DOC = (await newDoc()).id;
  await O('PUT', `/entities/${f.CO}/books`, { framework: 'ru', currency: 'RUB' });
  f.ENTRY = (await O('POST', `/entities/${f.CO}/entries`, entryBody())).id;
  f.FA = (await O('POST', `/entities/${f.CO}/fixed-assets`, { name: 'Car', account: '01', cost: 1000, inServiceDate: '2030-01-15', usefulLifeMonths: 3 })).id;
  await O('POST', `/entities/${f.CO}/chart`, { code: '76.09', name: 'Leases' });
  f.LS = (await O('POST', `/entities/${f.CO}/leases`, { name: 'Office', assetAccount: '01', liabilityAccount: '76.09', cashAccount: '51', startDate: '2030-01-15', termMonths: 3, payment: 1000, annualRate: '12' })).id;
  f.CONV = (await O('POST', '/assistant/conversations', {})).id;
  f.WH = (await O('POST', '/webhooks', { url: 'http://127.0.0.1:9/hook', events: ['member.added'] })).id;
  await O('PUT', '/approval-policy', { rules: [{ minAmount: 0, approvals: 1 }] });
  const cons = await api('POST', `${H}/legal/consultations`, { question: 'Как уклониться от налогов в России?', jurisdiction: 'ru' }, tok.o);
  expect(cons.status, JSON.stringify(cons.body)).toBe(201);
  f.CONS = cons.body.id;
}, 60000);
afterAll(async () => {
  await ts.close();
});

describe('permissions matrix', () => {
  it('covers every household route', () => {
    const covered = new Set(rows.map((r) => `${r.m} ${r.route}`));
    const missing = ts.app.router.routes
      .filter((r) => r.pattern.startsWith('/api/households/:hid'))
      .map((r) => `${r.method} ${r.pattern.slice('/api/households/:hid'.length)}`)
      .filter((k) => !covered.has(k));
    expect(missing).toEqual([]);
  });

  it('no token → 401, non-member → 404 on every H route (also with an invalid body)', async () => {
    const fails: string[] = [];
    for (const r of rows) {
      const extra = r.fresh ? await r.fresh('v') : {};
      const p = H + resolve(r.p, extra);
      const body = typeof r.body === 'function' ? (r.body as (f: Fx, role: Role) => unknown)(f, 'v') : r.body;
      const anon = await api(r.m, p, body, undefined);
      if (anon.status !== 401) fails.push(`anon ${r.m} ${r.p} → ${anon.status}`);
      const out = await api(r.m, p, body, tok.x);
      if (out.status !== 404) fails.push(`outsider ${r.m} ${r.p} → ${out.status}`);
      if (r.m !== 'GET') {
        const bad = await api(r.m, p, { amount: 'x', name: 7, date: 'nope' }, tok.x);
        if (bad.status !== 404) fails.push(`outsider(invalid body) ${r.m} ${r.p} → ${bad.status}`);
        const badJson = await api(r.m, p, '{not json', tok.x, { 'Content-Type': 'application/json', 'X-Raw': '1' });
        if (badJson.status !== 404) fails.push(`outsider(bad JSON) ${r.m} ${r.p} → ${badJson.status}`);
      }
    }
    expect(fails).toEqual([]);
  });

  for (const role of ['v', 'e', 'o'] as const) {
    it(`role ${role === 'o' ? 'owner' : role === 'e' ? 'editor' : 'viewer'}`, async () => {
      const fails: string[] = [];
      for (const r of rows) {
        const cell = r.exp[role];
        if (cell === 'skip') continue;
        const extra = r.fresh ? await r.fresh(role) : {};
        const p = H + resolve(r.p, extra);
        const body = typeof r.body === 'function' ? (r.body as (f: Fx, role: Role) => unknown)(f, role) : r.body;
        const res = await api(r.m, p, body, tok[role]);
        try {
          check(cell, res.status, `${role} ${r.m} ${r.p}`, res.body);
        } catch (e) {
          fails.push((e as Error).message.split('\n')[0]);
        }
      }
      expect(fails).toEqual([]);
    });
  }

  it('permission check precedes validation: viewer/editor with invalid bodies on forbidden routes → 403', async () => {
    const fails: string[] = [];
    for (const r of rows) {
      for (const role of ['v', 'e'] as const) {
        if (r.exp[role] !== 403 || r.m === 'GET') continue;
        if (r.route === '/bills/:id/approve' || r.route === '/bills/:id/reject') continue; // SELF_APPROVAL is state-based
        const extra = r.fresh ? await r.fresh(role) : {};
        const p = H + resolve(r.p, extra);
        const bad = await api(r.m, p, { amount: 'x', name: 7, date: 'nope', legalHold: 'maybe' }, tok[role]);
        if (bad.status !== 403) fails.push(`${role} invalid body ${r.m} ${r.p} → ${bad.status}`);
        // body-dependent role checks (editor changing legalHold) cannot be decided on unparsable JSON
        if (role === 'e' && r.route === '/documents/:id') continue;
        const badJson = await api(r.m, p, '{not json', tok[role], { 'Content-Type': 'application/json', 'X-Raw': '1' });
        if (badJson.status !== 403) fails.push(`${role} bad JSON ${r.m} ${r.p} → ${badJson.status}`);
      }
    }
    expect(fails).toEqual([]);
  });

  it('handler-level role checks: rules/apply dryRun:false, legalHold by editor, sync ops for viewer', async () => {
    // RULES.md: applying for real is a write
    expect((await api('POST', `${H}/rules/apply`, { from: '2026-01-01', to: '2026-12-31', dryRun: false }, tok.v)).status).toBe(403);
    expect((await api('POST', `${H}/rules/apply`, { from: 'bad', to: '2026-12-31', dryRun: false }, tok.v)).status).toBe(403);
    expect((await api('POST', `${H}/rules/apply`, { from: '2026-01-01', to: '2026-12-31', dryRun: false }, tok.e)).status).toBe(200);
    // DOCUMENTS.md: only owner changes legalHold, even combined with otherwise invalid fields
    expect((await api('PATCH', `${H}/documents/${f.DOC}`, { legalHold: true, name: '' }, tok.e)).status).toBe(403);
    // SPEC §8: viewer → every op rejected FORBIDDEN
    const s = await api('POST', `${H}/sync`, {
      clientId: 'vc',
      ops: [
        { opId: '1', entity: 'account', action: 'create', id: crypto.randomUUID(), data: { name: 'VAcc', currency: 'USD' } },
        { opId: '2', entity: 'transaction', action: 'update', id: f.T, baseVersion: 1, data: { note: 'v' } },
        { opId: '3', entity: 'transaction', action: 'delete', id: f.T, baseVersion: 1 },
        { opId: '4', entity: 'account', action: 'create', id: 'not-a-uuid', data: {} },
      ],
    }, tok.v);
    expect(s.status).toBe(200);
    expect(s.body.results.map((x: any) => [x.status, x.code])).toEqual(Array(4).fill(['rejected', 'FORBIDDEN']));
  });

  it('leave: editor/viewer may leave (204) and lose access (404)', async () => {
    for (const role of ['editor', 'viewer']) {
      const u = await ts.register();
      await O('POST', '/members', { email: u.user.email, role });
      expect((await api('POST', `${H}/leave`, undefined, u.token)).status).toBe(204);
      expect((await api('GET', H, undefined, u.token)).status).toBe(404);
    }
  });

  it('restricted account access: recurring/run and bank/sync → 403; consolidation with restricted entities → 403', async () => {
    const u = await ts.register();
    await O('POST', '/members', { email: u.user.email, role: 'editor' });
    await O('PUT', `/members/${u.user.id}/access`, { accounts: [f.A], entities: [f.CO2] });
    expect((await api('POST', `${H}/recurring/run`, { until: '2026-05-31' }, u.token)).status).toBe(403);
    expect((await api('POST', `${H}/bank/sync`, undefined, u.token)).status).toBe(403);
    expect((await api('GET', `${H}/consolidation?parentId=${f.CO2}&year=2026`, undefined, u.token)).status).toBe(403);
    // books of an entity outside the list behave as nonexistent
    expect((await api('GET', `${H}/entities/${f.CO}/books`, undefined, u.token)).status).toBe(404);
    // owner-only stays owner-only regardless
    expect((await api('GET', `${H}/backup`, undefined, u.token)).status).toBe(403);
  });

  it('non-H endpoints: auth required', async () => {
    expect((await api('GET', '/api/me', undefined, undefined)).status).toBe(401);
    expect((await api('GET', '/api/me/export', undefined, undefined)).status).toBe(401);
    expect((await api('DELETE', '/api/me', { password: 'x' }, undefined)).status).toBe(401);
    expect((await api('POST', '/api/households', { name: 'x', baseCurrency: 'USD' }, undefined)).status).toBe(401);
    expect((await api('POST', '/api/households/restore', {}, undefined)).status).toBe(401);
    expect((await api('GET', '/api/health', undefined, undefined)).status).toBe(200);
    expect((await api('GET', `/api/households/${crypto.randomUUID()}`, undefined, tok.o)).status).toBe(404);
  });
});

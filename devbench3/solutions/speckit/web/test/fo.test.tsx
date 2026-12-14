import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeServer, apiError, loggedIn, renderApp } from './helpers';
import type { Handler, Req } from './helpers';
import { localHHMM } from '../src/screens/Legal';
import { normalizeMime } from '../src/screens/Documents';
import { parseReminders } from '../src/screens/Calendar';

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

const tid = (id: string) => screen.getByTestId(id);
const type = (id: string, v: string) => fireEvent.change(tid(id), { target: { value: v } });
const click = (id: string) => fireEvent.click(tid(id));

type Route = [string, RegExp, (req: Req) => unknown];
function routes(list: Route[], calls: Req[] = []): Handler {
  return (req) => {
    for (const [method, re, fn] of list) {
      if (req.method === method && re.test(req.path)) {
        calls.push(req);
        const r = fn(req);
        if (r instanceof Response) return r;
        return { status: method === 'POST' ? 201 : 200, body: r };
      }
    }
    return undefined;
  };
}

async function setup(list: Route[], role = 'owner') {
  const server = new FakeServer();
  server.role = role;
  server.put('account', { id: 'a1', name: 'Main', currency: 'EUR', openingBalance: 0, version: 1 });
  server.put('category', { id: 'c1', name: 'Rent', kind: 'expense', version: 1 });
  const calls: Req[] = [];
  const ctx = await loggedIn(server, {}, [routes(list, calls)]);
  renderApp(ctx.controller);
  return { ...ctx, calls, server };
}

describe('entities', () => {
  it('creates entities, ownership and shows structure/networth', async () => {
    const ents = [
      { id: 'e1', name: 'Alice', type: 'individual', taxId: null, version: 1 },
      { id: 'e2', name: 'Holding', type: 'llc', taxId: '123', version: 1 },
    ];
    const { calls } = await setup([
      ['GET', /\/entities$/, () => ents],
      ['GET', /\/ownerships$/, () => [{ id: 'o1', ownerId: 'e1', ownedId: 'e2', percent: '60', from: '2026-01-01', to: null }]],
      ['POST', /\/entities$/, (r) => ({ id: 'e3', ...r.body, version: 1 })],
      ['POST', /\/ownerships$/, (r) => ({ id: 'o2', ...r.body })],
      ['GET', /\/entities\/e1\/networth/, () => ({ entityId: 'e1', asOf: '2026-01-01', direct: 100, total: 12345, holdings: [{ entityId: 'e2', effectivePercent: '60.000000', value: 5 }] })],
      ['GET', /\/structure/, () => ({ asOf: '2026-01-01', entities: [{ id: 'e1', name: 'Alice', type: 'individual', owners: [] }, { id: 'e2', name: 'Holding', type: 'llc', owners: [{ ownerId: 'e1', percent: '60' }] }] })],
    ]);
    fireEvent.click(tid('nav-entities'));
    await waitFor(() => expect(screen.getAllByTestId('entity-row')).toHaveLength(2));
    type('entity-name', 'New Co');
    fireEvent.change(tid('entity-type'), { target: { value: 'trust' } });
    type('entity-taxid', 'X1');
    click('entity-add');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/entities'))).toBe(true));
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ name: 'New Co', type: 'trust', taxId: 'X1' });
    type('own-percent', '25.5');
    type('own-from', '2026-01-01');
    click('own-add');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/ownerships') && c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/ownerships') && c.method === 'POST')!.body).toMatchObject({ ownerId: 'e1', ownedId: 'e2', percent: '25.5' });
    click('structure-show');
    await waitFor(() => expect(screen.getAllByTestId('structure-row')).toHaveLength(2));
    expect(screen.getAllByTestId('structure-percent')[1].textContent).toBe('60');
    fireEvent.click(screen.getAllByTestId('entity-row')[0]);
    await waitFor(() => expect(tid('entity-networth').textContent).toBe('123.45'));
    click('structure-show');
    await waitFor(() => expect(screen.getAllByTestId('structure-percent')[1].textContent).toBe('60.000000'));
  });

  it('shows form-error offline', async () => {
    const { fm } = await setup([]);
    fm.offline = true;
    fireEvent.click(tid('nav-entities'));
    expect((await screen.findByTestId('form-error')).textContent).toMatch(/OFFLINE/);
  });
});

describe('assets', () => {
  it('adds assets, valuations and fund flows', async () => {
    const assets = [
      { id: 's1', name: 'Flat', kind: 'real_estate', entityId: null, currency: 'EUR', acquiredDate: '2020-01-01', acquisitionCost: 100000, commitment: null },
      { id: 's2', name: 'Fund', kind: 'private_fund', entityId: null, currency: 'EUR', acquiredDate: '2020-01-01', acquisitionCost: 0, commitment: 500000 },
    ];
    const { calls } = await setup([
      ['GET', /\/assets$/, () => assets],
      ['GET', /\/assets\/s1\/value/, () => ({ value: 150000 })],
      ['GET', /\/assets\/s2\/value/, () => apiError(422, 'RATE_MISSING')],
      ['GET', /\/assets\/s2\/fund/, () => ({ called: 1, fees: 0, paidIn: 1, distributed: 0, unfunded: 0, nav: 0, dpi: '0.5000', rvpi: null, tvpi: '1.2000', irr: '0.1234' })],
      ['POST', /\/assets$/, (r) => ({ id: 's3', ...r.body })],
      ['POST', /\/valuations$/, (r) => ({ id: 'v1', ...r.body })],
      ['POST', /\/fundflows$/, (r) => ({ id: 'f1', ...r.body })],
    ]);
    fireEvent.click(tid('nav-assets'));
    await waitFor(() => expect(screen.getAllByTestId('asset-value')[0].textContent).toBe('1500.00'));
    type('asset-name', 'Fund2');
    fireEvent.change(tid('asset-kind'), { target: { value: 'private_fund' } });
    type('asset-cost', '10');
    type('asset-commitment', '1000');
    click('asset-add');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/assets'))).toBe(true));
    expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/assets'))!.body).toMatchObject({ kind: 'private_fund', acquisitionCost: 1000, commitment: 100000 });
    fireEvent.click(screen.getAllByTestId('asset-row')[0]);
    type('valuation-value', '2000');
    click('valuation-add');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/valuations'))).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/valuations'))!.body).toMatchObject({ assetId: 's1', value: 200000 });
    fireEvent.click(screen.getAllByTestId('asset-row')[1]);
    await waitFor(() => expect(tid('fund-metrics').textContent).toContain('TVPI 1.2000'));
    expect(tid('fund-metrics').textContent).toContain('IRR 0.1234');
    expect(tid('fund-metrics').textContent).toContain('DPI 0.5000');
    type('fundflow-amount', '50');
    fireEvent.change(tid('fundflow-type'), { target: { value: 'distribution' } });
    click('fundflow-add');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/fundflows'))).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/fundflows'))!.body).toMatchObject({ assetId: 's2', type: 'distribution', amount: 5000 });
    type('fundflow-amount', 'x');
    click('fundflow-add');
    expect((await screen.findByTestId('form-error')).textContent).toContain('VALIDATION');
  });
});

describe('performance and forecast', () => {
  it('shows performance', async () => {
    await setup([
      ['GET', /\/accounts\/a1\/performance/, () => ({ accountId: 'a1', currency: 'EUR', months: [{ month: '2026-01', bmv: 0, emv: 100, flows: 100, return: null }, { month: '2026-02', bmv: 100, emv: 110, flows: 0, return: '0.100000' }], twr: null, irr: '0.2000' })],
    ]);
    fireEvent.click(tid('nav-performance'));
    type('perf-from', '2026-01');
    type('perf-to', '2026-02');
    click('perf-show');
    await waitFor(() => expect(screen.getAllByTestId('perf-row')).toHaveLength(2));
    expect(screen.getAllByTestId('perf-return').map((e) => e.textContent)).toEqual(['—', '0.100000']);
    expect(screen.getAllByTestId('perf-month')[0].textContent).toBe('2026-01');
    expect(tid('perf-twr').textContent).toBe('—');
    expect(tid('perf-irr').textContent).toBe('0.2000');
  });

  it('shows forecast', async () => {
    await setup([
      ['GET', /\/accounts\/a1\/forecast/, () => ({ accountId: 'a1', currency: 'EUR', opening: 1000, closing: -500, min: { date: '2026-01-05', balance: -500 }, firstNegative: '2026-01-05', points: [{ date: '2026-01-05', balance: -500, events: [{ source: 'bill', id: 'b', amount: -1500 }] }] })],
    ]);
    fireEvent.click(tid('nav-forecast'));
    type('fc-from', '2026-01-01');
    type('fc-to', '2026-01-31');
    click('fc-show');
    await screen.findByTestId('fc-point');
    expect(tid('fc-opening').textContent).toBe('10.00');
    expect(tid('fc-closing').textContent).toBe('-5.00');
    expect(tid('fc-min').textContent).toBe('-5.00');
    expect(tid('fc-first-negative').textContent).toBe('2026-01-05');
    expect(tid('fc-balance').textContent).toBe('-5.00');
  });
});

describe('payables', () => {
  it('manages vendors, bills and policy', async () => {
    let bills = [
      { id: 'b1', vendorId: 'v1', accountId: 'a1', number: 'INV-1', issueDate: '2026-01-01', dueDate: '2026-01-10', amount: 12000, status: 'draft', requiredApprovals: 0, approvals: [], rejectReason: null },
      { id: 'b2', vendorId: 'v1', accountId: 'a1', number: 'INV-2', issueDate: '2026-01-01', dueDate: '2026-01-10', amount: 500, status: 'pending', requiredApprovals: 2, approvals: [], rejectReason: null },
      { id: 'b3', vendorId: 'v1', accountId: 'a1', number: 'INV-3', issueDate: '2026-01-01', dueDate: '2026-01-10', amount: 500, status: 'approved', requiredApprovals: 0, approvals: [], rejectReason: null },
    ];
    const { calls } = await setup([
      ['GET', /\/vendors$/, () => [{ id: 'v1', name: 'ACME', country: 'FR', iban: null, defaultCategoryId: null }]],
      ['GET', /\/bills(\?.*)?$/, (r) => (r.path.includes('overdue=true') ? bills.slice(1) : bills)],
      ['GET', /\/approval-policy$/, () => ({ rules: [{ minAmount: 0, approvals: 1 }] })],
      ['PUT', /\/approval-policy$/, (r) => r.body],
      ['POST', /\/vendors$/, (r) => ({ id: 'v2', ...r.body })],
      ['POST', /\/bills$/, (r) => ({ id: 'b9', ...r.body })],
      ['POST', /\/bills\/b1\/submit$/, () => {
        bills = bills.map((b) => (b.id === 'b1' ? { ...b, status: 'pending' } : b));
        return bills[0];
      }],
      ['POST', /\/bills\/b2\/reject$/, () => apiError(403, 'SELF_APPROVAL')],
      ['POST', /\/bills\/b3\/pay$/, () => ({ ...bills[2], status: 'paid' })],
      ['POST', /\/bills\/\w+\/(approve|cancel)$/, () => bills[0]],
    ]);
    fireEvent.click(tid('nav-payables'));
    await waitFor(() => expect(screen.getAllByTestId('bill-row')).toHaveLength(3));
    expect(screen.getAllByTestId('policy-rule')).toHaveLength(1);
    type('vendor-name', 'Bolt');
    type('vendor-country', 'fr');
    type('vendor-iban', 'fr76 3000 6000 0112 3456 7890 189');
    click('vendor-add');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/vendors'))).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/vendors') && c.method === 'POST')!.body).toEqual({ name: 'Bolt', country: 'FR', iban: 'FR7630006000011234567890189' });
    type('bill-number', 'N-1');
    type('bill-amount', '120');
    type('bill-due', '2026-02-01');
    click('bill-add');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/bills'))).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/bills') && c.method === 'POST')!.body).toMatchObject({ vendorId: 'v1', accountId: 'a1', number: 'N-1', amount: 12000, categoryId: 'c1' });
    expect(screen.getAllByTestId('bill-status').map((e) => e.textContent)).toEqual(['draft', 'pending', 'approved']);
    click('bill-submit');
    await waitFor(() => expect(screen.getAllByTestId('bill-status')[0].textContent).toBe('pending'));
    fireEvent.change(screen.getAllByTestId('bill-reject-reason')[1], { target: { value: 'no' } });
    fireEvent.click(screen.getAllByTestId('bill-reject')[1]);
    await waitFor(() => expect(tid('form-error').textContent).toContain('SELF_APPROVAL'));
    type('bill-pay-date', '2026-01-09');
    click('bill-pay');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/pay'))).toBe(true));
    expect(calls.find((c) => c.path.endsWith('/pay'))!.body).toEqual({ date: '2026-01-09' });
    fireEvent.click(screen.getAllByTestId('bill-approve')[0]);
    fireEvent.click(screen.getAllByTestId('bill-cancel')[0]);
    fireEvent.click(tid('bill-filter-overdue'));
    await waitFor(() => expect(screen.getAllByTestId('bill-row')).toHaveLength(2));
    type('policy-min', '1000');
    type('policy-approvals', '2');
    click('policy-add-rule');
    expect(screen.getAllByTestId('policy-rule')).toHaveLength(2);
    type('policy-min', '5000');
    type('policy-approvals', '3');
    click('policy-save');
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ rules: [{ minAmount: 0, approvals: 1 }, { minAmount: 100000, approvals: 2 }, { minAmount: 500000, approvals: 3 }] });
    click('policy-add-rule');
    expect(tid('form-error').textContent).toContain('VALIDATION');
  });

  it('hides edit controls for viewers', async () => {
    await setup([
      ['GET', /\/vendors$/, () => []],
      ['GET', /\/bills/, () => []],
      ['GET', /\/approval-policy$/, () => ({ rules: [] })],
    ], 'viewer');
    fireEvent.click(tid('nav-payables'));
    expect(screen.queryByTestId('vendor-add')).toBeNull();
    expect(screen.queryByTestId('bill-add')).toBeNull();
    expect(screen.queryByTestId('policy-save')).toBeNull();
  });
});

describe('tax', () => {
  it('calculates NDFL, IR and IFI', async () => {
    const { calls } = await setup([
      ['POST', /\/tax\/ru\/ndfl$/, () => ({ year: 2026, main: { base: 1, tax: 31200000, parts: [] }, investment: { base: 0, tax: 0, parts: [] }, total: 31200000, basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 52 п. 6'] })],
      ['POST', /\/tax\/fr\/ir$/, () => ({ year: 2025, net: 1234, gross: 1300, decote: 66, capApplied: false, basis: ['CGI art. 197 I 1'] })],
      ['POST', /\/tax\/fr\/ifi$/, () => ({ year: 2026, netTaxable: 2000000, gross: 9000, decote: 0, tax: 9000, basis: ['CGI art. 964', 'CGI art. 977'] })],
    ]);
    fireEvent.click(tid('nav-tax'));
    type('tax-ndfl-main', '2400000');
    click('tax-calc');
    await waitFor(() => expect(tid('tax-result').textContent).toBe('312000.00'));
    expect(tid('tax-basis').textContent).toContain('НК РФ ст. 224 п. 1');
    expect(calls[0].body).toEqual({ year: 2026, resident: true, main: 240000000, investment: 0 });
    click('tax-tab-ir');
    type('tax-ir-income', '50000');
    fireEvent.change(tid('tax-ir-situation'), { target: { value: 'couple' } });
    expect((tid('tax-ir-parts') as HTMLInputElement).value).toBe('2');
    type('tax-ir-parts', '2.5');
    click('tax-calc');
    await waitFor(() => expect(tid('tax-result').textContent).toBe('1234'));
    expect(calls[1].body).toEqual({ year: 2025, income: 50000, situation: 'couple', parts: '2.5' });
    click('tax-tab-ifi');
    type('tax-ifi-asset-value', '1500000');
    fireEvent.click(tid('tax-ifi-asset-main'));
    click('tax-ifi-asset-add');
    type('tax-ifi-asset-value', '900000');
    type('tax-ifi-debts', '100000');
    click('tax-calc');
    await waitFor(() => expect(tid('tax-result').textContent).toBe('9000'));
    expect(calls[2].body).toEqual({ year: 2026, assets: [{ value: 1500000, mainResidence: true }, { value: 900000, mainResidence: false }], debts: 100000 });
    type('tax-ifi-asset-value', '1.5');
    click('tax-ifi-asset-add');
    expect(tid('form-error').textContent).toContain('VALIDATION');
  });
});

describe('accounting', () => {
  it('manages books, entries and reports', async () => {
    const entries = [{ id: 'j1', number: 1, date: '2026-01-05', journal: 'OD', label: 'Capital', pieceRef: 'P1', reversalOf: null, lines: [] }];
    const { calls } = await setup([
      ['GET', /\/entities$/, () => [{ id: 'e2', name: 'SAS', type: 'llc', taxId: '732829320', version: 1 }]],
      ['GET', /\/entities\/e2\/books$/, () => ({ entityId: 'e2', framework: 'fr', currency: 'EUR', closedYears: [] })],
      ['PUT', /\/entities\/e2\/books$/, (r) => ({ entityId: 'e2', ...r.body, closedYears: [] })],
      ['GET', /\/entities\/e2\/chart$/, () => [{ code: '512', name: 'Banques', custom: false }]],
      ['GET', /\/entities\/e2\/entries$/, () => entries],
      ['POST', /\/entities\/e2\/entries$/, (r) => ({ id: 'j2', number: 2, ...r.body })],
      ['POST', /\/entries\/j1\/reverse$/, () => ({ id: 'j3' })],
      ['GET', /\/trial-balance/, () => ({ rows: [{ code: '512', name: 'Banques', openingDebit: 0, openingCredit: 0, debit: 10000, credit: 0, closingDebit: 10000, closingCredit: 0 }], totals: { openingDebit: 0, openingCredit: 0, debit: 10000, credit: 10000, closingDebit: 10000, closingCredit: 10000 } })],
      ['GET', /\/income-statement/, () => ({ year: 2026, revenue: 500, expenses: 200, result: 300 })],
      ['POST', /\/close-year$/, () => ({ year: 2026, entries: [] })],
      ['GET', /\/vat/, () => ({ collected: 200, deductible: 50, net: 150 })],
      ['GET', /\/fec/, () => new Response('a|b\r\n', { status: 200, headers: { 'content-type': 'text/plain' } })],
      ['GET', /\/consolidation/, () => ({ parentId: 'e2', year: 2026, perimeter: [{ entityId: 'e2', interest: '100.000000' }], accounts: [{ code: '101', balance: -10000 }], intercompany: [], minorityInterests: [], totalMinority: 2500 })],
    ]);
    fireEvent.click(tid('nav-accounting'));
    await waitFor(() => expect(screen.getAllByTestId('je-row')).toHaveLength(1));
    click('acc-books-save');
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ framework: 'fr', currency: 'EUR' });
    type('je-date', '2026-02-01');
    fireEvent.change(tid('je-journal'), { target: { value: 'BQ' } });
    type('je-label', 'Deposit');
    type('je-piece', 'P2');
    click('je-line-add');
    const accs = screen.getAllByTestId('je-line-account');
    expect(accs).toHaveLength(3);
    fireEvent.change(accs[0], { target: { value: '512' } });
    fireEvent.change(screen.getAllByTestId('je-line-debit')[0], { target: { value: '100' } });
    fireEvent.change(accs[1], { target: { value: '101' } });
    fireEvent.change(screen.getAllByTestId('je-line-credit')[1], { target: { value: '100' } });
    click('je-post');
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/entries'))).toBe(true));
    expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/entries'))!.body).toEqual({
      date: '2026-02-01', journal: 'BQ', label: 'Deposit', pieceRef: 'P2',
      lines: [{ account: '512', debit: 10000, credit: 0 }, { account: '101', debit: 0, credit: 10000 }],
    });
    click('je-reverse');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/reverse'))).toBe(true));
    click('tb-show');
    await screen.findByTestId('tb-row');
    expect(tid('tb-row').textContent).toContain('100.00');
    expect(tid('tb-totals').textContent).toContain('100.00');
    click('is-show');
    await waitFor(() => expect(tid('is-result').textContent).toBe('3.00'));
    click('close-year-run');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/close-year'))).toBe(true));
    click('vat-show');
    await waitFor(() => expect(tid('vat-net').textContent).toBe('1.50'));
    click('fec-download');
    await waitFor(() => expect(calls.some((c) => c.path.includes('/fec'))).toBe(true));
    click('cons-show');
    await screen.findByTestId('cons-account-row');
    expect(tid('cons-account-row').textContent).toContain('-100.00');
    expect(tid('cons-minority').textContent).toBe('25.00');
  });
});

describe('documents', () => {
  it('uploads and manages documents', async () => {
    let docs = [{ id: 'd1', name: 'a.txt', folder: '/', entityId: null, mime: 'text/plain', size: 3, version: 1, legalHold: false }];
    const { calls } = await setup([
      ['GET', /\/documents\?folder/, () => docs],
      ['GET', /\/entities$/, () => []],
      ['POST', /\/documents$/, (r) => {
        docs = [...docs, { id: 'd2', ...r.body, size: 2, version: 1 }];
        return docs[1];
      }],
      ['GET', /\/documents\/d1\/versions$/, () => [{ version: 1, size: 3, sha256: 'x', mime: 'text/plain', createdAt: '2026-01-01' }]],
      ['PUT', /\/documents\/d1\/content$/, () => ({ ...docs[0], version: 2 })],
      ['GET', /\/documents\/d1\/content$/, () => new Response('abc', { status: 200 })],
      ['PATCH', /\/documents\/d1$/, (r) => ({ ...docs[0], ...r.body })],
      ['DELETE', /\/documents\/d1$/, () => apiError(409, 'LEGAL_HOLD')],
    ]);
    fireEvent.click(tid('nav-documents'));
    await screen.findByTestId('doc-row');
    expect(tid('doc-version').textContent).toBe('1');
    const file = new File(['hi'], 'b.txt', { type: 'text/plain' });
    fireEvent.change(tid('doc-file'), { target: { files: [file] } });
    click('doc-upload');
    await waitFor(() => expect(screen.getAllByTestId('doc-row')).toHaveLength(2));
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ name: 'b.txt', folder: '/', entityId: null, mime: 'text/plain', content: 'aGk=', legalHold: false });
    fireEvent.click(screen.getAllByTestId('doc-row')[0]);
    await screen.findByTestId('doc-version-row');
    fireEvent.change(tid('doc-file'), { target: { files: [file] } });
    fireEvent.click(screen.getAllByTestId('doc-new-version')[0]);
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    fireEvent.click(screen.getAllByTestId('doc-hold')[0]);
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ legalHold: true });
    fireEvent.click(screen.getAllByTestId('doc-download')[0]);
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/d1/content') && c.method === 'GET')).toBe(true));
    fireEvent.click(screen.getAllByTestId('doc-delete')[0]);
    await waitFor(() => expect(tid('form-error').textContent).toContain('LEGAL_HOLD'));
    type('doc-folder', '/a');
    await waitFor(() => expect(calls.some((c) => c.path.includes('folder=%2Fa'))).toBe(true));
    expect(normalizeMime('Text/HTML; charset=utf-8')).toBe('text/html');
    expect(normalizeMime('')).toBe('application/octet-stream');
  });
});

describe('calendar', () => {
  it('adds events and shows the feed', async () => {
    let done = false;
    const { calls } = await setup([
      ['POST', /\/events$/, (r) => ({ id: 'ev1', ...r.body })],
      ['GET', /\/calendar\?/, () => [
        { source: 'event', id: 'ev1', title: 'Board', kind: 'meeting', occurrence: 0, localStart: '2026-03-29T02:30', timezone: 'Europe/Paris', startUtc: '2026-03-29T01:30:00.000Z', endUtc: '', done },
        { source: 'bill', id: 'b1', title: 'Bill INV-1', kind: 'deadline', occurrence: 0, localStart: '2026-03-30T09:00', timezone: 'UTC', startUtc: '2026-03-30T09:00:00.000Z', endUtc: '', done: false },
      ]],
      ['POST', /\/events\/ev1\/complete$/, () => {
        done = true;
        return {};
      }],
      ['POST', /\/events\/ev1\/reopen$/, () => {
        done = false;
        return {};
      }],
    ]);
    fireEvent.click(tid('nav-calendar'));
    await waitFor(() => expect((tid('event-timezone') as HTMLInputElement).value).toBe('Europe/Paris'));
    type('event-title', 'Board');
    type('event-start', '2026-03-29T02:30');
    fireEvent.change(tid('event-freq'), { target: { value: 'weekly' } });
    type('event-count', '3');
    type('event-reminders', '60, 1440');
    click('event-add');
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/events'))).toBe(true));
    expect(calls[0].body).toEqual({
      title: 'Board', kind: 'meeting', start: '2026-03-29T02:30', timezone: 'Europe/Paris', durationMinutes: 60, entityId: null,
      recurrence: { freq: 'weekly', interval: 1, until: null, count: 3 }, reminders: [60, 1440],
    });
    type('cal-from', '2026-03-01');
    type('cal-to', '2026-04-01');
    click('cal-show');
    await waitFor(() => expect(screen.getAllByTestId('cal-item')).toHaveLength(2));
    expect(calls.find((c) => c.path.includes('/calendar'))!.path).toContain('from=2026-03-01T00%3A00%3A00.000Z');
    expect(screen.getAllByTestId('cal-local')[0].textContent).toBe('2026-03-29T02:30 Europe/Paris');
    expect(screen.getAllByTestId('cal-utc')[0].textContent).toBe('2026-03-29T01:30:00.000Z');
    expect(screen.getAllByTestId('cal-item')[1].textContent).toContain('Bill');
    expect(screen.getAllByTestId('cal-complete')).toHaveLength(1);
    click('cal-complete');
    await screen.findByTestId('cal-reopen');
    click('cal-reopen');
    await screen.findByTestId('cal-complete');
    type('event-reminders', 'x');
    click('event-add');
    expect((await screen.findByTestId('form-error')).textContent).toContain('VALIDATION');
    expect(parseReminders('')).toEqual([]);
  });
});

describe('legal', () => {
  it('asks questions and books lawyers', async () => {
    let bookings: any[] = [];
    const { calls } = await setup([
      ['GET', /\/legal\/consultations$/, () => []],
      ['GET', /\/legal\/norms\?jurisdiction=ru/, () => [{ id: 'ru.gk.1111', jurisdiction: 'ru', title: 'ГК РФ ст. 1111. Основания наследования', keywords: [] }]],
      ['GET', /\/legal\/norms\?jurisdiction=fr/, () => []],
      ['GET', /\/legal\/lawyers$/, () => [{ id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 }]],
      ['GET', /\/legal\/bookings$/, () => bookings],
      ['POST', /\/legal\/consultations$/, (r) => ({ id: 'q1', question: r.body.question, jurisdiction: 'ru', status: 'answered', answer: 'See [ru.gk.1111]', citations: ['ru.gk.1111'], invalidCitations: [], norms: ['ru.gk.1111'], disclaimer: 'Это не юридическая консультация.' })],
      ['GET', /\/slots\?date=/, () => ['2026-12-14T08:00:00.000Z', '2026-12-14T08:30:00.000Z']],
      ['POST', /\/legal\/bookings$/, (r) => {
        bookings = [{ id: 'bk1', lawyerId: 'paris-1', start: r.body.start, localStart: '2026-12-14T09:00', timezone: 'Europe/Paris', durationMinutes: 60, price: 40000, currency: 'EUR', status: 'booked', cancellationFee: null }];
        return bookings[0];
      }],
      ['POST', /\/legal\/bookings\/bk1\/cancel$/, () => {
        bookings = [{ ...bookings[0], status: 'canceled', cancellationFee: 20000 }];
        return bookings[0];
      }],
    ]);
    fireEvent.click(tid('nav-legal'));
    type('legal-question', 'Как наследство в России?');
    click('legal-ask');
    await screen.findByTestId('legal-consultation');
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ question: 'Как наследство в России?', jurisdiction: null });
    expect(tid('legal-status').textContent).toBe('answered');
    expect(tid('legal-citation').textContent).toContain('ru.gk.1111');
    expect(tid('legal-citation').textContent).toContain('Основания наследования');
    expect(tid('legal-disclaimer').textContent).not.toBe('');
    type('lawyer-date', '2026-12-14');
    click('lawyer-slots-show');
    await waitFor(() => expect(screen.getAllByTestId('lawyer-slot')).toHaveLength(2));
    expect(screen.getAllByTestId('lawyer-slot')[0].textContent).toBe('09:00');
    click('booking-create');
    await waitFor(() => expect(tid('form-error').textContent).toContain('VALIDATION'));
    fireEvent.click(screen.getAllByTestId('lawyer-slot')[0]);
    type('booking-duration', '60');
    click('booking-create');
    await screen.findByTestId('booking-row');
    expect(tid('booking-price').textContent).toBe('400.00');
    expect(tid('booking-status').textContent).toBe('booked');
    click('booking-cancel');
    await screen.findByTestId('booking-fee');
    expect(tid('booking-fee').textContent).toBe('200.00');
    expect(localHHMM('2026-07-01T12:00:00Z', 'Europe/Moscow')).toBe('15:00');
    expect(localHHMM('2026-07-01T12:00:00Z', 'Bad/Zone')).toBe('12:00');
  });
});

describe('navigation', () => {
  it('opens every screen', async () => {
    await setup([]);
    for (const id of ['categories', 'transactions', 'budgets', 'reports', 'import', 'billing', 'entities', 'assets', 'performance', 'payables', 'forecast', 'tax', 'accounting', 'documents', 'calendar', 'legal', 'accounts']) {
      await act(async () => {
        fireEvent.click(tid(`nav-${id}`));
      });
      expect(tid(`nav-${id}`).className).toBe('active');
    }
    within(document.body).getByTestId('sync-now');
  });
});

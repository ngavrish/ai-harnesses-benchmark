import { describe, expect, it, vi } from 'vitest';
import { fireEvent, waitFor, within } from '@testing-library/react';
import { installFakeServer, type FakeServer } from '../../test/fakeServer';
import { click, flush, renderShell, selectLabel, tid, tids, type } from '../../test/helpers';
import { structureRows } from './Entities';
import { buildEvent } from './Calendar';
import { fundMetricsText } from './Assets';

function crud(srv: FakeServer, path: string, initial: Record<string, unknown>[] = [], defaults: Record<string, unknown> = {}) {
  const items = [...initial];
  srv.on('GET', new RegExp(`/${path}$`), () => ({ body: items }));
  srv.on('POST', new RegExp(`/${path}$`), ({ body }) => {
    const it = { id: `${path}-${items.length + 1}`, version: 1, ...defaults, ...(body as object) };
    items.push(it);
    return { status: 201, body: it };
  });
  srv.on('DELETE', new RegExp(`/${path}/[^/]+$`), ({ path: p }) => {
    const id = p.split('/').pop();
    const i = items.findIndex((x) => x.id === id);
    if (i >= 0) items.splice(i, 1);
    return { status: 204 };
  });
  return items;
}

async function seedAccount() {
  type('account-name', 'Cash');
  click('account-add');
  await flush();
}

describe('Family Office screens', () => {
  it('entities: add, ownership, structure, networth', async () => {
    const srv = installFakeServer();
    crud(srv, 'entities', [
      { id: 'e1', name: 'Alice', type: 'individual', taxId: null },
      { id: 'e2', name: 'Holdco', type: 'llc', taxId: null },
      { id: 'e3', name: 'Sub', type: 'llc', taxId: null },
    ]);
    const owns = crud(srv, 'ownerships');
    srv.on('GET', /\/structure$/, () => ({
      body: {
        asOf: '2026-01-01',
        entities: [
          { id: 'e1', name: 'Alice', type: 'individual', owners: [] },
          { id: 'e2', name: 'Holdco', type: 'llc', owners: [{ ownerId: 'e1', percent: '60' }] },
          { id: 'e3', name: 'Sub', type: 'llc', owners: [{ ownerId: 'e2', percent: '50' }] },
        ],
      },
    }));
    srv.on('GET', /\/networth$/, () => ({
      body: { entityId: 'e1', asOf: '2026-01-01', direct: 100, total: 12345, holdings: [{ entityId: 'e2', effectivePercent: '60.000000', value: 5 }] },
    }));
    renderShell();
    await flush();
    click('nav-entities');
    await waitFor(() => expect(tids('entity-row')).toHaveLength(3));
    type('entity-name', 'Trust');
    selectLabel('entity-type', 'trust');
    type('entity-taxid', '123');
    click('entity-add');
    await waitFor(() => expect(tids('entity-row')).toHaveLength(4));
    selectLabel('own-owner', 'Alice');
    selectLabel('own-owned', 'Holdco');
    type('own-percent', '60');
    type('own-from', '2026-01-01');
    click('own-add');
    await waitFor(() => expect(owns).toHaveLength(1));
    expect(owns[0]).toMatchObject({ ownerId: 'e1', ownedId: 'e2', percent: '60', from: '2026-01-01', to: null });
    click('structure-show');
    await waitFor(() => expect(tids('structure-row')).toHaveLength(3));
    expect(tids('structure-percent')[2].textContent).toBe('30.000000');
    fireEvent.click(tids('entity-row')[0]);
    await waitFor(() => expect(tid('entity-networth').textContent).toBe('123.45'));
    click('entity-delete', 3);
    await waitFor(() => expect(tids('entity-row')).toHaveLength(3));
  });

  it('structure rows relative to a root or multiple owners', () => {
    const ents = [
      { id: 'a', name: 'A', type: 'individual', owners: [] },
      { id: 'd', name: 'D', type: 'individual', owners: [] },
      { id: 'x', name: 'X', type: 'llc', owners: [{ ownerId: 'a', percent: '25.5' }, { ownerId: 'd', percent: '10' }] },
    ];
    expect(structureRows(ents, null)[2].percent).toBe('A 25.500000; D 10.000000');
    expect(structureRows(ents, 'a').map((r) => r.percent)).toEqual(['100.000000', '0.000000', '25.500000']);
  });

  it('assets: add fund, value, valuation, flows, metrics', async () => {
    const srv = installFakeServer();
    crud(srv, 'entities');
    crud(srv, 'assets', [{ id: 'f1', name: 'Fund', kind: 'private_fund', currency: 'USD', acquisitionCost: 100, commitment: 1000 }]);
    const vals = crud(srv, 'valuations');
    const flows = crud(srv, 'fundflows');
    srv.on('GET', /\/assets\/[^/]+\/value$/, () => ({ body: { assetId: 'f1', value: 250000, held: true, gain: 0 } }));
    srv.on('GET', /\/assets\/[^/]+\/fund$/, () => ({
      body: { called: 1, fees: 0, paidIn: 1, distributed: 0, unfunded: 0, nav: 0, dpi: '0.5000', rvpi: null, tvpi: '1.2000', irr: '0.1234' },
    }));
    renderShell();
    await flush();
    click('nav-assets');
    await waitFor(() => expect(tid('asset-value').textContent).toBe('2500.00'));
    type('asset-name', 'Flat');
    type('asset-cost', 'x');
    click('asset-add');
    await waitFor(() => expect(tid('form-error').textContent).toContain('VALIDATION'));
    type('asset-cost', '1000');
    click('asset-add');
    await waitFor(() => expect(tids('asset-row')).toHaveLength(2));
    fireEvent.click(tids('asset-row')[0]);
    await waitFor(() => expect(tid('fund-metrics').textContent).toContain('DPI 0.5000'));
    expect(tid('fund-metrics').textContent).toContain('IRR 0.1234');
    type('valuation-value', '2000');
    click('valuation-add');
    await waitFor(() => expect(vals).toHaveLength(1));
    type('fundflow-amount', '500');
    selectLabel('fundflow-type', 'distribution');
    click('fundflow-add');
    await waitFor(() => expect(flows).toHaveLength(1));
    expect(flows[0]).toMatchObject({ assetId: 'f1', type: 'distribution', amount: 50000 });
    expect(fundMetricsText({ dpi: null, tvpi: null, rvpi: null, irr: null } as never)).toBe('DPI — TVPI — RVPI — IRR —');
  });

  it('performance and forecast', async () => {
    const srv = installFakeServer();
    srv.on('GET', /\/performance$/, () => ({
      body: { accountId: 'a', currency: 'USD', months: [{ month: '2026-01', bmv: 0, emv: 100, flows: 100, return: null }, { month: '2026-02', bmv: 100, emv: 110, flows: 0, return: '0.100000' }], twr: null, irr: '0.2000' },
    }));
    srv.on('GET', /\/forecast$/, () => ({
      body: {
        accountId: 'a', currency: 'USD', opening: 1000, closing: -500, min: { date: '2026-01-05', balance: -500 }, firstNegative: '2026-01-05',
        points: [{ date: '2026-01-05', balance: -500, events: [{ source: 'bill', id: 'b', amount: -1500 }] }],
      },
    }));
    renderShell();
    await flush();
    await seedAccount();
    click('nav-performance');
    click('perf-show');
    await waitFor(() => expect(tids('perf-row')).toHaveLength(2));
    expect(tids('perf-return').map((e) => e.textContent)).toEqual(['—', '0.100000']);
    expect(tid('perf-twr').textContent).toBe('—');
    expect(tid('perf-irr').textContent).toBe('0.2000');
    click('nav-forecast');
    click('fc-show');
    await waitFor(() => expect(tids('fc-point')).toHaveLength(1));
    expect(tid('fc-opening').textContent).toBe('10.00');
    expect(tid('fc-min').textContent).toBe('-5.00');
    expect(tid('fc-first-negative').textContent).toBe('2026-01-05');
    expect(tid('fc-balance').textContent).toBe('-5.00');
  });

  it('payables: vendors, bills, actions, policy', async () => {
    const srv = installFakeServer();
    crud(srv, 'vendors');
    const bills = crud(srv, 'bills', [], { status: 'draft' });
    const actions: string[] = [];
    srv.on('POST', /\/bills\/[^/]+\/[a-z]+$/, ({ path, body }) => {
      const act = path.split('/').pop()!;
      actions.push(`${act}:${JSON.stringify(body)}`);
      const next: Record<string, string> = { submit: 'pending', approve: 'approved', reject: 'rejected', cancel: 'canceled', pay: 'paid' };
      bills[0].status = next[act];
      return { body: bills[0] };
    });
    let policy = { rules: [] as unknown[] };
    srv.on('GET', /\/approval-policy$/, () => ({ body: policy }));
    srv.on('PUT', /\/approval-policy$/, ({ body }) => {
      policy = body as typeof policy;
      return { body: policy };
    });
    renderShell();
    await flush();
    await seedAccount();
    click('nav-categories');
    type('category-name', 'Services');
    click('category-add');
    click('nav-payables');
    type('vendor-name', 'ACME');
    type('vendor-country', 'fr');
    click('vendor-add');
    await waitFor(() => expect(tids('vendor-row')).toHaveLength(1));
    type('bill-number', 'INV-1');
    type('bill-amount', '-5');
    click('bill-add');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    type('bill-amount', '120');
    click('bill-add');
    await waitFor(() => expect(tids('bill-row')).toHaveLength(1));
    expect(bills[0]).toMatchObject({ number: 'INV-1', amount: 12000, vendorId: 'vendors-1' });
    click('bill-submit');
    await waitFor(() => expect(tid('bill-status').textContent).toBe('pending'));
    type('bill-reject-reason', 'no');
    click('bill-reject');
    await waitFor(() => expect(tid('bill-status').textContent).toBe('rejected'));
    bills[0].status = 'approved';
    fireEvent.click(tid('bill-filter-overdue'));
    await flush(10);
    fireEvent.click(tid('bill-filter-overdue'));
    await waitFor(() => expect(tids('bill-pay')).toHaveLength(1));
    type('bill-pay-date', '2026-02-01');
    click('bill-pay');
    await waitFor(() => expect(tid('bill-status').textContent).toBe('paid'));
    expect(actions).toContain('pay:{"date":"2026-02-01"}');
    type('policy-min', '100');
    type('policy-approvals', '2');
    click('policy-add-rule');
    click('policy-save');
    await waitFor(() => expect(policy.rules).toEqual([{ minAmount: 10000, approvals: 2 }]));
  });

  it('tax calculators', async () => {
    const srv = installFakeServer();
    let last: unknown = null;
    srv.on('POST', /\/tax\/ru\/ndfl$/, ({ body }) => {
      last = body;
      return { body: { total: 31200000, main: { tax: 31200000 }, investment: { tax: 0 }, basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 52 п. 6'] } };
    });
    srv.on('POST', /\/tax\/fr\/ir$/, ({ body }) => {
      last = body;
      return { body: { net: 1234, gross: 1300, decote: 66, capApplied: true, basis: ['CGI art. 197 I 1'] } };
    });
    srv.on('POST', /\/tax\/fr\/ifi$/, ({ body }) => {
      last = body;
      return { status: 422, body: { error: { code: 'UNSUPPORTED_YEAR' } } };
    });
    renderShell();
    await flush();
    click('nav-tax');
    type('tax-ndfl-main', '2400000');
    click('tax-calc');
    await waitFor(() => expect(tid('tax-result').textContent).toBe('312000'));
    expect(last).toEqual({ year: 2026, resident: true, main: 240000000, investment: 0 });
    expect(tid('tax-basis').children).toHaveLength(2);
    click('tax-tab-ir');
    type('tax-ir-income', '50000');
    selectLabel('tax-ir-situation', 'couple');
    type('tax-ir-parts', '2');
    click('tax-calc');
    await waitFor(() => expect(tid('tax-result').textContent).toBe('1234'));
    expect(last).toEqual({ year: 2025, income: 50000, situation: 'couple', parts: '2' });
    click('tax-tab-ifi');
    type('tax-ifi-asset-value', '1000000');
    fireEvent.click(tid('tax-ifi-asset-main'));
    click('tax-ifi-asset-add');
    type('tax-ifi-asset-value', '900000');
    type('tax-ifi-debts', '100');
    click('tax-calc');
    await waitFor(() => expect(tid('form-error').textContent).toContain('UNSUPPORTED_YEAR'));
    expect(last).toEqual({ year: 2026, assets: [{ value: 1000000, mainResidence: true }, { value: 900000, mainResidence: false }], debts: 100 });
  });

  it('accounting: books, entries, reports, consolidation', async () => {
    const srv = installFakeServer();
    crud(srv, 'entities', [{ id: 'e2', name: 'Holdco', type: 'llc', taxId: '732829320' }]);
    let books: unknown = null;
    srv.on('GET', /\/books$/, () => (books ? { body: books } : { status: 404, body: { error: { code: 'NOT_FOUND' } } }));
    srv.on('PUT', /\/books$/, ({ body }) => {
      books = { entityId: 'e2', closedYears: [], ...(body as object) };
      return { body: books };
    });
    srv.on('GET', /\/chart$/, () => ({ body: [{ code: '512', name: 'Banques', custom: false }] }));
    srv.on('POST', /\/chart$/, () => ({ status: 201, body: {} }));
    const entries = crud(srv, 'entries');
    srv.on('POST', /\/reverse$/, () => ({ status: 409, body: { error: { code: 'ALREADY_REVERSED' } } }));
    srv.on('GET', /\/trial-balance$/, () => ({
      body: {
        rows: [{ code: '512', name: 'Banques', openingDebit: 0, openingCredit: 0, debit: 1000, credit: 0, closingDebit: 1000, closingCredit: 0 }],
        totals: { openingDebit: 0, openingCredit: 0, debit: 1000, credit: 1000, closingDebit: 1000, closingCredit: 1000 },
      },
    }));
    srv.on('GET', /\/income-statement$/, () => ({ body: { year: 2026, revenue: 500, expenses: 200, result: 300 } }));
    srv.on('POST', /\/close-year$/, () => ({ body: { year: 2026, entries: [{}] } }));
    srv.on('GET', /\/vat$/, () => ({ body: { collected: 300, deductible: 100, net: 200 } }));
    srv.on('GET', /\/fec$/, () => ({ raw: 'JournalCode|x\r\n', headers: { 'content-disposition': 'attachment; filename="732829320FEC20261231.txt"' } }));
    srv.on('GET', /\/consolidation$/, () => ({
      body: { parentId: 'e2', year: 2026, perimeter: [{ entityId: 'e2', interest: '100.000000' }], accounts: [{ code: '512', balance: 1000 }], intercompany: [{ a: 'e2', b: 'e3', difference: 5 }], minorityInterests: [], totalMinority: 4200 },
    }));
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
    renderShell();
    await flush();
    click('nav-accounting');
    await waitFor(() => expect(tid('acc-entity').textContent).toContain('Holdco'));
    selectLabel('acc-framework', 'fr');
    type('acc-currency', 'eur');
    click('acc-books-save');
    await waitFor(() => expect(tids('je-post')).toHaveLength(1));
    type('acc-chart-code', '5121');
    type('acc-chart-name', 'Bank 2');
    click('acc-chart-add');
    type('je-label', 'Capital');
    type('je-piece', 'P1');
    type('je-line-account', '512', 0);
    type('je-line-debit', '10', 0);
    type('je-line-account', '101', 1);
    type('je-line-credit', '10', 1);
    click('je-line-add');
    click('je-post');
    await waitFor(() => expect(entries).toHaveLength(1));
    expect(entries[0]).toMatchObject({ label: 'Capital', pieceRef: 'P1', journal: 'OD' });
    expect((entries[0].lines as unknown[]).length).toBe(2);
    await waitFor(() => expect(tids('je-row')).toHaveLength(1));
    click('je-reverse');
    await waitFor(() => expect(tid('form-error').textContent).toContain('ALREADY_REVERSED'));
    click('tb-show');
    await waitFor(() => expect(tids('tb-row')).toHaveLength(1));
    expect(tid('tb-totals').textContent).toContain('10.00');
    click('vat-show');
    await waitFor(() => expect(tid('vat-net').textContent).toBe('2.00'));
    click('is-show');
    await waitFor(() => expect(tid('is-result').textContent).toContain('3.00'));
    click('close-year-run');
    await waitFor(() => expect(tid('close-year-result').textContent).toContain('2026'));
    click('fec-download');
    await flush(10);
    click('cons-show');
    await waitFor(() => expect(tid('cons-minority').textContent).toBe('42.00'));
    expect(tids('cons-account-row')).toHaveLength(1);
  });

  it('documents: upload, versions, hold, delete', async () => {
    const srv = installFakeServer();
    crud(srv, 'entities');
    const docs = crud(srv, 'documents');
    srv.on('PUT', /\/content$/, () => {
      docs[0].version = 2;
      return { body: docs[0] };
    });
    srv.on('PATCH', /\/documents\/[^/]+$/, ({ body }) => {
      Object.assign(docs[0], body);
      return { body: docs[0] };
    });
    srv.on('GET', /\/versions$/, () => ({ body: [{ version: 1, size: 5, sha256: 'x', mime: 'text/plain', createdAt: 't' }] }));
    srv.on('GET', /\/content$/, () => ({ raw: 'hello' }));
    srv.on('DELETE', /\/documents\/[^/]+$/, () => ({ status: 409, body: { error: { code: 'LEGAL_HOLD' } } }));
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
    renderShell();
    await flush();
    click('nav-documents');
    click('doc-upload');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    const file = new File(['hello'], 'a.txt', { type: 'text/plain' });
    fireEvent.change(tid('doc-file'), { target: { files: [file] } });
    click('doc-upload');
    await waitFor(() => expect(tids('doc-row')).toHaveLength(1));
    expect(docs[0]).toMatchObject({ name: 'a.txt', folder: '/', mime: 'text/plain', content: 'aGVsbG8=', entityId: null });
    fireEvent.click(tid('doc-row'));
    await waitFor(() => expect(tids('doc-version-row')).toHaveLength(1));
    fireEvent.change(tid('doc-file'), { target: { files: [file] } });
    click('doc-new-version');
    await waitFor(() => expect(tid('doc-version').textContent).toBe('2'));
    click('doc-hold');
    await waitFor(() => expect(docs[0].legalHold).toBe(true));
    click('doc-download');
    click('doc-delete');
    await waitFor(() => expect(tid('form-error').textContent).toContain('LEGAL_HOLD'));
  });

  it('calendar: add event, show feed, complete', async () => {
    const srv = installFakeServer();
    const events = crud(srv, 'events');
    let done = false;
    srv.on('GET', /\/calendar$/, () => ({
      body: [
        { source: 'event', id: 'events-1', title: 'Tax', kind: 'deadline', occurrence: 0, localStart: '2026-03-29T02:30', timezone: 'Europe/Paris', startUtc: '2026-03-29T01:30:00.000Z', endUtc: '2026-03-29T01:30:00.000Z', done },
        { source: 'bill', id: 'b1', title: 'Bill INV-1', kind: 'deadline', occurrence: 0, localStart: '2026-03-30T09:00', timezone: 'UTC', startUtc: '2026-03-30T09:00:00.000Z', endUtc: '2026-03-30T09:00:00.000Z', done: false },
      ],
    }));
    srv.on('POST', /\/(complete|reopen)$/, ({ path }) => {
      done = path.endsWith('complete');
      return { body: {} };
    });
    renderShell();
    await flush();
    click('nav-calendar');
    expect((tid('event-timezone') as HTMLInputElement).value).toBe('UTC');
    type('event-title', 'Tax');
    type('event-start', '2026-03-29T02:30');
    type('event-timezone', 'Europe/Paris');
    selectLabel('event-freq', 'monthly');
    type('event-count', '3');
    type('event-reminders', '60, 1440');
    click('event-add');
    await waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toMatchObject({ title: 'Tax', kind: 'deadline', durationMinutes: 0, recurrence: { freq: 'monthly', interval: 1, count: 3, until: null }, reminders: [60, 1440] });
    type('cal-from', '2026-03-01');
    type('cal-to', '2026-04-01');
    click('cal-show');
    await waitFor(() => expect(tids('cal-item')).toHaveLength(2));
    expect(tids('cal-local')[0].textContent).toBe('2026-03-29T02:30 Europe/Paris');
    expect(tids('cal-utc')[0].textContent).toBe('2026-03-29T01:30:00.000Z');
    expect(tids('cal-item')[1].textContent).toContain('Bill');
    expect(within(tids('cal-item')[1]).queryAllByTestId('cal-complete')).toHaveLength(0);
    click('cal-complete');
    await waitFor(() => expect(tids('cal-reopen')).toHaveLength(1));
    expect(buildEvent({ title: '', kind: 'task', start: '', timezone: '', duration: 'x', freq: 'none', interval: '', count: '', until: '', reminders: '' }).ok).toBe(false);
  });

  it('legal: consult, slots, book, cancel', async () => {
    const srv = installFakeServer();
    srv.on('GET', /\/legal\/consultations$/, () => ({ body: [] }));
    srv.on('GET', /\/legal\/norms$/, ({ query }) => ({
      body: query.get('jurisdiction') === 'ru' ? [{ id: 'ru.gk.1111', jurisdiction: 'ru', title: 'ГК РФ ст. 1111. Основания наследования' }] : [],
    }));
    srv.on('GET', /\/legal\/lawyers$/, () => ({
      body: [{ id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris', currency: 'EUR', hourlyRate: 40000 }],
    }));
    srv.on('POST', /\/legal\/consultations$/, () => ({
      status: 201,
      body: { id: 'c1', question: 'q', jurisdiction: 'ru', status: 'answered', answer: 'See [ru.gk.1111]', citations: ['ru.gk.1111'], invalidCitations: [], disclaimer: 'Это не юридическая консультация.' },
    }));
    srv.on('GET', /\/slots$/, () => ({ body: ['2026-03-10T08:00:00.000Z', '2026-03-10T08:30:00.000Z'] }));
    const bookings: Record<string, unknown>[] = [];
    srv.on('GET', /\/legal\/bookings$/, () => ({ body: bookings }));
    srv.on('POST', /\/legal\/bookings$/, ({ body }) => {
      bookings.push({ id: 'bk1', lawyerId: 'paris-1', ...(body as object), localStart: '2026-03-10T09:30', timezone: 'Europe/Paris', price: 40000, currency: 'EUR', status: 'booked', cancellationFee: null });
      return { status: 201, body: bookings[0] };
    });
    srv.on('POST', /\/cancel$/, () => {
      Object.assign(bookings[0], { status: 'canceled', cancellationFee: 20000 });
      return { body: bookings[0] };
    });
    renderShell();
    await flush();
    click('nav-legal');
    type('legal-question', 'Наследство в России');
    click('legal-ask');
    await waitFor(() => expect(tids('legal-consultation')).toHaveLength(1));
    expect(tid('legal-status').textContent).toBe('answered');
    expect(tid('legal-citation').textContent).toContain('ru.gk.1111 ГК РФ ст. 1111');
    expect(tid('legal-disclaimer').textContent).toContain('не юридическая');
    click('booking-create');
    await waitFor(() => expect(tid('form-error').textContent).toContain('VALIDATION'));
    click('lawyer-slots-show');
    await waitFor(() => expect(tids('lawyer-slot')).toHaveLength(2));
    expect(tids('lawyer-slot').map((s) => s.textContent)).toEqual(['09:00', '09:30']);
    click('lawyer-slot', 1);
    click('booking-create');
    await waitFor(() => expect(tids('booking-row')).toHaveLength(1));
    expect(bookings[0]).toMatchObject({ start: '2026-03-10T08:30:00.000Z', durationMinutes: 60 });
    expect(tid('booking-price').textContent).toBe('400.00');
    click('booking-cancel');
    await waitFor(() => expect(tid('booking-fee').textContent).toBe('200.00'));
    expect(tid('booking-status').textContent).toBe('canceled');
  });

  it('FO screens show form-error when offline', async () => {
    const srv = installFakeServer();
    renderShell();
    await flush();
    srv.online = false;
    click('nav-entities');
    await waitFor(() => expect(tid('form-error').textContent).toContain('NETWORK_ERROR'));
  });
});

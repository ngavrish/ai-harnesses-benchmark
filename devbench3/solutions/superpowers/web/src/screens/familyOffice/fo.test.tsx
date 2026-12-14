import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedIn, renderApp } from '../../test/helpers';
import { localTime } from './Legal';
import { fileToBase64 } from './Documents';
import { rootEntity } from './Entities';

const tid = (id: string) => screen.getByTestId(id);

describe('family office screens', () => {
  it('entities: add, ownership, structure, networth', async () => {
    const { server } = loggedIn({ screen: 'entities' });
    const ents: any[] = [{ id: 'e1', name: 'Me', type: 'individual' }, { id: 'e2', name: 'Holdco', type: 'llc' }];
    const posts: any[] = [];
    server.on('GET', /\/entities$/, () => ({ body: ents }));
    server.on('GET', /\/ownerships$/, () => ({ body: [{ id: 'o1', ownerId: 'e1', ownedId: 'e2', percent: '60', from: '2026-01-01', to: null }] }));
    server.on('POST', /\/entities$/, (r) => {
      ents.push({ id: 'e3', ...r.body });
      return { status: 201, body: ents[2] };
    });
    server.on('POST', /\/ownerships$/, (r) => {
      posts.push(r.body);
      return server.error(409, 'OWNERSHIP_EXCEEDS');
    });
    server.on('GET', /\/networth$/, () => ({ body: { total: 12345, direct: 100, holdings: [{ entityId: 'e2', effectivePercent: '60.000000', value: 1 }] } }));
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(screen.getAllByTestId('entity-row')).toHaveLength(2));
    await user.type(tid('entity-name'), 'Trust');
    await user.selectOptions(tid('entity-type'), 'trust');
    await user.click(tid('entity-add'));
    await waitFor(() => expect(screen.getAllByTestId('entity-row')).toHaveLength(3));
    await user.type(tid('own-percent'), '50');
    await user.click(tid('own-add'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('OWNERSHIP_EXCEEDS');
    expect(posts[0]).toMatchObject({ ownerId: 'e1', ownedId: 'e2', percent: '50' });
    await user.click(screen.getAllByTestId('entity-row')[0]);
    expect(await screen.findByTestId('entity-networth')).toHaveTextContent('123.45');
    await user.click(tid('structure-show'));
    expect(await screen.findByTestId('structure-row')).toHaveTextContent('Holdco');
    expect(tid('structure-percent')).toHaveTextContent('60.000000');
  });

  it('assets: add fund, valuation, flows, metrics', async () => {
    const { server } = loggedIn({ screen: 'assets' });
    const assets: any[] = [{ id: 's1', name: 'Fund', kind: 'private_fund', currency: 'USD' }];
    server.on('GET', /\/assets$/, () => ({ body: assets }));
    server.on('GET', /\/value$/, () => ({ body: { value: 50000 } }));
    server.on('GET', /\/fund$/, () => ({ body: { dpi: '0.5000', tvpi: '1.2000', irr: '0.1000', paidIn: 1, nav: 2 } }));
    server.on('POST', /\/assets$/, (r) => {
      assets.push({ id: 's2', ...r.body });
      return { status: 201, body: {} };
    });
    server.on('POST', /\/valuations$/, () => ({ status: 201, body: {} }));
    server.on('POST', /\/fundflows$/, () => ({ status: 201, body: {} }));
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByTestId('asset-value')).toHaveTextContent('500.00');
    await user.type(tid('asset-name'), 'House');
    await user.type(tid('asset-cost'), '1000');
    await user.click(tid('asset-add'));
    await waitFor(() => expect(screen.getAllByTestId('asset-row')).toHaveLength(2));
    await user.click(screen.getAllByTestId('asset-row')[0]);
    expect(await screen.findByTestId('fund-metrics')).toHaveTextContent('DPI 0.5000');
    await user.type(tid('valuation-value'), '10');
    await user.click(tid('valuation-add'));
    await user.type(tid('fundflow-amount'), '10');
    await user.click(tid('fundflow-add'));
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/fundflows'))).toBe(true));
    expect(screen.queryByTestId('form-error')).toBeNull();
  });

  it('performance and forecast', async () => {
    const { server } = loggedIn({ screen: 'performance' });
    server.put('account', { id: 'a1', name: 'Cash', currency: 'USD', openingBalance: 0 });
    server.on('GET', /\/performance$/, () => ({ body: { months: [{ month: '2026-01', bmv: 0, emv: 1, flows: 0, return: null }], twr: null, irr: '0.1000' } }));
    server.on('GET', /\/forecast$/, () => ({
      body: { opening: 100, closing: -50, min: { date: '2026-01-02', balance: -50 }, firstNegative: '2026-01-02', points: [{ date: '2026-01-02', balance: -50, events: [{ source: 'bill', id: 'b', amount: -150 }] }] },
    }));
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(within(tid('perf-account')).getAllByRole('option')).toHaveLength(1));
    await user.click(tid('perf-show'));
    expect(await screen.findByTestId('perf-return')).toHaveTextContent('—');
    expect(tid('perf-irr')).toHaveTextContent('0.1000');
    await user.click(tid('nav-forecast'));
    await user.click(tid('fc-show'));
    expect(await screen.findByTestId('fc-first-negative')).toHaveTextContent('2026-01-02');
    expect(tid('fc-balance')).toHaveTextContent('-0.50');
    expect(tid('fc-opening')).toHaveTextContent('1.00');
  });

  it('payables: vendors, bills, actions, policy', async () => {
    const { server } = loggedIn({ screen: 'payables' });
    server.put('account', { id: 'a1', name: 'Cash', currency: 'USD', openingBalance: 0 });
    server.put('category', { id: 'c1', name: 'Rent', kind: 'expense' });
    const bills: any[] = [
      { id: 'b1', number: 'N1', amount: 1000, status: 'draft', dueDate: '2026-01-01' },
      { id: 'b2', number: 'N2', amount: 1000, status: 'pending', dueDate: '2026-01-01' },
      { id: 'b3', number: 'N3', amount: 1000, status: 'approved', dueDate: '2026-01-01' },
    ];
    const actions: string[] = [];
    server.on('GET', /\/vendors$/, () => ({ body: [{ id: 'v1', name: 'ACME', country: 'FR', iban: null }] }));
    server.on('GET', /\/bills$/, () => ({ body: bills }));
    server.on('GET', /\/approval-policy$/, () => ({ body: { rules: [] } }));
    server.on('PUT', /\/approval-policy$/, (r) => ({ body: r.body }));
    server.on('POST', /\/vendors$/, () => ({ status: 201, body: {} }));
    server.on('POST', /\/bills$/, (r) => {
      expect(r.body).toMatchObject({ vendorId: 'v1', accountId: 'a1', categoryId: 'c1', amount: 1250 });
      return { status: 201, body: {} };
    });
    server.on('POST', /\/bills\/[^/]+\/\w+$/, (r) => {
      actions.push(r.path.split('/').slice(-1)[0]);
      return { body: {} };
    });
    const user = userEvent.setup();
    renderApp();
    await waitFor(() => expect(screen.getAllByTestId('bill-row')).toHaveLength(3));
    await user.type(tid('vendor-name'), 'X');
    await user.click(tid('vendor-add'));
    await waitFor(() => expect(within(tid('bill-account')).getAllByRole('option')).toHaveLength(1));
    await user.type(tid('bill-number'), 'N9');
    await user.type(tid('bill-amount'), '12.50');
    await user.click(tid('bill-add'));
    await user.click(tid('bill-submit'));
    await user.click(tid('bill-approve'));
    await user.type(tid('bill-reject-reason'), 'no');
    await user.click(tid('bill-reject'));
    await user.click(tid('bill-pay'));
    await user.click(screen.getAllByTestId('bill-cancel')[0]);
    await waitFor(() => expect(actions).toEqual(['submit', 'approve', 'reject', 'pay', 'cancel']));
    await user.click(tid('bill-filter-overdue'));
    await waitFor(() => expect(server.calls.some((c) => c.path.includes('overdue=true'))).toBe(true));
    await user.type(tid('policy-min'), '100');
    await user.click(tid('policy-add-rule'));
    await user.click(tid('policy-save'));
    await waitFor(() => expect(server.calls.some((c) => c.method === 'PUT' && c.body.rules[0].minAmount === 10000)).toBe(true));
  });

  it('tax calculators', async () => {
    const { server } = loggedIn({ screen: 'tax' });
    server.on('POST', /ndfl$/, (r) => {
      expect(r.body).toMatchObject({ year: 2026, resident: true, main: 300000000, investment: 0 });
      return { body: { total: 39000000, basis: ['НК РФ ст. 224 п. 1', 'НК РФ ст. 52 п. 6'] } };
    });
    server.on('POST', /\/ir$/, () => ({ body: { net: 1234, basis: ['CGI art. 197 I 1'] } }));
    server.on('POST', /\/ifi$/, (r) => {
      expect(r.body.assets).toEqual([{ value: 2000000, mainResidence: true }, { value: 5, mainResidence: false }]);
      return { body: { tax: 777, basis: ['CGI art. 964'] } };
    });
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByTestId('tax-ndfl-main'), '3000000');
    await user.click(tid('tax-calc'));
    expect(await screen.findByTestId('tax-result')).toHaveTextContent('390000.00');
    expect(tid('tax-basis')).toHaveTextContent('НК РФ ст. 52 п. 6');
    await user.click(tid('tax-tab-ir'));
    await user.type(tid('tax-ir-income'), '50000');
    await user.selectOptions(tid('tax-ir-situation'), 'couple');
    await user.click(tid('tax-calc'));
    expect(await screen.findByTestId('tax-result')).toHaveTextContent('1234');
    await user.click(tid('tax-tab-ifi'));
    await user.type(tid('tax-ifi-asset-value'), '2000000');
    await user.click(tid('tax-ifi-asset-main'));
    await user.click(tid('tax-ifi-asset-add'));
    await user.type(tid('tax-ifi-asset-value'), '5');
    await user.click(tid('tax-calc'));
    expect(await screen.findByTestId('tax-result')).toHaveTextContent('777');
  });

  it('accounting: books, entries, reports, consolidation', async () => {
    const { server } = loggedIn({ screen: 'accounting' });
    const entries: any[] = [{ id: 'j1', number: 1, date: '2026-01-01', label: 'Opening', journal: 'OD' }];
    server.on('GET', /\/entities$/, () => ({ body: [{ id: 'e2', name: 'Holdco', type: 'llc' }] }));
    server.on('GET', /\/books$/, () => ({ body: { framework: 'fr', currency: 'EUR', closedYears: [] } }));
    server.on('PUT', /\/books$/, (r) => ({ body: { ...r.body, closedYears: [] } }));
    server.on('GET', /\/chart$/, () => ({ body: [{ code: '512', name: 'Banques' }] }));
    server.on('GET', /\/entries$/, () => ({ body: entries }));
    server.on('POST', /\/entries$/, (r) => {
      expect(r.body.lines).toEqual([
        { account: '512', debit: 1000, credit: 0 },
        { account: '101', debit: 0, credit: 1000 },
      ]);
      return server.error(422, 'UNBALANCED', { difference: 0 });
    });
    server.on('POST', /\/reverse$/, () => ({ status: 201, body: {} }));
    server.on('GET', /\/trial-balance$/, () => ({ body: { rows: [{ code: '512', name: 'Banques', openingDebit: 0, openingCredit: 0, debit: 1, credit: 0, closingDebit: 1, closingCredit: 0 }], totals: {} } }));
    server.on('GET', /\/vat$/, () => ({ body: { collected: 1, deductible: 0, net: 1 } }));
    server.on('GET', /\/income-statement$/, () => ({ body: { revenue: 1, expenses: 0, result: 1 } }));
    server.on('GET', /\/fec$/, () => ({ raw: 'a|b\r\n', headers: { 'Content-Type': 'text/plain' } }));
    server.on('POST', /\/close-year$/, () => ({ body: { entries: [] } }));
    server.on('GET', /\/consolidation$/, () => ({ body: { accounts: [{ code: '512', balance: 5 }], totalMinority: 7 } }));
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByTestId('je-row')).toHaveTextContent('Opening');
    await user.click(tid('acc-books-save'));
    const accs = screen.getAllByTestId('je-line-account');
    await user.type(accs[0], '512');
    await user.type(accs[1], '101');
    await user.type(screen.getAllByTestId('je-line-debit')[0], '10');
    await user.type(screen.getAllByTestId('je-line-credit')[1], '10');
    await user.click(tid('je-line-add'));
    await user.click(tid('je-post'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('UNBALANCED');
    await user.click(tid('je-reverse'));
    await user.click(tid('tb-show'));
    expect(await screen.findByTestId('tb-row')).toHaveTextContent('512');
    await user.click(tid('vat-show'));
    expect(await screen.findByTestId('vat-net')).toHaveTextContent('0.01');
    await user.click(tid('is-show'));
    expect(await screen.findByTestId('is-result')).toHaveTextContent('result 0.01');
    await user.click(tid('fec-download'));
    await user.click(tid('close-year-run'));
    await user.click(tid('cons-show'));
    expect(await screen.findByTestId('cons-minority')).toHaveTextContent('0.07');
    expect(tid('cons-account-row')).toHaveTextContent('512');
  });

  it('documents: upload, versions, hold, delete', async () => {
    const { server } = loggedIn({ screen: 'documents' });
    server.on('GET', /\/entities$/, () => ({ body: [] }));
    server.on('GET', /\/documents$/, () => ({ body: [{ id: 'd1', name: 'a.txt', version: 2, legalHold: false }] }));
    server.on('GET', /\/versions$/, () => ({ body: [{ version: 1, size: 3 }, { version: 2, size: 4 }] }));
    server.on('POST', /\/documents$/, (r) => {
      expect(r.body).toMatchObject({ name: 'n.txt', folder: '/', content: btoa('hello'), mime: 'text/plain' });
      return { status: 201, body: {} };
    });
    server.on('PUT', /\/content$/, () => ({ body: {} }));
    server.on('PATCH', /\/documents\/d1$/, () => ({ body: {} }));
    server.on('DELETE', /\/documents\/d1$/, () => server.error(409, 'LEGAL_HOLD'));
    server.on('GET', /\/content$/, () => ({ raw: 'hello' }));
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByTestId('doc-version')).toHaveTextContent('2');
    await user.click(tid('doc-upload'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('choose a file');
    await user.upload(tid('doc-file'), new File(['hello'], 'n.txt', { type: 'text/plain' }));
    await user.click(tid('doc-upload'));
    await waitFor(() => expect(screen.queryByTestId('form-error')).toBeNull());
    await user.click(tid('doc-new-version'));
    await user.click(tid('doc-row'));
    expect(await screen.findByTestId('doc-versions')).toHaveTextContent('v2');
    await user.click(tid('doc-hold'));
    await user.click(tid('doc-download'));
    await user.click(tid('doc-delete'));
    expect(await screen.findByTestId('form-error')).toHaveTextContent('LEGAL_HOLD');
    expect(await fileToBase64(new Blob(['hi']))).toBe('aGk=');
  });

  it('calendar: add event, show feed, complete', async () => {
    const { server } = loggedIn({ screen: 'calendar' });
    let body: any = null;
    server.on('POST', /\/events$/, (r) => {
      body = r.body;
      return { status: 201, body: {} };
    });
    server.on('GET', /\/calendar$/, () => ({
      body: [
        { source: 'event', id: 'ev1', title: 'Meet', kind: 'meeting', occurrence: 0, localStart: '2026-03-29T02:30', timezone: 'Europe/Paris', startUtc: '2026-03-29T01:30:00.000Z', done: false },
        { source: 'bill', id: 'b1', title: 'Bill N1', kind: 'deadline', occurrence: 0, localStart: '2026-03-30T09:00', timezone: 'UTC', startUtc: '2026-03-30T09:00:00.000Z', done: false },
      ],
    }));
    server.on('POST', /\/complete$/, () => ({ body: {} }));
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByTestId('event-title'), 'Meet');
    await user.selectOptions(tid('event-freq'), 'weekly');
    await user.type(tid('event-count'), '3');
    await user.type(tid('event-reminders'), '10, 60');
    await user.click(tid('event-add'));
    await waitFor(() => expect(body).toMatchObject({ title: 'Meet', recurrence: { freq: 'weekly', interval: 1, count: 3 }, reminders: [10, 60], timezone: 'UTC' }));
    await user.click(tid('cal-show'));
    const items = await screen.findAllByTestId('cal-item');
    expect(items[0]).toHaveTextContent('2026-03-29T02:30 Europe/Paris');
    expect(items[1]).toHaveTextContent('Bill N1');
    expect(screen.getAllByTestId('cal-complete')).toHaveLength(1);
    await user.click(tid('cal-complete'));
    await waitFor(() => expect(server.calls.some((c) => c.path.endsWith('/complete'))).toBe(true));
  });

  it('legal: ask, slots, booking, cancel', async () => {
    const { server } = loggedIn({ screen: 'legal' });
    const bookings: any[] = [];
    server.on('GET', /\/legal\/consultations$/, () => ({ body: [] }));
    server.on('GET', /\/legal\/lawyers$/, () => ({ body: [{ id: 'paris-1', name: 'Cabinet Paris 1', jurisdiction: 'fr', timezone: 'Europe/Paris' }] }));
    server.on('GET', /\/legal\/bookings$/, () => ({ body: bookings }));
    server.on('GET', /\/legal\/norms$/, () => ({ body: [{ id: 'fr.cc.912', title: 'Réserve héréditaire' }] }));
    server.on('POST', /\/legal\/consultations$/, () => ({
      status: 201,
      body: { id: 'q1', question: 'q', jurisdiction: 'fr', status: 'answered', answer: 'See', citations: ['fr.cc.912'], disclaimer: 'Ceci' },
    }));
    server.on('GET', /\/slots$/, () => ({ body: ['2026-12-10T08:00:00.000Z', '2026-12-10T08:30:00.000Z'] }));
    server.on('POST', /\/legal\/bookings$/, (r) => {
      expect(r.body).toMatchObject({ lawyerId: 'paris-1', start: '2026-12-10T08:30:00.000Z', durationMinutes: 60, consultationId: 'q1' });
      bookings.push({ id: 'k1', lawyerId: 'paris-1', localStart: '2026-12-10T09:30', timezone: 'Europe/Paris', price: 40000, currency: 'EUR', status: 'booked', cancellationFee: null });
      return { status: 201, body: {} };
    });
    server.on('POST', /\/cancel$/, () => {
      bookings[0] = { ...bookings[0], status: 'canceled', cancellationFee: 20000 };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderApp();
    await user.type(await screen.findByTestId('legal-question'), 'héritage en France');
    await user.click(tid('legal-ask'));
    expect(await screen.findByTestId('legal-citation')).toHaveTextContent('fr.cc.912 Réserve héréditaire');
    expect(tid('legal-status')).toHaveTextContent('answered');
    await user.click(tid('lawyer-slots-show'));
    const slots = await screen.findAllByTestId('lawyer-slot');
    expect(slots[0]).toHaveTextContent('09:00');
    await user.click(slots[1]);
    await user.clear(tid('booking-duration'));
    await user.type(tid('booking-duration'), '60');
    await user.click(tid('booking-create'));
    expect(await screen.findByTestId('booking-price')).toHaveTextContent('400.00');
    await user.click(tid('booking-cancel'));
    expect(await screen.findByTestId('booking-fee')).toHaveTextContent('200.00');
    expect(localTime('2026-07-01T10:00:00.000Z', 'Europe/Moscow')).toBe('13:00');
  });

  it('structure defaults to the root owner on the date', () => {
    const list = [{ id: 'a-child' }, { id: 'b-grand' }, { id: 'c-parent' }];
    const own = [
      { ownerId: 'c-parent', ownedId: 'a-child', from: '2020-01-01', to: null },
      { ownerId: 'a-child', ownedId: 'b-grand', from: '2020-01-01', to: null },
    ];
    expect(rootEntity(list, own, '2026-01-01')).toBe('c-parent');
    expect(rootEntity(list, own, '2019-01-01')).toBe('a-child');
    expect(rootEntity([], [], '2026-01-01')).toBeUndefined();
  });

  it.each(['calendar', 'tax', 'performance', 'forecast'])('shows form-error offline on %s without any click', async (scr) => {
    const { server } = loggedIn({ screen: scr });
    server.online = false;
    renderApp();
    expect(await screen.findByTestId('form-error')).toHaveTextContent('NETWORK');
  });

  it('shows form-error offline', async () => {
    const { server } = loggedIn({ screen: 'entities' });
    server.online = false;
    renderApp();
    expect(await screen.findByTestId('form-error')).toHaveTextContent('NETWORK');
  });
});

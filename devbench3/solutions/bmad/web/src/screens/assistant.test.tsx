import { describe, expect, it } from 'vitest';
import { waitFor } from '@testing-library/react';
import { installFakeServer } from '../test/fakeServer';
import { click, flush, renderShell, tid, tids, type } from '../test/helpers';

const sse = (events: [string, unknown][]) => events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');

describe('Assistant', () => {
  it('streams a reply with tools and confirms an action', async () => {
    const srv = installFakeServer();
    srv.on('GET', /\/assistant\/conversations$/, () => ({ body: [{ id: 'c0', createdAt: '2026-01-01T00:00:00Z' }] }));
    srv.on('GET', /\/assistant\/conversations\/c0$/, () => ({
      body: { id: 'c0', messages: [{ id: 'm0', role: 'user', text: 'old', toolCalls: [], pendingAction: null, stopReason: null }] },
    }));
    srv.on('POST', /\/assistant\/conversations$/, () => ({ status: 201, body: { id: 'c1', createdAt: '2026-01-02T00:00:00Z' } }));
    srv.on('POST', /\/messages$/, () => ({
      raw: sse([
        ['tool', { name: 'list_accounts', input: {}, isError: false }],
        ['delta', { text: 'Hello ' }],
        ['delta', { text: 'there' }],
        [
          'done',
          {
            message: {
              id: 'm2',
              role: 'assistant',
              text: 'Hello there',
              toolCalls: [{ name: 'list_accounts', input: {}, isError: false }],
              pendingAction: { id: 'act1', status: 'pending', input: {} },
              stopReason: 'end_turn',
            },
          },
        ],
      ]),
      headers: { 'content-type': 'text/event-stream' },
    }));
    srv.on('POST', /\/confirm$/, () => ({ body: { status: 'done', result: {} } }));
    renderShell();
    await flush();
    click('nav-assistant');
    await waitFor(() => expect(tids('assistant-conversation')).toHaveLength(1));
    click('assistant-conversation');
    await waitFor(() => expect(tids('assistant-message')).toHaveLength(1));
    click('assistant-new');
    await waitFor(() => expect(tids('assistant-conversation')).toHaveLength(2));
    expect(tids('assistant-message')).toHaveLength(0);
    click('assistant-send');
    expect(tid('form-error').textContent).toContain('VALIDATION');
    type('assistant-input', 'Show my accounts');
    click('assistant-send');
    await waitFor(() => expect(tids('assistant-message')).toHaveLength(2));
    await waitFor(() => expect(tids('assistant-pending')).toHaveLength(0));
    expect(tids('assistant-message')[0].textContent).toContain('Show my accounts');
    expect(tids('assistant-message')[1].textContent).toContain('Hello there');
    expect(tid('assistant-tool').textContent).toContain('list_accounts');
    click('assistant-confirm');
    await waitFor(() => expect(tid('assistant-action').textContent).toContain('done'));
  });

  it('shows paywall on PLAN_REQUIRED and errors from stream', async () => {
    const srv = installFakeServer();
    srv.on('GET', /\/assistant\/conversations$/, () => ({ body: [] }));
    srv.on('POST', /\/assistant\/conversations$/, () => ({ status: 201, body: { id: 'c1', createdAt: 'x' } }));
    let mode = 'plan';
    srv.on('POST', /\/messages$/, () =>
      mode === 'plan'
        ? { status: 402, body: { error: { code: 'PLAN_REQUIRED', message: 'upgrade' } } }
        : mode === 'json'
          ? {
              body: {
                message: {
                  id: 'm9', role: 'assistant', text: 'plain', toolCalls: [],
                  pendingAction: { id: 'a9', status: 'pending', input: {} }, stopReason: 'end_turn',
                },
              },
            }
          : { raw: sse([['error', { code: 'ASSISTANT_UNAVAILABLE' }]]), headers: { 'content-type': 'text/event-stream' } },
    );
    srv.on('POST', /\/reject$/, () => ({ status: 409, body: { error: { code: 'ALREADY_RESOLVED' } } }));
    renderShell();
    await flush();
    click('nav-assistant');
    type('assistant-input', 'hello');
    click('assistant-send');
    await waitFor(() => expect(tid('paywall').textContent).toContain('assistant'));
    expect(tid('form-error').textContent).toContain('PLAN_REQUIRED');
    expect(tids('assistant-message')).toHaveLength(0);
    mode = 'stream-error';
    click('assistant-send');
    await waitFor(() => expect(tid('form-error').textContent).toContain('ASSISTANT_UNAVAILABLE'));
    mode = 'json';
    click('assistant-send');
    await waitFor(() => expect(tids('assistant-message')).toHaveLength(2));
    click('assistant-reject');
    await waitFor(() => expect(tid('form-error').textContent).toContain('ALREADY_RESOLVED'));
  });
});

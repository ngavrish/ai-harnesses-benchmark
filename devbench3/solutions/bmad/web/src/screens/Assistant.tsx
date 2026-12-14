import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, errorText, paywallFromError, paywallText, rawRequest } from '../core/api';
import { readSse } from '../core/sse';
import { useHH } from '../context';
import { FormError, RowBtn, useApi, useHHRunner } from '../ui';

interface ToolCall {
  name: string;
  input: unknown;
  isError: boolean;
}

interface PendingAction {
  id: string;
  status: 'pending' | 'done' | 'rejected' | 'failed';
  input: unknown;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ToolCall[];
  pendingAction: PendingAction | null;
  stopReason: string | null;
}

interface Conversation {
  id: string;
  createdAt: string;
}

export function Assistant(): ReactNode {
  const { store } = useHH();
  const api = useApi();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const { error, setError, run } = useHHRunner('assistant');

  const loadList = useCallback(
    () =>
      run(async () => {
        const list = await api<Conversation[]>('GET', '/assistant/conversations');
        setConversations(list ?? []);
      }),
    [api, run],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const open = (id: string) =>
    void run(async () => {
      const c = await api<{ id: string; messages: Message[] }>('GET', `/assistant/conversations/${encodeURIComponent(id)}`);
      setOpenId(id);
      setMessages(c.messages ?? []);
    });

  const create = () =>
    void run(async () => {
      const c = await api<Conversation>('POST', '/assistant/conversations', {});
      setConversations((cs) => [c, ...cs.filter((x) => x.id !== c.id)]);
      setOpenId(c.id);
      setMessages([]);
    });

  const fail = (e: unknown) => {
    setError(errorText(e));
    const pw = paywallFromError(e, 'assistant');
    if (pw) store.setPaywall(pw);
  };

  const send = async () => {
    const text = input.trim();
    if (!text) return setError('VALIDATION: message must not be empty');
    if (text.length > 4000) return setError('VALIDATION: message is too long');
    let convId = openId;
    const userMsgId = `local-${Date.now()}`;
    setPending(true);
    try {
      if (!convId) {
        const c = await api<Conversation>('POST', '/assistant/conversations', {});
        setConversations((cs) => [c, ...cs]);
        convId = c.id;
        setOpenId(c.id);
      }
      const userMsg: Message = {
        id: userMsgId,
        role: 'user',
        text,
        toolCalls: [],
        pendingAction: null,
        stopReason: null,
      };
      const draftId = `draft-${Date.now()}`;
      const draft: Message = { id: draftId, role: 'assistant', text: '', toolCalls: [], pendingAction: null, stopReason: null };
      setMessages((ms) => [...ms, userMsg]);
      const res = await rawRequest(
        store.conn,
        'POST',
        `${store.H}/assistant/conversations/${encodeURIComponent(convId)}/messages`,
        { text },
        { Accept: 'text/event-stream' },
      );
      setError(null);
      const ctype = res.headers.get('content-type') ?? '';
      if (!ctype.includes('text/event-stream')) {
        const body = (await res.json()) as { message: Message };
        setMessages((ms) => [...ms, body.message]);
        setInput('');
        return;
      }
      setMessages((ms) => [...ms, draft]);
      const patchDraft = (fn: (m: Message) => Message) =>
        setMessages((ms) => ms.map((m) => (m.id === draftId ? fn(m) : m)));
      let finished = false;
      await readSse(res, (ev) => {
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(ev.data) as Record<string, unknown>;
        } catch {
          data = {};
        }
        if (ev.event === 'tool') {
          patchDraft((m) => ({ ...m, toolCalls: [...m.toolCalls, data as unknown as ToolCall] }));
        } else if (ev.event === 'delta') {
          patchDraft((m) => ({ ...m, text: m.text + String(data.text ?? '') }));
        } else if (ev.event === 'done') {
          finished = true;
          setInput('');
          const final = data.message as Message | undefined;
          if (final) setMessages((ms) => ms.map((m) => (m.id === draftId ? final : m)));
        } else if (ev.event === 'error') {
          finished = true;
          const code = String(data.code ?? 'ERROR');
          setError(code);
          const pw = paywallText(code, typeof data.limit === 'string' ? data.limit : null, code === 'PLAN_LIMIT' ? 'assistantMessages' : 'assistant');
          if (pw) store.setPaywall(pw);
          setMessages((ms) => ms.filter((m) => m.id !== draftId && m.id !== userMsgId));
        }
      });
      if (!finished) setError('ASSISTANT_UNAVAILABLE: stream ended unexpectedly');
    } catch (e) {
      setMessages((ms) => ms.filter((m) => m.id !== userMsgId));
      if (e instanceof ApiError && e.code === 'PLAN_LIMIT' && typeof e.detail.limit !== 'string') {
        setError(errorText(e));
        store.setPaywall(paywallText('PLAN_LIMIT', 'assistantMessages'));
      } else fail(e);
    } finally {
      setPending(false);
    }
  };

  const resolve = (msg: Message, decision: 'confirm' | 'reject') => {
    const action = msg.pendingAction;
    if (!action || !openId) return;
    const setStatus = (status: PendingAction['status']) =>
      setMessages((ms) =>
        ms.map((m) => (m.id === msg.id && m.pendingAction ? { ...m, pendingAction: { ...m.pendingAction, status } } : m)),
      );
    void (async () => {
      try {
        const res = await api<{ status: PendingAction['status'] }>(
          'POST',
          `/assistant/conversations/${encodeURIComponent(openId)}/actions/${encodeURIComponent(action.id)}/${decision}`,
          {},
        );
        setStatus(res?.status ?? (decision === 'confirm' ? 'done' : 'rejected'));
        setError(null);
        void store.sync();
      } catch (e) {
        if (decision === 'confirm' && e instanceof ApiError && e.code !== 'ALREADY_RESOLVED') setStatus('failed');
        fail(e);
      }
    })();
  };

  return (
    <section>
      <h3>Assistant</h3>
      <div className="form">
        <button data-testid="assistant-new" onClick={create}>
          New conversation
        </button>
      </div>
      {conversations.map((c) => (
        <div
          key={c.id}
          className={`row ${c.id === openId ? 'selected' : ''}`}
          data-testid="assistant-conversation"
          role="button"
          style={{ cursor: 'pointer' }}
          onClick={() => open(c.id)}
        >
          Conversation {c.createdAt}
        </div>
      ))}
      <div>
        {messages.map((m) => (
          <div key={m.id} className="row" data-testid="assistant-message" data-role={m.role}>
            <span className="meta" data-meta={m.role === 'user' ? 'You: ' : 'Assistant: '} />
            {m.toolCalls.map((t, i) => (
              <span key={i} data-testid="assistant-tool" className="muted">
                [{t.name}
                {t.isError ? ' error' : ''}]
              </span>
            ))}
            <span style={{ whiteSpace: 'pre-wrap' }}>{m.text}</span>
            {m.pendingAction && (
              <div data-testid="assistant-action">
                {m.pendingAction.status === 'pending' ? (
                  <>
                    <span className="meta" data-meta="Confirm action? " />
                    <RowBtn testid="assistant-confirm" label="Confirm" onClick={() => resolve(m, 'confirm')} />
                    <RowBtn testid="assistant-reject" label="Reject" onClick={() => resolve(m, 'reject')} />
                  </>
                ) : (
                  <span data-testid="assistant-action-status">{m.pendingAction.status}</span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {pending && (
        <div data-testid="assistant-pending" className="muted">
          Assistant is thinking…
        </div>
      )}
      <div className="form">
        <textarea
          data-testid="assistant-input"
          rows={2}
          cols={60}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button data-testid="assistant-send" disabled={pending} onClick={() => void send()}>
          Send
        </button>
      </div>
      <FormError error={error} />
    </section>
  );
}

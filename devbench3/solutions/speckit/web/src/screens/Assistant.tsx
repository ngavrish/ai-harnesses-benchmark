import { useEffect, useState } from 'react';
import { ApiError, request } from '../api';
import { useAppState, useController } from '../context';
import { readSse } from '../sse';

export interface ToolCall {
  name: string;
  input?: unknown;
  isError?: boolean;
}

export interface PendingAction {
  id: string;
  status: 'pending' | 'done' | 'rejected' | 'failed';
  input?: unknown;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ToolCall[];
  pendingAction: PendingAction | null;
  stopReason?: string | null;
}

interface Conversation {
  id: string;
  createdAt: string;
}

export function AssistantScreen() {
  const c = useController();
  const s = useAppState();
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);

  const loadConvs = async () => {
    const r = await c.online((cfg) => request<Conversation[]>(cfg, 'GET', c.H('/assistant/conversations')));
    if (r) setConvs(r);
    return r;
  };

  const open = async (id: string) => {
    setCurrent(id);
    const r = await c.online((cfg) =>
      request<{ id: string; messages: AssistantMessage[] }>(cfg, 'GET', c.H(`/assistant/conversations/${id}`)),
    );
    if (r) setMessages(r.messages);
  };

  useEffect(() => {
    void loadConvs();
  }, [s.currentHid]);

  const create = async () => {
    const r = await c.online((cfg) => request<Conversation>(cfg, 'POST', c.H('/assistant/conversations'), {}));
    if (r) {
      setConvs((list) => [r, ...list.filter((x) => x.id !== r.id)]);
      setCurrent(r.id);
      setMessages([]);
    }
  };

  const send = async () => {
    const text = input;
    if (!text.trim()) {
      c.store.set({ formError: 'VALIDATION: message must not be empty' });
      return;
    }
    let convId = current;
    if (!convId) {
      const r = await c.online((cfg) => request<Conversation>(cfg, 'POST', c.H('/assistant/conversations'), {}));
      if (!r) return;
      setConvs((list) => [r, ...list]);
      convId = r.id;
      setCurrent(r.id);
    }
    const userMsg: AssistantMessage = { id: `local-${Date.now()}`, role: 'user', text, toolCalls: [], pendingAction: null };
    const streamId = `stream-${Date.now()}`;
    setMessages((m) => [...m, userMsg]);
    setPending(true);
    setInput('');
    let failed = false;
    try {
      const res = await request<Response>(
        c.api(),
        'POST',
        c.H(`/assistant/conversations/${convId}/messages`),
        { text },
        { raw: true, headers: { Accept: 'text/event-stream' } },
      );
      const ctype = res.headers.get('content-type') ?? '';
      if (!ctype.includes('text/event-stream')) {
        const json = (await res.json()) as { message: AssistantMessage };
        setMessages((m) => [...m, json.message]);
      } else {
        setMessages((m) => [...m, { id: streamId, role: 'assistant', text: '', toolCalls: [], pendingAction: null }]);
        const update = (fn: (msg: AssistantMessage) => AssistantMessage) =>
          setMessages((m) => m.map((x) => (x.id === streamId ? fn(x) : x)));
        await readSse(res, (ev) => {
          let data: any = {};
          try {
            data = JSON.parse(ev.data);
          } catch {
            data = {};
          }
          if (ev.event === 'tool') {
            update((x) => ({ ...x, toolCalls: [...x.toolCalls, data as ToolCall] }));
          } else if (ev.event === 'delta') {
            update((x) => ({ ...x, text: x.text + (data.text ?? '') }));
          } else if (ev.event === 'done') {
            if (data.message) setMessages((m) => m.map((x) => (x.id === streamId ? (data.message as AssistantMessage) : x)));
          } else if (ev.event === 'error') {
            failed = true;
            const err = new ApiError(200, String(data.code ?? 'ERROR'), String(data.message ?? 'assistant error'), data);
            c.handleError(err);
            setMessages((m) => m.filter((x) => x.id !== streamId && x.id !== userMsg.id));
          }
        });
      }
      if (!failed) c.store.set({ formError: null, syncStatus: 'online' });
    } catch (e) {
      c.handleError(e);
      setMessages((m) => m.filter((x) => x.id !== userMsg.id && x.id !== streamId));
      setInput(text);
    } finally {
      setPending(false);
    }
  };

  const decide = async (msg: AssistantMessage, action: 'confirm' | 'reject') => {
    if (!msg.pendingAction || !current) return;
    const actionId = msg.pendingAction.id;
    const setStatus = (status: PendingAction['status']) =>
      setMessages((m) =>
        m.map((x) => (x.id === msg.id && x.pendingAction ? { ...x, pendingAction: { ...x.pendingAction, status } } : x)),
      );
    try {
      const r = await request<{ status: PendingAction['status'] }>(
        c.api(),
        'POST',
        c.H(`/assistant/conversations/${current}/actions/${actionId}/${action}`),
        {},
      );
      setStatus(r.status);
      c.store.set({ formError: null });
      if (r.status === 'done') void c.sync();
    } catch (e) {
      c.handleError(e);
      if (e instanceof ApiError) {
        if (e.code === 'ALREADY_RESOLVED') void open(current);
        else setStatus('failed');
      }
    }
  };

  return (
    <div className="assistant">
      <h2>Assistant</h2>
      <div className="convs">
        <button data-testid="assistant-new" onClick={() => void create()}>
          New conversation
        </button>
        <ul>
          {convs.map((cv) => (
            <li key={cv.id}>
              <button
                data-testid="assistant-conversation"
                className={cv.id === current ? 'active' : ''}
                onClick={() => void open(cv.id)}
              >
                {cv.createdAt ? new Date(cv.createdAt).toLocaleString() : cv.id}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="messages">
        {messages.map((m) => (
          <div key={m.id} data-testid="assistant-message" className={`msg ${m.role}`}>
            <div className="text">{m.text}</div>
            {m.toolCalls?.map((t, i) => (
              <div key={i} data-testid="assistant-tool" className="tool">
                tool: {t.name}
                {t.isError ? ' (error)' : ''}
              </div>
            ))}
            {m.pendingAction && (
              <div data-testid="assistant-action" className="action">
                <span className="input">{JSON.stringify(m.pendingAction.input ?? {})}</span>{' '}
                {m.pendingAction.status === 'pending' ? (
                  <>
                    <button data-testid="assistant-confirm" onClick={() => void decide(m, 'confirm')}>
                      Confirm
                    </button>
                    <button data-testid="assistant-reject" onClick={() => void decide(m, 'reject')}>
                      Reject
                    </button>
                  </>
                ) : (
                  <span data-testid="assistant-action-status">{m.pendingAction.status}</span>
                )}
              </div>
            )}
          </div>
        ))}
        {pending && <div data-testid="assistant-pending">…</div>}
      </div>
      <div className="form">
        <textarea data-testid="assistant-input" value={input} onChange={(e) => setInput(e.target.value)} />
        <button data-testid="assistant-send" disabled={pending} onClick={() => void send()}>
          Send
        </button>
      </div>
    </div>
  );
}

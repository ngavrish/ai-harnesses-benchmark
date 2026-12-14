import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api';
import { readSse } from '../sse';
import { FormError, useAction } from '../ui';
import type { ScreenProps } from './Shell';

interface ToolCall {
  name: string;
  input?: unknown;
  isError?: boolean;
}
interface PendingAction {
  id: string;
  status: string;
  input?: unknown;
}
interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls?: ToolCall[];
  pendingAction?: PendingAction | null;
  stopReason?: string | null;
}
interface Conversation {
  id: string;
  createdAt?: string;
}

function planError(code: string): ApiError {
  return new ApiError(code === 'ASSISTANT_UNAVAILABLE' ? 503 : 402, code, code, {
    limit: code === 'PLAN_LIMIT' ? 'assistantMessages' : 'assistant',
  });
}

export function AssistantScreen({ store, api }: ScreenProps) {
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState<Message | null>(null);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const { run, error } = useAction(store, 'assistant');
  const base = `${store.base}/assistant/conversations`;

  const loadList = useCallback(async () => {
    const list = await api.get<Conversation[]>(base);
    setConvs(Array.isArray(list) ? list : []);
  }, [api, base]);

  useEffect(() => {
    void run(loadList);
  }, [run, loadList]);

  const open = (id: string) =>
    void run(async () => {
      const c = await api.get<{ id: string; messages: Message[] }>(`${base}/${encodeURIComponent(id)}`);
      setOpenId(id);
      setMessages(c?.messages ?? []);
    });

  const create = () =>
    void run(async () => {
      const c = await api.post<Conversation>(base, {});
      setConvs((cs) => [c, ...cs.filter((x) => x.id !== c.id)]);
      setOpenId(c.id);
      setMessages([]);
    });

  const send = (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || pending) return;
    void run(async () => {
      let convId = openId;
      if (!convId) {
        const c = await api.post<Conversation>(base, {});
        setConvs((cs) => [c, ...cs]);
        convId = c.id;
        setOpenId(c.id);
      }
      const userMsg: Message = { id: `local-${Date.now()}`, role: 'user', text };
      setMessages((m) => [...m, userMsg]);
      setInput('');
      setPending(true);
      let live: Message = { id: 'streaming', role: 'assistant', text: '', toolCalls: [] };
      setStreaming(live);
      try {
        const res = await api.fetchRaw('POST', `${base}/${encodeURIComponent(convId)}/messages`, { text }, { headers: { Accept: 'text/event-stream' } });
        let final: Message | null = null;
        let failure: ApiError | null = null;
        if ((res.headers.get('Content-Type') ?? '').includes('text/event-stream')) {
          await readSse(res, (ev) => {
            let data: any = {};
            try {
              data = ev.data ? JSON.parse(ev.data) : {};
            } catch {
              data = {};
            }
            if (ev.event === 'tool') {
              live = { ...live, toolCalls: [...(live.toolCalls ?? []), data as ToolCall] };
              setStreaming(live);
            } else if (ev.event === 'delta') {
              live = { ...live, text: live.text + String(data.text ?? '') };
              setStreaming(live);
            } else if (ev.event === 'done') {
              final = data.message as Message;
            } else if (ev.event === 'error') {
              failure = planError(String(data.code ?? 'ERROR'));
            }
          });
        } else {
          const j = await res.json();
          final = j?.message ?? null;
        }
        if (failure) {
          setMessages((m) => m.filter((x) => x !== userMsg));
          throw failure;
        }
        const msg: Message = final ?? live;
        setMessages((m) => [...m, msg]);
      } catch (err) {
        if (err instanceof ApiError) setMessages((m) => m.filter((x) => x !== userMsg));
        throw err;
      } finally {
        setStreaming(null);
        setPending(false);
      }
    });
  };

  const decide = (msg: Message, decision: 'confirm' | 'reject') =>
    void run(async () => {
      const action = msg.pendingAction;
      if (!action || !openId) return;
      const setStatus = (status: string) =>
        setMessages((ms) => ms.map((m) => (m.id === msg.id && m.pendingAction ? { ...m, pendingAction: { ...m.pendingAction, status } } : m)));
      try {
        const res = await api.post<{ status: string }>(
          `${base}/${encodeURIComponent(openId)}/actions/${encodeURIComponent(action.id)}/${decision}`,
          {},
        );
        setStatus(res?.status ?? (decision === 'confirm' ? 'done' : 'rejected'));
        if (decision === 'confirm') void store.sync();
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.code === 'ALREADY_RESOLVED') {
            const c = await api.get<{ messages: Message[] }>(`${base}/${encodeURIComponent(openId)}`).catch(() => null);
            if (c) setMessages(c.messages);
          } else if (decision === 'confirm') setStatus('failed');
        }
        throw err;
      }
    });

  const shown = streaming ? [...messages, streaming] : messages;

  return (
    <section>
      <h3>Assistant</h3>
      <div className="form">
        <button data-testid="assistant-new" onClick={create}>
          New conversation
        </button>
      </div>
      <ul className="list">
        {convs.map((c) => (
          <li key={c.id} data-testid="assistant-conversation" onClick={() => open(c.id)} style={{ cursor: 'pointer', fontWeight: c.id === openId ? 'bold' : undefined }}>
            {c.createdAt ?? c.id}
          </li>
        ))}
      </ul>
      <div>
        {shown.map((m) => (
          <div key={m.id} data-testid="assistant-message" className={m.role === 'user' ? 'msg-user' : 'msg-assistant'}>
            <span>{m.text}</span>
            {(m.toolCalls ?? []).map((t, i) => (
              <div key={i} data-testid="assistant-tool">
                {t.name}
                {t.isError ? ' (error)' : ''}
              </div>
            ))}
            {m.pendingAction && (
              <div data-testid="assistant-action">
                <span>Action: {JSON.stringify(m.pendingAction.input ?? {})}</span>{' '}
                {m.pendingAction.status === 'pending' && store.canWrite ? (
                  <>
                    <button data-testid="assistant-confirm" onClick={() => decide(m, 'confirm')}>
                      Confirm
                    </button>
                    <button data-testid="assistant-reject" onClick={() => decide(m, 'reject')}>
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
      </div>
      {pending && <div data-testid="assistant-pending">Thinking…</div>}
      <form onSubmit={send}>
        <input data-testid="assistant-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask something" />
        <button data-testid="assistant-send" type="submit" disabled={pending}>
          Send
        </button>
      </form>
      <FormError error={error} />
    </section>
  );
}

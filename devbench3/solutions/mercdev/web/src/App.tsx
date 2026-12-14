import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { api, ApiError, errText, fmt, isPlanError, paywallText, parseMoney, Session, thisMonth, today } from './lib';
import { HHStore, Household } from './store';
import { OFFICE_SCREENS } from './Office';

// ---------------- context ----------------
export interface Ctx {
  session: Session;
  store: HHStore;
  hh: Household;
  fail: (e: unknown) => void;
  ok: () => void;
  call: (method: string, path: string, body?: unknown) => Promise<any>;
}
export const HHContext = createContext<Ctx | null>(null);
export const useHH = (): Ctx => useContext(HHContext)!;
export function useStoreVersion(store: HHStore): number {
  return useSyncExternalStore(useCallback((f) => store.subscribe(f), [store]), () => store.version);
}

const SESSION_KEY = 'fb:session';
const loadSession = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
  } catch {
    return null;
  }
};

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const logout = () => {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('fb:hh');
    setSession(null);
  };
  if (!session) return <Login onLogin={(s) => { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); setSession(s); }} />;
  return <Households session={session} onLogout={logout} />;
}

function Login({ onLogin }: { onLogin: (s: Session) => void }) {
  const [url, setUrl] = useState(localStorage.getItem('fb:server') ?? 'http://127.0.0.1:8080');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const go = async (path: string) => {
    try {
      localStorage.setItem('fb:server', url);
      const r = await api({ serverUrl: url, token: '' }, 'POST', `/api/auth/${path}`, { email, password });
      onLogin({ serverUrl: url, token: r.token, user: r.user });
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <div className="page">
      <h1>Family Budget</h1>
      <label>Server <input data-testid="server-url" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <label>Email <input data-testid="auth-email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Password <input data-testid="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button data-testid="auth-login" onClick={() => go('login')}>Log in</button>
      <button data-testid="auth-register" onClick={() => go('register')}>Register</button>
      {err && <div className="error" data-testid="form-error">{err}</div>}
    </div>
  );
}

const HH_KEY = 'fb:hh';
function Households({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const cacheKey = `fb:households:${session.user.id}`;
  const [list, setList] = useState<Household[]>(() => JSON.parse(localStorage.getItem(cacheKey) ?? '[]'));
  const [open, setOpen] = useState<Household | null>(() => JSON.parse(localStorage.getItem(HH_KEY) ?? 'null'));
  const [name, setName] = useState('');
  const [cur, setCur] = useState('USD');
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const me = await api(session, 'GET', '/api/me');
      setList(me.households);
      localStorage.setItem(cacheKey, JSON.stringify(me.households));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onLogout();
    }
  }, [session, cacheKey, onLogout]);
  useEffect(() => {
    void load();
  }, [load]);
  const choose = (h: Household | null) => {
    localStorage.setItem(HH_KEY, JSON.stringify(h));
    setOpen(h);
    if (!h) void load();
  };
  if (open) return <HouseholdView key={open.id} session={session} hh={open} onBack={() => choose(null)} onLogout={onLogout} />;
  const create = async () => {
    try {
      const h = await api(session, 'POST', '/api/households', { name, baseCurrency: cur });
      choose(h);
    } catch (e) {
      setErr(errText(e));
    }
  };
  return (
    <div className="page">
      <h1>Households</h1>
      <button data-testid="auth-logout" onClick={onLogout}>Log out</button>
      <ul>
        {list.map((h) => (
          <li key={h.id} data-testid="household-row" onClick={() => choose(h)}>{h.name}</li>
        ))}
      </ul>
      <input data-testid="household-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <input data-testid="household-currency" placeholder="USD" value={cur} onChange={(e) => setCur(e.target.value.toUpperCase())} />
      <button data-testid="household-create" onClick={create}>Create</button>
      {err && <div className="error" data-testid="form-error">{err}</div>}
    </div>
  );
}

const CORE = ['accounts', 'categories', 'transactions', 'budgets', 'reports', 'import', 'assistant', 'billing'] as const;
const SCREENS: Record<string, () => JSX.Element> = {
  accounts: Accounts, categories: Categories, transactions: Transactions, budgets: Budgets, reports: Reports, import: Import,
  assistant: Assistant, billing: Billing, ...OFFICE_SCREENS,
};

function HouseholdView({ session, hh, onBack, onLogout }: { session: Session; hh: Household; onBack: () => void; onLogout: () => void }) {
  const store = useMemo(() => new HHStore(session, hh), [session, hh]);
  useStoreVersion(store);
  const initial = new URLSearchParams(window.location.search).get('screen');
  const [screen, setScreen] = useState<string>(initial && SCREENS[initial] ? initial : 'accounts');
  const [error, setError] = useState('');
  const [paywall, setPaywall] = useState('');
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) return onLogout();
    setError(errText(e));
    if (isPlanError(e)) setPaywall(paywallText(e.code, e.body?.error?.limit ?? (e.code === 'PLAN_REQUIRED' ? 'assistant' : undefined)));
  }, [onLogout]);
  const ok = useCallback(() => setError(''), []);
  const call = useCallback((method: string, path: string, body?: unknown) => api(session, method, `/api/households/${hh.id}${path}`, body), [session, hh.id]);
  const ctx: Ctx = { session, store, hh, fail, ok, call };
  const Screen = SCREENS[screen];
  const nav = [...CORE, ...Object.keys(OFFICE_SCREENS)];
  return (
    <HHContext.Provider value={ctx}>
      <div className="page">
        <h2>{hh.name}</h2>
        <nav>
          {nav.map((s) => (
            <button key={s} data-testid={`nav-${s}`} className={s === screen ? 'active' : ''} onClick={() => { setScreen(s); setError(''); }}>{s}</button>
          ))}
          <button data-testid="nav-households" onClick={onBack}>households</button>
        </nav>
        <div className="sync">
          <span data-testid="sync-status">{store.status}</span> · pending <span data-testid="sync-pending">{store.pending()}</span>
          <button data-testid="sync-now" onClick={() => void store.sync()}>Sync now</button>
          {store.conflict && (
            <span className="conflict">
              <span data-testid="sync-conflict">{store.conflict}</span>
              <button data-testid="sync-conflict-dismiss" onClick={() => store.dismissConflict()}>Dismiss</button>
            </span>
          )}
        </div>
        {(paywall || store.paywall) && (
          <div className="paywall" data-testid="paywall">
            {paywall || store.paywall} <button onClick={() => { setPaywall(''); store.dismissPaywall(); setScreen('billing'); }}>Upgrade</button>
          </div>
        )}
        {error && <div className="error" data-testid="form-error">{error}</div>}
        <Screen />
      </div>
    </HHContext.Provider>
  );
}

// ---------------- core screens ----------------
function run(ctx: Ctx, fn: () => void | Promise<unknown>): Promise<boolean> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      ctx.ok();
      return true;
    })
    .catch((e) => {
      ctx.fail(e);
      return false;
    });
}
export const Opt = ({ items }: { items: { id: string; name: string }[] }) => (
  <>
    <option value="">—</option>
    {items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
  </>
);

function Accounts() {
  const ctx = useHH();
  const { store, hh } = ctx;
  useStoreVersion(store);
  const [name, setName] = useState('');
  const [cur, setCur] = useState(hh.baseCurrency);
  const [opening, setOpening] = useState('');
  const add = () => run(ctx, () => {
    const ob = opening.trim() === '' ? 0 : parseMoney(opening, true);
    if (ob === null) throw new Error('VALIDATION: invalid opening balance');
    if (!name.trim()) throw new Error('VALIDATION: name required');
    store.create('account', { name: name.trim(), currency: cur, openingBalance: ob });
    setName('');
    setOpening('');
  });
  return (
    <section>
      <h3>Accounts</h3>
      {!store.readOnly && (
        <div className="form">
          <input data-testid="account-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input data-testid="account-currency" value={cur} onChange={(e) => setCur(e.target.value.toUpperCase())} />
          <input data-testid="account-opening" placeholder="0.00" value={opening} onChange={(e) => setOpening(e.target.value)} />
          <button data-testid="account-add" onClick={add}>Add</button>
        </div>
      )}
      <ul>
        {store.view('account').map((a) => (
          <li key={a.id} data-testid="account-row">
            <span>{a.name}</span> <span>{a.currency}</span> <span data-testid="account-balance">{fmt(store.balance(a.id))}</span>
            {!store.readOnly && <button data-testid="account-delete" onClick={() => run(ctx, () => store.remove('account', a.id))}>Delete</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Categories() {
  const ctx = useHH();
  const { store } = ctx;
  useStoreVersion(store);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('expense');
  const add = () => run(ctx, () => {
    if (!name.trim()) throw new Error('VALIDATION: name required');
    store.create('category', { name: name.trim(), kind });
    setName('');
  });
  return (
    <section>
      <h3>Categories</h3>
      {!store.readOnly && (
        <div className="form">
          <input data-testid="category-name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <select data-testid="category-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="expense">expense</option>
            <option value="income">income</option>
          </select>
          <button data-testid="category-add" onClick={add}>Add</button>
        </div>
      )}
      <ul>
        {store.view('category').map((c) => <li key={c.id} data-testid="category-row">{c.name} <small>{c.kind}</small></li>)}
      </ul>
    </section>
  );
}

function Transactions() {
  const ctx = useHH();
  const { store } = ctx;
  useStoreVersion(store);
  const accounts = store.view('account');
  const cats = store.view('category');
  const [editing, setEditing] = useState<string | null>(null);
  const [type, setType] = useState('expense');
  const [account, setAccount] = useState('');
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState('');
  const [payee, setPayee] = useState('');
  const [note, setNote] = useState('');
  const [splits, setSplits] = useState<{ categoryId: string; amount: string }[]>([{ categoryId: '', amount: '' }]);
  const [toAccount, setToAccount] = useState('');
  const [toAmount, setToAmount] = useState('');
  const reset = () => {
    setEditing(null);
    setAmount('');
    setPayee('');
    setNote('');
    setSplits([{ categoryId: '', amount: '' }]);
    setToAmount('');
  };
  const save = () => run(ctx, () => {
    const amt = parseMoney(amount);
    if (!amt) throw new Error('VALIDATION: amount must be positive');
    const acc = account || accounts[0]?.id;
    if (!acc) throw new Error('VALIDATION: account required');
    const data: any = { type, date, accountId: acc, amount: amt, payee, note };
    if (type === 'transfer') {
      const to = toAccount || accounts.find((a) => a.id !== acc)?.id;
      if (!to) throw new Error('VALIDATION: destination account required');
      data.toAccountId = to;
      const ta = toAmount.trim() === '' ? null : parseMoney(toAmount);
      if (toAmount.trim() !== '' && !ta) throw new Error('VALIDATION: invalid toAmount');
      const sameCur = accounts.find((a) => a.id === acc)?.currency === accounts.find((a) => a.id === to)?.currency;
      data.toAmount = ta ?? (sameCur ? amt : null);
      if (!data.toAmount) throw new Error('VALIDATION: toAmount required for different currencies');
      data.splits = [];
    } else {
      const kindCats = cats.filter((c) => c.kind === type);
      data.splits = splits.map((s, i) => {
        const a = splits.length === 1 && s.amount.trim() === '' ? amt : parseMoney(s.amount);
        const categoryId = s.categoryId || (i === 0 ? kindCats[0]?.id : '');
        if (!a || !categoryId) throw new Error('VALIDATION: invalid split');
        return { categoryId, amount: a };
      });
      if (data.splits.reduce((x: number, s: any) => x + s.amount, 0) !== amt) throw new Error('VALIDATION: splits must sum to amount');
    }
    if (editing) {
      const patch = { ...data };
      delete patch.type;
      store.update('transaction', editing, patch);
    } else store.create('transaction', data);
    reset();
  });
  const edit = (t: any) => {
    setEditing(t.id);
    setType(t.type);
    setAccount(t.accountId);
    setDate(t.date);
    setAmount(fmt(t.amount));
    setPayee(t.payee);
    setNote(t.note);
    setSplits(t.splits.length ? t.splits.map((s: any) => ({ categoryId: s.categoryId, amount: fmt(s.amount) })) : [{ categoryId: '', amount: '' }]);
    setToAccount(t.toAccountId ?? '');
    setToAmount(t.toAmount ? fmt(t.toAmount) : '');
  };
  return (
    <section>
      <h3>Transactions</h3>
      {!store.readOnly && (
        <div className="form">
          {(['expense', 'income', 'transfer'] as const).map((k) => (
            <button key={k} data-testid={`tx-type-${k}`} className={type === k ? 'active' : ''} disabled={!!editing} onClick={() => setType(k)}>{k}</button>
          ))}
          <select data-testid="tx-account" value={account} onChange={(e) => setAccount(e.target.value)}><Opt items={accounts} /></select>
          <input data-testid="tx-date" value={date} onChange={(e) => setDate(e.target.value)} />
          <input data-testid="tx-amount" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input data-testid="tx-payee" placeholder="Payee" value={payee} onChange={(e) => setPayee(e.target.value)} />
          <input data-testid="tx-note" placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
          {type === 'transfer' ? (
            <>
              <select data-testid="tx-to-account" value={toAccount} onChange={(e) => setToAccount(e.target.value)}><Opt items={accounts} /></select>
              <input data-testid="tx-to-amount" placeholder="To amount" value={toAmount} onChange={(e) => setToAmount(e.target.value)} />
            </>
          ) : (
            <>
              {splits.map((s, i) => (
                <div key={i} className="split">
                  <select data-testid="tx-split-category" value={s.categoryId} onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, categoryId: e.target.value } : x)))}>
                    <Opt items={cats.filter((c) => c.kind === type)} />
                  </select>
                  <input data-testid="tx-split-amount" value={s.amount} onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                </div>
              ))}
              <button data-testid="tx-split-add" onClick={() => setSplits([...splits, { categoryId: '', amount: '' }])}>+ split</button>
            </>
          )}
          <button data-testid="tx-save" onClick={save}>{editing ? 'Save changes' : 'Save'}</button>
        </div>
      )}
      <ul>
        {store.view('transaction').map((t) => (
          <li key={t.id} data-testid="tx-row">
            <span>{t.date}</span> <span>{fmt(t.amount)}</span> <span>{t.payee}</span> <span>{t.note}</span>
            {!store.readOnly && (
              <>
                <button data-testid="tx-edit" onClick={() => edit(t)}>Edit</button>
                <button data-testid="tx-delete" onClick={() => run(ctx, () => store.remove('transaction', t.id))}>Delete</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Budgets() {
  const ctx = useHH();
  const { store } = ctx;
  useStoreVersion(store);
  const [month, setMonth] = useState(thisMonth());
  const [cat, setCat] = useState('');
  const [limit, setLimit] = useState('');
  const [rollover, setRollover] = useState(false);
  const cats = store.view('category').filter((c) => c.kind === 'expense');
  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    ctx.call('GET', `/budgets?month=${month}`).then((list: any[]) => {
      for (const b of list) store.p.serverBudgets[b.id] = b;
    }).catch(() => undefined);
  }, [month, ctx, store]);
  const save = () => run(ctx, () => {
    const l = parseMoney(limit);
    const categoryId = cat || cats[0]?.id;
    if (!l || !categoryId || !/^\d{4}-\d{2}$/.test(month)) throw new Error('VALIDATION: month, category and positive limit required');
    const id = `${month}:${categoryId}`;
    if (store.get('budget', id)) store.update('budget', id, { limit: l, rollover });
    else store.create('budget', { month, categoryId, limit: l, rollover });
  });
  return (
    <section>
      <h3>Budgets</h3>
      <input data-testid="budget-month" value={month} onChange={(e) => setMonth(e.target.value)} />
      {!store.readOnly && (
        <div className="form">
          <select data-testid="budget-category" value={cat} onChange={(e) => setCat(e.target.value)}><Opt items={cats} /></select>
          <input data-testid="budget-limit" placeholder="Limit" value={limit} onChange={(e) => setLimit(e.target.value)} />
          <label><input data-testid="budget-rollover" type="checkbox" checked={rollover} onChange={(e) => setRollover(e.target.checked)} /> rollover</label>
          <button data-testid="budget-save" onClick={save}>Save</button>
        </div>
      )}
      <ul>
        {store.budgets(month).map((b) => (
          <li key={b.id} data-testid="budget-row">
            <span>{b.name}</span> spent <span data-testid="budget-spent">{fmt(b.spent)}</span> remaining <span data-testid="budget-remaining">{fmt(b.remaining)}</span>{' '}
            <span data-testid="budget-status">{b.remaining >= 0 ? 'OK' : 'OVER'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Reports() {
  const ctx = useHH();
  const [from, setFrom] = useState(thisMonth());
  const [to, setTo] = useState(thisMonth());
  const [rows, setRows] = useState<any[]>([]);
  const show = () => run(ctx, async () => setRows((await ctx.call('GET', `/reports/cashflow?from=${from}&to=${to}`)).months));
  return (
    <section>
      <h3>Reports</h3>
      <input data-testid="report-from" value={from} onChange={(e) => setFrom(e.target.value)} />
      <input data-testid="report-to" value={to} onChange={(e) => setTo(e.target.value)} />
      <button data-testid="report-show" onClick={show}>Show</button>
      <table>
        <tbody>
          {rows.map((m) => (
            <tr key={m.month} data-testid="cashflow-row">
              <td>{m.month}</td><td data-testid="cashflow-income">{fmt(m.income)}</td><td data-testid="cashflow-expense">{fmt(m.expense)}</td><td data-testid="cashflow-net">{fmt(m.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Import() {
  const ctx = useHH();
  const { store } = ctx;
  useStoreVersion(store);
  const [acc, setAcc] = useState('');
  const [inc, setInc] = useState('');
  const [exp, setExp] = useState('');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState('');
  const cats = store.view('category');
  const go = () => run(ctx, async () => {
    const a = acc || store.view('account')[0]?.id;
    const i = inc || cats.find((c) => c.kind === 'income')?.id;
    const e = exp || cats.find((c) => c.kind === 'expense')?.id;
    const r = await ctx.call('POST', `/accounts/${a}/import`, { csv, incomeCategoryId: i, expenseCategoryId: e });
    setResult(`imported ${r.imported}, duplicates ${r.duplicates}, errors ${r.errors.length}`);
    void store.sync();
  });
  return (
    <section>
      <h3>Import</h3>
      <select data-testid="import-account" value={acc} onChange={(e) => setAcc(e.target.value)}><Opt items={store.view('account')} /></select>
      <select data-testid="import-income-category" value={inc} onChange={(e) => setInc(e.target.value)}><Opt items={cats.filter((c) => c.kind === 'income')} /></select>
      <select data-testid="import-expense-category" value={exp} onChange={(e) => setExp(e.target.value)}><Opt items={cats.filter((c) => c.kind === 'expense')} /></select>
      <textarea data-testid="import-csv" value={csv} onChange={(e) => setCsv(e.target.value)} rows={6} />
      <button data-testid="import-run" onClick={go}>Import</button>
      {result && <div data-testid="import-result">{result}</div>}
    </section>
  );
}

function Assistant() {
  const ctx = useHH();
  const [convs, setConvs] = useState<any[]>([]);
  const [open, setOpen] = useState<any | null>(null);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [streaming, setStreaming] = useState<{ text: string; tools: string[] } | null>(null);
  const load = useCallback(() => ctx.call('GET', '/assistant/conversations').then(setConvs).catch(ctx.fail), [ctx]);
  useEffect(() => {
    void load();
  }, [load]);
  const openConv = (id: string) => run(ctx, async () => setOpen(await ctx.call('GET', `/assistant/conversations/${id}`)));
  const create = () => run(ctx, async () => {
    const c = await ctx.call('POST', '/assistant/conversations', {});
    await load();
    await openConv(c.id);
  });
  const send = () => run(ctx, async () => {
    if (!open) throw new Error('VALIDATION: open a conversation first');
    setPending(true);
    setStreaming({ text: '', tools: [] });
    const userText = text;
    setOpen({ ...open, messages: [...open.messages, { id: 'local', role: 'user', text: userText, toolCalls: [] }] });
    try {
      const res = await fetch(`${ctx.session.serverUrl.replace(/\/$/, '')}/api/households/${ctx.hh.id}/assistant/conversations/${open.id}/messages`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${ctx.session.token}` }, body: JSON.stringify({ text: userText }),
      }).catch(() => {
        throw new Error('offline: server unreachable');
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new ApiError(body?.error?.code ?? 'ERROR', `${body?.error?.code}: ${body?.error?.message ?? ''}`, res.status, body);
      }
      const reader = res.body?.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let err: string | null = null;
      const acc = { text: '', tools: [] as string[] };
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const ev = /event: (\w+)/.exec(chunk)?.[1];
            const data = JSON.parse(/data: (.*)/.exec(chunk)?.[1] ?? 'null');
            if (ev === 'delta') acc.text += data.text;
            if (ev === 'tool') acc.tools = [...acc.tools, data.name];
            if (ev === 'error') err = data.code;
            setStreaming({ ...acc });
          }
        }
      }
      if (err) throw new ApiError(err, `${err}: assistant error`, 503);
      setText('');
    } finally {
      setPending(false);
      setStreaming(null);
      setOpen(await ctx.call('GET', `/assistant/conversations/${open.id}`).catch(() => open));
    }
  });
  const decide = (aid: string, what: 'confirm' | 'reject') => run(ctx, async () => {
    try {
      await ctx.call('POST', `/assistant/conversations/${open.id}/actions/${aid}/${what}`);
    } finally {
      setOpen(await ctx.call('GET', `/assistant/conversations/${open.id}`));
      void ctx.store.sync();
    }
  });
  return (
    <section>
      <h3>Assistant</h3>
      <button data-testid="assistant-new" onClick={create}>New conversation</button>
      <ul>
        {convs.map((c) => <li key={c.id} data-testid="assistant-conversation" onClick={() => openConv(c.id)}>{c.createdAt}</li>)}
      </ul>
      {open && (
        <div>
          {open.messages.map((m: any) => (
            <div key={m.id} data-testid="assistant-message" className={m.role}>
              {m.text}
              {(m.toolCalls ?? []).map((t: any, i: number) => <span key={i} data-testid="assistant-tool"> [{t.name}]</span>)}
              {m.pendingAction && (
                <div data-testid="assistant-action">
                  {m.pendingAction.status === 'pending' ? (
                    <>
                      <button data-testid="assistant-confirm" onClick={() => decide(m.pendingAction.id, 'confirm')}>Confirm</button>
                      <button data-testid="assistant-reject" onClick={() => decide(m.pendingAction.id, 'reject')}>Reject</button>
                    </>
                  ) : (
                    <span>{m.pendingAction.status}</span>
                  )}
                </div>
              )}
            </div>
          ))}
          {streaming && (
            <div data-testid="assistant-message" className="assistant">
              {streaming.text}
              {streaming.tools.map((t, i) => <span key={i} data-testid="assistant-tool"> [{t}]</span>)}
            </div>
          )}
          {pending && <div data-testid="assistant-pending">…</div>}
          <input data-testid="assistant-input" value={text} onChange={(e) => setText(e.target.value)} />
          <button data-testid="assistant-send" onClick={send} disabled={pending}>Send</button>
        </div>
      )}
    </section>
  );
}

function Billing() {
  const ctx = useHH();
  const [b, setB] = useState<any>(null);
  const load = useCallback(() => ctx.call('GET', '/billing?refresh=true').catch(() => ctx.call('GET', '/billing')).then(setB).catch(ctx.fail), [ctx]);
  useEffect(() => {
    void load();
    ctx.store.onBilling = () => void load();
    return () => {
      ctx.store.onBilling = null;
    };
  }, [load, ctx.store]);
  const lim = (x: number | null) => (x === null ? '∞' : String(x));
  const upgrade = (plan: string) => run(ctx, async () => {
    const back = `${window.location.origin}${window.location.pathname}?screen=billing`;
    const r = await ctx.call('POST', '/billing/checkout', { plan, successUrl: back, cancelUrl: back });
    window.location.assign(r.url);
  });
  const cancel = () => run(ctx, async () => setB(await ctx.call('POST', '/billing/cancel', { atPeriodEnd: true })));
  const owner = ctx.hh.role === 'owner';
  return (
    <section>
      <h3>Billing</h3>
      {b && (
        <>
          <div>Plan <span data-testid="billing-plan">{b.plan}</span> status <span data-testid="billing-status">{b.status}</span></div>
          <div data-testid="billing-usage">accounts {b.usage.accounts}/{lim(b.limits.accounts)}, assistant {b.usage.assistantMessages}/{lim(b.limits.assistantMessages)}, members {b.usage.members}/{lim(b.limits.members)}</div>
        </>
      )}
      {owner && (
        <>
          <button data-testid="billing-upgrade-plus" onClick={() => upgrade('plus')}>Upgrade to plus</button>
          <button data-testid="billing-upgrade-family" onClick={() => upgrade('family')}>Upgrade to family</button>
          <button data-testid="billing-cancel" onClick={cancel}>Cancel at period end</button>
        </>
      )}
    </section>
  );
}

export { run };

import { useCallback, useEffect, useState } from 'react';
import { useHH, run, Opt } from './App';
import { fmt, parseMoney, today, thisMonth } from './lib';

type Setter = (v: string) => void;
const Field = ({ id, value, set, ph }: { id: string; value: string; set: Setter; ph?: string }) => (
  <input data-testid={id} placeholder={ph ?? id} value={value} onChange={(e) => set(e.target.value)} />
);
function useForm<T extends Record<string, string>>(init: T): [T, (k: keyof T) => Setter, () => void] {
  const [s, setS] = useState(init);
  return [s, (k) => (v) => setS((x) => ({ ...x, [k]: v })), () => setS(init)];
}
function useList(path: string): [any[], () => Promise<void>] {
  const ctx = useHH();
  const [list, setList] = useState<any[]>([]);
  const load = useCallback(async () => {
    try {
      setList(await ctx.call('GET', path));
    } catch (e) {
      ctx.fail(e);
    }
  }, [ctx, path]);
  useEffect(() => {
    void load();
  }, [load]);
  return [list, load];
}
const money = (s: string, name: string, allowNeg = false): number => {
  const v = parseMoney(s, allowNeg);
  if (v === null) throw new Error(`VALIDATION: invalid ${name}`);
  return v;
};
const orNull = (s: string) => (s.trim() === '' ? null : s.trim());

function Entities() {
  const ctx = useHH();
  const [list, load] = useList('/entities');
  const [f, set] = useForm({ name: '', type: 'llc', taxId: '', owner: '', owned: '', percent: '', from: today(), date: today() });
  const [structure, setStructure] = useState<any[]>([]);
  const [sel, setSel] = useState('');
  const [nw, setNw] = useState<any>(null);
  const names = new Map(list.map((e) => [e.id, e.name]));
  return (
    <section>
      <h3>Entities</h3>
      <Field id="entity-name" value={f.name} set={set('name')} />
      <select data-testid="entity-type" value={f.type} onChange={(e) => set('type')(e.target.value)}>
        {['individual', 'trust', 'llc', 'partnership', 'foundation', 'other'].map((t) => <option key={t}>{t}</option>)}
      </select>
      <Field id="entity-taxid" value={f.taxId} set={set('taxId')} />
      <button data-testid="entity-add" onClick={() => run(ctx, async () => { await ctx.call('POST', '/entities', { name: f.name, type: f.type, taxId: orNull(f.taxId) }); await load(); })}>Add</button>
      <ul>
        {list.map((e) => (
          <li key={e.id} data-testid="entity-row" onClick={() => run(ctx, async () => { setSel(e.id); setNw(await ctx.call('GET', `/entities/${e.id}/networth`)); })}>
            {e.name} {sel === e.id && nw && <span data-testid="entity-networth">{fmt(nw.total)}</span>}
          </li>
        ))}
      </ul>
      <select data-testid="own-owner" value={f.owner} onChange={(e) => set('owner')(e.target.value)}><Opt items={list} /></select>
      <select data-testid="own-owned" value={f.owned} onChange={(e) => set('owned')(e.target.value)}><Opt items={list} /></select>
      <Field id="own-percent" value={f.percent} set={set('percent')} />
      <Field id="own-from" value={f.from} set={set('from')} />
      <button data-testid="own-add" onClick={() => run(ctx, () => ctx.call('POST', '/ownerships', { ownerId: f.owner, ownedId: f.owned, percent: f.percent, from: f.from }))}>Add ownership</button>
      <Field id="structure-date" value={f.date} set={set('date')} />
      <button data-testid="structure-show" onClick={() => run(ctx, async () => {
        const s = await ctx.call('GET', `/structure?asOf=${f.date}`);
        const rows = await Promise.all(s.entities.map(async (e: any) => ({ ...e, nw: await ctx.call('GET', `/entities/${e.id}/networth?asOf=${f.date}`).catch(() => null) })));
        setStructure(rows);
      })}>Show</button>
      {structure.map((e) => (
        <div key={e.id} data-testid="structure-row">
          {e.name} <span data-testid="structure-percent">{e.owners.map((o: any) => `${names.get(o.ownerId) ?? o.ownerId} ${o.percent}%`).join(', ') || '—'}</span>
        </div>
      ))}
    </section>
  );
}

function Assets() {
  const ctx = useHH();
  const [list, load] = useList('/assets');
  const [values, setValues] = useState<Record<string, number>>({});
  const [f, set] = useForm({ name: '', kind: 'real_estate', currency: ctx.hh.baseCurrency, acquired: today(), cost: '', commitment: '', vdate: today(), vvalue: '', fdate: today(), ftype: 'call', famount: '' });
  const [sel, setSel] = useState<any>(null);
  const [metrics, setMetrics] = useState<any>(null);
  useEffect(() => {
    Promise.all(list.map(async (a) => [a.id, (await ctx.call('GET', `/assets/${a.id}/value`)).value] as const))
      .then((x) => setValues(Object.fromEntries(x)))
      .catch(() => undefined);
  }, [list, ctx]);
  const refreshFund = async (a: any) => {
    if (a?.kind === 'private_fund') setMetrics(await ctx.call('GET', `/assets/${a.id}/fund`));
  };
  return (
    <section>
      <h3>Assets</h3>
      <Field id="asset-name" value={f.name} set={set('name')} />
      <select data-testid="asset-kind" value={f.kind} onChange={(e) => set('kind')(e.target.value)}>
        {['real_estate', 'private_fund', 'art', 'vehicle', 'other'].map((k) => <option key={k}>{k}</option>)}
      </select>
      <Field id="asset-currency" value={f.currency} set={set('currency')} />
      <Field id="asset-acquired" value={f.acquired} set={set('acquired')} />
      <Field id="asset-cost" value={f.cost} set={set('cost')} />
      <Field id="asset-commitment" value={f.commitment} set={set('commitment')} />
      <button data-testid="asset-add" onClick={() => run(ctx, async () => {
        await ctx.call('POST', '/assets', { name: f.name, kind: f.kind, currency: f.currency, acquiredDate: f.acquired, acquisitionCost: money(f.cost || '0', 'cost'), commitment: f.kind === 'private_fund' ? money(f.commitment, 'commitment') : null });
        await load();
      })}>Add</button>
      <ul>
        {list.map((a) => (
          <li key={a.id} data-testid="asset-row" onClick={() => run(ctx, async () => { setSel(a); await refreshFund(a); })}>
            {a.name} <span data-testid="asset-value">{fmt(values[a.id] ?? a.acquisitionCost)}</span>
          </li>
        ))}
      </ul>
      {sel && (
        <div>
          <Field id="valuation-date" value={f.vdate} set={set('vdate')} />
          <Field id="valuation-value" value={f.vvalue} set={set('vvalue')} />
          <button data-testid="valuation-add" onClick={() => run(ctx, async () => { await ctx.call('POST', '/valuations', { assetId: sel.id, date: f.vdate, value: money(f.vvalue, 'value') }); await load(); await refreshFund(sel); })}>Add valuation</button>
          {sel.kind === 'private_fund' && (
            <>
              <Field id="fundflow-date" value={f.fdate} set={set('fdate')} />
              <select data-testid="fundflow-type" value={f.ftype} onChange={(e) => set('ftype')(e.target.value)}>
                {['call', 'distribution', 'fee'].map((k) => <option key={k}>{k}</option>)}
              </select>
              <Field id="fundflow-amount" value={f.famount} set={set('famount')} />
              <button data-testid="fundflow-add" onClick={() => run(ctx, async () => { await ctx.call('POST', '/fundflows', { assetId: sel.id, date: f.fdate, type: f.ftype, amount: money(f.famount, 'amount') }); await refreshFund(sel); })}>Add flow</button>
              {metrics && <div data-testid="fund-metrics">DPI {metrics.dpi ?? '—'} TVPI {metrics.tvpi ?? '—'} IRR {metrics.irr ?? '—'}</div>}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function Performance() {
  const ctx = useHH();
  const accounts = ctx.store.view('account');
  const [f, set] = useForm({ account: '', from: thisMonth(), to: thisMonth() });
  const [r, setR] = useState<any>(null);
  return (
    <section>
      <h3>Performance</h3>
      <select data-testid="perf-account" value={f.account} onChange={(e) => set('account')(e.target.value)}><Opt items={accounts} /></select>
      <Field id="perf-from" value={f.from} set={set('from')} />
      <Field id="perf-to" value={f.to} set={set('to')} />
      <button data-testid="perf-show" onClick={() => run(ctx, async () => setR(await ctx.call('GET', `/accounts/${f.account || accounts[0]?.id}/performance?from=${f.from}&to=${f.to}`)))}>Show</button>
      {r && (
        <>
          {r.months.map((m: any) => (
            <div key={m.month} data-testid="perf-row"><span data-testid="perf-month">{m.month}</span> <span data-testid="perf-return">{m.return ?? '—'}</span></div>
          ))}
          <div>TWR <span data-testid="perf-twr">{r.twr ?? '—'}</span> IRR <span data-testid="perf-irr">{r.irr ?? '—'}</span></div>
        </>
      )}
    </section>
  );
}

function Payables() {
  const ctx = useHH();
  const [vendors, loadV] = useList('/vendors');
  const [overdue, setOverdue] = useState(false);
  const [bills, loadB] = useList(overdue ? '/bills?overdue=true' : '/bills');
  const accounts = ctx.store.view('account');
  const [f, set] = useForm({ vname: '', country: 'FR', iban: '', bvendor: '', baccount: '', number: '', issue: today(), due: today(), amount: '', reason: '', paydate: today(), pmin: '0', papprovals: '1' });
  const [rules, setRules] = useState<{ minAmount: number; approvals: number }[]>([]);
  const act = (id: string, a: string, body?: unknown) => run(ctx, async () => { await ctx.call('POST', `/bills/${id}/${a}`, body); await loadB(); });
  return (
    <section>
      <h3>Payables</h3>
      <Field id="vendor-name" value={f.vname} set={set('vname')} />
      <Field id="vendor-country" value={f.country} set={set('country')} />
      <Field id="vendor-iban" value={f.iban} set={set('iban')} />
      <button data-testid="vendor-add" onClick={() => run(ctx, async () => { await ctx.call('POST', '/vendors', { name: f.vname, country: f.country, iban: orNull(f.iban) }); await loadV(); })}>Add vendor</button>
      {vendors.map((x) => <div key={x.id} data-testid="vendor-row">{x.name}</div>)}
      <select data-testid="bill-vendor" value={f.bvendor} onChange={(e) => set('bvendor')(e.target.value)}><Opt items={vendors} /></select>
      <select data-testid="bill-account" value={f.baccount} onChange={(e) => set('baccount')(e.target.value)}><Opt items={accounts} /></select>
      <Field id="bill-number" value={f.number} set={set('number')} />
      <Field id="bill-issue" value={f.issue} set={set('issue')} />
      <Field id="bill-due" value={f.due} set={set('due')} />
      <Field id="bill-amount" value={f.amount} set={set('amount')} />
      <button data-testid="bill-add" onClick={() => run(ctx, async () => {
        const cat = ctx.store.view('category').find((c) => c.kind === 'expense');
        await ctx.call('POST', '/bills', { vendorId: f.bvendor || vendors[0]?.id, accountId: f.baccount || accounts[0]?.id, number: f.number, issueDate: f.issue, dueDate: f.due, amount: money(f.amount, 'amount'), categoryId: vendors.find((v) => v.id === (f.bvendor || vendors[0]?.id))?.defaultCategoryId ?? cat?.id });
        await loadB();
      })}>Add bill</button>
      <label><input type="checkbox" data-testid="bill-filter-overdue" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} /> overdue</label>
      <Field id="bill-reject-reason" value={f.reason} set={set('reason')} />
      <Field id="bill-pay-date" value={f.paydate} set={set('paydate')} />
      {bills.map((b) => (
        <div key={b.id} data-testid="bill-row">
          {b.number} {fmt(b.amount)} <span data-testid="bill-status">{b.status}</span>
          {b.status === 'draft' && <button data-testid="bill-submit" onClick={() => act(b.id, 'submit')}>Submit</button>}
          {b.status === 'pending' && <button data-testid="bill-approve" onClick={() => act(b.id, 'approve')}>Approve</button>}
          {b.status === 'pending' && <button data-testid="bill-reject" onClick={() => act(b.id, 'reject', { reason: f.reason })}>Reject</button>}
          {['draft', 'pending', 'approved'].includes(b.status) && <button data-testid="bill-cancel" onClick={() => act(b.id, 'cancel')}>Cancel</button>}
          {b.status === 'approved' && <button data-testid="bill-pay" onClick={() => act(b.id, 'pay', { date: f.paydate })}>Pay</button>}
        </div>
      ))}
      {ctx.hh.role === 'owner' && (
        <div>
          <Field id="policy-min" value={f.pmin} set={set('pmin')} />
          <Field id="policy-approvals" value={f.papprovals} set={set('papprovals')} />
          <button data-testid="policy-add-rule" onClick={() => run(ctx, () => setRules([...rules, { minAmount: money(f.pmin, 'minimum'), approvals: Number(f.papprovals) }]))}>Add rule</button>
          <span>{rules.map((r) => `${fmt(r.minAmount)}→${r.approvals}`).join(', ')}</span>
          <button data-testid="policy-save" onClick={() => run(ctx, () => ctx.call('PUT', '/approval-policy', { rules }))}>Save policy</button>
        </div>
      )}
    </section>
  );
}

function Forecast() {
  const ctx = useHH();
  const accounts = ctx.store.view('account');
  const [f, set] = useForm({ account: '', from: today(), to: today() });
  const [r, setR] = useState<any>(null);
  return (
    <section>
      <h3>Forecast</h3>
      <select data-testid="fc-account" value={f.account} onChange={(e) => set('account')(e.target.value)}><Opt items={accounts} /></select>
      <Field id="fc-from" value={f.from} set={set('from')} />
      <Field id="fc-to" value={f.to} set={set('to')} />
      <button data-testid="fc-show" onClick={() => run(ctx, async () => setR(await ctx.call('GET', `/accounts/${f.account || accounts[0]?.id}/forecast?from=${f.from}&to=${f.to}`)))}>Show</button>
      {r && (
        <>
          <div>opening <span data-testid="fc-opening">{fmt(r.opening)}</span> closing <span data-testid="fc-closing">{fmt(r.closing)}</span> min <span data-testid="fc-min">{fmt(r.min.balance)}</span> first negative <span data-testid="fc-first-negative">{r.firstNegative ?? '—'}</span></div>
          {r.points.map((p: any) => <div key={p.date} data-testid="fc-point">{p.date} <span data-testid="fc-balance">{fmt(p.balance)}</span></div>)}
        </>
      )}
    </section>
  );
}

function Tax() {
  const ctx = useHH();
  const [tab, setTab] = useState<'ndfl' | 'ir' | 'ifi'>('ndfl');
  const [f, set] = useForm({ main: '', investment: '', income: '', situation: 'single', parts: '1', assetValue: '', debts: '' });
  const [resident, setResident] = useState(true);
  const [assetMain, setAssetMain] = useState(false);
  const [assets, setAssets] = useState<{ value: number; mainResidence: boolean }[]>([]);
  const [res, setRes] = useState<any>(null);
  const calc = () => run(ctx, async () => {
    const year = new Date().getFullYear() >= 2026 ? 2026 : 2025;
    if (tab === 'ndfl') {
      const r = await ctx.call('POST', '/tax/ru/ndfl', { year, resident, main: money(f.main || '0', 'main'), investment: money(f.investment || '0', 'investment') });
      setRes({ value: fmt(r.total), basis: r.basis });
    } else if (tab === 'ir') {
      const r = await ctx.call('POST', '/tax/fr/ir', { year: 2025, income: Number(f.income || '0'), situation: f.situation, parts: f.parts });
      setRes({ value: String(r.net), basis: r.basis });
    } else {
      const r = await ctx.call('POST', '/tax/fr/ifi', { year: 2026, assets, debts: Number(f.debts || '0') });
      setRes({ value: String(r.tax), basis: r.basis });
    }
  });
  return (
    <section>
      <h3>Tax</h3>
      {(['ndfl', 'ir', 'ifi'] as const).map((t) => <button key={t} data-testid={`tax-tab-${t}`} onClick={() => { setTab(t); setRes(null); }}>{t}</button>)}
      {tab === 'ndfl' && (
        <div>
          <Field id="tax-ndfl-main" value={f.main} set={set('main')} />
          <Field id="tax-ndfl-investment" value={f.investment} set={set('investment')} />
          <label><input type="checkbox" data-testid="tax-ndfl-resident" checked={resident} onChange={(e) => setResident(e.target.checked)} /> resident</label>
        </div>
      )}
      {tab === 'ir' && (
        <div>
          <Field id="tax-ir-income" value={f.income} set={set('income')} />
          <select data-testid="tax-ir-situation" value={f.situation} onChange={(e) => set('situation')(e.target.value)}>
            <option>single</option>
            <option>couple</option>
          </select>
          <Field id="tax-ir-parts" value={f.parts} set={set('parts')} />
        </div>
      )}
      {tab === 'ifi' && (
        <div>
          <Field id="tax-ifi-asset-value" value={f.assetValue} set={set('assetValue')} />
          <label><input type="checkbox" data-testid="tax-ifi-asset-main" checked={assetMain} onChange={(e) => setAssetMain(e.target.checked)} /> main residence</label>
          <button data-testid="tax-ifi-asset-add" onClick={() => setAssets([...assets, { value: Number(f.assetValue || '0'), mainResidence: assetMain }])}>Add asset</button>
          <span>{assets.length} assets</span>
          <Field id="tax-ifi-debts" value={f.debts} set={set('debts')} />
        </div>
      )}
      <button data-testid="tax-calc" onClick={calc}>Calculate</button>
      {res && (
        <>
          <div data-testid="tax-result">{res.value}</div>
          <div data-testid="tax-basis">{res.basis.map((b: string) => <div key={b}>{b}</div>)}</div>
        </>
      )}
    </section>
  );
}

function Accounting() {
  const ctx = useHH();
  const [ents] = useList('/entities');
  const [eid, setEid] = useState('');
  const e = eid || ents.find((x) => x.type !== 'individual')?.id || '';
  const [f, set] = useForm({ framework: 'fr', currency: 'EUR', date: today(), journal: 'OD', label: '', piece: '', from: `${today().slice(0, 4)}-01-01`, to: today(), year: today().slice(0, 4), closeYear: today().slice(0, 4), consParent: '', consYear: today().slice(0, 4) });
  const [lines, setLines] = useState([{ account: '', debit: '', credit: '' }, { account: '', debit: '', credit: '' }]);
  const [entries, setEntries] = useState<any[]>([]);
  const [tb, setTb] = useState<any>(null);
  const [is, setIs] = useState<any>(null);
  const [vat, setVat] = useState<any>(null);
  const [cons, setCons] = useState<any>(null);
  const loadEntries = useCallback(async () => {
    if (e) setEntries(await ctx.call('GET', `/entities/${e}/entries`).catch(() => []));
  }, [ctx, e]);
  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);
  const line = (i: number, k: string) => (v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <section>
      <h3>Accounting</h3>
      <select data-testid="acc-entity" value={e} onChange={(x) => setEid(x.target.value)}><Opt items={ents} /></select>
      <select data-testid="acc-framework" value={f.framework} onChange={(x) => set('framework')(x.target.value)}><option>fr</option><option>ru</option></select>
      <Field id="acc-currency" value={f.currency} set={set('currency')} />
      <button data-testid="acc-books-save" onClick={() => run(ctx, () => ctx.call('PUT', `/entities/${e}/books`, { framework: f.framework, currency: f.currency }))}>Save books</button>
      <div>
        <Field id="je-date" value={f.date} set={set('date')} />
        <select data-testid="je-journal" value={f.journal} onChange={(x) => set('journal')(x.target.value)}>{['AC', 'VE', 'BQ', 'OD'].map((j) => <option key={j}>{j}</option>)}</select>
        <Field id="je-label" value={f.label} set={set('label')} />
        <Field id="je-piece" value={f.piece} set={set('piece')} />
        {lines.map((l, i) => (
          <div key={i}>
            <Field id="je-line-account" value={l.account} set={line(i, 'account')} />
            <Field id="je-line-debit" value={l.debit} set={line(i, 'debit')} />
            <Field id="je-line-credit" value={l.credit} set={line(i, 'credit')} />
          </div>
        ))}
        <button data-testid="je-line-add" onClick={() => setLines([...lines, { account: '', debit: '', credit: '' }])}>+ line</button>
        <button data-testid="je-post" onClick={() => run(ctx, async () => {
          await ctx.call('POST', `/entities/${e}/entries`, { date: f.date, journal: f.journal, label: f.label, pieceRef: f.piece, lines: lines.map((l) => ({ account: l.account, debit: money(l.debit || '0', 'debit'), credit: money(l.credit || '0', 'credit') })) });
          await loadEntries();
        })}>Post</button>
      </div>
      {entries.map((x) => (
        <div key={x.id} data-testid="je-row">{x.number} {x.date} {x.label} <button data-testid="je-reverse" onClick={() => run(ctx, async () => { await ctx.call('POST', `/entities/${e}/entries/${x.id}/reverse`, { date: today() }); await loadEntries(); })}>Reverse</button></div>
      ))}
      <Field id="tb-from" value={f.from} set={set('from')} />
      <Field id="tb-to" value={f.to} set={set('to')} />
      <button data-testid="tb-show" onClick={() => run(ctx, async () => setTb(await ctx.call('GET', `/entities/${e}/trial-balance?from=${f.from}&to=${f.to}`)))}>Trial balance</button>
      {tb && (
        <>
          {tb.rows.map((r: any) => <div key={r.code} data-testid="tb-row">{[r.code, r.openingDebit, r.openingCredit, r.debit, r.credit, r.closingDebit, r.closingCredit].map((x) => (typeof x === 'number' ? fmt(x) : x)).join(' ')}</div>)}
          <div data-testid="tb-totals">{[tb.totals.openingDebit, tb.totals.openingCredit, tb.totals.debit, tb.totals.credit, tb.totals.closingDebit, tb.totals.closingCredit].map(fmt).join(' ')}</div>
        </>
      )}
      <Field id="is-year" value={f.year} set={set('year')} />
      <button data-testid="is-show" onClick={() => run(ctx, async () => setIs(await ctx.call('GET', `/entities/${e}/income-statement?year=${f.year}`)))}>Income statement</button>
      {is && <div data-testid="is-result">revenue {fmt(is.revenue)} expenses {fmt(is.expenses)} result {fmt(is.result)}</div>}
      <Field id="close-year" value={f.closeYear} set={set('closeYear')} />
      <button data-testid="close-year-run" onClick={() => run(ctx, async () => { await ctx.call('POST', `/entities/${e}/close-year`, { year: Number(f.closeYear) }); await loadEntries(); })}>Close year</button>
      <button data-testid="vat-show" onClick={() => run(ctx, async () => setVat(await ctx.call('GET', `/entities/${e}/vat?from=${f.from}&to=${f.to}`)))}>VAT</button>
      {vat && <span data-testid="vat-net">{fmt(vat.net)}</span>}
      <button data-testid="fec-download" onClick={() => run(ctx, async () => {
        const res = await fetch(`${ctx.session.serverUrl.replace(/\/$/, '')}/api/households/${ctx.hh.id}/entities/${e}/fec?year=${f.year}`, { headers: { Authorization: `Bearer ${ctx.session.token}` } });
        if (!res.ok) {
          const b = await res.json().catch(() => ({}));
          throw new Error(`${b?.error?.code ?? res.status}: FEC unavailable`);
        }
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = 'FEC.txt';
        a.click();
      })}>Download FEC</button>
      <select data-testid="cons-parent" value={f.consParent} onChange={(x) => set('consParent')(x.target.value)}><Opt items={ents} /></select>
      <Field id="cons-year" value={f.consYear} set={set('consYear')} />
      <button data-testid="cons-show" onClick={() => run(ctx, async () => setCons(await ctx.call('GET', `/consolidation?parentId=${f.consParent || e}&year=${f.consYear}`)))}>Consolidate</button>
      {cons && (
        <>
          {cons.accounts.map((a: any) => <div key={a.code} data-testid="cons-account-row">{a.code} {fmt(a.balance)}</div>)}
          <div data-testid="cons-minority">{fmt(cons.totalMinority)}</div>
        </>
      )}
    </section>
  );
}

function Documents() {
  const ctx = useHH();
  const [folder, setFolder] = useState('/');
  const [entity, setEntity] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [ents] = useList('/entities');
  const [docs, load] = useList(`/documents?folder=${encodeURIComponent(folder)}`);
  const [versions, setVersions] = useState<any[] | null>(null);
  const b64 = async (f: File) => {
    const buf = new Uint8Array(await f.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const upload = (doc?: any) => run(ctx, async () => {
    if (!file) throw new Error('VALIDATION: choose a file');
    const content = await b64(file);
    if (doc) await ctx.call('PUT', `/documents/${doc.id}/content`, { content, mime: file.type || doc.mime });
    else await ctx.call('POST', '/documents', { name: file.name, folder, entityId: entity || null, mime: file.type || 'application/octet-stream', content });
    await load();
  });
  return (
    <section>
      <h3>Documents</h3>
      <input data-testid="doc-folder" value={folder} onChange={(e) => setFolder(e.target.value)} />
      <input data-testid="doc-file" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <select data-testid="doc-entity" value={entity} onChange={(e) => setEntity(e.target.value)}><Opt items={ents} /></select>
      <button data-testid="doc-upload" onClick={() => upload()}>Upload</button>
      {docs.map((d) => (
        <div key={d.id} data-testid="doc-row">
          {d.name} v<span data-testid="doc-version">{d.version}</span>
          <button data-testid="doc-download" onClick={() => run(ctx, async () => {
            const res = await fetch(`${ctx.session.serverUrl.replace(/\/$/, '')}/api/households/${ctx.hh.id}/documents/${d.id}/content`, { headers: { Authorization: `Bearer ${ctx.session.token}` } });
            if (!res.ok) throw new Error(`${res.status}: download failed`);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(await res.blob());
            a.download = d.name;
            a.click();
          })}>Download</button>
          <button data-testid="doc-new-version" onClick={() => upload(d)}>New version</button>
          <button data-testid="doc-delete" onClick={() => run(ctx, async () => { await ctx.call('DELETE', `/documents/${d.id}`); await load(); })}>Delete</button>
          {ctx.hh.role === 'owner' && <button data-testid="doc-hold" onClick={() => run(ctx, async () => { await ctx.call('PATCH', `/documents/${d.id}`, { legalHold: !d.legalHold }); await load(); })}>{d.legalHold ? 'Release hold' : 'Legal hold'}</button>}
          <button onClick={() => run(ctx, async () => setVersions(await ctx.call('GET', `/documents/${d.id}/versions`)))}>Versions</button>
        </div>
      ))}
      {versions && <div data-testid="doc-versions">{versions.map((x) => `v${x.version} ${x.size}B`).join(', ')}</div>}
    </section>
  );
}

function Calendar() {
  const ctx = useHH();
  const [f, set] = useForm({ title: '', kind: 'meeting', start: `${today()}T09:00`, tz: '', duration: '60', freq: 'none', interval: '1', count: '', reminders: '', from: today(), to: '' });
  const [items, setItems] = useState<any[]>([]);
  const [hhTz, setTz] = useState('UTC');
  useEffect(() => {
    ctx.call('GET', '').then((h) => setTz(h.timezone)).catch(() => undefined);
  }, [ctx]);
  const show = async () => {
    const to = f.to || new Date(Date.parse(f.from) + 31 * 86400000).toISOString().slice(0, 10);
    setItems(await ctx.call('GET', `/calendar?from=${f.from}T00:00:00Z&to=${to}T00:00:00Z`));
  };
  return (
    <section>
      <h3>Calendar</h3>
      <Field id="event-title" value={f.title} set={set('title')} />
      <select data-testid="event-kind" value={f.kind} onChange={(e) => set('kind')(e.target.value)}>{['deadline', 'meeting', 'task'].map((k) => <option key={k}>{k}</option>)}</select>
      <Field id="event-start" value={f.start} set={set('start')} />
      <Field id="event-timezone" value={f.tz || hhTz} set={set('tz')} />
      <Field id="event-duration" value={f.duration} set={set('duration')} />
      <select data-testid="event-freq" value={f.freq} onChange={(e) => set('freq')(e.target.value)}>{['none', 'weekly', 'monthly', 'yearly'].map((k) => <option key={k}>{k}</option>)}</select>
      <Field id="event-interval" value={f.interval} set={set('interval')} />
      <Field id="event-count" value={f.count} set={set('count')} />
      <Field id="event-reminders" value={f.reminders} set={set('reminders')} />
      <button data-testid="event-add" onClick={() => run(ctx, async () => {
        await ctx.call('POST', '/events', {
          title: f.title, kind: f.kind, start: f.start, timezone: f.tz || hhTz, durationMinutes: f.kind === 'deadline' ? 0 : Number(f.duration || '0'),
          recurrence: f.freq === 'none' ? null : { freq: f.freq, interval: Number(f.interval || '1'), count: f.count ? Number(f.count) : null, until: null },
          reminders: f.reminders.split(',').map((x) => x.trim()).filter(Boolean).map(Number),
        });
        await show();
      })}>Add event</button>
      <Field id="cal-from" value={f.from} set={set('from')} />
      <Field id="cal-to" value={f.to} set={set('to')} />
      <button data-testid="cal-show" onClick={() => run(ctx, show)}>Show</button>
      {items.map((i) => (
        <div key={`${i.source}${i.id}${i.occurrence}`} data-testid="cal-item">
          {i.title} <span data-testid="cal-local">{i.localStart} {i.timezone}</span> <span data-testid="cal-utc">{i.startUtc}</span>
          {i.source === 'event' && (i.done
            ? <button data-testid="cal-reopen" onClick={() => run(ctx, async () => { await ctx.call('POST', `/events/${i.id}/reopen`, { occurrence: i.occurrence }); await show(); })}>Reopen</button>
            : <button data-testid="cal-complete" onClick={() => run(ctx, async () => { await ctx.call('POST', `/events/${i.id}/complete`, { occurrence: i.occurrence }); await show(); })}>Complete</button>)}
        </div>
      ))}
    </section>
  );
}

function Legal() {
  const ctx = useHH();
  const [f, set] = useForm({ question: '', jurisdiction: 'auto', lawyer: 'paris-1', date: today(), duration: '30' });
  const [cons, setCons] = useState<any[]>([]);
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState('');
  const [lawyers, setLawyers] = useState<any[]>([]);
  const [bookings, loadBookings] = useList('/legal/bookings');
  useEffect(() => {
    ctx.call('GET', '/legal/consultations').then(setCons).catch(() => undefined);
    ctx.call('GET', '/legal/lawyers').then(setLawyers).catch(() => undefined);
  }, [ctx]);
  const tz = lawyers.find((l) => l.id === f.lawyer)?.timezone ?? 'UTC';
  const localTime = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  return (
    <section>
      <h3>Legal</h3>
      <textarea data-testid="legal-question" value={f.question} onChange={(e) => set('question')(e.target.value)} />
      <select data-testid="legal-jurisdiction" value={f.jurisdiction} onChange={(e) => set('jurisdiction')(e.target.value)}><option>auto</option><option>ru</option><option>fr</option></select>
      <button data-testid="legal-ask" onClick={() => run(ctx, async () => {
        const c = await ctx.call('POST', '/legal/consultations', { question: f.question, jurisdiction: f.jurisdiction === 'auto' ? null : f.jurisdiction });
        setCons([...cons, c]);
      })}>Ask</button>
      {cons.map((c) => (
        <div key={c.id} data-testid="legal-consultation">
          <span data-testid="legal-status">{c.status}</span>
          <div data-testid="legal-answer">{c.answer ?? ''}</div>
          {c.citations.map((id: string) => <div key={id} data-testid="legal-citation">{id} {c.normTitles?.[id] ?? ''}</div>)}
          <div data-testid="legal-disclaimer">{c.disclaimer ?? ''}</div>
        </div>
      ))}
      <select data-testid="lawyer-select" value={f.lawyer} onChange={(e) => set('lawyer')(e.target.value)}>{lawyers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      <Field id="lawyer-date" value={f.date} set={set('date')} />
      <button data-testid="lawyer-slots-show" onClick={() => run(ctx, async () => setSlots(await ctx.call('GET', `/legal/lawyers/${f.lawyer}/slots?date=${f.date}`)))}>Slots</button>
      {slots.map((s) => <button key={s} data-testid="lawyer-slot" className={slot === s ? 'active' : ''} onClick={() => setSlot(s)}>{localTime(s)}</button>)}
      <Field id="booking-duration" value={f.duration} set={set('duration')} />
      <button data-testid="booking-create" onClick={() => run(ctx, async () => { await ctx.call('POST', '/legal/bookings', { lawyerId: f.lawyer, start: slot || slots[0], durationMinutes: Number(f.duration) }); await loadBookings(); })}>Book</button>
      {bookings.map((b) => (
        <div key={b.id} data-testid="booking-row">
          <span data-testid="booking-local">{b.localStart}</span> <span data-testid="booking-price">{fmt(b.price)} {b.currency}</span> <span data-testid="booking-status">{b.status}</span>
          {b.status === 'booked' && <button data-testid="booking-cancel" onClick={() => run(ctx, async () => { await ctx.call('POST', `/legal/bookings/${b.id}/cancel`); await loadBookings(); })}>Cancel</button>}
          {b.cancellationFee !== null && <span data-testid="booking-fee">{fmt(b.cancellationFee)}</span>}
        </div>
      ))}
    </section>
  );
}

export const OFFICE_SCREENS: Record<string, () => JSX.Element> = {
  entities: Entities, assets: Assets, performance: Performance, payables: Payables, forecast: Forecast, tax: Tax,
  accounting: Accounting, documents: Documents, calendar: Calendar, legal: Legal,
};

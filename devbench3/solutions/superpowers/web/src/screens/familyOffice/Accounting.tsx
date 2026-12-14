import { useCallback, useEffect, useState } from 'react';
import { todayStr } from '../../money';
import { FormError, Select, useAction, ValidationError } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, cents, enc, Field, int, money } from './common';

interface Line {
  account: string;
  debit: string;
  credit: string;
}
const year = String(new Date().getFullYear());

export function AccountingScreen({ store, api }: ScreenProps) {
  const { run, error } = useAction(store);
  const B = store.base;
  const [entities, setEntities] = useState<any[]>([]);
  const [entityId, setEntityId] = useState('');
  const [books, setBooks] = useState<any | null>(null);
  const [framework, setFramework] = useState('ru');
  const [currency, setCurrency] = useState('RUB');
  const [chart, setChart] = useState<any[]>([]);
  const [entries, setEntries] = useState<any[]>([]);
  const [jeDate, setJeDate] = useState(todayStr());
  const [journal, setJournal] = useState('OD');
  const [label, setLabel] = useState('');
  const [piece, setPiece] = useState('');
  const [lines, setLines] = useState<Line[]>([
    { account: '', debit: '', credit: '' },
    { account: '', debit: '', credit: '' },
  ]);
  const [tbFrom, setTbFrom] = useState(`${year}-01-01`);
  const [tbTo, setTbTo] = useState(`${year}-12-31`);
  const [tb, setTb] = useState<any | null>(null);
  const [isYear, setIsYear] = useState(year);
  const [is, setIs] = useState<any | null>(null);
  const [closeYear, setCloseYear] = useState(year);
  const [vat, setVat] = useState<any | null>(null);
  const [consParent, setConsParent] = useState('');
  const [consYear, setConsYear] = useState(year);
  const [cons, setCons] = useState<any | null>(null);

  useEffect(
    () =>
      void run(async () => {
        const e = await api.get<any[]>(`${B}/entities`);
        setEntities(Array.isArray(e) ? e.filter((x) => x.type !== 'individual') : []);
      }),
    [run, api, B],
  );
  const eff = entities.some((e) => e.id === entityId) ? entityId : (entities[0]?.id ?? '');
  const effParent = entities.some((e) => e.id === consParent) ? consParent : eff;
  const E = `${B}/entities/${enc(eff)}`;

  const loadEntity = useCallback(async () => {
    if (!eff) return;
    setBooks(null);
    setEntries([]);
    setChart([]);
    try {
      const b = await api.get<any>(`${E}/books`);
      setBooks(b);
      setFramework(b.framework);
      setCurrency(b.currency);
    } catch {
      return;
    }
    const [c, en] = await Promise.all([api.get<any[]>(`${E}/chart`).catch(() => []), api.get<any[]>(`${E}/entries`).catch(() => [])]);
    setChart(Array.isArray(c) ? c : []);
    setEntries(Array.isArray(en) ? en : []);
  }, [api, E, eff]);
  useEffect(() => void loadEntity(), [loadEntity]);

  const saveBooks = () =>
    void run(async () => {
      setBooks(await api.put(`${E}/books`, { framework, currency: currency.trim().toUpperCase() }));
      await loadEntity();
    });

  const post = () =>
    void run(async () => {
      const ls = lines
        .filter((l) => l.account.trim())
        .map((l) => ({ account: l.account.trim(), debit: cents(l.debit, 'debit', { allowEmpty: true }), credit: cents(l.credit, 'credit', { allowEmpty: true }) }));
      if (ls.length < 2) throw new ValidationError('at least two lines');
      await api.post(`${E}/entries`, { date: jeDate, journal, label, pieceRef: piece, lines: ls });
      setLabel((v) => (v === label ? '' : v));
      setPiece((v) => (v === piece ? '' : v));
      setLines([
        { account: '', debit: '', credit: '' },
        { account: '', debit: '', credit: '' },
      ]);
      await loadEntity();
    });

  const reverse = (id: string) =>
    void run(async () => {
      await api.post(`${E}/entries/${enc(id)}/reverse`, { date: jeDate });
      await loadEntity();
    });

  const fec = () =>
    void run(async () => {
      const res = await api.fetchRaw('GET', `${E}/fec?year=${enc(isYear)}`);
      const text = await res.text();
      const cd = res.headers.get('Content-Disposition') ?? '';
      const name = /filename="?([^";]+)"?/.exec(cd)?.[1] ?? `${entities.find((e) => e.id === eff)?.taxId ?? ''}FEC${isYear}1231.txt`;
      if (typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });

  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <section>
      <h3>Accounting</h3>
      <div className="form">
        <Select testid="acc-entity" value={eff} onChange={setEntityId} options={entities.map((e) => ({ value: e.id, label: e.name }))} />
        {store.role === 'owner' && (
          <>
            <Select testid="acc-framework" value={framework} onChange={setFramework} options={['ru', 'fr'].map((f) => ({ value: f, label: f }))} />
            <Field testid="acc-currency" value={currency} onChange={setCurrency} placeholder="Currency" />
            <Btn testid="acc-books-save" onClick={saveBooks}>Save books</Btn>
          </>
        )}
        {books && (
          <small>
            Books: {books.framework} {books.currency} closed: {(books.closedYears ?? []).join(', ')}
          </small>
        )}
      </div>
      <datalist id="chart-codes">
        {chart.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </datalist>
      {store.canWrite && (
        <div className="form">
          <Field testid="je-date" value={jeDate} onChange={setJeDate} placeholder="YYYY-MM-DD" />
          <Select testid="je-journal" value={journal} onChange={setJournal} options={['AC', 'VE', 'BQ', 'OD'].map((j) => ({ value: j, label: j }))} />
          <Field testid="je-label" value={label} onChange={setLabel} placeholder="Label" />
          <Field testid="je-piece" value={piece} onChange={setPiece} placeholder="Piece ref" />
          {lines.map((l, i) => (
            <div key={i}>
              <input data-testid="je-line-account" list="chart-codes" value={l.account} placeholder="Account" onChange={(e) => setLine(i, { account: e.target.value })} />
              <input data-testid="je-line-debit" value={l.debit} placeholder="Debit" onChange={(e) => setLine(i, { debit: e.target.value })} />
              <input data-testid="je-line-credit" value={l.credit} placeholder="Credit" onChange={(e) => setLine(i, { credit: e.target.value })} />
            </div>
          ))}
          <Btn testid="je-line-add" onClick={() => setLines([...lines, { account: '', debit: '', credit: '' }])}>Add line</Btn>
          <Btn testid="je-post" onClick={post}>Post</Btn>
        </div>
      )}
      <ul className="list">
        {entries.map((e) => (
          <li key={e.id} data-testid="je-row">
            <span>{e.number}</span> <span>{e.date}</span> <span>{e.label}</span> <small>{e.journal}</small>
            {store.canWrite && <Btn testid="je-reverse" onClick={() => reverse(e.id)}>Reverse</Btn>}
          </li>
        ))}
      </ul>
      <h4>Trial balance</h4>
      <div className="form">
        <Field testid="tb-from" value={tbFrom} onChange={setTbFrom} placeholder="From" />
        <Field testid="tb-to" value={tbTo} onChange={setTbTo} placeholder="To" />
        <Btn testid="tb-show" onClick={() => void run(async () => setTb(await api.get(`${E}/trial-balance?from=${enc(tbFrom)}&to=${enc(tbTo)}`)))}>Show</Btn>
        <Btn testid="vat-show" onClick={() => void run(async () => setVat(await api.get(`${E}/vat?from=${enc(tbFrom)}&to=${enc(tbTo)}`)))}>VAT</Btn>
        {vat && (
          <span>
            VAT collected {money(vat.collected)} deductible {money(vat.deductible)} net <span data-testid="vat-net">{money(vat.net)}</span>
          </span>
        )}
      </div>
      {tb && (
        <table>
          <tbody>
            {(tb.rows ?? []).map((r: any) => (
              <tr key={r.code} data-testid="tb-row">
                <td>{r.code}</td>
                <td>{r.name}</td>
                <td>{money(r.openingDebit)}</td>
                <td>{money(r.openingCredit)}</td>
                <td>{money(r.debit)}</td>
                <td>{money(r.credit)}</td>
                <td>{money(r.closingDebit)}</td>
                <td>{money(r.closingCredit)}</td>
              </tr>
            ))}
            <tr data-testid="tb-totals">
              <td>Total</td>
              <td />
              <td>{money(tb.totals?.openingDebit)}</td>
              <td>{money(tb.totals?.openingCredit)}</td>
              <td>{money(tb.totals?.debit)}</td>
              <td>{money(tb.totals?.credit)}</td>
              <td>{money(tb.totals?.closingDebit)}</td>
              <td>{money(tb.totals?.closingCredit)}</td>
            </tr>
          </tbody>
        </table>
      )}
      <div className="form">
        <Field testid="is-year" value={isYear} onChange={setIsYear} placeholder="Year" />
        <Btn testid="is-show" onClick={() => void run(async () => setIs(await api.get(`${E}/income-statement?year=${enc(isYear)}`)))}>Income statement</Btn>
        {is && (
          <span data-testid="is-result">
            revenue {money(is.revenue)} expenses {money(is.expenses)} result {money(is.result)}
          </span>
        )}
        {books?.framework === 'fr' && <Btn testid="fec-download" onClick={fec}>Download FEC</Btn>}
      </div>
      {store.role === 'owner' && (
        <div className="form">
          <Field testid="close-year" value={closeYear} onChange={setCloseYear} placeholder="Year" />
          <Btn
            testid="close-year-run"
            onClick={() =>
              void run(async () => {
                await api.post(`${E}/close-year`, { year: int(closeYear, 'year') });
                await loadEntity();
              })
            }
          >
            Close year
          </Btn>
        </div>
      )}
      <h4>Consolidation</h4>
      <div className="form">
        <Select testid="cons-parent" value={effParent} onChange={setConsParent} options={entities.map((e) => ({ value: e.id, label: e.name }))} />
        <Field testid="cons-year" value={consYear} onChange={setConsYear} placeholder="Year" />
        <Btn testid="cons-show" onClick={() => void run(async () => setCons(await api.get(`${B}/consolidation?parentId=${enc(effParent)}&year=${enc(consYear)}`)))}>Consolidate</Btn>
      </div>
      {cons && (
        <div>
          <ul className="list">
            {(cons.accounts ?? []).map((a: any) => (
              <li key={a.code} data-testid="cons-account-row">
                {a.code} {money(a.balance)}
              </li>
            ))}
          </ul>
          <div data-testid="cons-minority">{money(cons.totalMinority)}</div>
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

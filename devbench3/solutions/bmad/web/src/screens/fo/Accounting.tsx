import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, rawRequest } from '../../core/api';
import { todayLocal } from '../../core/dates';
import { formatAmount, parseAmount } from '../../core/money';
import { useHH } from '../../context';
import { FormError, RowBtn, useApi, useHHRunner } from '../../ui';
import { pick, q, useList, type EntityRec } from './common';

interface Books {
  entityId: string;
  framework: 'ru' | 'fr';
  currency: string;
  closedYears: number[];
}

interface ChartAccount {
  code: string;
  name: string;
  custom: boolean;
}

interface Line {
  account: string;
  debit: string;
  credit: string;
}

interface Entry {
  id: string;
  number: number;
  date: string;
  journal: string;
  label: string;
  pieceRef: string;
  reversalOf: string | null;
  lines: { account: string; debit: number; credit: number }[];
}

interface TbRow {
  code: string;
  name: string;
  openingDebit: number;
  openingCredit: number;
  debit: number;
  credit: number;
  closingDebit: number;
  closingCredit: number;
}

interface Consolidation {
  perimeter: { entityId: string; interest: string }[];
  accounts: { code: string; balance: number }[];
  intercompany: { a: string; b: string; difference: number }[];
  minorityInterests: { entityId: string; amount: number }[];
  totalMinority: number;
}

const emptyLine = (): Line => ({ account: '', debit: '', credit: '' });
const year = String(new Date().getFullYear());

export function tbColumns(r: Omit<TbRow, 'code' | 'name'>): string[] {
  return [r.openingDebit, r.openingCredit, r.debit, r.credit, r.closingDebit, r.closingCredit].map(formatAmount);
}

export function Accounting(): ReactNode {
  const { store, snap } = useHH();
  const api = useApi();
  const { error, setError, run } = useHHRunner();
  const onErr = useMemo(() => (e: unknown) => void run(() => Promise.reject(e)), [run]);
  const [entities] = useList<EntityRec>('/entities', onErr);
  const bookEntities = entities.filter((e) => e.type !== 'individual');
  const [entityId, setEntityId] = useState('');
  const eid = pick(entityId, bookEntities.map((e) => e.id));
  const [books, setBooks] = useState<Books | null>(null);
  const [framework, setFramework] = useState<'ru' | 'fr'>('ru');
  const [currency, setCurrency] = useState('RUB');
  const [chart, setChart] = useState<ChartAccount[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [jeDate, setJeDate] = useState(todayLocal());
  const [journal, setJournal] = useState('OD');
  const [label, setLabel] = useState('');
  const [piece, setPiece] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine(), emptyLine()]);
  const [tbFrom, setTbFrom] = useState(`${year}-01-01`);
  const [tbTo, setTbTo] = useState(`${year}-12-31`);
  const [tb, setTb] = useState<{ rows: TbRow[]; totals: Omit<TbRow, 'code' | 'name'> } | null>(null);
  const [isYear, setIsYear] = useState(year);
  const [isResult, setIsResult] = useState<{ revenue: number; expenses: number; result: number } | null>(null);
  const [closeYear, setCloseYear] = useState(year);
  const [closeMsg, setCloseMsg] = useState<string | null>(null);
  const [vat, setVat] = useState<{ collected: number; deductible: number; net: number } | null>(null);
  const [consParent, setConsParent] = useState('');
  const [consYear, setConsYear] = useState(year);
  const [cons, setCons] = useState<Consolidation | null>(null);
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const canWrite = store.canWrite;
  const isOwner = snap.state.household.role === 'owner';
  const parent = pick(consParent, entities.map((e) => e.id));
  const nameOf = (id: string) => entities.find((e) => e.id === id)?.name ?? id;
  const base = eid ? `/entities/${q(eid)}` : '';

  const loadEntity = useCallback(async () => {
    if (!eid) return;
    setBooks(null);
    setChart([]);
    setEntries([]);
    try {
      const b = await api<Books>('GET', `/entities/${q(eid)}/books`);
      setBooks(b);
      setFramework(b.framework);
      setCurrency(b.currency);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return;
      throw e;
    }
    setChart((await api<ChartAccount[]>('GET', `/entities/${q(eid)}/chart`)) ?? []);
    setEntries((await api<Entry[]>('GET', `/entities/${q(eid)}/entries`)) ?? []);
  }, [api, eid]);

  useEffect(() => {
    void run(loadEntity);
  }, [run, loadEntity]);

  const saveBooks = () =>
    void run(async () => {
      setBooks(await api<Books>('PUT', `${base}/books`, { framework, currency: currency.trim().toUpperCase() }));
      await loadEntity();
    });

  const addSub = () =>
    void run(async () => {
      await api('POST', `${base}/chart`, { code: subCode.trim(), name: subName.trim() });
      setSubCode('');
      setSubName('');
      setChart((await api<ChartAccount[]>('GET', `${base}/chart`)) ?? []);
    });

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const post = () => {
    const out: { account: string; debit: number; credit: number }[] = [];
    for (const l of lines) {
      if (!l.account.trim() && !l.debit.trim() && !l.credit.trim()) continue;
      const d = l.debit.trim() === '' ? 0 : parseAmount(l.debit);
      const c = l.credit.trim() === '' ? 0 : parseAmount(l.credit);
      if (d === null || c === null) return setError('VALIDATION: invalid debit/credit amount');
      out.push({ account: l.account.trim(), debit: d, credit: c });
    }
    void run(async () => {
      await api('POST', `${base}/entries`, {
        date: jeDate.trim(),
        journal,
        label: label.trim(),
        pieceRef: piece.trim(),
        lines: out.map((l) => ({ ...l, label: null, partnerId: null })),
      });
      setLabel('');
      setPiece('');
      setLines([emptyLine(), emptyLine()]);
      setEntries((await api<Entry[]>('GET', `${base}/entries`)) ?? []);
    });
  };

  const reverse = (e: Entry) =>
    void run(async () => {
      await api('POST', `${base}/entries/${q(e.id)}/reverse`, { date: jeDate.trim() });
      setEntries((await api<Entry[]>('GET', `${base}/entries`)) ?? []);
    });

  const showTb = () =>
    void run(async () => {
      setTb(await api('GET', `${base}/trial-balance?from=${q(tbFrom.trim())}&to=${q(tbTo.trim())}`));
    });

  const showIs = () =>
    void run(async () => {
      setIsResult(await api('GET', `${base}/income-statement?year=${q(isYear.trim())}`));
    });

  const runClose = () =>
    void run(async () => {
      const r = await api<{ year: number; entries: Entry[] }>('POST', `${base}/close-year`, { year: Number(closeYear.trim()) });
      setCloseMsg(`Closed ${r.year}: ${r.entries?.length ?? 0} entries`);
      await loadEntity();
    });

  const showVat = () =>
    void run(async () => {
      setVat(await api('GET', `${base}/vat?from=${q(tbFrom.trim())}&to=${q(tbTo.trim())}`));
    });

  const downloadFec = () =>
    void run(async () => {
      const res = await rawRequest(store.conn, 'GET', `${store.H}${base}/fec?year=${q(isYear.trim())}`);
      const text = await res.text();
      const disp = res.headers.get('content-disposition') ?? '';
      const m = /filename="?([^";]+)"?/.exec(disp);
      const fname = m ? m[1] : `FEC${isYear.trim()}1231.txt`;
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });

  const showCons = () =>
    void run(async () => {
      setCons(await api<Consolidation>('GET', `/consolidation?parentId=${q(parent)}&year=${q(consYear.trim())}`));
    });

  return (
    <section>
      <h3>Accounting</h3>
      <div className="form">
        <select data-testid="acc-entity" value={eid} onChange={(e) => setEntityId(e.target.value)}>
          {bookEntities.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        {books && (
          <span className="muted" data-testid="acc-books">
            {books.framework} {books.currency} closed: {books.closedYears.join(', ') || '—'}
          </span>
        )}
      </div>
      {isOwner && (
        <div className="form">
          <select data-testid="acc-framework" value={framework} onChange={(e) => setFramework(e.target.value as 'ru' | 'fr')}>
            <option value="ru">ru</option>
            <option value="fr">fr</option>
          </select>
          <input data-testid="acc-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} />
          <button data-testid="acc-books-save" onClick={saveBooks}>
            Save books
          </button>
        </div>
      )}
      <FormError error={error} />
      {books && canWrite && (
        <div>
          <h4>Journal entry</h4>
          <div className="form">
            <input data-testid="je-date" value={jeDate} onChange={(e) => setJeDate(e.target.value)} />
            <select data-testid="je-journal" value={journal} onChange={(e) => setJournal(e.target.value)}>
              <option value="AC">AC</option>
              <option value="VE">VE</option>
              <option value="BQ">BQ</option>
              <option value="OD">OD</option>
            </select>
            <input data-testid="je-label" placeholder="label" value={label} onChange={(e) => setLabel(e.target.value)} />
            <input data-testid="je-piece" placeholder="piece ref" value={piece} onChange={(e) => setPiece(e.target.value)} />
          </div>
          {lines.map((l, i) => (
            <div className="form" key={i}>
              <input
                data-testid="je-line-account"
                placeholder="account code"
                list="acc-chart-codes"
                value={l.account}
                onChange={(e) => setLine(i, { account: e.target.value })}
              />
              <input data-testid="je-line-debit" placeholder="debit" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value })} />
              <input
                data-testid="je-line-credit"
                placeholder="credit"
                value={l.credit}
                onChange={(e) => setLine(i, { credit: e.target.value })}
              />
            </div>
          ))}
          <datalist id="acc-chart-codes">
            {chart.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </datalist>
          <div className="form">
            <button data-testid="je-line-add" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
              Add line
            </button>
            <button data-testid="je-post" onClick={post}>
              Post
            </button>
          </div>
          <div className="form">
            <input data-testid="acc-chart-code" placeholder="sub-account code" value={subCode} onChange={(e) => setSubCode(e.target.value)} />
            <input data-testid="acc-chart-name" placeholder="sub-account name" value={subName} onChange={(e) => setSubName(e.target.value)} />
            <button data-testid="acc-chart-add" onClick={addSub}>
              Add sub-account
            </button>
          </div>
        </div>
      )}
      {entries.map((e) => (
        <div key={e.id} className="row" data-testid="je-row">
          <span>{e.number}</span> <span>{e.date}</span> <span>{e.label}</span>
          <span className="meta" data-meta={` ${e.journal} ${e.pieceRef}`} />
          {canWrite && <RowBtn testid="je-reverse" label="Reverse" onClick={() => reverse(e)} />}
        </div>
      ))}
      {books && (
        <div>
          <h4>Trial balance</h4>
          <div className="form">
            <input data-testid="tb-from" value={tbFrom} onChange={(e) => setTbFrom(e.target.value)} />
            <input data-testid="tb-to" value={tbTo} onChange={(e) => setTbTo(e.target.value)} />
            <button data-testid="tb-show" onClick={showTb}>
              Show
            </button>
            <button data-testid="vat-show" onClick={showVat}>
              VAT
            </button>
          </div>
          {tb?.rows.map((r) => (
            <div key={r.code} className="row" data-testid="tb-row">
              <span>{r.code}</span>
              <span className="meta" data-meta={` ${r.name} `} />
              {tbColumns(r).map((v, i) => (
                <span key={i} className="amount" data-testid="tb-cell">
                  {v}
                </span>
              ))}
            </div>
          ))}
          {tb && (
            <div className="row" data-testid="tb-totals">
              <span>Total</span>
              {tbColumns(tb.totals).map((v, i) => (
                <span key={i} className="amount">
                  {v}
                </span>
              ))}
            </div>
          )}
          {vat && (
            <div>
              VAT collected {formatAmount(vat.collected)}, deductible {formatAmount(vat.deductible)}, net{' '}
              <span data-testid="vat-net">{formatAmount(vat.net)}</span>
            </div>
          )}
          <h4>Income statement</h4>
          <div className="form">
            <input data-testid="is-year" value={isYear} onChange={(e) => setIsYear(e.target.value)} />
            <button data-testid="is-show" onClick={showIs}>
              Show
            </button>
            {books.framework === 'fr' && (
              <button data-testid="fec-download" onClick={downloadFec}>
                Download FEC
              </button>
            )}
          </div>
          {isResult && (
            <div data-testid="is-result">
              revenue {formatAmount(isResult.revenue)} expenses {formatAmount(isResult.expenses)} result{' '}
              {formatAmount(isResult.result)}
            </div>
          )}
          {isOwner && (
            <div className="form">
              <input data-testid="close-year" value={closeYear} onChange={(e) => setCloseYear(e.target.value)} />
              <button data-testid="close-year-run" onClick={runClose}>
                Close year
              </button>
              {closeMsg && <span data-testid="close-year-result">{closeMsg}</span>}
            </div>
          )}
        </div>
      )}
      <h4>Consolidation</h4>
      <div className="form">
        <select data-testid="cons-parent" value={parent} onChange={(e) => setConsParent(e.target.value)}>
          {entities.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
        <input data-testid="cons-year" value={consYear} onChange={(e) => setConsYear(e.target.value)} />
        <button data-testid="cons-show" onClick={showCons}>
          Consolidate
        </button>
      </div>
      {cons && (
        <div>
          <div className="muted">
            Perimeter: {cons.perimeter.map((p) => `${nameOf(p.entityId)} ${p.interest}%`).join(', ')}
          </div>
          {cons.accounts.map((a) => (
            <div key={a.code} className="row" data-testid="cons-account-row">
              <span>{a.code}</span> <span className="amount">{formatAmount(a.balance)}</span>
            </div>
          ))}
          {cons.intercompany.map((ic) => (
            <div key={`${ic.a}-${ic.b}`} className="muted" data-testid="cons-intercompany">
              {nameOf(ic.a)} ↔ {nameOf(ic.b)}: {formatAmount(ic.difference)}
            </div>
          ))}
          <div>
            Minority interests: <span data-testid="cons-minority">{formatAmount(cons.totalMinority)}</span>
          </div>
        </div>
      )}
    </section>
  );
}

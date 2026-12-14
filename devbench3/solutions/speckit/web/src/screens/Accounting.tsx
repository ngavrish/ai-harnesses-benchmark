import { useEffect, useState } from 'react';
import { ApiError, request } from '../api';
import { todayIso } from '../calc';
import { UserError } from '../controller';
import { useController } from '../context';
import { downloadResponse } from '../download';
import { formatMoney, parseMoney } from '../money';
import { useCanEdit, useIsOwner } from '../ui';
import { Btn, Input, Select, enc } from './common';
import type { LegalEntity } from './Entities';

interface Books {
  entityId: string;
  framework: 'ru' | 'fr';
  currency: string;
  closedYears: number[];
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

interface Line {
  account: string;
  debit: string;
  credit: string;
}

const COLS: (keyof TbRow)[] = ['openingDebit', 'openingCredit', 'debit', 'credit', 'closingDebit', 'closingCredit'];
const year = String(new Date().getFullYear());
const emptyLines = (): Line[] => [
  { account: '', debit: '', credit: '' },
  { account: '', debit: '', credit: '' },
];

function amt(v: string): number {
  if (v.trim() === '') return 0;
  const m = parseMoney(v);
  if (m === null) throw new UserError('VALIDATION: debit/credit must be decimal amounts');
  return m;
}

export function AccountingScreen() {
  const c = useController();
  const canEdit = useCanEdit();
  const owner = useIsOwner();
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [entityId, setEntityId] = useState('');
  const [books, setBooks] = useState<Books | null>(null);
  const [framework, setFramework] = useState('ru');
  const [currency, setCurrency] = useState('RUB');
  const [chart, setChart] = useState<{ code: string; name: string }[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [jeDate, setJeDate] = useState(todayIso());
  const [journal, setJournal] = useState('OD');
  const [label, setLabel] = useState('');
  const [piece, setPiece] = useState('');
  const [lines, setLines] = useState<Line[]>(emptyLines);
  const [tbFrom, setTbFrom] = useState(`${year}-01-01`);
  const [tbTo, setTbTo] = useState(`${year}-12-31`);
  const [tb, setTb] = useState<{ rows: TbRow[]; totals: Record<string, number> } | null>(null);
  const [isYear, setIsYear] = useState(year);
  const [isResult, setIsResult] = useState<{ revenue: number; expenses: number; result: number } | null>(null);
  const [closeYear, setCloseYear] = useState(year);
  const [vat, setVat] = useState<{ collected: number; deductible: number; net: number } | null>(null);
  const [consParent, setConsParent] = useState('');
  const [consYear, setConsYear] = useState(year);
  const [cons, setCons] = useState<any>(null);

  useEffect(() => {
    void c.online((cfg) => request<LegalEntity[]>(cfg, 'GET', c.H('/entities'))).then((r) => r && setEntities(r));
  }, []);

  const eid = entityId && entities.some((e) => e.id === entityId) ? entityId : (entities.find((e) => e.type !== 'individual')?.id ?? entities[0]?.id ?? '');
  const parentId = consParent && entities.some((e) => e.id === consParent) ? consParent : eid;

  const loadBooks = async (id: string) => {
    setBooks(null);
    setChart([]);
    setEntries([]);
    if (!id) return;
    try {
      const b = await request<Books>(c.api(), 'GET', c.H(`/entities/${id}/books`));
      setBooks(b);
      setFramework(b.framework);
      setCurrency(b.currency);
      const [ch, en] = await Promise.all([
        request<{ code: string; name: string }[]>(c.api(), 'GET', c.H(`/entities/${id}/chart`)),
        request<Entry[]>(c.api(), 'GET', c.H(`/entities/${id}/entries`)),
      ]);
      setChart(ch);
      setEntries(en);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) c.handleError(e);
    }
  };

  useEffect(() => {
    void loadBooks(eid);
  }, [eid]);

  const saveBooks = async () => {
    const r = await c.online((cfg) =>
      request<Books>(cfg, 'PUT', c.H(`/entities/${eid}/books`), { framework, currency: currency.trim().toUpperCase() }),
    );
    if (r) await loadBooks(eid);
  };

  const post = async () => {
    const r = await c.online((cfg) => {
      const ls = lines
        .filter((l) => l.account.trim() || l.debit.trim() || l.credit.trim())
        .map((l) => ({ account: l.account.trim(), debit: amt(l.debit), credit: amt(l.credit) }));
      return request<Entry>(cfg, 'POST', c.H(`/entities/${eid}/entries`), {
        date: jeDate.trim(),
        journal,
        label: label.trim(),
        pieceRef: piece.trim(),
        lines: ls,
      });
    });
    if (r) {
      setLines(emptyLines());
      setLabel('');
      setPiece('');
      await loadBooks(eid);
    }
  };

  const reverse = async (e: Entry) => {
    const r = await c.online((cfg) => request(cfg, 'POST', c.H(`/entities/${eid}/entries/${e.id}/reverse`), { date: todayIso() }));
    if (r) await loadBooks(eid);
  };

  const showTb = async () => {
    const r = await c.online((cfg) =>
      request<{ rows: TbRow[]; totals: Record<string, number> }>(
        cfg,
        'GET',
        c.H(`/entities/${eid}/trial-balance?from=${enc(tbFrom.trim())}&to=${enc(tbTo.trim())}`),
      ),
    );
    setTb(r ?? null);
  };

  const showIs = async () => {
    const r = await c.online((cfg) => request<any>(cfg, 'GET', c.H(`/entities/${eid}/income-statement?year=${enc(isYear.trim())}`)));
    setIsResult(r ?? null);
  };

  const runClose = async () => {
    const r = await c.online((cfg) => request(cfg, 'POST', c.H(`/entities/${eid}/close-year`), { year: Number(closeYear.trim()) }));
    if (r) await loadBooks(eid);
  };

  const showVat = async () => {
    const r = await c.online((cfg) => request<any>(cfg, 'GET', c.H(`/entities/${eid}/vat?from=${enc(tbFrom.trim())}&to=${enc(tbTo.trim())}`)));
    setVat(r ?? null);
  };

  const fec = async () => {
    const r = await c.online((cfg) => request<Response>(cfg, 'GET', c.H(`/entities/${eid}/fec?year=${enc(isYear.trim())}`), undefined, { raw: true }));
    if (r) await downloadResponse(r, `FEC${isYear}1231.txt`);
  };

  const showCons = async () => {
    const r = await c.online((cfg) => request<any>(cfg, 'GET', c.H(`/consolidation?parentId=${enc(parentId)}&year=${enc(consYear.trim())}`)));
    setCons(r ?? null);
  };

  const entOpts = entities.map((e) => ({ value: e.id, label: e.name }));
  const setLine = (i: number, patch: Partial<Line>) => setLines((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div>
      <h2>Accounting</h2>
      <Select testId="acc-entity" value={eid} onChange={setEntityId} options={entOpts} />
      <div className="form">
        <h4>Books {books ? `(${books.framework}, ${books.currency}${books.closedYears.length ? `, closed ${books.closedYears.join(', ')}` : ''})` : '(none)'}</h4>
        <Select
          testId="acc-framework"
          value={framework}
          onChange={(v) => {
            setFramework(v);
            if (v === 'fr') setCurrency('EUR');
          }}
          options={[
            { value: 'ru', label: 'ru' },
            { value: 'fr', label: 'fr' },
          ]}
        />
        <Input testId="acc-currency" value={currency} onChange={(v) => setCurrency(v.toUpperCase())} placeholder="Currency" />
        {owner && (
          <Btn testId="acc-books-save" onClick={() => void saveBooks()}>
            Save books
          </Btn>
        )}
      </div>
      {canEdit && (
        <div className="form">
          <h4>Journal entry</h4>
          <Input testId="je-date" value={jeDate} onChange={setJeDate} placeholder="YYYY-MM-DD" />
          <Select testId="je-journal" value={journal} onChange={setJournal} options={['AC', 'VE', 'BQ', 'OD'].map((j) => ({ value: j, label: j }))} />
          <Input testId="je-label" value={label} onChange={setLabel} placeholder="Label" />
          <Input testId="je-piece" value={piece} onChange={setPiece} placeholder="Piece ref" />
          <datalist id="chart-codes">
            {chart.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name}
              </option>
            ))}
          </datalist>
          {lines.map((l, i) => (
            <div key={i} className="je-line">
              <input data-testid="je-line-account" list="chart-codes" placeholder="Account" value={l.account} onChange={(e) => setLine(i, { account: e.target.value })} />
              <input data-testid="je-line-debit" placeholder="Debit" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value })} />
              <input data-testid="je-line-credit" placeholder="Credit" value={l.credit} onChange={(e) => setLine(i, { credit: e.target.value })} />
            </div>
          ))}
          <Btn testId="je-line-add" onClick={() => setLines((l) => [...l, { account: '', debit: '', credit: '' }])}>
            Add line
          </Btn>
          <Btn testId="je-post" onClick={() => void post()}>
            Post
          </Btn>
        </div>
      )}
      <ul className="list">
        {entries.map((e) => (
          <li key={e.id} data-testid="je-row">
            <span className="number">{e.number}</span> <span className="date">{e.date}</span> <span className="journal">{e.journal}</span>{' '}
            <span className="label">{e.label}</span>{' '}
            {canEdit && !e.reversalOf && (
              <Btn testId="je-reverse" onClick={() => void reverse(e)}>
                Reverse
              </Btn>
            )}
          </li>
        ))}
      </ul>
      <div className="form">
        <h4>Trial balance</h4>
        <Input testId="tb-from" value={tbFrom} onChange={setTbFrom} placeholder="From" />
        <Input testId="tb-to" value={tbTo} onChange={setTbTo} placeholder="To" />
        <Btn testId="tb-show" onClick={() => void showTb()}>
          Show
        </Btn>
        <Btn testId="vat-show" onClick={() => void showVat()}>
          VAT
        </Btn>
        {vat && (
          <span>
            collected {formatMoney(vat.collected)} deductible {formatMoney(vat.deductible)} net <span data-testid="vat-net">{formatMoney(vat.net)}</span>
          </span>
        )}
      </div>
      {tb && (
        <table>
          <tbody>
            {tb.rows.map((r) => (
              <tr key={r.code} data-testid="tb-row">
                <td>{r.code}</td>
                <td>{r.name}</td>
                {COLS.map((k) => (
                  <td key={k}>{formatMoney(r[k] as number)}</td>
                ))}
              </tr>
            ))}
            <tr data-testid="tb-totals">
              <td>Total</td>
              <td />
              {COLS.map((k) => (
                <td key={k}>{formatMoney(tb.totals[k])}</td>
              ))}
            </tr>
          </tbody>
        </table>
      )}
      <div className="form">
        <h4>Income statement</h4>
        <Input testId="is-year" value={isYear} onChange={setIsYear} placeholder="Year" />
        <Btn testId="is-show" onClick={() => void showIs()}>
          Show
        </Btn>
        {isResult && (
          <span>
            revenue {formatMoney(isResult.revenue)} expenses {formatMoney(isResult.expenses)} result{' '}
            <span data-testid="is-result">{formatMoney(isResult.result)}</span>
          </span>
        )}
        {books?.framework === 'fr' && (
          <Btn testId="fec-download" onClick={() => void fec()}>
            Download FEC
          </Btn>
        )}
      </div>
      {owner && (
        <div className="form">
          <h4>Close year</h4>
          <Input testId="close-year" value={closeYear} onChange={setCloseYear} placeholder="Year" />
          <Btn testId="close-year-run" onClick={() => void runClose()}>
            Close year
          </Btn>
        </div>
      )}
      <div className="form">
        <h4>Consolidation</h4>
        <Select testId="cons-parent" value={parentId} onChange={setConsParent} options={entOpts} />
        <Input testId="cons-year" value={consYear} onChange={setConsYear} placeholder="Year" />
        <Btn testId="cons-show" onClick={() => void showCons()}>
          Show
        </Btn>
        {cons && (
          <div>
            <ul className="list">
              {(cons.perimeter ?? []).map((p: any) => (
                <li key={p.entityId} data-testid="cons-perimeter-row">
                  {entities.find((e) => e.id === p.entityId)?.name ?? p.entityId} {p.interest}
                </li>
              ))}
            </ul>
            <ul className="list">
              {(cons.accounts ?? []).map((a: any) => (
                <li key={a.code} data-testid="cons-account-row">
                  <span className="code">{a.code}</span> <span className="balance">{formatMoney(a.balance)}</span>
                </li>
              ))}
            </ul>
            Minority interests: <span data-testid="cons-minority">{formatMoney(cons.totalMinority)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

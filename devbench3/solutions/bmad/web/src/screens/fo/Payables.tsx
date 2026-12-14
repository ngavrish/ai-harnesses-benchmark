import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { addDays, todayLocal } from '../../core/dates';
import { formatAmount, parseAmount } from '../../core/money';
import { useHH } from '../../context';
import { FormError, RowBtn, useApi, useHHRunner } from '../../ui';
import { pick, q, useAccounts, useExpenseCategories, useList } from './common';

interface Vendor {
  id: string;
  name: string;
  country: string;
  iban: string | null;
  defaultCategoryId: string | null;
}

interface Bill {
  id: string;
  vendorId: string;
  accountId: string;
  number: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  status: string;
  requiredApprovals: number;
  approvals: { userId: string; at: string }[];
  rejectReason: string | null;
}

interface Policy {
  rules: { minAmount: number; approvals: number }[];
}

export function Payables(): ReactNode {
  const { store, snap } = useHH();
  const api = useApi();
  const { error, setError, run } = useHHRunner();
  const onErr = useMemo(() => (e: unknown) => void run(() => Promise.reject(e)), [run]);
  const accounts = useAccounts();
  const categories = useExpenseCategories();
  const [overdue, setOverdue] = useState(false);
  const [vendors, reloadVendors] = useList<Vendor>('/vendors', onErr);
  const [bills, reloadBills] = useList<Bill>(overdue ? '/bills?overdue=true' : '/bills', onErr);
  const [vName, setVName] = useState('');
  const [vCountry, setVCountry] = useState('');
  const [vIban, setVIban] = useState('');
  const [vCategory, setVCategory] = useState('');
  const [bVendor, setBVendor] = useState('');
  const [bAccount, setBAccount] = useState('');
  const [bCategory, setBCategory] = useState('');
  const [bNumber, setBNumber] = useState('');
  const [bIssue, setBIssue] = useState(todayLocal());
  const [bDue, setBDue] = useState(addDays(todayLocal(), 30));
  const [bAmount, setBAmount] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [payDates, setPayDates] = useState<Record<string, string>>({});
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [pMin, setPMin] = useState('');
  const [pApprovals, setPApprovals] = useState('1');
  const canWrite = store.canWrite;
  const isOwner = snap.state.household.role === 'owner';

  const vendor = pick(bVendor, vendors.map((v) => v.id));
  const account = pick(bAccount, accounts.map((a) => a.id));
  const catIds = categories.map((c) => c.id);
  const vCat = vCategory === 'none' ? '' : pick(vCategory, catIds);
  const vendorDefault = vendors.find((v) => v.id === vendor)?.defaultCategoryId ?? null;
  const bCat =
    bCategory === 'none'
      ? ''
      : bCategory === '' && vendorDefault && catIds.includes(vendorDefault)
        ? vendorDefault
        : pick(bCategory, catIds);
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? '';

  useEffect(() => {
    if (!isOwner) return;
    api<Policy>('GET', '/approval-policy')
      .then((p) => setPolicy((cur) => cur ?? p))
      .catch(() => undefined);
  }, [api, isOwner]);

  const loadPolicy = () =>
    void run(async () => {
      setPolicy(await api<Policy>('GET', '/approval-policy'));
    });

  const addVendor = () =>
    void run(async () => {
      await api('POST', '/vendors', {
        name: vName.trim(),
        country: vCountry.trim().toUpperCase(),
        iban: vIban.trim() === '' ? null : vIban,
        defaultCategoryId: vCat || null,
      });
      setVName('');
      setVIban('');
      await reloadVendors();
    });

  const addBill = () => {
    const amount = parseAmount(bAmount);
    if (amount === null || amount <= 0) return setError('VALIDATION: invalid amount');
    void run(async () => {
      const body: Record<string, unknown> = {
        vendorId: vendor,
        accountId: account,
        entityId: null,
        number: bNumber.trim(),
        issueDate: bIssue.trim(),
        dueDate: bDue.trim(),
        amount,
      };
      if (bCat) body.categoryId = bCat;
      await api('POST', '/bills', body);
      setBNumber('');
      setBAmount('');
      await reloadBills();
    });
  };

  const action = (b: Bill, act: string, body: Record<string, unknown> = {}) =>
    void run(async () => {
      await api('POST', `/bills/${q(b.id)}/${act}`, body);
      await reloadBills();
      if (act === 'pay') void store.sync();
    });

  const del = (b: Bill) =>
    void run(async () => {
      await api('DELETE', `/bills/${q(b.id)}`);
      await reloadBills();
    });

  const addRule = () => {
    const min = parseAmount(pMin);
    const n = Number(pApprovals);
    if (min === null || !Number.isInteger(n) || n < 1 || n > 5) return setError('VALIDATION: invalid policy rule');
    setError(null);
    const rules = (policy?.rules ?? []).filter((r) => r.minAmount !== min);
    setPolicy({ rules: [...rules, { minAmount: min, approvals: n }].sort((a, b) => a.minAmount - b.minAmount) });
    setPMin('');
  };

  const savePolicy = () =>
    void run(async () => {
      setPolicy(await api<Policy>('PUT', '/approval-policy', { rules: policy?.rules ?? [] }));
    });

  return (
    <section>
      <h3>Payables</h3>
      <h4>Vendors</h4>
      {canWrite && (
        <div className="form">
          <input data-testid="vendor-name" placeholder="name" value={vName} onChange={(e) => setVName(e.target.value)} />
          <input
            data-testid="vendor-country"
            placeholder="country"
            value={vCountry}
            onChange={(e) => setVCountry(e.target.value)}
          />
          <input data-testid="vendor-iban" placeholder="IBAN" value={vIban} onChange={(e) => setVIban(e.target.value)} />
          <select data-testid="vendor-category" value={vCat || 'none'} onChange={(e) => setVCategory(e.target.value)}>
            <option value="none">(no default category)</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button data-testid="vendor-add" onClick={addVendor}>
            Add vendor
          </button>
        </div>
      )}
      <FormError error={error} />
      {vendors.map((v) => (
        <div key={v.id} className="row" data-testid="vendor-row">
          <span className="name">{v.name}</span>
          <span className="meta" data-meta={` ${v.country}${v.iban ? ` ${v.iban}` : ''}`} />
        </div>
      ))}
      <h4>Bills</h4>
      {canWrite && (
        <div className="form">
          <select data-testid="bill-vendor" value={vendor} onChange={(e) => setBVendor(e.target.value)}>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
          <select data-testid="bill-account" value={account} onChange={(e) => setBAccount(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <select data-testid="bill-category" value={bCat || 'none'} onChange={(e) => setBCategory(e.target.value)}>
            <option value="none">(vendor default)</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input data-testid="bill-number" placeholder="number" value={bNumber} onChange={(e) => setBNumber(e.target.value)} />
          <input data-testid="bill-issue" value={bIssue} onChange={(e) => setBIssue(e.target.value)} />
          <input data-testid="bill-due" value={bDue} onChange={(e) => setBDue(e.target.value)} />
          <input data-testid="bill-amount" placeholder="amount" value={bAmount} onChange={(e) => setBAmount(e.target.value)} />
          <button data-testid="bill-add" onClick={addBill}>
            Add bill
          </button>
        </div>
      )}
      <label>
        <input
          data-testid="bill-filter-overdue"
          type="checkbox"
          checked={overdue}
          onChange={(e) => setOverdue(e.target.checked)}
        />{' '}
        overdue only
      </label>
      {bills.map((b) => (
        <div key={b.id} className="row" data-testid="bill-row">
          <span className="name">{b.number}</span>
          <span className="amount">{formatAmount(b.amount)}</span>
          <span className="meta" data-meta={` ${vendorName(b.vendorId)} due ${b.dueDate} `} />
          <span data-testid="bill-status">{b.status}</span>
          <span className="meta" data-meta={` approvals ${b.approvals?.length ?? 0}/${b.requiredApprovals ?? 0}`} />
          {canWrite && b.status === 'draft' && <RowBtn testid="bill-submit" label="Submit" onClick={() => action(b, 'submit')} />}
          {canWrite && b.status === 'pending' && (
            <>
              <RowBtn testid="bill-approve" label="Approve" onClick={() => action(b, 'approve')} />
              <input
                data-testid="bill-reject-reason"
                placeholder="reason"
                value={reasons[b.id] ?? ''}
                onChange={(e) => setReasons((r) => ({ ...r, [b.id]: e.target.value }))}
              />
              <RowBtn testid="bill-reject" label="Reject" onClick={() => action(b, 'reject', { reason: reasons[b.id] ?? '' })} />
            </>
          )}
          {canWrite && ['draft', 'pending', 'approved'].includes(b.status) && (
            <RowBtn testid="bill-cancel" label="Cancel" onClick={() => action(b, 'cancel')} />
          )}
          {canWrite && b.status === 'approved' && (
            <>
              <input
                data-testid="bill-pay-date"
                value={payDates[b.id] ?? todayLocal()}
                onChange={(e) => setPayDates((r) => ({ ...r, [b.id]: e.target.value }))}
              />
              <RowBtn
                testid="bill-pay"
                label="Pay"
                onClick={() => action(b, 'pay', { date: (payDates[b.id] ?? todayLocal()).trim() })}
              />
            </>
          )}
          {canWrite && ['draft', 'rejected', 'canceled'].includes(b.status) && (
            <RowBtn testid="bill-delete" label="Delete" onClick={() => del(b)} />
          )}
          {b.rejectReason && <span className="meta" data-meta={` (${b.rejectReason})`} />}
        </div>
      ))}
      {isOwner && (
        <div>
          <h4>Approval policy</h4>
          <div className="form">
            <input data-testid="policy-min" placeholder="min amount" value={pMin} onChange={(e) => setPMin(e.target.value)} />
            <input
              data-testid="policy-approvals"
              placeholder="approvals"
              value={pApprovals}
              onChange={(e) => setPApprovals(e.target.value)}
            />
            <button data-testid="policy-add-rule" onClick={addRule}>
              Add rule
            </button>
            <button data-testid="policy-save" onClick={savePolicy}>
              Save policy
            </button>
            <button data-testid="policy-load" onClick={loadPolicy}>
              Load
            </button>
          </div>
          {(policy?.rules ?? []).map((r) => (
            <div key={r.minAmount} className="row" data-testid="policy-rule">
              ≥ {formatAmount(r.minAmount)}: {r.approvals} approval(s)
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

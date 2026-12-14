import { useCallback, useEffect, useState } from 'react';
import { todayStr } from '../../money';
import { FormError, Select, useAction, useStoreVersion } from '../../ui';
import type { ScreenProps } from '../Shell';
import { Btn, cents, enc, Field, int, money } from './common';

function BillRow({ bill, canWrite, act }: { bill: any; canWrite: boolean; act: (bill: any, action: string, body?: unknown) => void }) {
  const [reason, setReason] = useState('');
  const [payDate, setPayDate] = useState(todayStr());
  const s = bill.status;
  return (
    <li data-testid="bill-row">
      <span>{bill.number}</span> <span>{money(bill.amount)}</span> <span data-testid="bill-status">{s}</span> <small>due {bill.dueDate}</small>
      {canWrite && (
        <>
          {s === 'draft' && <Btn testid="bill-submit" onClick={() => act(bill, 'submit')}>Submit</Btn>}
          {s === 'pending' && (
            <>
              <Btn testid="bill-approve" onClick={() => act(bill, 'approve')}>Approve</Btn>
              <Field testid="bill-reject-reason" value={reason} onChange={setReason} placeholder="Reason" />
              <Btn testid="bill-reject" onClick={() => act(bill, 'reject', { reason })}>Reject</Btn>
            </>
          )}
          {s === 'approved' && (
            <>
              <Field testid="bill-pay-date" value={payDate} onChange={setPayDate} placeholder="YYYY-MM-DD" />
              <Btn testid="bill-pay" onClick={() => act(bill, 'pay', { date: payDate })}>Pay</Btn>
            </>
          )}
          {(s === 'draft' || s === 'pending' || s === 'approved') && <Btn testid="bill-cancel" onClick={() => act(bill, 'cancel')}>Cancel</Btn>}
        </>
      )}
    </li>
  );
}

export function PayablesScreen({ store, api }: ScreenProps) {
  useStoreVersion(store);
  const { run, error } = useAction(store);
  const B = store.base;
  const accounts = store.list('account');
  const expenseCats = store.list('category').filter((c) => c.kind === 'expense');
  const [vendors, setVendors] = useState<any[]>([]);
  const [bills, setBills] = useState<any[]>([]);
  const [overdue, setOverdue] = useState(false);
  const [vName, setVName] = useState('');
  const [vCountry, setVCountry] = useState('');
  const [vIban, setVIban] = useState('');
  const [bVendor, setBVendor] = useState('');
  const [bAccount, setBAccount] = useState('');
  const [bCategory, setBCategory] = useState('');
  const [bNumber, setBNumber] = useState('');
  const [bIssue, setBIssue] = useState(todayStr());
  const [bDue, setBDue] = useState(todayStr());
  const [bAmount, setBAmount] = useState('');
  const [rules, setRules] = useState<{ minAmount: number; approvals: number }[]>([]);
  const [pMin, setPMin] = useState('');
  const [pApprovals, setPApprovals] = useState('1');

  const load = useCallback(async () => {
    const [v, b, p] = await Promise.all([
      api.get<any[]>(`${B}/vendors`),
      api.get<any[]>(`${B}/bills${overdue ? '?overdue=true' : ''}`),
      api.get<any>(`${B}/approval-policy`).catch(() => null),
    ]);
    setVendors(Array.isArray(v) ? v : []);
    setBills(Array.isArray(b) ? b : []);
    if (p && Array.isArray(p.rules)) setRules(p.rules);
  }, [api, B, overdue]);
  useEffect(() => void run(load), [run, load]);

  const pick = (v: string, list: { id: string }[]) => (list.some((x) => x.id === v) ? v : (list[0]?.id ?? ''));
  const effVendor = pick(bVendor, vendors);
  const effAccount = pick(bAccount, accounts);
  const vendorDefault = vendors.find((v) => v.id === effVendor)?.defaultCategoryId ?? '';
  const effCategory = bCategory && expenseCats.some((c) => c.id === bCategory) ? bCategory : vendorDefault || (expenseCats[0]?.id ?? '');

  const addVendor = () =>
    void run(async () => {
      await api.post(`${B}/vendors`, { name: vName.trim(), country: vCountry.trim().toUpperCase(), iban: vIban.trim() ? vIban : null, defaultCategoryId: null });
      setVName((v) => (v === vName ? '' : v));
      setVIban((v) => (v === vIban ? '' : v));
      await load();
    });

  const addBill = () =>
    void run(async () => {
      await api.post(`${B}/bills`, {
        vendorId: effVendor,
        accountId: effAccount,
        entityId: null,
        number: bNumber.trim(),
        issueDate: bIssue,
        dueDate: bDue,
        amount: cents(bAmount, 'amount'),
        categoryId: effCategory || null,
      });
      setBNumber((v) => (v === bNumber ? '' : v));
      setBAmount((v) => (v === bAmount ? '' : v));
      await load();
    });

  const act = (bill: any, action: string, body: unknown = {}) =>
    void run(async () => {
      await api.post(`${B}/bills/${enc(bill.id)}/${action}`, body);
      await load();
      if (action === 'pay') void store.sync();
    });

  const savePolicy = () =>
    void run(async () => {
      const r = await api.put<any>(`${B}/approval-policy`, { rules });
      if (r && Array.isArray(r.rules)) setRules(r.rules);
    });

  const addRule = () =>
    void run(() => {
      setRules([...rules, { minAmount: cents(pMin, 'minAmount', { allowZero: true }), approvals: int(pApprovals, 'approvals') }]);
      setPMin((v) => (v === pMin ? '' : v));
    });

  return (
    <section>
      <h3>Payables</h3>
      {store.canWrite && (
        <div className="form">
          <Field testid="vendor-name" value={vName} onChange={setVName} placeholder="Vendor" />
          <Field testid="vendor-country" value={vCountry} onChange={setVCountry} placeholder="Country" />
          <Field testid="vendor-iban" value={vIban} onChange={setVIban} placeholder="IBAN" />
          <Btn testid="vendor-add" onClick={addVendor}>Add vendor</Btn>
        </div>
      )}
      <ul className="list">
        {vendors.map((v) => (
          <li key={v.id} data-testid="vendor-row">
            {v.name} <small>{v.country} {v.iban ?? ''}</small>
          </li>
        ))}
      </ul>
      {store.canWrite && (
        <div className="form">
          <Select testid="bill-vendor" value={effVendor} onChange={setBVendor} options={vendors.map((v) => ({ value: v.id, label: v.name }))} />
          <Select testid="bill-account" value={effAccount} onChange={setBAccount} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          <Select testid="bill-category" value={effCategory} onChange={setBCategory} options={expenseCats.map((c) => ({ value: c.id, label: c.name }))} />
          <Field testid="bill-number" value={bNumber} onChange={setBNumber} placeholder="Number" />
          <Field testid="bill-issue" value={bIssue} onChange={setBIssue} placeholder="Issue date" />
          <Field testid="bill-due" value={bDue} onChange={setBDue} placeholder="Due date" />
          <Field testid="bill-amount" value={bAmount} onChange={setBAmount} placeholder="Amount" />
          <Btn testid="bill-add" onClick={addBill}>Add bill</Btn>
        </div>
      )}
      <label>
        <input data-testid="bill-filter-overdue" type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} /> overdue only
      </label>
      <ul className="list">
        {bills.map((b) => (
          <BillRow key={b.id} bill={b} canWrite={store.canWrite} act={act} />
        ))}
      </ul>
      {store.role === 'owner' && (
        <div>
          <h4>Approval policy</h4>
          <ul className="list">
            {rules.map((r, i) => (
              <li key={i}>
                ≥ {money(r.minAmount)}: {r.approvals} approval(s)
              </li>
            ))}
          </ul>
          <div className="form">
            <Field testid="policy-min" value={pMin} onChange={setPMin} placeholder="Min amount" />
            <Field testid="policy-approvals" value={pApprovals} onChange={setPApprovals} placeholder="Approvals" />
            <Btn testid="policy-add-rule" onClick={addRule}>Add rule</Btn>
            <Btn testid="policy-save" onClick={savePolicy}>Save policy</Btn>
          </div>
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

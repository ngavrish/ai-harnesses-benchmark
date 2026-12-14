import { useEffect, useState } from 'react';
import { request } from '../api';
import { sortByOrder, todayIso } from '../calc';
import { UserError } from '../controller';
import { useController, useHousehold } from '../context';
import { formatMoney, parseIntStrict, parseMoney } from '../money';
import { useCanEdit, useIsOwner } from '../ui';
import { Btn, Check, Input, Select, optStr } from './common';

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

export function PayablesScreen() {
  const c = useController();
  const { data, local } = useHousehold();
  const canEdit = useCanEdit();
  const owner = useIsOwner();
  const order = data?.order ?? {};
  const accounts = sortByOrder(Object.values(local.account), order);
  const expCats = sortByOrder(Object.values(local.category).filter((x) => x.kind === 'expense'), order);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [vName, setVName] = useState('');
  const [vCountry, setVCountry] = useState('');
  const [vIban, setVIban] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [number, setNumber] = useState('');
  const [issue, setIssue] = useState(todayIso());
  const [due, setDue] = useState(todayIso());
  const [amount, setAmount] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [payDates, setPayDates] = useState<Record<string, string>>({});
  const [rules, setRules] = useState<{ minAmount: number; approvals: number }[]>([]);
  const [pMin, setPMin] = useState('');
  const [pApprovals, setPApprovals] = useState('');

  const load = async (od = overdue) => {
    const r = await c.online(async (cfg) => {
      const [v, b] = await Promise.all([
        request<Vendor[]>(cfg, 'GET', c.H('/vendors')),
        request<Bill[]>(cfg, 'GET', c.H(`/bills${od ? '?overdue=true' : ''}`)),
      ]);
      return { v, b };
    });
    if (r) {
      setVendors(r.v);
      setBills(r.b);
    }
  };

  useEffect(() => {
    void load();
    request<{ rules: { minAmount: number; approvals: number }[] }>(c.api(), 'GET', c.H('/approval-policy'))
      .then((p) => {
        if (Array.isArray(p?.rules)) setRules(p.rules);
      })
      .catch(() => undefined);
  }, []);

  const vId = vendorId && vendors.some((v) => v.id === vendorId) ? vendorId : (vendors[0]?.id ?? '');
  const aId = accountId && local.account[accountId] ? accountId : (accounts[0]?.id ?? '');
  const vendor = vendors.find((v) => v.id === vId);
  const catId = categoryId && expCats.some((x) => x.id === categoryId) ? categoryId : '';

  const addVendor = async () => {
    const r = await c.online((cfg) =>
      request<Vendor>(cfg, 'POST', c.H('/vendors'), {
        name: vName.trim(),
        country: vCountry.trim().toUpperCase(),
        iban: optStr(vIban.replace(/\s+/g, '').toUpperCase()),
      }),
    );
    if (r) {
      setVName('');
      setVCountry('');
      setVIban('');
      await load();
    }
  };

  const addBill = async () => {
    const r = await c.online(async (cfg) => {
      const amt = parseMoney(amount);
      if (amt === null || amt <= 0) throw new UserError('VALIDATION: amount must be a positive decimal');
      await c.sync();
      const body: Record<string, unknown> = {
        vendorId: vId,
        accountId: aId,
        entityId: null,
        number: number.trim(),
        issueDate: issue.trim(),
        dueDate: due.trim(),
        amount: amt,
      };
      const cat = catId || (vendor?.defaultCategoryId ? '' : (expCats[0]?.id ?? ''));
      if (cat) body.categoryId = cat;
      return request<Bill>(cfg, 'POST', c.H('/bills'), body);
    });
    if (r) {
      setNumber('');
      setAmount('');
      await load();
    }
  };

  const action = async (b: Bill, act: string, body: Record<string, unknown> = {}) => {
    const r = await c.online((cfg) => request<Bill>(cfg, 'POST', c.H(`/bills/${b.id}/${act}`), body));
    if (r) {
      await load();
      if (act === 'pay') void c.sync();
    }
  };

  const pendingRule = (): { minAmount: number; approvals: number } | null => {
    if (pMin.trim() === '' && pApprovals.trim() === '') return null;
    const minAmount = parseMoney(pMin);
    const approvals = parseIntStrict(pApprovals);
    if (minAmount === null || approvals === null) throw new UserError('VALIDATION: policy rule needs amount and approvals');
    return { minAmount, approvals };
  };

  const addRule = () => {
    c.act(() => {
      const r = pendingRule();
      if (!r) throw new UserError('VALIDATION: policy rule needs amount and approvals');
      setRules((l) => [...l.filter((x) => x.minAmount !== r.minAmount), r].sort((a, b) => a.minAmount - b.minAmount));
      setPMin('');
      setPApprovals('');
    });
  };

  const savePolicy = async () => {
    const r = await c.online((cfg) => {
      const extra = pendingRule();
      const list = extra ? [...rules.filter((x) => x.minAmount !== extra.minAmount), extra] : rules;
      return request<{ rules: { minAmount: number; approvals: number }[] }>(cfg, 'PUT', c.H('/approval-policy'), { rules: list });
    });
    if (r) {
      setPMin('');
      setPApprovals('');
      if (Array.isArray(r.rules)) setRules(r.rules);
    }
  };

  return (
    <div>
      <h2>Payables</h2>
      {canEdit && (
        <div className="form">
          <h4>Vendor</h4>
          <Input testId="vendor-name" value={vName} onChange={setVName} placeholder="Name" />
          <Input testId="vendor-country" value={vCountry} onChange={setVCountry} placeholder="Country (FR)" />
          <Input testId="vendor-iban" value={vIban} onChange={setVIban} placeholder="IBAN" />
          <Btn testId="vendor-add" onClick={() => void addVendor()}>
            Add vendor
          </Btn>
        </div>
      )}
      <ul className="list">
        {vendors.map((v) => (
          <li key={v.id} data-testid="vendor-row">
            <span className="name">{v.name}</span> {v.country} {v.iban ?? ''}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="form">
          <h4>Bill</h4>
          <Select testId="bill-vendor" value={vId} onChange={setVendorId} options={vendors.map((v) => ({ value: v.id, label: v.name }))} />
          <Select testId="bill-account" value={aId} onChange={setAccountId} options={accounts.map((a) => ({ value: a.id, label: a.name }))} />
          <Select
            testId="bill-category"
            value={catId}
            onChange={setCategoryId}
            empty="(default category)"
            options={expCats.map((x) => ({ value: x.id, label: x.name }))}
          />
          <Input testId="bill-number" value={number} onChange={setNumber} placeholder="Number" />
          <Input testId="bill-issue" value={issue} onChange={setIssue} placeholder="Issue date" />
          <Input testId="bill-due" value={due} onChange={setDue} placeholder="Due date" />
          <Input testId="bill-amount" value={amount} onChange={setAmount} placeholder="Amount" />
          <Btn testId="bill-add" onClick={() => void addBill()}>
            Add bill
          </Btn>
        </div>
      )}
      <Check
        testId="bill-filter-overdue"
        checked={overdue}
        onChange={(v) => {
          setOverdue(v);
          void load(v);
        }}
        label="overdue only"
      />
      <ul className="list">
        {bills.map((b) => (
          <li key={b.id} data-testid="bill-row">
            <span className="number">{b.number}</span> <span className="vendor">{vendors.find((v) => v.id === b.vendorId)?.name ?? ''}</span>{' '}
            <span data-testid="bill-amount-value">{formatMoney(b.amount)}</span> due {b.dueDate}{' '}
            <span data-testid="bill-status">{b.status}</span>{' '}
            {b.requiredApprovals > 0 && (
              <span className="approvals">
                {b.approvals.length}/{b.requiredApprovals}
              </span>
            )}
            {b.rejectReason && <span className="reason"> {b.rejectReason}</span>}{' '}
            {canEdit && (
              <span className="actions">
                {b.status === 'draft' && (
                  <Btn testId="bill-submit" onClick={() => void action(b, 'submit')}>
                    Submit
                  </Btn>
                )}
                {b.status === 'pending' && (
                  <>
                    <Btn testId="bill-approve" onClick={() => void action(b, 'approve')}>
                      Approve
                    </Btn>
                    <input
                      data-testid="bill-reject-reason"
                      placeholder="Reason"
                      value={reasons[b.id] ?? ''}
                      onChange={(e) => setReasons((r) => ({ ...r, [b.id]: e.target.value }))}
                    />
                    <Btn testId="bill-reject" onClick={() => void action(b, 'reject', { reason: reasons[b.id] ?? '' })}>
                      Reject
                    </Btn>
                  </>
                )}
                {b.status === 'approved' && (
                  <>
                    <input
                      data-testid="bill-pay-date"
                      placeholder="YYYY-MM-DD"
                      value={payDates[b.id] ?? todayIso()}
                      onChange={(e) => setPayDates((r) => ({ ...r, [b.id]: e.target.value }))}
                    />
                    <Btn testId="bill-pay" onClick={() => void action(b, 'pay', { date: (payDates[b.id] ?? todayIso()).trim() })}>
                      Pay
                    </Btn>
                  </>
                )}
                {(b.status === 'draft' || b.status === 'pending' || b.status === 'approved') && (
                  <Btn testId="bill-cancel" onClick={() => void action(b, 'cancel')}>
                    Cancel
                  </Btn>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
      {owner && (
        <div className="form">
          <h4>Approval policy</h4>
          <ul className="list">
            {rules.map((r) => (
              <li key={r.minAmount} data-testid="policy-rule">
                from {formatMoney(r.minAmount)}: {r.approvals} approval(s)
              </li>
            ))}
          </ul>
          <Input testId="policy-min" value={pMin} onChange={setPMin} placeholder="Min amount" />
          <Input testId="policy-approvals" value={pApprovals} onChange={setPApprovals} placeholder="Approvals" />
          <Btn testId="policy-add-rule" onClick={addRule}>
            Add rule
          </Btn>
          <Btn testId="policy-save" onClick={() => void savePolicy()}>
            Save policy
          </Btn>
        </div>
      )}
    </div>
  );
}

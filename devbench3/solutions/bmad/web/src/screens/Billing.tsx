import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useHH } from '../context';
import { FormError, useApi, useHHRunner } from '../ui';

interface BillingInfo {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionId: string | null;
  usage: Record<string, number>;
  limits: Record<string, number | null>;
}

export function usageText(b: BillingInfo): string {
  const lim = (k: string) => {
    const v = b.limits?.[k];
    return v === null || v === undefined ? '∞' : String(v);
  };
  const used = (k: string) => String(b.usage?.[k] ?? 0);
  return [
    `members ${used('members')}/${lim('members')}`,
    `accounts ${used('accounts')}/${lim('accounts')}`,
    `recurring ${used('recurring')}/${lim('recurring')}`,
    `assistant ${used('assistantMessages')}/${lim('assistantMessages')}`,
  ].join(', ');
}

export function Billing(): ReactNode {
  const { store, snap, billingReturn } = useHH();
  const api = useApi();
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const { error, run } = useHHRunner();
  const isOwner = snap.state.household.role === 'owner';

  const load = useCallback(
    (refresh: boolean) =>
      run(async () => {
        const b = await api<BillingInfo>('GET', `/billing${refresh ? '?refresh=true' : ''}`);
        setInfo(b);
      }),
    [api, run],
  );

  useEffect(() => {
    void load(billingReturn);
    return store.onBilling(() => void load(false));
  }, [load, store, billingReturn]);

  const upgrade = (plan: 'plus' | 'family') =>
    void run(async () => {
      const back = `${window.location.origin}/?billing=return`;
      const res = await api<{ url: string }>('POST', '/billing/checkout', { plan, successUrl: back, cancelUrl: back });
      window.location.assign(res.url);
    });

  const cancel = () =>
    void run(async () => {
      const b = await api<BillingInfo>('POST', '/billing/cancel', { atPeriodEnd: true });
      setInfo(b);
    });

  return (
    <section>
      <h3>Billing</h3>
      {info && (
        <div>
          <div>
            Plan: <span data-testid="billing-plan">{info.plan}</span>
          </div>
          <div>
            Status: <span data-testid="billing-status">{info.status ?? 'none'}</span>
            {info.cancelAtPeriodEnd && <span className="muted"> (cancels at period end {info.currentPeriodEnd})</span>}
          </div>
          <div data-testid="billing-usage">{usageText(info)}</div>
        </div>
      )}
      <div className="form">
        <button data-testid="billing-refresh" onClick={() => void load(true)}>
          Refresh
        </button>
        {isOwner && (
          <>
            <button data-testid="billing-upgrade-plus" onClick={() => upgrade('plus')}>
              Upgrade to Plus
            </button>
            <button data-testid="billing-upgrade-family" onClick={() => upgrade('family')}>
              Upgrade to Family
            </button>
            <button data-testid="billing-cancel" onClick={cancel}>
              Cancel subscription
            </button>
          </>
        )}
      </div>
      <FormError error={error} />
    </section>
  );
}

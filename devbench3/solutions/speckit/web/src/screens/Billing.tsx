import { useEffect } from 'react';
import { useAppState, useController } from '../context';
import { useIsOwner } from '../ui';

function lim(v: number | null | undefined): string {
  return v === null || v === undefined ? '∞' : String(v);
}

export function BillingScreen() {
  const c = useController();
  const s = useAppState();
  const owner = useIsOwner();
  const b = s.billing;
  useEffect(() => {
    void c.refreshBilling(false);
  }, [s.currentHid]);
  return (
    <div>
      <h2>Billing</h2>
      {b ? (
        <div>
          <div>
            Plan: <span data-testid="billing-plan">{b.plan}</span>
          </div>
          <div>
            Status: <span data-testid="billing-status">{b.status || 'none'}</span>
            {b.cancelAtPeriodEnd ? ' (cancels at period end)' : ''}
            {b.currentPeriodEnd ? ` until ${b.currentPeriodEnd}` : ''}
          </div>
          <div data-testid="billing-usage">
            {`accounts ${b.usage?.accounts ?? 0}/${lim(b.limits?.accounts)}, assistant ${b.usage?.assistantMessages ?? 0}/${lim(
              b.limits?.assistantMessages,
            )}, members ${b.usage?.members ?? 0}/${lim(b.limits?.members)}, recurring ${b.usage?.recurring ?? 0}/${lim(
              b.limits?.recurring,
            )}`}
          </div>
        </div>
      ) : (
        <div>Loading…</div>
      )}
      {owner && (
        <div className="form">
          <button data-testid="billing-upgrade-plus" onClick={() => void c.checkout('plus')}>
            Upgrade to Plus
          </button>
          <button data-testid="billing-upgrade-family" onClick={() => void c.checkout('family')}>
            Upgrade to Family
          </button>
          <button data-testid="billing-cancel" onClick={() => void c.cancelSubscription()}>
            Cancel subscription
          </button>
        </div>
      )}
      <button data-testid="billing-refresh" onClick={() => void c.refreshBilling(true)}>
        Refresh
      </button>
    </div>
  );
}

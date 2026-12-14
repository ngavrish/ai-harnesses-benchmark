import { useCallback, useEffect, useState } from 'react';
import { returnUrl } from '../session';
import { FormError, useAction, useStoreVersion } from '../ui';
import type { ScreenProps } from './Shell';

interface Billing {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  usage: Record<string, number>;
  limits: Record<string, number | null>;
}

export const browserNav = {
  to(url: string): void {
    window.location.assign(url);
  },
};

const lim = (v: number | null | undefined) => (v === null || v === undefined ? '∞' : String(v));

export function BillingScreen({ store, api, refresh, pollMs = 5000 }: ScreenProps & { refresh?: boolean; pollMs?: number }) {
  useStoreVersion(store);
  const [billing, setBilling] = useState<Billing | null>(null);
  const { run, error } = useAction(store);
  const isOwner = store.role === 'owner';

  const load = useCallback(
    async (withRefresh = false) => {
      let b: Billing;
      try {
        b = await api.get<Billing>(`${store.base}/billing${withRefresh ? '?refresh=true' : ''}`);
      } catch (e) {
        if (!withRefresh) throw e;
        b = await api.get<Billing>(`${store.base}/billing`);
      }
      setBilling(b);
    },
    [api, store],
  );

  useEffect(() => {
    void run(() => load(!!refresh));
    const off = store.onBilling(() => void load().catch(() => undefined));
    const t = setInterval(() => void load().catch(() => undefined), pollMs);
    return () => {
      off();
      clearInterval(t);
    };
  }, [load, run, store, refresh, pollMs]);

  const upgrade = (plan: 'plus' | 'family') =>
    void run(async () => {
      const res = await api.post<{ url: string }>(`${store.base}/billing/checkout`, {
        plan,
        successUrl: returnUrl(store.hid, 'success'),
        cancelUrl: returnUrl(store.hid, 'cancel'),
      });
      browserNav.to(res.url);
    });

  const cancel = () =>
    void run(async () => {
      const b = await api.post<Billing>(`${store.base}/billing/cancel`, { atPeriodEnd: true });
      setBilling(b);
    });

  return (
    <section>
      <h3>Billing</h3>
      {billing && (
        <div>
          <div>
            Plan: <span data-testid="billing-plan">{billing.plan}</span>
          </div>
          <div>
            Status: <span data-testid="billing-status">{billing.status ?? 'none'}</span>
            {billing.cancelAtPeriodEnd ? ' (cancels at period end)' : ''}
            {billing.currentPeriodEnd ? ` until ${billing.currentPeriodEnd}` : ''}
          </div>
          <div data-testid="billing-usage">
            {`accounts ${billing.usage?.accounts ?? 0}/${lim(billing.limits?.accounts)}, assistant ${billing.usage?.assistantMessages ?? 0}/${lim(
              billing.limits?.assistantMessages,
            )}, members ${billing.usage?.members ?? 0}/${lim(billing.limits?.members)}, recurring ${billing.usage?.recurring ?? 0}/${lim(
              billing.limits?.recurring,
            )}`}
          </div>
        </div>
      )}
      {isOwner && (
        <div className="form">
          <button data-testid="billing-upgrade-plus" onClick={() => upgrade('plus')}>
            Upgrade to Plus
          </button>
          <button data-testid="billing-upgrade-family" onClick={() => upgrade('family')}>
            Upgrade to Family
          </button>
          <button data-testid="billing-cancel" onClick={cancel}>
            Cancel subscription
          </button>
        </div>
      )}
      <FormError error={error} />
    </section>
  );
}

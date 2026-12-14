import type { ReactNode } from 'react';
import { useAppState, useController } from './context';

export function FormError() {
  const s = useAppState();
  if (!s.formError) return null;
  return (
    <div data-testid="form-error" role="alert" className="error">
      {s.formError}
    </div>
  );
}

export function Paywall() {
  const s = useAppState();
  const c = useController();
  if (!s.paywall) return null;
  return (
    <div data-testid="paywall" className="paywall">
      <span>{s.paywall}</span>{' '}
      <button data-testid="paywall-upgrade" onClick={() => c.setScreen('billing')}>
        Upgrade
      </button>{' '}
      <button data-testid="paywall-dismiss" onClick={() => c.store.set({ paywall: null })}>
        Close
      </button>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function useCanEdit(): boolean {
  const s = useAppState();
  const hid = s.currentHid;
  const role = hid ? s.data[hid]?.info.role : undefined;
  return role !== undefined && role !== 'viewer';
}

export function useIsOwner(): boolean {
  const s = useAppState();
  const hid = s.currentHid;
  return !!hid && s.data[hid]?.info.role === 'owner';
}

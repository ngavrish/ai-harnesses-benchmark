import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, errorText } from './api';
import { paywallText } from './store/engine';
import type { HouseholdStore } from './store/household';

export function useStoreVersion(store: HouseholdStore): number {
  return useSyncExternalStore(
    useCallback((cb: () => void) => store.subscribe(cb), [store]),
    () => store.version,
  );
}

export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <div data-testid="form-error" role="alert" className="form-error">
      {error}
    </div>
  );
}

/** Report an error: form text plus paywall on PLAN_* codes. */
export function reportError(e: unknown, setError: (s: string) => void, store?: HouseholdStore | null, fallbackLimit = 'accounts'): void {
  setError(errorText(e));
  if (store && e instanceof ApiError && (e.code === 'PLAN_LIMIT' || e.code === 'PLAN_REQUIRED')) {
    const limit = typeof e.details.limit === 'string' ? e.details.limit : fallbackLimit;
    store.setPaywall(paywallText(e.code, limit));
  }
}

/**
 * Run async actions with form-error handling; returns [run, error, setError, busy].
 * Actions of one screen run one after another (in click order), so a fast sequence of
 * submits cannot overwrite a newer list with an older response or clear a newer error.
 */
export function useAction(store?: HouseholdStore | null, fallbackLimit?: string) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const run = useCallback(
    (fn: () => Promise<void> | void): Promise<boolean> => {
      const exec = async (): Promise<boolean> => {
        setBusy(true);
        try {
          await fn();
          setError(null);
          return true;
        } catch (e) {
          reportError(e, (s) => setError(s), store, fallbackLimit);
          return false;
        } finally {
          setBusy(false);
        }
      };
      const p = chain.current.then(exec, exec);
      chain.current = p;
      return p;
    },
    [store, fallbackLimit],
  );
  return { run, error, setError, busy };
}

export function Select({
  testid,
  value,
  onChange,
  options,
  allowEmpty,
}: {
  testid: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  allowEmpty?: string;
}) {
  return (
    <select data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty !== undefined && <option value="">{allowEmpty}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export class ValidationError extends ApiError {
  constructor(message: string) {
    super(400, 'VALIDATION', message);
  }
}

import { useCallback, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { errorText, paywallFromError, request } from './core/api';
import { useHH } from './context';

export function FormError({ error }: { error: string | null }): ReactNode {
  return error ? (
    <div data-testid="form-error" className="error" role="alert">
      {error}
    </div>
  ) : null;
}

export interface Runner {
  error: string | null;
  setError: (e: string | null) => void;
  busy: boolean;
  /** Runs fn; on success clears the error, on failure shows it (and the paywall for PLAN_*). */
  run: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
}

export function useRunner(paywallFallback = 'accounts', onPaywall?: (t: string) => void): Runner {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        setError(null);
        return r;
      } catch (e) {
        setError(errorText(e));
        const pw = paywallFromError(e, paywallFallback);
        if (pw && onPaywall) onPaywall(pw);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [paywallFallback, onPaywall],
  );
  return { error, setError, busy, run };
}

/** Runner bound to the household store (paywall goes to the shell). */
export function useHHRunner(paywallFallback = 'accounts'): Runner {
  const { store } = useHH();
  const onPaywall = useCallback((t: string) => store.setPaywall(t), [store]);
  return useRunner(paywallFallback, onPaywall);
}

/** REST helper bound to the open household: path relative to `H`. */
export function useApi(): <T>(method: string, path: string, body?: unknown) => Promise<T> {
  const { store } = useHH();
  return useCallback(
    <T,>(method: string, path: string, body?: unknown) => request<T>(store.conn, method, `${store.H}${path}`, body),
    [store],
  );
}

export interface Option {
  value: string;
  label: string;
}

export function Select({
  options,
  placeholder,
  ...rest
}: { options: Option[]; placeholder?: string } & SelectHTMLAttributes<HTMLSelectElement>): ReactNode {
  return (
    <select {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function dash(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === '' ? '—' : String(v);
}

/**
 * Row action button whose caption is rendered via CSS (`::after`), so it does not
 * pollute the text content of list rows (rows expose only their data as text).
 */
export function RowBtn({
  testid,
  label,
  onClick,
  disabled,
}: {
  testid: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      className="lbl"
      data-testid={testid}
      data-label={label}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    />
  );
}

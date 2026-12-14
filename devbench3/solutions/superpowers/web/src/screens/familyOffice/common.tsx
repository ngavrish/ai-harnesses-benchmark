import { ReactNode, useEffect } from 'react';
import type { Api } from '../../api';
import { formatMoney, parseAmount } from '../../money';
import { ValidationError } from '../../ui';

export function money(v: unknown): string {
  return typeof v === 'number' ? formatMoney(v) : v === null || v === undefined ? '—' : String(v);
}

export function cents(s: string, field: string, opts: { allowEmpty?: boolean; allowZero?: boolean } = {}): number {
  const v = parseAmount(s, { allowEmpty: opts.allowEmpty });
  if (v === null || (v === 0 && !opts.allowZero && !opts.allowEmpty)) throw new ValidationError(`${field}: invalid amount`);
  return v;
}

export function int(s: string, field: string): number {
  if (!/^-?\d+$/.test(s.trim())) throw new ValidationError(`${field}: integer required`);
  return Number(s.trim());
}

export function Field({ testid, value, onChange, placeholder, type = 'text' }: { testid: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return <input data-testid={testid} type={type} value={value} placeholder={placeholder ?? testid} onChange={(e) => onChange(e.target.value)} />;
}

export function Check({ testid, checked, onChange, label }: { testid: string; checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label>
      <input data-testid={testid} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export function Btn({ testid, onClick, children }: { testid: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testid}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

export function enc(s: string): string {
  return encodeURIComponent(s);
}

/** Online-only screens without an initial load: probe the server on open so offline shows `form-error`. */
export function useOnlineProbe(run: (fn: () => Promise<void>) => Promise<boolean>, api: Api, base: string): void {
  useEffect(() => {
    void run(async () => {
      await api.get(base);
    });
  }, [run, api, base]);
}

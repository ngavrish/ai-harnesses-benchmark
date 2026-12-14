import type { ReactNode } from 'react';
import { useAppState } from '../context';

export interface Option {
  value: string;
  label: string;
}

export function Select({
  testId,
  value,
  onChange,
  options,
  empty,
}: {
  testId: string;
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  empty?: string;
}) {
  return (
    <select data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Input({
  testId,
  value,
  onChange,
  placeholder,
  type,
}: {
  testId: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <input
      data-testid={testId}
      type={type ?? 'text'}
      placeholder={placeholder ?? testId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function Check({ testId, checked, onChange, label }: { testId: string; checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label>
      <input type="checkbox" data-testid={testId} checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}

export function Btn({ testId, onClick, children, disabled }: { testId: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button data-testid={testId} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function useHouseholdInfo() {
  const s = useAppState();
  return s.currentHid ? s.data[s.currentHid]?.info : undefined;
}

export function enc(v: string): string {
  return encodeURIComponent(v);
}

export function optStr(v: string): string | null {
  return v.trim() === '' ? null : v.trim();
}

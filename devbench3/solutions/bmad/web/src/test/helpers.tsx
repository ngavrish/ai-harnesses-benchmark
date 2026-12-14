import { act, fireEvent, render, screen } from '@testing-library/react';
import { HouseholdShell } from '../screens/HouseholdShell';
import type { Role } from '../core/types';

export const session = { serverUrl: 'http://srv', token: 'tok', email: 'a@b.c', userId: 'u1' };

export function renderShell(role: Role = 'owner', billingReturn = false) {
  const hh = { id: 'h1', name: 'Home', baseCurrency: 'USD', role, timezone: 'UTC' };
  return render(
    <HouseholdShell
      session={session}
      household={hh}
      onBack={() => undefined}
      billingReturn={billingReturn}
      storeOptions={{ live: false, timers: false }}
    />,
  );
}

export const tid = (id: string) => screen.getByTestId(id);
export const tids = (id: string) => screen.queryAllByTestId(id);

export function type(id: string, value: string, index = 0) {
  fireEvent.change(screen.getAllByTestId(id)[index], { target: { value } });
}

export function click(id: string, index = 0) {
  fireEvent.click(screen.getAllByTestId(id)[index]);
}

export async function flush(ms = 0) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

export function selectLabel(id: string, label: string, index = 0) {
  const el = screen.getAllByTestId(id)[index] as HTMLSelectElement;
  const opt = Array.from(el.options).find((o) => o.textContent === label);
  if (!opt) throw new Error(`no option ${label} in ${id}`);
  fireEvent.change(el, { target: { value: opt.value } });
}

import { createContext, useContext } from 'react';
import type { HouseholdStore, Snapshot } from './core/sync';

export type ScreenName =
  | 'accounts'
  | 'categories'
  | 'transactions'
  | 'budgets'
  | 'reports'
  | 'import'
  | 'assistant'
  | 'billing'
  | 'entities'
  | 'assets'
  | 'performance'
  | 'payables'
  | 'forecast'
  | 'tax'
  | 'accounting'
  | 'documents'
  | 'calendar'
  | 'legal';

export interface HHContextValue {
  store: HouseholdStore;
  snap: Snapshot;
  billingReturn: boolean;
}

export const HHContext = createContext<HHContextValue | null>(null);

export function useHH(): HHContextValue {
  const v = useContext(HHContext);
  if (!v) throw new Error('HHContext missing');
  return v;
}

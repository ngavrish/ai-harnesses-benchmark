import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Controller } from './controller';
import { deriveLocal, emptyEntities } from './store';
import type { AppState, HouseholdData } from './store';
import type { Entities } from './types';

export const ControllerContext = createContext<Controller | null>(null);

export function useController(): Controller {
  const c = useContext(ControllerContext);
  if (!c) throw new Error('Controller missing');
  return c;
}

export function useAppState(): AppState {
  const c = useController();
  return useSyncExternalStore(c.store.subscribe, c.store.getState);
}

const EMPTY = emptyEntities();

export function useHousehold(): { data: HouseholdData | null; local: Entities } {
  const s = useAppState();
  const data = s.currentHid ? (s.data[s.currentHid] ?? null) : null;
  return { data, local: data ? deriveLocal(data) : EMPTY };
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { list } from '../../core/model';
import type { Account, Category } from '../../core/types';
import { useHH } from '../../context';
import { useApi } from '../../ui';
import { sortByOrder } from '../Accounts';

export interface EntityRec {
  id: string;
  name: string;
  type: string;
  taxId: string | null;
  version: number;
}

/** Load a REST list; returns [items, reload]. Errors are passed to onError. */
export function useList<T>(path: string | null, onError?: (e: unknown) => void): [T[], () => Promise<void>] {
  const api = useApi();
  const [items, setItems] = useState<T[]>([]);
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const res = await api<T[]>('GET', path);
      setItems(Array.isArray(res) ? res : []);
    } catch (e) {
      onError?.(e);
    }
  }, [api, path, onError]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return [items, reload];
}

export function useAccounts(): Account[] {
  const { snap } = useHH();
  return useMemo(() => sortByOrder(list<Account>(snap.view, 'account'), snap.state.order), [snap.view, snap.state.order]);
}

export function useExpenseCategories(): Category[] {
  const { snap } = useHH();
  return useMemo(
    () => sortByOrder(list<Category>(snap.view, 'category'), snap.state.order).filter((c) => c.kind === 'expense'),
    [snap.view, snap.state.order],
  );
}

/** Pick `value` if it's among the options, otherwise the first option (or ''). */
export function pick(value: string, ids: string[]): string {
  return ids.includes(value) ? value : (ids[0] ?? '');
}

export const q = encodeURIComponent;

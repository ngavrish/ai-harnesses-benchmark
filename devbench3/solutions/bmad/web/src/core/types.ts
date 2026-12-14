export type Role = 'owner' | 'editor' | 'viewer';

export interface Household {
  id: string;
  name: string;
  baseCurrency: string;
  role: Role;
  timezone?: string;
}

export interface Session {
  serverUrl: string;
  token: string;
  email: string;
  userId: string;
}

export interface Account {
  id: string;
  name: string;
  currency: string;
  openingBalance: number;
  version: number;
  balance?: number;
  entityId?: string | null;
}

export interface Category {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  version: number;
}

export interface Split {
  categoryId: string;
  amount: number;
}

export type TxType = 'income' | 'expense' | 'transfer';

export interface Transaction {
  id: string;
  type: TxType;
  date: string;
  accountId: string;
  amount: number;
  splits: Split[];
  toAccountId: string | null;
  toAmount: number | null;
  payee: string;
  note: string;
  version: number;
  recurringId?: string | null;
}

export interface Budget {
  id: string;
  month: string;
  categoryId: string;
  limit: number;
  rollover: boolean;
  version: number;
}

export interface ServerBudget extends Budget {
  spent: number;
  carryIn: number;
  available: number;
  remaining: number;
  over: boolean;
}

export interface Trade {
  id: string;
  accountId: string;
  date: string;
  symbol: string;
  side: 'buy' | 'sell';
  quantity: string;
  price: number;
  fee: number;
  version: number;
}

export interface Rate {
  currency: string;
  date: string;
  rate: string;
}

export type Entity = { id: string; version?: number } & Record<string, unknown>;
export type EntityMap = Record<string, Record<string, Entity>>;

export type OpAction = 'create' | 'update' | 'delete';

export interface Op {
  opId: string;
  entity: string;
  action: OpAction;
  id: string;
  baseVersion?: number;
  data?: Record<string, unknown>;
}

export interface SyncResult {
  opId: string;
  status: 'applied' | 'merged' | 'rejected';
  code?: string;
  conflicts?: string[];
  entity: Entity | null;
  limit?: string;
}

export interface Change {
  seq: number;
  entity: string;
  id: string;
  deleted: boolean;
  data?: Entity | null;
}

export interface HouseholdState {
  household: Household;
  server: EntityMap;
  cursor: number;
  queue: Op[];
  rates: Rate[];
  /** Creation-order rank per entity id (bigger = created later). */
  order: Record<string, number>;
  orderCounter: number;
  /** Server-computed budgets per month (fallback when a rate is missing locally). */
  budgetsCache: Record<string, ServerBudget[]>;
}

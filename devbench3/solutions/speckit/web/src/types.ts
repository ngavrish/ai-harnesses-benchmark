export type EntityType = 'account' | 'category' | 'transaction' | 'budget' | 'recurring';
export const ENTITY_TYPES: EntityType[] = ['account', 'category', 'transaction', 'budget', 'recurring'];

export type Role = 'owner' | 'editor' | 'viewer';

export interface HouseholdInfo {
  id: string;
  name: string;
  baseCurrency: string;
  role: Role;
  timezone?: string;
}

export interface Account {
  id: string;
  name: string;
  currency: string;
  openingBalance: number;
  version: number;
  balance?: number;
  [k: string]: unknown;
}

export interface Category {
  id: string;
  name: string;
  kind: 'income' | 'expense';
  version: number;
  [k: string]: unknown;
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
  [k: string]: unknown;
}

export interface Budget {
  id: string;
  month: string;
  categoryId: string;
  limit: number;
  rollover: boolean;
  version: number;
  [k: string]: unknown;
}

export interface BudgetView extends Budget {
  spent: number | null;
  carryIn: number | null;
  available: number | null;
  remaining: number | null;
  over: boolean | null;
}

export interface Rate {
  currency: string;
  date: string;
  rate: string;
}

export interface Entities {
  account: Record<string, Account>;
  category: Record<string, Category>;
  transaction: Record<string, Transaction>;
  budget: Record<string, Budget>;
  recurring: Record<string, Record<string, unknown> & { id: string; version: number }>;
}

export type OpAction = 'create' | 'update' | 'delete';

export interface Op {
  opId: string;
  entity: EntityType;
  action: OpAction;
  id: string;
  baseVersion: number | null;
  data: Record<string, unknown> | null;
}

export interface Session {
  token: string;
  email: string;
  userId: string;
}

export type Screen =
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

export interface Billing {
  plan: string;
  status: string;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  subscriptionId?: string | null;
  usage: Record<string, number>;
  limits: Record<string, number | null>;
}

import { validation } from '../../errors.js';
import { isDate } from '../dates.js';
import { registerEntity, type EntityDef, type WriteCtx } from '../registry.js';
import { isObj, reqInt } from '../validate.js';
import { validateTxnFields } from './transaction.js';

export interface RecurringRule {
  id: string;
  template: {
    type: string;
    accountId: string;
    amount: number;
    splits: Array<{ categoryId: string; amount: number }>;
    toAccountId: string | null;
    toAmount: number | null;
    payee: string;
    note: string;
  };
  startDate: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  interval: number;
  endDate: string | null;
  version: number;
}

function normTemplate(c: WriteCtx, t: unknown): RecurringRule['template'] {
  if (!isObj(t)) throw validation('template must be an object');
  const f = validateTxnFields(c, t, t.toAmount !== undefined && t.toAmount !== null);
  return { ...f };
}

function normalize(c: WriteCtx, d: Record<string, any>): Omit<RecurringRule, 'id' | 'version'> {
  if (!isObj(d.template)) throw validation('template must be an object');
  if (!isDate(d.startDate)) throw validation('startDate must be YYYY-MM-DD');
  if (d.frequency !== 'daily' && d.frequency !== 'weekly' && d.frequency !== 'monthly') throw validation('invalid frequency');
  const interval = d.interval === undefined ? 1 : reqInt(d.interval, 'interval', 1, 365);
  let endDate: string | null = null;
  if (d.endDate !== undefined && d.endDate !== null) {
    if (!isDate(d.endDate)) throw validation('endDate must be YYYY-MM-DD');
    if (d.endDate < d.startDate) throw validation('endDate must be >= startDate');
    endDate = d.endDate;
  }
  if (d.template.type !== 'income' && d.template.type !== 'expense' && d.template.type !== 'transfer') throw validation('invalid template type');
  const template = normTemplate(c, d.template);
  return { template, startDate: d.startDate, frequency: d.frequency, interval, endDate };
}

export const recurringDef: EntityDef<RecurringRule> = {
  type: 'recurring',
  syncable: true,
  mergeFields: ['template', 'startDate', 'frequency', 'interval', 'endDate'],
  normalizeCreate(c, d) {
    return normalize(c, d) as RecurringRule;
  },
  normalizeUpdate(c, cur, p) {
    const merged: Record<string, any> = { ...cur, ...p };
    if ('template' in p && isObj(p.template) && isObj(cur.template)) merged.template = { ...p.template };
    return normalize(c, merged) as RecurringRule;
  },
  keys(r) {
    return { k_date: r.startDate, k_acc: r.template.accountId, k_acc2: r.template.toAccountId };
  },
};

registerEntity(recurringDef);

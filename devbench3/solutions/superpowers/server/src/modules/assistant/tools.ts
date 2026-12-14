import { writeTx } from '../../db.js';
import { ApiError, validation } from '../../errors.js';
import { accountBalance } from '../../core/balance.js';
import { isDate, isMonth } from '../../core/dates.js';
import type { ReadCtx, WriteCtx } from '../../core/registry.js';
import { budgetsReport, cashflowReport } from '../../core/reports.js';
import { txnVisibilitySql } from '../../core/rest.js';
import { createEntity, getVisible, listVisible, toRest } from '../../core/store.js';
import { isObj } from '../../core/validate.js';

export const TOOLS = [
  {
    name: 'list_accounts',
    description: 'List the accounts of the household with their current balances (minor units, account currency).',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_balance',
    description: 'Balance of one account, optionally as of a date (YYYY-MM-DD).',
    input_schema: {
      type: 'object',
      properties: { accountId: { type: 'string' }, asOf: { type: 'string', description: 'YYYY-MM-DD' } },
      required: ['accountId'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_transactions',
    description:
      'Search transactions (newest first). text matches payee or note case-insensitively; limit 1-50 (default 20). Dates are YYYY-MM-DD.',
    input_schema: {
      type: 'object',
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        accountId: { type: 'string' },
        categoryId: { type: 'string' },
        text: { type: 'string' },
        limit: { type: 'integer', minimum: 1, maximum: 50 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'cashflow_report',
    description: 'Monthly income/expense/net in the base currency for months from..to (YYYY-MM).',
    input_schema: {
      type: 'object',
      properties: { from: { type: 'string', description: 'YYYY-MM' }, to: { type: 'string', description: 'YYYY-MM' } },
      required: ['from', 'to'],
      additionalProperties: false,
    },
  },
  {
    name: 'budget_status',
    description: 'Budgets of a month (YYYY-MM) with spent, carryIn, available, remaining, over.',
    input_schema: { type: 'object', properties: { month: { type: 'string' } }, required: ['month'], additionalProperties: false },
  },
  {
    name: 'create_transaction',
    description:
      'Propose a new transaction (same fields as POST /transactions). It is NOT created immediately: the user must confirm it; returns {status:"pending_confirmation", actionId}.',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['income', 'expense', 'transfer'] },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        accountId: { type: 'string' },
        amount: { type: 'integer', description: 'minor units, > 0' },
        splits: {
          type: 'array',
          items: {
            type: 'object',
            properties: { categoryId: { type: 'string' }, amount: { type: 'integer' } },
            required: ['categoryId', 'amount'],
          },
        },
        toAccountId: { type: ['string', 'null'] },
        toAmount: { type: ['integer', 'null'] },
        payee: { type: 'string' },
        note: { type: 'string' },
      },
      required: ['type', 'date', 'accountId', 'amount'],
    },
  },
];

const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

class Rollback extends Error {}

function optString(input: Record<string, unknown>, k: string): string | undefined {
  const v = input[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw validation(`${k} must be a string`);
  return v;
}

function checkKeys(input: Record<string, unknown>, allowed: string[]): void {
  for (const k of Object.keys(input)) if (!allowed.includes(k)) throw validation(`unknown argument ${k}`);
}

function searchTransactions(c: ReadCtx, input: Record<string, unknown>): unknown {
  checkKeys(input, ['from', 'to', 'accountId', 'categoryId', 'text', 'limit']);
  const from = optString(input, 'from');
  const to = optString(input, 'to');
  if (from !== undefined && !isDate(from)) throw validation('from must be YYYY-MM-DD');
  if (to !== undefined && !isDate(to)) throw validation('to must be YYYY-MM-DD');
  const accountId = optString(input, 'accountId');
  const categoryId = optString(input, 'categoryId');
  const text = optString(input, 'text');
  let limit = 20;
  if (input.limit !== undefined && input.limit !== null) {
    if (typeof input.limit !== 'number' || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 50)
      throw validation('limit must be 1-50');
    limit = input.limit;
  }
  let sql = `SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0`;
  const args: Array<string | number> = [c.hid];
  if (accountId !== undefined) {
    sql += ' AND (k_acc = ? OR k_acc2 = ?)';
    args.push(accountId, accountId);
  }
  if (from !== undefined) {
    sql += ' AND k_date >= ?';
    args.push(from);
  }
  if (to !== undefined) {
    sql += ' AND k_date <= ?';
    args.push(to);
  }
  if (categoryId !== undefined) {
    sql += ' AND instr(data, ?) > 0';
    args.push(`"categoryId":${JSON.stringify(categoryId)}`);
  }
  const vis = txnVisibilitySql(c);
  sql += vis.sql;
  args.push(...vis.args);
  sql += ' ORDER BY k_date DESC, ord DESC';
  const needle = text?.toLowerCase();
  const out: unknown[] = [];
  for (const r of c.db.prepare(sql).iterate(...args) as Iterable<{ data: string }>) {
    const t = JSON.parse(r.data);
    if (needle !== undefined && !String(t.payee ?? '').toLowerCase().includes(needle) && !String(t.note ?? '').toLowerCase().includes(needle))
      continue;
    out.push(toRest(c, 'transaction', t));
    if (out.length >= limit) break;
  }
  return out;
}

export interface ToolOutcome {
  result: unknown;
  isError: boolean;
  /** set for create_transaction: validated input to store as pending action */
  action?: { id: string; input: Record<string, unknown> };
}

/** Validates a create_transaction proposal with REST rules by creating it in a rolled-back transaction. */
function dryRunCreate(wc: () => WriteCtx, input: Record<string, unknown>): void {
  const c0 = wc();
  try {
    writeTx(c0.db, () => {
      createEntity(wc(), 'transaction', input);
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
}

/** Executes one tool call for the reader. Never throws (errors become is_error results). */
export function runTool(c: ReadCtx, wc: () => WriteCtx, name: string, input: unknown, newActionId: () => string): ToolOutcome {
  try {
    if (!TOOL_NAMES.has(name)) throw validation(`unknown tool ${name}`);
    if (!isObj(input)) throw validation('input must be an object');
    switch (name) {
      case 'list_accounts':
        checkKeys(input, []);
        return {
          isError: false,
          result: listVisible(c, 'account').map((a) => ({ id: a.id, name: a.name, currency: a.currency, balance: accountBalance(c, a, null) })),
        };
      case 'get_balance': {
        checkKeys(input, ['accountId', 'asOf']);
        if (typeof input.accountId !== 'string') throw validation('accountId must be a string');
        const asOf = optString(input, 'asOf');
        if (asOf !== undefined && !isDate(asOf)) throw validation('asOf must be YYYY-MM-DD');
        const acc = getVisible(c, 'account', input.accountId);
        if (!acc) throw new ApiError('NOT_FOUND', 'account not found');
        return { isError: false, result: { accountId: acc.id, currency: acc.currency, balance: accountBalance(c, acc, asOf ?? null) } };
      }
      case 'search_transactions':
        return { isError: false, result: searchTransactions(c, input) };
      case 'cashflow_report': {
        checkKeys(input, ['from', 'to']);
        const { from, to } = input;
        if (!isMonth(from) || !isMonth(to)) throw validation('from and to must be YYYY-MM');
        if (from > to) throw validation('from must be <= to');
        const [fy, fm] = from.split('-').map(Number);
        const [ty, tm] = to.split('-').map(Number);
        if ((ty - fy) * 12 + (tm - fm) + 1 > 120) throw validation('at most 120 months');
        return { isError: false, result: cashflowReport(c, from, to) };
      }
      case 'budget_status': {
        checkKeys(input, ['month']);
        if (!isMonth(input.month)) throw validation('month must be YYYY-MM');
        return { isError: false, result: budgetsReport(c, input.month) };
      }
      case 'create_transaction': {
        if (c.role === 'viewer' || c.role === null) throw new ApiError('FORBIDDEN', 'viewer cannot create transactions');
        const data = { ...input };
        delete data.id;
        dryRunCreate(wc, data);
        const id = newActionId();
        return { isError: false, result: { status: 'pending_confirmation', actionId: id }, action: { id, input: data } };
      }
    }
    throw validation(`unknown tool ${name}`);
  } catch (e) {
    const code = e instanceof ApiError ? e.code : 'INTERNAL';
    if (!(e instanceof ApiError)) console.error('assistant tool failed', e);
    return { isError: true, result: { error: { code } } };
  }
}

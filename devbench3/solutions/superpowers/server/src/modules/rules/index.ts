/** RULES.md: tags, rules (entity `rule`, transaction create transform, apply), regex. */
import type { App } from '../../app.js';
import { isDate } from '../../core/dates.js';
import { createInputTransforms, getDef, registerEntity, writeGuards, type ReadCtx, type WriteCtx } from '../../core/registry.js';
import { bindCrud, txnVisibilitySql } from '../../core/rest.js';
import { listVisible, toRest, updateEntity } from '../../core/store.js';
import { deepEqual, requireObj } from '../../core/validate.js';
import { ApiError, validation } from '../../errors.js';
import type { Ctx } from '../../http/context.js';
import type { Router } from '../../http/router.js';
import type { ServerModule } from '../index.js';
import { applyRules, enabledRules, type TxnState } from './engine.js';
import { memberSeesAccount, ruleDef, rulesReferencing, type Rule } from './rule.js';

const H = '/api/households/:hid';
/** Paths whose transaction creation always gets rules (no explicit splits+payee exception). */
const ALWAYS_SOURCES = new Set(['import', 'recurring', 'scheduler', 'bank']);

function hasExplicitSplitsAndPayee(d: Record<string, any>): boolean {
  return Array.isArray(d.splits) && d.splits.length > 0 && typeof d.payee === 'string';
}

/** createInputTransforms hook: rules on transaction create (RULES §2 "Когда применяются"). */
export function rulesCreateTransform(c: WriteCtx, type: string, d: any): any | null {
  if (type !== 'transaction') return null;
  if (!ALWAYS_SOURCES.has(String(c.source)) && hasExplicitSplitsAndPayee(d)) return null;
  const rules = enabledRules(c);
  if (rules.length === 0) return null;
  const state: TxnState = {
    ...d,
    payee: d.payee ?? '',
    note: d.note ?? '',
    splits: d.splits ?? [],
    tags: d.tags ?? [],
  };
  const out = applyRules(c, rules, state);
  return out === state ? null : out;
}

const EDITABLE = ['splits', 'payee', 'note', 'tags'] as const;

/** Patch of rule-changed fields for an existing transaction, or null if nothing would change / result invalid. */
export function rulesPatchFor(c: WriteCtx, rules: Rule[], txn: any): Record<string, unknown> | null {
  const after = applyRules(c, rules, { ...txn });
  const patch: Record<string, unknown> = {};
  for (const f of EDITABLE) if (!deepEqual(after[f], txn[f])) patch[f] = after[f];
  if (Object.keys(patch).length === 0) return null;
  try {
    const norm = getDef('transaction')!.normalizeUpdate(c, txn, patch);
    const cmp = { ...txn, ...norm };
    if (deepEqual(cmp, txn)) return null;
  } catch (e) {
    if (e instanceof ApiError) return null;
    throw e;
  }
  return patch;
}

function allAccountsVisible(c: ReadCtx, t: any): boolean {
  return memberSeesAccount(c, t.accountId) && (t.toAccountId == null || memberSeesAccount(c, t.toAccountId));
}

function applyRoute(ctx: Ctx): unknown {
  const b = requireObj(ctx.body);
  // a real (non-dry) apply is a write: the role check precedes validation (SPEC §4 FORBIDDEN)
  if (b.dryRun === false) ctx.requireRole('editor');
  if (!isDate(b.from) || !isDate(b.to)) throw validation('from and to must be YYYY-MM-DD');
  if (b.from > b.to) throw validation('from must be <= to');
  const dryRun = b.dryRun === undefined ? true : b.dryRun;
  if (typeof dryRun !== 'boolean') throw validation('dryRun must be a boolean');
  if (!dryRun) ctx.requireRole('editor');
  const run = (c: WriteCtx): Array<{ transactionId: string; before: any; after: any }> => {
    const vis = txnVisibilitySql(c);
    const rows = c.db
      .prepare(
        `SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND k_date >= ? AND k_date <= ?${vis.sql} ORDER BY k_date DESC, ord DESC`,
      )
      .all(c.hid, b.from, b.to, ...vis.args) as Array<{ data: string }>;
    const rules = enabledRules(c);
    const out: Array<{ transactionId: string; before: any; after: any }> = [];
    if (rules.length === 0) return out;
    for (const r of rows) {
      const t = JSON.parse(r.data);
      if (!allAccountsVisible(c, t)) continue;
      const patch = rulesPatchFor(c, rules, t);
      if (!patch) continue;
      let after: any;
      if (dryRun) after = { ...t, ...getDef('transaction')!.normalizeUpdate(c, t, patch), id: t.id, version: t.version + 1 };
      else after = updateEntity(c, 'transaction', t.id, patch).obj;
      out.push({ transactionId: t.id, before: toRest(c, 'transaction', t), after: toRest(c, 'transaction', after) });
    }
    return out;
  };
  if (dryRun) {
    // pure computation; still use a write ctx shape (no writes happen)
    const rc = ctx.rc();
    const c: WriteCtx = { ...rc, actor: rc.userId ?? 'system', source: 'rules' };
    return { matched: run(c) };
  }
  return { matched: ctx.write(run, 'rules') };
}

function tagsRoute(ctx: Ctx): unknown {
  const c = ctx.rc();
  const vis = txnVisibilitySql(c);
  const rows = c.db
    .prepare(
      `SELECT j.value AS tag, count(*) AS n FROM (SELECT data FROM ent WHERE hid = ? AND type = 'transaction' AND deleted = 0 AND instr(data, '"tags":[]') = 0${vis.sql}) e, json_each(e.data, '$.tags') j GROUP BY j.value`,
    )
    .all(c.hid, ...vis.args) as Array<{ tag: string; n: number }>;
  return rows
    .map((r) => ({ tag: r.tag, count: r.n }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
}

export const rulesModule: ServerModule = {
  name: 'rules',
  init() {
    registerEntity(ruleDef);
    createInputTransforms.push(rulesCreateTransform);
    writeGuards.push((c, type, before, after) => {
      if (after !== null || before === null) return;
      if ((type === 'category' || type === 'account') && rulesReferencing(c, type, before.id))
        throw new ApiError('IN_USE', `${type} is referenced by a rule`);
    });
  },
  register(r: Router, _app: App) {
    r.get(`${H}/rules`, (ctx: Ctx) => {
      const c = ctx.rc();
      const list = listVisible(c, 'rule') as Rule[];
      return list
        .map((x, i) => ({ x, i }))
        .sort((a, b) => a.x.priority - b.x.priority || a.i - b.i)
        .map(({ x }) => toRest(c, 'rule', x));
    });
    r.post(`${H}/rules/apply`, applyRoute);
    bindCrud(r, { type: 'rule', path: `${H}/rules`, list: false });
    r.get(`${H}/tags`, tagsRoute);
  },
};

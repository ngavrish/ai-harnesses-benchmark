---
title: 'S5 Household data lifecycle (SHARED, ACCOUNT, PERIODS, ACCESS)'
type: feature
ticket: 'S5'
created: '2026-12-03'
status: built
baseline_revision: '7e1f628e1addc3ca2e8ac0c029d43a0a20e90879'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md'
  - '{project-root}/docs/SHARED.md'
  - '{project-root}/docs/ACCOUNT.md'
  - '{project-root}/docs/PERIODS.md'
  - '{project-root}/docs/ACCESS.md'
warnings: [multiple-goals]
deferred: []
---

<intent-contract>

## Intent

**Problem:** The server core lacks settlements/settle, account lifecycle (ownership transfer, leave, export, user deletion, backup/restore), period/reconcile endpoints and member access configuration required by SHARED/ACCOUNT/PERIODS/ACCESS.md.

**Approach:** Four feature modules under `server/src/modules/` (shared, account-lifecycle, periods, access) following architecture §5, plus `remapIds` on core entity defs, a `rates` backup part, and Vitest suites per module.

## Boundaries & Constraints

**Always:** all entity writes through `writeEnt`; synchronous handlers for DB-only routes; external HTTP (PayBill) only in `{async:true}` routes outside transactions; `now()/today(ctx)` for time; error codes from `src/lib/errors.ts`.

**Never:** edit other agents' modules (billing, assistant, rules, entities, documents, accounting...); hard-import modules that may not exist (use optional dynamic import); commit.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| settle | shared expenses + payments, multi-currency | balances in join order, deterministic transfers zeroing nets | RATE_MISSING if no rate |
| settlement sync update | sync op update on settlement | rejected VALIDATION | — |
| settlement in closed period | create/delete with date ≤ closedThrough | 409 PERIOD_CLOSED | — |
| PUT period | month ≥ current month / pending tx in range | VALIDATION / 409 PENDING_TRANSACTIONS | nothing changes, no seq |
| reconcile | balance mismatch | 422 RECONCILE_MISMATCH with expected, difference | — |
| reconcile ok | matching balance | reconciledThrough set, version+1, tx edits → RECONCILED | — |
| access PUT | non-owner / owner target / unknown acc / dup | 403 / VALIDATION / VALIDATION / VALIDATION; unknown member 404 | — |
| access change | restricted member pulls with old since | 410 RESYNC_REQUIRED; record in changes w/o audit | — |
| transfer-ownership | to member | old owner editor, both "all"; non-member 404 | — |
| leave | owner | 409 OWNER_MUST_TRANSFER | — |
| DELETE /api/me | wrong pw / owner w/ others / ok | 401 / 409 with households / 204, token 401, email reusable | — |
| backup→restore→backup | any household | equal up to ids; closedThrough null; reconciledThrough kept | broken refs → VALIDATION, nothing created |

</intent-contract>

## Code Map

- `server/src/store.ts` -- EntityDef (`remapIds`, `backup`), `writeEnt`, `allEntityDefs`.
- `server/src/crud.ts` -- createEnt/getVisible/listVisible/present.
- `server/src/routes/households.ts` -- `removeMember`, `setMemberRole`, `memberView`, `createHousehold`, `householdView`.
- `server/src/routes/sync.ts` -- `changesSince` 410 check on `ent` rows type `access`.
- `server/src/routes/rest.ts` -- `restEntity`.
- `server/src/entities/*.ts` -- add `remapIds`.
- `server/src/hooks.ts` -- `addBackupPart/getBackupParts`.
- `server/src/live.ts` -- `closeUserConnections`.
- `server/src/reports.ts` -- `rateTable` for base-currency conversion.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/modules/shared.ts` -- settlement entity + settle routes.
- [x] `server/src/modules/periods.ts` -- PUT period, reconcile POST/DELETE.
- [x] `server/src/modules/access.ts` -- PUT member access + access change record.
- [x] `server/src/modules/account-lifecycle.ts` -- transfer-ownership, leave, export, DELETE /api/me, backup/restore, rates backup part.
- [x] `server/src/entities/{account,transaction,budget,recurring}.ts` -- remapIds.
- [x] `server/src/modules.ts` -- register modules.
- [x] `server/test/{shared,account,periods,access}.test.ts` -- matrix coverage.

**Acceptance Criteria:**
- Given the matrix scenarios, when exercised over HTTP, then responses match the docs.

## Implementation Notes

- Implemented in the main session (orchestrator instruction; no implementer subagent). Version-control sanity check skipped: other agents edit the tree concurrently by design; no commit (orchestrator commits).
- Core edits: `remapIds` on account/transaction/budget/recurring; `account.writable` (restricted members could not create/patch accounts: normalized data has no id); `routes/sync.ts` resync check for every member + access data without id/version; `vitest.config.ts` alias `node:sqlite` -> `test/sqlite-shim.ts` (vite-node could not load the prefix-only builtin, no test could run).
- billing.ts/assistant.ts existed by implementation time -> static imports of `cancelSubscriptionNow`, `deleteUserConversations`, `exportConversations` (deviation from the plan's optional-import rule, which assumed they might be absent).
- Backup extra parts: `rates`, `recurringDone` (processed recurring occurrences, so restore never regenerates skipped/deleted occurrences).

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 8 findings — high 0, medium 3, low 2, false 0, maybe-false 0 (3 rejected by design)
- findings:
  - `[low]` `[reject]` static import of billing/assistant violates plan Never — both modules exist and are registered in modules.ts; plan rule predates them.
  - `[medium]` `[patch]` restore loses processed recurring occurrences — added `recurringDone` backup part; test deletes a generated tx and checks restored run creates nothing.
  - `[medium]` `[patch]` malformed nested backup data -> 500 — non-VALIDATION errors during restore mapped to VALIDATION; tests for `splits: 'x'`, `[null]`.
  - `[medium]` `[defer]` settle nets of departed users not netted — spec lists balances for current members only; transfers among members; ambiguity left.
  - `[low]` `[patch]` unchanged access PUT forces resync — record only written when the stored list changes; test added.
  - `[low]` `[reject]` 404 vs VALIDATION order in access PUT — SPEC §4: format validation precedes existence checks.
  - `[low]` `[reject]` account.writable outside plan — required fix, now recorded in Implementation Notes.
  - `[low]` `[reject]` auto-added account produces no access record — emitting one would force the creating member into 410 resync for their own account; the account itself syncs normally.

## Design Notes

- Backup omits `version` and computed fields; restore = normalize + copy server fields + refs (NOT_FOUND→VALIDATION), no guards/conflicts (no plan limits, reconciled data allowed). Budget ids re-derived `${month}:${newCategoryId}`. Dangling `recurringId` mapped to fresh ids; `rec_done` rebuilt from restored transactions.
- Settle: shares converted individually, rounding remainder to largest converted share; transfers over members only.

## Verification

**Commands:**
- `cd server && npx vitest run test/shared.test.ts test/account.test.ts test/periods.test.ts test/access.test.ts` -- expected: all pass
- `cd server && npx tsc --noEmit` -- expected: no errors in owned files
- `cd server && npx eslint src/modules/shared.ts src/modules/periods.ts src/modules/access.ts src/modules/account-lifecycle.ts test/shared.test.ts test/account.test.ts test/periods.test.ts test/access.test.ts` -- expected: clean

## Auto Run Result

Status: built

- Summary: settlements + settle (SHARED), period close + reconcile (PERIODS), member access lists with access change records (ACCESS + DOCUMENTS §4 entities), ownership transfer/leave/export/user deletion/backup/restore (ACCOUNT).
- Files: server/src/modules/{shared,periods,access,account-lifecycle}.ts; server/test/{shared,account,periods,access}.test.ts; server/test/sqlite-shim.ts; core edits listed in Implementation Notes.
- Review: 3 patches (2 medium, 1 low), 1 deferred (settle with departed users), 4 rejected (reasons in triage log).
- Follow-up review recommended: false (no high patched; 2 medium patches are covered by new tests). Patched counts: medium 2, low 1.
- Verification: `npx vitest run test/shared.test.ts test/account.test.ts test/periods.test.ts test/access.test.ts` 30/30 pass; tsc clean for owned files; eslint clean.
- Residual risks: settle when ex-members hold balances; entity defs of other modules must provide `remapIds` for restore.

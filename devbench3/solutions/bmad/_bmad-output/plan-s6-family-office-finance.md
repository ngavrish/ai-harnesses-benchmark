---
title: 'S6 Family office finance (invest, loans, entities, assets, performance, forecast)'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: 7e1f628e1addc3ca2e8ac0c029d43a0a20e90879
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context: ['{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md', '{project-root}/docs/INVEST.md', '{project-root}/docs/LOANS.md', '{project-root}/docs/ENTITIES.md', '{project-root}/docs/ASSETS.md', '{project-root}/docs/PERFORMANCE.md', '{project-root}/docs/FORECAST.md']
warnings: ['multiple-goals', 'oversized']
deferred:
  - summary: >-
      Entity networth holdings list descendants a member restricted by entity access cannot see in GET H/structure.
    evidence: |-
      ENTITIES.md §3 ("sees only them") conflicts with DOCUMENTS.md §4 ("entities, ownerships, assets unchanged"); root entity is 404-gated, descendants are not filtered.
    location: >-
      server/src/modules/fo-entities.ts networth()
    severity: low
---

<intent-contract>

## Intent

**Problem:** The server lacks the Family Office finance features (story S6): trades/prices/holdings, loans with exact schedules, legal entities + ownership graph with look-through net worth, assets/valuations/private-fund flows, account performance (TWR/IRR) and balance forecast.

**Approach:** Six feature modules under `server/src/modules/` built on the generic entity registry (`defineEntity` + `restEntity`) and the cross-module hooks of `src/hooks.ts`, with exact `Frac` arithmetic; each registered via one line in `src/modules.ts`.

## Boundaries & Constraints

**Always:** all entity writes through crud/writeEnt; exact rational math with the rounding mode each spec names; `today(ctx)` for defaults; ACCESS.md visibility (trade visible iff account visible; entAccess restricts structure/networth); PERIODS.md guards; `remapIds` on every entity def; `prices` registered via `addBackupPart`.

**Never:** edit other agents' modules; keep authoritative state in memory; write the generic backup engine (another agent); implement payables `bill` entity (read generically via `listEnt(hid,'bill')`); S7 features (PAYABLES/CALENDAR/DOCUMENTS/TAX/ACCOUNTING).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| trade on free plan | POST H/trades | 402 | PLAN_REQUIRED |
| sell more than held / delete earlier buy | create/delete trade | nothing changes | 409 INSUFFICIENT_QUANTITY |
| patch trade | PATCH/sync update | rejected | 400 VALIDATION |
| delete account with trades | DELETE account | 409 | IN_USE |
| networth with unpriced position | GET reports/networth | 422 with earliest date then symbol | PRICE_MISSING |
| loan schedule | rate changes + extras | exact rows, half-up | — |
| ownership >100% / cycle | create/update/sync/undo | 409 (cycle wins) | OWNERSHIP_EXCEEDS / OWNERSHIP_CYCLE |
| duplicate valuation date | POST valuation | 409 | DUPLICATE |
| fund metrics | GET assets/{id}/fund | dpi/rvpi/tvpi 4dp half-up, irr bisection | VALIDATION for non-fund |
| performance month | flows + values | R exact, 6dp, null when denom ≤ 0 | VALIDATION range |
| forecast | tx, trades, recurring, loans, bills | ordered events per day, min/firstNegative | VALIDATION range > 366 days |

</intent-contract>

## Code Map

- `server/src/store.ts` -- `defineEntity` hooks (normalize/refs/guard/conflicts/canDelete/index/remapIds/sort/noUpdate/immutable)
- `server/src/crud.ts`, `server/src/routes/rest.ts` -- generic CRUD + `restEntity(type, plural, {listFn})`
- `server/src/hooks.ts` -- addInUse, addBalanceContribution, addAccountValue, addNetworthContribution, addBackupPart
- `server/src/entities/account.ts` -- `accountBalance`, `requireAccount`, `nameKey`; account already has `entityId`
- `server/src/entities/recurring.ts` -- `occurrences`, `isOccurrenceDone`; `entities/transaction.ts` `isReconciledTx`
- `server/src/reports.ts` -- networth calls `accountExtraValue` per account × month then rates, then `networthExtras`
- `server/src/lib/frac.ts`, `lib/money.ts` -- Frac, RateTable, MissingRate, convertMicro
- `server/src/routes/sync.ts` -- snapshot already includes trade balance effects; undo uses normalize/refs/guard/conflicts

## Tasks & Acceptance

**Execution:**
- [x] `server/src/modules/invest.ts` -- trade entity + `trade_idx` index table, prices table/REST/backup part, holdings FIFO, balance/value/IN_USE hooks
- [x] `server/src/modules/loans.ts` -- loan entity, exact schedule, `loanBalanceAt`
- [x] `server/src/modules/assets.ts` -- asset/valuation/fundflow entities, value/fund endpoints, shared `irr`, networth contribution
- [x] `server/src/modules/fo-entities.ts` -- entity/ownership entities with invariants, structure + look-through networth
- [x] `server/src/modules/performance.ts`, `server/src/modules/forecast.ts` -- endpoints
- [x] `server/src/modules.ts` -- register the six modules
- [x] `server/src/reports.ts` -- minimal edit: collect PRICE_MISSING across accounts, throw earliest date then symbol
- [x] `server/test/{invest,loans,entities,assets,performance,forecast}.test.ts` -- hand-computed exact expectations covering the matrix

**Acceptance Criteria:**
- Given the docs examples above, when each endpoint is called over HTTP, then responses match the spec formats and the hand-computed numbers in the tests.
- Given any sync/undo path, when ownership/trade invariants would break, then the same error codes as REST are returned and state is unchanged.

## Implementation Notes

- Implemented in the main session (the host forbids re-delegating the whole assignment to a single subagent); review still uses a context-free subagent.
- Files: `server/src/modules/{invest,loans,fo-entities,assets,performance,forecast}.ts`, tests `server/test/{invest,loans,entities,assets,performance,forecast}.test.ts` (27 tests), one-line registrations in `server/src/modules.ts`.
- Core edit (additive): `server/src/reports.ts` networth collects PRICE_MISSING across all accounts × months and throws the earliest date then symbol (previously the first account iterated won).
- No new error codes were needed (all already in `src/lib/errors.ts`).
- `entity`/`ownership` are `undoable` (ENTITIES.md requires invariants on undo); trade/loan/asset entities are not.
- IN_USE extras: accounts referenced by loans (`accountId`), assets by loans (`assetId`), entities by loans/assets.
- Restricted entity access (`ctx.entAccess`) filters `GET H/structure` and 404s `GET H/entities/{id}/networth`; DOCUMENTS.md says entity CRUD lists are unaffected.
- Expected numbers computed with an independent Python `fractions` oracle and spot-checked by hand.

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 5 findings — high 1, medium 2, low 0, false 1, maybe-false 1
- findings:
  - `[high]` `[patch]` Ownership invariants skipped on backup restore (restore calls normalize/refs only); cyclic graph would recurse forever in networth — moved the invariant check into `ownershipDef.refs` (runs on REST, sync, undo, restore) and made the look-through walk skip entities already on the current path.
  - `[medium]` `[patch]` Networth RATE_MISSING from assets could lose to a later account date — `reports.ts` now merges a RATE_MISSING thrown by `networthExtras` into the account `MissingRate` before throwing; test added in `assets.test.ts`.
  - `[maybe-false]` `[defer]` Entity networth exposes descendant entities to entity-restricted members — docs conflict (ENTITIES §3 vs DOCUMENTS §4); deferred, would be low.
  - `[medium]` `[patch]` Entity direct value included accounts invisible to an account-restricted member — `directValues` now filters accounts by `accountVisible`.
  - `[false]` `[reject]` modules.ts wires 17 unrelated modules — those lines were added concurrently by other agents; this change only added the six S6 imports/entries.

## Design Notes

- PLAN_REQUIRED checked in `prepareCreate` (before validation). INSUFFICIENT_QUANTITY in `conflicts` (create) and `canDelete` (delete); new trade sorts last within its date.
- Ownership invariants in `conflicts`: evaluate every distinct `from` date over active edges; any cycle → OWNERSHIP_CYCLE, else any sum > 100 → OWNERSHIP_EXCEEDS. Deletes cannot violate.
- Entity look-through uses hooks `accountBalance` + `accountExtraValue` per account (integers) × exact rate; all PRICE_MISSING collected before RATE_MISSING.
- IRR: double bisection on [-0.99, 10], 200 iterations, f decreasing; shared by assets and performance.

## Verification

**Commands:**
- `cd server && npx vitest run test/invest.test.ts test/loans.test.ts test/entities.test.ts test/assets.test.ts test/performance.test.ts test/forecast.test.ts` -- expected: all pass
- `cd server && npx tsc --noEmit` -- expected: no errors in owned files
- `cd server && npx eslint src/modules/{invest,loans,fo-entities,assets,performance,forecast}.ts test/{invest,loans,entities,assets,performance,forecast}.test.ts` -- expected: clean

## Auto Run Result

Status: built

- Summary: implemented INVEST, LOANS, ENTITIES, ASSETS, PERFORMANCE and FORECAST as six server modules on the generic entity registry + hooks, with exact Frac arithmetic.
- Files: `server/src/modules/invest.ts` (trade entity, prices, FIFO holdings, balance/value/IN_USE hooks, prices backup part); `loans.ts` (loan entity, exact schedule, balance at date); `fo-entities.ts` (entity/ownership, invariants, structure, look-through networth); `assets.ts` (asset/valuation/fundflow, value/fund endpoints, IRR, networth contribution); `performance.ts`; `forecast.ts`; `server/src/modules.ts` (6 registrations); `server/src/reports.ts` (PRICE_MISSING / RATE_MISSING earliest ordering); six test files (29 tests, incl. a backup/restore round trip).
- Review: 3 patches applied (1 high, 2 medium), 1 deferred (docs conflict on entity restriction), 1 rejected (modules.ts lines belong to other agents).
- Follow-up review recommended: true — the ownership invariant now runs from `refs`; a restore of an invalid ownership graph (rejected as VALIDATION by the engine) is not covered by a test.
- Verification: the six S6 test files + core/account/access/periods/documents/payables tests pass; full suite earlier 23 files / 206 tests passed; `tsc --noEmit` clean for owned files; eslint clean.
- Not committed (orchestrator commits).
- Residual risks: bills are read generically from `bill` entities (payables module); restore does not re-run trade chronology checks (backup data is assumed consistent).

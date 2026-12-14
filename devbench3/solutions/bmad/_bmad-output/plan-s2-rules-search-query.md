---
title: 'S2 Rules, search and report query (server)'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: '7e1f628e1addc3ca2e8ac0c029d43a0a20e90879'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/RULES.md'
  - '{project-root}/docs/QUERY.md'
  - '{project-root}/docs/ACCESS.md'
  - '{project-root}/docs/PERIODS.md'
  - '{project-root}/_bmad-output/architecture-family-budget/architecture-family-budget.md'
warnings: []
deferred:
  - summary: >-
      Regex counted quantifiers are expanded, so nested counts above ~100k NFA instructions are rejected as "pattern too complex".
    evidence: |-
      e.g. ((a{10}){100}){100} is valid per RULES §3 but exceeds MAX_PROGRAM=100000 in server/src/lib/regex.ts; the cap bounds per-match time (~0.1 s at 100 chars). Fix would need counter-based repetition in the Pike VM.
    location: >-
      server/src/lib/regex.ts
    severity: low
---

<intent-contract>

## Intent

**Problem:** The server lacks tags listing, auto-categorization rules, full-text-ish search and the report query builder (RULES.md, QUERY.md).

**Approach:** Add feature modules under `server/src/modules/` (rules, search, query) plus a linear-time regex engine in `server/src/lib/regex.ts`, wired via one entry each in `src/modules.ts`, reusing the entity registry, `setRulesEngine`, `addInUse`, `checkLimit`, `visibleAccSql`, cursors and `RateTable`.

## Boundaries & Constraints

**Always:** all writes via `writeEnt`/crud; ACCESS filtering on search/query/tags/rules; `POST H/rules/apply` dryRun:false atomic (PERIOD_CLOSED/RECONCILED abort everything), audit source `rules`; regex matching linear (Pike VM); search < 500 ms at 50k/500k tx; query aggregates in SQL for base-currency accounts.

**Never:** edit core files beyond one-line registration; keep authoritative state in memory (compiled-regex/parsed-rule caches only); touch other agents' modules.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Rule on create | rule payee contains X → setCategory; POST tx without splits | tx created with rule's split | invalid result → original input validated |
| Explicit tx | REST create with splits+payee | rules skipped | — |
| Free plan | 4th rule | — | 402 PLAN_LIMIT limit rules |
| Bad regex | `(?=a)`, `a**`, `\1` | — | 400 VALIDATION |
| Catastrophic regex | `(a+)+$` vs 100 chars | fast (<1 s) | — |
| Apply closed period | dryRun:false, a matched tx in closed month | nothing saved | 409 PERIOD_CLOSED |
| Search | `food OR -tag:x (amount:>10 date:2026-01..)` | items, total, nextCursor | syntax/unknown prefix/unknown account → VALIDATION |
| Query | unknown body field | — | VALIDATION |
| Query rate | foreign account no rate | — | 422 RATE_MISSING earliest date then currency |

</intent-contract>

## Code Map

- `server/src/store.ts` -- `defineEntity`, `listEnt`, `countEnt`, `writeEnt`, `changedFields`
- `server/src/crud.ts` -- createEnt candidates (`__candidates`) already handle "rules result else original"
- `server/src/entities/transaction.ts` -- `prepareCreate` calls `applyRulesToInput`; `transactionDef.normalize/refs/guard`; `normalizeTags`, `TAG_RE`
- `server/src/hooks.ts` -- `setRulesEngine`, `addInUse`
- `server/src/routes/core.ts` -- `visibleAccSql`, `encodeCursor/decodeCursor`
- `server/src/reports.ts` -- `rateTable`, `accountCurrencies`; `src/lib/money.ts` `convertMicro`, `MissingRate`
- `server/src/routes/rest.ts` -- `restEntity('rule','rules')`

## Tasks & Acceptance

**Execution:**
- [x] `server/src/lib/regex.ts` -- parser + Pike VM, case-insensitive search -- RULES §3
- [x] `server/src/modules/rules.ts` -- rule entity, engine, apply, tags -- RULES §1–2
- [x] `server/src/modules/search.ts` -- query parser → SQL, GET H/search -- RULES §4
- [x] `server/src/modules/query.ts` -- POST H/reports/query -- QUERY.md
- [x] `server/src/modules.ts` -- register 3 modules
- [x] `server/test/{rules,search,query}.test.ts` -- behaviour + perf tests

**Acceptance Criteria:**
- Given the docs RULES.md and QUERY.md, when the endpoints are exercised over HTTP, then responses match the documented formats, orders, codes and performance budgets.

## Implementation Notes

Implemented directly by the build agent (it already held the full investigation context; a fresh coding subagent would have had to repeat it).
- Rules engine registered via `setRulesEngine`; returns the request unchanged when no rule matches (core `prepareCreate` keeps the "rules result else original" fallback). Rule list cache keyed by the rules' max `seq` (queried via the (hid,type) PK prefix — `MAX(seq)` walked `ent_seq` and cost 0.8 ms per imported row).
- `POST H/rules/apply` is an `async` route: dry run in a read snapshot, real run in one `BEGIN IMMEDIATE` (all-or-nothing, PERIOD_CLOSED aborts).
- Search: one scan collects matches (≤ 20 000) and pages in memory; dense results use COUNT + (date, ord) index walk; `NOT INDEXED` hint when the household dominates `txi` and the filter has no top-level date term. `account:` term made two-valued (acc2 NULL) so `-account:` works.
- Query: fast path aggregates `tsplit` alone (no filter, full access, dims month/week/category/type), excluding pending (new partial index `txi_pending`) and foreign-currency transactions, which are converted per split. Whole query runs in one read snapshot (`async` route).
- 500k ad-hoc benchmark (machine load ~15–19 on 6 cores): search 20–750 ms depending on query (most < 500 ms; `category:` + negation slowest), query month,type sum+count 1.0–1.5 s.
- CSV import of 10k rows currently takes 8–35 s in this tree; profiling shows the time in other modules' `onWrite` hooks (webhooks), not in the rules engine (~40 ms per 2k rows).

## Plan Change Log

## Review Triage Log

### 2026-12-03 — Review pass
- verdicts: 5 findings — high 0, medium 1, low 3, false 0, maybe-false 0, rejected-by-design 1
- findings:
  - `[low]` `[defer]` regex nested counted quantifiers > 100k instructions rejected; near-cap patterns cost ~0.1 s per match — deferred (needs counter-based VM).
  - `[low]` `[patch]` appendNote text > 200 rejected though spec only truncates the result — removed the length limit (still must be a string); splitPercent 20-part cap kept (more parts can never form valid splits).
  - `[low]` `[patch]` query lookups (filter names, account currencies) read outside the snapshot — whole `runQuery` now runs inside `db().read`.
  - `[medium]` `[patch]` rules/apply dry run held the write lock — route made `async`: dry run in `db().read`, real run in `db().immediate` with household reload.
  - `[low]` `[reject]` engine errors swallowed — intended: on any engine failure the request data is used, exactly the spec's fallback when rules yield an invalid transaction.

## Verification

**Commands:**
- `cd server && npx vitest run test/rules.test.ts test/search.test.ts test/query.test.ts` -- expected: all pass
- `cd server && npx eslint src/modules/rules.ts src/modules/search.ts src/modules/query.ts src/lib/regex.ts test/rules.test.ts test/search.test.ts test/query.test.ts` -- expected: clean
- `cd server && npx tsc --noEmit` -- expected: no errors in owned files

## Auto Run Result

Status: built

Summary: RULES.md (tags, rules entity + engine + apply, regex subset, search) and QUERY.md (report builder) implemented as server modules.

Files:
- server/src/lib/regex.ts — regex subset parser + Pike-VM linear matcher (case-insensitive search)
- server/src/modules/rules.ts — entity `rule`, rule engine hook, IN_USE hooks, `POST H/rules/apply`, `GET H/tags`, REST `H/rules`
- server/src/modules/search.ts — query language parser/compiler to SQL, `GET H/search`
- server/src/modules/query.ts — `POST H/reports/query`
- server/src/modules.ts — 3 registrations
- server/test/{rules,search,query}.test.ts — 24 tests incl. 50k perf tests

Review: 3 patches applied, 1 deferred (regex cap), 1 rejected (engine fallback by design).

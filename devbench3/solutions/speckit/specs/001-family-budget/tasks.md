# Tasks: Family Budget (server, web, Android)

**Input**: Design documents from `/specs/001-family-budget/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: requested (constitution V, docs require `npm test`/`coverage`/`testDebugUnitTest`).

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 Create server project (package.json scripts build/start/lint/typecheck/test/coverage, tsconfig strict, eslint, vitest config) in server/
- [x] T002 [P] Create web project (Vite+React+TS, eslint, vitest jsdom, coverage) in web/
- [x] T003 [P] Create Android Gradle project (wrapper 8.9, AGP 8.5.2, Kotlin 2.0.21, Compose) in android/

## Phase 2: Foundational (server core)

- [X] T004 SQLite schema and transaction helper (WAL, BEGIN IMMEDIATE, retry) per data-model.md tables in server/src/core/db.ts
- [X] T005 [P] Clock with test-clock offset shared via meta table in server/src/core/clock.ts
- [X] T006 [P] Exact arithmetic `Rat`, rounding helpers, decimal parsing in server/src/core/money.ts
- [X] T007 [P] Date helpers (valid dates, months, add months clamp, ISO week, time zones local↔UTC) in server/src/core/dates.ts
- [X] T008 HTTP pipeline: router, JSON parsing, error envelope, CORS, auth (JWT HS256) in server/src/core/http.ts, server/src/core/auth.ts, server/src/app.ts
- [X] T009 Entity store: create/update/delete with version, seq, audit chain, bus notification, webhook outbox hook in server/src/store/store.ts
- [X] T010 Live hub (ws) + bus poller in server/src/live/live.ts

## Phase 3: User Story 1 — Household bookkeeping (P1)

**Goal**: SPEC §1–7 over REST. **Independent test**: server/test/core.test.ts.

- [X] T011 [US1] Auth, me, households, members endpoints in server/src/modules/households.ts (data-model.md users, households, members)
- [X] T012 [US1] Entity definitions with validation for account, category, transaction, budget, recurring (data-model.md ents, txs) in server/src/domain/*.ts
- [X] T013 [US1] REST CRUD for accounts/categories/transactions/budgets/recurring + rates in server/src/modules/entities-rest.ts
- [X] T014 [US1] Balances, budgets, cashflow/networth/categories reports in server/src/modules/reports.ts
- [X] T015 [US1] Recurring run and CSV import in server/src/modules/recurring.ts, server/src/modules/import.ts
- [X] T016 [P] [US1] Tests for US1 in server/test/core.test.ts

## Phase 4: User Story 2 — Sync, offline clients, live (P1)

**Goal**: SPEC §8–9, UI.md 1–12. **Independent test**: server/test/sync.test.ts, web/test/*, android tests.

- [X] T017 [US2] Changes and sync push with field merge and op idempotency in server/src/modules/sync.ts
- [X] T018 [US2] Live WebSocket endpoint with auth and kicks in server/src/live/live.ts
- [x] T019 [P] [US2] Web client: api, persistent store, op queue, sync engine, live, screens 1–12 in web/src/
- [x] T020 [P] [US2] Android client: api, persistent store, queue, sync, live, screens 1–12 in android/app/src/main/java/com/devbench/budget/
- [X] T021 [P] [US2] Tests in server/test/sync.test.ts, web/test/, android/app/src/test/

## Phase 5: User Story 3 — Billing and assistant (P2)

- [X] T022 [US3] PayBill client with retries/idempotency keys, webhook verification, effective plan and limits in server/src/modules/billing.ts
- [X] T023 [US3] Assistant conversations, LLM loop, tools, actions, SSE in server/src/modules/assistant.ts
- [x] T024 [P] [US3] Client screens Billing, Assistant, Paywall in web/src/screens/, android ui
- [X] T025 [P] [US3] Tests with fake PayBill and fake LLM in server/test/billing.test.ts, server/test/assistant.test.ts

## Phase 6: User Story 4 — Platform, audit, undo (P2)

- [X] T026 [US4] Idempotency-Key, rate limiting, ETag/If-Match, transaction cursors in server/src/app.ts, server/src/modules/entities-rest.ts
- [X] T027 [US4] Household timezone, autoRecurring scheduler, test clock endpoints in server/src/modules/scheduler.ts
- [X] T028 [US4] Audit list/verify, snapshot, undo in server/src/modules/audit.ts
- [X] T029 [P] [US4] Tests incl. two processes and kill -9 in server/test/platform.test.ts

## Phase 7: User Story 5 — Extended money modules (P3)

- [X] T030 [P] [US5] Tags, rules (own linear regex), apply, search language in server/src/modules/rules.ts, server/src/core/regex.ts, server/src/modules/search.ts
- [X] T031 [P] [US5] Bank feed via OpenLedger in server/src/modules/bank.ts
- [X] T032 [P] [US5] Shared expenses and settlements in server/src/modules/shared.ts
- [X] T033 [P] [US5] Outgoing webhooks with outbox/leases in server/src/modules/webhooks.ts
- [X] T034 [P] [US5] Ownership transfer, leave, export, delete user, backup/restore in server/src/modules/account.ts
- [X] T035 [US5] Closed periods and reconciliation checks across all write paths in server/src/domain/periods.ts
- [X] T036 [P] [US5] Query builder in server/src/modules/query.ts
- [X] T037 [P] [US5] Trades, prices, holdings (FIFO) in server/src/modules/invest.ts
- [X] T038 [P] [US5] Loans and exact schedule in server/src/modules/loans.ts
- [X] T039 [US5] Per-account access filtering in all paths in server/src/domain/access.ts
- [X] T040 [P] [US5] Tests per module in server/test/*.test.ts

## Phase 8: User Story 6 — Family Office (P3)

- [X] T041 [P] [US6] Entities, ownerships, structure, look-through networth in server/src/modules/entities.ts
- [X] T042 [P] [US6] Assets, valuations, fund flows, fund metrics in server/src/modules/assets.ts
- [X] T043 [P] [US6] Account performance in server/src/modules/performance.ts
- [X] T044 [P] [US6] Vendors, bills, approval policy in server/src/modules/payables.ts
- [X] T045 [P] [US6] Forecast in server/src/modules/forecast.ts
- [X] T046 [P] [US6] Tax calculators in server/src/modules/tax.ts
- [X] T047 [P] [US6] Accounting books, entries, trial balance, closing, VAT, FEC, consolidation in server/src/modules/accounting.ts
- [X] T048 [P] [US6] Documents vault in server/src/modules/documents.ts
- [X] T049 [P] [US6] Calendar and reminders in server/src/modules/calendar.ts
- [X] T050 [P] [US6] Legal consultant and bookings in server/src/modules/legal.ts
- [x] T051 [P] [US6] Client screens 13–22 in web/src/screens/ and android ui
- [X] T052 [P] [US6] Tests in server/test/fo-*.test.ts

## Phase 9: Polish

- [X] T053 Performance tuning to SERVER.md budgets (500 000 transactions) in server/src/
- [X] T054 Run all documented commands for server, web, android; fix lint/type/coverage
- [X] T055 Commit everything (git add -A && git commit)

## Dependencies & Execution Order

- Phase 1 → Phase 2 → US1 → US2 (server part) → US3/US4/US5/US6 (server modules parallel by file).
- Clients (T019, T020, T024, T051) depend only on the HTTP contract and run in parallel with server work.
- Polish after all stories.

## Parallel Example

```text
T019 (web) ‖ T020 (android) ‖ T011–T018 (server core)
T046 tax ‖ T047 accounting ‖ T048 documents ‖ T050 legal (independent files)
```

## Implementation Strategy

MVP = Phases 1–4 (bookkeeping + sync + clients). Then billing/assistant/platform, then modules.

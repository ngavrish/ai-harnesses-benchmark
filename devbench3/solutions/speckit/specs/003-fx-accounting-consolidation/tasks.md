# Tasks: Foreign-currency accounting, FX revaluation, presentation-currency consolidation

**Input**: Design documents from `specs/003-fx-accounting-consolidation/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

Tests are required by the constitution (Principle V) and the task statement (own tests must be updated).

## Phase 1: Setup

- [X] T001 Add `NOT_YEAR_END: 422` to `server/src/core/errors.ts`

## Phase 2: Foundational (blocking)

- [X] T002 Add fr built-ins `1515`, `476`, `477`, `666`, `6865`, `766` (data-model.md Built-in fr accounts) to `BUILTIN.fr` in `server/src/modules/accounting.ts`
- [X] T003 Add nullable column `currency` to `acc_chart` schema and `ChartAcc.currency` (data-model.md ChartAccount.currency) in `server/src/modules/accounting.ts`
- [X] T004 Extend `Line` with `currency`/`currencyAmount` (data-model.md EntryLine.currency, EntryLine.currencyAmount); default them in `insertEntry` and `rowToEntry`; output them in `entryJson` in `server/src/modules/accounting.ts`
- [X] T005 Add exported conversion helper `rateRatio(ctx, X, Y, D)` (research.md §1) returning `Rat` or throwing `RATE_MISSING` in `server/src/modules/accounting.ts`

## Phase 3: User Story 1 — Existing data survives the upgrade (P1)

**Independent test**: previous-format DATA_DIR → restart → identical reports, line fields present, second start no-op.

- [X] T006 [US1] Register migration `acc-line-currency` (ALTER column if missing, backfill line fields; data-model.md Migration) in `server/src/modules/accounting.ts`
- [X] T007 [US1] Backup/restore of chart `currency` and line `currency`/`currencyAmount` in `server/src/modules/accounting.ts`
- [X] T008 [P] [US1] Migration test (downgrade DB to previous format, compare before/after, restart idempotence) in `server/test/fo3-migration.test.ts`

## Phase 4: User Story 2 — Book operations in foreign currency (P1)

**Independent test**: currency sub-account, converted lines, reversal, currency balances, FEC devise.

- [X] T009 [US2] `POST chart` with `currency` (data-model.md ChartAccount.currency; root check research.md §5); `GET chart` shows it in `server/src/modules/accounting.ts`
- [X] T010 [US2] Convert currency-sub-account lines in `POST entries` with the documented check order (research.md §4) in `server/src/modules/accounting.ts`
- [X] T011 [US2] `GET currency-balances` in `server/src/modules/accounting.ts`
- [X] T012 [US2] FEC `Montantdevise`/`Idevise` for foreign lines in `server/src/modules/accounting.ts`
- [X] T013 [P] [US2] Tests for chart currency, conversion, errors, reversal, balances, FEC, backup in `server/test/fo3-currency.test.ts`

## Phase 5: User Story 3 — FX revaluation (P1)

**Independent test**: ru and fr revaluation entries, errors, idempotent repeat.

- [X] T014 [US3] Create `server/src/modules/fo-fx.ts` with `POST fx-revaluation` (ru / fr per contracts/api.md, research.md §6) and import it in `server/src/modules/index.ts`
- [X] T015 [P] [US3] Tests (ru, fr with provision and extourne, NOT_YEAR_END, RATE_MISSING, ACCOUNT_NOT_LEAF, YEAR_CLOSED, viewer 403, repeat) in `server/test/fo3-revaluation.test.ts`

## Phase 6: User Story 4 — Presentation-currency consolidation (P2)

**Independent test**: same-currency result unchanged plus new fields; translation, minority, associates, RATE_MISSING.

- [X] T016 [US4] Rework consolidation (currency param, relaxed mismatch, translation, minority with S_e, associates, rate collection; research.md §7) in `server/src/modules/accounting.ts`
- [X] T017 [P] [US4] Tests in `server/test/fo3-consolidation.test.ts`

## Phase 7: Polish

- [X] T018 Update `server/ARCHITECTURE.md` and `README.md` with CHANGE2 notes
- [X] T019 Run build, lint, typecheck, test, coverage for server; web and Android test suites unchanged and passing

## Dependencies

T001–T005 → all stories. US1 (T006–T008) and US2 (T009–T013) independent after foundation; US3 depends on T009/T010
(currency sub-accounts and lines); US4 depends on T004/T005 only. Polish last.

## Parallel examples

- After foundation: T008, T013, T017 test files can be written in parallel.
- US3 and US4 implementation touch different files (fo-fx.ts vs accounting.ts consolidation).

## Implementation strategy

MVP = foundation + US1 (data safety) + US2; then US3, US4; finally polish and full command run.

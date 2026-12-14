# Tasks: Dividends through the ownership chain, depreciation, tax residence

**Input**: Design documents from `specs/002-dividends-depreciation-residence/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

Tests are required by the constitution (Principle V) and the user request ("обнови собственные тесты").

## Phase 1: Setup

- [X] T001 Add error codes `NO_OWNERS`, `INSUFFICIENT_PROFIT`, `RESIDENCE_REQUIRED`, `ACCOUNT_NOT_LEAF` (422) in server/src/core/errors.ts
- [X] T002 Add `registerMigration(name, fn)` to server/src/core/db.ts, run pending migrations inside the schema write transaction of `openDb`, record `migration:<name>` in `meta` (research.md §1)

## Phase 2: Foundational

- [X] T003 Add built-in accounts ru `02`, fr `2813`, `442`, `457`, `6811` to `BUILTIN` in server/src/modules/accounting.ts
- [X] T004 Export books/entries helpers (`readBooks`, `loadBooks`, `chartOf`, `leavesOf`, `insertEntry`, `entryJson`, `entriesOf`, `inAccount`, `text`, `closedYear`) from server/src/modules/accounting.ts
- [X] T005 Record old→new entry id map on the restore ctx in the `entries` backup part in server/src/modules/accounting.ts (research.md §9)

## Phase 3: User Story 4 + 1 — residence and migration (P1/P2)

**Goal**: `residence` field and lossless upgrade of a previous-version DATA_DIR.
**Independent Test**: server/test/fo2-migration.test.ts

- [X] T006 [US4] Add `residence` to entity fields and `normalize` (data-model.md `Entity.residence`; keeps `before.residence` when omitted) in server/src/modules/entities.ts
- [X] T007 [US1] Register migration `entity-residence` (sets `residence` from `acc_books.framework` on rows lacking it, in place, no version/seq/audit change) in server/src/modules/entities.ts
- [X] T008 [P] [US1] Migration test: build previous-version DB (entities without `residence`, books, entries, closed year), start server twice, compare entities/version/seq/changes/audit/trial balance/chart in server/test/fo2-migration.test.ts
- [X] T009 [P] [US4] Residence create/PATCH/sync/validation tests in server/test/fo2-migration.test.ts

## Phase 4: User Story 2 — dividends (P1)

**Goal**: POST/GET dividends per CHANGE.md §3.
**Independent Test**: server/test/fo2-dividends.test.ts

- [X] T010 [US2] Create server/src/modules/fo-dividends.ts with table `fo_dividends` (data-model.md `Dividend.*`), recipients/gross computation, check order, profit balance
- [X] T011 [US2] Implement RU withholding (NDFL progressive cumulative with `Rr`, 15 % non-resident, profit tax 0/13/15 with 366-day ≥ 50 % test) and FR withholding (pfnl/social/wht) in server/src/modules/fo-dividends.ts
- [X] T012 [US2] Build payer OD/BQ entries and recipient BQ entries, YEAR_CLOSED and ACCOUNT_NOT_LEAF checks, insert atomically, response JSON, GET list in server/src/modules/fo-dividends.ts
- [X] T013 [US2] Import the module after accounting in server/src/modules/index.ts
- [X] T014 [P] [US2] Tests: RU/FR tables, NDFL 13/15 thresholds, error order, entries, access (viewer/editor/restricted) in server/test/fo2-dividends.test.ts

## Phase 5: User Story 3 — fixed assets and depreciation (P2)

**Goal**: assets, schedule, depreciation posting per CHANGE.md §4.
**Independent Test**: server/test/fo2-depreciation.test.ts

- [X] T015 [US3] Tables `fo_assets`, `fo_asset_posted`; POST/GET fixed-assets with validation (data-model.md `Fixed asset.name`, `Fixed asset.account`, `Fixed asset.cost`, `Fixed asset.usefulLifeMonths`) in server/src/modules/fo-dividends.ts
- [X] T016 [US3] Schedule computation ru/fr and GET schedule in server/src/modules/fo-dividends.ts
- [X] T017 [US3] POST depreciation (ordering, zero periods, YEAR_CLOSED, ACCOUNT_NOT_LEAF, atomic) in server/src/modules/fo-dividends.ts
- [X] T018 [P] [US3] Tests for schedules, posting, repeat posting, errors, access in server/test/fo2-depreciation.test.ts

## Phase 6: Polish & Cross-Cutting

- [X] T019 Backup parts `fixedAssets` and `dividends` with restore (entry id remap) in server/src/modules/fo-dividends.ts; test in server/test/fo2-depreciation.test.ts
- [X] T020 Update server/ARCHITECTURE.md and README.md (migrations, new module)
- [X] T021 Run server build, lint, typecheck, test, coverage; run web and Android commands to confirm clients unaffected

## Dependencies

Setup → Foundational → (US4+US1) → US2 → US3 → Polish. US2 depends on T006 (residence). US3 independent of US2.

## Parallel Examples

- T008/T009, T014, T018 are test files independent of each other.

## Implementation Strategy

MVP = Phases 1–3 (safe upgrade). Then dividends, then depreciation, then backup and docs.

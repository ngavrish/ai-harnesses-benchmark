# Tasks: Lessee lease accounting (ФСБУ 25/2018)

**Input**: Design documents from `specs/004-lease-accounting/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md

Tests are required by the constitution (Principle V) and the task statement (own tests must be updated).

## Phase 1: Setup

- [X] T001 Add `LEASE_PERIODS: 409` to `server/src/core/errors.ts`
- [X] T002 Create module `server/src/modules/fo-leases.ts` with tables `fo_leases`/`fo_lease_posted` (data-model.md Lease, Posted item) and import it in `server/src/modules/index.ts`

## Phase 2: Foundational (blocking)

- [X] T003 Implement access helper (404 → fr UNSUPPORTED → 403 for writes) and lease loading in `server/src/modules/fo-leases.ts`
- [X] T004 Implement exact `pv(P, rate, m)` (research.md §1) and monthly rate parsing of data-model.md Lease.annualRate in `server/src/modules/fo-leases.ts`
- [X] T005 Implement effective schedule builder (research.md §3) with dates d_k, interest/payment/principal/closing and depreciation over rouCost / CA' (data-model.md Lease.modifications assetChange) in `server/src/modules/fo-leases.ts`

## Phase 3: User Story 1 — Existing data survives the upgrade (P1)

- [X] T006 [US1] Migration test: previous-format DATA_DIR (no lease tables) starts, data/reports unchanged, leases `[]`, restart no-op in `server/test/fo4-migration.test.ts`

## Phase 4: User Story 2 — Register a lease and see its schedule (P1)

- [X] T007 [US2] `POST/GET leases`, `GET leases/{lid}` with validation of data-model.md Lease.name, Lease.assetAccount, Lease.liabilityAccount, Lease.cashAccount, Lease.currency, Lease.startDate, Lease.termMonths, Lease.payment, Lease.annualRate in `server/src/modules/fo-leases.ts`
- [X] T008 [US2] `GET schedule` and `GET liability?date=` (RATE_MISSING for rouCost) in `server/src/modules/fo-leases.ts`
- [X] T009 [P] [US2] Tests for create/validation/schedule/liability/access/fr in `server/test/fo4-leases.test.ts`

## Phase 5: User Story 3 — Post lease entries (P1)

- [X] T010 [US3] `POST leases/post` (ordering, rate/leaf/closed-year checks, zero pairs, posted without entry; data-model.md Posted item) in `server/src/modules/fo-leases.ts`
- [X] T011 [P] [US3] Posting tests incl. foreign-currency lease and error order in `server/test/fo4-leases.test.ts`

## Phase 6: User Story 4 — Modify a lease (P2)

- [X] T012 [US4] `POST leases/{lid}/modify` (data-model.md Lease.modifications; check order VALIDATION → LEASE_PERIODS → RATE_MISSING → ACCOUNT_NOT_LEAF → YEAR_CLOSED) in `server/src/modules/fo-leases.ts`
- [X] T013 [P] [US4] Modification tests (Δ>0, Δ<0 with 91.01, Δ=0, errors) in `server/test/fo4-leases.test.ts`

## Phase 7: User Story 5 — Backup and restore (P2)

- [X] T014 [US5] Backup part `leases` and household deleter in `server/src/modules/fo-leases.ts`
- [X] T015 [P] [US5] Backup/restore round-trip test in `server/test/fo4-leases.test.ts`

## Phase 8: Polish

- [X] T016 Update `server/ARCHITECTURE.md` and `README.md` (CHANGE3, fo-leases, tests)
- [X] T017 Run build, lint, typecheck, test, coverage in `server/`; check previous-version DATA_DIR from git HEAD build

## Dependencies

T001–T005 → US2 → US3 → US4; US1 and US5 after T002. Tests within a story after its implementation task.

## Parallel examples

T009/T011/T013/T015 edit the same test file sequentially but in parallel with module work of later stories.

## Implementation strategy

MVP = US1 + US2 (safe upgrade + read-only schedule), then posting, modification, backup.

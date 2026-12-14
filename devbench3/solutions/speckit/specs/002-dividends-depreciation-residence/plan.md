# Implementation Plan: Dividends through the ownership chain, depreciation, tax residence

**Branch**: `002-dividends-depreciation-residence` | **Date**: 2026-12-04 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `specs/002-dividends-depreciation-residence/spec.md` (source: `docs/CHANGE.md`)

## Summary

Server-only change. Extend the `entity` synchronizable type with `residence`; add five built-in accounts to the
static charts; add a new module `server/src/modules/fo-dividends.ts` with dividends (withholding tables RU/FR,
payer + recipient entries) and fixed assets (schedule, depreciation posting), reusing the books/entries helpers
exported from `accounting.ts`; add a startup migration framework in `core/db.ts` and the `residence` migration;
extend backup/restore. Web and Android clients are untouched (additive fields only).

## Technical Context

**Language/Version**: TypeScript (strict) on Node 22
**Primary Dependencies**: `node:http`, `ws`, `node:sqlite` (existing)
**Storage**: SQLite in `DATA_DIR/budget.db`; new tables `fo_dividends`, `fo_assets`, `fo_asset_posted`
**Testing**: Vitest integration tests over HTTP (`server/test/*.test.ts`), plus a migration test that seeds a
previous-version database shape and restarts the server on it
**Target Platform**: Linux server
**Project Type**: web service + web/Android clients (clients unchanged)
**Performance Goals**: existing SERVER.md budgets; new endpoints operate on per-entity data (small)
**Constraints**: atomic requests, exact rational arithmetic (`Rat`), migration must not touch version/seq/audit
**Scale/Scope**: ~1 new module (~600 lines), small edits in entities/accounting/db/server, tests

## Constitution Check

| Principle | Status |
|---|---|
| I. Server is the source of truth — contracts from CHANGE.md matched exactly | PASS |
| II. Each mutating request = one write tx (route default `mode: 'tx'`); migration in one write tx at start | PASS |
| III. Exact arithmetic: `Rat` for gross, withholding, NDFL, schedule; rounding only at R / Rr points | PASS |
| IV. Offline-first clients unchanged; additive fields only | PASS |
| V. Tests: new Vitest suites for dividends, depreciation, residence, migration, backup; coverage ≥ 80 % | PASS |
| VI. Migration idempotent, no version/seq/audit changes; old behaviour unchanged | PASS |

Post-design re-check: PASS (no violations).

## Project Structure

### Documentation (this feature)

```text
specs/002-dividends-depreciation-residence/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/api.md
└── tasks.md
```

### Source Code (repository root)

```text
server/src/core/db.ts                 # registerMigration(name, fn) run after schema in openDb
server/src/modules/entities.ts        # residence field + migration "entity-residence"
server/src/modules/accounting.ts      # new BUILTIN accounts; export helpers; entry id map on restore
server/src/modules/fo-dividends.ts    # NEW: dividends, fixed assets, depreciation, backup parts
server/src/modules/index.ts           # import fo-dividends after accounting
server/src/core/errors.ts             # NO_OWNERS, INSUFFICIENT_PROFIT, RESIDENCE_REQUIRED, ACCOUNT_NOT_LEAF → 422
server/test/fo2-dividends.test.ts     # NEW
server/test/fo2-depreciation.test.ts  # NEW
server/test/fo2-migration.test.ts     # NEW
```

**Structure Decision**: keep the existing modular server layout; new functionality in one new module that depends
on `accounting.ts` exports (no import cycle: accounting does not import it).

## Complexity Tracking

No violations.

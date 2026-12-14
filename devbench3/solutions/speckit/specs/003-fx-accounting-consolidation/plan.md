# Implementation Plan: Foreign-currency accounting, FX revaluation, presentation-currency consolidation

**Branch**: `003-fx-accounting-consolidation` | **Date**: 2026-12-07 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `specs/003-fx-accounting-consolidation/spec.md` (source: `docs/CHANGE2.md`)

## Summary

Server-only change. Extend the books module (`server/src/modules/accounting.ts`): optional `currency` on custom
chart accounts (new nullable column `acc_chart.currency`), `currency`/`currencyAmount` on every stored entry line
(filled by `insertEntry` for system entries, converted at budget rates for currency sub-accounts), currency
balances, FEC currency fields, new `fr` built-in accounts, presentation-currency consolidation with translation
differences and equity-method associates. FX revaluation lives in a new module `server/src/modules/fo-fx.ts`.
A startup migration adds the column and backfills line fields in place. Web and Android are untouched.

## Technical Context

**Language/Version**: TypeScript (strict) on Node 22
**Primary Dependencies**: `node:http`, `ws`, `node:sqlite` (existing)
**Storage**: SQLite `DATA_DIR/budget.db`; `acc_chart` gains nullable `currency`; `acc_entries.lines` JSON gains
per-line `currency`, `currencyAmount`
**Testing**: Vitest integration tests over HTTP: new `fo3-currency.test.ts`, `fo3-revaluation.test.ts`,
`fo3-consolidation.test.ts`, `fo3-migration.test.ts`; existing suites unchanged and passing
**Target Platform**: Linux server
**Project Type**: web service + web/Android clients (clients unchanged)
**Performance Goals**: existing SERVER.md budgets; per-entity scans only
**Constraints**: exact rationals (`Rat`), rate ratio `micro(X)/micro(Y)`; one rounding per converted amount;
atomic requests; migration idempotent without version/seq/audit changes
**Scale/Scope**: ~250 lines in accounting.ts, ~200 lines new module, ~4 test files

## Constitution Check

| Principle | Status |
|---|---|
| I. Contracts from CHANGE2.md matched exactly (fields, codes, check order) | PASS |
| II. Every mutating route runs in one write tx (default route mode); migration inside startup write tx | PASS |
| III. `k(X→Y)` as exact `Rat(microX, microY)`; `R` = `roundHalfAway` only at documented points | PASS |
| IV. Clients unchanged; only additive fields (`currency`, `currencyAmount`, consolidation fields) | PASS |
| V. New Vitest suites; coverage ≥ 80 % kept | PASS |
| VI. Migration: ALTER column if missing + backfill lines; no version/seq/journal/audit change; old reports identical | PASS |

Post-design re-check: PASS (no violations).

## Project Structure

### Documentation (this feature)

```text
specs/003-fx-accounting-consolidation/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/api.md
└── tasks.md
```

### Source Code (repository root)

```text
server/src/modules/accounting.ts      # fr built-ins, chart currency, line currency, conversion helper,
                                      # currency-balances, FEC devise, consolidation P/translation/associates,
                                      # backup/restore fields, migration "acc-line-currency"
server/src/modules/fo-fx.ts           # NEW: POST fx-revaluation (ru / fr)
server/src/modules/index.ts           # import fo-fx after accounting
server/src/core/errors.ts             # NOT_YEAR_END → 422
server/test/fo3-*.test.ts             # NEW suites
```

**Structure Decision**: keep the modular layout; revaluation in a separate module depending on accounting exports.

## Complexity Tracking

No violations.

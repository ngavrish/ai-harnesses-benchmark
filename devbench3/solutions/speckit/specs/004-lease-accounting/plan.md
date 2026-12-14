# Implementation Plan: Lessee lease accounting (ФСБУ 25/2018)

**Branch**: `004-lease-accounting` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `specs/004-lease-accounting/spec.md` (source: `docs/CHANGE3.md`)

## Summary

Server-only, additive change. A new module `server/src/modules/fo-leases.ts` implements lease contracts for `ru`
books: create/list/get, schedule (liability + right-of-use depreciation), liability split at a date,
modification (п. 37) with a remeasurement entry, posting of recognition and schedule rows, backup part `leases`
and household cleanup. It reuses accounting helpers (`loadBooks`, `chartOf`, `leavesOf`, `inAccount`, `text`,
`insertEntry`, `entryJson`, `closedYear`, `ratesOf`, `ratio`, `R`). New tables are created with
`CREATE TABLE IF NOT EXISTS`; there is no data rewrite, so old `DATA_DIR`s migrate trivially. New error code
`LEASE_PERIODS` (409). Web and Android are untouched.

## Technical Context

**Language/Version**: TypeScript (strict) on Node 22
**Primary Dependencies**: `node:http`, `ws`, `node:sqlite` (existing)
**Storage**: SQLite; new tables `fo_leases` (JSON contract incl. modifications, `ord`) and `fo_lease_posted`
(`lease_id`, `n` — 0 recognition / k row, `entry_id` nullable)
**Testing**: Vitest over HTTP: new `fo4-leases.test.ts` (create/schedule/liability/post/modify/FX/errors/backup),
`fo4-migration.test.ts` (previous-format DATA_DIR survives, restart no-op)
**Target Platform**: Linux server
**Project Type**: web service + clients (clients unchanged)
**Performance Goals**: terms ≤ 600 rows; PV in closed form over BigInt (no 600-term rational sum)
**Constraints**: exact rationals; R only at documented points; every route atomic; check orders from CHANGE3
**Scale/Scope**: ~450 lines new module, 2 test files

## Constitution Check

| Principle | Status |
|---|---|
| I. Routes, JSON shapes, codes and check orders from CHANGE3.md matched exactly | PASS |
| II. Mutations in the route write tx; validation before any insert | PASS |
| III. PV = P·(N^m − D^m)·D / ((N − D)·N^m) exact; interest/depreciation via Rat + roundHalfAway | PASS |
| IV. Clients unchanged; additive routes only | PASS |
| V. New Vitest suites; coverage ≥ 80 % | PASS |
| VI. New tables only; old data untouched; backup part `leases` | PASS |

Post-design re-check: PASS.

## Project Structure

### Documentation (this feature)

```text
specs/004-lease-accounting/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/api.md
└── tasks.md
```

### Source Code (repository root)

```text
server/src/modules/fo-leases.ts   # NEW: leases (CHANGE3 §1–5)
server/src/modules/index.ts       # import fo-leases after fo-dividends
server/src/core/errors.ts         # LEASE_PERIODS → 409
server/test/fo4-*.test.ts         # NEW suites
server/ARCHITECTURE.md, README.md # docs
```

**Structure Decision**: separate module like `fo-dividends.ts` / `fo-fx.ts`.

## Complexity Tracking

No violations.

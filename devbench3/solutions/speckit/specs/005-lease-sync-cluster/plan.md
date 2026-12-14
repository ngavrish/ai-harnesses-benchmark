# Implementation Plan: Lease contracts in sync and cluster (change request №4)

**Branch**: `005-lease-sync-cluster` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-lease-sync-cluster/spec.md` (source: `docs/CHANGE4.md`)

## Summary

Lease contracts (CHANGE3.md) become a synchronizable budget entity `lease`: new fields `version`
and `postedThrough`; create / modify / effective posting produce regular budget changes (`seq`,
change-journal row, live notification, audit) inside the same write transaction as the posted
entries. `POST H/sync` supports `lease` `create`. Snapshot gets `leases`, undo rejects lease
changes, webhooks are not sent. Restore records `create` changes; a migration gives old leases
`version` 1 without touching `seq`/journal/audit. Server-only change; web and Android untouched.

## Technical Context

**Language/Version**: TypeScript (strict) on Node 22

**Primary Dependencies**: `node:http`, `ws`, `node:sqlite` (WAL)

**Storage**: SQLite in `DATA_DIR`: `fo_leases` (contract JSON, now with `version`), `fo_lease_posted`,
change-journal mirror row in `ents` (`type = 'lease'`), `audit`, `households.seq`

**Testing**: Vitest integration tests over HTTP (`server/test/fo5-lease-sync.test.ts`, migration test
`server/test/fo5-migration.test.ts`, multiprocess test extension)

**Target Platform**: Linux server, several processes on one `DATA_DIR`

**Project Type**: web-service (+ unchanged web/Android clients)

**Performance Goals**: unchanged (SERVER.md budgets); lease changes are O(leases of the entity)

**Constraints**: linearizable across processes; additive API; migration must not touch `seq`/journal/audit

**Scale/Scope**: one server module (`fo-leases.ts`) + small hooks in `sync.ts`, `audit.ts`

## Constitution Check

| Principle | Status |
|-----------|--------|
| I. Server is source of truth / exact contracts | PASS — JSON shapes from CHANGE4 §1–2 |
| II. Linearizable persistence | PASS — every route stays one `BEGIN IMMEDIATE` tx; seq/audit/bus written via store helpers in the same tx; sync ops via `sync_ops` and `Idempotency-Key` via `idem` table (DB-level, cross-process) |
| III. Exact money arithmetic | PASS — no arithmetic changes |
| IV. Offline-first clients | PASS — clients ignore unknown entity types (`entityTypeOk`, `SYNCED`); no UI change |
| V. Contract-driven testing | PASS — new tests for every section, multiprocess test |
| VI. Backward-compatible evolution | PASS — idempotent migration `lease-version`, no seq/journal/audit changes; additive fields |

Post-design re-check: PASS (no violations, no Complexity Tracking entries).

## Project Structure

### Documentation (this feature)

```text
specs/005-lease-sync-cluster/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/lease-sync.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
server/src/modules/fo-leases.ts   # version/postedThrough, recordLeaseChange, sync create, restore, migration
server/src/modules/sync.ts        # dispatch entity "lease" to fo-leases handler
server/src/modules/audit.ts       # snapshot `leases`
server/src/store/store.ts         # (reuse nextSeq/audit)
server/test/fo5-lease-sync.test.ts
server/test/fo5-migration.test.ts
server/test/multiprocess.test.ts  # concurrent lease posting/modify across processes
```

**Structure Decision**: keep the existing single-server layout; all new behaviour in `fo-leases.ts`
with minimal extension points in `sync.ts` and `audit.ts` (avoid import cycles via a registry hook).

## Complexity Tracking

None.

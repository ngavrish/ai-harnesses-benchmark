# Tasks: Lease contracts in sync and cluster (change request №4)

**Input**: Design documents from `specs/005-lease-sync-cluster/`
**Tests**: requested (constitution V: every module ships tests; hidden acceptance tests).

## Phase 1: Setup

- [X] T001 Confirm baseline: `npm ci && npm run build && npm test` pass in server/

## Phase 2: Foundational

- [X] T002 Add `version` to the Lease record and `postedThrough` derivation (data-model.md `Lease.version`, `Lease.postedThrough`) and extend `leaseJson` in server/src/modules/fo-leases.ts
- [X] T003 Implement `recordLeaseChange(ctx, before, after, action)` (nextSeq, `ents` mirror upsert, audit) and register entity def `lease` (`syncable: false`, `visible` by legal-entity access) in server/src/modules/fo-leases.ts

## Phase 3: User Story 1 — lease changes in journal/audit (P1)

**Independent test**: REST create/modify/post produce exactly one change each with correct `version`, `postedThrough`, audit, changes.

- [X] T004 [US1] REST create → `create` change; modify → `update` change in server/src/modules/fo-leases.ts
- [X] T005 [US1] `leases/post` → one `update` per changed lease, after all entries, creation order; no change when nothing posted, in server/src/modules/fo-leases.ts
- [X] T006 [P] [US1] Snapshot field `leases` (visible, creation order) in server/src/modules/audit.ts
- [X] T007 [US1] Verify undo rejects lease changes (400) and webhooks are not emitted (no onChange listeners) in server/src/modules/audit.ts
- [X] T008 [P] [US1] Tests in server/test/fo5-lease-sync.test.ts (create/modify/post/no-op/errors/visibility/snapshot/undo/webhooks/live)

## Phase 4: User Story 2 — sync create (P1)

- [X] T009 [US2] `leaseSyncOp(ctx, op)` (create with NOT_FOUND/UNSUPPORTED/VALIDATION/ID_TAKEN; update/delete → VALIDATION with current lease) in server/src/modules/fo-leases.ts
- [X] T010 [US2] Dispatch `entity: "lease"` in server/src/modules/sync.ts (including viewer FORBIDDEN entity output and idempotent op replay)
- [X] T011 [P] [US2] Sync tests in server/test/fo5-lease-sync.test.ts

## Phase 5: User Story 3 — cluster linearizability (P2)

- [X] T012 [US3] Multiprocess concurrent `leases/post`/`modify`/sync/Idempotency-Key test in server/test/multiprocess.test.ts

## Phase 6: User Story 4 — backup/restore, migration (P2)

- [X] T013 [US4] Backup dumps `version`/`postedThrough`; restore records `create` change per lease after posted rows (data-model.md `Lease.version`, `Lease.postedThrough`) in server/src/modules/fo-leases.ts
- [X] T014 [US4] Migration `lease-version` (in place, idempotent, no seq/audit) in server/src/modules/fo-leases.ts
- [X] T015 [P] [US4] Migration test in server/test/fo5-migration.test.ts; restore test in server/test/fo5-lease-sync.test.ts

## Phase 7: Polish

- [X] T016 Update server/ARCHITECTURE.md and README.md (CHANGE4 references)
- [X] T017 Run build, lint, typecheck, test, coverage for server; web/Android untouched (verify web tests still pass)

## Dependencies

T002 → T003 → US1 (T004–T008) → US2 (T009–T011); US4 depends on T002–T003; US3 after US1/US2.
Parallel: T006 with T004/T005; test files alongside implementation.

## Implementation Strategy

MVP = Phases 2–3 (journal/audit for REST changes); then sync create, backup/migration, cluster test, polish.

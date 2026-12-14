# CHANGE4 — leases as a synchronizable entity — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make lessee leases (CHANGE3) a change-journal entity `lease`: `version`/`postedThrough`, seq/changes/audit/live on create/modify/post, sync create, snapshot `leases`, undo refused, backup/restore, migration.

**Architecture:** `fo_leases` stays the source of truth (internal `Lease` JSON gains `version`; missing ⇒ 1 — no data rewrite, so migration touches nothing). Every lease change calls `recordChange(c, 'lease', id, action, beforeView, afterView)`, which mirrors the REST view into `ent`/`history` (GET H/changes, live via seq polling, audit) — existing leases get no `ent` row until their next change. A registered `EntityDef` `lease` (`syncable: true`, `undoable: false`, `visible` = `canSeeEntity(entityId)`) makes changes filtering, undo refusal and sync routing work. A side table `fo_lease_changes(hid, seq, id, before, after)` supports `GET H/snapshot` for leases that predate the migration.

**Tech Stack:** TypeScript, node:sqlite, vitest.

**Spec:** docs/CHANGE4.md (on top of docs/CHANGE3.md, AUDIT.md, SPEC.md §8, PLATFORM.md §1/§8).

## Global Constraints
- Changes only: create (REST/sync/restore) `create`; modify `update`; `leases/post` → one `update` per lease that got ≥1 position posted, in lease creation order, after all entries are created.
- No-op `leases/post` and any error: no seq, audit, live.
- Webhooks: none for `lease` (webhooks onChange already filters types — keep it so).
- Migration: no change to seq/cursor/history/audit/ent; re-run changes nothing.

## Review Focus
- Sync create with `id` already used by another household's lease (`fo_leases.id` is globally UNIQUE) → must be `rejected ID_TAKEN`, not a 500. Test in Task 2.
- Restricted member (entities list) — lease changes of a hidden entity absent from their `GET H/changes`; sync create for a hidden entity → `NOT_FOUND`. Test in Task 2.
- Snapshot at a seq before a migrated lease's first change shows its `before` state (version 1). Test in Task 3.
- Same sync op replayed (same clientId/opId) → stored result, no new seq. Test in Task 2.
- Concurrent `modify`/`leases/post` across two processes — versions distinct, no double posting. Test in Task 3 (multiprocess).

---

### Task 1: lease entity, version/postedThrough, change records on REST create/modify/post, undo/snapshot

**Files:** Modify `server/src/modules/accounting/leases.ts`; Test `server/test/change4-leases.test.ts`.

**Produces:** `leaseView(l)` now includes `version` (`l.version ?? 1`) and `postedThrough` (max date among posted positions — recognition `startDate` if `recognitionEntryId !== undefined`, row `k` date `d_k` for each key in `posted`; `null` if none). Helper `recordLease(c, l, action, before)` → bumps nothing itself; caller sets `l.version`, then `recordChange(c,'lease',l.id,action,before,leaseView(l))` and inserts into `fo_lease_changes`.

- [ ] Tests: create → `version 1`, `postedThrough null`, changes contain `{entity:'lease', data: GET}` with new seq; audit entry `entity 'lease' action 'create' source 'rest' before null`; post through date → one seq per lease, ordered by creation, `postedThrough` = last posted date, `version 2`; repeat post with nothing new → seq unchanged; modify → `version+1`, `action 'update'`; undo of lease seq → 400 VALIDATION; snapshot `leases` at intermediate seqs; error (e.g. YEAR_CLOSED) → seq unchanged.
- [ ] Implement; register EntityDef `lease` in `initLeases` (normalize* throw VALIDATION; `visible: (c,o)=>canSeeEntity(c,o.entityId)`), `snapshotHooks` entry, schema for `fo_lease_changes`.
- [ ] Run `npx vitest run test/change4-leases.test.ts test/change3-leases.test.ts` — PASS.

### Task 2: sync create; update/delete rejected

**Files:** Modify `server/src/core/registry.ts` (add `syncHandlers: Map<string,(c: WriteCtx, op: SyncOp) => any>`), `server/src/core/sync.ts` (`applyOp` delegates inside its savepoint after the role check), `leases.ts`.

- Order for `create`: `data` object & `entityId` → entity missing/invisible/no books `NOT_FOUND` → fr `UNSUPPORTED` → `id` not UUID `VALIDATION` → body validation (REST order) → `ID_TAKEN` (any `ent` row of the household with that id, or any `fo_leases` row with that id). Result `applied` with lease view; change `source: 'sync'`.
- `update`/`delete` → `rejected VALIDATION`, `entity` = current visible lease view or `null`.
- [ ] Tests: applied/version 1/audit source sync; replay same opId → same result, no seq; viewer FORBIDDEN; fr UNSUPPORTED; bad id VALIDATION; taken id ID_TAKEN (also an account id); update → VALIDATION with entity; restricted member does not see hidden entity's lease in changes and gets NOT_FOUND on sync create.

### Task 3: backup/restore, migration fixture, multiprocess

- Backup dump adds `version`, `postedThrough` (from `leaseView`); restore records a `create` change per lease (version 1).
- Fixture `test/fixtures/change4/` generated by `gen.mjs` against the previous build (commit 29c3edc): leases created, posted, modified. Test: counts of ent/history/audit/seq unchanged after two starts; leases show `version 1` and correct `postedThrough`; changes since cursor empty; after a `leases/post`, the lease appears in changes; snapshot before first change shows version 1.
- Multiprocess test: two processes, concurrent `modify` and `leases/post` → distinct versions, no duplicate entries, seq contiguous.
- [ ] `npm test` and `npm run lint`/`typecheck` pass; commit.

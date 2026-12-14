# Feature Specification: Lease contracts in sync and cluster (change request №4)

**Feature Branch**: `005-lease-sync-cluster`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "docs/CHANGE4.md — изменение требований №4: договоры аренды в синхронизации и кластере (lease как синхронизируемая сущность: version, postedThrough, seq/changes/audit/live, sync create, snapshot, undo 400, без вебхуков; линеаризуемость и Idempotency-Key на нескольких процессах; backup/restore и миграция)."

Source of truth: `docs/CHANGE4.md` (everything not mentioned stays as in the other `docs/*.md`,
including CHANGE.md, CHANGE2.md and CHANGE3.md). Requirements hold for several server processes on
one `DATA_DIR` (PLATFORM.md §8).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Lease changes are visible in the change feed and audit (Priority: P1)

A household member creating, modifying or posting lease contracts sees each contract change as a
regular budget change: the contract carries `version` and `postedThrough`, every change takes the
next `seq`, appears in `GET H/changes` (latest state, one record per contract), triggers a live
notification and an audit record (`entity: "lease"`).

**Why this priority**: core of the change request; other devices learn about contracts only this way.

**Independent Test**: create a lease via REST, modify it, post it; check `version` 1→2→3,
`postedThrough`, `GET H/changes` cursor/records and `GET H/audit` entries.

**Acceptance Scenarios**:

1. **Given** books `ru`, **When** `POST .../leases`, **Then** response has `version: 1`,
   `postedThrough: null`; `seq` grows by 1; `changes` contains `{"entity":"lease","deleted":false,"data":<lease>}`;
   audit has `action: "create"`, `source: "rest"`, `before: null`.
2. **Given** a lease, **When** `leases/post` posts its recognition and two rows in one call,
   **Then** exactly one `update` change for that lease (`version` +1, `postedThrough` = last posted date),
   after all created entries; leases ordered by creation.
3. **Given** nothing to post, **When** `leases/post`, **Then** no `seq`, audit or live.
4. **Given** a successful `modify`, **Then** `version` +1 and one `update` change.
5. **Given** a lease change `seq`, **When** `POST H/undo`, **Then** `400 VALIDATION`, nothing changes.
6. **Given** a webhook subscribed to `*`, **When** lease changes happen, **Then** no webhook events.
7. **Given** a member without access to the legal entity, **Then** its lease changes are absent from
   that member's `GET H/changes`.
8. **Given** `GET H/snapshot?seq=N`, **Then** field `leases` contains leases as of change `N`, in
   creation order.

### User Story 2 - Offline creation of a lease through sync (Priority: P1)

A client creates a lease offline with its own UUID and pushes it via `POST H/sync` (`entity: "lease"`, `action: "create"`).

**Independent Test**: sync create; check `applied` result, lease available via REST, change with `source: "sync"`; repeat op → same result.

**Acceptance Scenarios**:

1. Valid op → `applied`, `entity` = lease (`version` 1).
2. Unknown/invisible entity or no books → `rejected NOT_FOUND`; `fr` books → `UNSUPPORTED`;
   invalid fields or non-UUID id → `VALIDATION`; id used by any entity or lease → `ID_TAKEN`.
3. `update`/`delete` of a lease → `rejected VALIDATION` with `entity` = current lease or `null`.
4. viewer → `rejected FORBIDDEN`.
5. Repeating `(clientId, opId)` (also concurrently / via another process) returns the stored result and changes nothing.

### User Story 3 - Correct behaviour under concurrency in a cluster (Priority: P2)

Concurrent requests to lease routes on different processes behave as some sequential order: no
double posting, no lost modifications, entry numbers and `seq` without gaps or duplicates;
`Idempotency-Key` replays work across processes.

**Independent Test**: two server processes on one DATA_DIR; fire parallel `leases/post` and
`modify` requests; check entries, versions, `seq` continuity.

### User Story 4 - Backup/restore and migration (Priority: P2)

**Acceptance Scenarios**:

1. `backup` contains leases with `version` and `postedThrough`; `restore` creates each lease as one
   `create` change (`version` 1, `postedThrough` as in the backup).
2. A `DATA_DIR` of the previous version keeps all data; existing leases get `version` 1 and
   `postedThrough` from what was already posted; `seq`, cursor, journal and audit unchanged; old
   leases appear in `changes` only after their next change; second start changes nothing.

### Edge Cases

- `leases/post` posting a row "without entry" (all pairs zero) still counts as a posted position and a contract change.
- Errors in any lease route (VALIDATION, RATE_MISSING, ACCOUNT_NOT_LEAF, YEAR_CLOSED, LEASE_PERIODS) produce no change.
- Sync create with id equal to an existing transaction/account/lease id → `ID_TAKEN`.
- Restricted member (entity access) — lease changes of inaccessible entities filtered out.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Lease representation (POST, list, GET one, modify, sync result, changes, audit, snapshot) MUST include `version` and `postedThrough`.
- **FR-002**: Exactly three kinds of lease changes: create (REST or sync, `create`), modify (`update`), posting call that posted ≥1 position of the lease (one `update` per lease per call).
- **FR-003**: Each lease change MUST take the next `seq`, be reflected in `GET H/changes` (latest state), send a live notification and write an audit record with `before`/`after` and `source` `rest`/`sync`.
- **FR-004**: Lease changes in one `leases/post` call MUST be ordered by lease creation and come after all entries of the call.
- **FR-005**: Calls changing nothing and failed calls MUST NOT produce `seq`, audit or live.
- **FR-006**: Visibility filter by legal-entity access applies to lease changes in `GET H/changes` and `snapshot`.
- **FR-007**: `GET H/snapshot?seq=N` MUST include `leases`.
- **FR-008**: `POST H/undo` on a lease change MUST return `400 VALIDATION`.
- **FR-009**: Webhooks MUST NOT be emitted for lease changes.
- **FR-010**: `POST H/sync` MUST support `entity: "lease"` with `create` (checks as in FR list of US2), reject `update`/`delete` with `VALIDATION`, viewer `FORBIDDEN`, idempotent by `(clientId, opId)`.
- **FR-011**: All lease routes MUST be linearizable per household across processes; `Idempotency-Key` MUST work for them.
- **FR-012**: `backup` includes `version`/`postedThrough`; `restore` creates leases as `create` changes with `version` 1.
- **FR-013**: Migration MUST keep all data, give existing leases `version` 1 and derived `postedThrough`, MUST NOT change `seq`/cursor/journal/audit, and be idempotent.
- **FR-014**: Web and Android clients MUST keep working unchanged (they ignore unknown entity types in changes).

### Key Entities

- **Lease contract**: CHANGE3 fields + `version` (int, starts at 1) + `postedThrough` (date of the latest posted position, or null).
- **Lease change**: change-journal record with `entity: "lease"` and audit entry.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of lease creations, modifications and effective postings appear exactly once in the change journal and audit; zero for no-op/failing calls.
- **SC-002**: Under 20 concurrent posting/modification requests across 2 processes, no position is posted twice, no modification is lost, entry numbers and `seq` have no gaps.
- **SC-003**: A previous-version data directory starts with all data and identical reports; change cursor unchanged.
- **SC-004**: All existing acceptance tests (CHANGE1–3 and base) keep passing.

## Assumptions

- Sync create check order: NOT_FOUND (entity/books) → UNSUPPORTED → VALIDATION (fields, then id format) → ID_TAKEN; viewer is checked before everything (as for other sync ops).
- `postedThrough` is the date of the latest posted position (recognition `startDate` or `d_k`), taken as the maximum date.
- Restored leases get new ids (as before, CHANGE3); the restore change uses `source: "rest"` like other restored entities.
- Leases migrated from the previous version are absent from snapshots until their first change (no audit history exists for them).
- Field order in JSON: CHANGE3 fields followed by `version`, `postedThrough`.

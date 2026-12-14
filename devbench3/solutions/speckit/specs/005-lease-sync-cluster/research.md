# Research: change request №4

## R1. Where lease changes live in the change journal
- **Decision**: keep the canonical contract in `fo_leases`; on every lease change write a mirror row
  `ents(type='lease', id, ord, seq, version, deleted=0, data=<lease as GET>)` and an audit record via
  `store.audit`, taking `seq` from `store.nextSeq` (which also queues the live `bus` notification).
- **Rationale**: `GET H/changes` already streams `ents` rows by `seq` with visibility via the entity
  registry; no change to the feed query; one record per contract with latest state.
- **Alternatives**: moving contracts fully into `ents` (would break backup part/restore order and
  generic CRUD/backup code iterating syncable defs); separate journal table (feed query change).

## R2. Registry definition
- **Decision**: `defineEntity({ type: 'lease', syncable: false, visible })` so `isVisible` and
  snapshot (`defs.has`) work, while generic backup/restore/CRUD (which use `syncable`) ignore it.
  `sync.ts` accepts `lease` through an explicit hook `leaseSync`.
- **Alternatives**: `syncable: true` — would make account backup dump `leases` from `ents` and collide
  with the CHANGE3 backup part.

## R3. version / postedThrough storage
- **Decision**: `version` stored in the contract JSON; `postedThrough` derived from `fo_lease_posted`
  (max date of posted positions: `n = 0` → `startDate`, `n = k` → `d_k`). Reads default `version` to 1.
  Migration `lease-version` writes `version: 1` into old JSON rows in place (idempotent; no seq/audit).

## R4. Sync create check order
- **Decision**: viewer → FORBIDDEN (generic); entity missing/invisible/no books → NOT_FOUND; `fr` →
  UNSUPPORTED; field validation (REST order) → VALIDATION; id not UUID → VALIDATION; id taken in `ents`
  (any type, including tombstones), `txs` or `fo_leases` → ID_TAKEN.

## R5. Linearizability & idempotency
- **Decision**: no new mechanism: every mutating route runs in one `BEGIN IMMEDIATE` transaction;
  posted positions, entry numbers and `seq` are read and written inside it; `Idempotency-Key` is
  stored in `idem` within the same transaction; sync op results in `sync_ops`. Verified by a new
  multiprocess test.

## R6. Restore
- **Decision**: after inserting contract and posted rows, record a `create` change with `version` 1
  and `postedThrough` derived from the restored posted list (ctx source `rest`, as other restored entities).

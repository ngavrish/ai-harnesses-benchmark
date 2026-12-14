---
title: 'Change 4 — lease contracts as a synchronizable entity, cluster-safe (server)'
template: arch-epic
status: final
created: '2026-12-11'
author: Winston (System Architect, headless)
sources:
  - docs/CHANGE4.md
  - docs/CHANGE3.md
  - docs/SPEC.md
  - docs/AUDIT.md
  - docs/PLATFORM.md
  - _bmad-output/change-3-leases/arch-epic-change-3.md
  - server/src/modules/fo-lease.ts
  - server/src/store.ts
  - server/src/routes/sync.ts
---

# Change 4 — lease in sync and cluster

## Context and inherited spine
DATA_DIR holds change 1–3 data, including `fo_leases` / `fo_lease_posted`. CHANGE4 makes a lease contract an ordinary budget change stream member: `version`, `postedThrough`, `seq` + `GET H/changes` + audit + live on create / modify / effective post, `snapshot.leases`, undo → 400, sync `create`, backup/restore as new changes. Spine kept: every mutating request is one `BEGIN IMMEDIATE` SQLite transaction (already linearizable across processes on a shared DATA_DIR), `Idempotency-Key` handled generically in `http.ts`, sync idempotency via `sync_ops` inside the same transaction, live notification by polling `households.seq`.

## Decisions
- **D1 Source of truth stays `fo_leases`.** The contract JSON gains `version` (absent on migrated rows → read as 1). `postedThrough` is derived on read from `fo_lease_posted` (max posted `n`: 0 → `startDate`, k → `d_k` of the effective schedule; none → `null`). Migration therefore writes nothing: no seq/hist/audit/row is touched; re-start is a no-op.
- **D2 Change stream = mirror into `ent`/`hist`.** Register `EntityDef` `lease` (plural `leases`, `visible` = `entityVisible(entityId)`, `undoable` false, `backup` false — the `leases` backup part stays the only backup channel). Each change calls `writeEnt(ctx,'lease',id,view,{noAudit, version, ord})` with the GET view, then `audit(ctx,'lease',id,action,before,after)` with the true `before` (GET view before the change; `null` on create). This gives seq without gaps, one `changes` row per lease (latest state), live via seq, snapshot rows via `hist`, and the existing undo guard (`!def.undoable` → 400 VALIDATION). Webhooks ignore unknown types.
- **D3 `writeEnt` options** `version` (explicit version instead of ent-row+1, needed because a migrated lease's first ent row is version ≥ 2) and `ord` (lease creation order = `fo_leases.ord`, so snapshot lists leases in creation order even when a migrated lease is first written later).
- **D4 Snapshot.** `snapshot.leases` is built specially: all leases of the household in `fo_leases.ord`; state = latest `hist` row ≤ N; leases without any `hist` row (migrated, never changed) → current state; migrated leases whose first change is > N → their pre-change state saved in `fo_lease_base` (new table, written once on the first change of a lease that has no ent row and was not just created); leases created after N → absent. Visibility filtered.
- **D5 Sync create** in `applyOp` before the generic path: `entity === 'lease'` → `create` runs the REST create body with client id (order: FORBIDDEN viewer → entity 404 → fr 422 → field VALIDATION → id UUID VALIDATION → ID_TAKEN (id present in `ent` of any type or in `fo_leases`)); `update`/`delete` → VALIDATION; rejected `entity` = current lease GET view if visible, else `null`.
- **D6 `leases/post`**: after all entries/marks, one `update` change per lease that got ≥1 new posted item, in lease creation order. No change, no seq when nothing posted.
- **D7 Restore** creates each lease with a fresh id, posted marks restored, then one `create` change (version 1, postedThrough derived from restored marks = backup value).

## Data schema
```sql
CREATE TABLE IF NOT EXISTS fo_lease_base (hid TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (hid, id));
```
No ALTER; `fo_leases.data` JSON gets an optional `version` key on the next write.

## Invariants
- Any error → rollback of the whole request transaction (no seq, audit, live, entries).
- `GET` lease view == `ent` data of the lease after its latest change (only changes alter lease state).
- Concurrency: no in-process caches of lease state; all reads happen inside the request transaction.

## Open questions
None blocking. [ASSUMPTION: sync create id checks come after REST body validation; ID_TAKEN last, as in generic `createEnt`.]

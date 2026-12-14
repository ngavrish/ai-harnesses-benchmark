---
title: 'Change 4: lease contracts in sync and cluster — version, postedThrough, change stream, sync create, backup, migration (server)'
type: feature
ticket: ''
created: '2026-12-11'
status: built
baseline_revision: '509c42b7d27cf7dfb8faa222c73556d80e7b4aa1'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/docs/CHANGE4.md'
  - '{project-root}/_bmad-output/change-4-lease-sync/arch-epic-change-4.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** docs/CHANGE4.md makes a lease contract a synchronizable budget entity `lease`: `version` / `postedThrough` fields, each create / modify / effective `leases/post` is a change (seq, `GET H/changes`, audit, live), `snapshot.leases`, undo → 400, offline create via `POST H/sync`, linearizable under several processes, backup/restore as new changes, migration of change-3 data without touching seq/journal/audit.

**Approach:** Keep `fo_leases` as the source of truth; derive `postedThrough`; mirror every lease change into `ent`/`hist` through `writeEnt` (explicit version/ord, no generic audit) and write the audit entry with the real `before`. Special-case `lease` in sync `applyOp` and in `snapshotAt`. Arch: `_bmad-output/change-4-lease-sync/arch-epic-change-4.md` (D1–D7).

## Boundaries & Constraints

**Always:** CHANGE4.md wins; errors write nothing; all reads inside the request transaction (multi-process safety); existing responses of other routes unchanged; the `leases` backup part remains the only backup channel for leases.

**Never:** change web/android; ALTER/rewrite existing rows during migration; bump `seq` or write hist/audit on startup; send webhooks for leases; generic REST/CRUD routes for `lease`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| REST create | valid body | 201, `version` 1, `postedThrough` null; changes row `lease`, audit create source rest, `before` null | — |
| modify | posted 1..j | `version`+1, changes row latest, audit update before/after | any error → no seq |
| post | two leases, through covers both | one update change per lease in creation order, `postedThrough` = latest posted date | nothing to post → no seq |
| sync create | id UUID, valid data | `applied`, entity = GET, version 1, audit source sync | viewer FORBIDDEN; no/invisible/no-books entity NOT_FOUND; fr UNSUPPORTED; bad id VALIDATION; taken id ID_TAKEN |
| sync update/delete | any | `rejected` VALIDATION, entity = current lease or null | — |
| sync repeat | same clientId/opId | stored result, nothing changes | — |
| restricted member | entities excludes lease entity | no lease rows in their changes | — |
| undo | seq of a lease change | 400 VALIDATION | — |
| snapshot | seq N | `leases` as of N in creation order | — |
| backup/restore | leases with posted rows | backup items have version/postedThrough; restore → one create change per lease, version 1, postedThrough as in backup | — |
| migration | change-3 DATA_DIR with leases | version 1, postedThrough derived, cursor/changes/audit unchanged; next change of a lease appears in changes with version 2 | — |
| concurrency | parallel post/modify over 2 processes | no double posting, all modifications kept, seq/number gap-free | — |

</intent-contract>

## Code Map

- `server/src/modules/fo-lease.ts` -- lease view (`version`, `postedThrough`), `recordChange(ctx, before, after, action)`, `fo_lease_base`, entity def `lease`, sync create helper, snapshot part, restore as create changes.
- `server/src/store.ts` `writeEnt` -- add opts `version?`, `ord?`; `audit()` reused (no seqUpdate when `noAudit` used since `nextSeq(persist=true)`).
- `server/src/routes/sync.ts` `applyOp` / `pushOps` rejected-entity / `snapshotAt` -- lease hooks (via `hooks.ts` registry to avoid import cycles).
- `server/src/hooks.ts` -- `setSyncHandler(type, {apply, current})`, `addSnapshotPart(key, fn)`.
- `server/src/modules/webhooks.ts` -- untouched (only reacts to transaction/account/budget).
- `server/test/lease.test.ts`, `server/test/migration.test.ts`, `server/test/multiprocess.test.ts` -- tests.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/store.ts` -- writeEnt `version`/`ord` options.
- [x] `server/src/hooks.ts` -- sync handler + snapshot part registries.
- [x] `server/src/routes/sync.ts` -- use registries in applyOp, rejected entity, snapshotAt.
- [x] `server/src/modules/fo-lease.ts` -- D1–D7.
- [x] `server/test/lease-sync.test.ts` -- matrix rows (changes, audit, snapshot, undo, sync, idempotency, restricted member, backup/restore, concurrency in-process).
- [x] `server/test/migration.test.ts` -- previous-version leases keep data, get version 1 / postedThrough, seq/audit unchanged, idempotent.
- [x] `server/test/multiprocess.test.ts` -- concurrent lease post/modify across two processes.

**Acceptance Criteria:**
- Given a lease modified then posted, when `GET H/changes?since=0`, then exactly one `lease` row with data equal to `GET .../leases/{lid}`.
- Given concurrent `leases/post` on two processes, when all finish, then each item is posted once and `seq` has no gaps.
- Given a change-3 DATA_DIR, when the new server starts twice, then cursor, changes and audit are identical to before and `GET leases` items have `version` 1.

## Implementation Notes

- Implemented per arch D1–D7; `lease` registered via `defineEntity` (not undoable, no backup, no REST) with sync/snapshot hooks in `hooks.ts`.
- `leaseIdTaken` uses per-type primary-key lookups on `ent` (avoids a household-wide scan).
- `version` is the last key of the lease view so GET, changes and audit data are identical.

## Plan Change Log

## Review Triage Log

### 2026-12-11 — Review pass
- verdicts: 2 findings — high 0, medium 1, low 1, false 0, maybe-false 0
- findings:
  - `[medium]` `[patch]` snapshot `leases` at seq 0 returned migrated leases (AUDIT.md §2: N = 0 is empty) — fixed: `n === 0` → `[]`, asserted in migration.test.ts.
  - `[low]` `[patch]` migration test ran with `fo_lease_base` pre-created, so the first start on a change-3 DATA_DIR was not exercised — fixed: table dropped with the seed, recreated-empty asserted after each restart.

## Design Notes

`postedThrough(l, posted)`: `max n` posted → `n === 0 ? startDate : engine(l,null).rows[n-1].date`. Change helper:
```ts
function recordChange(ctx, before: Obj|null, after: Lease) {
  if (before && !rawEnt(hid,'lease',id)) saveBase(before);          // migrated lease, first change
  const v = view(ctx, after);
  writeEnt(ctx,'lease',id,v,{noAudit:true, version:v.version, ord});
  audit(ctx,'lease',id, before ? 'update':'create', before, v);
}
```

## Verification

**Commands:**
- `cd server && npm run typecheck && npm run lint && npm run build && npm test` -- expected: all green (multiprocess test needs `dist`).

## Auto Run Result

Status: built

- **Summary:** lease contracts are a synchronizable entity `lease` (CHANGE4): `version`/`postedThrough`, create/modify/effective post as changes (seq, changes, audit, live), `snapshot.leases`, undo → 400, sync create with REST codes + ID_TAKEN, update/delete → VALIDATION, backup with new fields, restore as create changes, migration without writes.
- **Files:** `server/src/store.ts` (writeEnt version/ord), `server/src/hooks.ts` (sync handler / snapshot part registries), `server/src/routes/sync.ts` (hooks wired), `server/src/modules/fo-lease.ts` (view, change stream, sync, snapshot, restore), tests `lease-sync.test.ts` (new), `lease.test.ts`, `migration.test.ts`, `multiprocess.test.ts`.
- **Review:** 2 patches applied (1 medium, 1 low); nothing deferred; nothing rejected.
- **Follow-up review recommended:** false (one medium patch on a first pass).
- **Verification:** `npm run typecheck`, `npm run lint`, `npm run build`, `npx vitest run` — 31 files / 267 tests passed (incl. two-process lease test on built dist).
- **Residual risks:** snapshot for N between a migrated lease's (unknown) old creation and its first change shows its pre-change state; field order of the GET view (`postedThrough`, `version` last) is unspecified by the spec.

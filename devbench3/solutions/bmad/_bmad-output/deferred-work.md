
## Deferred from: code review of server core (2026-12-03)
Lenses: blind-hunter, edge-case-hunter, verification-gap (intent-alignment skipped: no ticket/plan intent beyond docs, time budget).

Patched in this review:
- [x] Db: failed COMMIT left connection mid-transaction (src/db.ts immediate) — now rolls back and resets depth.
- [x] Db.read() did not bump `gen` → per-transaction entity cache served stale rows written by another process (src/db.ts, src/store.ts).
- [x] onCommit callbacks queued inside a rolled-back savepoint still fired (src/db.ts savepoint).
- [x] Undo bypassed `writable` (ACCESS.md both-accounts rule) (src/routes/sync.ts:226).
- [x] Malformed %-encoding in live upgrade path crashed the process (src/live.ts).
- [x] Scheduler tick could reject unhandled on bad timezone; clock-jump listener leaked per start (src/scheduler.ts).
- [x] CSV import: per-row savepoint restored; UTF-8 BOM in header accepted (src/routes/core.ts).
- [x] Client-supplied `__candidates` stripped (src/crud.ts).
- [x] Perf: server-generated ids are UUIDv7 (time-ordered) — keeps imports < 5 s at 500k rows (src/lib/validate.ts).

Deferred:
- GET budgets `spent` for restricted members uses household-wide spending (src/reports.ts spentByCategory).
- `EntityDef.ownerOnly` declared but not enforced (unused by any entity).
- Request body limit 256 MB read before auth; no IP throttle on register/login; scrypt N=4096.
- `idem` / `sync_ops` tables never swept; no schema migrations beyond CREATE IF NOT EXISTS.
- runRecurring rescans occurrences from startDate each run; POST recurring/run `until` unbounded.
- Transfer PATCH retargeting toAccountId keeps stale toAmount.
- SIGTERM exits without graceful close (SQLite WAL is durable regardless).
- Test gaps: restricted-member reports and /changes for transactions, token expiry, live 4404 close on member removal, multiprocess test requires `npm run build` first.
- [x] Perf: CSV import dedup used a full date-range scan of the account (≈500k rows at scale) → point lookups on txi_bank_match. 500k run: imports max 4.3 s, cashflow 0.88 s, search ≤ 0.23 s, query 1.0 s, changes-1000 12 ms, load p95 112 ms / 0 5xx, RSS 200 MB.
- Rejected: "budgets spent ignores access" — ACCESS.md explicitly requires budgets computed over the whole household.

## Deferred from: code review of plan-change-1-dividends-depreciation (2026-12-04)
- Restoring a backup produced by the previous version gives entities `residence: null` instead of RU/FR derived from their books (CHANGE.md §6 migration covers DATA_DIR only).

## Deferred from: code review of plan-change-2-fx (2026-12-07)
- Nothing deferred. Low, unfixed: restoring a hand-edited backup can create currency sub-accounts that break CHANGE2 §2 rules (parent list, ≠ books currency).

## Deferred from: code review of plan-change-3-leases (2026-12-09)
- Nothing deferred. Low, unfixed: restoring a hand-edited backup can create leases whose modifications/accounts/posted rows are inconsistent (schedule then fails with 500); amounts above 2^53 are not guarded.

## Deferred from: code review of plan-change-4-lease-sync (2026-12-11)
- Nothing deferred. Known limit: snapshots cannot know the old-version creation seq of migrated leases (shown from seq 1 on).

# Implementation Plan: Family Budget (server, web, Android)

**Branch**: `001-family-budget` (committed on default branch) | **Date**: 2026-12-03 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-family-budget/spec.md`

## Summary

Build three deliverables from `docs/`: an HTTP/WebSocket server that is the source of truth
(all domain rules, sync journal, billing, assistant, platform and Family Office modules), an offline-first
web SPA and an offline-first Android Compose app sharing the UI contract of `docs/UI.md`.
The server executes every mutating request synchronously inside one SQLite `BEGIN IMMEDIATE`
transaction (linearizable per household and across processes), writing entity rows, change journal,
audit chain, webhook outbox and idempotency record atomically.

## Technical Context

**Language/Version**: TypeScript 5 on Node 22 (server, web); Kotlin 2.0.21 / JDK 17 (Android)

**Primary Dependencies**: server — `node:http`, `ws`, `node:sqlite`; web — React 18, Vite 5; Android — Compose BOM 2024.09.00, Material 3, OkHttp 4 (HTTP + WebSocket), org.json

**Storage**: server — single SQLite file `DATA_DIR/budget.db` (WAL, `synchronous=NORMAL`, `busy_timeout`), document blobs in the same DB; web — localStorage; Android — JSON files in `filesDir`

**Testing**: Vitest (+ @vitest/coverage-istanbul) for server and web (jsdom + Testing Library); JUnit4 + Robolectric + compose ui-test for Android

**Target Platform**: Linux server; modern browsers; Android 8+ (API 26–34)

**Project Type**: web service + web SPA + mobile app

**Performance Goals**: SERVER.md «Производительность» (500 000 transactions: cashflow < 1 s, search < 0.5 s, query < 1.5 s, changes tail < 0.3 s, import 10 000 rows < 5 s, p95 < 300 ms under 20×50 load)

**Constraints**: RSS < 300 MB; crash-safety under `kill -9`; several processes on one `DATA_DIR`; offline clients

**Scale/Scope**: ~30 requirement documents, ~200 endpoints, 22 screens per client

## Constitution Check

| Principle | How the plan complies |
|---|---|
| I. Server is source of truth | All rules in server; clients only replicate balance/budget math for offline display and reconcile via pull |
| II. Linearizable, crash-safe | One `BEGIN IMMEDIATE` transaction per mutation incl. journal/audit/outbox/idempotency; cross-process state only in SQLite (bus table, clock, rate hits, leases) |
| III. Exact arithmetic | BigInt-based `Rat` type; documented rounding helpers; floats only for IRR bisection |
| IV. Offline-first clients | Persistent store + op queue + push/pull + conflict banner + live WS in both clients |
| V. Contract-driven testing | Vitest HTTP tests on a temp `DATA_DIR`; web unit/UI tests; Robolectric Compose tests |

Gate result: PASS (re-checked after Phase 1 design: PASS).

## Project Structure

### Documentation (this feature)

```text
specs/001-family-budget/
├── plan.md, research.md, data-model.md, quickstart.md
├── contracts/ (http-api.md, ui-contract.md)
└── tasks.md
```

### Source Code (repository root)

```text
server/
├── src/
│   ├── main.ts            # start HTTP + WS, background loops
│   ├── app.ts             # request pipeline: CORS, JSON, auth, rate limit, idempotency, routing
│   ├── core/              # db.ts, http.ts (router/errors), auth.ts (JWT), clock.ts, money.ts (Rat), dates.ts, util.ts
│   ├── store/             # entity store: create/update/delete with seq, version, audit, outbox, bus
│   ├── domain/            # entity definitions + validation (account, category, transaction, budget, recurring,
│   │                      # rule, settlement, trade, loan, entity, ownership, asset, valuation, fundflow, vendor, bill, event)
│   ├── modules/           # REST route groups: households, members, sync, reports, import, billing, assistant,
│   │                      # audit, rules/search, bank, shared, webhooks, account, periods, query, invest, loans,
│   │                      # entities, assets, performance, payables, forecast, tax, accounting, documents, calendar, legal, testclock
│   └── live/              # WebSocket hub + bus poller
└── test/                  # Vitest integration tests (spawned in-process server, temp DATA_DIR)
web/
├── src/ (api.ts, store.ts, sync.ts, live.ts, calc.ts, App.tsx, screens/*.tsx)
└── test/
android/
├── app/src/main/java/com/devbench/budget/ (MainActivity.kt, data/*, sync/*, ui/*)
└── app/src/test/java/com/devbench/budget/ (Robolectric tests)
```

**Structure Decision**: three top-level projects as mandated by docs/SPEC.md; the server is split by
infrastructure (core/store/live) and by document (modules/) so that modules can be built in parallel.

## Key Design Decisions (summary; details in research.md)

1. **Synchronous handlers in one write transaction.** `node:sqlite` is synchronous, so a handler runs
   start-to-finish inside `BEGIN IMMEDIATE … COMMIT` without yielding; SQLite's file lock serializes
   writers across processes → linearizability, gap-free `seq`, exactly-once sync ops. Handlers that call
   external services (PayBill, OpenLedger, LLM) do network I/O outside the transaction and apply results
   in short transactions.
2. **Entity store.** Transactions live in table `txs` (indexed columns + JSON); other synchronizable
   entities in `ents` (JSON). Each row carries `seq` of its last change → `GET /changes` is a range scan.
   The audit table doubles as the history (column `seq`) for snapshots and undo.
3. **Cross-process coordination through SQLite**: `bus` table (live notifications, kicks) polled every
   100 ms; `meta.clock_offset` for test clock; `rate_hits` for rate limiting; webhook deliveries claimed
   with leases; scheduler idempotent by construction.
4. **Exact money**: `Rat` (BigInt numerator/denominator) and `roundHalfAway`, `roundHalfUp` helpers.
5. **Clients**: local store = server-shaped entity maps + op queue; local apply for optimistic UI; sync =
   push queue → pull changes → rebuild local state = server state + still-pending ops.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Separate `txs` table besides generic `ents` | 500 000-transaction performance budgets need indexed columns | Generic JSON table cannot meet search/report latency |

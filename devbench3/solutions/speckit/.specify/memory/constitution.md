<!--
Sync Impact Report
- Version change: 1.3.0 → 1.4.0 (MINOR: materially expanded II and VI for CHANGE4.md)
- Modified principles: II. Linearizable, Crash-Safe Persistence (server-managed records such as
  lease contracts that become synchronizable entities get version/seq/audit/live in the same
  transaction as their side effects; linearizable across processes); VI. Backward-Compatible
  Evolution and Data Migration (new per-record fields of existing records are derived by the
  migration without touching seq/journal/audit; such records enter the change journal only on
  their next change)
- Added sections: none
- Removed sections: none
- Follow-up TODOs: none
-->
# Family Budget Constitution

## Core Principles

### I. Server Is the Source of Truth
The server (`server/`) owns all domain rules from `docs/*.md`. Clients MUST NOT invent rules that
contradict the server; every client-side computation (balances, budget spent) MUST follow the same
rules and be reconciled to server state after sync. HTTP contracts (paths, JSON shapes, status and
error codes) in `docs/SERVER.md` and module docs are binding and MUST be matched exactly.
Rationale: hidden contract tests compare responses byte-for-byte against the documents.

### II. Linearizable, Crash-Safe Persistence
Every mutating request MUST execute inside a single SQLite `BEGIN IMMEDIATE` transaction that
also writes the change log (`seq`), audit record (hash chain), outgoing webhook events and the
idempotency record. All state lives in `DATA_DIR`; any success response MUST survive `kill -9`.
Several server processes on one `DATA_DIR` MUST behave as one: cross-process coordination
(live notifications, test clock, rate limits, scheduler, webhook delivery leases) goes through the
database, never through process memory alone.
When a change request turns a server-managed record into a synchronizable entity (e.g. lease
contracts in CHANGE4.md), each of its changes MUST bump its `version`, take the next `seq`, write
the change journal, the audit record and the live notification in the same transaction as the
side effects that caused it (posted entries), and MUST be idempotent under `Idempotency-Key` and
sync `(clientId, opId)` across processes. Changes that the document excludes (e.g. webhooks,
undo) MUST NOT be produced for it.
Rationale: linearizability, `seq` without gaps and exactly-once sync are acceptance criteria.

### III. Exact Money Arithmetic
Money is integer minor units. Conversions, shares, FIFO lots, loan schedules, ownership and tax
computations MUST use exact integer/BigInt rational arithmetic with the rounding mode the
document states (half away from zero unless specified otherwise). Floating point is allowed only
where a document explicitly prescribes it (IRR bisection in double precision). Rounding happens
only at the points a document names (e.g. `R(x)` half-up symmetric, rouble rounding of NDFL per
НК РФ ст. 52 п. 6); intermediate values stay exact fractions. Currency conversion between two
currencies uses the exact ratio of budget rates (`rate(X) ÷ rate(Y)`, base currency = 1) as a
fraction and rounds once per converted amount; amounts in any currency are integers with two
implied decimals. A missing rate is a `RATE_MISSING` error, never a silent fallback.
Present values (Σ P/(1+r)^i), lease liability schedules (interest, principal, closing) and
straight-line depreciation are computed over exact fractions (monthly rate = annual % / 1200) and
rounded only where the document applies `R(x)`.

### IV. Offline-First Clients
Web and Android clients MUST keep a persistent local store and an operation queue (SPEC §8):
changes made offline are visible immediately, survive restarts, are pushed then pulled on sync,
rejected operations are rolled back to server state and conflicts are surfaced (`sync-conflict`).
Clients keep a live WebSocket connection and pull on notification. UI test identifiers from
`docs/UI.md` (`data-testid` / `Modifier.testTag`) are a contract and MUST NOT be renamed.

### V. Contract-Driven Testing
Every module ships automated tests: server Vitest integration tests over real HTTP against a temp
`DATA_DIR` (line coverage ≥ 80 %), web Vitest + Testing Library (line coverage ≥ 70 %), Android
Robolectric Compose tests. All documented commands (`npm ci/build/lint/typecheck/test/coverage`,
`./gradlew assembleDebug lintDebug testDebugUnitTest`) MUST pass from a clean clone.

### VI. Backward-Compatible Evolution and Data Migration
The system is live: a new server version MUST start on a `DATA_DIR` written by the previous one
and keep every piece of data (users, tokens, entities with their `id`/`version`, books, custom
accounts, entries with `number`/`validDate`, closed years, change journal, `seq`/`cursor`, audit
chain). Migrations run automatically at startup inside one write transaction, are idempotent
(a second start changes nothing) and MUST NOT bump entity `version`, `seq`, the change journal or
the audit hash chain unless the change request says so. New per-record fields (e.g. entry line
`currency`/`currencyAmount`) are backfilled from existing data by such a migration; new built-in
accounts appear in existing books. New data sets introduced by a change request (e.g. lease
contracts of CHANGE3.md) start empty on an old `DATA_DIR`, need no rewrite of existing rows and
are included in `backup`/`restore` with references to the entries they posted. New fields of
existing records (e.g. lease `version` = 1 and `postedThrough`) are derived from stored data
without writing `seq`, the change journal or audit; such records appear in `GET H/changes` only
after their next real change. Derived results over old data (trial balances, income
statements, FEC, consolidation, depreciation schedules) MUST stay identical.
API changes are additive only: new fields and routes, no removed/renamed fields or changed
codes, so unchanged web/Android clients keep working. Existing behaviour from `docs/*.md` that
a change request does not mention stays as it was, and existing tests keep passing.
Rationale: hidden acceptance tests include old tests, new tests and a migration check on a
`DATA_DIR` filled by the previous version.

## Technology Stack & Constraints

- Server: Node 22, npm, TypeScript `strict`, `node:http` + `ws`, `node:sqlite` (WAL), Vitest, ESLint.
- Web: Vite, React, TypeScript `strict`, localStorage persistence, Vitest, ESLint.
- Android: Gradle wrapper 8.9, AGP 8.5.2, Kotlin 2.0.21, Compose BOM 2024.09.00 + Material 3,
  `com.devbench.budget`, compileSdk/targetSdk 34, minSdk 26, Robolectric 4.13.
- Performance budgets from `docs/SERVER.md` (500 000 transactions, RSS < 300 MB) are requirements:
  data stays on disk, large scans use SQL aggregation or streaming iteration.
- External services (PayBill, OpenLedger, LLM Messages API, webhook receivers) are unreliable:
  retries with idempotency keys and bounded backoff are mandatory.

## Development Workflow & Quality Gates

- Process: Spec Kit (constitution → specify → plan → tasks → implement); ambiguities are resolved
  from `docs/` without a human in the loop and recorded in the spec/plan.
- Before finishing: build, lint, typecheck, tests and coverage of all three parts pass locally.
- All work is committed to git at the end; generated artefacts (`node_modules`, `dist`, `build`,
  `data`, `coverage`) are not committed.

## Governance

This constitution supersedes ad-hoc practices. Amendments require updating this file with a
version bump (MAJOR: principle removal/redefinition; MINOR: new principle or section; PATCH:
wording) and a Sync Impact Report. Plans MUST include a Constitution Check against Principles I–VI;
any violation must be justified in the plan's Complexity Tracking table.

**Version**: 1.4.0 | **Ratified**: 2026-12-03 | **Last Amended**: 2026-12-11

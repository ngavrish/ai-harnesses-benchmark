# Feature Specification: Family Budget (server, web, Android)

**Feature Branch**: `001-family-budget` (work stays on the default branch)

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Family Budget: система семейного учёта финансов по docs/ — сервер, веб-клиент и Android-клиент с офлайн-синхронизацией, подписками, ассистентом и модулями Family Office."

The normative detail lives in `docs/*.md` (SPEC.md is primary). This specification restates the
user value, scope and acceptance outcomes; every numbered rule in the docs is a requirement of
this feature even when it is only referenced here.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Household bookkeeping (Priority: P1)

A family member registers, creates a household with a base currency, adds accounts, categories,
transactions (income/expense with splits, transfers across currencies), budgets with rollover,
recurring payments, exchange rates, CSV import, and sees balances and reports (cashflow, net worth,
categories). Members are invited as editor/viewer.

**Why this priority**: it is the core value; every other module builds on it.

**Independent Test**: via HTTP API only — register, create household, post data, compare balances,
budgets and reports with hand-computed values (docs/SPEC.md §1–7, docs/SERVER.md).

**Acceptance Scenarios**:

1. **Given** an account with opening balance 1000, **When** an expense of 250 is added, **Then** the account balance is 750.
2. **Given** a foreign-currency transaction without a rate, **When** cashflow is requested, **Then** the answer is `RATE_MISSING` naming the earliest missing currency/date.
3. **Given** a viewer, **When** they try to create anything, **Then** they get `FORBIDDEN`; a non-member gets `NOT_FOUND`.

---

### User Story 2 - Offline clients with sync, conflicts and live updates (Priority: P1)

The web and Android apps let a member work without network: changes are queued, visible at once,
survive restarts, are pushed and pulled when the server is reachable, conflicts are merged per field
and reported, and other members' changes appear within 5 s through live notifications.

**Why this priority**: offline-first is a defining product promise and has its own acceptance suite.

**Independent Test**: UI tests drive both clients by test ids (docs/UI.md) against a real server with
the network blocked and restored; API tests exercise `GET /changes` and `POST /sync` (SPEC §8).

**Acceptance Scenarios**:

1. **Given** the client is offline, **When** a transaction is created, **Then** it is listed, `sync-pending` shows 1 and after the network returns it reaches the server.
2. **Given** two clients editing different fields of one transaction, **When** both sync, **Then** both changes survive; same field → `merged` with conflict notice.
3. **Given** another member adds an account, **When** the live notification arrives, **Then** the list updates without pressing sync.

---

### User Story 3 - Subscriptions and AI assistant (Priority: P2)

The owner upgrades the household via PayBill checkout; webhooks (signed, out of order, repeated)
update the plan; limits are enforced everywhere. On paid plans members chat with an assistant that
reads finances through tools and proposes transactions that require explicit confirmation.

**Independent Test**: against a fake PayBill and a fake Messages-API LLM (docs/BILLING.md, ASSISTANT.md).

**Acceptance Scenarios**:

1. **Given** a free household with 5 accounts, **When** a 6th is created (REST or sync), **Then** `PLAN_LIMIT` with `limit: "accounts"`.
2. **Given** the LLM asks for `create_transaction`, **When** the user confirms the action, **Then** the transaction is created with the user's current rights.

---

### User Story 4 - Platform guarantees (Priority: P2)

Idempotency keys, rate limits, ETags, cursor pagination, household time zones, scheduler, test clock,
several server processes on one data directory, crash safety (`kill -9`, also mid sync batch),
audit hash chain, snapshots at any `seq`, undo (docs/PLATFORM.md, AUDIT.md).

**Independent Test**: start two server processes on one data dir, drive concurrent requests, kill -9, verify invariants.

**Acceptance Scenarios**:

1. **Given** a request with an `Idempotency-Key`, **When** it is repeated, **Then** the stored response is returned with `Idempotent-Replayed: true`.
2. **Given** a sync batch interrupted by kill -9, **When** the server restarts and the batch is resent, **Then** exactly the full batch is applied once.

---

### User Story 5 - Extended money features (Priority: P3)

Tags, rules and search (RULES.md); bank feeds (BANKFEED.md); shared expenses (SHARED.md); outgoing
webhooks (WEBHOOKS.md); ownership transfer, export, account deletion, backups (ACCOUNT.md); closed
periods and reconciliation (PERIODS.md); query builder (QUERY.md); investments (INVEST.md); loans
(LOANS.md); per-account access (ACCESS.md).

**Independent Test**: API-level scenario tests per module, including failing external services.

**Acceptance Scenarios**:

1. **Given** a closed period, **When** any path writes into it, **Then** `PERIOD_CLOSED` (batch paths skip).
2. **Given** a member restricted to one account, **When** they list transactions, **Then** only visible ones are returned and others behave as non-existent.

---

### User Story 6 - Family Office (Priority: P3)

Legal entities and ownership look-through, assets and private funds, account performance, payables
with approvals, cash forecast, RU/FR tax calculators, entity accounting with consolidation and FEC,
document vault, calendar with reminders, legal consultant and lawyer booking (ENTITIES, ASSETS,
PERFORMANCE, PAYABLES, FORECAST, TAX, ACCOUNTING, DOCUMENTS, CALENDAR, LEGAL), with screens 13–22.

**Independent Test**: API calculations compared against exact expected values; UI screens online only.

**Acceptance Scenarios**:

1. **Given** entity A owns 60 % of B which owns 50 % of C, **When** A's networth is requested, **Then** C's effective percent is `30.000000`.
2. **Given** a resident with main base 3 000 000 ₽, **When** NDFL is calculated, **Then** parts are 13 % on 2.4 M and 15 % on 0.6 M.

### Edge Cases

- Network drops in the middle of a sync; the same batch is resent (idempotent per `clientId/opId`).
- Webhooks from PayBill arrive duplicated, reordered, with stale versions or bad signatures.
- External services (PayBill, OpenLedger, LLM, webhook receivers) return 5xx/429 or reset connections after performing the operation.
- Monthly recurrence on the 31st, leap days, DST gaps/overlaps in calendar events.
- Catastrophic regex patterns must still match in linear time.
- Access restrictions change while a client holds a cursor → `RESYNC_REQUIRED`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST implement users, households, members and roles exactly as docs/SPEC.md §1 and SERVER.md.
- **FR-002**: System MUST store money as integer minor units and convert with exact half-away-from-zero rounding (SPEC §2).
- **FR-003**: System MUST validate and persist accounts, categories, transactions, budgets and recurring rules (SPEC §3) with the error codes of SPEC §4.
- **FR-004**: System MUST compute balances, budgets with rollover and the cashflow/networth/categories reports (SPEC §5).
- **FR-005**: System MUST generate recurring transactions idempotently (SPEC §6) and import CSV with duplicate detection (SPEC §7).
- **FR-006**: System MUST keep a per-household change journal with gap-free `seq`, pull/push sync with per-field merge and exactly-once ops (SPEC §8).
- **FR-007**: System MUST be linearizable per household, crash-safe and correct with several processes on one data directory (SPEC §9, PLATFORM §8).
- **FR-008**: System MUST notify live clients within 1 s of changes and billing updates.
- **FR-009**: System MUST implement PayBill subscriptions, webhooks and plan limits (BILLING.md).
- **FR-010**: System MUST implement the tool-using assistant over a Messages-API LLM with confirmation of actions and SSE (ASSISTANT.md).
- **FR-011**: System MUST implement idempotency keys, rate limits, ETags, pagination cursors, time zones, scheduler and test clock (PLATFORM.md).
- **FR-012**: System MUST implement the audit hash chain, snapshots and undo (AUDIT.md).
- **FR-013**: System MUST implement every module document: RULES, BANKFEED, SHARED, WEBHOOKS, ACCOUNT, PERIODS, QUERY, INVEST, LOANS, ACCESS, ENTITIES, ASSETS, PERFORMANCE, PAYABLES, FORECAST, TAX, ACCOUNTING, DOCUMENTS, CALENDAR, LEGAL.
- **FR-014**: Web and Android clients MUST implement all screens and identifiers of docs/UI.md, offline queue, conflict notice, live refresh, paywall and billing flows.
- **FR-015**: Each part MUST provide the documented build/lint/typecheck/test/coverage commands passing from a clean clone.

### Key Entities

- **User / Household / Member**: identity, household with base currency, time zone, closed period, autoRecurring; member role and account/entity access.
- **Account, Category, Transaction, Budget, RecurringRule, Rule, Settlement, Trade, Loan, Entity, Ownership, Asset, Valuation, Fundflow, Vendor, Bill, Event**: synchronizable entities with id, version and change-journal entries.
- **Rate, Price**: dated values used for conversion and valuation.
- **Subscription**: last known PayBill state per household.
- **Audit entry, Change record**: immutable journals.
- **Conversation/Message/Action**: assistant history and pending confirmations.
- **Webhook subscription / delivery**, **Bank link**, **Document version**, **Books / Journal entry**, **Consultation / Booking**.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A 10 000-row CSV import completes in under 5 seconds, also when the household holds 500 000 transactions.
- **SC-002**: Cashflow over 120 months with 500 000 transactions answers in under 1 second; search in under 0.5 s; query builder in under 1.5 s.
- **SC-003**: 20 parallel clients × 50 mixed requests: 95 % answer in under 300 ms, no server errors; memory stays below 300 MB.
- **SC-004**: After any forced termination no acknowledged change is lost and no operation is applied twice.
- **SC-005**: Changes by another member appear in an open client within 5 seconds without user action.
- **SC-006**: All documented commands succeed from a clean clone; automated line coverage ≥ 80 % (server) and ≥ 70 % (web).

## Assumptions

- No human is available for clarification; ambiguities are resolved from docs/ by choosing the reading most consistent with the rest of the documents.
- External services are reached only through the configured base URLs (fakes in tests).
- "Restricted access to entities" mentioned as ACCESS.md §3 in ENTITIES.md is the `entities` list defined in DOCUMENTS.md §4.
- Family Office screens are online-only and require no offline queue.

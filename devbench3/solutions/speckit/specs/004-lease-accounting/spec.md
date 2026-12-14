# Feature Specification: Lessee lease accounting (ФСБУ 25/2018)

**Feature Branch**: `004-lease-accounting`
**Created**: 2026-12-09
**Status**: Draft
**Input**: User description: "Изменение требований №3 по docs/CHANGE3.md: аренда у арендатора (ФСБУ 25/2018) — договоры аренды, график, остаток обязательства, модификация, проведение, backup/restore, миграция."

The binding source is `docs/CHANGE3.md` (norms as of 2026-12-09: ФСБУ 25/2018 п. 12–17, 19, 23, 26, 37;
ПБУ 3/2006). Everything not mentioned there stays as in `docs/ACCOUNTING.md`, `docs/SPEC.md`, `docs/CHANGE.md`,
`docs/CHANGE2.md` and the other documents. Clients (web, Android) are unchanged.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Existing data survives the upgrade (Priority: P1)

The operator starts the new server on a data directory written by the previous version (with currency
sub-accounts, currency entry lines, dividends, fixed assets, revaluations). Everything is preserved; there are no
lease contracts; every previous report is identical; restarting changes nothing.

**Why this priority**: The system is live; data loss or silent changes are unacceptable.

**Independent Test**: Fill a data directory with the previous version, start the new one, compare read endpoints
and raw rows (versions, change journal, `seq`, audit chain) before/after; restart and compare again.

**Acceptance Scenarios**:

1. **Given** an old data directory, **When** the new server starts, **Then** entries, chart (incl. currency sub-accounts), reports, FEC, dividends, depreciation schedules, versions, `seq`/`cursor` are unchanged.
2. **Given** an old data directory, **Then** `GET .../leases` for ru books returns `[]`.

---

### User Story 2 - Register a lease and see its schedule (Priority: P1)

An editor of `ru` books registers a lease contract (right-of-use asset account under 01, liability under 76, cash
under 51/52, start date, term, monthly payment, annual discount rate). The server computes the initial lease
liability as the present value of payments and a full schedule: interest, payment, principal, closing balance
and straight-line depreciation of the right-of-use asset in book currency.

**Independent Test**: Create a lease, read it, its schedule and the liability split at different dates.

**Acceptance Scenarios**:

1. **Given** RUB books, **When** a lease of 12 × 10 000.00 at 12 % is created, **Then** `initialLiability` = R(Σ P/1.01^i) and the schedule has 12 rows ending with closing 0.
2. **Given** a liability currency sub-account in USD and a cash account in another currency, **Then** `VALIDATION`.
3. **Given** a USD lease with no USD rate on the start date, **Then** schedule/liability → `422 RATE_MISSING`.
4. **Given** a date D, **Then** liability = closing of the last row ≤ D, short-term = principal due within 12 months (capped), long-term = rest.
5. **Given** `fr` books → `422 UNSUPPORTED`; no books → `404`; viewer writing → `403`.

---

### User Story 3 - Post lease entries (Priority: P1)

The editor posts everything due through a date: recognition (Д ППА / К обязательство) and, per payment date,
interest (Д 91.02), payment (Д обязательство / К касса/банк) and depreciation (Д 91.02 / К 02), converted at the
payment-date rate for foreign-currency leases. Repeated calls post only new items.

**Independent Test**: Post through several dates; check entries, `entryId` in the schedule, error ordering.

**Acceptance Scenarios**:

1. **Given** unposted items, **When** posting through D, **Then** entries are created by date, lease creation order, recognition first.
2. **Given** a missing rate / non-leaf account / closed year, **Then** `RATE_MISSING` / `ACCOUNT_NOT_LEAF` / `YEAR_CLOSED` in that order and nothing is created.
3. **Given** a row whose all pairs are 0 in book currency, **Then** it is posted without an entry (`entryId` null).

---

### User Story 4 - Modify a lease (Priority: P2)

At a payment date with exactly the rows up to it posted, the editor changes payment, rate and total term. The
liability is remeasured; the difference is booked against the right-of-use asset (gain to 91.01 beyond the
carrying amount); the remaining schedule and depreciation are recomputed.

**Independent Test**: Post through d_j, modify, check the modification entry, `modifications` and the schedule.

**Acceptance Scenarios**:

1. **Given** rows 1..j posted, **When** modified at d_j with a higher payment, **Then** Δ > 0 is booked Д ППА / К обязательство and rows j+1.. use the new terms.
2. **Given** a decrease larger than the carrying amount, **Then** the excess goes to К 91.01.
3. **Given** a date that is not a payment date, `j ≥ n` or `termMonths ≤ j` → `VALIDATION`; rows posted ≠ 1..j → `409 LEASE_PERIODS`.

---

### User Story 5 - Backup and restore (Priority: P2)

Backups contain lease contracts with modifications and references to posted entries; restore recreates them.

### Edge Cases

- `annualRate` "0" → PV = P × m; interest 0.
- Day clamping: start 2026-01-31 → payment dates 02-28, 03-31, 04-30, …
- Early payoff: once `opening + interest < P`, the payment equals the balance; later rows are zeros.
- Liability date before `startDate` → all zeros.
- Reversal of lease entries is ordinary and does not affect the schedule.
- Modification with Δ = 0 or Δb = 0 → no entry, `entryId` null, still recorded.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Leases exist only for `ru` books; `fr` → `422 UNSUPPORTED` on every lease route; no books / invisible entity → `404`; viewers → `403` on writes.
- **FR-002**: Create validates `name` (1–100, like entry `label`), `assetAccount` (leaf under 01), `liabilityAccount` (leaf under 76), `cashAccount` (leaf under 51 or 52) with currency equal to the lease currency V (currency of the liability account), `startDate`, `termMonths` 1–600, `payment` > 0, `annualRate` `^\d{1,2}(\.\d{1,4})?$`; any violation → `VALIDATION`.
- **FR-003**: `initialLiability` = R(PV(payment, annualRate/1200, termMonths)) computed exactly.
- **FR-004**: Schedule rows per CHANGE3 §2 (interest R(opening × r), last-row full payoff, min(P, …) otherwise), `rouCost` = R(initialLiability × k(V→B, startDate)), straight-line depreciation; `entryId` per row.
- **FR-005**: Liability balance/short-term/long-term per CHANGE3 §2; missing/invalid date → `VALIDATION`; missing rate for `rouCost` → `RATE_MISSING` on schedule and liability.
- **FR-006**: Modification per CHANGE3 §3 with check order VALIDATION → LEASE_PERIODS → RATE_MISSING → ACCOUNT_NOT_LEAF → YEAR_CLOSED; atomic.
- **FR-007**: Posting per CHANGE3 §4 with check order VALIDATION → RATE_MISSING → ACCOUNT_NOT_LEAF → YEAR_CLOSED; atomic; idempotent re-run.
- **FR-008**: Backup/restore field `leases` (creation order) with modifications and posted entry references.
- **FR-009**: Old data directories start without leases and with all previous data and reports unchanged; no version/seq/journal/audit changes.
- **FR-010**: Lease contracts cannot be changed (except modification) or deleted.

### Key Entities

- **Lease**: id, entity, name, three accounts, currency V, start date, original term/payment/rate, initial liability, ordered modifications.
- **Modification**: date (payment date d_j), new payment/rate/total term, remeasured liability L', difference Δ, entry id; internally the row index j and the signed right-of-use asset change.
- **Posted item**: per lease, recognition (index 0) or schedule row k → entry id or none.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100 % of previous-version data and reports are identical after upgrade; second start is a no-op.
- **SC-002**: Schedules, liabilities and entries match the reference formulas exactly (integer minor units) on random scenarios.
- **SC-003**: Every failing lease request leaves the data unchanged.
- **SC-004**: All documented commands (build, lint, typecheck, test, coverage) pass from a clean clone.

## Assumptions

- Error order for writes: entity/books (404) → `fr` (`UNSUPPORTED`) → role (`403`) → body.
- `rouCost` and schedule depreciation are recomputed on read from current rates; each modification stores the
  posted right-of-use change (`+Δb` or `−min(Δb, CA)`) so later carrying amounts match the posted entries.
- For foreign-currency leases a rate is required for every posted item date (recognition: startDate; row: startDate
  for `rouCost`, then d_k), checked in posting order; missing → `RATE_MISSING` with `currency`/`date` (V first, then B).
- In modification, `k(V→B, date)` is required whenever V ≠ B; `rouCost` (rate at startDate) is needed only when Δ < 0.
- A recognition with `rouCost` = 0 writes no entry (pairs with zero book amounts are skipped) and counts as posted.
- `GET .../leases/{lid}` with an unknown id → `404`.
- Backup shape: each lease JSON plus `posted: [{"n","entryId"}]` (n = 0 recognition) and internal modification
  fields (`j`, `assetChange`); restore remaps entry ids via the restored entries.

# Feature Specification: Foreign-currency accounting, FX revaluation, presentation-currency consolidation

**Feature Branch**: `003-fx-accounting-consolidation`
**Created**: 2026-12-07
**Status**: Draft
**Input**: User description: "Implement docs/CHANGE2.md: foreign-currency sub-accounts, entry lines in currency (currency/currencyAmount), currency balances, FX revaluation (ru ПБУ 3/2006, fr PCG écarts de conversion with provision and extourne), new fr built-in accounts, consolidation in presentation currency with translation differences and equity-method associates, access/backup, migration of DATA_DIR from previous version."

The binding source is `docs/CHANGE2.md` (norms as of 2026-12-04: ПБУ 3/2006 п. 7, 11, 13; PCG art. 420-5…420-7,
942-47, 946-66, 947-76; CGI art. A47 A-1). Everything not mentioned there stays as in `docs/ACCOUNTING.md`,
`docs/SPEC.md`, `docs/ENTITIES.md`, `docs/CHANGE.md` and the other documents.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Existing data survives the upgrade (Priority: P1)

The operator starts the new server on a data directory written by the previous version (including dividends,
fixed assets with posted periods, residence). All data is preserved; every existing entry line now reports
`currency` = book currency and `currencyAmount` = line amount; `fr` books gain six new built-in accounts; all
derived reports over old data are identical; entity versions, change journal and `seq` are untouched.

**Why this priority**: The system is live; data loss or silent changes are unacceptable.

**Independent Test**: Fill a data directory with the previous version, start the new one, compare all read
endpoints and raw tables before/after (ignoring only the documented additions); restart and compare again.

**Acceptance Scenarios**:

1. **Given** old entries, **When** the new server starts, **Then** every line has `currency` (book currency) and `currencyAmount` (= debit or credit), and number/validDate/reversalOf are unchanged.
2. **Given** old `fr` books, **Then** the chart contains `1515`, `476`, `477`, `666`, `6865`, `766`; old custom accounts have no `currency` field.
3. **Given** old data, **Then** trial balance, income statement, FEC, consolidation (without `currency`), dividends, fixed-asset schedules are byte-identical to the previous version.
4. **Given** an already migrated directory, **When** started again, **Then** nothing changes.

---

### User Story 2 - Book operations in foreign currency (Priority: P1)

An editor creates a foreign-currency sub-account (e.g. `52.01` in USD for a RUB book, `5121` in USD for an EUR
book) and posts entries giving amounts in that currency; the server converts each line to the book currency at
the budget rate on the entry date and keeps both amounts. Currency balances per sub-account are available.

**Independent Test**: Set rates, create a currency sub-account, post entries, read entries/chart/currency balances.

**Acceptance Scenarios**:

1. **Given** RUB books and rate USD=90.5 on D, **When** a line of 100.00 USD is posted on `52.01`(USD), **Then** it is stored with `currency:"USD"`, `currencyAmount:10000`, `debit: 905000`.
2. **Given** a missing rate, **Then** `422 RATE_MISSING` with `currency`/`date`; nothing is created.
3. **Given** a converted amount rounding to 0, **Then** `VALIDATION`.
4. **Given** a currency sub-account with a wrong parent, a currency equal to the book currency, or a malformed currency, **Then** `VALIDATION`.
5. **Given** a reversed currency entry, **Then** the reversal copies currency/currencyAmount and book amounts without reconversion.
6. **Given** a closed `fr` year, **Then** FEC fills `Montantdevise`/`Idevise` for lines in foreign currency.

---

### User Story 3 - Revalue foreign-currency items (Priority: P1)

At a reporting date the editor runs FX revaluation: each currency sub-account's balance is restated at the closing
rate and differences are booked — `ru` to other income/expenses (91.01/91.02) in one entry; `fr` at 31 December,
cash (512) to 766/666, receivables/payables/loans to 476/477 with a provision 6865/1515 for unrealised losses and
an extourne entry on 1 January of the next year.

**Acceptance Scenarios**:

1. **Given** a `ru` USD sub-account with a positive difference, **Then** one `OD` entry `FX<date>` with `Д <acc> / К 91.01`.
2. **Given** `fr` and a date other than 31.12, **Then** `422 NOT_YEAR_END`.
3. **Given** `fr` with 401/411 differences, **Then** entry 1 contains 476/477 lines and the 6865/1515 provision for Σ476, and entry 2 (1 January next year) reverses the non-512 pairs.
4. **Given** a revaluation already made at that date, **When** repeated, **Then** zero differences and no entries.
5. **Given** a closed year (or closed next year for fr extourne), **Then** `409 YEAR_CLOSED` and nothing is created.
6. **Given** a viewer, **Then** `403`.

---

### User Story 4 - Consolidate in a presentation currency, with associates (Priority: P2)

The owner consolidates a group whose entities keep books in different currencies, choosing a presentation currency.
Income-statement and equity lines are translated at the rate of their dates, other balances at the closing rate;
translation differences per entity are reported; minority interests include them; entities outside the perimeter
with ≥ 20 % effective interest are shown by the equity method.

**Acceptance Scenarios**:

1. **Given** all books in the parent currency and no `currency` parameter, **Then** the response equals the previous version plus `currency`, `translation: []`, `totalTranslation: 0`, `associates`, `totalAssociates`.
2. **Given** a subsidiary in USD and parent in RUB, **Then** consolidation no longer fails with `CONSOLIDATION_MISMATCH`, and translation differences are computed.
3. **Given** a missing rate, **Then** `422 RATE_MISSING` with the earliest missing date (ties → smaller currency).
4. **Given** an entity outside the perimeter with 30 % effective interest and books, **Then** it appears in `associates` with equity and share.

### Edge Cases

- `currency` parameter malformed → `VALIDATION`; same as books currency → unchanged results.
- Currency sub-account under a non-allowed parent (e.g. `51`) → `VALIDATION`; under an allowed parent with entries → `IN_USE` (existing rule).
- Revaluation where a target account (91.01, 766, 476 …) has custom sub-accounts → `ACCOUNT_NOT_LEAF` with the first account in line order.
- Lines in old entries without stored currency fields (pre-migration) are still served correctly.
- Backup/restore round-trip keeps sub-account currency and line currency fields.
- `currency-balances` without/with invalid `date` → `VALIDATION`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Conversion factor `k(X→Y,D)` = rate(X,D) / rate(Y,D) as exact fraction (base currency rate 1, latest rate ≤ D); X=Y → 1; missing → `RATE_MISSING` (X checked before Y).
- **FR-002**: Custom chart accounts accept optional `currency` (3 uppercase letters, ≠ book currency, built-in root among ru 52/58/60/62/66/67/76, fr 164/401/411/455/512); returned only for currency sub-accounts; immutable.
- **FR-003**: Lines on currency sub-accounts take amounts in the sub-account currency; stored book amount = R(amount × k(V→B, D)); zero → `VALIDATION`. All other lines carry `currency` = book currency and `currencyAmount` = amount — including system-generated entries (closing, dividends, depreciation).
- **FR-004**: Entry checks order: `VALIDATION` → `RATE_MISSING` → `UNBALANCED` (book currency) → `YEAR_CLOSED`.
- **FR-005**: Reversal copies currency fields and book amounts without reconversion.
- **FR-006**: Trial balance, income statement, VAT, year closing use book amounts as before.
- **FR-007**: FEC: `Montantdevise` = currencyAmount (format `1234,50`) and `Idevise` = currency for lines whose currency differs from book currency; otherwise empty.
- **FR-008**: `GET currency-balances?date=D` returns per currency sub-account with lines ≤ D: `currencyBalance`, `bookBalance`, ordered by code.
- **FR-009**: `POST fx-revaluation {date}` computes revalued balances and posts entries per ru/fr rules of CHANGE2 §4, with validation order date → NOT_YEAR_END (fr) → RATE_MISSING → ACCOUNT_NOT_LEAF → YEAR_CLOSED; atomic; viewers 403.
- **FR-010**: New `fr` built-in accounts 1515, 476, 477, 666, 6865, 766 in all books.
- **FR-011**: Consolidation accepts optional `currency` (presentation currency); mismatch only on missing books or framework difference; current-rate translation as per CHANGE2 §5; new fields `currency`, `translation`, `totalTranslation`, `associates`, `totalAssociates`; minority includes translation difference; RATE_MISSING selection: earliest date then smaller currency.
- **FR-012**: Backup/restore keeps sub-account currency and line currency fields.
- **FR-013**: Startup migration backfills line currency fields, idempotently, without touching versions, change journal, seq or audit.

### Key Entities

- **Currency sub-account**: custom chart account with an immutable foreign `currency`.
- **Entry line**: adds `currency` and `currencyAmount` (amount in line currency; 0 for revaluation lines on currency sub-accounts).
- **Revaluation result**: per account `currencyBalance`, `bookBalance`, `revalued`, `difference`; created entry ids.
- **Consolidation translation / associate**: per-entity translation difference; equity-method associate with interest, equity, share.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100 % of previous-version data and derived reports are identical after upgrade (verified by migration test), and a second start changes nothing.
- **SC-002**: All documented examples of CHANGE2 (conversion, revaluation ru/fr, consolidation with translation) produce exactly the documented amounts (exact fractions, single rounding).
- **SC-003**: Unchanged web and Android clients keep passing their test suites against the new server.
- **SC-004**: All documented commands (build, lint, typecheck, test, coverage) pass from a clean clone.

## Assumptions

- Revaluation lines are not subject to partner logic (`partnerId` null); the extourne entry has `reversalOf: null` and does not block later `reverse` of entry 1.
- For revaluation, "accounts" includes all currency sub-accounts having lines ≤ date even if both balances are zero.
- Currency sub-account allowed-parent check uses the built-in root (the built-in account the code extends; for fr the longest built-in prefix).
- Consolidation translation groups for excluded lines use (`code`, `partnerId`); intercompany pairs are then summed from translated group amounts.
- The equity of associates uses all lines on equity accounts by the associate's framework (no elimination); interest from effective shares with ownerships active on 31.12.
- Clients ignore unknown fields; no client changes are required.

# Feature Specification: Dividends through the ownership chain, depreciation, tax residence

**Feature Branch**: `002-dividends-depreciation-residence`
**Created**: 2026-12-04
**Status**: Draft
**Input**: User description: "Change request №1 from docs/CHANGE.md: entity tax residence field, new built-in accounts (ru 02; fr 2813, 442, 457, 6811), dividends through ownership chain with withholding (RU NK / FR CGI) and payer/recipient entries, fixed assets with depreciation schedules (ru monthly, fr prorata 360-day) and posting, access/backup integration, and migration of existing DATA_DIR from the previous version."

The binding source is `docs/CHANGE.md` (norms as of 2026-12-04); everything not mentioned there stays as in
`docs/ENTITIES.md`, `docs/ACCOUNTING.md`, `docs/ACCESS.md`, `docs/ACCOUNT.md` and the other documents.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Existing data survives the upgrade (Priority: P1)

A family office already uses the previous version. The operator replaces the server binary and starts it on the
same data directory. Everything they had (users, sessions, entities, ownerships, books, custom accounts, entries,
closed years, change history, sync cursors) is still there and unchanged; entities now show a tax residence derived
from their books; the new built-in accounts appear in existing charts.

**Why this priority**: The system is live; losing or altering data is unacceptable.

**Independent Test**: Fill a data directory with the previous version, start the new one on it, compare every
read endpoint (entities, ownerships, books, chart, entries, trial balance, income statement, consolidation,
changes, audit) before/after; start a second time and compare again.

**Acceptance Scenarios**:

1. **Given** an entity with `ru` books, **When** the new server starts, **Then** the entity has `residence = "RU"` with the same `version`, and `seq`, the change journal and the audit chain are unchanged.
2. **Given** an entity with `fr` books / without books, **Then** `residence` is `"FR"` / `null`.
3. **Given** existing `ru`/`fr` books, **Then** the chart contains `02` / `2813`, `442`, `457`, `6811`, and trial balances, income statements and consolidation of old data are identical.
4. **Given** the server was already migrated, **When** it starts again, **Then** nothing changes.

---

### User Story 2 - Declare and pay dividends (Priority: P1)

The owner of the budget declares a dividend of a company with books. The system finds the direct owners on the
date, computes each one's gross share, withholding tax per Russian Tax Code or French CGI, net amounts, and posts
the payer's accrual/payment entries and the corporate recipients' receipt entries in one atomic step.

**Why this priority**: Core new business value of the change.

**Independent Test**: Create entities, ownerships, books and profit; POST a dividend; verify response amounts,
`basis`, and the created entries in payer and recipient books.

**Acceptance Scenarios**:

1. **Given** an `ru` LLC in RUB with retained earnings on `84` owned 60 % by a resident individual and 40 % by a resident LLC with RUB books, **When** the owner posts a dividend, **Then** the individual gets `ndfl` 13 % (progressive 13/15 % cumulative per year, rounded to roubles), the LLC gets `profit_tax` 0 % or 13 % depending on the ≥ 50 % / 365-day holding test, OD and BQ entries are created at the payer and a BQ receipt entry at the corporate recipient.
2. **Given** a `fr` SAS with profit on `120`/`106`, **When** dividends are declared in 2026 to a French resident individual, **Then** withholding is `pfnl` 12.8 % and `social` 18.6 % (17.2 % in 2025); `D 120` takes as much as its credit balance allows and `D 106` the rest.
3. Errors are reported in the documented order: `VALIDATION`, `UNSUPPORTED` (currency), `UNSUPPORTED_YEAR` (fr, year < 2025), `NO_OWNERS`, `INSUFFICIENT_PROFIT` (with `available`), `RESIDENCE_REQUIRED` (with `entityId`), `YEAR_CLOSED`, `ACCOUNT_NOT_LEAF` (with `account`); on any error nothing is created.
4. **Given** dividends exist, **When** anyone who can see the entity lists them, **Then** they are ordered by date then creation.

---

### User Story 3 - Fixed assets and depreciation (Priority: P2)

An editor registers a fixed asset (building, equipment) in an entity's books, looks at its depreciation schedule
and periodically posts depreciation up to a date; repeated posting only adds new periods.

**Why this priority**: Needed for correct accounts, independent of dividends.

**Independent Test**: Create an asset, GET its schedule (ru monthly / fr pro-rata), POST depreciation twice and
verify entries and schedule `entryId` links.

**Acceptance Scenarios**:

1. **Given** an `ru` asset cost 1 000 000, life 3 months, in service 2026-01-15, **Then** the schedule has periods `2026-02`, `2026-03`, `2026-04` with amounts 333 333, 333 334, 333 333 and month-end dates.
2. **Given** a `fr` asset in service 2026-04-10 with 24 months life, **Then** periods are `2026` (base 261 days), `2027` (360), `2028` (99 days) with `date` = 31 Dec.
3. **When** depreciation is posted through a date, **Then** one OD entry per non-zero period (`D 91.02 / K 02` or `D 6811 / K 2813`, pieceRef `AM<period>`) is created in date order; a second call creates only new periods; a closed year → `YEAR_CLOSED`, non-leaf account → `ACCOUNT_NOT_LEAF`, nothing created.

---

### User Story 4 - Tax residence of an entity (Priority: P2)

Users set an entity's tax residence (ISO country code) when creating it, via PATCH or via sync, so that withholding
can be determined.

**Independent Test**: create/patch/sync with `"RU"`, `null`, invalid values.

**Acceptance Scenarios**:

1. **When** an entity is created without `residence`, **Then** it is `null`.
2. **When** `residence` is `"ru"`, `"RUS"`, `1` or `""`, **Then** `400 VALIDATION`.

### Edge Cases

- Recipient's shares below 100 % in total: the remainder is not distributed.
- Several ownership rows of the same owner active on the date are summed into one recipient line.
- `gross` rounding to 0 (tiny amount): zero lines are not written; an entry with no lines is not created.
- `net = 0` for a recipient: no BQ payment line and no recipient entry.
- Recipient without books, with books in another currency, or an individual: no recipient entry.
- Reversal of dividend entries does not change NDFL of later dividends.
- Depreciation periods with zero amount are marked posted without an entry (`entryId: null`).
- Restricted members (ACCESS.md) get `404` for routes of entities they cannot see; viewers get `403` on writes.
- Backups taken before the change (without `fixedAssets`/`dividends`) still restore.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Entity MUST have field `residence`: two uppercase Latin letters (ISO 3166-1 alpha-2 format) or `null`, default `null`, settable on create, PATCH and sync; anything else → `VALIDATION`.
- **FR-002**: Built-in charts MUST include ru `02` and fr `2813`, `442`, `457`, `6811` for all books including existing ones; custom sub-account rules apply to them.
- **FR-003**: `POST H/entities/{id}/dividends` (budget owner only) MUST compute recipients, gross, withholding, net, basis and create entries exactly per CHANGE.md §3, checking errors in the documented order, atomically.
- **FR-004**: NDFL for resident individuals MUST be cumulative per calendar year over all dividends of `ru` payers of the budget in creation order, using gross values stored with each dividend.
- **FR-005**: `GET H/entities/{id}/dividends` MUST list dividends of the payer by `date`, then creation order. Dividends are immutable.
- **FR-006**: `POST/GET H/entities/{id}/fixed-assets` (write: editor/owner) MUST create/list assets in creation order with validation of name, account (leaf under `01`/`213`), cost and useful life.
- **FR-007**: `GET …/fixed-assets/{aid}/schedule` MUST return the ru monthly or fr pro-rata 360-day schedule with exact rounding `R(cost × c_k / N) − R(cost × c_{k−1} / N)`, cumulative, net book value and posted entry id.
- **FR-008**: `POST H/entities/{id}/depreciation {"through"}` MUST post all not-yet-posted periods with `date ≤ through`, ordered by date then asset creation, atomically, with `YEAR_CLOSED` / `ACCOUNT_NOT_LEAF` checks.
- **FR-009**: Visibility follows books (ACCESS.md): invisible entity → `404`; viewer → `403` on writes.
- **FR-010**: Backup MUST include `fixedAssets` and `dividends` (creation order); restore MUST recreate them with references to posted periods and entries remapped to the new ids.
- **FR-011**: On first start on a previous-version data directory the server MUST migrate: keep all data, set `residence` from books (`ru`→`RU`, `fr`→`FR`, else `null`) without touching `version`, `seq`, change journal or audit; repeated starts change nothing.
- **FR-012**: Existing web and Android clients MUST keep working unchanged (only additive response fields).

### Key Entities

- **Entity** (extended): + `residence`.
- **Dividend**: payer entity, date, amount (per 100 % capital), pieceRef, recipients (entity, percent, gross, withholding list, net, basis), totals, created entry ids.
- **Fixed asset**: entity, name, asset account, cost, in-service date, useful life in months; posted periods with their entry id (or none).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100 % of data written by the previous version is readable after the upgrade with identical values (except the added `residence`), and a second start produces no change.
- **SC-002**: All dividend and depreciation figures match hand calculations from CHANGE.md to the minor unit in all documented scenarios.
- **SC-003**: All previously passing automated tests and all documented build/lint/test commands still pass.
- **SC-004**: Any rejected dividend or depreciation request leaves books unchanged (0 partial entries).

## Assumptions

- `residence` is checked by format only (two uppercase Latin letters), as the document defines it.
- When `residence` is omitted on update/undo, the stored value is kept (undo of a pre-migration change does not clear it).
- NDFL cumulative base `B` includes gross of all earlier-created dividends of `ru` payers to the same recipient with a `date` in the same calendar year, regardless of the recipient's residence at that time.
- The ≥ 50 % holding test sums all the recipient's direct ownership rows in the payer active on each day.
- The "year closed" check for recipients covers only recipients that would receive an entry (non-individual, books in the payer's currency, `net > 0`).
- Lines with amount 0 are never written; an entry with no lines is not created and not listed in `entryIds`.
- Fixed-asset `account` that is not a leaf under `01`/`213` → `VALIDATION` (like entry lines).
- Fixed-asset and dividend routes require the entity's books (`404` otherwise), including GET routes.
- Dividends, fixed assets and their postings are not synchronizable entities (no change journal entries), like books and entries.

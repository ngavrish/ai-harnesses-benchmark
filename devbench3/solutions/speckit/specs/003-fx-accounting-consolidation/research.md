# Research: CHANGE2 design decisions

1. **Rate ratio** — Decision: `k(X→Y,D) = Rat(micro(X,D), micro(Y,D))` using the existing `RateTable`
   (base currency → 1 000 000 micro). Rationale: rates are stored as exact micro-units, so the ratio is exact.
   Missing: check X then Y → `RATE_MISSING {currency,date}`.
2. **Storage of sub-account currency** — Decision: nullable column `acc_chart.currency`, added by migration via
   `ALTER TABLE` when absent (fresh DBs get it from `CREATE TABLE`). Alternative: side table — rejected, more joins.
3. **Line currency fields** — Decision: stored inside the existing `lines` JSON; `insertEntry` fills defaults
   (book currency, amount) so closing, dividends and depreciation need no changes; `rowToEntry` also defaults
   missing fields defensively. Migration backfills all existing rows once.
4. **Entry check order** — structural validation of all lines → rates for currency lines in line order (first
   missing wins) → zero converted amount `VALIDATION` → `UNBALANCED` → `YEAR_CLOSED`.
5. **Currency sub-account root** — ru: the built-in part before `.NN`; fr: the longest built-in prefix. Allowed
   roots are the lists in CHANGE2 §2. Currency format checked before DUPLICATE together with `name`; root check after
   the code format check.
6. **Revaluation** — accounts = currency sub-accounts with any line ≤ date (incl. zero balances); rates required
   for each account even when balance is 0; lines on currency sub-accounts get `currencyAmount: 0`. fr extourne
   only if entry 1 has 476/477 lines; provision 6865/1515 for Σ476 of entry 1 (not reversed).
7. **Consolidation** — per-line translation for P&L/equity roots (incl. eliminated lines), group translation
   for others (remaining by code, eliminated by (code, partner)); `S_e` sums all translated amounts; rates
   gathered in a `Missing` collector (earliest date, then smaller currency); associates via effective shares
   (ownerships active on 31.12), outside the perimeter, live, with books, interest ≥ 20 %.
8. **Backup** — chart items carry `currency` when set; entry lines carry the two fields (old backups without
   them default to book currency / amount).

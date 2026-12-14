# Data Model: CHANGE2

- **ChartAccount** (`acc_chart`): `code`, `name`, `ord`, **`currency` TEXT NULL** (immutable; only for custom
  accounts under ru 52/58/60/62/66/67/76, fr 164/401/411/455/512; ≠ book currency). JSON: `currency` key present
  only when non-null.
- **EntryLine** (in `acc_entries.lines`): `account`, `debit`, `credit` (book currency), `label`, `partnerId`,
  **`currency`** (line currency), **`currencyAmount`** (amount in line currency; `0` for revaluation lines on
  currency sub-accounts).
- **Built-in fr accounts** added: `1515`, `476`, `477`, `666`, `6865`, `766`.
- **Revaluation** (not stored; result of POST): `{date, accounts:[{account,currency,currencyBalance,bookBalance,
  revalued,difference}], entryIds}`; entries carry `pieceRef` `FXYYYYMMDD`.
- **Migration `acc-line-currency`**: add column if missing; for each entry row, add missing line fields from
  its books' currency; marker `migration:acc-line-currency` in `meta`.

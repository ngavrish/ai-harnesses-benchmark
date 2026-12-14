# API contract additions (CHANGE2)

- `POST H/entities/{id}/chart {"code","name","currency"?}` → 201 `{"code","name","custom":true[,"currency"]}`;
  `GET .../chart` items include `currency` only for currency sub-accounts.
- `POST H/entities/{id}/entries` lines on currency sub-accounts: `debit`/`credit` in sub-account currency.
  Every line in responses: `{"account","debit","credit","label","partnerId","currency","currencyAmount"}`.
  Errors in order: `VALIDATION` → `RATE_MISSING {currency,date}` → `UNBALANCED {difference}` → `YEAR_CLOSED`.
- `GET H/entities/{id}/currency-balances?date=D` → `[{"account","currency","currencyBalance","bookBalance"}]`.
- `POST H/entities/{id}/fx-revaluation {"date"}` → 200 `{"date","accounts":[...],"entryIds":[...]}`; errors
  `VALIDATION`, `422 NOT_YEAR_END` (fr), `422 RATE_MISSING`, `422 ACCOUNT_NOT_LEAF {account}`, `409 YEAR_CLOSED`,
  `403` viewer.
- `GET H/entities/{id}/fec` — `Montantdevise`/`Idevise` filled for foreign-currency lines.
- `GET H/consolidation?parentId&year&currency?` → previous fields + `"currency"`, `"translation":[{"entityId",
  "amount"}]`, `"totalTranslation"`, `"associates":[{"entityId","interest","equity","share"}]`, `"totalAssociates"`.
- Backup/restore: `books[].chart[].currency`, `entries[].lines[].currency/currencyAmount`.

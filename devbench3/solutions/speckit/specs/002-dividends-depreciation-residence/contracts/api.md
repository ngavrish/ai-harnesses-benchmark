# API contract (additions; H = /api/households/{hid})

| Method | Path | Who | Success |
|---|---|---|---|
| POST/PATCH | H/entities[/{id}] | editor/owner | + `residence` |
| POST | H/entities/{id}/dividends `{"date","amount","pieceRef"}` | owner | 201 dividend |
| GET | H/entities/{id}/dividends | member seeing entity | 200 list by date, creation |
| POST | H/entities/{id}/fixed-assets `{"name","account","cost","inServiceDate","usefulLifeMonths"}` | editor/owner | 201 asset |
| GET | H/entities/{id}/fixed-assets | member | 200 list (creation order) |
| GET | H/entities/{id}/fixed-assets/{aid}/schedule | member | 200 rows |
| POST | H/entities/{id}/depreciation `{"through"}` | editor/owner | 200 `{"entries":[...]}` |

Errors: `400 VALIDATION`, `403 FORBIDDEN`, `404 NOT_FOUND` (entity invisible / no books / unknown asset),
`409 YEAR_CLOSED`, `422 UNSUPPORTED`, `422 UNSUPPORTED_YEAR`, `422 NO_OWNERS`, `422 INSUFFICIENT_PROFIT {available}`,
`422 RESIDENCE_REQUIRED {entityId}`, `422 ACCOUNT_NOT_LEAF {account}`.
Backup: `fixedAssets` (each with `posted:[{"period","entryId"}]`), `dividends`.
Full rules: docs/CHANGE.md §§1–6.

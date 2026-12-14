# API contract (H = /api/households/{hid})

| Route | Result |
|---|---|
| `POST H/entities/{id}/leases` | 201 lease |
| `GET H/entities/{id}/leases` | 200 [lease] (creation order) |
| `GET H/entities/{id}/leases/{lid}` | 200 lease / 404 |
| `GET H/entities/{id}/leases/{lid}/schedule` | 200 {currency, initialLiability, rouCost, rows} / 422 RATE_MISSING |
| `GET H/entities/{id}/leases/{lid}/liability?date=D` | 200 {currency, balance, shortTerm, longTerm} / 400 / 422 |
| `POST H/entities/{id}/leases/{lid}/modify` | 200 lease / 400 / 409 LEASE_PERIODS / 422 RATE_MISSING, ACCOUNT_NOT_LEAF / 409 YEAR_CLOSED |
| `POST H/entities/{id}/leases/post` | 200 {entries} / 400 / 422 RATE_MISSING, ACCOUNT_NOT_LEAF / 409 YEAR_CLOSED |

All: fr books → 422 UNSUPPORTED; no books → 404; viewer writes → 403.
Lease JSON: `{"id","entityId","name","assetAccount","liabilityAccount","cashAccount","currency","startDate","termMonths","payment","annualRate","initialLiability","modifications":[{"date","payment","annualRate","termMonths","liability","difference","entryId"}]}`.
Backup: `leases` array.

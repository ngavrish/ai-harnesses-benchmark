# Contracts: change request №4

## Lease JSON (POST/GET/list/modify, sync `entity`, changes `data`, audit, snapshot)
`{"id","entityId","name","assetAccount","liabilityAccount","cashAccount","currency","startDate","termMonths","payment","annualRate","initialLiability","modifications":[...],"version":1,"postedThrough":null}`

## GET H/changes
`{"seq":N,"entity":"lease","id":"<uuid>","deleted":false,"data":<lease>}` — latest state, filtered by
legal-entity access.

## POST H/sync, entity "lease"
- `create`: `{"opId","entity":"lease","action":"create","id":"<uuid>","data":{"entityId","name","assetAccount","liabilityAccount","cashAccount","startDate","termMonths","payment","annualRate"}}`
  → `{"opId","status":"applied","entity":<lease v1>}` or `{"opId","status":"rejected","code":"NOT_FOUND|UNSUPPORTED|VALIDATION|ID_TAKEN|FORBIDDEN","entity":<lease|null>}`
- `update`/`delete` → `rejected VALIDATION`, `entity` = current lease or `null`.

## GET H/snapshot?seq=N
Adds `"leases":[<lease>...]` (state after change N, creation order).

## POST H/undo {seq of lease change} → 400 VALIDATION.

## backup
`leases[]` items additionally carry `version`, `postedThrough` (plus internal `posted`).

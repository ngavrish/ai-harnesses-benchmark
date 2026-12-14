# Data model: change request №4

## Lease contract (`fo_leases.data` JSON)
CHANGE3 fields (`id, entityId, name, assetAccount, liabilityAccount, cashAccount, currency, startDate,
termMonths, payment, annualRate, initialLiability, modifications[]`) plus:
- `version` — integer ≥ 1; 1 on create/restore/migration; +1 on modify and on each `leases/post` call
  that posted ≥ 1 position of the contract.

API representation (`leaseJson`) appends `version` and `postedThrough`:
- `postedThrough` — `max(date)` over `fo_lease_posted` rows of the contract (`n = 0` → `startDate`,
  `n = k` → `startDate + k months`), or `null`.

## Change-journal mirror (`ents`, `type = 'lease'`)
`(hid, 'lease', id, ord = fo_leases.ord, seq, version, deleted = 0, data = API representation)` —
upserted at every lease change. Absent for migrated contracts until their next change.

## Audit
`entity: "lease"`, `action: create|update`, `source: rest|sync`, `before`/`after` — API representation
(`before = null` on create), `seq` set.

## State transitions
`create (v1)` → `update` (modify | post) → … ; never deleted.

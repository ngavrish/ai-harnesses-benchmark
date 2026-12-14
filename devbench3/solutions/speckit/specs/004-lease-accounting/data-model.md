# Data Model: Lessee lease accounting

## Lease (`fo_leases.data` JSON; `hid`, `id`, `entity_id`, `ord`)
- id, entityId, name (1–100), assetAccount (leaf ⊂ 01), liabilityAccount (leaf ⊂ 76), cashAccount (leaf ⊂ 51|52),
  currency V (liability account currency or book currency; cash currency must equal V), startDate,
  termMonths (1–600), payment (>0), annualRate (string `^\d{1,2}(\.\d{1,4})?$`), initialLiability.
- modifications[]: date, payment, annualRate, termMonths, liability (L'), difference (Δ), entryId,
  internal: j (row index of date), assetChange (+Δb or −min(Δb, CA), book currency).
- Immutable except appending modifications; no delete.

## Posted item (`fo_lease_posted`: hid, lease_id, n, entry_id)
- n = 0 recognition, n = k schedule row; entry_id NULL when posted without entry.

## Derived
- Schedule rows {n,date,opening,interest,payment,principal,closing,depreciation,entryId}; rouCost.
- Liability {currency,balance,shortTerm,longTerm}.

## Migration
- None beyond table creation; previous data untouched.

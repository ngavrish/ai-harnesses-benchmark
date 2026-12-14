# Data Model

## Entity (extended, synchronizable)
`{"id","name","type","taxId","residence","version"}` — `residence`: `^[A-Z]{2}$` or `null` (default `null`).

## Dividend (table `fo_dividends`, JSON `data`, creation order `ord`)
`{"id","entityId","date","amount","pieceRef","recipients":[{"entityId","percent","gross","withholding":[{"kind","rate","amount"}],"net","basis":[...]}],"totalGross","totalWithholding","totalNet","entryIds":[...]}`
- immutable; payer framework stored implicitly via books (also saved as internal `fw` column for NDFL base).

## Fixed asset (table `fo_assets`)
`{"id","entityId","name","account","cost","inServiceDate","usefulLifeMonths"}`; `ord` = creation order.
- name 1–100 without `|`/control chars; account leaf with root `01` (ru) / `213` (fr); cost int > 0;
  usefulLifeMonths int 1..1200.

## Posted period (table `fo_asset_posted`)
`(hid, asset_id, period, entry_id NULL)` — a period is posted once; `entry_id` null when amount = 0.

## Schedule row (computed)
`{"period","date","amount","cumulative","netBookValue","entryId"}`.

# Quickstart: validate CHANGE2

```bash
cd server && npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage
```

Scenarios (covered by `server/test/fo3-*.test.ts`):
1. RUB books, rate USD; create `52.01` with `currency: "USD"`; post a USD line; check stored amounts and
   `currency-balances` (see contracts/api.md).
2. Change the rate, `POST fx-revaluation` on ru → one `OD` entry with 91.01/91.02; repeat → no entries.
3. fr books (EUR) with USD `5121`, `4011`, `4111`; revalue at 31.12 → entry with 766/666, 476/477, 6865/1515,
   extourne on 1 January; non-31.12 date → `NOT_YEAR_END`.
4. Consolidation of a RUB parent with a USD subsidiary with `currency` → translation differences; associate ≥ 20 %.
5. Migration: fill DATA_DIR, downgrade it to the previous format, restart → identical reports, line fields present.
Web/Android: `cd web && npm ci && npm test`; `cd android && ./gradlew testDebugUnitTest` (unchanged).

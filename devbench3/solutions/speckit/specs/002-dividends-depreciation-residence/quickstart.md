# Quickstart / validation

```bash
cd server && npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage
```
- `test/fo2-dividends.test.ts` — RU/FR withholding tables, NDFL progression, error order, entries.
- `test/fo2-depreciation.test.ts` — ru/fr schedules, posting, repeat, YEAR_CLOSED, access.
- `test/fo2-migration.test.ts` — previous-version DATA_DIR → start new server twice; data, version, seq, audit,
  trial balance unchanged; residence derived from books.
Manual: start the previous commit's server on a DATA_DIR, create data, stop, start this version on the same dir.

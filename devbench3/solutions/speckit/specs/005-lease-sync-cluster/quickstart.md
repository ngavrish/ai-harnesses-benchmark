# Quickstart: validate change request №4

```bash
cd server && npm ci && npm run build && npm run lint && npm run typecheck && npm test && npm run coverage
```

Scenarios (covered by `server/test/fo5-lease-sync.test.ts`):
1. Create ru books, custom leaf accounts; `POST .../leases` → `version 1`, `postedThrough null`; `GET H/changes?since=<before>` has one `lease` record; `GET H/audit` last entry `entity lease, action create, source rest`.
2. `POST .../leases/post {"through"}` → one `update` change per lease, `version 2`, `postedThrough` = last posted date; second identical call → no new seq.
3. `POST .../modify` → `version` +1; `POST H/undo` with that seq → 400.
4. `POST H/sync` create lease with client UUID → `applied`; repeat → same result; update → `rejected VALIDATION`.
5. Snapshot `leases`; backup/restore → `create` changes.

Migration: `server/test/fo5-migration.test.ts` builds a CHANGE3-era DATA_DIR (lease JSON without
`version`) and checks `seq`, audit and changes are untouched, GET shows `version 1`.

Cluster: `server/test/multiprocess.test.ts` runs two processes and fires concurrent `leases/post` / `modify`.

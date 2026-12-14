# Research: change request №1

All points resolved from docs (no human in the loop).

1. **Migration mechanism** — Decision: `registerMigration(name, fn)` in `core/db.ts`; `openDb` runs pending
   migrations in the same `BEGIN IMMEDIATE` transaction as schema creation, recording `migration:<name>` in `meta`.
   Each migration is also idempotent by itself (only rows lacking `residence` are touched).
   Rationale: two processes may start on one DATA_DIR; the write lock serialises them. Alternatives: version
   column per table (heavier), migrating lazily on read (would leak into responses inconsistently).
2. **Residence migration without version/seq/audit changes** — Decision: rewrite `ents.data` JSON in place
   (`UPDATE ents SET data = ?`) for `type='entity'`, including deleted rows; do not call `commit()`.
   Value from `acc_books.framework`. Rationale: CHANGE.md §6.
3. **Undo/sync of entity with pre-migration audit images** — Decision: `normalize` keeps `before.residence` when
   input lacks the key, so undo of an old change does not wipe the migrated value.
4. **residence validation** — format `^[A-Z]{2}$` (document defines alpha-2 as two uppercase Latin letters).
5. **New built-in accounts** — static `BUILTIN` table; no existing custom code can collide (ru customs are
   `<builtin>.NN`; fr customs had to start with an older built-in code, none is a prefix of/under the new ones),
   so old trial balances are unchanged.
6. **Dividend storage** — table `fo_dividends(hid, id, entity_id, ord, data)`; NDFL base computed from stored
   recipients' `gross` (reversals do not affect it).
7. **Holding test ≥ 50 % for 366 days** — iterate days from `date − 365` to `date`, summing active direct
   ownership rows of the recipient in the payer (Rat). Cheap at expected sizes.
8. **Rounding** — `R` = `Rat.roundHalfAway()`; `Rr(x)` = `100 × floor(x/100 + 1/2)` in kopecks.
9. **Restore references** — entries restore part records old→new entry id map on the restore ctx; the new
   backup parts (registered after `entries`) translate `entryIds` and posted-period `entryId`s; entity ids are
   already remapped globally by `remap()`.
10. **Error codes** — add `NO_OWNERS`, `INSUFFICIENT_PROFIT`, `RESIDENCE_REQUIRED`, `ACCOUNT_NOT_LEAF` as 422.

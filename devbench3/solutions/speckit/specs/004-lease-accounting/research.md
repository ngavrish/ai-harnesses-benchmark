# Research: Lessee lease accounting

1. **PV computation** — Decision: closed form with q = N/D, N = 1200·10⁴ + a, D = 1200·10⁴ (annualRate = a/10⁴ %):
   PV = P·D·(N^m − D^m) / ((N − D)·N^m); r = 0 → P·m. Rationale: identical to Σ P/q^i exactly; avoids 600
   rational additions with huge gcds. Alternative: iterative Rat sum (slow).
2. **rouCost on read** — Decision: recompute from current rates on every read/post (doc says RATE_MISSING on
   GET schedule). Modifications store the signed ROU change actually booked so CA stays consistent with entries.
3. **Effective schedule** — Decision: build rows iteratively: original terms, then each modification replaces
   rows j+1.. with opening L', rate r', payment P', total term n', depreciation over CA' with m = n' − j.
4. **Rates in posting** — Decision: per item in posting order, rates needed: recognition k(startDate);
   row k(startDate) (rouCost) then k(d_k); only when V ≠ B. First missing → RATE_MISSING (V then B).
5. **Access order** — 404 (entity/books) → UNSUPPORTED (fr) → 403 (viewer writes) → body checks.
6. **Migration** — new tables only, created by `registerSchema`; nothing to backfill; no version/seq changes.
7. **Backup** — part `leases`: contract JSON + internal modification fields + `posted`; entry ids remapped through
   `ctx.entryIdMap` (entries part restored first).

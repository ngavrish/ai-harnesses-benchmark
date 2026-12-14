#!/usr/bin/env python3
"""Перепрогон только миграции: PHASE=3 PREV=<repo2> python3 mig_only.py <repo> <outdir> — обновляет MIG в <outdir>/gates.json."""
import os, sys, json
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gate3.py")).read().split("\nt0 = time.time()")[0]
exec(compile(src, "gate3.py", "exec"))
try:
    d = fresh("server", "server"); run("npm ci && npm run build", d, "server_build_only", 1800)
    migration({"dir": d})
finally:
    for p in PROCS: kill(p)
gp = os.path.join(out, "gates.json"); g = json.load(open(gp))
g.setdefault(MIG + "_old", g.get(MIG)); g[MIG] = R[MIG]; json.dump(g, open(gp, "w"), indent=1, ensure_ascii=False)
print(MIG, R[MIG].get("passed"), R[MIG].get("total"), R[MIG].get("failed"))
shutil.rmtree(os.path.join(out, "work"), ignore_errors=True)

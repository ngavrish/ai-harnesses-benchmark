#!/usr/bin/env python3
"""Собственные тесты сервера: NREP повторов (стабильность) + NMUT мутантов (один seed для всех). Мутанты, ломающие типы (tsc), исключаются у всех.
   python3 runmut.py <repo> <outdir>"""
import os, sys, json, re, random, shutil, subprocess, time
repo, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]); os.makedirs(out, exist_ok=True)
N = int(os.environ.get("NMUT", "40")); REP = int(os.environ.get("NREP", "3"))
d = os.path.join(out, "work"); shutil.rmtree(d, ignore_errors=True)
subprocess.run(["rsync", "-a", "--exclude", "node_modules", "--exclude", "dist", "--exclude", "coverage", "--exclude", "data", repo + "/server/", d + "/"], check=True)
log = open(os.path.join(out, "mut.log"), "a")
def sh(cmd, timeout=900):
    t = time.time()
    try: rc = subprocess.run(cmd, cwd=d, shell=True, stdout=log, stderr=subprocess.STDOUT, timeout=timeout, env={**os.environ, "CI": "1"}).returncode
    except subprocess.TimeoutExpired: rc = 124
    return rc, round(time.time() - t)
sh("npm ci", 1800); log.flush()
RJ = os.path.join(out, "r.json")
def tests():
    if os.path.exists(RJ): os.remove(RJ)
    rc, s = sh(os.environ.get("TWRAP", "") + f"npm test -- --reporter=json --outputFile={RJ}")
    failed, passed = set(), 0
    try:
        for tf in json.load(open(RJ)).get("testResults", []):
            for a in tf.get("assertionResults", []):
                nm = tf["name"].replace(d, "") + " > " + a["fullName"]
                if a["status"] == "passed": passed += 1
                elif a["status"] == "failed": failed.add(nm)
    except (OSError, ValueError): pass
    return rc, s, passed, failed
RES = os.environ.get("RESUME") and os.path.exists(os.path.join(out, "mut.json"))
res = json.load(open(os.path.join(out, "mut.json"))) if RES else {"baseline": [], "mutants": [], "invalid": 0}
flaky = set(x for b in res["baseline"] for x in b["failed"]); skip = len(res["mutants"]) + res["invalid"] if RES else 0
save = lambda: json.dump(res, open(os.path.join(out, "mut.json"), "w"), indent=1)
for i in range(0 if RES else REP):
    rc, s, p, f = tests(); res["baseline"].append({"rc": rc, "sec": s, "passed": p, "failed": sorted(f)}); flaky |= f
    log.write(f"\n### baseline {i}: rc={rc} passed={p} failed={len(f)} sec={s}\n"); log.flush(); save()
OPS = [(r"===", "!=="), (r"!==", "==="), (r" <= ", " < "), (r" >= ", " > "), (r" < ", " <= "), (r" > ", " >= "), (r" && ", " || "), (r" \|\| ", " && "), (r"\btrue\b", "false"), (r"\bfalse\b", "true")]
sites = []
for root, dirs, files in os.walk(os.path.join(d, "src")):
    dirs[:] = sorted(x for x in dirs if x not in ("test", "tests", "__tests__"))
    for fn in sorted(files):
        if not fn.endswith(".ts") or re.search(r"\.(test|spec)\.ts$", fn) or fn.endswith(".d.ts"): continue
        p = os.path.join(root, fn); off = 0
        for ln in open(p).read().split("\n"):
            s = ln.strip()
            if not (s.startswith("//") or s.startswith("*") or s.startswith("import ") or s.startswith("type ") or s.startswith("interface ")):
                for k, (pat, rep) in enumerate(OPS):
                    for m in re.finditer(pat, ln): sites.append((os.path.relpath(p, d), off + m.start(), off + m.end(), k))
            off += len(ln) + 1
sites.sort(); random.Random(20261214).shuffle(sites); res["sites_total"] = len(sites)
for (rel, a, b, k) in sites:
    if len(res["mutants"]) >= N: break
    if skip: skip -= 1; continue
    p = os.path.join(d, rel); orig = open(p).read(); open(p, "w").write(orig[:a] + OPS[k][1] + orig[b:])
    trc, _ = sh("npx tsc -p tsconfig.build.json --noEmit", 600)
    if trc != 0: open(p, "w").write(orig); res["invalid"] += 1; continue
    rc, s, pp, f = tests(); new = sorted(f - flaky)
    killed = bool(new) or (rc != 0 and pp == 0)
    res["mutants"].append({"file": rel, "line": orig[:a].count("\n") + 1, "op": f"{OPS[k][0]}->{OPS[k][1]}", "killed": killed, "rc": rc, "sec": s, "newly_failed": new[:5]})
    open(p, "w").write(orig); log.write(f"\n### mutant {rel}:{orig[:a].count(chr(10)) + 1} killed={killed} sec={s}\n"); log.flush(); save()
k = sum(1 for m in res["mutants"] if m["killed"]); res["score"] = round(k / max(1, len(res["mutants"])), 3); res["flaky"] = sorted(flaky); save()
shutil.rmtree(d, ignore_errors=True); print("MUT", os.path.basename(os.path.dirname(repo)), f"killed {k}/{len(res['mutants'])}", "invalid", res["invalid"], "flaky", len(flaky))

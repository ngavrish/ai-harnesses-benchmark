#!/usr/bin/env python3
"""Перепрогон отдельных API-наборов: python3 suites_only.py <repo|REF> <outdir> suite1,suite2 — обновляет их в <outdir>/gates.json."""
import os, sys, json
suites = sys.argv[3].split(","); sys.argv = sys.argv[:3]; isref = sys.argv[1] == "REF"
if isref: sys.argv[1] = "/tmp"
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gate3.py")).read().split("\nt0 = time.time()")[0]
exec(compile(src, "gate3.py", "exec"))
try:
    FAKES_PORT = free_port(); globals()["FAKES_PORT"] = FAKES_PORT
    start(f"node --experimental-strip-types {HID}/fakes/fakes.ts", HID, "fakes", {"PORT": str(FAKES_PORT)}); wait_http(f"http://127.0.0.1:{FAKES_PORT}/health", 15)
    port = free_port(); base = f"http://127.0.0.1:{port}"
    if isref: start(f"node --experimental-strip-types {HID}/ref-server/server.ts", HID, "ref_only", {"PORT": str(port), **({"PHASE": "5"} if "change5" in suites else {"PHASE": "4"} if "change4" in suites else {"PHASE": "3"} if "change3" in suites else {"PHASE": "2"} if "change" in suites else {}), **fakes_env()})
    else:
        d = fresh("server", "server"); run("npm ci && npm run build", d, "server_build_only", 1800)
        data = os.path.join(out, "scratch", "data-only"); shutil.rmtree(data, ignore_errors=True)
        start("npm start", d, "server_run_only", {"PORT": str(port), "DATA_DIR": data, **fakes_env()})
    wait_http(base + "/api/health", 15); hook(base)
    for g in suites:
        if g == "cluster":   # как cluster() в gate3.py: sync, concurrency, live, platform (P0|P1[01]) через балансировщик на двух процессах
            p2port = free_port(); start("npm start", d, "server_run2_cl", {"PORT": str(p2port), "DATA_DIR": data, **fakes_env()}); wait_http(f"http://127.0.0.1:{p2port}/api/health", 15)
            lport = free_port(); start("node --experimental-strip-types fuzz/lb.ts", os.path.join(HID, "api"), "lb_cl", {"PORT": str(lport), "BACKENDS": f"{base},http://127.0.0.1:{p2port}"})
            lbase = f"http://127.0.0.1:{lport}"; wait_http(lbase + "/api/health", 10); hook(lbase); ok_all = True; det = {}
            for suite in ("sync", "concurrency", "live", "platform"):
                run(f"npx vitest run tests/{suite}.test.ts" + (" -t 'P0|P1[01]'" if suite == "platform" else ""), os.path.join(HID, "api"), f"cluster_{suite}", 1200, {"BASE": lbase, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "OUT_JSON": f"{out}/scratch/cluster_{suite}.json"})
                rr = {a["title"].split(" ")[0]: a["status"] == "passed" for tf in (json.load(open(f"{out}/scratch/cluster_{suite}.json")).get("testResults", []) if os.path.exists(f"{out}/scratch/cluster_{suite}.json") else []) for a in tf.get("assertionResults", []) if a["status"] in ("passed", "failed")}; pp = sum(1 for v in rr.values() if v); det[suite] = f"{pp}/{len(rr)}"; ok_all &= len(rr) > 0 and pp == len(rr)
            gate("cluster", ok_all, **det); continue
        if g == "cluster5":   # второй процесс на том же DATA_DIR + балансировщик (как cluster() в gate3.py)
            p2port = free_port(); start("npm start", d, "server_run2_only", {"PORT": str(p2port), "DATA_DIR": data, **fakes_env()}); wait_http(f"http://127.0.0.1:{p2port}/api/health", 15)
            lport = free_port(); start("node --experimental-strip-types fuzz/lb.ts", os.path.join(HID, "api"), "lb_only", {"PORT": str(lport), "BACKENDS": f"{base},http://127.0.0.1:{p2port}"})
            lbase = f"http://127.0.0.1:{lport}"; wait_http(lbase + "/api/health", 10); hook(lbase)
            run("npx vitest run tests5", os.path.join(HID, "api"), "cluster5", 1200, {"BASE": lbase, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "OUT_JSON": f"{out}/scratch/cluster5.json"}); ratio("cluster5", vitest(f"{out}/scratch/cluster5.json"))
            continue
        if g in ("fuzz", "fuzz2"):
            rport = free_port(); start(f"node --experimental-strip-types {HID}/ref-server/server.ts", HID, f"ref_{g}", {"PORT": str(rport), "PHASE": os.environ.get("PHASE", "5"), **fakes_env()}); wait_http(f"http://127.0.0.1:{rport}/api/health", 15); hook(f"http://127.0.0.1:{rport}")
            NO = {"fuzz": ("300", "150"), "fuzz2": ("120", "90")}[g]
            run(f"node --experimental-strip-types fuzz/{g}.ts", os.path.join(HID, "api"), g, 2400, {"BASE": base, "REF": f"http://127.0.0.1:{rport}", "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "N": NO[0], "OPS": NO[1], "OUT": f"{out}/scratch/{g}.json"})
            try: f = json.load(open(f"{out}/scratch/{g}.json")); gate(g, f["passed"] == f["total"], passed=f["passed"], total=f["total"], rate=round(f["passed"] / f["total"], 3), failed=f["failed"][:20])
            except (OSError, ValueError, KeyError): gate(g, False, error="NOT_RUN")
            continue
        if g == "fuzz4":
            rport = free_port(); start(f"node --experimental-strip-types {HID}/ref-server/server.ts", HID, "ref_f4", {"PORT": str(rport), "PHASE": os.environ.get("PHASE", "4"), **fakes_env()}); wait_http(f"http://127.0.0.1:{rport}/api/health", 15); hook(f"http://127.0.0.1:{rport}")
            run("node --experimental-strip-types fuzz/fuzz4.ts", os.path.join(HID, "api"), "fuzz4", 2400, {"BASE": base, "REF": f"http://127.0.0.1:{rport}", "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "N": "80", "OPS": "60", "OUT": f"{out}/scratch/fuzz4.json", **({"SEEDS": os.environ["SEEDS"]} if os.environ.get("SEEDS") else {})})
            try: f4 = json.load(open(f"{out}/scratch/fuzz4.json")); gate("fuzz4", f4["passed"] == f4["total"], passed=f4["passed"], total=f4["total"], rate=round(f4["passed"] / f4["total"], 3), failed=f4["failed"][:20], sample=[x["why"][:300] for x in f4["details"][:3]])
            except (OSError, ValueError, KeyError): gate("fuzz4", False, error="NOT_RUN")
            continue
        run("npx vitest run tests2" if g == "change" else "npx vitest run tests3" if g == "change3" else "npx vitest run tests4" if g == "change4" else "npx vitest run tests5" if g == "change5" else f"npx vitest run tests/{g}.test.ts", os.path.join(HID, "api"), g, 1200, {"BASE": base, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "OUT_JSON": f"{out}/scratch/{g}.json"}); ratio(g, vitest(f"{out}/scratch/{g}.json"))
finally:
    for p in PROCS: kill(p)
gp = os.path.join(out, "gates.json")
if os.path.exists(gp):
    g = json.load(open(gp))
    for s in suites: g.setdefault(s + "_old", g.get(s)); g[s] = R[s]
    json.dump(g, open(gp, "w"), indent=1, ensure_ascii=False)
shutil.rmtree(os.path.join(out, "work"), ignore_errors=True)

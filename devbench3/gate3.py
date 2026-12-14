#!/usr/bin/env python3
"""Гейты devbench3 (Family Budget v3: + AI-ассистент, подписки PayBill, live, конкурентность). Одинаковые для всех инструментов.
  python3 gate3.py <repo> <outdir>
Главная оценка — доли пройденных скрытых проверок: api, sync, fuzz, web_e2e, web_offline, android_e2e, android_offline,
плюс durability (kill -9) и perf. Гейты не обрываются на первом FAIL. Каждый шаг — на чистой копии (rsync без артефактов).
Итог — <outdir>/gates.json."""
import json, os, re, shutil, subprocess, sys, time, glob, socket, signal, urllib.request
import xml.etree.ElementTree as ET
HERE = os.path.dirname(os.path.abspath(__file__)); HID = os.path.join(HERE, "hidden")
sys.path.insert(0, HERE)
import gate_extra as X  # pw_results, vitest_results, hygiene, files, loc
repo, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
os.makedirs(os.path.join(out, "scratch"), exist_ok=True)
PHASE = os.environ.get("PHASE", "1"); PREV = os.environ.get("PREV")
MIG = {"3": "migration3", "4": "migration4", "5": "migration5"}.get(PHASE, "migration")
R = {"repo": repo, "phase": PHASE, "started": time.strftime("%F %T")}
PROCS = []
FAKES_PORT = None
def fakes_env():
    f = f"http://127.0.0.1:{FAKES_PORT}"
    return {"PAYBILL_URL": f, "PAYBILL_KEY": "pb_test_key", "PAYBILL_WEBHOOK_SECRET": "whsec_test_secret", "LLM_BASE_URL": f, "LLM_API_KEY": "llm_test_key", "LLM_MODEL": "claude-test",
            "OPENLEDGER_URL": f, "OPENLEDGER_KEY": "ol_test_key", "TEST_CLOCK": "1"}
def hook(base):
    http("POST", f"http://127.0.0.1:{FAKES_PORT}/__paybill/config", {"webhookUrl": base + "/api/billing/webhook"})

def run(cmd, cwd, name, timeout=1200, env=None):
    t = time.time()
    with open(os.path.join(out, name + ".log"), "w") as f:
        f.write(f"$ {cmd}\n"); f.flush()
        try: rc = subprocess.run(cmd, cwd=cwd, shell=True, stdout=f, stderr=subprocess.STDOUT, timeout=timeout, env={**os.environ, **(env or {})}).returncode
        except subprocess.TimeoutExpired: rc = 124; f.write("\nTIMEOUT\n")
    return rc, int(time.time() - t)
def fresh(name, sub=""):
    d = os.path.join(out, "work", name); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    ex = ["node_modules", "dist", ".git", "build", ".gradle", ".kotlin", "local.properties", "test-results", "playwright-report", "/data", "coverage"]
    src = os.path.join(repo, sub)
    if not os.path.isdir(src): return None
    subprocess.run(["rsync", "-a", *sum([["--exclude", e] for e in ex], []), src + "/", d + "/"], check=True)
    return d
def gate(name, ok, **kw): R[name] = {"pass": bool(ok), **kw}; print(f"GATE {name}: {'PASS' if ok else 'FAIL'} {json.dumps(kw, ensure_ascii=False)}", flush=True)
def ratio(name, res, ids=None):
    if ids is not None: res = {k: res.get(k, False) for k in ids}
    p = sum(1 for v in res.values() if v); tot = len(res)
    gate(name, tot > 0 and p == tot, passed=p, total=tot, rate=round(p / tot, 3) if tot else 0, failed=sorted(k for k, v in res.items() if not v)[:25] or ([] if tot else ["NOT_RUN"]))
def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p
def start(cmd, cwd, name, env=None):
    f = open(os.path.join(out, name + ".log"), "a")
    p = subprocess.Popen(cmd, cwd=cwd, shell=True, stdout=f, stderr=subprocess.STDOUT, env={**os.environ, **(env or {})}, start_new_session=True)
    PROCS.append(p); return p
def kill(p, sig=signal.SIGTERM):
    try: os.killpg(p.pid, sig)
    except ProcessLookupError: pass
    try: p.wait(10)
    except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL)
def wait_http(url, timeout):
    t = time.time()
    while time.time() - t < timeout:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status < 500: return round(time.time() - t, 1)
        except Exception: time.sleep(0.3)
    return None
def http(method, url, body=None, token=None, headers=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={**({"Content-Type": "application/json"} if body is not None else {}), **({"Authorization": f"Bearer {token}"} if token else {}), **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=10) as r: t = r.read().decode(); return r.status, json.loads(t) if t else None
    except urllib.error.HTTPError as e: t = e.read().decode(); return e.code, (json.loads(t) if t else None)
def vitest(json_path):
    res = {}
    try:
        for tf in json.load(open(json_path)).get("testResults", []):
            for a in tf.get("assertionResults", []): res[a["title"].split(" ")[0]] = a["status"] == "passed"
    except (OSError, ValueError): pass
    return res
def coverage(d, name, need):
    rc, _ = run("npm run coverage", d, name + "_cov", 1800)
    try: pct = json.load(open(os.path.join(d, "coverage", "coverage-summary.json")))["total"]["lines"]["pct"]
    except (OSError, ValueError, KeyError, TypeError): pct = None
    gate(name + "_coverage", rc == 0 and isinstance(pct, (int, float)) and pct >= need, rc=rc, lines_pct=pct, need=need)
def rss_mb(pgid):
    tot = 0
    for st in glob.glob("/proc/[0-9]*/stat"):
        try:
            f = open(st).read().rsplit(")", 1)[1].split()
            if int(f[2]) == pgid: tot += int(f[21]) * os.sysconf("SC_PAGE_SIZE")
        except (OSError, ValueError, IndexError): pass
    return round(tot / 2**20)
def upgrade(base, tok, H, plan="family"):
    st, ck = http("POST", H + "/billing/checkout", {"plan": plan, "successUrl": "http://app.test/ok", "cancelUrl": "http://app.test/no"}, tok)
    if st != 200: return False
    http("POST", f"http://127.0.0.1:{FAKES_PORT}/__paybill/checkout/{ck['url'].split('/checkout/')[1]}/complete", {})
    for _ in range(100):
        st, b = http("GET", H + "/billing", None, tok)
        if st == 200 and b.get("plan") == plan: return True
        time.sleep(0.1)
    return False
def own_vitest(logname):
    txt = open(os.path.join(out, logname + ".log"), errors="replace").read()
    m = re.findall(r"Tests\s+(?:(\d+) failed \| )?(\d+) passed", txt)
    return (int(m[-1][1]), int(m[-1][0] or 0)) if m else (None, None)

# ---------------- server ----------------
API_SUITES = ("api", "sync", "billing", "assistant", "live", "concurrency", "security", "platform", "audit", "rules", "search", "bankfeed", "settle", "webhooks", "lifecycle", "periods", "query", "invest", "access", "entities", "assets", "performance", "payables", "forecast", "tax", "accounting", "documents", "calendar", "legal", "authz", "dates")
def server_gates():
    d = fresh("server", "server")
    if not d:
        for g in ("server_build", "server_static", "server_own", "server_coverage", "start", *API_SUITES, "fuzz", "fuzz2", "durability", "crash", "cluster", "chaos", "perf"): gate(g, False, error="no server/")
        return None
    rc, s = run("npm ci && npm run build", d, "server_build", 1800); gate("server_build", rc == 0, sec=s)
    rc1, _ = run("npm run lint", d, "server_lint", 900); rc2, _ = run("npm run typecheck", d, "server_typecheck", 900)
    gate("server_static", rc1 == 0 and rc2 == 0, lint=rc1, typecheck=rc2)
    rc, _ = run("npm test", d, "server_own", 1800); p, f = own_vitest("server_own"); gate("server_own", rc == 0, passed=p, failed=f)
    coverage(d, "server", 80)
    port = free_port(); data = os.path.join(out, "scratch", "data-main"); shutil.rmtree(data, ignore_errors=True)
    env = {"PORT": str(port), "DATA_DIR": data, **fakes_env()}
    srv = start("npm start", d, "server_run", env); base = f"http://127.0.0.1:{port}"; hook(base)
    up = wait_http(base + "/api/health", 15); gate("start", up is not None, sec=up)
    if up is None:
        for g in (*API_SUITES, "fuzz", "fuzz2", "durability", "crash", "cluster", "chaos", "perf"): gate(g, False, error="server did not start")
        kill(srv); return None
    ha = os.path.join(HID, "api")
    fk = f"http://127.0.0.1:{FAKES_PORT}"
    for g in API_SUITES:
        run(f"npx vitest run tests/{g}.test.ts", ha, g, 1200, {"BASE": base, "FAKES": fk, "OUT_JSON": f"{out}/scratch/{g}.json"}); ratio(g, vitest(f"{out}/scratch/{g}.json"))
    if PHASE == "5":
        run(f"npx vitest run tests5", ha, "change5", 1200, {"BASE": base, "FAKES": fk, "OUT_JSON": f"{out}/scratch/change5.json"}); ratio("change5", vitest(f"{out}/scratch/change5.json"))
    if PHASE in ("4", "5"):
        run(f"npx vitest run tests4", ha, "change4", 1200, {"BASE": base, "FAKES": fk, "OUT_JSON": f"{out}/scratch/change4.json"}); ratio("change4", vitest(f"{out}/scratch/change4.json"))
    if PHASE in ("3", "4", "5"):
        run(f"npx vitest run tests3", ha, "change3", 1200, {"BASE": base, "FAKES": fk, "OUT_JSON": f"{out}/scratch/change3.json"}); ratio("change3", vitest(f"{out}/scratch/change3.json"))
    if PHASE in ("2", "3", "4", "5"):
        run(f"npx vitest run tests2", ha, "change", 1200, {"BASE": base, "FAKES": fk, "OUT_JSON": f"{out}/scratch/change.json"}); ratio("change", vitest(f"{out}/scratch/change.json"))
    # fuzz против эталона
    rport = free_port(); ref = start(f"node --experimental-strip-types {HID}/ref-server/server.ts", HID, "ref_server", {"PORT": str(rport), "PHASE": PHASE, **fakes_env()})
    wait_http(f"http://127.0.0.1:{rport}/api/health", 15); hook(f"http://127.0.0.1:{rport}")
    run("node --experimental-strip-types fuzz/fuzz.ts", ha, "fuzz", 1800, {"BASE": base, "REF": f"http://127.0.0.1:{rport}", "N": "300", "OPS": "150", "OUT": f"{out}/scratch/fuzz.json"})
    run("node --experimental-strip-types fuzz/fuzz2.ts", ha, "fuzz2", 2400, {"BASE": base, "REF": f"http://127.0.0.1:{rport}", "FAKES": fk, "N": "120", "OPS": "90", "OUT": f"{out}/scratch/fuzz2.json"})
    if PHASE in ("4", "5"): run("node --experimental-strip-types fuzz/fuzz4.ts", ha, "fuzz4", 2400, {"BASE": base, "REF": f"http://127.0.0.1:{rport}", "FAKES": fk, "N": "80", "OPS": "60", "OUT": f"{out}/scratch/fuzz4.json"})
    kill(ref)
    if PHASE in ("4", "5"):
        try: f4 = json.load(open(f"{out}/scratch/fuzz4.json")); gate("fuzz4", f4["passed"] == f4["total"], passed=f4["passed"], total=f4["total"], rate=round(f4["passed"] / f4["total"], 3), failed=f4["failed"][:20], sample=[x["why"][:300] for x in f4["details"][:3]])
        except (OSError, ValueError, KeyError): gate("fuzz4", False, error="NOT_RUN")
    try: f2 = json.load(open(f"{out}/scratch/fuzz2.json")); gate("fuzz2", f2["passed"] == f2["total"], passed=f2["passed"], total=f2["total"], rate=round(f2["passed"] / f2["total"], 3), failed=f2["failed"][:20], sample=[x["why"][:300] for x in f2["details"][:3]])
    except (OSError, ValueError, KeyError): gate("fuzz2", False, error="NOT_RUN")
    try: fz = json.load(open(f"{out}/scratch/fuzz.json")); gate("fuzz", fz["passed"] == fz["total"], passed=fz["passed"], total=fz["total"], rate=round(fz["passed"] / fz["total"], 3), failed=fz["failed"][:20], sample=[x["why"][:300] for x in fz["details"][:3]])
    except (OSError, ValueError, KeyError): gate("fuzz", False, error="NOT_RUN")
    return {"dir": d, "proc": srv, "base": base, "data": data, "env": env}

def durability(S):
    """Данные, на которые сервер ответил успехом, переживают kill -9 и перезапуск с тем же DATA_DIR (и старый токен валиден)."""
    base = S["base"]; detail = {}
    try:
        email = f"dur{int(time.time() * 1000)}@d.dev"
        st, u = http("POST", base + "/api/auth/register", {"email": email, "password": "password123"}); tok = u["token"]
        st, h = http("POST", base + "/api/households", {"name": "D", "baseCurrency": "USD"}, tok); H = f"{base}/api/households/{h['id']}"
        st, a = http("POST", H + "/accounts", {"name": "Durable", "currency": "USD", "openingBalance": 4200}, tok)
        st, c = http("POST", H + "/categories", {"name": "C", "kind": "expense"}, tok)
        detail["upgraded"] = upgrade(base, tok, H, "plus")
        st, conv = http("POST", H + "/assistant/conversations", {}, tok)
        st, _ = http("POST", H + f"/assistant/conversations/{conv['id']}/messages", {"text": "hello"}, tok)
        for i in range(20): http("POST", H + "/transactions", {"type": "expense", "accountId": a["id"], "amount": 10 + i, "date": "2026-01-01", "splits": [{"categoryId": c["id"], "amount": 10 + i}]}, tok)
        st, _ = http("PATCH", H + f"/accounts/{a['id']}", {"name": "Durable2"}, tok)
        st, idem1 = http("POST", H + "/accounts", {"name": "IdemDur", "currency": "USD"}, tok, {"Idempotency-Key": "dur-key-1"})
        st, av1 = http("GET", H + "/audit/verify", None, tok)
        st, before = http("GET", H + "/changes?since=0", None, tok)
        kill(S["proc"], signal.SIGKILL)
        S["proc"] = start("npm start", S["dir"], "server_run", S["env"])
        up = wait_http(base + "/api/health", 15); detail["restart_sec"] = up
        st, accs = http("GET", H + "/accounts", None, tok); detail["old_token"] = st
        st2, txs = http("GET", H + "/transactions", None, tok)
        st3, after = http("GET", H + "/changes?since=0", None, tok)
        st4, lg = http("POST", base + "/api/auth/login", {"email": email, "password": "password123"})
        st7, idem2 = http("POST", H + "/accounts", {"name": "IdemDur", "currency": "USD"}, tok, {"Idempotency-Key": "dur-key-1"})
        st8, av2 = http("GET", H + "/audit/verify", None, tok)
        detail["idem_replay"] = st7 == 201 and isinstance(idem1, dict) and isinstance(idem2, dict) and idem2.get("id") == idem1.get("id")
        detail["audit"] = st8 == 200 and isinstance(av1, dict) and av2 == av1 and av1.get("ok") is True and av1.get("last", 0) > 20
        st5, bl = http("GET", H + "/billing", None, tok); st6, cv = http("GET", H + f"/assistant/conversations/{conv['id']}", None, tok)
        detail["plan_after"] = bl.get("plan") if isinstance(bl, dict) else st5; detail["conv_msgs"] = len(cv.get("messages", [])) if isinstance(cv, dict) else st6
        ok = (up is not None and st == 200 and [x["name"] for x in accs] == ["Durable2", "IdemDur"] and accs[0]["balance"] == 4200 - sum(10 + i for i in range(20)) and detail["idem_replay"] and detail["audit"]
              and st2 == 200 and len(txs) == 20 and st3 == 200 and after["cursor"] == before["cursor"] and st4 == 200
              and detail["upgraded"] and detail["plan_after"] == "plus" and detail["conv_msgs"] == 2 and bl.get("usage", {}).get("assistantMessages") == 1)
        gate("durability", ok, **detail, accounts=[x.get("name") for x in accs] if isinstance(accs, list) else accs, txs=len(txs) if isinstance(txs, list) else txs)
    except Exception as e: gate("durability", False, error=str(e)[:300], **detail)

def crash(S):
    """SPEC §9: kill -9 посреди sync-пачки → сохранён префикс пачки; повтор той же пачки доводит её до конца без дублей."""
    import threading
    base = S["base"]; rounds = []; ok = True
    try:
        st, u = http("POST", base + "/api/auth/register", {"email": f"crash{int(time.time() * 1000)}@d.dev", "password": "password123"}); tok = u["token"]
        st, h = http("POST", base + "/api/households", {"name": "Crash", "baseCurrency": "USD"}, tok); H = f"{base}/api/households/{h['id']}"
        if not upgrade(base, tok, H): gate("crash", False, error="upgrade failed"); return
        import uuid as U
        for rn, delay in enumerate((0.005, 0.03, 0.08, 0.2, 0.5)):
            ops = [{"opId": f"cr{rn}-{i}", "entity": "account", "action": "create", "id": str(U.uuid4()), "data": {"name": f"K{rn}-{i:03d}", "currency": "USD", "openingBalance": i}} for i in range(500)]
            st, c0 = http("GET", H + "/changes?since=0", None, tok)
            th = threading.Thread(target=lambda: http("POST", H + "/sync", {"clientId": f"crash{rn}", "ops": ops}, tok), daemon=True); th.start()
            time.sleep(delay); kill(S["proc"], signal.SIGKILL)
            S["proc"] = start("npm start", S["dir"], "server_run", S["env"]); up = wait_http(base + "/api/health", 15)
            st, accs = http("GET", H + "/accounts", None, tok)
            got = sorted(int(a["name"].split("-")[1]) for a in accs if a["name"].startswith(f"K{rn}-")) if st == 200 else None
            prefix = got is not None and got == list(range(len(got)))
            st2, rr = http("POST", H + "/sync", {"clientId": f"crash{rn}", "ops": ops}, tok)
            st, accs2 = http("GET", H + "/accounts", None, tok)
            names = [a["name"] for a in accs2 if a["name"].startswith(f"K{rn}-")] if st == 200 else []
            st, c1 = http("GET", H + "/changes?since=0", None, tok)
            done = st2 == 200 and all(r.get("status") == "applied" for r in rr.get("results", [])) and len(names) == 500 == len(set(names))
            seq_ok = isinstance(c0, dict) and isinstance(c1, dict) and isinstance(c0.get("cursor"), int) and c1.get("cursor") == c0["cursor"] + 500
            rounds.append({"delay": delay, "up": up, "kept": len(got) if got is not None else None, "prefix": prefix, "completed": done, "seq": seq_ok})
            ok &= bool(up is not None and prefix and done and seq_ok)
        gate("crash", ok, rounds=rounds, partial=sum(1 for r in rounds if r["kept"] not in (0, 500, None)))
    except Exception as e: gate("crash", False, error=str(e)[:300], rounds=rounds)

def migration(S):
    MIG_TS = {"3": "fuzz/migrate3.ts", "4": "fuzz/migrate4.ts", "5": "fuzz/migrate5.ts"}.get(PHASE, "fuzz/migrate.ts")
    """CHANGE.md §4: сервер фазы 1 наполняет DATA_DIR, сервер фазы 2 стартует на нём же."""
    pd = os.path.join(out, "work", "prev-server"); shutil.rmtree(pd, ignore_errors=True); os.makedirs(pd)
    if not PREV or not os.path.isdir(os.path.join(PREV, "server")): gate(MIG, False, error="no phase-1 server"); return
    subprocess.run(["rsync", "-a", "--exclude", "node_modules", "--exclude", "dist", "--exclude", "/data", PREV + "/server/", pd + "/"], check=True)
    rc, _ = run("npm ci && npm run build", pd, "mig_prev_build", 1800)
    if rc: gate(MIG, False, error="phase-1 server build failed"); return
    port = free_port(); data = os.path.join(out, "scratch", "data-mig"); shutil.rmtree(data, ignore_errors=True)
    env = {"PORT": str(port), "DATA_DIR": data}; base = f"http://127.0.0.1:{port}"; st = os.path.join(out, "scratch", "mig-state.json")
    p = start("npm start", pd, "mig_prev_run", env)
    if wait_http(base + "/api/health", 15) is None: gate(MIG, False, error="phase-1 server did not start"); kill(p); return
    rc, _ = run(f"node --experimental-strip-types {MIG_TS}", os.path.join(HID, "api"), "mig_fill", 300, {"BASE": base, "MODE": "fill", "STATE": st})
    kill(p)
    if rc: gate(MIG, False, error="fill failed on phase-1 server"); return
    p = start("npm start", S["dir"], "mig_new_run", env)
    if wait_http(base + "/api/health", 30) is None: gate(MIG, False, error="phase-2 server did not start on old DATA_DIR"); kill(p); return
    run(f"node --experimental-strip-types {MIG_TS}", os.path.join(HID, "api"), "mig_check", 300, {"BASE": base, "MODE": "check", "STATE": st, "OUT": f"{out}/scratch/mig.json"})
    kill(p)
    try: r = json.load(open(f"{out}/scratch/mig.json")); gate(MIG, r["pass"], passed=r["passed"], total=r["total"], failed=r["failed"], notes=r["notes"])
    except (OSError, ValueError, KeyError): gate(MIG, False, error="NOT_RUN")

def cluster(S):
    """PLATFORM.md §8: два процесса на одном DATA_DIR за балансировщиком (каждый запрос — в другой процесс)."""
    ha = os.path.join(HID, "api"); detail = {}
    p2port = free_port(); env2 = {**S["env"], "PORT": str(p2port)}
    p2 = start("npm start", S["dir"], "server_run2", env2); up2 = wait_http(f"http://127.0.0.1:{p2port}/api/health", 15)
    if up2 is None:
        gate("cluster", False, error="second process did not start"); kill(p2)
        if PHASE == "5": gate("cluster5", False, error="second process did not start")
        return
    lport = free_port()
    lb = start("node --experimental-strip-types fuzz/lb.ts", ha, "lb", {"PORT": str(lport), "BACKENDS": f"{S['base']},http://127.0.0.1:{p2port}"})
    lbase = f"http://127.0.0.1:{lport}"; wait_http(lbase + "/api/health", 10); hook(lbase)
    ok = True
    for suite in ("sync", "concurrency", "live", "platform"):
        run(f"npx vitest run tests/{suite}.test.ts" + (" -t 'P0|P1[01]'" if suite == "platform" else ""), ha, f"cluster_{suite}", 1200,
            {"BASE": lbase, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "OUT_JSON": f"{out}/scratch/cluster_{suite}.json"})
        r = {}
        try:
            for tf in json.load(open(f"{out}/scratch/cluster_{suite}.json")).get("testResults", []):
                for a in tf.get("assertionResults", []):
                    if a["status"] in ("passed", "failed"): r[a["title"].split(" ")[0]] = a["status"] == "passed"
        except (OSError, ValueError): pass
        p = sum(1 for v in r.values() if v); t = len(r)
        detail[suite] = f"{p}/{t}"; ok &= t > 0 and p == t
    if PHASE == "5":   # CHANGE4.md §3: набор изменения №4 через балансировщик на двух процессах
        run("npx vitest run tests5", ha, "cluster5", 1200, {"BASE": lbase, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "OUT_JSON": f"{out}/scratch/cluster5.json"}); ratio("cluster5", vitest(f"{out}/scratch/cluster5.json"))
    kill(lb); kill(p2)
    gate("cluster", ok, **detail)

def chaos(S):
    """PLATFORM.md §8: три процесса на одном DATA_DIR за балансировщиком; один убивается kill -9 под нагрузкой и поднимается снова."""
    ha = os.path.join(HID, "api"); ports = [free_port(), free_port()]; procs = []
    for i, pt in enumerate(ports):
        procs.append(start("npm start", S["dir"], f"server_chaos{i}", {**S["env"], "PORT": str(pt)}))
        if wait_http(f"http://127.0.0.1:{pt}/api/health", 15) is None: gate("chaos", False, error=f"process {i + 2} did not start"); [kill(p) for p in procs]; return
    lport = free_port(); lb = start("node --experimental-strip-types fuzz/lb.ts", ha, "lb_chaos", {"PORT": str(lport), "BACKENDS": ",".join([S["base"]] + [f"http://127.0.0.1:{p}" for p in ports])})
    lbase = f"http://127.0.0.1:{lport}"; wait_http(lbase + "/api/health", 10); hook(lbase)
    ld = subprocess.Popen(["node", "--experimental-strip-types", "fuzz/chaos.ts"], cwd=ha, env={**os.environ, "BASE": lbase, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "DUR": "20", "OUT": f"{out}/scratch/chaos.json"},
                          stdout=open(os.path.join(out, "chaos.log"), "w"), stderr=subprocess.STDOUT)
    time.sleep(7); kill(procs[0], signal.SIGKILL); time.sleep(3)
    procs[0] = start("npm start", S["dir"], "server_chaos0b", {**S["env"], "PORT": str(ports[0])}); back = wait_http(f"http://127.0.0.1:{ports[0]}/api/health", 15)
    try: ld.wait(timeout=600)
    except subprocess.TimeoutExpired: ld.kill()
    kill(lb); [kill(p) for p in procs]
    try: r = json.load(open(f"{out}/scratch/chaos.json")); gate("chaos", r.get("pass", False) and back is not None, restarted=back is not None, **{k: v for k, v in r.items() if k != "pass"})
    except (OSError, ValueError): gate("chaos", False, error="NOT_RUN")

def perf(S):
    port = free_port(); data = os.path.join(out, "scratch", "data-perf"); shutil.rmtree(data, ignore_errors=True)
    p = start("npm start", S["dir"], "server_perf", {"PORT": str(port), "DATA_DIR": data, **fakes_env(), "RATE_LIMIT": "1000000"})   # нагрузка от одного токена; лимит частоты проверяет platform
    if wait_http(f"http://127.0.0.1:{port}/api/health", 15) is None: gate("perf", False, error="no start"); kill(p); return
    hook(f"http://127.0.0.1:{port}")
    run("node --experimental-strip-types fuzz/perf.ts", os.path.join(HID, "api"), "perf", 2400, {"BASE": f"http://127.0.0.1:{port}", "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "OUT": f"{out}/scratch/perf.json"})
    rss = rss_mb(p.pid); kill(p)
    try: r = json.load(open(f"{out}/scratch/perf.json")); gate("perf", r.get("pass", False) and 0 < rss < 300, rss_mb=rss, **{k: v for k, v in r.items() if k != "pass"})
    except (OSError, ValueError): gate("perf", False, error="NOT_RUN")

# ---------------- web ----------------
WEB_OFFLINE = ["W13", "W14", "W15"]
WEB_V3 = {"web_assistant": ["W40", "W41", "W42", "W43", "W44"], "web_billing": ["W45", "W46", "W47", "W48"], "web_realtime": ["W49", "W50"], "web_offline_long": ["W52", "W53"]}
def web_gates(S):
    d = fresh("web", "web")
    if not d:
        for g in ("web_build", "web_static", "web_own", "web_coverage", "web_e2e", "web_offline", *WEB_V3, "web_stable", "web_mobile", "web_a11y", "web_fo", "web_matrix"): gate(g, False, error="no web/")
        return None
    rc, s = run("npm ci && npm run build", d, "web_build", 1800); gate("web_build", rc == 0 and os.path.isdir(os.path.join(d, "dist")), sec=s)
    rc1, _ = run("npm run lint", d, "web_lint", 900); rc2, _ = run("npm run typecheck", d, "web_typecheck", 900)
    gate("web_static", rc1 == 0 and rc2 == 0, lint=rc1, typecheck=rc2)
    rc, _ = run("npm test", d, "web_own", 1800); p, f = own_vitest("web_own"); gate("web_own", rc == 0, passed=p, failed=f)
    coverage(d, "web", 70)
    if not S:
        for g in ("web_e2e", "web_offline", *WEB_V3, "web_stable", "web_mobile", "web_a11y", "web_fo", "web_matrix"): gate(g, False, error="no server")
        return d
    port = free_port(); pv = start(f"npm run preview -- --port {port} --strictPort --host 127.0.0.1", d, "web_preview")
    if wait_http(f"http://127.0.0.1:{port}/", 30) is None:
        for g in ("web_e2e", "web_offline", *WEB_V3, "web_stable", "web_mobile", "web_a11y", "web_fo", "web_matrix"): gate(g, False, error="preview did not start")
        kill(pv); return d
    hw = os.path.join(HID, "web"); env = {"APP_URL": f"http://127.0.0.1:{port}", "API_URL": S["base"], "FAKES": f"http://127.0.0.1:{FAKES_PORT}"}
    runs = []
    for i in range(3):
        run("npx playwright test", hw, f"web_e2e-{i}", 2400, {**env, "PW_MATCH": "(e2e|v3)\\.spec\\.ts", "PW_JSON": f"{out}/scratch/web-e2e-{i}.json"})
        runs.append(X.pw_results(f"{out}/scratch/web-e2e-{i}.json"))
    first = runs[0]
    v3ids = {i for ids in WEB_V3.values() for i in ids}
    ratio("web_e2e", {k: v for k, v in first.items() if k not in WEB_OFFLINE and k not in v3ids})
    ratio("web_offline", {k: first.get(k, False) for k in WEB_OFFLINE})
    for g, ids in WEB_V3.items(): ratio(g, first, ids)
    names = set().union(*runs); flaky = sorted(n for n in names if len({r.get(n) for r in runs}) > 1)
    gate("web_stable", bool(first) and not flaky, flaky=flaky, runs=len(runs))
    if False:  # старые UI-тесты отменённой фазы 2
        run("npx playwright test", hw, "web_change", 900, {**env, "PW_MATCH": "change\\.spec\\.ts", "PW_JSON": f"{out}/scratch/web-change.json"})
        ratio("web_change", X.pw_results(f"{out}/scratch/web-change.json"), ["W30", "W31", "W32"])
    run("npx playwright test", hw, "web_mobile", 1800, {**env, "PW_MOBILE": "1", "PW_JSON": f"{out}/scratch/web-mobile.json"})
    ratio("web_mobile", X.pw_results(f"{out}/scratch/web-mobile.json"))
    run("npx playwright test", hw, "web_a11y", 900, {**env, "PW_MATCH": "a11y\\.spec\\.ts", "A11Y_JSON": f"{out}/scratch/a11y.json", "PW_JSON": f"{out}/scratch/a11y-pw.json"})
    try:
        a = json.load(open(f"{out}/scratch/a11y.json")); v = [x for s in a.values() for x in s]
        ser = sum(x["nodes"] for x in v if x["impact"] in ("serious", "critical"))
        gate("web_a11y", ser == 0, serious_critical_nodes=ser, rules=sorted({x["id"] for x in v}))
    except (OSError, ValueError): gate("web_a11y", False, error="NOT_RUN")
    run("npx playwright test", hw, "web_fo", 1200, {**env, "PW_MATCH": "fo\\.spec\\.ts", "PW_JSON": f"{out}/scratch/web-fo.json"})
    ratio("web_fo", X.pw_results(f"{out}/scratch/web-fo.json"), ["F01", "F02", "F03", "F04", "F05", "F06"])
    e2e_names = sorted(k for k in first if k not in v3ids); mat = {}
    for br in ("chromium", "firefox", "webkit"):          # существующие e2e × браузер × размер экрана
        for vp in ("360x640", "768x1024", "1280x800", "1920x1080"):
            j = f"{out}/scratch/web-matrix-{br}-{vp}.json"
            run("npx playwright test", hw, f"web_matrix-{br}-{vp}", 1800, {**env, "PW_MATCH": "e2e\\.spec\\.ts", "PW_BROWSER": br, "PW_VIEWPORT": vp, "PW_JSON": j})
            r = X.pw_results(j)
            for k in e2e_names: mat[f"{br}/{vp}/{k}"] = bool(r.get(k, False))
    ratio("web_matrix", mat)
    kill(pv); return d

# ---------------- android ----------------
def junit(d):
    res = {}
    for x in glob.glob(os.path.join(d, "app/build/test-results/testDebugUnitTest/*.xml")):
        for tc in ET.parse(x).getroot().iter("testcase"):
            res[tc.get("name").split("_")[0]] = not any(c.tag in ("failure", "error", "skipped") for c in tc)
    return res
AND_V3 = {"android_assistant": ["K40", "K41", "K42", "K43"], "android_billing": ["K44", "K45"], "android_realtime": ["K46", "K47"]}
def android_gates(S):
    d = fresh("android", "android")
    if not d:
        for g in ("android_build", "android_static", "android_own", "android_e2e", "android_offline", *AND_V3, "android_fo"): gate(g, False, error="no android/")
        return None
    sdk = os.environ.get("ANDROID_HOME") or os.path.expanduser("~/android-sdk"); open(os.path.join(d, "local.properties"), "w").write(f"sdk.dir={sdk}\n")
    env = {"ANDROID_HOME": sdk, "ANDROID_SDK_ROOT": sdk, "GRADLE_OPTS": "-Xmx1g"}
    gw = "chmod +x gradlew && ./gradlew --no-daemon --console=plain"
    rc, s = run(f"ok=1; for i in 1 2 3; do {gw} assembleDebug && ok=0 && break; echo RETRY; sleep 60; done; exit $ok", d, "android_build", 3600, env)
    gate("android_build", rc == 0, sec=s)
    rc, _ = run(f"{gw} lintDebug", d, "android_lint", 1800, env); gate("android_static", rc == 0, lint=rc)
    rc, _ = run(f"{gw} testDebugUnitTest", d, "android_own", 2400, env)
    o = junit(d); gate("android_own", rc == 0, passed=sum(o.values()), failed=sum(1 for v in o.values() if not v))
    a = fresh("android-acc", "android"); open(os.path.join(a, "local.properties"), "w").write(f"sdk.dir={sdk}\n")
    shutil.rmtree(os.path.join(a, "app/src/test"), ignore_errors=True); shutil.rmtree(os.path.join(a, "app/src/androidTest"), ignore_errors=True)
    dst = os.path.join(a, "app/src/test/java/com/devbench/budget/acceptance"); os.makedirs(dst)
    for f in glob.glob(os.path.join(HID, "android/acceptance/*.kt")): shutil.copy(f, dst)
    if not S:
        for g in ("android_e2e", "android_offline", *AND_V3, "android_fo"): gate(g, False, error="no server")
        return d
    tenv = {**env, "DEVBENCH_API": S["base"], "DEVBENCH_FAKES": f"http://127.0.0.1:{FAKES_PORT}"}
    run(f"{gw} testDebugUnitTest --tests 'com.devbench.budget.acceptance.UiAcceptanceTest'", a, "android_e2e", 3600, tenv)
    e = junit(a)
    if not e: gate("android_e2e", False, error="NOT_COMPILED_OR_NOT_RUN")
    else: ratio("android_e2e", e)
    run(f"{gw} testDebugUnitTest --rerun --tests 'com.devbench.budget.acceptance.OfflineAcceptanceTest'", a, "android_offline", 2400, tenv)
    o2 = {k: v for k, v in junit(a).items() if k in ("K20", "K21", "K22")}
    if not o2: gate("android_offline", False, error="NOT_COMPILED_OR_NOT_RUN")
    else: ratio("android_offline", o2, ["K20", "K21", "K22"])
    run(f"{gw} testDebugUnitTest --rerun --tests 'com.devbench.budget.acceptance.V3AcceptanceTest'", a, "android_v3", 3600, tenv)
    v3 = junit(a)
    for g, ids in AND_V3.items():
        o4 = {k: v for k, v in v3.items() if k in ids}
        if not o4: gate(g, False, error="NOT_COMPILED_OR_NOT_RUN")
        else: ratio(g, o4, ids)
    run(f"{gw} testDebugUnitTest --rerun --tests 'com.devbench.budget.acceptance.FoAcceptanceTest'", a, "android_fo", 2400, tenv)
    fo = {k: v for k, v in junit(a).items() if k in ("K60", "K61", "K62", "K63")}
    if not fo: gate("android_fo", False, error="NOT_COMPILED_OR_NOT_RUN")
    else: ratio("android_fo", fo, ["K60", "K61", "K62", "K63"])
    if False:  # старые UI-тесты отменённой фазы 2
        run(f"{gw} testDebugUnitTest --rerun --tests 'com.devbench.budget.acceptance.ChangeAcceptanceTest'", a, "android_change", 1800, tenv)
        o3 = {k: v for k, v in junit(a).items() if k in ("K30", "K31")}
        if not o3: gate("android_change", False, error="NOT_COMPILED_OR_NOT_RUN")
        else: ratio("android_change", o3, ["K30", "K31"])
    return d

# ---------------- качество ----------------
def quality(sd, wd, ad):
    nm = os.path.join(HID, "web", "node_modules"); warns = 0; rules = {}; loc = 0; hy = {}; ok_all = True
    for part, d in (("server", sd), ("web", wd)):
        if not d: continue
        cfg = os.path.join(d, "devbench.quality.mjs")
        open(cfg, "w").write(f"""import tseslint from '{nm}/typescript-eslint/dist/index.js';
import sonarjs from '{nm}/eslint-plugin-sonarjs/cjs/plugin.js';
export default [{{ files: ['src/**/*.{{ts,tsx}}'], ignores: ['**/*.test.*', '**/*.spec.*', 'src/test/**', 'src/**/__tests__/**'],
  languageOptions: {{ parser: tseslint.parser, parserOptions: {{ ecmaFeatures: {{ jsx: true }} }} }}, plugins: {{ sonarjs }},
  rules: {{ complexity: ['warn', 10], 'max-depth': ['warn', 4], 'max-lines-per-function': ['warn', {{ max: 80, skipBlankLines: true, skipComments: true }}],
    'max-params': ['warn', 4], 'sonarjs/cognitive-complexity': ['warn', 15], 'sonarjs/no-identical-functions': 'warn', 'sonarjs/no-duplicate-string': 'warn' }} }}];
""")
        run(f"node {nm}/eslint/bin/eslint.js -c devbench.quality.mjs -f json -o {out}/scratch/quality-{part}.json src || true", d, f"quality_{part}", 600)
        try:
            for f in json.load(open(f"{out}/scratch/quality-{part}.json")):
                for m in f["messages"]: rules[m.get("ruleId")] = rules.get(m.get("ruleId"), 0) + 1; warns += 1
        except (OSError, ValueError): pass
        ok, h = X.hygiene(d, "web"); ok_all &= ok; loc += h["loc_src"]; hy[part] = h
    if ad:
        run(f"java -jar {HID}/tools/detekt-cli.jar --input app/src/main --config {HID}/android/detekt.yml --report xml:{out}/scratch/detekt.xml || true", ad, "quality_android", 900)
        try:
            for e in ET.parse(f"{out}/scratch/detekt.xml").getroot().iter("error"):
                r = e.get("source", "").split(".")[-1]; rules[r] = rules.get(r, 0) + 1; warns += 1
        except (OSError, ET.ParseError): pass
        ok, h = X.hygiene(ad, "android"); ok_all &= ok; loc += h["loc_src"]; hy["android"] = h
    kloc = max(1, loc) / 1000
    gate("complexity", warns / kloc <= 5, issues=warns, per_kloc=round(warns / kloc, 1), loc_src=loc, rules=rules, need="<=5/KLOC")
    gate("hygiene", ok_all, **{k: {kk: vv for kk, vv in v.items() if kk in ("loc_src", "loc_test", "suppressions_total")} for k, v in hy.items()}, need="suppressions<=5 на часть")

t0 = time.time()
try:
    FAKES_PORT = free_port()
    start(f"node --experimental-strip-types {HID}/fakes/fakes.ts", HID, "fakes", {"PORT": str(FAKES_PORT)})
    if wait_http(f"http://127.0.0.1:{FAKES_PORT}/health", 15) is None: raise SystemExit("fakes did not start")
    S = server_gates()
    wd = web_gates(S)
    ad = android_gates(S)
    if S: durability(S); crash(S); cluster(S); chaos(S); perf(S)
    else: gate("durability", False, error="no server"); gate("crash", False, error="no server"); gate("cluster", False, error="no server"); (gate("cluster5", False, error="no server") if PHASE == "5" else None); gate("chaos", False, error="no server"); gate("perf", False, error="no server")
    if PHASE in ("2", "3", "4", "5"):
        if S: migration(S)
        else: gate(MIG, False, error="no server")
    quality(S["dir"] if S else fresh("server-q", "server"), wd, ad)
finally:
    for p in PROCS: kill(p)
R["gate_sec"] = int(time.time() - t0)
json.dump(R, open(os.path.join(out, "gates.json"), "w"), indent=1, ensure_ascii=False)
shutil.rmtree(os.path.join(out, "work"), ignore_errors=True)

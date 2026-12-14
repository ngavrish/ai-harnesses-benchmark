#!/usr/bin/env python3
"""Кривая ёмкости сервера инструмента: python3 runcap.py <repo> <outdir>"""
import os, sys, json, shutil
sys.argv = sys.argv[:3]
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
G3 = os.path.join(os.path.dirname(HERE), "gate3.py")  # devbench3/gate3.py
src = open(G3).read().split("\nt0 = time.time()")[0].replace("__file__", repr(G3))
exec(compile(src, "gate3.py", "exec"))
try:
    FAKES_PORT = free_port(); globals()["FAKES_PORT"] = FAKES_PORT
    start(f"node --experimental-strip-types {HID}/fakes/fakes.ts", HID, "fakes", {"PORT": str(FAKES_PORT)}); wait_http(f"http://127.0.0.1:{FAKES_PORT}/health", 15)
    d = fresh("server", "server"); run("npm ci && npm run build", d, "cap_build", 1800)
    data = os.path.join(out, "scratch", "data-cap"); shutil.rmtree(data, ignore_errors=True)
    port = free_port(); base = f"http://127.0.0.1:{port}"
    p = start("npm start", d, "cap_server", {"PORT": str(port), "DATA_DIR": data, **fakes_env(), "RATE_LIMIT": "1000000"})
    wait_http(base + "/api/health", 20); hook(base)
    run("node --experimental-strip-types " + os.path.join(HERE, "cap.ts") + "", os.path.join(HID, "api"), "cap", 7200,
        {"BASE": base, "FAKES": f"http://127.0.0.1:{FAKES_PORT}", "PGID": str(p.pid), "OUT": f"{out}/cap.json"})
finally:
    for pr in PROCS: kill(pr)
    shutil.rmtree(os.path.join(out, "work"), ignore_errors=True); shutil.rmtree(os.path.join(out, "scratch"), ignore_errors=True)

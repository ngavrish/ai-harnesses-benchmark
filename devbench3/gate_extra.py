"""Доп. гейты devbench (v2). Импортируется из gate.py. Все возвращают (pass, metrics)."""
import json, os, re, glob, shutil, subprocess, time, gzip
HERE = os.path.dirname(os.path.abspath(__file__)); HW = os.path.join(HERE, "hidden", "web")
SRC_EXT = {"web": (".ts", ".tsx"), "android": (".kt",)}

def pw_results(pj):
    res = {}
    try:
        def walk(s):
            for sp in s.get("specs", []):
                res[sp["title"].split(" ")[0]] = all(t.get("status") == "expected" for t in sp.get("tests", []))
            for c in s.get("suites", []): walk(c)
        for s in json.load(open(pj)).get("suites", []): walk(s)
    except (OSError, ValueError): pass
    return res

def vitest_results(j):
    p = f = 0; failed = []
    try:
        for tf in json.load(open(j)).get("testResults", []):
            for a in tf.get("assertionResults", []):
                if a["status"] == "passed": p += 1
                else: f += 1; failed.append(a["title"].split(" ")[0])
    except (OSError, ValueError): pass
    return p, failed

def files(root, plat, test):
    out = []
    for dp, dn, fn in os.walk(root):
        dn[:] = [x for x in dn if x not in ("node_modules", "dist", "build", ".git", ".gradle", "docs", ".specify", ".claude", "_bmad", ".bmad-core", "bmad", "specs", ".kotlin")]
        for f in fn:
            p = os.path.join(dp, f)
            if not f.endswith(SRC_EXT[plat]) or f.endswith(".d.ts"): continue
            is_test = bool(re.search(r"(\.test\.|\.spec\.|/test/|/androidTest/|/__tests__/|/tests?/|Test\.kt$)", p))
            if is_test == test: out.append(p)
    return out

def loc(paths):
    n = 0
    for p in paths:
        for l in open(p, errors="replace"):
            s = l.strip()
            if s and not s.startswith(("//", "*", "/*")): n += 1
    return n

def hygiene(root, plat):
    src = files(root, plat, False); text = "\n".join(open(p, errors="replace").read() for p in src)
    m = {"loc_src": loc(src), "loc_test": loc(files(root, plat, True)), "files_src": len(src)}
    if plat == "web":
        m["any"] = len(re.findall(r":\s*any\b|\bas any\b|<any>", text))
        m["ts_suppress"] = len(re.findall(r"@ts-(ignore|expect-error|nocheck)", text))
        m["eslint_disable"] = len(re.findall(r"eslint-disable", text))
        m["console"] = len(re.findall(r"\bconsole\.(log|debug)\(", text))
        bad = m["any"] + m["ts_suppress"] + m["eslint_disable"]
    else:
        m["not_null_assert"] = text.count("!!")
        m["suppress"] = len(re.findall(r"@Suppress", text))
        m["println"] = len(re.findall(r"\bprintln\(|Log\.d\(", text))
        bad = m["not_null_assert"] + m["suppress"]
    m["suppressions_total"] = bad
    return bad <= 5, m

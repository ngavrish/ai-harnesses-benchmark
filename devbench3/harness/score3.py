#!/usr/bin/env python3
"""Балльная оценка прогона: python3 score3.py runs/<tool>/gates1/gates.json [...]
Каждый гейт даёт долю 0..1 (наборы тестов — доля пройденных, fuzz — доля сценариев, бинарные — 0/1),
доли усредняются внутри группы, группы складываются с весами → итог 0..100. Печатает таблицу по группам."""
import json, sys

GROUPS = {  # группа: (вес, гейты)
    "Сборка и свои тесты": (8, ["server_build", "server_static", "server_own", "server_coverage", "start", "web_build", "web_static", "web_own", "web_coverage", "android_build", "android_static", "android_own"]),
    "Ядро API": (12, ["api", "sync", "billing", "assistant", "live", "concurrency", "security", "authz", "dates"]),
    "Модули v4": (18, ["platform", "audit", "rules", "search", "bankfeed", "settle", "webhooks", "lifecycle"]),
    "Модули v5": (18, ["periods", "query", "invest", "access"]),
    "Family Office": (20, ["entities", "assets", "performance", "payables", "forecast", "tax", "accounting", "documents", "calendar", "legal"]),
    "Сравнение с эталоном": (10, ["fuzz", "fuzz2"]),
    "Устойчивость": (12, ["durability", "crash", "cluster", "chaos", "perf"]),
    "Веб UI": (8, ["web_e2e", "web_offline", "web_assistant", "web_billing", "web_realtime", "web_offline_long", "web_stable", "web_mobile", "web_a11y", "web_matrix", "web_fo"]),
    "Android UI": (8, ["android_e2e", "android_offline", "android_assistant", "android_billing", "android_realtime", "android_fo"]),
    "Качество кода": (6, ["complexity", "hygiene"]),
    "Изменение (фаза 2)": (20, ["change", "migration"]),   # gates2; в gates3 — регрессия change
    "Изменение (фаза 3)": (25, ["change3", "migration3"]),   # gates3; в gates4 — регрессия change3
    "Изменение (фаза 4)": (30, ["change4", "fuzz4", "migration4"]),   # gates4; в gates5 — регрессия change4/fuzz4
    "Изменение (фаза 5)": (30, ["change5", "cluster5", "migration5"]),   # только в gates5
}

def frac(g):
    if not isinstance(g, dict): return 0.0
    if isinstance(g.get("total"), int) and g["total"] > 0 and isinstance(g.get("passed"), int): return g["passed"] / g["total"]
    if isinstance(g.get("rate"), (int, float)): return float(g["rate"])
    return 1.0 if g.get("pass") else 0.0

def score(path):
    R = json.load(open(path)); rows = []; total = 0.0; wsum = 0
    for name, (w, gates) in GROUPS.items():
        present = [g for g in gates if g in R]
        if not present: continue
        f = sum(frac(R[g]) for g in present) / len(present)
        bad = [f"{g} {frac(R[g]):.0%}" for g in present if frac(R[g]) < 1]
        rows.append((name, w, f, bad)); total += w * f; wsum += w
    return 100 * total / wsum if wsum else 0, rows

if __name__ == "__main__":
    for p in sys.argv[1:]:
        s, rows = score(p)
        print(f"\n== {p}\nИТОГ: {s:.1f} / 100")
        for name, w, f, bad in rows:
            print(f"  {name:<22} вес {w:>2}  {f:>6.1%}  {'; '.join(bad)}")

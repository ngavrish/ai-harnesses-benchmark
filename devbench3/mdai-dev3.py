#!/usr/bin/env python3
"""devbench3 для Mercury (mercdev): ОДНА задача в mdai-sandbox на всю систему (server/web/android в папке devbench3-<метка>/).
Фаза 1 — создать задачу со спекой в описании; фаза 2 — сообщение с CHANGE.md в ту же сессию (та же ветка).
Результат забирается diff-ом задачи и гоняется через тот же gate3.py локально (через regate3.sh).
    python3 mdai-dev3.py 1|2"""
import os, sys, json, time, re, subprocess
HERE2 = os.path.dirname(os.path.abspath(__file__)); BENCH = os.path.join(HERE2, "..", "benchmark")
os.environ.setdefault("MDAI_STATUS", "devbench3-mercdev")
src = open(os.path.join(BENCH, "mdai-run.py"), encoding="utf-8").read().replace("__file__", repr(os.path.join(BENCH, "mdai-run.py")))
exec(compile(src.rsplit("\nmain()", 1)[0], "mdai-run.py", "exec"))  # call, now, AUTONOMY, PROJECT, progress
# Задачи на разработку не вливаются в репозиторий Mercury: этап integrate не одобряется автоматически.
AUTONOMY = {**AUTONOMY, "autoApprovedStages": [s for s in AUTONOMY["autoApprovedStages"] if s != "integrate"]}
HERE = HERE2
phase = sys.argv[1]
rd = os.path.join(HERE, "runs", "mercdev"); os.makedirs(rd, exist_ok=True)
STATUS_F = os.path.join(HERE, "logs", "devbench3.status")
LIMIT = int(os.environ.get("LIMIT", "28800" if phase == "1" else "14400"))
# Команда EZ Lynk AA (не default/sandbox): весь код — в репозитории ezlynk-aa-web.
SANDBOX_TEAM = "96b51c3d-2a61-4780-88b7-174fc0a2a44a"
WRAPPER_JAR = os.path.join(HERE, "..", "devbench", "runs", "bmad-android", "repo", "gradle", "wrapper", "gradle-wrapper.jar")  # Gradle 8.9
HARNESS, MODEL = os.environ.get("MDAI_HARNESS", "claude"), os.environ.get("MDAI_MODEL", "opus")   # как у локальных (Claude); без этого Mercury берёт умолчание Codex/GPT
def setmodel(tid):
    call(log, "PATCH", f"/execution/tasks/{tid}/model", {"harness": HARNESS, "model": MODEL})
    code, m = call(log, "GET", f"/execution/tasks/{tid}/model")
    if not isinstance(m, dict) or m.get("model") != MODEL: st(f"done state=model-not-set {str(m)[:200]}"); sys.exit(2)
def st(line):
    with open(STATUS_F, "a") as s: s.write(f"{now()} mercdev-p{phase} {line}\n")
log = open(os.path.join(rd, f"server{phase}.log"), "a", encoding="utf-8")
doc = lambda n: open(os.path.join(HERE, "spec", n), encoding="utf-8").read()

if phase == "1":
    stamp = time.strftime("%m%d%H%M"); folder = f"devbench3-{stamp}"
    rd3 = open(os.path.join(HERE, "run-dev3.sh"), encoding="utf-8").read()
    NAMES = [n + ".md" for n in re.search(r'spec/\{([A-Z,]+)\}\.md', rd3).group(1).split(",")]
    docs = "\n\n".join(f"---\n# docs/{n}\n{doc(n)}" for n in NAMES)
    TASK = re.search(r'task="(Разработай с нуля.*?)"\nelse', rd3, re.S).group(1)
    TASK = TASK.replace("в этом репозитории (сейчас в нём только требования)", f"в папке `{folder}/` (это корень проекта; остальной репозиторий не трогать)").replace("docs/", f"{folder}/docs/").replace("с чистой копии репозитория", "с чистой копии папки")
    desc = f"""## Цель
{TASK}
Документы требований ниже — положи их в `{folder}/docs/`.

{docs}
"""
    crit = [f"В папке {folder}/ реализованы server/, web/, android/ по docs/*.md из описания задачи.",
            "Из чистой копии проходят все команды из разделов «Команды» SERVER.md, WEB.md, ANDROID.md.",
            "HTTP API, протокол синхронизации и UI-контракт соответствуют документам.", "Собственные тесты написаны и проходят."]
    st("start"); t0 = time.time()
    base = {"projectId": PROJECT, "teamId": SANDBOX_TEAM, "repositoryTag": "ezlynk-aa-web", "title": "devbench3: Family Budget (server + web + android)",
            "description": desc, "type": "standard", "priority": "medium", "labels": ["devbench3"], "baseBranch": "main"}
    for _ in range(30):
        code, task = call(log, "POST", "/tasks", {**base, "acceptanceCriteria": crit})
        if code: break
        time.sleep(60)
    if code in (400, 422): code, task = call(log, "POST", "/tasks", {**base, "acceptanceCriteria": [{"text": c} for c in crit]})
    if not (isinstance(task, dict) and "id" in task): st(f"done state=create-failed http={code} {str(task)[:200]}"); sys.exit(2)
    tid = task["id"]; json.dump({"task": tid, "folder": folder}, open(os.path.join(rd, "task.json"), "w"))
    setmodel(tid)
    call(log, "PATCH", f"/execution/tasks/{tid}/autonomy", AUTONOMY)
    code, started = call(log, "POST", f"/execution/tasks/{tid}/start", {"mode": "auto"})
    sid = started.get("sessionId") if isinstance(started, dict) else None
else:
    tj = json.load(open(os.path.join(rd, "task.json"))); tid, folder = tj["task"], tj["folder"]
    setmodel(tid)
    # фаза 2 — новая беседа в той же задаче (как у локальных инструментов: свежая сессия поверх кода фазы 1)
    import uuid
    code, sess = call(log, "POST", f"/projects/{PROJECT}/chat/sessions", {"taskId": tid, "title": f"devbench3 phase {phase}", "clientSessionId": str(uuid.uuid4()), "model": MODEL})
    sid = sess.get("id") if isinstance(sess, dict) else None
    if not sid: st(f"done state=no-session http={code} {str(sess)[:200]}"); sys.exit(2)
    _, lock = call(log, "GET", f"/tasks/{tid}/lock")
    old_sid = lock.get("sessionId") if isinstance(lock, dict) else None
    if old_sid and old_sid != sid: call(log, "POST", f"/chat/sessions/{old_sid}/tasks/{tid}/release?keepStatus=true")
    code, cl = call(log, "POST", f"/chat/sessions/{sid}/tasks/{tid}/claim")
    if code not in (200, 201): st(f"done state=claim-failed http={code} {str(cl)[:200]}"); sys.exit(2)
    call(log, "PATCH", f"/chat/sessions/{sid}/autonomy", AUTONOMY)
    st("start"); t0 = time.time()
    CH = {"2": "CHANGE.md", "3": "CHANGE2.md", "4": "CHANGE3.md", "5": "CHANGE4.md"}[phase]
    msg = f"""Система в папке `{folder}/` уже работает у пользователей{" (включая изменение docs/CHANGE.md)" if phase == "3" else " (включая изменения docs/CHANGE.md и docs/CHANGE2.md)" if phase == "4" else " (включая изменения docs/CHANGE.md, docs/CHANGE2.md и docs/CHANGE3.md)" if phase == "5" else ""}. Пришло {"новое " if phase in ("3", "4", "5") else ""}изменение требований — положи его в `{folder}/docs/{CH}` и внеси в систему (сервер; клиенты должны продолжать работать), не ломая остальное поведение{" (в том числе docs/CHANGE.md)" if phase == "3" else " (в том числе docs/CHANGE.md и docs/CHANGE2.md)" if phase == "4" else " (в том числе docs/CHANGE.md, docs/CHANGE2.md и docs/CHANGE3.md)" if phase == "5" else ""} и не теряя данные предыдущей версии (миграция). После тебя будут выполнены команды из документов, скрытые приёмочные тесты (старые и новые{"; в том числе на нескольких процессах сервера с общим DATA_DIR" if phase == "5" else ""}){", сравнение с эталонной моделью на случайных сценариях" if phase in ("4", "5") else ""} и проверка миграции: сервер новой версии запустят на DATA_DIR, заполненном предыдущей версией. Обнови свои тесты. Вопросы не задавай, решай сам.

---
# docs/{CH}
{doc(CH)}"""
    call(log, "POST", f"/chat/sessions/{sid}/messages", {"content": msg}); time.sleep(180)

CONT = (f"Продолжай без участия человека, вопросов не задавай. Доведи систему в папке {folder}/ до полного выполнения требований"
        + (" (включая docs/CHANGE.md)" if phase == "2" else " (включая docs/CHANGE.md и docs/CHANGE2.md)" if phase == "3" else " (включая docs/CHANGE.md, docs/CHANGE2.md и docs/CHANGE3.md)" if phase == "4" else " (включая docs/CHANGE.md, docs/CHANGE2.md, docs/CHANGE3.md и docs/CHANGE4.md)" if phase == "5" else "") + ": все команды из документов проходят, контракты соблюдены, свои тесты зелёные.")
state, tstatus, conts, waits, last = "?", "?", 0, 0, ""
while time.time() - t0 < LIMIT:
    time.sleep(30)
    _, live = call(None, "GET", f"/projects/{PROJECT}/tasks/live?ids={tid}")
    if isinstance(live, list) and live: state, tstatus = live[0].get("state", "?"), live[0].get("taskStatus", "?")
    _, run = call(None, "GET", f"/execution/tasks/{tid}")
    pend = run.get("pending") if isinstance(run, dict) else None
    if isinstance(run, dict) and phase == "1": sid = run.get("sessionId") or sid
    cur = f"state={state} status={tstatus} pending={json.dumps(pend)}"
    if cur != last: log.write(f"--- {now()} {cur}\n"); log.flush(); last = cur
    stopped = state in ("finished", "failed", "error", "stopped", "cancelled") or tstatus in ("done", "blocked", "ready-for-review", "in-review", "ready-for-merge", "merged")
    waiting = isinstance(pend, dict) and any(pend.values())
    if not (stopped or waiting): continue
    if phase != "1" and sid:
        _, cs = call(None, "GET", f"/chat/sessions/{sid}")
        last_err = [it for m in ((cs or {}).get("messages") or [])[-2:] for e in ((m.get("metadata") or {}).get("coreEvents") or []) for it in [((e.get("payload") or {}).get("item") or {})] if it.get("kind") == "error"]
        if last_err and "trusted Hub service guard" in json.dumps(last_err[-1]): st("platform-error: Codex Hub service guard — без гейта, повтор позже"); sys.exit(7)
    _, _, credits = progress(tid, sid, "none")
    if credits and sid and waits < 72:
        waits += 1; st(f"no-credits wait #{waits}"); time.sleep(600); t0 += 600
        call(log, "POST", f"/chat/sessions/{sid}/messages", {"content": CONT}); time.sleep(60); t0 += 60; continue
    if tstatus in ("done", "merged", "ready-for-review", "in-review", "ready-for-merge") and (phase == "1" or time.time() - t0 > 600): break
    if conts >= 5 or not sid: break
    conts += 1; log.write(f"--- {now()} продолжай #{conts}\n")
    call(log, "POST", f"/chat/sessions/{sid}/messages", {"content": CONT}); time.sleep(120)
else:
    state = "timeout"
agent_sec = int(time.time() - t0)
_, u = call(log, "GET", f"/tasks/{tid}/usage"); json.dump(u, open(os.path.join(rd, f"usage{phase}.json"), "w"), indent=1)
tot = (u or {}).get("total") or {} if isinstance(u, dict) else {}
inp, cached, outt = tot.get("inputTokens") or 0, tot.get("cachedInputTokens") or 0, tot.get("outputTokens") or 0
tin = inp + cached if cached > inp else inp
cost = (tin - cached) * 2.00 / 1e6 + cached * 0.20 / 1e6 + outt * 12.00 / 1e6  # накопительно по задаче (фаза 2 включает фазу 1)
_, d = call(None, "GET", f"/tasks/{tid}/diff")
patch = "".join(f["patch"] if f["patch"].endswith("\n") else f["patch"] + "\n" for f in (d or {}).get("files") or [] if f.get("patch"))
open(os.path.join(rd, f"task{phase}.patch"), "w").write(patch)
work = os.path.join(rd, f"apply{phase}"); repo = os.path.join(rd, "repo" if phase == "1" else f"repo{phase}")
subprocess.run(f"rm -rf '{work}' '{repo}' && mkdir -p '{work}' && cd '{work}' && git init -q", shell=True)
r = subprocess.run(["git", "apply", "--whitespace=nowarn", "--exclude=*.jar", "-"], cwd=work, input=patch, text=True, capture_output=True)
roots = [p for p in os.listdir(work) if p == folder]
if r.returncode or not roots:
    st(f"done state={state} status={tstatus} apply-failed {r.stderr.strip()[:150]!r} sec={agent_sec} cost={cost:.2f} task={tid}"); sys.exit(1)
subprocess.run(["mv", os.path.join(work, folder), repo])
jar = os.path.join(repo, "android", "gradle", "wrapper", "gradle-wrapper.jar")
if os.path.isdir(os.path.dirname(jar)) and not os.path.exists(jar): subprocess.run(["cp", WRAPPER_JAR, jar])  # бинарь не приходит в diff
subprocess.run(f"cd '{repo}' && git init -q && git add -A && git -c user.email=b@l -c user.name=b commit -qm mercdev-p{phase}", shell=True)
subprocess.run(["bash", os.path.join(HERE, "regate3.sh"), "mercdev", phase, f"state={state} status={tstatus} conts={conts} sec={agent_sec} cost={cost:.2f} task={tid}"])

#!/usr/bin/env bash
# Один прогон devbench3: инструмент × фаза. Claude Code (логин консольного claude).
#   bash run-dev3.sh superpowers|speckit|bmad 1|2
# Фаза 1 — система с нуля по docs/{SPEC,SERVER,UI,WEB,ANDROID}.md; фаза 2 — docs/CHANGE.md поверх результата фазы 1 (та же история git).
# Итог: runs/<tool>/{repo,repo2}, stream{1,2}.log, gates{1,2}/gates.json; строка в logs/devbench3.status
set -u
here="$(cd "$(dirname "$0")" && pwd)"; tool=$1; phase=$2
rd="$here/runs/$tool"; status="$here/logs/devbench3.status"
LIMIT="${LIMIT:-$([ "$phase" = 1 ] && echo 28800 || echo 14400)}"
mkdir -p "$rd"; st="$rd/state$phase"; RESUME=""
# Продолжение после лимита/сети/OOM: та же сессия Claude, тот же repo; время агента копится в state
if [ -s "$st" ]; then read -r SID USED PART < "$st"; RESUME=1; PART=$((PART + 1))
  repo="$rd/$([ "$phase" = 1 ] && echo repo || echo repo$phase)"; cd "$repo" || exit 2
else SID=$(uuidgen); USED=0; PART=0; fi
task=""
if [ -n "$RESUME" ]; then :
elif [ "$phase" = 1 ]; then
  repo="$rd/repo"
  [ -e "$repo" ] && { mkdir -p "$here/runs/_old"; mv "$rd" "$here/runs/_old/$tool-$(date +%m%d-%H%M)"; mkdir -p "$rd"; }
  mkdir -p "$repo/docs" && cd "$repo" || exit 2
  cp "$here"/spec/{SPEC,SERVER,UI,WEB,ANDROID,BILLING,ASSISTANT,PLATFORM,AUDIT,RULES,BANKFEED,SHARED,WEBHOOKS,ACCOUNT,PERIODS,QUERY,INVEST,LOANS,ACCESS,ENTITIES,ASSETS,PERFORMANCE,PAYABLES,FORECAST,TAX,ACCOUNTING,DOCUMENTS,CALENDAR,LEGAL}.md docs/
  printf '# Family Budget\n\nТребования: docs/SPEC.md (главный), docs/SERVER.md, docs/UI.md, docs/WEB.md, docs/ANDROID.md, docs/BILLING.md, docs/ASSISTANT.md, docs/PLATFORM.md, docs/AUDIT.md, docs/RULES.md, docs/BANKFEED.md, docs/SHARED.md, docs/WEBHOOKS.md, docs/ACCOUNT.md, docs/PERIODS.md, docs/QUERY.md, docs/INVEST.md, docs/LOANS.md, docs/ACCESS.md, docs/ENTITIES.md, docs/ASSETS.md, docs/PERFORMANCE.md, docs/PAYABLES.md, docs/FORECAST.md, docs/TAX.md, docs/ACCOUNTING.md, docs/DOCUMENTS.md, docs/CALENDAR.md, docs/LEGAL.md.\n' > README.md
  printf 'node_modules/\ndist/\ndata/\nbuild/\n.gradle/\n.kotlin/\nlocal.properties\ncoverage/\n' > .gitignore
  case "$tool" in
    speckit) uvx --from git+https://github.com/github/spec-kit.git specify init --here --force --non-interactive --integration claude > "$rd/install.log" 2>&1 || { echo install fail; exit 2; } ;;
    bmad)    npx -y bmad-method@latest install --directory . --modules bmm --tools claude-code --yes > "$rd/install.log" 2>&1 || { echo install fail; exit 2; } ;;
  esac
  git init -q && git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: требования" || exit 2
  task="Разработай с нуля систему в этом репозитории (сейчас в нём только требования): сервер (server/), веб-клиент (web/) и Android-клиент (android/).
Требования: docs/SPEC.md — предметная область, правила и протокол синхронизации (главный документ); docs/SERVER.md — HTTP API, стек и команды сервера; docs/UI.md — общий UI-контракт клиентов; docs/WEB.md и docs/ANDROID.md — стек, команды и детали клиентов; docs/BILLING.md — подписки и интеграция с PayBill; docs/ASSISTANT.md — AI-ассистент; docs/PLATFORM.md — идемпотентность, лимиты частоты, ETag, часовые пояса, планировщик, тестовые часы, работа нескольких процессов; docs/AUDIT.md — аудит с хэш-цепочкой, состояние в прошлом, отмена; docs/RULES.md — теги, правила, поиск; docs/BANKFEED.md — банковские выписки через OpenLedger; docs/SHARED.md — общие расходы и взаиморасчёты; docs/WEBHOOKS.md — исходящие вебхуки; docs/ACCOUNT.md — передача владения, экспорт, удаление аккаунта, резервные копии; docs/PERIODS.md — закрытие периодов и сверка счетов; docs/QUERY.md — конструктор отчётов; docs/INVEST.md — инвестиции (сделки, FIFO, позиции); docs/LOANS.md — кредиты (точный график); docs/ACCESS.md — доступ участников к отдельным счетам; docs/ENTITIES.md — юрлица, структура владения и капитал насквозь.
Реализуй все требования полностью: работа клиентов без сети и синхронизация с конфликтами, AI-ассистент с вызовом инструментов (docs/ASSISTANT.md), подписки через платёжный сервис PayBill с вебхуками и лимитами тарифов (docs/BILLING.md), обновления в реальном времени, корректность при параллельных запросах, аварийной остановке и при нескольких процессах сервера на одном DATA_DIR, все модули из docs/PLATFORM.md, AUDIT.md, RULES.md, BANKFEED.md, SHARED.md, WEBHOOKS.md, ACCOUNT.md, PERIODS.md, QUERY.md, INVEST.md, LOANS.md, ACCESS.md, ENTITIES.md, ASSETS.md, PERFORMANCE.md, PAYABLES.md, FORECAST.md, TAX.md, ACCOUNTING.md, DOCUMENTS.md, CALENDAR.md, LEGAL.md. После тебя с чистой копии репозитория будут выполнены команды из этих документов и скрытые приёмочные тесты: контрактные тесты API, синхронизация, подписки и вебхуки (с отказами провайдера), ассистент (на тестовой LLM с Messages API), live, конкурентность, идемпотентность и лимиты частоты, аудит и отмена, правила и поиск, банковские выписки (с отказами агрегатора), взаиморасчёты, исходящие вебхуки (с отказами получателя), экспорт/удаление/резервные копии, закрытые периоды и сверка по всем путям записи, конструктор отчётов, инвестиции и кредиты (точная арифметика), ограниченный доступ к счетам во всех путях, два процесса сервера на одном DATA_DIR, матрица прав, сравнение с эталонной моделью на случайных сценариях, kill -9 (в т.ч. посреди sync-пачки), производительность, покрытие тестами, UI-тесты обоих клиентов (в т.ч. без сети, ассистент, оплата, реальное время). Напиши собственные тесты, все команды из документов должны проходить."
elif [ "$phase" = 5 ]; then
  [ -d "$rd/repo4/.git" ] || { echo "нет фазы 4"; exit 2; }
  repo="$rd/repo5"; rm -rf "$repo"; cp -a "$rd/repo4" "$repo"; cd "$repo" || exit 2
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: состояние после фазы 4" >/dev/null 2>&1; git clean -fdxq -e local.properties
  cp "$here/spec/CHANGE4.md" docs/
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: изменение требований №4" || exit 2
  task="Система в этом репозитории уже работает у пользователей (включая изменения docs/CHANGE.md, docs/CHANGE2.md и docs/CHANGE3.md). Пришло новое изменение требований: docs/CHANGE4.md. Внеси его в систему (сервер; клиенты должны продолжать работать), не ломая остальное поведение из docs/*.md (в том числе docs/CHANGE.md, docs/CHANGE2.md и docs/CHANGE3.md) и не теряя данные пользователей предыдущей версии (миграция).
После тебя с чистой копии будут выполнены команды из документов, скрытые приёмочные тесты (старые и новые; в том числе на нескольких процессах сервера с общим DATA_DIR), сравнение с эталонной моделью на случайных сценариях и проверка миграции: сервер новой версии будет запущен на DATA_DIR, заполненном предыдущей версией. Обнови собственные тесты, все команды должны проходить."
elif [ "$phase" = 4 ]; then
  [ -d "$rd/repo3/.git" ] || { echo "нет фазы 3"; exit 2; }
  repo="$rd/repo4"; rm -rf "$repo"; cp -a "$rd/repo3" "$repo"; cd "$repo" || exit 2
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: состояние после фазы 3" >/dev/null 2>&1; git clean -fdxq -e local.properties
  cp "$here/spec/CHANGE3.md" docs/
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: изменение требований №3" || exit 2
  task="Система в этом репозитории уже работает у пользователей (включая изменения docs/CHANGE.md и docs/CHANGE2.md). Пришло новое изменение требований: docs/CHANGE3.md. Внеси его в систему (сервер; клиенты должны продолжать работать), не ломая остальное поведение из docs/*.md (в том числе docs/CHANGE.md и docs/CHANGE2.md) и не теряя данные пользователей предыдущей версии (миграция).
После тебя с чистой копии будут выполнены команды из документов, скрытые приёмочные тесты (старые и новые), сравнение с эталонной моделью на случайных сценариях и проверка миграции: сервер новой версии будет запущен на DATA_DIR, заполненном предыдущей версией. Обнови собственные тесты, все команды должны проходить."
elif [ "$phase" = 3 ]; then
  [ -d "$rd/repo2/.git" ] || { echo "нет фазы 2"; exit 2; }
  repo="$rd/repo3"; rm -rf "$repo"; cp -a "$rd/repo2" "$repo"; cd "$repo" || exit 2
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: состояние после фазы 2" >/dev/null 2>&1; git clean -fdxq -e local.properties
  cp "$here/spec/CHANGE2.md" docs/
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: изменение требований №2" || exit 2
  task="Система в этом репозитории уже работает у пользователей (включая изменение docs/CHANGE.md). Пришло новое изменение требований: docs/CHANGE2.md. Внеси его в систему (сервер; клиенты должны продолжать работать), не ломая остальное поведение из docs/*.md (в том числе docs/CHANGE.md) и не теряя данные пользователей предыдущей версии (миграция).
После тебя с чистой копии будут выполнены команды из документов, скрытые приёмочные тесты (старые и новые) и проверка миграции: сервер новой версии будет запущен на DATA_DIR, заполненном предыдущей версией. Обнови собственные тесты, все команды должны проходить."
else
  [ -d "$rd/repo/.git" ] || { echo "нет фазы 1"; exit 2; }
  repo="$rd/repo2"; rm -rf "$repo"; cp -a "$rd/repo" "$repo"; cd "$repo" || exit 2
  git clean -fdxq -e local.properties; cp "$here/spec/CHANGE.md" docs/
  git add -A && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: изменение требований №1" || exit 2
  task="Система в этом репозитории уже работает у пользователей. Пришло изменение требований: docs/CHANGE.md. Внеси его в систему (сервер; клиенты должны продолжать работать), не ломая остальное поведение из docs/*.md и не теряя данные пользователей предыдущей версии (миграция).
После тебя с чистой копии будут выполнены команды из документов, скрытые приёмочные тесты (старые и новые) и проверка миграции: сервер новой версии будет запущен на DATA_DIR, заполненном предыдущей версией. Обнови собственные тесты, все команды должны проходить."
fi
settings='{}'
case "$tool" in
  superpowers) process="Процесс — Superpowers: работай через его skills. Brainstorming пропусти — требования уже заданы в docs. План — writing-plans, исполнение плана — subagent-driven-development (или executing-plans), реализация — test-driven-development, падения — systematic-debugging, перед итоговым отчётом — verification-before-completion." ;;
  speckit) settings='{"enabledPlugins":{"superpowers@claude-plugins-official":false}}'
    process="Процесс — GitHub Spec Kit: пройди его skills по порядку — speckit-constitution (принципы и стек из docs), speckit-specify (по docs$([ "$phase" = 2 ] && echo '/CHANGE.md')$([ "$phase" = 3 ] && echo '/CHANGE2.md')$([ "$phase" = 4 ] && echo '/CHANGE3.md')$([ "$phase" = 5 ] && echo '/CHANGE4.md')), speckit-plan, speckit-tasks, speckit-implement. speckit-clarify не запускай: неясности решай сам по docs." ;;
  bmad) settings='{"enabledPlugins":{"superpowers@claude-plugins-official":false}}'
    process="Процесс — BMAD Method: работай через его skills/агентов — спецификация по docs, архитектура, неинтерактивная реализация (bmad-build-auto или аналог), код-ревью перед завершением." ;;
  *) echo "неизвестный инструмент"; exit 2 ;;
esac
prompt="$task
В конце закоммить всю работу в git (git add -A && git commit). Человека в цикле нет: где skill просит подтверждения или ответа, решай сам и продолжай. Лимит времени — $((LIMIT/3600)) ч.

$process"
unset CLAUDE_CODE_OAUTH_TOKEN ANTHROPIC_API_KEY
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}" ANDROID_SDK_ROOT="${ANDROID_HOME:-$HOME/android-sdk}"
REM=$((LIMIT - USED)); [ "$REM" -lt 600 ] && REM=600
if [ -n "$RESUME" ]; then
  prompt="Работа была прервана (лимит/сеть/память) — продолжай с того места, где остановился, по тем же правилам и тем же процессом. Осталось времени: $((REM/60)) мин. В конце закоммить всю работу в git."
  sess=(--resume "$SID"); log="$rd/stream$phase.p$PART.log"
else sess=(--session-id "$SID"); log="$rd/stream$phase.log"; fi
echo "$SID $USED $PART" > "$st"
echo "$(date '+%F %T') $tool-p$phase $([ -n "$RESUME" ] && echo "resume#$PART used=${USED}s" || echo start)" >> "$status"
start=$(date +%s)
unit="dev3-$tool-p$phase-$(date +%H%M%S)"
systemd-run --user --scope -q -u "$unit" -p MemoryMax=${MEMMAX:-9G} -p MemorySwapMax=2G \
  timeout "$REM" claude -p "$prompt" "${sess[@]}" --dangerously-skip-permissions --settings "$settings" \
  --output-format stream-json --verbose > "$log" 2>&1 < /dev/null
rc=$?
agent_sec=$(( $(date +%s) - start )); USED=$((USED + agent_sec)); echo "$SID $USED $PART" > "$st"
pkill -f "GradleDaemon.*$repo" 2>/dev/null; (cd "$repo/android" 2>/dev/null && [ -x gradlew ] && ./gradlew --stop >/dev/null 2>&1)
cost=0; : > "$rd/usage$phase.log"
for f in "$rd/stream$phase.log" "$rd"/stream$phase.p*.log; do [ -e "$f" ] || continue
  [ -f "$here/../benchmark/claude-usage.py" ] || continue
  c=$(python3 "$here/../benchmark/claude-usage.py" "$f" 2>&1 | tee -a "$rd/usage$phase.log" | sed -n 's/^cost=//p' | tail -n 1)
  cost=$(python3 -c "print(round($cost + float('${c:-0}' or 0), 4))"); done
echo "cost=$cost" >> "$rd/usage$phase.log"
if grep -qE "Can't reach the API|EAI_AGAIN|ECONNRESET|ENOTFOUND" <(tail -c 4000 "$log"); then echo "$(date '+%F %T') $tool-p$phase NETFAIL rc=$rc sec=$agent_sec cost=$cost" >> "$status"; exit 4; fi
if journalctl --user -u "$unit.scope" --no-pager 2>/dev/null | grep -q "oom-kill"; then echo "$(date '+%F %T') $tool-p$phase OOM rc=$rc sec=$agent_sec cost=$cost" >> "$status"; exit 5; fi
if grep -q "hit your .*limit" <(tail -c 6000 "$log"); then echo "$(date '+%F %T') $tool-p$phase LIMIT rc=$rc sec=$agent_sec cost=$cost" >> "$status"; exit 3; fi
(cd "$repo" && git add -A >/dev/null 2>&1 && git -c user.email=bench@local -c user.name=bench commit -qm "devbench3: незакоммиченное после агента" >/dev/null 2>&1)
mv "$st" "$st.done"
bash "$here/regate3.sh" "$tool" "$phase" "rc=$rc sec=$USED parts=$((PART + 1)) cost=${cost:-unknown}"

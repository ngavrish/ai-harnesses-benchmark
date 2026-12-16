#!/usr/bin/env bash
# Единые гейты benchmark для любого харнеса. Запускать из корня репозитория ezlynk_aa_web.
#   BENCH_VARIANT=archon bash gate.sh static|green|stable|quality|all <Case ID>
# Код возврата 0 — гейт пройден. Результат каждого гейта уходит оценкой в Langfuse
# (если он поднят): окружение = вариант харнеса, сессия = <вариант>/<Case ID>.
set -u
stage="${1:?stage: static|green|stable|quality|all}"; id="${2:?Case ID}"
here="$(cd "$(dirname "$0")" && pwd)"
variant="${BENCH_VARIANT:-unknown}"
f="tests/web/WIP/$id.spec.ts"

# Значения из .env репозитория (адрес стенда и данные кейсов) попадают в окружение тестов; строки читаются буквально.
load_env() {
  [ -f .env ] || return 0
  local k v
  while IFS='=' read -r k v || [ -n "$k" ]; do
    case "$k" in ''|\#*) continue ;; esac
    [ -z "${!k+x}" ] && export "$k=$v"
  done < .env
}
load_env

# report <имя> <число>: одна оценка в Langfuse; недоступность Langfuse гейт не роняет.
report() {
  local env="$here/langfuse/.env"; [ -f "$env" ] || return 0
  local pk sk host
  pk=$(grep -m1 '^LANGFUSE_INIT_PROJECT_PUBLIC_KEY=' "$env" | cut -d= -f2-)
  sk=$(grep -m1 '^LANGFUSE_INIT_PROJECT_SECRET_KEY=' "$env" | cut -d= -f2-)
  host="${LANGFUSE_BASE_URL:-http://localhost:3000}"
  curl -s -m 10 -o /dev/null -u "$pk:$sk" -H 'Content-Type: application/json' \
    -d "[{\"name\":\"$1\",\"value\":$2,\"dataType\":\"NUMERIC\",\"sessionId\":\"$variant/$id\",\"environment\":\"$variant\",\"metadata\":{\"variant\":\"$variant\",\"case\":\"$id\"}}]" \
    "$host/api/public/scores" || true
}

# static проверяет только файлы, изменённые с начала этого кейса (время берётся из журнала хода варианта):
# иначе ошибки в тестах предыдущих кейсов валили бы static всем следующим. Без журнала — полная проверка проекта.
static_gate() {
  local ts marker files out rel
  ts=$(grep " $id start$" "$here/logs/$variant.status" 2>/dev/null | tail -n 1 | cut -c1-19)
  if [ -z "$ts" ]; then npm run check:push; return; fi
  marker=$(mktemp); touch -d "$ts" "$marker"
  files=$(find src tests scripts -type f \( -name '*.ts' -o -name '*.mjs' \) -newer "$marker" 2>/dev/null | sort)
  rm -f "$marker"
  if [ -z "$files" ]; then echo "GATE static: с начала кейса нет изменённых файлов"; return 1; fi
  echo "Файлы кейса:"; echo "$files"
  # shellcheck disable=SC2086
  npx eslint --max-warnings=0 $files || return 1
  # shellcheck disable=SC2086
  npx prettier --check $files || return 1
  out=$(npx tsc --noEmit 2>&1); rel=$(echo "$out" | grep -F -f <(echo "$files"))
  if [ -n "$rel" ]; then echo "$rel"; return 1; fi
}

green_gate() {
  test -f "$f" || { echo "GATE green: нет файла $f"; return 1; }
  if grep -nE "test\.(skip|fixme|only)|waitForTimeout" "$f"; then echo "GATE green: запрещённые конструкции в тесте"; return 1; fi
  local out code
  out=$(ALLURE_PUBLISH=false npm run test:web -- "$f" --reporter=line 2>&1); code=$?
  echo "$out" | tail -40
  [ $code -eq 0 ] && echo "$out" | grep -q " passed" && ! echo "$out" | grep -qE "[0-9]+ (skipped|flaky)"
}

stable_gate() {
  local out code
  out=$(ALLURE_PUBLISH=false npm run test:web -- "$f" --repeat-each=3 --retries=0 --reporter=line 2>&1); code=$?
  echo "$out" | tail -40
  [ $code -eq 0 ] && ! echo "$out" | grep -qE "[0-9]+ (skipped|flaky|failed)"
}

# Полнота: каждый пункт "Expected results" кейса (номер вида 6.2) упомянут в тесте.
quality_gate() {
  test -f "$f" || { echo "GATE quality: нет файла $f"; return 1; }
  local ids total=0 covered=0 missing="" i
  ids=$(sed -n '/^## Expected results/,/^## Cleanup/p' "$here/cases/$id.md" | grep -oE '^[0-9]+\.[0-9]+ ' | tr -d ' ')
  for i in $ids; do
    total=$((total+1))
    if grep -qE "(^|[^0-9.])${i//./\\.}([^0-9]|$)" "$f"; then covered=$((covered+1)); else missing="$missing $i"; fi
  done
  echo "Expected results: $covered из $total; нет в тесте:${missing:- —}"
  [ "$total" -gt 0 ] && report expected_coverage "$(awk "BEGIN{printf \"%.3f\", $covered/$total}")"
  report asserts "$(grep -cE '\bexpect\s*\(' "$f")"
  [ "$total" -gt 0 ] && [ "$covered" -eq "$total" ]
}

run() {
  if "$1_gate"; then echo "GATE $1: PASS"; report "gate_$1" 1
  else echo "GATE $1: FAIL"; report "gate_$1" 0; return 1; fi
}

case "$stage" in
  static|green|stable|quality) run "$stage" ;;
  all) run static && run green && run stable && run quality ;;
  *) echo "unknown stage $stage"; exit 2 ;;
esac

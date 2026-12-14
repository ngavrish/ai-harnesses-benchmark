#!/usr/bin/env bash
# Очередь devbench3: Claude-инструменты по одному локально (сначала все фазы 1, потом фазы 2); mercdev — mercdev-chain2.sh параллельно.
#   setsid nohup bash queue2.sh >/dev/null 2>&1 < /dev/null & disown
here="$(cd "$(dirname "$0")" && pwd)"; cd "$here"
echo "$(date '+%F %T') queue start" >> logs/devbench3.status
# ждём, пока доиграет локальный прогон devbench2 (по одному Claude-прогону на машине)
while pgrep -f 'devbench2/run-dev2.sh' >/dev/null || pgrep -f 'claude -p Разработай с нуля систему' >/dev/null; do sleep 300; done
# калибровка сложности: пока только speckit-p1 (+ mercdev отдельно); остальные — после того, как задача начнёт валить инструменты
# фазы 2: по одному локально
for job in "speckit 5" "bmad 5" "superpowers 5"; do
  [ "${job#* }" = 2 ] && until [ -e "$here/PHASE2_READY" ]; do sleep 300; done
  while :; do
    bash run-dev3.sh $job; rc=$?
    if [ $rc -eq 4 ]; then until getent hosts api.anthropic.com >/dev/null && curl -s -m 10 -o /dev/null https://api.anthropic.com; do sleep 60; done; continue; fi
    if [ $rc -eq 5 ] && [ -z "${oomretry:-}" ]; then oomretry=1; echo "$(date '+%F %T') ${job/ /-p} OOM — повтор с MEMMAX=11G" >> logs/devbench3.status; export MEMMAX=11G; continue; fi
    unset oomretry MEMMAX
    [ $rc -ne 3 ] && break
    echo "$(date '+%F %T') ${job/ /-p} лимит Claude — жду 30 мин" >> logs/devbench3.status; sleep 1800
  done
done
echo "$(date '+%F %T') queue done" >> logs/devbench3.status

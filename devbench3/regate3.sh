#!/usr/bin/env bash
# bash regate3.sh <tool> <phase> [доп. текст в статус] — гейты прогона под общим замком (не больше одного гейта одновременно)
here="$(cd "$(dirname "$0")" && pwd)"; tool=$1; phase=$2; rd="$here/runs/$tool"
repo=$([ "$phase" = 1 ] && echo "$rd/repo" || echo "$rd/repo$phase")
prev=$(case "$phase" in 3) echo "$rd/repo2";; 4) echo "$rd/repo3";; 5) echo "$rd/repo4";; *) echo "$rd/repo";; esac)
PHASE=$phase PREV="$prev" flock /tmp/devbench2-gate.lock systemd-run --user --scope -q -p MemoryMax=6G -p MemorySwapMax=1G \
  -E PHASE=$phase -E PREV="$prev" -E HOME="$HOME" -E PATH="$PATH" python3 "$here/gate3.py" "$repo" "$rd/gates$phase" > "$rd/gates$phase.log" 2>&1
g=$(grep -oE '^GATE [a-z0-9_]+: (PASS|FAIL)' "$rd/gates$phase.log" | awk '{printf "%s=%s ", substr($2,1,length($2)-1), $3}')
echo "$(date '+%F %T') $tool-p$phase gated ${3:-} $g" >> "$here/logs/devbench3.status"

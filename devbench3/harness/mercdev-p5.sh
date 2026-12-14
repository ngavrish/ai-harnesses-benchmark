#!/usr/bin/env bash
# mercdev фаза 5 (CHANGE4.md) на Claude (opus): та же задача, новый чат; затем гейты
cd "$(dirname "$0")"
python3 -u mdai-dev3.py 5 >> logs/mercdev3.out 2>&1

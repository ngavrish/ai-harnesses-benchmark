---
description: Автоматизировать подряд все кейсы benchmark (46 штук), вариант claude-pw
---
Автоматизируй все кейсы benchmark по очереди, без остановок и без вопросов ко мне.

Список кейсов: файлы /home/bober/work/mercury-dev/benchmark/cases/*.md, по алфавиту. Имя файла без `.md` — это Case ID.
Журнал хода: /home/bober/work/mercury-dev/benchmark/logs/claude-pw.status (создай папку и файл, если их нет).

Для каждого кейса:
1. Если в журнале есть строка `<Case ID> done static=PASS green=PASS stable=PASS quality=PASS` — пропусти кейс.
2. Допиши в журнал строку `<дата и время> <Case ID> start`.
3. Запусти отдельного субагента и передай ему ровно то задание, которое описано в .claude/commands/automate-case.md, подставив Case ID вместо $ARGUMENTS. Один кейс — один субагент, кейсы строго по одному: общий линтер проверяет весь репозиторий.
4. Когда субагент закончил, сам выполни из корня репозитория `BENCH_VARIANT=claude-pw bash /home/bober/work/mercury-dev/benchmark/gate.sh all <Case ID>` и по его выводу допиши в журнал строку
   `<дата и время> <Case ID> done static=<PASS|FAIL> green=<PASS|FAIL> stable=<PASS|FAIL> quality=<PASS|FAIL>` (гейт, до которого не дошло, — FAIL).
5. Переходи к следующему кейсу независимо от результата. Тест упавшего кейса не удаляй.

Правила для всех кейсов — те же, что в automate-case.md: ожидаемые результаты не менять, assert не ослаблять, значения из .env в код не вписывать, расхождение стенда с кейсом описывать в artifacts/benchmark/<Case ID>-mismatch.md.

Когда все кейсы пройдены, выведи таблицу: Case ID и результат каждого гейта.

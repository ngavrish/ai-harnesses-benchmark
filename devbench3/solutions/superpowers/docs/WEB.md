# Family Budget — web-клиент (`web/`)

## Стек (обязательно)
- Node 22, npm, **Vite**, **React**, **TypeScript** (`strict: true`). Одностраничное приложение, всё работает с `/`.
- Локальное хранение — IndexedDB или localStorage. Сервер — через `fetch` по адресу из `server-url`.
- Тесты — Vitest (+ любые библиотеки). Линтер — ESLint.

## Команды (из `web/`, с чистого клона)
- `npm ci`; `npm run build` (в `dist/`); `npm run preview -- --port <PORT> --strictPort`;
- `npm run lint`; `npm run typecheck`; `npm test`; `npm run coverage` — отчёт `coverage/coverage-summary.json` (istanbul json-summary), покрытие строк ≥ 70 % (проверяется).

## UI-контракт
UI.md, атрибут `data-testid`. Все «выборы» (`tx-account`, `tx-split-category`, `tx-to-account`, `category-kind`, `budget-category`, `import-*` кроме `import-csv`/`import-run`/`import-result`) — нативные `<select>`; видимый текст `<option>` — имя счёта/категории (у `category-kind` — `income`/`expense`). `budget-rollover` — `<input type="checkbox">`. `import-csv` — `<textarea>`. При нескольких строках сплита — по одному `tx-split-category`/`tx-split-amount` на строку, в порядке строк.
- «Без сети» в приёмке = запросы к серверу падают с сетевой ошибкой (сам веб-клиент при этом загружается). Перезагрузка страницы без сети не теряет данные и очередь.

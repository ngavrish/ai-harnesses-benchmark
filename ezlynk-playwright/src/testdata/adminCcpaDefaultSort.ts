import type { CcpaSortColumn } from './adminCcpaColumnSort.js';

const CASE_ID = 'AA-901263-001';

/** Столбец "Date" таблицы заявок и пункт ожидаемого результата 1.1 кейса. */
const DATE_COLUMN: CcpaSortColumn = {
  name: 'Date',
  sortBy: 'date',
  cellIndex: 0,
  expected: '1.1 Заявки отсортированы по столбцу "Date"; самые новые заявки находятся сверху.',
};

/** Данные кейса AA-901263-001: исходная сортировка заявок "Do Not Sell My Personal Info" — новые сверху. */
export const ADMIN_CCPA_DEFAULT_SORT = {
  caseId: CASE_ID,
  title: 'Заявки отсортированы по дате, новые заявки отображаются сверху',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** API списка заявок CCPA (страницы по 15 записей). */
  api: { ccpaList: '/api/admin/ccpa' },
  dateColumn: DATE_COLUMN,
  /** Ожидаемая сортировка страницы без изменения пользователем: "Date" по убыванию. */
  expectedSort: { sortBy: 'date', sortDir: 'desc' },
  /** Минимум различающихся дат заявок (Test Data кейса). */
  minDistinctDates: 2,
  /** Сколько заявок запросить из API для проверки Test Data (на стенде их ~430). */
  preconditionTake: 1000,
  /** Сколько ждать первой страницы списка заявок. */
  listTimeoutMs: 30000,
  /** Таймаут теста: ~30 страниц бесконечной прокрутки. */
  testTimeoutMs: 300_000,
};

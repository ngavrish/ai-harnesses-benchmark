const CASE_ID = 'AA-901266-001';

/** Ключ сортировки столбца: так его называют адрес страницы и API списка заявок CCPA. */
export type CcpaSortKey = 'date' | 'name' | 'email';

/** Столбец таблицы заявок: заголовок, ключ сортировки, индекс ячейки и пункт ожидаемого результата. */
export type CcpaSortColumn = {
  name: string;
  sortBy: CcpaSortKey;
  cellIndex: number;
  expected: string;
};

/** Шаг 1: столбец "Date". */
const DATE_COLUMN: CcpaSortColumn = {
  name: 'Date',
  sortBy: 'date',
  cellIndex: 0,
  expected: '1.1 Заявки упорядочены по "Date" в выбранном направлении.',
};

/** Шаг 2: столбец "Name". */
const NAME_COLUMN: CcpaSortColumn = {
  name: 'Name',
  sortBy: 'name',
  cellIndex: 1,
  expected: '2.1 Заявки упорядочены по "Name" в выбранном направлении.',
};

/** Шаг 3: столбец "Email"; его пункт 3.1 — финальная проверка сценария (он же в uiExpectedResults.json). */
const EMAIL_COLUMN: CcpaSortColumn = {
  name: 'Email',
  sortBy: 'email',
  cellIndex: 2,
  expected: '3.1 Заявки упорядочены по "Email" в выбранном направлении.',
};

/** Данные кейса AA-901266-001: сортировка таблицы заявок "Do Not Sell My Personal Info" по столбцам. */
export const ADMIN_CCPA_COLUMN_SORT = {
  caseId: CASE_ID,
  title: 'Таблица заявок сортируется по столбцам "Date", "Name" и "Email"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** API списка заявок CCPA (страницы по 15 записей, skip — число уже загруженных строк). */
  api: { ccpaList: '/api/admin/ccpa' },
  dateColumn: DATE_COLUMN,
  nameColumn: NAME_COLUMN,
  emailColumn: EMAIL_COLUMN,
  /** Исходная сортировка страницы, которую возвращает Cleanup. */
  defaultSort: { sortBy: 'date', sortDir: 'desc' },
  /** Максимум кликов по заголовку "Date" в Cleanup. */
  restoreClicksLimit: 3,
  /** Минимум различающихся значений, при котором порядок можно проверить (Test Data кейса). */
  minRequestsCount: 2,
  /** Сколько заявок запросить из API для проверки Test Data (на стенде их ~420). */
  preconditionTake: 1000,
  /** Сколько ждать перерисовки таблицы после клика по заголовку. */
  listTimeoutMs: 30000,
  /** Шаг прокрутки колесом, после которого бесконечная прокрутка подгружает следующие 15 заявок. */
  scrollStepPx: 2000,
  /** Сколько ждать новых строк после одной прокрутки. */
  pageLoadTimeoutMs: 10000,
  /** Прокрутки подряд без новых строк, после которых загрузка считается сломанной. */
  scrollAttempts: 3,
  /** Таймаут теста: три столбца по ~30 страниц бесконечной прокрутки. */
  testTimeoutMs: 600_000,
};

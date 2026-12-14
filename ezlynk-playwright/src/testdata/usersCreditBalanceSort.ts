const CASE_ID = 'AA-901245-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/** Столбец таблицы, по которому сортирует шаг кейса. */
export type SortColumnKey = 'name' | 'email';

/** Данные кейса AA-901245-001: сортировка "Users Credit Balance" по "Name" и "Email". */
export const USERS_CREDIT_BALANCE_SORT = {
  caseId: CASE_ID,
  title: 'Таблица "Users Credit Balance" сортируется по "Name" и "Email"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'shared-data',
        description:
          'Кастомеры стенда "AAT-CUST2 Customer" и "AAT-CUST2 Emp2" только читаются; ' +
          'сортировка хранится в браузере теста, Cleanup возвращает "Name" по возрастанию.',
      },
      {
        type: 'precondition-deviation',
        description:
          'При пустом "Search by name, email" стенд не показывает таблицу ("Start by typing user\'s name ' +
          'or email"), поэтому строки кастомеров вызываются фразой поиска AAT-CUST2.',
      },
    ],
  },
  readEnv,
  /** Таймаут теста: вход, поиск, два шага и Cleanup; ответ списка приходит 3–7 с. */
  testTimeoutMs: 180_000,
  /** Ожидание входа, загрузки страниц и ответа списка. */
  pageLoadTimeoutMs: 60_000,
  /** Задержка, после которой отрисованная кнопка начинает принимать нажатия. */
  buttonClickDelayMs: 300,
  /** Фраза поиска: несколько кастомеров стенда с различающимися именами и Email. */
  searchPhrase: 'AAT-CUST2',
  /** Минимальное число строк с различающимися значениями для осмысленной проверки сортировки. */
  minRows: 2,
  routes: { usersCreditBalance: '/wp/administration/usersCreditBalance' },
  /** GET /api/admin/InAppPurchase/FindCustomers — строки таблицы. */
  listRequest: /\/api\/admin\/InAppPurchase\/FindCustomers$/i,
  params: { sortBy: 'sortBy', sortDir: 'sortDir', phrase: 'phrase' },
  directions: { asc: 'asc', desc: 'desc' },
  /** Столбцы шагов: подпись заголовка, значение sortBy и номер ячейки строки. */
  columns: {
    name: { key: 'name' as SortColumnKey, title: 'Name', sortBy: 'name', cellIndex: 0 },
    email: { key: 'email' as SortColumnKey, title: 'Email', sortBy: 'email', cellIndex: 1 },
  },
  /** Исходная сортировка (Cleanup). */
  initialSort: { sortBy: 'name', sortDir: 'asc' },
  expected: {
    nameSort: '1.1 Строки упорядочены по "Name" в выбранном направлении.',
    emailSort: '2.1 Строки упорядочены по "Email" в выбранном направлении.',
  },
  texts: {
    logIn: 'Log in',
    search: 'Search by name, email',
  },
};

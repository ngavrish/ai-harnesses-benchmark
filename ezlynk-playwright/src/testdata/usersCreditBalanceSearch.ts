const CASE_ID = 'AA-901244-001';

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

/** Данные кейса AA-901244-001: поиск в "Users Credit Balance" по полному имени кастомера. */
export const USERS_CREDIT_BALANCE_SEARCH = {
  caseId: CASE_ID,
  title:
    'Поиск в "Users Credit Balance" показывает только пользователей, соответствующих имени или Email',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'shared-data',
        description:
          'Кастомеры стенда "AAT-CUST2 Customer" и "AAT-CUST2 Emp2" только читаются; тест ничего не создаёт.',
      },
      {
        type: 'precondition-deviation',
        description:
          'При пустом "Search by name, email" стенд не показывает таблицу ("Start by typing user\'s name ' +
          'or email"), поэтому строки для записи данных кейса выводятся фразой поиска AAT-CUST.',
      },
    ],
  },
  readEnv,
  /** Таймаут теста: вход, два поиска и Cleanup; ответ списка приходит 3–7 с. */
  testTimeoutMs: 180_000,
  /** Ожидание входа, загрузки страниц и ответа списка. */
  pageLoadTimeoutMs: 60_000,
  /** Задержка, после которой отрисованная кнопка начинает принимать нажатия. */
  buttonClickDelayMs: 300,
  /** Подготовительная фраза: выводит несколько кастомеров стенда с разными именами. */
  preparePhrase: 'AAT-CUST',
  routes: { usersCreditBalance: '/wp/administration/usersCreditBalance' },
  /** GET /api/admin/InAppPurchase/FindCustomers — строки таблицы. */
  listRequest: /\/api\/admin\/InAppPurchase\/FindCustomers$/i,
  params: { phrase: 'phrase' },
  /** Номера ячеек строки: Name и Email. */
  cells: { name: 0, email: 1 },
  expected: {
    searchByName:
      '1.1 В таблице остаются только записи, имя или Email которых содержит записанное имя; ' +
      'запись второго записанного кастомера отсутствует.',
  },
  texts: {
    logIn: 'Log in',
    search: 'Search by name, email',
  },
};

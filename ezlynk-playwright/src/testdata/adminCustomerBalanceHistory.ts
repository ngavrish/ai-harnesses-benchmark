const CASE_ID = 'AA-901247-001';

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

/** Данные кейса AA-901247-001: "Balance history report" кастомера показывает транзакции за период. */
export const ADMIN_CUSTOMER_BALANCE_HISTORY = {
  caseId: CASE_ID,
  title:
    '"Balance history report" показывает историю транзакций кастомера за период из выбора дат @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'shared-data',
        description:
          'Preconditions меняют баланс общего кастомера стенда "AAT-CUST2 Customer" (+1, затем -1): ' +
          'тест помечен @serial, Cleanup возвращает баланс, если -1 не сохранилось.',
      },
    ],
  },
  readEnv,
  /** Имя кастомера кейса ({{TECH_B_EMAIL}}). */
  customerName: 'AAT-CUST2 Customer',
  /** Таймаут теста: вход, поиск, два начисления, отчёт и Cleanup. */
  testTimeoutMs: 240_000,
  /** Ожидание входа и загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  /** Запас на расхождение часов стенда и раннера при поиске своих транзакций. */
  clockSkewMs: 60_000,
  /** Длина периода по умолчанию в днях: неделя до текущей даты. */
  defaultPeriodDays: 7,
  /** Начисление и списание из Preconditions. */
  credits: { add: 1, remove: -1 },
  routes: { usersCreditBalance: '/wp/administration/usersCreditBalance' },
  api: {
    /** GET /api/admin/InAppPurchase/FindCustomers — результаты поиска "Users Credit Balance". */
    findCustomers: /\/api\/admin\/InAppPurchase\/FindCustomers$/i,
    /** PUT /api/admin/InAppPurchase/<id>/credits сохраняет изменение баланса кастомера. */
    credits: /^\/api\/admin\/InAppPurchase\/[^/]+\/credits$/i,
    /** GET /api/admin/InAppPurchase/GenerateReport — транзакции и итоги отчёта. */
    report: /\/api\/admin\/InAppPurchase\/GenerateReport$/i,
  },
  /** Ожидаемый заголовок страницы отчёта (последняя "хлебная крошка"): имя кастомера, не email. */
  pageHeader: 'AAT-CUST2 Customer balance history',
  /** Строки своих транзакций: тип, детали и изменение баланса (списание — с длинным тире). */
  transactions: {
    type: 'Balance refill',
    added: { details: 'Added by administrator', change: '+1' },
    adjusted: { details: 'Adjusted by administrator', change: '–1' },
  },
  texts: {
    logIn: 'Log in',
    search: 'Search by name, email',
    addCredits: 'Add credits',
    balanceHistoryReport: 'Balance history report',
    submit: 'Submit',
    cancel: 'Cancel',
    reportSummary: 'REPORT SUMMARY',
    dateRange: 'Date range',
  },
};

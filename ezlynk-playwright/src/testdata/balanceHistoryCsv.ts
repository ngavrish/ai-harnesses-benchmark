/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-901049-001';

/** Данные кейса AA-901049-001: "Download CSV" на экране "Balance History" скачивает CSV-отчёт. */
export const BALANCE_HISTORY_CSV = {
  caseId: CASE_ID,
  title: '"Download CSV" скачивает CSV-отчёт истории баланса',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Медленный стенд: вход и первая загрузка портала занимают до минуты. */
  testTimeoutMs: 240000,
  loginTimeoutMs: 60000,
  downloadTimeoutMs: 60000,
  routes: { onboarding: '/wp/onboarding', balanceReport: '/wp/balanceReport' },
  /** Пункт выпадающего меню баланса и заголовок экрана. */
  menuItem: 'Balance history',
  screenTitle: 'Balance History',
  downloadButton: 'Download CSV',
  /** Признаки CSV-отчёта истории баланса: префикс имени, расширение и первая строка файла. */
  report: {
    fileNamePrefix: 'balance_history_',
    extension: '.csv',
    firstLine: 'Balance history report',
  },
  /** Пункт 1.1 — финальная проверка сценария. */
  expected: '1.1 В папке загрузок появляется CSV-отчёт истории баланса.',
};

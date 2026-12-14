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

const CASE_ID = 'AA-901168-001';

/** Данные кейса AA-901168-001: скачивание файла каждого типа лога на странице "Mobile and AA Logs". */
export const SUPPORT_LOGS_DOWNLOAD = {
  caseId: CASE_ID,
  title: 'Каждый доступный тип лога скачивается',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      adminEmail: readRequiredEnv('ADMIN_EMAIL'),
      adminPassword: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Типы логов в столбце "Log Files" в порядке шагов кейса. */
  logTypes: ['allLogs', 'webLogs', 'targetLogs', 'AAobservationLogs'],
  /** Заголовок вкладки браузера страницы "Mobile and AA Logs". */
  pageTitle: /^Mobile and AA logs\b/i,
  routes: { list: '/wp/log/support/list' },
  api: {
    list: '/api/admin/SupportLog',
    fileDownload: /^\/api\/admin\/SupportLog\/\d+\/SupportLogFile\/\d+\/download$/,
  },
  loginTimeoutMs: 60000,
  requestTimeoutMs: 30000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    downloaded: '2.1 Для каждого типа из списка скачивается файл выбранного тестового лога.',
  },
};

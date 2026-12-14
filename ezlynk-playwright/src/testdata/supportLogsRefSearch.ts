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

const CASE_ID = 'AA-901164-001';

/** Данные кейса AA-901164-001: поиск логов по ref# в разделе "Mobile and AA Logs". */
export const SUPPORT_LOGS_REF_SEARCH = {
  caseId: CASE_ID,
  title: 'Поиск по ref# в "Mobile and AA Logs" показывает соответствующие логи',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные администратора и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  texts: {
    logIn: 'Log in',
    searchPlaceholder: 'Search by email or ref # / notes',
    /** Заголовок блока деталей лога с ref# (CSS выводит его в верхнем регистре). */
    refPanelHeader: 'Ref # / Notes',
    emailPairKey: 'Email',
  },
  routes: {
    /** Стартовая страница администратора после входа. */
    firmware: '/wp/firmware/',
    /** Раздел "Mobile and AA Logs" (пункт меню "Support Logs"). */
    supportLogs: '/wp/log/support/list',
  },
  api: {
    /** Список логов: GET /api/admin/SupportLog?...&query=. */
    list: '/api/admin/SupportLog',
  },
  loginTimeoutMs: 60_000,
  testTimeoutMs: 180_000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    refSearch:
      '1.1 Отображаются логи с записанным ref#; запись второго лога с другим ref# отсутствует.',
  },
};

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

const CASE_ID = 'AA-901166-001';

/** Данные кейса AA-901166-001: прокрутка списка логов страницы "Mobile and AA Logs". */
export const SUPPORT_LOGS_SCROLL = {
  caseId: CASE_ID,
  title: 'Прокрутка позволяет просматривать логи за пределами видимой области',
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
  /**
   * Размер окна браузера. На стенде всего 2 лога (их присылает мобильное приложение, через веб
   * не создаются), и при обычной высоте окна список помещается целиком. При высоте 340 px вторая
   * запись целиком ниже видимой области — так выполняется условие кейса "список не помещается".
   */
  viewport: { width: 1280, height: 340 },
  menu: {
    supportLogs: 'a.sidebar-item[href="/wp/log/support/list"]',
  },
  routes: {
    supportLogs: '/wp/log/support/list',
  },
  api: {
    /** Список логов: порции skip/take. */
    list: '/api/admin/SupportLog',
  },
  /** Доля высоты окна, на которую прокручивается список за один шаг колеса мыши. */
  scrollStepRatio: 0.8,
  loginTimeoutMs: 60000,
  scrollTimeoutMs: 10000,
  testTimeoutMs: 120000,
  /** Пункт Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    scrolled: '1.1 Список прокручивается.',
    revealed: '1.1 Список прокручивается и показывает записи, находившиеся ниже видимой области.',
  },
};

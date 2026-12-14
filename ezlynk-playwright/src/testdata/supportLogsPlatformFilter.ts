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

const CASE_ID = 'AA-901163-001';

/** Платформа лога: значение списка "Platform" и код параметра platform в API. */
export type LogPlatform = { name: 'iOS' | 'Android'; code: string };

/** Данные кейса AA-901163-001: фильтр "Platform" на странице "Mobile and AA Logs". */
export const SUPPORT_LOGS_PLATFORM_FILTER = {
  caseId: CASE_ID,
  title: 'Фильтр платформы показывает логи выбранной iOS или Android',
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
  platforms: {
    ios: { name: 'iOS', code: '1' } as LogPlatform,
    android: { name: 'Android', code: '2' } as LogPlatform,
  },
  /** Подпись списка без выбранного значения. */
  emptyFilterLabel: 'Platform',
  /** Заголовок вкладки браузера страницы "Mobile and AA Logs". */
  pageTitle: /^Mobile and AA logs\b/i,
  /** Модели устройств Apple: лог такого устройства относится к iOS, любого другого — к Android. */
  appleDevicePattern: /^\s*(iPhone|iPad|iPod)/i,
  detailsKeys: {
    email: /^\s*Email\s*$/,
    deviceModel: /^\s*Device model\s*$/,
    refNotes: /^\s*Ref # \/ Notes\s*$/i,
  },
  routes: { list: '/wp/log/support/list' },
  api: { list: '/api/admin/SupportLog' },
  loginTimeoutMs: 60000,
  requestTimeoutMs: 30000,
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    ios: '2.1 Каждый отображаемый лог относится к iOS.',
    android: '3.1 Каждый отображаемый лог относится к Android.',
  },
};

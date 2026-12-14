import { createRunName } from './runData.js';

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

const CASE_ID = 'AA-901233-001';

/** Данные кейса AA-901233-001: загрузка действительного файла в "Admin-Configurable Functionality". */
export const ADMIN_CONFIG_UPLOAD = {
  caseId: CASE_ID,
  title:
    'Загрузка действительного файла в "Admin-Configurable Functionality" показывает имя нового файла на странице @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Адрес AA web стенда из окружения.
   * @returns Значение WEB_BASE_URL.
   */
  get baseUrl(): string {
    return readRequiredEnv('WEB_BASE_URL');
  },
  /**
   * Учётная запись администратора AA из окружения.
   * @returns Email и пароль.
   */
  get admin(): { email: string; password: string } {
    return { email: readRequiredEnv('ADMIN_EMAIL'), password: readRequiredEnv('ADMIN_PASSWORD') };
  },
  /**
   * Собирает имя файла шага 1: "AA-901233 config" с меткой прогона.
   * @returns Имя файла без расширения.
   */
  get caseFileBaseName(): string {
    return createRunName('AA-901233 config');
  },
  /**
   * Собирает имя файла шага 1 с расширением исходного файла.
   * @param extension — Расширение исходного файла, например ".xml".
   * @returns Имя файла кейса.
   */
  formatCaseFileName(extension: string): string {
    return `${this.caseFileBaseName}${extension}`;
  },
  routes: {
    login: '/account/login',
    section: '/wp/administration/AdminConfigurableFunctionality',
  },
  /** Адрес портала после входа. */
  portalUrl: /\/wp\//,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    config: '/api/admin/inapppurchase/config',
    download: '/api/admin/inapppurchase/downloadconfig',
    file: '/api/file',
    upload: '/api/admin/inapppurchase/uploadconfig',
  },
  texts: {
    logIn: 'Log in',
    confirm: /^\s*Confirm\s*$/,
    submit: /^\s*Submit\s*$/,
  },
  mimeType: 'text/xml',
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  pageLoadTimeoutMs: 60_000,
  uploadTimeoutMs: 60_000,
  testTimeoutMs: 300_000,
  expectedAccepted:
    '2.1 Файл принят без сообщения об ошибке; на странице в качестве текущего файла отображается имя "AA-901233 config".',
  expected:
    '3.1 После обновления страницы в качестве текущего файла по-прежнему отображается имя "AA-901233 config".',
};

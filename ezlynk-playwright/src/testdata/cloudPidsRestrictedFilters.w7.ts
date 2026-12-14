import { CLOUD_PIDS_RESTRICTED_SEARCH } from './cloudPidsRestrictedSearch.w7-1.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901301-001';

/** Роль конфигурации кейса: что записано в её "AVAILABLE TO". */
export type FilterCaseRole = 'email' | 'sn' | 'other';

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

/**
 * Формирует имя конфигурации кейса с меткой прогона.
 * @param role — Роль конфигурации: email, sn или other.
 * @returns Имя вида "AA-901301 email <метка прогона>".
 */
function formatConfigurationName(role: FilterCaseRole): string {
  return createRunName(`AA-901301 ${role}`);
}

const EXPECTED_EMAIL =
  '1.1 В списке отображаются только Restricted-конфигурации, в поле "AVAILABLE TO" которых содержится {{MAIL_LOCAL}}+aa901301-filter@{{MAIL_DOMAIN}}, в том числе "AA-901301 email"; конфигурации "AA-901301 sn" и "AA-901301 other" не отображаются.';
const EXPECTED_SN =
  '2.1 В списке отображаются только Restricted-конфигурации, в поле "AVAILABLE TO" которых содержится введённый Auto Agent SN, в том числе "AA-901301 sn"; конфигурации "AA-901301 email" и "AA-901301 other" не отображаются.';

/** Данные кейса AA-901301-001: фильтры "Email" и "Auto Agent SN" вкладки "RESTRICTED". */
export const CLOUD_PIDS_RESTRICTED_FILTERS = {
  caseId: CASE_ID,
  title:
    'Фильтры "Email" и "Auto Agent SN" оставляют только Restricted-конфигурации с этим значением в "AVAILABLE TO"',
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
  /** Email кейса {{MAIL_LOCAL}}+aa901301-filter@{{MAIL_DOMAIN}}. */
  get filterEmail(): string {
    return `${readRequiredEnv('MAIL_LOCAL')}+aa901301-filter@${readRequiredEnv('MAIL_DOMAIN')}`;
  },
  /** Пароль регистрации логина "AVAILABLE TO", если стенд его ещё не знает. */
  get recipientPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  roles: ['email', 'sn', 'other'] as FilterCaseRole[],
  formatConfigurationName,
  buildSevenZipArchive: CLOUD_PIDS_RESTRICTED_SEARCH.buildSevenZipArchive,
  /** Содержимое тестового архива: один XML-файл. */
  archiveEntry: {
    name: 'AA-901301.xml',
    content: '<?xml version="1.0" encoding="utf-8"?>\n<Pids/>\n',
    mimeType: 'application/x-7z-compressed',
  },
  routes: {
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
    signUp: '/account/signUp',
    /** Вкладка "AUTO AGENT N" раздела "Firmware Versions". */
    firmwareTab: '/wp/firmware/history/version/:hardware',
  },
  /** Запросы, которые отправляет само приложение: тест только ждёт их ответы. */
  api: {
    /** Список (GET), создание (POST) и удаление (DELETE) restricted-конфигураций. */
    restricted: '/api/admin/cloudPids/configurations/restricted',
    /** Карточка конфигурации, которую приложение загружает при выборе строки. */
    detailsPattern: /^\/api\/admin\/cloudpids\/configurations\/restricted\/(\d+)$/iu,
    /** Проверка значений "AVAILABLE TO" по кнопке "Submit" мастера. */
    availableToValidate: '/api/admin/cloudPids/configurations/restricted/availableTo/validate',
    /** Предварительная загрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudPids/configuration/archive/preUpload',
    /** Порция списка прошивок вкладки "AUTO AGENT N". */
    firmwareList: '/api/admin/Firmware/list/:hardware',
    signUp: '/api/account/signup',
  },
  /** Вкладки "AUTO AGENT N" раздела прошивок: доступы Restricted-прошивок содержат SN устройств. */
  firmwareHardwareVersions: [1, 2, 3],
  filters: {
    email: { label: 'Email', listParam: 'emailIds' },
    sn: { label: 'Auto Agent SN', listParam: 'serialNumberIds' },
  },
  texts: {
    privacy: 'Please read and accept Privacy Policy',
    checkEmail: 'Please check your email',
    /** Заголовки боковых панелей. */
    configurationPanel: /Configuration info/iu,
    firmwarePanel: /Firmware info/iu,
    /** Тип прошивки, у которой заполнено "AVAILABLE TO". */
    restrictedFirmware: /\bRestricted\b/u,
    /** Подпись строки конфигурации, пока стенд её обрабатывает. */
    processing: /Applying new configuration/iu,
    delete: /^\s*Delete\s*$/u,
    version: /^\s*Version\s*$/u,
  },
  /** Задержка кнопок приложения: второй клик раньше 300 мс после первого теряется. */
  buttonClickDelayMs: 300,
  /** Попыток создать конфигурацию (POST может вернуть 405, пока обработку держит другой вариант). */
  createAttempts: 5,
  continueAttempts: 3,
  continueWaitMs: 5000,
  /** Ожидание окончания обработки и разрешения удаления. */
  processingWaitMs: 180000,
  processingPollMs: 2000,
  /** Прокрутки для подгрузки порций списка (по 15 строк). */
  maxScrolls: 40,
  scrollStepPx: 3000,
  scrollWaitMs: 10000,
  pageTimeoutMs: 60000,
  listTimeoutMs: 30000,
  testTimeoutMs: 420000,
  expectedEmail: EXPECTED_EMAIL,
  expectedSn: EXPECTED_SN,
  expected:
    '3.1 В списке снова отображаются все три конфигурации "AA-901301 email", "AA-901301 sn" и "AA-901301 other".',
};

import { createRunName } from './runData.w5.js';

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

/** Учётная запись сессии: имя переменной логина и учётные данные из окружения. */
export type AdminAccount = { envName: string; email: string; password: string };

const CASE_ID = 'AA-901160-001';

/**
 * Данные кейса AA-901160-001: администратор добавляет прошивку Auto Agent 3 мастером
 * "Add firmware", и запись появляется в списке прошивок.
 */
export const ADMIN_ADD_FIRMWARE = {
  caseId: CASE_ID,
  title: '"Add firmware" создаёт запись из валидного файла прошивки',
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
   * @returns Имя переменной логина и учётные данные.
   */
  get adminAccount(): AdminAccount {
    return {
      envName: 'ADMIN_EMAIL',
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Алиас роли администратора AA. */
  adminRole: 'admin',
  /** Таймаут теста: вход, мастер из пяти шагов, загрузка файла и перезагрузка списка. */
  testTimeoutMs: 240_000,
  /** Ожидание загрузки страниц, ответов API и перехода шага мастера. */
  pageLoadTimeoutMs: 60_000,
  /** Ожидание результата одного клика (потерянный клик повторяется). */
  clickResultTimeoutMs: 5_000,
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  /** Тип устройства Auto Agent 3 (вкладка и hardwareVersion записи). */
  hardwareType: 3,
  /** Число попыток загрузки файла: другой прогон может занять ту же версию раньше. */
  uploadAttempts: 3,
  /** Шаг повышения версии при повторе загрузки после гонки с другим прогоном. */
  versionRetryStep: 10,
  /**
   * Тестовый файл прошивки "AA-901160-firmware": стенд принимает для AA3 только .dat
   * (accept=".dat"), версия — uint32 LE по смещению 16.
   */
  file: {
    name: 'AA-901160-firmware.dat',
    mimeType: 'application/octet-stream',
    size: 2048,
    versionOffset: 16,
  },
  /** "FIRMWARE KEY" из кейса с меткой прогона. */
  firmwareKey: createRunName('AA-901160 key'),
  routes: {
    login: '/account/login',
    /** Вкладка AUTO AGENT 3 по убыванию версии: новая прошивка — первая строка. */
    sortedFirmware: '/wp/firmware/history/version/3?sortBy=versionNumber&sortDir=desc',
  },
  /** Сортировка списка в адресе и в запросе приложения. */
  sort: { by: 'versionNumber', dir: 'desc' },
  /** Номер типа устройства в адресе вкладки. */
  hardwareTypeInUrl: /\/wp\/firmware\/history\/version\/(\d+)(?:\?|$)/,
  /** Стартовая страница "Firmware Versions" после входа (вкладка AUTO AGENT 3). */
  firmwareUrl: /\/wp\/firmware\/history\/version\/3(\?|$)/,
  /** Подписи и заголовки страницы и мастера "Add firmware". */
  texts: {
    logIn: 'Log in',
    hardwareType: /^\s*Auto Agent 3\s*$/i,
    next: /^\s*Next\s*$/i,
    confirm: /^\s*Confirm\s*$/i,
    firmwareKeyPair: /^\s*Firmware key\s*$/i,
    /** Ошибка проверки файла при гонке версий с другим прогоном. */
    versionNotGreater: /must be greater than the latest uploaded firmware version/i,
    /** Класс отметки выбранного app-radio. */
    checkedClass: /\bchecked\b/,
    aa3Tab: /^\s*auto agent 3\b/i,
    aa3TabName: 'AUTO AGENT 3',
  },
  /** Заголовки шагов мастера по порядку. */
  wizardSteps: {
    upload: /1\.\s*Upload firmware file/i,
    type: /2\.\s*Select firmware type/i,
    comments: /3\.\s*Add private comments/i,
    notes: /4\.\s*Add release notes/i,
    confirm: /5\.\s*Confirm adding firmware/i,
  },
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    info: '/api/web-application/operation/info',
    /** Создание прошивки: POST /api/admin/Firmware. */
    create: '/api/admin/firmware',
    /** Проверка версии файла: GET /api/admin/Firmware/version. */
    version: '/api/admin/firmware/version',
    /** Список вкладки AUTO AGENT 3. */
    list: '/api/admin/firmware/list/3',
  },
  /** Пункт 6.1 — финальная проверка сценария. */
  expected:
    '6.1 В списке прошивок появляется созданная запись с переданными тестовыми значениями ("FIRMWARE KEY" — "AA-901160 key", "HARDWARE TYPE" — Auto Agent 3).',
};

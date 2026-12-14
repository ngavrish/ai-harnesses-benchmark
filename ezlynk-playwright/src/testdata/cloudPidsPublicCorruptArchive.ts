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

/** Тестовый архив: имя файла, MIME-тип и содержимое. */
export type ArchiveFile = { name: string; mimeType: string; buffer: Buffer };

/** Сигнатура архива 7z (первые 6 байт) и версия формата 0.4. */
const SEVEN_ZIP_SIGNATURE = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04];

/** Размер битого архива: 4 КБ, заметно меньше лимита 300 MB. */
const CORRUPT_ARCHIVE_SIZE = 4096;

/** Байт-заполнитель после сигнатуры: заголовок и данные архива недействительны. */
const JUNK_BYTE = 0x5a;

const CASE_ID = 'AA-901274-001';

/**
 * Данные кейса AA-901274-001: битый архив на вкладке "PUBLIC" раздела
 * "Cloud-Based Data For Mobile Apps" отклоняется сразу при выборе файла.
 */
export const CLOUD_PIDS_PUBLIC_CORRUPT_ARCHIVE = {
  caseId: CASE_ID,
  title:
    'Битый архив на вкладке "PUBLIC" отклоняется с ошибкой "This archive is corrupted, please use a functional archive"',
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
   * Учётная запись администратора AA из окружения ({{ADMIN_EMAIL}}, {{ADMIN_PASSWORD}}).
   * @returns Email и пароль.
   */
  get admin(): { email: string; password: string } {
    return { email: readRequiredEnv('ADMIN_EMAIL'), password: readRequiredEnv('ADMIN_PASSWORD') };
  },
  /**
   * Недопустимый тестовый файл "AA-901274.7z": корректная сигнатура 7z, дальше мусор.
   * Файл только выбирается в поле загрузки и на стенде не сохраняется.
   * @returns Архив.
   */
  get testFile(): ArchiveFile {
    const buffer = Buffer.alloc(CORRUPT_ARCHIVE_SIZE, JUNK_BYTE);
    buffer.set(SEVEN_ZIP_SIGNATURE, 0);
    return { name: 'AA-901274.7z', mimeType: 'application/x-7z-compressed', buffer };
  },
  routes: {
    login: '/account/login',
    publicTab: '/wp/administration/cloudBasedPids/public',
  },
  /** Адрес портала после входа. */
  portalUrl: /\/wp\//,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    /** Текущая публичная конфигурация: имя архива, идентификатор и версия (время загрузки). */
    publicConfiguration: '/api/admin/cloudpids/configuration/public',
    /** Предзагрузка архива из поля загрузки. */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
  },
  texts: {
    logIn: 'Log in',
    submit: /^\s*Submit\s*$/,
    corruptedError: 'This archive is corrupted, please use a functional archive',
    dateUploadedPrefix: 'Date uploaded:',
  },
  /** Класс неактивной кнопки app-button. */
  disabledClass: /(^|\s)disabled(\s|$)/,
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  pageLoadTimeoutMs: 90_000,
  testTimeoutMs: 240_000,
  expected11:
    '1.1 Под полем загрузки отображается ошибка "This archive is corrupted, please use a functional archive".',
  expected12: '1.2 Кнопка "Submit" неактивна.',
  expected13:
    '1.3 Изменения не применяются: публичная конфигурация (имя файла и дата) остаётся прежней.',
};

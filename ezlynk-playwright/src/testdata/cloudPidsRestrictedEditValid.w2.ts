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

/** Тестовый архив: имя файла и содержимое. */
export type EditArchiveFile = { name: string; mimeType: string; buffer: Buffer };

/** Значения полей Restricted-конфигурации, которые заполняет визард. */
export type EditConfigurationValues = {
  name: string;
  availableTo: string;
  privateComments: string;
};

/** Таблица CRC-32 (полином 0xEDB88320) для заголовков и данных архива 7z. */
const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

/**
 * Считает CRC-32 байтов в формате, который требует 7z.
 * @param bytes — Байты данных.
 * @returns Беззнаковое значение CRC-32.
 */
function getCrc32(bytes: Uint8Array | number[]): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] as number) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Кодирует неотрицательное число в формате NUMBER заголовка 7z (1–9 байтов): старшие единичные
 * биты первого байта задают число дополнительных байтов little-endian.
 * @param value — Неотрицательное целое число.
 * @returns Байты числа.
 */
function encodeNumber(value: number): number[] {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error(`Недопустимое NUMBER 7z: ${value}`);
  let extraBytes = 0;
  while (extraBytes < 8 && value >= 2 ** (7 * (extraBytes + 1))) extraBytes++;
  const low: number[] = [];
  let rest = value;
  for (let index = 0; index < extraBytes; index++) {
    low.push(rest % 256);
    rest = Math.floor(rest / 256);
  }
  const mask = (0xff << (8 - extraBytes)) & 0xff;
  return [extraBytes === 8 ? 0xff : mask | rest, ...low];
}

/**
 * Кодирует 32-битное беззнаковое число little-endian.
 * @param value — Число.
 * @returns Четыре байта.
 */
function encodeUInt32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

/**
 * Кодирует 64-битное беззнаковое число little-endian (значения до 2^32).
 * @param value — Число.
 * @returns Восемь байтов.
 */
function encodeUInt64(value: number): number[] {
  return [...encodeUInt32(value), 0, 0, 0, 0];
}

/**
 * Собирает действительный архив 7z из XML-файлов без сжатия (кодер Copy, одна папка).
 * Заголовок содержит SubStreamsInfo с размерами и CRC файлов: без него сервер архив не читает.
 * @param entryCount — Число XML-файлов (не меньше 1).
 * @param tag — Метка архива в содержимом файлов (архивы кейса различаются содержимым).
 * @returns Байты архива.
 */
export function buildSevenZipArchive(entryCount: number, tag: string): Buffer {
  if (entryCount < 1) throw new Error('Архиву нужен хотя бы один файл');
  const entries = Array.from({ length: entryCount }, (_, index) => {
    const id = String(index + 1).padStart(4, '0');
    return {
      name: `AA-901288-${id}.xml`,
      data: Buffer.from(
        `<?xml version="1.0" encoding="utf-8"?>\n<Pids id="${id}" archive="${tag}"/>\n`,
        'utf8',
      ),
    };
  });
  const packed = Buffer.concat(entries.map((entry) => entry.data));
  const names = entries.flatMap((entry) => [...Buffer.from(entry.name, 'utf16le'), 0, 0]);
  const subStreams =
    entryCount === 1
      ? []
      : [
          // NumUnPackStream: число файлов в папке и размеры всех, кроме последнего.
          0x0d,
          ...encodeNumber(entryCount),
          0x09,
          ...entries.slice(0, -1).flatMap((entry) => encodeNumber(entry.data.length)),
        ];
  const header = [
    // Header → MainStreamsInfo → PackInfo: один упакованный поток с позиции 0.
    0x01,
    0x04,
    0x06,
    0x00,
    0x01,
    0x09,
    ...encodeNumber(packed.length),
    0x00,
    // UnPackInfo: одна папка с одним кодером Copy (id 0x00) и размером распаковки.
    0x07,
    0x0b,
    0x01,
    0x00,
    0x01,
    0x01,
    0x00,
    0x0c,
    ...encodeNumber(packed.length),
    0x00,
    // SubStreamsInfo: размеры и CRC всех файлов.
    0x08,
    ...subStreams,
    0x0a,
    0x01,
    ...entries.flatMap((entry) => encodeUInt32(getCrc32(entry.data))),
    0x00,
    0x00,
    // FilesInfo: имена файлов в UTF-16LE.
    0x05,
    ...encodeNumber(entryCount),
    0x11,
    ...encodeNumber(names.length + 1),
    0x00,
    ...names,
    0x00,
    0x00,
  ];
  const startHeader = [
    ...encodeUInt64(packed.length),
    ...encodeUInt64(header.length),
    ...encodeUInt32(getCrc32(header)),
  ];
  return Buffer.concat([
    Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04]),
    Buffer.from(encodeUInt32(getCrc32(startHeader))),
    Buffer.from(startHeader),
    packed,
    Buffer.from(header),
  ]);
}

/**
 * Читает метку варианта харнеса для имён тестовых данных.
 * @returns Метка варианта.
 */
function getVariant(): string {
  return process.env.BENCH_VARIANT || 'local';
}

/**
 * Собирает префикс имён архивов кейса с меткой варианта.
 * @returns Префикс имён архивов.
 */
function getNamePrefix(): string {
  return `AA-901288-${getVariant()}-`;
}

/**
 * Собирает адрес "MAIL_LOCAL+метка@MAIL_DOMAIN" из переменных окружения.
 * @param tag — Метка адреса после "+".
 * @returns Email.
 */
function buildMailAddress(tag: string): string {
  return `${readRequiredEnv('MAIL_LOCAL')}+${tag}@${readRequiredEnv('MAIL_DOMAIN')}`;
}

const CASE_ID = 'AA-901288-001';

/** Данные кейса AA-901288-001: редактирование Restricted-конфигурации с действительным архивом. */
export const CLOUD_PIDS_RESTRICTED_EDIT_VALID = {
  caseId: CASE_ID,
  title:
    'Редактирование Restricted-конфигурации с действительным архивом обновляет значения и "Modified at"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  getNamePrefix,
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
   * Пароль регистрируемых логинов "Available to".
   * @returns Значение TEST_PASSWORD.
   */
  get recipientPassword(): string {
    return readRequiredEnv('TEST_PASSWORD');
  },
  /**
   * Метка попытки для имён тестовых данных: повторы теста в одном воркере и параллельные варианты
   * не путают свои конфигурации.
   * @returns Метка попытки (base36 от времени).
   */
  createAttempt(): string {
    return Date.now().toString(36);
  },
  /**
   * Исходный архив тестовой конфигурации (Preconditions и возврат в Cleanup): один XML-файл.
   * @param attempt Метка попытки.
   * @returns Архив.
   */
  createOriginalFile(attempt: string): EditArchiveFile {
    return {
      name: `${getNamePrefix()}${attempt}-original.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(1, 'original'),
    };
  },
  /**
   * Другой действительный архив шага 3: стенд обрабатывает ~50 файлов/с, поэтому 500 файлов
   * держат конфигурацию в обработке несколько секунд — начало обработки наблюдаемо.
   * @returns Архив.
   */
  get newFile(): EditArchiveFile {
    return {
      name: `${getNamePrefix()}new.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(500, 'new'),
    };
  },
  /**
   * Зафиксированные исходные значения тестовой конфигурации (Preconditions).
   * @param attempt Метка попытки.
   * @returns Значения полей.
   */
  createOriginal(attempt: string): EditConfigurationValues {
    return {
      name: `${getNamePrefix()}${attempt}-original.7z`,
      availableTo: buildMailAddress(`aa901288-orig-${getVariant()}`),
      privateComments: 'AA-901288 original comments',
    };
  },
  /**
   * Новые значения шага 4.
   * @returns Значения полей.
   */
  get updated(): EditConfigurationValues {
    return {
      name: 'AA-901288 renamed',
      availableTo: buildMailAddress('aa901288'),
      privateComments: 'AA-901288 private comments',
    };
  },
  routes: {
    login: '/account/login',
    signUp: '/account/signUp',
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
  },
  /** Адрес портала после входа. */
  portalUrl: /\/wp\//,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    signUp: '/api/account/signup',
    /** Список (GET), создание (POST) и удаление (DELETE) restricted-конфигураций. */
    restricted: '/api/admin/cloudpids/configurations/restricted',
    /** Предзагрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
    /** Карточка restricted-конфигурации (GET) и сохранение визарда редактирования (PUT). */
    details: '/api/admin/cloudpids/configurations/restricted/:id',
  },
  texts: {
    logIn: 'Log in',
    edit: /^\s*Edit\s*$/,
    submit: /^\s*Submit\s*$/,
    save: /^\s*Save\s*$/,
    /** Заголовки окон визарда: в DOM строчные, заглавными их делает CSS. */
    editStep1: /1\.\s*EDIT RESTRICTED CONFIGURATION/i,
    editStep2: /2\.\s*EDIT CONFIGURATION DETAILS/i,
    /** Текст строки таблицы во время обработки конфигурации. */
    processing: /Applying new configuration/i,
    privacy: 'Please read and accept Privacy Policy',
    delete: /^\s*Delete\s*$/,
    proceed: /^\s*Proceed\s*$/,
    searchPlaceholder: 'Search by configuration name or version',
    checkEmail: 'Please check your email',
  },
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  /** Параметры вкладки "RESTRICTED": новые версии (и конфигурации в обработке) сверху. */
  newestFirst: '?sortBy=version&sortDir=desc',
  /** Общее время открытия вкладки с повторами при сетевом сбое, мс. */
  tabOpenTimeoutMs: 150_000,
  pageLoadTimeoutMs: 60_000,
  /** Ожидание окна 2 после одного клика "Continue", мс. */
  continueWaitMs: 3_000,
  processingWaitMs: 180_000,
  processingPollMs: 2_000,
  testTimeoutMs: 600_000,
  expectedMenu: '1.1 Открывается дропдаун с опцией "Edit".',
  expectedVersion: '2.1 Поле версии недоступно для редактирования.',
  expectedPrefilled:
    '2.2 "Configuration name", "Available to" и "Private comments" предзаполнены существующими значениями.',
  expectedSaved:
    '5.1 Изменённые значения полей равны значениям, отправленным в визарде редактирования.',
  expectedProcessing: '5.2 Поскольку файл изменился, начинается обработка конфигурации.',
  expected: '5.3 "Modified at" изменяется по сравнению со значением, записанным до редактирования.',
};

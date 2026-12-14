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
export type ArchiveFile = { name: string; mimeType: string; buffer: Buffer };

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
 * Кодирует число в формате NUMBER заголовка 7z (значения до 0x3FFF).
 * @param value — Неотрицательное число.
 * @returns Байты числа.
 */
function encodeNumber(value: number): number[] {
  if (value < 0x80) return [value];
  if (value < 0x4000) return [0x80 | (value >> 8), value & 0xff];
  throw new Error(`Число ${value} не помещается в двухбайтовый NUMBER 7z`);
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
 * Собирает действительный архив 7z из XML-файлов без сжатия (кодер Copy, одна папка).
 * Заголовок содержит SubStreamsInfo с размерами и CRC: без него сервер архив не читает.
 * @param entryNames — Имена XML-файлов архива (не меньше одного; имена могут повторяться).
 * @returns Байты архива.
 */
export function buildSevenZipArchive(entryNames: string[]): Buffer {
  if (entryNames.length === 0) throw new Error('Архиву нужен хотя бы один файл');
  const entries = entryNames.map((name, index) => ({
    name,
    data: Buffer.from(`<?xml version="1.0" encoding="utf-8"?>\n<Pids id="${index + 1}"/>\n`),
  }));
  const packed = Buffer.concat(entries.map((entry) => entry.data));
  const names = entries.flatMap((entry) => [...Buffer.from(entry.name, 'utf16le'), 0, 0]);
  const subStreams =
    entries.length === 1
      ? []
      : [
          // NumUnPackStream: число файлов в папке и размеры всех, кроме последнего.
          0x0d,
          ...encodeNumber(entries.length),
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
    ...encodeNumber(entries.length),
    0x11,
    ...encodeNumber(names.length + 1),
    0x00,
    ...names,
    0x00,
    0x00,
  ];
  const startHeader = [
    ...encodeUInt32(packed.length),
    0,
    0,
    0,
    0,
    ...encodeUInt32(header.length),
    0,
    0,
    0,
    0,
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

const CASE_ID = 'AA-901296-001';

/**
 * Данные кейса AA-901296-001: редактирование Restricted-конфигурации архивом, который мастер
 * принимает, но применение которого завершается ошибкой.
 */
export const CLOUD_PIDS_RESTRICTED_APPLY_ERROR = {
  caseId: CASE_ID,
  title:
    'Редактирование Restricted-конфигурации с недопустимым файлом показывает "Configuration failed to apply: {name}"',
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
   * Исходный архив собственной тестовой Restricted-конфигурации (Preconditions): один XML-файл;
   * имя архива с меткой варианта и прогона становится названием конфигурации, поэтому
   * конфигурации разных прогонов не пересекаются.
   * @returns Архив.
   */
  createOriginalFile(): ArchiveFile {
    const runTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    return {
      name: `AA-901296-${getVariant()}-${runTag}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(['AA-901296-0001.xml']),
    };
  },
  /**
   * Недопустимый тестовый файл "AA-901296.7z": действительный 7z из двух файлов с одинаковым
   * именем — мастер его принимает, а применение на стенде завершается ошибкой.
   * @returns Архив.
   */
  get testFile(): ArchiveFile {
    return {
      name: 'AA-901296.7z',
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(['AA-901296-0001.xml', 'AA-901296-0001.xml']),
    };
  },
  routes: {
    login: '/account/login',
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
    /** Параметры вкладки "RESTRICTED": новые версии (и конфигурации в обработке) сверху. */
    newestFirst: '?sortBy=version&sortDir=desc',
  },
  /** Адрес портала после входа. */
  portalUrl: /\/wp\//,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    /** Список (GET), создание (POST) и удаление (DELETE) restricted-конфигураций. */
    restricted: '/api/admin/cloudpids/configurations/restricted',
    /** Предзагрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
    /** Карточка restricted-конфигурации (GET) и сохранение мастера редактирования (PUT). */
    details: '/api/admin/cloudpids/configurations/restricted/:id',
    /**
     * Последняя restricted-конфигурация с ошибкой применения: приложение запрашивает её (GET)
     * при открытии вкладки и скрывает уведомление (DELETE) по крестику.
     */
    failed: '/api/admin/cloudpids/configurations/restricted/failed',
  },
  texts: {
    logIn: 'Log in',
    edit: /^\s*Edit\s*$/,
    submit: /^\s*Submit\s*$/,
    save: /^\s*Save\s*$/,
    delete: /^\s*Delete\s*$/,
    searchPlaceholder: 'Search by configuration name or version',
    /** Заголовки окон мастера: в DOM строчные, заглавными их делает CSS. */
    editStep1: /1\.\s*EDIT RESTRICTED CONFIGURATION/i,
    editStep2: /2\.\s*EDIT CONFIGURATION DETAILS/i,
    failedLabelPrefix: 'Configuration failed to apply',
    failedDescription: 'Please try again.',
  },
  /**
   * Собирает ожидаемый заголовок уведомления об ошибке применения конфигурации.
   * @param name — Название конфигурации.
   * @returns Текст заголовка.
   */
  getFailedLabel(name: string): string {
    return `Configuration failed to apply: ${name}`;
  },
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  pageLoadTimeoutMs: 60_000,
  /** Ожидание окна 2 мастера после одного клика "Continue", мс. */
  continueWaitMs: 3_000,
  processingWaitMs: 180_000,
  processingPollMs: 2_000,
  testTimeoutMs: 600_000,
  expectedNotApplied: '2.1 Изменения не применяются.',
  expected:
    '2.2 Вверху страницы отображается уведомление "Configuration failed to apply: {name}" с текстом "Please try again.", где {name} — название конфигурации.',
};

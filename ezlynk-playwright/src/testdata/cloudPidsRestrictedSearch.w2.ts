const CASE_ID = 'AA-901302-001';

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
 * Кодирует 64-битное беззнаковое число little-endian (значения до 2^32).
 * @param value — Число.
 * @returns Восемь байтов.
 */
function encodeUInt64(value: number): number[] {
  return [...encodeUInt32(value), 0, 0, 0, 0];
}

/**
 * Собирает действительный архив 7z с одним файлом без сжатия (кодер Copy).
 * Заголовок содержит SubStreamsInfo с CRC: без него сервер архив не читает.
 * @param entryName — Имя файла внутри архива.
 * @param content — Текст файла.
 * @returns Байты архива.
 */
function buildSevenZipArchive(entryName: string, content: string): Buffer {
  const body = Buffer.from(content, 'utf8');
  const name = [...Buffer.from(entryName, 'utf16le'), 0, 0];
  const header = [
    // Header → MainStreamsInfo → PackInfo: один упакованный поток с позиции 0.
    ...[0x01, 0x04, 0x06, 0x00, 0x01, 0x09, ...encodeNumber(body.length), 0x00],
    // UnPackInfo: одна папка с одним кодером Copy (id 0x00) и размером распаковки.
    ...[0x07, 0x0b, 0x01, 0x00, 0x01, 0x01, 0x00, 0x0c, ...encodeNumber(body.length), 0x00],
    // SubStreamsInfo: CRC единственного файла.
    ...[0x08, 0x0a, 0x01, ...encodeUInt32(getCrc32(body)), 0x00, 0x00],
    // FilesInfo: один файл с именем в UTF-16LE.
    ...[0x05, 0x01, 0x11, ...encodeNumber(name.length + 1), 0x00, ...name, 0x00, 0x00],
  ];
  const startHeader = [
    ...encodeUInt64(body.length),
    ...encodeUInt64(header.length),
    ...encodeUInt32(getCrc32(header)),
  ];
  return Buffer.from([
    ...[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04],
    ...encodeUInt32(getCrc32(startHeader)),
    ...startHeader,
    ...body,
    ...header,
  ]);
}

/**
 * Формирует общий префикс имён конфигураций одного прогона (для поиска своих строк).
 * @param runTag — Метка прогона.
 * @returns Префикс имени.
 */
function formatRunPrefix(runTag: string): string {
  return `AA-901302-${process.env.BENCH_VARIANT || 'local'}-${runTag}`;
}

/**
 * Формирует имя тестовой конфигурации прогона (и её архива) с меткой варианта харнеса.
 * @param runTag — Метка прогона.
 * @param suffix — Отличие конфигурации внутри прогона.
 * @returns Имя архива .7z.
 */
function formatConfigurationName(runTag: string, suffix: string): string {
  return `${formatRunPrefix(runTag)}-${suffix}.7z`;
}

const EXPECTED_FOUND =
  'В списке отображаются только Restricted-конфигурации, у которых поле "Version" или "Name" содержит введённое значение, в том числе первая конфигурация; вторая конфигурация не отображается.';

/** Данные кейса AA-901302-001: поиск Restricted-конфигураций по "Name" или "Version". */
export const CLOUD_PIDS_RESTRICTED_SEARCH = {
  caseId: CASE_ID,
  title:
    'Поиск "Search by configuration name or version" оставляет только Restricted-конфигурации с введённым значением в "Name" или "Version"',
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
  formatRunPrefix,
  formatConfigurationName,
  buildSevenZipArchive,
  /** Содержимое тестового архива: один XML-файл. */
  archiveEntry: {
    name: 'AA-901302.xml',
    content: '<?xml version="1.0" encoding="utf-8"?>\n<Pids/>\n',
    mimeType: 'application/x-7z-compressed',
  },
  routes: {
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
  },
  api: {
    /** Список restricted-конфигураций (GET), создание (POST) и удаление (DELETE). */
    restricted: '/api/admin/cloudPids/configurations/restricted',
    /** Предварительная загрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudPids/configuration/archive/preUpload',
  },
  searchPlaceholder: 'Search by configuration name or version',
  texts: {
    /** Пункт меню строки и кнопка окна подтверждения удаления. */
    delete: /^\s*Delete\s*$/u,
  },
  /** Задержка кнопок приложения: второй клик раньше 300 мс после первого теряется. */
  buttonClickDelayMs: 300,
  /** Попыток создать первую конфигурацию, "Name" и "Version" которой не встречаются у второй. */
  prepareAttempts: 3,
  /** Попыток нажать "Continue" мастера, пока не откроется окно деталей. */
  continueAttempts: 3,
  continueWaitMs: 5000,
  /** Сколько ждать окончания обработки созданных конфигураций. */
  processingWaitMs: 120000,
  processingPollMs: 2000,
  /** Прокрутки для подгрузки порций списка (по 15 строк). */
  maxScrolls: 40,
  scrollStepPx: 3000,
  scrollWaitMs: 10000,
  pageTimeoutMs: 60000,
  listTimeoutMs: 30000,
  testTimeoutMs: 300000,
  expectedName: `1.1 ${EXPECTED_FOUND}`,
  expectedVersion: `2.1 ${EXPECTED_FOUND}`,
  expected: '3.1 В списке снова отображаются обе конфигурации.',
};

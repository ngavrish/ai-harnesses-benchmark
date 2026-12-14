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

/** Номер конфигурации кейса: 1 и 2 выбираются, 3 — невыбранная. */
export type BulkDownloadCaseIndex = 1 | 2 | 3;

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
 * Собирает действительный архив 7z из одного XML-файла без сжатия (кодер Copy, одна папка).
 * Заголовок содержит SubStreamsInfo с CRC: без него сервер архив не читает.
 * @param entryName — Имя XML-файла архива.
 * @returns Байты архива.
 */
function buildSevenZipArchive(entryName: string): Buffer {
  const packed = Buffer.from(`<?xml version="1.0" encoding="utf-8"?>\n<Pids id="1"/>\n`);
  const names = [...Buffer.from(entryName, 'utf16le'), 0, 0];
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
    // SubStreamsInfo: CRC единственного файла.
    0x08,
    0x0a,
    0x01,
    ...encodeUInt32(getCrc32(packed)),
    0x00,
    0x00,
    // FilesInfo: имя файла в UTF-16LE.
    0x05,
    0x01,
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

const CASE_ID = 'AA-901303-001';

/** Данные кейса AA-901303-001: массовое скачивание выбранных Restricted-конфигураций архивом. */
export const CLOUD_PIDS_RESTRICTED_BULK_DOWNLOAD = {
  caseId: CASE_ID,
  title:
    'Массовое скачивание выбранных Restricted-конфигураций загружает архив с этими конфигурациями',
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
  /** Номера конфигураций кейса: две выбираемые и одна невыбранная. */
  indexes: [1, 2, 3] as BulkDownloadCaseIndex[],
  selectedIndexes: [1, 2] as BulkDownloadCaseIndex[],
  unselectedIndex: 3 as BulkDownloadCaseIndex,
  /**
   * Собирает зафиксированное имя конфигурации кейса (имя архива становится названием конфигурации).
   * @param index — Номер конфигурации.
   * @returns Имя конфигурации с меткой варианта.
   */
  formatConfigurationName(index: BulkDownloadCaseIndex): string {
    return `${this.formatConfigurationPrefix()}${index}.7z`;
  },
  /**
   * Собирает общий префикс имён конфигураций кейса для поля поиска.
   * @returns Префикс имён с меткой варианта.
   */
  formatConfigurationPrefix(): string {
    return `AA-901303-${getVariant()}-`;
  },
  /**
   * Собирает архив конфигурации кейса для мастера "Add configuration".
   * @param index — Номер конфигурации.
   * @returns Архив.
   */
  buildArchiveFile(index: BulkDownloadCaseIndex): ArchiveFile {
    return {
      name: this.formatConfigurationName(index),
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(`AA-901303-${index}.xml`),
    };
  },
  routes: {
    login: '/account/login',
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
  },
  /** Адрес портала после входа. */
  portalUrl: /\/wp\//,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    /** Список (GET) и создание (POST) restricted-конфигураций. */
    restricted: '/api/admin/cloudpids/configurations/restricted',
    /** Предзагрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
    /** Скачивание выбранных конфигураций архивом. */
    download: '/api/admin/cloudpids/configurations/restricted/archives/download',
  },
  texts: {
    searchPlaceholder: 'Search by configuration name or version',
    logIn: 'Log in',
    submit: /^\s*Submit\s*$/,
    ok: /^\s*OK\s*$/,
    requestComplete: /REQUEST COMPLETE/i,
  },
  initialCounterText: 'Selected: 0',
  selectedCounterText: 'Selected: 2',
  /** Суффикс класса неактивного счётчика и иконок ("_disabled", "filters-bar__button_disabled"). */
  disabledClassSuffix: '_disabled',
  archiveExtension: '.zip',
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  pageLoadTimeoutMs: 60_000,
  downloadTimeoutMs: 60_000,
  selectionWaitMs: 10_000,
  processingWaitMs: 180_000,
  processingPollMs: 2_000,
  testTimeoutMs: 600_000,
  expectedSelected:
    '1.1 Обе строки отмечены; в панели фильтров отображается счётчик "Selected: 2", иконки скачивания и удаления становятся активными.',
  expectedDownload: '2.1 Начинается скачивание архива.',
  expected:
    '3.1 Архив содержит файлы двух выбранных Restricted-конфигураций и не содержит файлов невыбранных конфигураций.',
};

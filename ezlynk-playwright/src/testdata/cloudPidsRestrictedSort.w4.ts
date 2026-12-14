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

/** Ключ сортировки столбца: так его называют адрес страницы и API списка. */
export type RestrictedSortKey = 'version' | 'name' | 'modifiedAt';

/** Буква конфигурации кейса. */
export type CaseLetter = 'A' | 'B' | 'C';

/**
 * Столбец таблицы RESTRICTED (шаг кейса): заголовок, ключ сортировки, порядок конфигураций кейса
 * по возрастанию значения и пункты ожидаемого результата после первого и повторного нажатия.
 */
export type RestrictedSortColumn = {
  name: string;
  sortBy: RestrictedSortKey;
  caseOrderAsc: CaseLetter[];
  expectedFirst: string;
  expectedSecond: string;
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
 * Кодирует число в формате NUMBER заголовка 7z: первый байт — n единичных старших битов (число
 * дополнительных байтов) и старшие биты значения, затем n младших байтов little-endian.
 * @param value — Неотрицательное целое число (до 2^49).
 * @returns Байты числа.
 */
function encodeNumber(value: number): number[] {
  for (let extra = 0; extra < 7; extra++) {
    if (value < 2 ** (7 * (extra + 1))) {
      const low = Array.from(
        { length: extra },
        (_, index) => Math.floor(value / 2 ** (8 * index)) & 0xff,
      );
      return [((0xff00 >> extra) & 0xff) | Math.floor(value / 2 ** (8 * extra)), ...low];
    }
  }
  throw new Error(`Число ${value} не помещается в NUMBER 7z`);
}

/**
 * Кодирует 32-битное беззнаковое число little-endian.
 * @param value — Число.
 * @returns Четыре байта.
 */
function encodeUInt32(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

/** Файл архива 7z: имя и текст. */
export type SevenZipEntry = { name: string; content: string };

/**
 * Формирует XML-файл конфигурации.
 * @param id — Идентификатор в корневом элементе.
 * @returns Текст XML.
 */
export function formatPidsXml(id: number): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<Pids id="${id}"/>\n`;
}

/**
 * Собирает действительный архив 7z из одного XML-файла без сжатия (кодер Copy).
 * @param entryName — Имя XML-файла архива.
 * @returns Байты архива.
 */
export function buildSevenZipArchive(entryName: string): Buffer {
  return buildSevenZipArchiveOf([{ name: entryName, content: formatPidsXml(1) }]);
}

/**
 * Собирает действительный архив 7z из нескольких файлов без сжатия (одна папка, кодер Copy).
 * @param entries — Файлы архива (не меньше одного).
 * @returns Байты архива.
 */
export function buildSevenZipArchiveOf(entries: SevenZipEntry[]): Buffer {
  const streams = entries.map((entry) => Buffer.from(entry.content));
  const packed = Buffer.concat(streams);
  const names = entries.flatMap((entry) => [...Buffer.from(entry.name, 'utf16le'), 0, 0]);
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
    // SubStreamsInfo: число файлов в папке и размеры всех, кроме последнего (для одного файла
    // не пишутся), затем CRC каждого.
    0x08,
    ...(streams.length > 1
      ? [
          0x0d,
          ...encodeNumber(streams.length),
          0x09,
          ...streams.slice(0, -1).flatMap((stream) => encodeNumber(stream.length)),
        ]
      : []),
    0x0a,
    0x01,
    ...streams.flatMap((stream) => encodeUInt32(getCrc32(stream))),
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
 * Формирует префикс имён конфигураций кейса с меткой варианта харнеса.
 * @returns Префикс вида "AA-901300-<вариант>-".
 */
function formatNamePrefix(): string {
  return `AA-901300-${process.env.BENCH_VARIANT || 'local'}-`;
}

/**
 * Формирует имя конфигурации кейса (оно же имя архива) по букве.
 * @param letter — Буква конфигурации.
 * @param runTag — Метка прогона для своего набора (без метки — зафиксированный набор кейса).
 * @returns Имя архива .7z.
 */
function formatConfigurationName(letter: CaseLetter, runTag?: string): string {
  return `${formatNamePrefix()}${runTag ? `${runTag}-` : ''}${letter}.7z`;
}

/**
 * Собирает архив конфигурации кейса.
 * @param letter — Буква конфигурации.
 * @param runTag — Метка прогона для своего набора.
 * @returns Архив с одним XML-файлом.
 */
function buildCaseArchive(letter: CaseLetter, runTag?: string): ArchiveFile {
  return {
    name: formatConfigurationName(letter, runTag),
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchive(`AA-901300-${letter}.xml`),
  };
}

const CASE_ID = 'AA-901300-001';

/** Шаг 1: "Version" — версии выдаются по порядку создания (B, C, A). */
const VERSION_COLUMN: RestrictedSortColumn = {
  name: 'Version',
  sortBy: 'version',
  caseOrderAsc: ['B', 'C', 'A'],
  expectedFirst:
    '1.1 После первого нажатия записи упорядочены по значению "Version" в направлении, указанном индикатором сортировки столбца.',
  expectedSecond:
    '1.2 После повторного нажатия направление сортировки меняется на противоположное, порядок записей обратный порядку после первого нажатия.',
};

/** Шаг 2: "Name" — имена различаются буквой. */
const NAME_COLUMN: RestrictedSortColumn = {
  name: 'Name',
  sortBy: 'name',
  caseOrderAsc: ['A', 'B', 'C'],
  expectedFirst:
    '2.1 После первого нажатия записи упорядочены по значению "Name" в алфавитном порядке в направлении, указанном индикатором сортировки столбца.',
  expectedSecond:
    '2.2 После повторного нажатия порядок записей обратный порядку после первого нажатия.',
};

/** Шаг 3: "Modified at" — конфигурации создаются в разные минуты в порядке B, C, A. */
const MODIFIED_AT_COLUMN: RestrictedSortColumn = {
  name: 'Modified at',
  sortBy: 'modifiedAt',
  caseOrderAsc: ['B', 'C', 'A'],
  expectedFirst:
    '3.1 После первого нажатия записи упорядочены по дате и времени "Modified at" в направлении, указанном индикатором сортировки столбца.',
  expectedSecond:
    '3.2 После повторного нажатия порядок записей обратный порядку после первого нажатия.',
};

/** Данные кейса AA-901300-001: сортировка Restricted-конфигураций по столбцам. */
export const CLOUD_PIDS_RESTRICTED_SORT = {
  caseId: CASE_ID,
  title:
    'Сортировка Restricted-конфигураций по "Version", "Name" и "Modified at" упорядочивает список по выбранному столбцу',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Адрес стенда и учётная запись администратора из окружения.
   * @returns Адрес, email и пароль.
   */
  get credentials(): { baseUrl: string; email: string; password: string } {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  formatNamePrefix,
  formatConfigurationName,
  buildCaseArchive,
  letters: ['A', 'B', 'C'] as CaseLetter[],
  /** Порядок создания: версии B < C < A, а имена A < B < C — порядки различаются. */
  createOrder: ['B', 'C', 'A'] as CaseLetter[],
  /** Шаги 1–3 кейса по порядку. */
  columns: { version: VERSION_COLUMN, name: NAME_COLUMN, modifiedAt: MODIFIED_AT_COLUMN },
  routes: {
    login: '/account/login',
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
  },
  portalUrl: /\/wp\//u,
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    login: '/api/account/login',
    restricted: '/api/admin/cloudpids/configurations/restricted',
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
  },
  texts: {
    logIn: 'Log in',
    submit: /^\s*Submit\s*$/u,
    delete: /^\s*Delete\s*$/u,
    searchPlaceholder: 'Search by configuration name or version',
  },
  /** Задержка app-button (300 мс) с запасом, отсчёт performance.now() от загрузки документа. */
  buttonClickDelayMs: 400,
  /** Запас после смены минуты перед созданием следующей конфигурации, мс. */
  minuteMarginMs: 5_000,
  minuteWaitMs: 90_000,
  pageLoadTimeoutMs: 60_000,
  listTimeoutMs: 30_000,
  processingWaitMs: 180_000,
  processingPollMs: 2_000,
  /** Шаг прокрутки колесом, px (строки по 72 px, порция 15 строк). */
  scrollStepPx: 600,
  /** Ожидание строки после поиска, мс. */
  rowWaitMs: 10_000,
  /** Попытки удалить свою конфигурацию (пока идёт обработка, стенд отвечает ошибкой). */
  deleteAttempts: 3,
  scrollWaitMs: 15_000,
  /** Прокрутки подряд без новых строк, после которых подгрузка считается сломанной. */
  scrollAttempts: 3,
  maxScrolls: 60,
  /** Дедлайн теста: первый прогон создаёт конфигурации кейса в разные минуты, мс. */
  testTimeoutMs: 480_000,
  expected: MODIFIED_AT_COLUMN.expectedSecond,
};

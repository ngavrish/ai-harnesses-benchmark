import { writeFile } from 'node:fs/promises';
import { crc32, deflateRawSync } from 'node:zlib';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901278-004';

/**
 * Кодирует неотрицательное число в формате NUMBER заголовка 7z (до 2^35).
 * @param value — Число.
 * @returns Байты числа.
 */
function encodeSevenZipNumber(value: number): Buffer {
  for (let extra = 0; extra <= 4; extra++) {
    if (value < 2 ** (7 * (extra + 1))) {
      const bytes = Buffer.alloc(extra + 1);
      const mask = (0xff << (8 - extra)) & 0xff;
      bytes[0] = mask | Math.floor(value / 2 ** (8 * extra));
      for (let index = 0; index < extra; index++)
        bytes[index + 1] = Math.floor(value / 2 ** (8 * index)) & 0xff;
      return bytes;
    }
  }
  throw new Error(`Число ${value} не помещается в NUMBER 7z`);
}

/**
 * Кодирует 64-битное беззнаковое число little-endian.
 * @param value — Число.
 * @returns Восемь байтов.
 */
function encodeUInt64(value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
}

/**
 * Кодирует 32-битное беззнаковое число little-endian.
 * @param value — Число.
 * @returns Четыре байта.
 */
function encodeUInt32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value >>> 0);
  return bytes;
}

/** Идентификатор кодера Deflate в 7z с байтом флагов (размер идентификатора — 3 байта). */
const DEFLATE_CODER = [0x03, 0x04, 0x01, 0x08];

/**
 * Собирает блок UnPackInfo с одной папкой из одного кодера Deflate.
 * @param unpackSize — Размер распакованных данных папки.
 * @param crc — CRC распакованных данных (необязательно).
 * @returns Байты блока.
 */
function buildDeflateUnpackInfo(unpackSize: number, crc?: number): Buffer {
  return Buffer.concat([
    Buffer.from([0x07, 0x0b, 0x01, 0x00, 0x01, ...DEFLATE_CODER, 0x0c]),
    encodeSevenZipNumber(unpackSize),
    crc === undefined
      ? Buffer.alloc(0)
      : Buffer.concat([Buffer.from([0x0a, 0x01]), encodeUInt32(crc)]),
    Buffer.from([0x00]),
  ]);
}

/**
 * Собирает блок PackInfo с одним упакованным потоком.
 * @param packPos — Смещение потока от конца стартового заголовка.
 * @param packSize — Размер упакованного потока.
 * @returns Байты блока.
 */
function buildPackInfo(packPos: number, packSize: number): Buffer {
  return Buffer.concat([
    Buffer.from([0x06]),
    encodeSevenZipNumber(packPos),
    Buffer.from([0x01, 0x09]),
    encodeSevenZipNumber(packSize),
    Buffer.from([0x00]),
  ]);
}

/**
 * Собирает действительный архив 7z (кодер Deflate, одна папка, сжатый заголовок) из множества
 * одинаковых маленьких XML-файлов с именами 0000001.xml, 0000002.xml и т. д. Данные и заголовок
 * сжимаются, поэтому архив с миллионом файлов весит десятки килобайт.
 * @param fileCount — Число файлов архива (не меньше двух).
 * @returns Байты архива.
 */
export function buildManyFilesSevenZipArchive(fileCount: number): Buffer {
  if (fileCount < 2) throw new Error('Архиву нужно не меньше двух файлов');
  const content = Buffer.from('<P/>');
  const unpacked = Buffer.alloc(content.length * fileCount);
  for (let index = 0; index < fileCount; index++) content.copy(unpacked, index * content.length);
  const packed = deflateRawSync(unpacked, { level: 9 });
  const nameChars = String(fileCount).length + '.xml'.length;
  const nameBytes = (nameChars + 1) * 2;
  const names = Buffer.alloc(nameBytes * fileCount);
  for (let index = 0; index < fileCount; index++) {
    const name = `${String(index + 1).padStart(String(fileCount).length, '0')}.xml`;
    names.write(name, index * nameBytes, 'utf16le');
  }
  const crc = encodeUInt32(crc32(content));
  const crcs = Buffer.alloc(4 * fileCount);
  for (let index = 0; index < fileCount; index++) crc.copy(crcs, index * 4);
  const size = encodeSevenZipNumber(content.length);
  const sizes = Buffer.alloc(size.length * (fileCount - 1));
  for (let index = 0; index < fileCount - 1; index++) size.copy(sizes, index * size.length);
  const header = Buffer.concat([
    // Header → MainStreamsInfo: упакованный поток данных с позиции 0, папка с кодером Deflate.
    Buffer.from([0x01, 0x04]),
    buildPackInfo(0, packed.length),
    buildDeflateUnpackInfo(unpacked.length),
    // SubStreamsInfo: число файлов, размеры всех, кроме последнего, и CRC всех файлов.
    Buffer.from([0x08, 0x0d]),
    encodeSevenZipNumber(fileCount),
    Buffer.from([0x09]),
    sizes,
    Buffer.from([0x0a, 0x01]),
    crcs,
    Buffer.from([0x00, 0x00]),
    // FilesInfo: имена файлов в UTF-16LE.
    Buffer.from([0x05]),
    encodeSevenZipNumber(fileCount),
    Buffer.from([0x11]),
    encodeSevenZipNumber(names.length + 1),
    Buffer.from([0x00]),
    names,
    Buffer.from([0x00, 0x00]),
  ]);
  // Заголовок сжимается тем же кодером и описывается блоком EncodedHeader после данных.
  const packedHeader = deflateRawSync(header, { level: 9 });
  const encodedHeader = Buffer.concat([
    Buffer.from([0x17]),
    buildPackInfo(packed.length, packedHeader.length),
    buildDeflateUnpackInfo(header.length, crc32(header)),
    Buffer.from([0x00]),
  ]);
  const startHeader = Buffer.concat([
    encodeUInt64(packed.length + packedHeader.length),
    encodeUInt64(encodedHeader.length),
    encodeUInt32(crc32(encodedHeader)),
  ]);
  return Buffer.concat([
    Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04]),
    encodeUInt32(crc32(startHeader)),
    startHeader,
    packed,
    packedHeader,
    encodedHeader,
  ]);
}

/**
 * Записывает тестовый архив кейса на диск.
 * @param path — Путь к файлу.
 * @param fileCount — Число файлов в архиве.
 */
export async function createManyFilesSevenZipArchive(
  path: string,
  fileCount: number,
): Promise<void> {
  await writeFile(path, buildManyFilesSevenZipArchive(fileCount));
}

/**
 * Данные кейса AA-901278-004: архив .7z с более чем 1 300 000 файлов в визарде создания
 * Restricted-конфигурации.
 */
export const CLOUD_PIDS_RESTRICTED_FILE_COUNT_ERROR = {
  caseId: CASE_ID,
  title: 'Визард создания Restricted-конфигурации отклоняет архив .7z с более чем 1 300 000 файлов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Префикс имени тестового архива и конфигурации (для Cleanup по метке прогона). */
  namePrefix: CASE_ID,
  /**
   * Тестовый архив "AA-901278-004.7z" с меткой прогона в имени: 1 300 001 файл; данные и заголовок
   * сжаты, поэтому архив маленький (большой несжатый архив стенд не успевает принять).
   * @returns Имя файла и число файлов.
   */
  get testFile(): { name: string; fileCount: number } {
    return { name: `${createRunName(CASE_ID)}.7z`, fileCount: 1_300_001 };
  },
  api: {
    /** Предзагрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
    /** Создание (POST), список (GET) и удаление (DELETE) restricted-конфигураций. */
    restricted: '/api/admin/cloudpids/configurations/restricted',
    /** Поиск restricted-конфигураций по названию. */
    search: '/api/admin/cloudPids/configurations/restricted?take=100&search=',
  },
  methods: { post: 'POST', delete: 'DELETE' },
  texts: {
    submit: /^\s*Submit\s*$/u,
    addStep2: /2\.\s*SPECIFY CONFIGURATION DETAILS/iu,
  },
  /** Ожидаемая ошибка (решение заказчика 04.12.2026: разделители тысяч — пробелы). */
  errorText: 'A configuration can only include up to 1 300 000 files',
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  /** Ожидание ответов стенда на архив с 1 300 001 файлом (чтение заголовка, загрузка ~45 MB). */
  serverWaitMs: 300_000,
  testTimeoutMs: 900_000,
  expectedError:
    '1.1 В поле загрузки отображается "A configuration can only include up to 1 300 000 files" (на этом шаге или после Submit в визарде).',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

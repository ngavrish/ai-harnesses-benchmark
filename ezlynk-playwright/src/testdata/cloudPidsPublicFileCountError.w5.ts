import { crc32, deflateRawSync } from 'node:zlib';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901269-001';

/** Тестовый архив: имя файла, MIME-тип и содержимое. */
export type ManyFilesArchive = { name: string; mimeType: string; buffer: Buffer };

/** Число файлов тестового архива: на один больше лимита 1 300 000. */
const ARCHIVE_FILE_COUNT = 1_300_001;

/** Идентификатор кодера Deflate в 7z с байтом флагов (размер идентификатора — 3 байта). */
const DEFLATE_CODER = [0x03, 0x04, 0x01, 0x08];

/** Сигнатура архива 7z и версия формата 0.4. */
const SEVEN_ZIP_SIGNATURE = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04];

/**
 * Кодирует неотрицательное число в формате NUMBER заголовка 7z (до 2^35).
 * @param value Число.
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
 * @param value Число.
 * @returns Восемь байтов.
 */
function encodeUInt64(value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
}

/**
 * Кодирует 32-битное беззнаковое число little-endian.
 * @param value Число.
 * @returns Четыре байта.
 */
function encodeUInt32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value >>> 0);
  return bytes;
}

/**
 * Собирает блок UnPackInfo с одной папкой из одного кодера Deflate.
 * @param unpackSize Размер распакованных данных папки.
 * @param crc CRC распакованных данных (необязательно).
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
 * @param packPos Смещение потока от конца стартового заголовка.
 * @param packSize Размер упакованного потока.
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
 * одинаковых маленьких XML-файлов 0000001.xml, 0000002.xml и т. д. Данные и заголовок сжаты,
 * поэтому архив с 1 300 001 файлом весит около 3,5 MB (несжатый стенд не успевает принять).
 * @param fileCount Число файлов архива (не меньше двух).
 * @returns Байты архива.
 */
export function buildManyFilesSevenZipArchive(fileCount: number): Buffer {
  if (fileCount < 2) throw new Error('Архиву нужно не меньше двух файлов');
  const content = Buffer.from('<P/>');
  const unpacked = Buffer.alloc(content.length * fileCount);
  for (let index = 0; index < fileCount; index++) content.copy(unpacked, index * content.length);
  const packed = deflateRawSync(unpacked, { level: 9 });
  const digits = String(fileCount).length;
  const nameBytes = (digits + '.xml'.length + 1) * 2;
  const names = Buffer.alloc(nameBytes * fileCount);
  for (let index = 0; index < fileCount; index++) {
    const name = `${String(index + 1).padStart(digits, '0')}.xml`;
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
    Buffer.from(SEVEN_ZIP_SIGNATURE),
    encodeUInt32(crc32(startHeader)),
    startHeader,
    packed,
    packedHeader,
    encodedHeader,
  ]);
}

/**
 * Данные кейса AA-901269-001: архив .7z с 1 300 001 файлом на вкладке "PUBLIC" раздела
 * "Cloud-Based Data For Mobile Apps" отклоняется с ошибкой количества файлов сразу при выборе.
 */
export const CLOUD_PIDS_PUBLIC_FILE_COUNT_ERROR = {
  caseId: CASE_ID,
  title:
    'Архив с 1 300 001 файлом на вкладке "PUBLIC" отклоняется с ошибкой "A configuration can only include up to 1,300,000 files"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Тестовый архив "AA-901269.7z" с меткой прогона в имени: 1 300 001 файл (около 3,5 MB).
   * Файл только выбирается в поле загрузки; стенд отклоняет его на предзагрузке и не сохраняет.
   * @returns Архив.
   */
  get testFile(): ManyFilesArchive {
    return {
      name: `${createRunName('AA-901269')}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildManyFilesSevenZipArchive(ARCHIVE_FILE_COUNT),
    };
  },
  api: {
    /** Предзагрузка архива из поля загрузки (путь в нижнем регистре). */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
  },
  /** Ожидаемая ошибка количества файлов (решение заказчика: разделители тысяч — запятые). */
  fileCountError: 'A configuration can only include up to 1,300,000 files',
  testTimeoutMs: 300_000,
  expected11:
    '1.1 В поле загрузки файла отображается ошибка "A configuration can only include up to 1,300,000 files" (сразу при выборе файла).',
};

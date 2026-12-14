/**
 * Минимальный APK для загрузки в мастер "Add version": zip без сжатия с единственным
 * бинарным AndroidManifest.xml (package, versionCode, versionName). Стенд проверяет только package.
 */

/** Описание пакета, записываемого в бинарный манифест. */
export type ApkManifest = { packageName: string; versionName: string; versionCode: number };

/** Идентификаторы ресурсов android:versionCode и android:versionName. */
const RESOURCE_IDS = [0x0101021b, 0x0101021c];

/** Тип значения атрибута: строка. */
const TYPE_STRING = 0x03;

/** Тип значения атрибута: десятичное целое. */
const TYPE_INT_DEC = 0x10;

/**
 * Кодирует строки пула в формате UTF-16 AXML (длина, символы, завершающий ноль).
 * @param strings Строки пула.
 * @returns Данные строк, выровненные до 4 байт, и смещения каждой строки.
 */
function encodeStringData(strings: string[]): { data: Buffer; offsets: number[] } {
  const parts: Buffer[] = [];
  const offsets: number[] = [];
  let length = 0;
  for (const text of strings) {
    offsets.push(length);
    const part = Buffer.alloc(2 + text.length * 2 + 2);
    part.writeUInt16LE(text.length, 0);
    for (let index = 0; index < text.length; index++)
      part.writeUInt16LE(text.charCodeAt(index), 2 + index * 2);
    parts.push(part);
    length += part.length;
  }
  const data = Buffer.concat(parts);
  const padding = data.length % 4 ? 4 - (data.length % 4) : 0;
  return { data: Buffer.concat([data, Buffer.alloc(padding)]), offsets };
}

/**
 * Кодирует блок пула строк AXML.
 * @param strings Строки пула.
 * @returns Заголовок пула, смещения и данные строк.
 */
function encodeStringPool(strings: string[]): Buffer {
  const { data, offsets } = encodeStringData(strings);
  const start = 28 + 4 * strings.length;
  const header = Buffer.alloc(start);
  header.writeUInt16LE(0x0001, 0);
  header.writeUInt16LE(28, 2);
  header.writeUInt32LE(start + data.length, 4);
  header.writeUInt32LE(strings.length, 8);
  header.writeUInt32LE(0, 12);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(start, 20);
  header.writeUInt32LE(0, 24);
  offsets.forEach((offset, index) => header.writeUInt32LE(offset, 28 + index * 4));
  return Buffer.concat([header, data]);
}

/**
 * Кодирует блок карты ресурсов для атрибутов versionCode и versionName.
 * @returns Блок карты ресурсов.
 */
function encodeResourceMap(): Buffer {
  const chunk = Buffer.alloc(8 + 4 * RESOURCE_IDS.length);
  chunk.writeUInt16LE(0x0180, 0);
  chunk.writeUInt16LE(8, 2);
  chunk.writeUInt32LE(chunk.length, 4);
  RESOURCE_IDS.forEach((id, index) => chunk.writeUInt32LE(id, 8 + index * 4));
  return chunk;
}

/**
 * Кодирует узел пространства имён или конца элемента AXML.
 * @param type Тип блока (начало/конец пространства имён, конец элемента).
 * @param first Первое поле узла (префикс или пространство имён).
 * @param second Второе поле узла (URI или имя элемента).
 * @returns Блок узла длиной 24 байта.
 */
function encodeXmlNode(type: number, first: number, second: number): Buffer {
  const chunk = Buffer.alloc(24);
  chunk.writeUInt16LE(type, 0);
  chunk.writeUInt16LE(16, 2);
  chunk.writeUInt32LE(24, 4);
  chunk.writeUInt32LE(1, 8);
  chunk.writeInt32LE(-1, 12);
  chunk.writeInt32LE(first, 16);
  chunk.writeInt32LE(second, 20);
  return chunk;
}

/**
 * Кодирует атрибут элемента AXML.
 * @param namespace Индекс строки пространства имён или -1.
 * @param name Индекс строки имени атрибута.
 * @param raw Индекс строки исходного значения или -1.
 * @param type Тип типизированного значения.
 * @param value Типизированное значение (индекс строки или число).
 * @returns Блок атрибута длиной 20 байт.
 */
function encodeAttribute(
  namespace: number,
  name: number,
  raw: number,
  type: number,
  value: number,
): Buffer {
  const chunk = Buffer.alloc(20);
  chunk.writeInt32LE(namespace, 0);
  chunk.writeInt32LE(name, 4);
  chunk.writeInt32LE(raw, 8);
  chunk.writeUInt16LE(8, 12);
  chunk.writeUInt8(0, 14);
  chunk.writeUInt8(type, 15);
  chunk.writeUInt32LE(value >>> 0, 16);
  return chunk;
}

/**
 * Кодирует бинарный AndroidManifest.xml с элементом manifest и атрибутами пакета и версии.
 * @param manifest Пакет, имя и код версии.
 * @returns Содержимое бинарного манифеста.
 */
export function encodeBinaryManifest({
  packageName,
  versionName,
  versionCode,
}: ApkManifest): Buffer {
  // Индексы: 0 versionCode, 1 versionName, 2 package, 3 android, 4 URI, 5 manifest, 6 пакет, 7 имя версии.
  const strings = [
    'versionCode',
    'versionName',
    'package',
    'android',
    'http://schemas.android.com/apk/res/android',
    'manifest',
    packageName,
    versionName,
  ];
  const attributes = Buffer.concat([
    encodeAttribute(-1, 2, 6, TYPE_STRING, 6),
    encodeAttribute(4, 0, -1, TYPE_INT_DEC, versionCode),
    encodeAttribute(4, 1, 7, TYPE_STRING, 7),
  ]);
  const element = Buffer.alloc(36);
  element.writeUInt16LE(0x0102, 0);
  element.writeUInt16LE(16, 2);
  element.writeUInt32LE(36 + attributes.length, 4);
  element.writeUInt32LE(1, 8);
  element.writeInt32LE(-1, 12);
  element.writeInt32LE(-1, 16);
  element.writeInt32LE(5, 20);
  element.writeUInt16LE(20, 24);
  element.writeUInt16LE(20, 26);
  element.writeUInt16LE(3, 28);
  const body = Buffer.concat([
    encodeStringPool(strings),
    encodeResourceMap(),
    encodeXmlNode(0x0100, 3, 4),
    element,
    attributes,
    encodeXmlNode(0x0103, -1, 5),
    encodeXmlNode(0x0101, 3, 4),
  ]);
  const header = Buffer.alloc(8);
  header.writeUInt16LE(0x0003, 0);
  header.writeUInt16LE(8, 2);
  header.writeUInt32LE(8 + body.length, 4);
  return Buffer.concat([header, body]);
}

/**
 * Считает CRC-32 (полином 0xEDB88320) для заголовков zip.
 * @param content Байты файла.
 * @returns Беззнаковая контрольная сумма.
 */
export function generateCrc32(content: Buffer): number {
  let crc = ~0;
  for (const byte of content) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/**
 * Упаковывает один файл в zip без сжатия (метод stored).
 * @param name Имя файла внутри архива.
 * @param content Содержимое файла.
 * @returns Байты zip-архива.
 */
export function buildStoredZip(name: string, content: Buffer): Buffer {
  const fileName = Buffer.from(name);
  const crc = generateCrc32(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(content.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(fileName.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(content.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(fileName.length, 28);
  const centralOffset = local.length + fileName.length + content.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + fileName.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, fileName, content, central, fileName, end]);
}

/**
 * Собирает минимальный APK с бинарным манифестом.
 * @param manifest Пакет, имя и код версии.
 * @returns Байты APK.
 */
export function buildApkPackage(manifest: ApkManifest): Buffer {
  return buildStoredZip('AndroidManifest.xml', encodeBinaryManifest(manifest));
}

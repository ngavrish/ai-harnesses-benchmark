import { generateCrc32 } from './apkPackage.js';

/**
 * Комплекты обновления ОС для вкладки "OPERATING SYSTEM": полный комплект для мастера "Add update"
 * и incremental update для окна "Edit incremental updates". Стенд не проверяет содержимое пакетов
 * update.zip и update_incremental_*.zip, а из файлов сведений читает только элементы
 * BuildNumber и ApplyToBuildNumber.
 */

/** Файл, который загружается в поле выбора файла. */
export type UploadFile = { name: string; mimeType: string; buffer: Buffer };

/** Файл внутри zip-архива: имя и содержимое. */
type ZipEntry = { name: string; content: Buffer };

/**
 * Упаковывает несколько файлов в zip без сжатия (метод stored).
 * @param entries Файлы архива.
 * @returns Байты zip-архива.
 */
export function buildStoredZipEntries(entries: ZipEntry[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, content } of entries) {
    const fileName = Buffer.from(name);
    const crc = generateCrc32(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(content.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    parts.push(local, fileName, content);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(content.length, 20);
    header.writeUInt32LE(content.length, 24);
    header.writeUInt16LE(fileName.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, fileName);
    offset += local.length + fileName.length + content.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

/**
 * Собирает пакет обновления — zip с одним служебным файлом.
 * @param label Подпись внутри пакета.
 * @returns Байты пакета.
 */
function buildPayloadZip(label: string): Buffer {
  return buildStoredZipEntries([{ name: 'payload.txt', content: Buffer.from(label) }]);
}

/**
 * Формирует файл сведений об обновлении (ota_info.xml или ota_incremental_info_*.xml).
 * @param buildNumber Номер сборки, которую устанавливает обновление.
 * @param applyTo Номер сборки, к которой применяется incremental update.
 * @returns Содержимое XML.
 */
function formatUpdateInfoXml(buildNumber: number, applyTo?: number): Buffer {
  const applyToElement =
    applyTo === undefined ? '' : `<ApplyToBuildNumber>${applyTo}</ApplyToBuildNumber>`;
  return Buffer.from(
    `<?xml version="1.0" encoding="utf-8"?><OtaInfo><BuildNumber>${buildNumber}</BuildNumber>${applyToElement}</OtaInfo>`,
  );
}

/**
 * Собирает полный комплект обновления ОС для мастера "Add update":
 * update.zip, ota_info.xml и info.ini (buildType, appType, buildNumber, device).
 * @param buildNumber Номер сборки тестовой версии ОС.
 * @param device Имя устройства.
 * @returns Файл для поля "Full update file".
 */
export function buildFullUpdateFile(buildNumber: number, device: string): UploadFile {
  const info = `buildType=userdebug\nappType=qa\nbuildNumber=${buildNumber}\ndevice=${device}\n`;
  return {
    name: `os_update_${buildNumber}.zip`,
    mimeType: 'application/zip',
    buffer: buildStoredZipEntries([
      { name: 'update.zip', content: buildPayloadZip(`full ${buildNumber}`) },
      { name: 'ota_info.xml', content: formatUpdateInfoXml(buildNumber) },
      { name: 'info.ini', content: Buffer.from(info) },
    ]),
  };
}

/**
 * Собирает комплект incremental update от сборки v1 к сборке v2.
 * @param from Сборка v1, к которой применяется обновление.
 * @param to Сборка v2 — тестовая версия ОС.
 * @returns Файлы update_incremental_<v1>_to_<v2>.zip и ota_incremental_info_<v1>_to_<v2>.xml.
 */
export function buildIncrementalUpdateFiles(
  from: number,
  to: number,
): { update: UploadFile; details: UploadFile } {
  return {
    update: {
      name: `update_incremental_${from}_to_${to}.zip`,
      mimeType: 'application/zip',
      buffer: buildPayloadZip(`incremental ${from} to ${to}`),
    },
    details: {
      name: `ota_incremental_info_${from}_to_${to}.xml`,
      mimeType: 'text/xml',
      buffer: formatUpdateInfoXml(to, from),
    },
  };
}

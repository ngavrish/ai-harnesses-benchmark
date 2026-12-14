import { type ArchiveFile } from './cloudPidsRestrictedApplyError.w6.js';
import { buildSevenZipArchiveOf, formatPidsXml } from './cloudPidsRestrictedSort.w6.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901287-001';

/** Число XML-файлов в крупном архиве: время обработки на стенде растёт с числом файлов. */
const LARGE_FILES_COUNT = 6000;

/**
 * Формирует имя архива конфигурации (мастер заполняет CONFIGURATION NAME именем файла).
 * @param kind Вид архива: large — крупный архив первой конфигурации, new — архив второй.
 * @param attempt Метка попытки (повторы теста в одном воркере не путают свои конфигурации).
 * @returns Имя вида "AA-901287-<вид> <метка прогона>-<попытка>.7z".
 */
function formatArchiveName(kind: 'large' | 'new', attempt: string): string {
  return `${createRunName(`AA-901287-${kind}`)}-${attempt}.7z`;
}

/**
 * Собирает архив 7z из заданного числа XML-файлов PIDs.
 * @param kind Вид архива.
 * @param count Число файлов.
 * @param attempt Метка попытки.
 * @returns Архив конфигурации.
 */
function buildArchive(kind: 'large' | 'new', count: number, attempt: string): ArchiveFile {
  return {
    name: formatArchiveName(kind, attempt),
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf(
      Array.from({ length: count }, (_, index) => ({
        name: `AA-901287-${kind}-${index + 1}.xml`,
        content: formatPidsXml(index + 1),
      })),
    ),
  };
}

/** Данные кейса AA-901287-001: создание Restricted-конфигурации во время применения другой. */
export const CLOUD_PIDS_RESTRICTED_CREATE_BUSY = {
  caseId: CASE_ID,
  title:
    'Создание Restricted-конфигурации во время применения другой показывает окно "Configuration cannot be applied"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Крупный действительный архив первой конфигурации: обработка тысяч файлов длится дольше,
   * чем второй проход мастера.
   * @param attempt Метка попытки.
   * @returns Архив.
   */
  buildLargeArchive(attempt: string): ArchiveFile {
    return buildArchive('large', LARGE_FILES_COUNT, attempt);
  },
  /**
   * Архив новой Restricted-конфигурации.
   * @param attempt Метка попытки.
   * @returns Архив из одного XML.
   */
  buildNewArchive(attempt: string): ArchiveFile {
    return buildArchive('new', 1, attempt);
  },
  texts: {
    addStep2: /2\.\s*SPECIFY CONFIGURATION DETAILS/i,
    cannotApplyTitle: 'Configuration cannot be applied',
    delete: /^\s*Delete\s*$/,
  },
  /** Ожидание окончания обработки и повторов удаления (DELETE отклоняется во время обработки), мс. */
  processingWaitMs: 180_000,
  /** Интервал повторного открытия вкладки при ожидании, мс. */
  processingPollMs: 2_000,
  expected: '1.1 Отображается всплывающее окно "Configuration cannot be applied".',
  /** Дедлайн теста: ожидание чужой обработки, обработки крупного архива и удаления, мс. */
  testTimeoutMs: 480_000,
};

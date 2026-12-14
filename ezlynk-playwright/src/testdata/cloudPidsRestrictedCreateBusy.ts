import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901287-001';

/** Число XML-файлов в крупном архиве: время обработки на стенде растёт с числом файлов. */
const LARGE_FILES_COUNT = 6000;

/**
 * Формирует имя архива конфигурации (мастер заполняет CONFIGURATION NAME именем файла).
 * @param kind Вид архива: large — крупный архив первой конфигурации, new — архив второй.
 * @returns Имя вида "AA-901287-<вид> <метка прогона>.7z".
 */
function formatArchiveName(kind: 'large' | 'new'): string {
  return `${createRunName(`AA-901287-${kind}`)}.7z`;
}

/**
 * Собирает архив 7z из заданного числа XML-файлов PIDs.
 * @param kind Вид архива.
 * @param count Число файлов.
 * @returns Архив конфигурации.
 */
function buildArchive(kind: 'large' | 'new', count: number): ArchiveFile {
  return {
    name: formatArchiveName(kind),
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
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatArchiveName,
  /**
   * Крупный действительный архив первой конфигурации: обработка тысяч файлов длится дольше,
   * чем второй проход мастера.
   * @returns Архив.
   */
  buildLargeArchive(): ArchiveFile {
    return buildArchive('large', LARGE_FILES_COUNT);
  },
  /**
   * Архив новой Restricted-конфигурации.
   * @returns Архив из одного XML.
   */
  buildNewArchive(): ArchiveFile {
    return buildArchive('new', 1);
  },
  api: {
    restricted: '/api/admin/cloudpids/configurations/restricted',
  },
  texts: {
    addStep1: /1\.\s*ADD RESTRICTED CONFIGURATION/i,
    addStep2: /2\.\s*SPECIFY CONFIGURATION DETAILS/i,
    submit: /^\s*Submit\s*$/u,
    cannotApplyTitle: 'Configuration cannot be applied',
  },
  expected: '1.1 Отображается всплывающее окно "Configuration cannot be applied".',
  /** Дедлайн теста: ожидание чужой обработки, обработки крупного архива и удаления, мс. */
  testTimeoutMs: 480_000,
};

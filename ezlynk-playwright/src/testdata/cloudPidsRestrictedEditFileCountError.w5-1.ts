import { type ArchiveFile } from './cloudPidsPublicCorruptArchive.js';
import {
  buildManyFilesSevenZipArchive,
  type ManyFilesArchive,
} from './cloudPidsPublicFileCountError.w5.js';
import { buildSevenZipArchive } from './cloudPidsRestrictedEditValid.w5.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901288-004';

/** Число файлов тестового архива: на один больше лимита 1 300 000. */
const ARCHIVE_FILE_COUNT = 1_300_001;

/**
 * Формирует имя собственной тестовой Restricted-конфигурации кейса (метка прогона в конце).
 * @returns Имя вида "AA-901288-004 base <метка прогона>".
 */
function formatConfigurationName(): string {
  return createRunName(`${CASE_ID} base`);
}

/**
 * Данные кейса AA-901288-004: визард "1. EDIT RESTRICTED CONFIGURATION" вкладки "RESTRICTED"
 * раздела "Cloud-Based Data For Mobile Apps" отклоняет архив .7z с 1 300 001 файлом.
 */
export const CLOUD_PIDS_RESTRICTED_EDIT_FILE_COUNT_ERROR = {
  caseId: CASE_ID,
  title:
    'Визард редактирования Restricted-конфигурации отклоняет архив .7z с более чем 1 300 000 файлов',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatConfigurationName,
  /**
   * Действительный архив собственной тестовой конфигурации (Preconditions): один XML-файл.
   * @returns Архив.
   */
  createBaseFile(): ArchiveFile {
    return {
      name: `${formatConfigurationName()}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(1, 'base'),
    };
  },
  /**
   * Тестовый архив "AA-901288-004.7z" с меткой прогона в имени: 1 300 001 файл (около 3,5 MB).
   * Стенд отклоняет его на предзагрузке, конфигурация не меняется.
   * @returns Архив.
   */
  createTestFile(): ManyFilesArchive {
    return {
      name: `${createRunName(CASE_ID)}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildManyFilesSevenZipArchive(ARCHIVE_FILE_COUNT),
    };
  },
  /** Пути API в нижнем регистре (сравниваются с pathname в нижнем регистре). */
  api: {
    /** Список (GET), создание (POST) и удаление (DELETE) restricted-конфигураций. */
    restricted: '/api/admin/cloudpids/configurations/restricted',
  },
  routes: {
    /** Параметры вкладки "RESTRICTED": новые версии (и конфигурации в обработке) сверху. */
    newestFirst: '?sortBy=version&sortDir=desc',
  },
  texts: {
    edit: /^\s*Edit\s*$/,
    delete: /^\s*Delete\s*$/,
    save: /^\s*Save\s*$/,
    searchPlaceholder: 'Search by configuration name or version',
  },
  /** Ожидание окна 2 после одного клика "Continue" при создании конфигурации, мс. */
  continueWaitMs: 3_000,
  /** Общий дедлайн перехода к окну 2 при создании конфигурации, мс. */
  continueTimeoutMs: 60_000,
  /** Ожидание окончания обработки конфигураций стенда, мс. */
  processingWaitMs: 240_000,
  processingPollMs: 2_000,
  testTimeoutMs: 720_000,
  expected11:
    '1.1 В поле загрузки отображается "A configuration can only include up to 1,300,000 files" (сразу при выборе файла).',
  expected12: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

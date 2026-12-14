import {
  buildManyFilesSevenZipArchive,
  type ManyFilesArchive,
} from './cloudPidsPublicFileCountError.w5.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901278-004';

/** Число файлов тестового архива: на один больше лимита 1 300 000. */
const ARCHIVE_FILE_COUNT = 1_300_001;

/**
 * Данные кейса AA-901278-004: визард "1. ADD RESTRICTED CONFIGURATION" вкладки "RESTRICTED"
 * раздела "Cloud-Based Data For Mobile Apps" отклоняет архив .7z с 1 300 001 файлом.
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
  /**
   * Тестовый архив "AA-901278-004.7z" с меткой прогона в имени: 1 300 001 файл (около 3,5 MB).
   * Стенд отклоняет его на предзагрузке, конфигурация не создаётся.
   * @returns Архив.
   */
  createTestFile(): ManyFilesArchive {
    return {
      name: `${createRunName(CASE_ID)}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildManyFilesSevenZipArchive(ARCHIVE_FILE_COUNT),
    };
  },
  routes: {
    restrictedTab: '/wp/administration/cloudBasedPids/restricted',
  },
  api: {
    /** Предзагрузка архива из поля "CONFIGURATION FILE" (путь в нижнем регистре). */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
  },
  texts: {
    cancel: /^\s*Cancel\s*$/,
    submit: /^\s*Submit\s*$/,
  },
  /** Ошибка числа файлов (решение заказчика 04.12/07.12.2026: разделители тысяч — запятые). */
  fileCountError: 'A configuration can only include up to 1,300,000 files',
  /** Класс недействительной формы Angular. */
  invalidFormClass: /(^|\s)ng-invalid(\s|$)/,
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /(^|\s)hidden-step(\s|$)/,
  testTimeoutMs: 300_000,
  expected11:
    '1.1 В поле загрузки отображается "A configuration can only include up to 1,300,000 files" (сразу при выборе файла).',
  expected12: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

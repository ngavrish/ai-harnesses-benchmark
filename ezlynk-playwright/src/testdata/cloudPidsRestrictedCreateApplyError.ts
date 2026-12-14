import { buildSevenZipArchive, type ArchiveFile } from './cloudPidsRestrictedApplyError.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901285-001';

/**
 * Данные кейса AA-901285-001: создание Restricted-конфигурации мастером "Add configuration"
 * с недопустимым файлом, применение которого завершается ошибкой.
 */
export const CLOUD_PIDS_RESTRICTED_CREATE_APPLY_ERROR = {
  caseId: CASE_ID,
  title:
    'Создание Restricted-конфигурации с недопустимым файлом показывает "Configuration failed to apply: {name}"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Недопустимый тестовый файл "AA-901285.7z" с меткой прогона в имени (название конфигурации
   * мастер заполняет именем файла). Битый архив (сигнатура 7z + мусор) стенд отклоняет ещё в поле
   * загрузки, поэтому недопустимый файл — архив 7z из двух файлов с одинаковым именем: мастер его
   * принимает, а применение на стенде завершается ошибкой.
   * @returns Архив.
   */
  get testFile(): ArchiveFile {
    return {
      name: `${createRunName('AA-901285')}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer: buildSevenZipArchive(['AA-901285-0001.xml', 'AA-901285-0001.xml']),
    };
  },
  api: {
    /** Поиск restricted-конфигураций по названию. */
    search: '/api/admin/cloudPids/configurations/restricted?take=100&search=',
  },
  texts: {
    /** Заголовки окон мастера: в DOM строчные, заглавными их делает CSS. */
    addStep1: /1\.\s*ADD RESTRICTED CONFIGURATION/i,
    addStep2: /2\.\s*SPECIFY CONFIGURATION DETAILS/i,
    failedDescription: 'Please try again.',
  },
  /**
   * Собирает ожидаемый заголовок уведомления об ошибке применения конфигурации.
   * @param name — Название конфигурации.
   * @returns Текст заголовка.
   */
  getFailedLabel(name: string): string {
    return `Configuration failed to apply: ${name}`;
  },
  processingWaitMs: 180_000,
  processingPollMs: 2_000,
  testTimeoutMs: 600_000,
  expectedNotApplied: '3.1 Изменения не применяются.',
  expected:
    '3.2 Вверху страницы отображается уведомление "Configuration failed to apply: {name}" с текстом "Please try again.", где {name} — название конфигурации.',
};

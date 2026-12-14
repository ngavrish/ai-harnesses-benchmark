import type { ArchiveFile } from './cloudPidsRestrictedApplyError.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901274-001';

/** Сигнатура архива 7z: битый архив начинается с неё, дальше — мусор. */
const SEVEN_ZIP_SIGNATURE = [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0x00, 0x04];

/** Размер битого архива в байтах (меньше лимита 300 MB). */
const CORRUPT_ARCHIVE_SIZE = 4096;

/**
 * Данные кейса AA-901274-001: недопустимая публичная конфигурация на вкладке "PUBLIC"
 * раздела "Cloud-Based Data For Mobile Apps".
 */
export const CLOUD_PIDS_PUBLIC_APPLY_ERROR = {
  caseId: CASE_ID,
  title:
    'Недопустимая публичная конфигурация не применяется и показывает ошибку "Configuration failed to apply: {name}" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Недопустимый тестовый файл "AA-901274.7z" с меткой прогона: битый архив .7z
   * (сигнатура 7z и мусор), создаётся в памяти.
   * @returns Архив.
   */
  get testFile(): ArchiveFile {
    const buffer = Buffer.alloc(CORRUPT_ARCHIVE_SIZE, 0x5a);
    buffer.set(SEVEN_ZIP_SIGNATURE);
    return {
      name: `${createRunName('AA-901274')}.7z`,
      mimeType: 'application/x-7z-compressed',
      buffer,
    };
  },
  texts: {
    submit: 'Submit',
    failedLabelPrefix: 'Configuration failed to apply',
    failedDescription: 'Please try again.',
  },
  /**
   * Собирает ожидаемый заголовок уведомления об ошибке применения конфигурации.
   * @param name — Имя загруженной конфигурации.
   * @returns Текст заголовка.
   */
  getFailedLabel(name: string): string {
    return `Configuration failed to apply: ${name}`;
  },
  expectedNotApplied: '2.1 Изменения не применяются.',
  expected:
    '2.2 Вверху страницы отображается уведомление "Configuration failed to apply: {name}" с текстом "Please try again.", где {name} — имя загруженной конфигурации.',
};

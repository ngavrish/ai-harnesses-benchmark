import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.w6.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901288-002';

/**
 * Формирует имя архива тестовой Restricted-конфигурации кейса.
 * @param attempt Метка попытки: повторы теста в одном воркере не путают свои конфигурации.
 * @returns Имя вида "AA-901288-002 restricted config <метка прогона> <попытка>.7z".
 */
function formatTestArchiveName(attempt: string): string {
  return `${createRunName('AA-901288-002 restricted config')} ${attempt}.7z`;
}

/**
 * Собирает архив тестовой конфигурации: 7z с одним XML-файлом.
 * @param attempt Метка попытки.
 * @returns Архив конфигурации.
 */
function buildTestArchive(attempt: string): ArchiveFile {
  return {
    name: formatTestArchiveName(attempt),
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf([{ name: 'AA-901288-002.xml', content: formatPidsXml(1) }]),
  };
}

/** Данные кейса AA-901288-002: файл не в формате .7z в визарде редактирования Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_EDIT_EXTENSION_ERROR = {
  caseId: CASE_ID,
  title: 'Визард редактирования Restricted-конфигурации отклоняет файл не в формате .7z',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  buildTestArchive,
  /** Предварительная загрузка архива из поля "CONFIGURATION FILE": для файла не .7z не отправляется. */
  preUploadApiPath: '/api/admin/cloudPids/configuration/archive/preUpload',
  /** Тестовый файл кейса (не .7z); создаётся в памяти и на стенд не загружается. */
  testFile: {
    name: 'AA-901288-002.txt',
    mimeType: 'text/plain',
    content: 'AA-901288-002: test file, not a 7z archive.\n',
  },
  texts: {
    cancel: /^\s*Cancel\s*$/u,
    edit: /^\s*Edit\s*$/u,
    delete: /^\s*Delete\s*$/u,
    /** Заголовок второго окна мастера создания. */
    addStep2: /2\.\s*SPECIFY CONFIGURATION DETAILS/iu,
    /** Заголовок окна визарда: в DOM строчный, заглавным его делает CSS. */
    editStep1: /1\.\s*EDIT RESTRICTED CONFIGURATION/iu,
    errorText: 'Incorrect file extension. 7Z extension is required.',
  },
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  pageLoadTimeoutMs: 60_000,
  /** Дедлайн ожидания обработки конфигураций (общая блокировка стенда) и удаления своей, мс. */
  processingWaitMs: 180_000,
  /** Интервал повторного открытия вкладки при ожидании обработки, мс. */
  processingPollMs: 2_000,
  /** Дедлайн теста: ожидание чужой обработки, создание и удаление своей конфигурации, мс. */
  testTimeoutMs: 480_000,
  expectedError:
    '1.1 В поле загрузки отображается "Incorrect file extension. 7Z extension is required.".',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

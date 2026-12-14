import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.w6.js';
import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901288-003';

/**
 * Формирует имя архива тестовой Restricted-конфигурации кейса.
 * @param attempt Метка попытки: повторы теста в одном воркере не путают свои конфигурации.
 * @returns Имя вида "AA-901288-003 restricted config <метка прогона> <попытка>.7z".
 */
function formatTestArchiveName(attempt: string): string {
  return `${createRunName('AA-901288-003 restricted config')} ${attempt}.7z`;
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
    buffer: buildSevenZipArchiveOf([{ name: 'AA-901288-003.xml', content: formatPidsXml(1) }]),
  };
}

/** Данные кейса AA-901288-003: архив .7z больше 300 MB в визарде редактирования Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_EDIT_SIZE_ERROR = {
  caseId: CASE_ID,
  title: 'Визард редактирования Restricted-конфигурации отклоняет архив .7z больше 300 MB',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  buildTestArchive,
  /** Предварительная загрузка архива из поля "CONFIGURATION FILE": для архива больше 300 MB не отправляется. */
  preUploadApiPath: '/api/admin/cloudPids/configuration/archive/preUpload',
  /**
   * Тестовый архив кейса: файл размером 301 MB создаётся в папке результатов теста
   * (разреженный там, где ФС это поддерживает), на стенд не загружается и удаляется в Cleanup.
   */
  testFile: {
    name: 'AA-901288-003.7z',
    sizeBytes: 301 * 1024 * 1024,
  },
  texts: {
    /** Заголовок окна визарда: в DOM строчный, заглавным его делает CSS. */
    editStep1: /1\.\s*EDIT RESTRICTED CONFIGURATION/iu,
  },
  /** Ожидаемая ошибка по тексту кейса. */
  errorText: 'File should be less than 300 MB',
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  pageLoadTimeoutMs: 60_000,
  /** Дедлайн теста: ожидание чужой обработки, создание и удаление своей конфигурации, мс. */
  testTimeoutMs: 480_000,
  expectedError: '1.1 В поле загрузки отображается "File should be less than 300 MB".',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

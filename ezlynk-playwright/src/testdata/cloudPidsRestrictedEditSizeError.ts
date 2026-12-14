import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901288-003';

/**
 * Формирует имя тестовой Restricted-конфигурации кейса (оно же имя её архива).
 * @returns Имя вида "AA-901288-003 restricted config <метка прогона>.7z".
 */
function formatTestConfigurationName(): string {
  return `${createRunName('AA-901288-003 restricted config')}.7z`;
}

/**
 * Собирает архив тестовой конфигурации: 7z с одним XML-файлом.
 * @returns Архив конфигурации.
 */
function buildTestArchive(): ArchiveFile {
  return {
    name: formatTestConfigurationName(),
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf([{ name: 'AA-901288-003.xml', content: formatPidsXml(1) }]),
  };
}

/** Данные кейса AA-901288-003: архив .7z больше 300 MB в визарде редактирования Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_EDIT_SIZE_ERROR = {
  caseId: CASE_ID,
  title: 'Визард редактирования Restricted-конфигурации отклоняет архив .7z больше 300 MB',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatTestConfigurationName,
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

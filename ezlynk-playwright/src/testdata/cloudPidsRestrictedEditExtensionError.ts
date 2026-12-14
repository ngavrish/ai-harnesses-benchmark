import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901288-002';

/**
 * Формирует имя тестовой Restricted-конфигурации кейса (оно же имя её архива).
 * @returns Имя вида "AA-901288-002 restricted config <метка прогона>.7z".
 */
function formatTestConfigurationName(): string {
  return `${createRunName('AA-901288-002 restricted config')}.7z`;
}

/**
 * Собирает архив тестовой конфигурации: 7z с одним XML-файлом.
 * @returns Архив конфигурации.
 */
function buildTestArchive(): ArchiveFile {
  return {
    name: formatTestConfigurationName(),
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf([{ name: 'AA-901288-002.xml', content: formatPidsXml(1) }]),
  };
}

/** Данные кейса AA-901288-002: файл не в формате .7z в визарде редактирования Restricted-конфигурации. */
export const CLOUD_PIDS_RESTRICTED_EDIT_EXTENSION_ERROR = {
  caseId: CASE_ID,
  title: 'Визард редактирования Restricted-конфигурации отклоняет файл не в формате .7z',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  formatTestConfigurationName,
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
    /** Заголовок окна визарда: в DOM строчный, заглавным его делает CSS. */
    editStep1: /1\.\s*EDIT RESTRICTED CONFIGURATION/iu,
    errorText: 'Incorrect file extension. 7Z extension is required.',
  },
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  pageLoadTimeoutMs: 60_000,
  /** Дедлайн теста: ожидание чужой обработки, создание и удаление своей конфигурации, мс. */
  testTimeoutMs: 480_000,
  expectedError:
    '1.1 В поле загрузки отображается "Incorrect file extension. 7Z extension is required.".',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

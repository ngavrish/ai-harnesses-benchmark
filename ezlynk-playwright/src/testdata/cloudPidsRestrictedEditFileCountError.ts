import {
  buildSevenZipArchiveOf,
  formatPidsXml,
  type ArchiveFile,
} from './cloudPidsRestrictedSort.js';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901288-004';

/**
 * Формирует имя тестовой Restricted-конфигурации кейса (оно же имя её архива).
 * @returns Имя вида "AA-901288-004 restricted config <метка прогона>.7z".
 */
function formatTestConfigurationName(): string {
  return `${createRunName(`${CASE_ID} restricted config`)}.7z`;
}

/**
 * Собирает архив тестовой конфигурации: 7z с одним XML-файлом.
 * @returns Архив конфигурации.
 */
function buildTestArchive(): ArchiveFile {
  return {
    name: formatTestConfigurationName(),
    mimeType: 'application/x-7z-compressed',
    buffer: buildSevenZipArchiveOf([{ name: `${CASE_ID}.xml`, content: formatPidsXml(1) }]),
  };
}

/**
 * Данные кейса AA-901288-004: архив .7z с более чем 1 300 000 файлов в визарде редактирования
 * Restricted-конфигурации.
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
  formatTestConfigurationName,
  buildTestArchive,
  /**
   * Тестовый архив "AA-901288-004.7z" с меткой прогона в имени: 1 300 001 файл; данные и заголовок
   * сжаты, поэтому архив маленький. Создаётся в папке результатов теста и удаляется в Cleanup.
   * @returns Имя файла и число файлов.
   */
  get testFile(): { name: string; fileCount: number } {
    return { name: `${createRunName(CASE_ID)}.7z`, fileCount: 1_300_001 };
  },
  api: {
    /** Предзагрузка архива из поля "CONFIGURATION FILE". */
    preUpload: '/api/admin/cloudpids/configuration/archive/preupload',
    /** Карточка (GET) и сохранение визарда редактирования (PUT) restricted-конфигурации. */
    restricted: '/api/admin/cloudpids/configurations/restricted',
  },
  methods: { put: 'PUT' },
  texts: {
    /** Заголовки окон визарда: в DOM строчные, заглавными их делает CSS. */
    editStep1: /1\.\s*EDIT RESTRICTED CONFIGURATION/iu,
    editStep2: /2\.\s*EDIT CONFIGURATION DETAILS/iu,
    /** Кнопка отправки визарда редактирования (аналог "Submit" визарда создания). */
    save: /^\s*Save\s*$/u,
  },
  /** Ожидаемая ошибка (решение заказчика 04.12.2026: разделители тысяч — пробелы). */
  errorText: 'A configuration can only include up to 1 300 000 files',
  /** Класс скрытого окна визарда. */
  hiddenStepClass: /\bhidden-step\b/u,
  /** Ожидание ответов стенда на архив с 1 300 001 файлом, мс. */
  serverWaitMs: 300_000,
  /** Дедлайн теста: ожидание чужой обработки, создание и удаление своей конфигурации, мс. */
  testTimeoutMs: 900_000,
  expectedError:
    '1.1 В поле загрузки отображается "A configuration can only include up to 1 300 000 files" (на этом шаге или после Submit в визарде).',
  expected: '1.2 Визард не принимает файл как действительный архив конфигурации.',
};

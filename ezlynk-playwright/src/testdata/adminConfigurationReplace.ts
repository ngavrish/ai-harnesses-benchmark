import { readFileSync } from 'node:fs';
import { createRunName } from './runData.js';

const CASE_ID = 'AA-901192-001';
const SOURCE_FILE = 'F1516_ENG_091621';

/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Собирает CSV-файл админского формата от заказчика под заданным именем.
 * @param name — Имя загружаемого файла с меткой прогона.
 * @returns Описание файла для поля загрузки.
 */
function createCsvFile(name: string) {
  return {
    name,
    mimeType: 'text/csv',
    buffer: readFileSync(new URL(`./files/${SOURCE_FILE}.csv`, import.meta.url)),
  };
}

/** Данные кейса AA-901192-001: замена файла конфигурации администратором. */
export const ADMIN_CONFIGURATION_REPLACE = {
  caseId: CASE_ID,
  title: 'После замены конфигурации валидным файлом страница показывает загруженный файл',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      adminEmail: readRequiredEnv('ADMIN_EMAIL'),
      adminPassword: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Собственная ECM-конфигурация кейса "AA-901192" с меткой прогона. */
  get configurationName(): string {
    return createRunName('AA-901192');
  },
  /** Исходный файл конфигурации: имя отличается от файла замены. */
  get originalFile() {
    return createCsvFile(`${createRunName('AA-901192-original')}.csv`);
  },
  /** Файл замены — F1516_ENG_091621.csv заказчика (вместо sample_config.csv) с меткой прогона. */
  get replacementFile() {
    return createCsvFile(`${createRunName(SOURCE_FILE)}.csv`);
  },
  addButtonText: /^\s*Add new configuration\s*$/i,
  ecmFileOption: /^\s*ECM file\s*$/i,
  addStepTitles: {
    name: /^\s*1\. Enter configuration name\s*$/i,
    upload: /^\s*2\. Upload configuration file\s*$/i,
    calIds: /^\s*3\. Link Cal IDs\s*$/i,
    notes: /^\s*4\. Add private notes\s*$/i,
    releaseNotes: /^\s*5\. Release notes\s*$/i,
  },
  replaceStepTitles: {
    upload: /^\s*1\. Replace configuration\s*$/i,
    adjust: /^\s*2\. Adjust configuration info\s*$/i,
    releaseNotes: /^\s*3\. Release notes\s*$/i,
  },
  configurationFileSection: 'CONFIGURATION FILE',
  downloadText: /^\s*Download\s*$/,
  uploadedPrefix: 'Uploaded:',
  replaceOption: /^\s*Replace configuration\s*$/i,
  deleteOption: /^\s*Delete configuration\s*$/i,
  deleteModalTitle: /^\s*Delete this configuration\?\s*$/i,
  requestNotCompleted: /Request not completed/i,
  somethingWentWrong: /Ooops! Something went wrong/i,
  routes: {
    configurations: '/wp/administration/ecuProfile/configurations',
    item: '/wp/administration/ecuProfile/configurations/item/',
  },
  api: {
    list: '/api/admin/ECUProfile/Configuration/list',
    validateName: '/api/admin/ECUProfile/Configuration/ValidateName',
    validateEcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineEcmConfigFile',
    create: '/api/admin/ECUProfile/Configuration',
    delete: '/api/admin/ECUProfile/Configuration/list/',
    replaceSuffix: '/replace',
  },
  loginTimeoutMs: 60000,
  requestTimeoutMs: 120000,
  testTimeoutMs: 420000,
  attempts: 3,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdownOpened: '1.1 Открывается дропдаун с опцией "Replace configuration".',
    fileReplaced:
      '6.1 В разделе "CONFIGURATION FILE" отображаются имя нового файла sample_config.csv и новая дата "Uploaded"; прежний файл больше не отображается.',
  },
};

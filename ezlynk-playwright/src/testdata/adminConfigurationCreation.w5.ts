import { readFileSync } from 'node:fs';
import { createRunName } from './runData.w5.js';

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

const CASE_ID = 'AA-901175-001';
const SOURCE_FILE = 'F1516_ENG_091621';

/** Данные кейса AA-901175-001: добавление конфигурации администратором на вкладке "CONFIGURATIONS". */
export const ADMIN_CONFIGURATION_CREATION = {
  caseId: CASE_ID,
  title: 'Добавленная валидная конфигурация сразу отображается в списке вкладки "CONFIGURATIONS"',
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
  /** Имя конфигурации кейса с меткой прогона: воркеры и варианты харнеса работают на одном стенде. */
  get configurationName(): string {
    return createRunName('AA-901175');
  },
  /**
   * ECM-файл админского формата от заказчика (вместо sample_config.csv), загружается под именем
   * с меткой прогона.
   */
  get configurationFile() {
    return {
      name: `${createRunName(SOURCE_FILE)}.csv`,
      mimeType: 'text/csv',
      buffer: readFileSync(new URL(`./files/${SOURCE_FILE}.csv`, import.meta.url)),
    };
  },
  addButtonText: /^\s*Add new configuration\s*$/i,
  ecmFileOption: /^\s*ECM file\s*$/i,
  stepTitles: {
    name: /^\s*1\. Enter configuration name\s*$/i,
    upload: /^\s*2\. Upload configuration file\s*$/i,
    calIds: /^\s*3\. Link Cal IDs\s*$/i,
    notes: /^\s*4\. Add private notes\s*$/i,
    releaseNotes: /^\s*5\. Release notes\s*$/i,
  },
  deleteOption: /^\s*Delete configuration\s*$/i,
  deleteModalTitle: /^\s*Delete this configuration\?\s*$/i,
  requestNotCompleted: /Request not completed/i,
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
  },
  loginTimeoutMs: 60000,
  requestTimeoutMs: 90000,
  testTimeoutMs: 300000,
  attempts: 3,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    wizardOpened:
      '1.1 Открывается окно "1. ENTER CONFIGURATION NAME" визарда добавления конфигурации.',
    listed:
      '3.1 В списке вкладки "CONFIGURATIONS" сразу отображается новая конфигурация "AA-901175".',
  },
};

import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901185-001';
const CONFIGURATIONS_ROUTE = '/wp/administration/ecuProfile/configurations';
/** Общая конфигурация, из которой скачивается валидный ECM-файл; тест её только читает. */
const SOURCE_CONFIGURATION_ID = 899;

/** Данные кейса AA-901185-001: привязка непривязанного Cal ID к конфигурации через "Link Cal IDs". */
export const CONFIGURATION_LINK_CAL_ID = {
  caseId: CASE_ID,
  title: 'Выбранный Cal ID, не привязанный к конфигурации, добавляется в "LINKED CAL IDS"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя конфигурации кейса "AA-901185" с меткой прогона: каждый прогон создаёт свою. */
  get configurationName(): string {
    return createRunName('AA-901185');
  },
  /** Имя загружаемого файла конфигурации с меткой прогона. */
  get configurationFileName(): string {
    return `${createRunName('AA-901185').replace(/\s+/g, '-')}.csv`;
  },
  sourceConfiguration: {
    id: SOURCE_CONFIGURATION_ID,
    route: `${CONFIGURATIONS_ROUTE}/item/${SOURCE_CONFIGURATION_ID}`,
    fileName: 'F1516_ENG_091621.csv',
  },
  /**
   * Позиция Cal ID в списке "UNCONFIGURED CAL IDS", который привязывается при создании конфигурации:
   * второй, чтобы не забирать первый у параллельного прогона в момент его шага 3.
   */
  creationCalIdIndex: 1,
  addButtonText: /^\s*Add new configuration\s*$/,
  linkOption: 'Link Cal IDs',
  ecmFileRadio: /^\s*ECM file\s*$/i,
  creationSteps: {
    name: /^\s*1\. Enter configuration name\s*$/i,
    upload: /^\s*2\. Upload configuration file\s*$/i,
    link: /^\s*3\. Link Cal IDs\s*$/i,
    privateNotes: /^\s*4\. Add private notes\s*$/i,
    releaseNotes: /^\s*5\. Release notes\s*$/i,
    baselines: /^\s*6\. Baseline processing details\s*$/i,
    confirm: /^\s*7\. Confirm update\s*$/i,
  },
  linkSteps: {
    link: /^\s*1\. Link Cal IDs\s*$/i,
    baselines: /^\s*2\. Baseline processing details\s*$/i,
    confirm: /^\s*3\. Confirm update\s*$/i,
  },
  routes: {
    configurations: CONFIGURATIONS_ROUTE,
    configuration: /\/wp\/administration\/ecuProfile\/configurations\/item\/\d+$/,
  },
  api: {
    list: '/api/admin/ECUProfile/Configuration/list',
    sourceFile: `/api/admin/ECUProfile/Configuration/list/${SOURCE_CONFIGURATION_ID}/File`,
    validateEcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineEcmConfigFile',
    create: '/api/admin/ECUProfile/Configuration',
    editLinks: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+\/editlinks$/,
  },
  /** Задержка app-button: клик раньше неё после появления кнопки стенд молча отбрасывает. */
  buttonClickDelayMs: 400,
  loadTimeoutMs: 90000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Link Cal IDs".',
    linked:
      '6.1 Записанный Cal ID отображается в разделе "LINKED CAL IDS" вместе с ранее записанными Cal ID.',
  },
};

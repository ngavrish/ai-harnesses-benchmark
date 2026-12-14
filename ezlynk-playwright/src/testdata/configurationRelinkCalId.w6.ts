import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-901186-001';
const CONFIGURATIONS_ROUTE = '/wp/administration/ecuProfile/configurations';
/** Общая конфигурация, к которой привязан Cal ID кейса; тест её только читает (скачивает TCM-файл). */
const SOURCE_CONFIGURATION_ID = 979;

/** Данные кейса AA-901186-001: поле подтверждения релинка Cal ID, привязанного к другой конфигурации. */
export const CONFIGURATION_RELINK_CAL_ID = {
  caseId: CASE_ID,
  title:
    'При выборе Cal ID, привязанного к другой конфигурации, появляется поле подтверждения релинка',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Имя конфигурации кейса "AA-901186 config" с меткой прогона: каждый прогон создаёт и удаляет свою. */
  get configurationName(): string {
    return createRunName('AA-901186 config');
  },
  /** Имя загружаемого файла конфигурации с меткой прогона. */
  get configurationFileName(): string {
    return `${createRunName('AA-901186-config').replace(/\s+/g, '-')}.csv`;
  },
  calId: 'F_F150_1820_30LA',
  sourceConfiguration: {
    id: SOURCE_CONFIGURATION_ID,
    name: 'Ford 2018-2019 3.0L Pickup - Transmission_032323',
    route: `${CONFIGURATIONS_ROUTE}/item/${SOURCE_CONFIGURATION_ID}`,
    fileName: 'F1819_30_TRANS_022323.csv',
  },
  addButtonText: /^\s*Add new configuration\s*$/,
  downloadButtonText: /^\s*Download\s*$/,
  tcmFileRadio: /^\s*TCM file\s*$/i,
  linkOption: 'Link Cal IDs',
  deleteOption: /^\s*Delete configuration\s*$/,
  deleteButton: /^\s*Delete\s*$/,
  relinkQuestion: 'Are you sure you want to relink this Cal ID from',
  relinkTarget: 'to this configuration?',
  relinkAnswers: ['Yes', 'No'],
  creationSteps: {
    name: /^\s*1\. Enter configuration name\s*$/i,
    upload: /^\s*2\. Upload configuration file\s*$/i,
    link: /^\s*3\. Link Cal IDs\s*$/i,
    privateNotes: /^\s*4\. Add private notes\s*$/i,
    releaseNotes: /^\s*5\. Release notes\s*$/i,
  },
  linkStep: /^\s*1\. Link Cal IDs\s*$/i,
  routes: {
    configurations: CONFIGURATIONS_ROUTE,
    configuration: /\/wp\/administration\/ecuProfile\/configurations\/item\/\d+$/,
  },
  api: {
    validateEcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineEcmConfigFile',
    validateTcm: '/api/admin/ECUProfile/Configuration/ValidateBaselineTcmConfigFile',
    create: '/api/admin/ECUProfile/Configuration',
    delete: /^\/api\/admin\/ECUProfile\/Configuration\/list\/\d+$/,
  },
  /** Задержка app-button: клик раньше неё после появления кнопки стенд молча отбрасывает. */
  buttonClickDelayMs: 400,
  loadTimeoutMs: 90000,
  testTimeoutMs: 480000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    dropdown: '1.1 Открывается дропдаун с опцией "Link Cal IDs".',
    confirmation: '3.1 Появляется поле подтверждения релинка для выбранного Cal ID.',
  },
};

import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900445-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/**
 * Минимальный CSV Custom-конфигурации ECM: заголовок, две строки категорий и один параметр N по адресу 0X1000.
 */
const ECM_CUSTOM_CSV = [
  'Unique ID,Address,NAME,DESC,UNITS,Type,Elements,Size,Endian,Signed,Math,Adder,Precision,MIN,MAX,LEVEL,AXIS,CATEGORY 1,CATEGORY 2,CATEGORY 3,MANUAL DATA',
  'FFFF,0x0000,AA900445 ECM maps,,0,C,0,0,0,0,0,0,0,0,0,0,0,F1,0,0,',
  'FFFF,0x0000,AA900445 parameters,,0,C,0,0,0,0,0,0,0,0,0,0,0,F2,0,0,',
  'C900,0X1000,AA900445 Parameter 1,,PCI,N,1,2,LSB,S,1,0,0,0,4000,1,,F1,F2,,',
].join('\n');

/** Данные кейса AA-900445-001: не-OEM ECM и OEM TCM дают разные типы модулей и одну конфигурацию. */
export const ECU_PROFILE_MIXED_OEM = {
  caseId: CASE_ID,
  title: 'Смешанный OEM-профиль показывает разные типы модулей и одну конфигурацию',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Имя профиля "AA-900445 profile" с меткой прогона, чтобы параллельные варианты не пересекались. */
  get profileName(): string {
    return `AA-900445 profile ${readRunTag()}`;
  },
  /** Имя ECM Custom-конфигурации, создаваемой в Preconditions, с меткой прогона. */
  get configurationName(): string {
    return `AA-900445 ECM Custom ${readRunTag()}`;
  },
  files: {
    ecm: {
      name: 'F1112C67E.bin',
      calibrationBlock: /^\s*ECM calibration file\s*$/i,
      uploadBlock: /^\s*ECM binary file\s*$/i,
      validatePath: '/api/File/ValidateEcmFile',
      badge: /^\s*ECM\s*$/,
    },
    tcm: {
      name: 'F1112C67T.bin',
      calibrationBlock: /^\s*TCM calibration file\s*$/i,
      uploadBlock: /^\s*TCM binary file\s*$/i,
      validatePath: '/api/File/ValidateTcmFile',
      badge: /^\s*TCM\s*$/,
    },
  },
  csv: { name: 'aa900445-ecm-custom.csv', text: ECM_CUSTOM_CSV },
  /** Заголовки списков шага "4. Select configuration": DOM-текст "ECM Configurations", заглавные рисует CSS. */
  configurationListTitles: {
    ecm: /^\s*ECM\s+Configurations?\s*$/i,
    tcm: /^\s*TCM\s+Configurations?\s*$/i,
  },
  oemNo: /^\s*No\s*$/,
  oemYes: /^\s*Yes\s*$/,
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    configuration: /^\s*4\. Select configuration\s*$/i,
    details: /^\s*5\. Add details\s*$/i,
    createAs: /^\s*6\. Create as\s*$/i,
  },
  info: {
    profileType: 'Profile type',
    proprietary: /^\s*Proprietary\s*$/,
    proprietaryOem: /^\s*Proprietary\s*\/\s*OEM\s*$/,
    ecmConfigurationType: 'ECM configuration type',
    tcmConfigurationType: 'TCM configuration type',
    ecmConfiguration: /^\s*Custom\s*$/,
  },
  options: {
    openInEditor: 'Open in Editor',
    delete: 'Delete',
  },
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  routes: {
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftFolder: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    configurations: '/wp/ecuMapConfigs',
  },
  api: {
    publicRoot: '/api/ECUProfile/list/public',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
    configurations: '/api/ecuMapConfigs',
    configurationLookup: '/api/ecuMapConfigs?take=100&skip=0',
    validateCsv: '/api/ecuMapConfigs/validateFile',
  },
  /** Задержка app-button: клик по только что показанной кнопке в течение этого времени теряется. */
  buttonClickDelayMs: 300,
  /** Скачивание, проверка файлов, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  listTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    configurationLists:
      '3.1 На шаге "4. Select configuration" отображается "ECM CONFIGURATION", а "TCM CONFIGURATION" отсутствует.',
    profileType:
      '8.1 На "INFO" в "Profile type" отображаются две строки: "Proprietary" с плашкой "ECM" и "Proprietary / OEM" с плашкой "TCM".',
    configurationType:
      '8.2 "ECM configuration type" отображает "Custom"; поле "TCM configuration type" отсутствует.',
  },
};

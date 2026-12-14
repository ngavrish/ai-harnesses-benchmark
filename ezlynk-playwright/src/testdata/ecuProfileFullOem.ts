import { createRunName } from './runData.js';

const CASE_ID = 'AA-900448-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900448-001: OEM ECM и OEM TCM дают две строки "Proprietary / OEM" без конфигураций. */
export const ECU_PROFILE_FULL_OEM = {
  caseId: CASE_ID,
  title: 'Профиль из двух OEM-модулей создаётся без конфигураций и без "Open in Editor"',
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
  /** Имя профиля "AA-900448 profile" с меткой прогона, чтобы воркеры и повторные прогоны не пересекались. */
  profileName: createRunName('AA-900448 profile'),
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
  oemNo: /^\s*No\s*$/,
  oemYes: /^\s*Yes\s*$/,
  stepTitles: {
    name: /^\s*2\. Enter ecu profile name\s*$/i,
    upload: /^\s*3\. Upload binary files\s*$/i,
    /** Шаг выбора конфигурации остаётся в DOM скрытым (класс hidden-step) под любым номером. */
    configuration: /Select configuration/i,
    details: /^\s*4\. Add details\s*$/i,
  },
  info: {
    profileType: 'Profile type',
    proprietaryOem: /^\s*Proprietary\s*\/\s*OEM\s*$/,
    ecmConfigurationType: 'ECM configuration type',
    tcmConfigurationType: 'TCM configuration type',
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
  },
  api: {
    lists: {
      public: `/api/ECUProfile/list/public/${CAL_ID}`,
      draft: `/api/ECUProfile/list/draft/${CAL_ID}`,
    },
    /** Полный список папки: таблица грузит по 15 строк. */
    fullListQuery: 'owner=3&source=3&take=100&skip=0',
    publicRoot: '/api/ECUProfile/list/public',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Скачивание, проверка файлов, создание и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  listTimeoutMs: 60000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    detailsStep: '3.1 Открывается шаг "4. Add details"; шаг "Select configuration" отсутствует.',
    profileType:
      '4.1 На "INFO" в "Profile type" отображаются две строки "Proprietary / OEM" с плашками "ECM" и "TCM".',
    configurationType: '4.2 Поля "ECM configuration type" и "TCM configuration type" отсутствуют.',
  },
};

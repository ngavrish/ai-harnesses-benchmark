import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900434-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900434-001: public-профиль через "Add ECU Profile" создаётся в корне PUBLIC. */
export const ECU_PROFILE_CREATION = {
  caseId: CASE_ID,
  title: 'Public-профиль через "Add ECU Profile" создаётся в корне PUBLIC',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  ecmFileName: 'F1112C67E.bin',
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  /** Имя профиля с меткой прогона, чтобы параллельные варианты не мешали друг другу. */
  get profileName(): string {
    return createRunName('AA-900434 profile');
  },
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  ecmUploadBlock: /^\s*ECM binary file\s*$/i,
  oemNo: /^\s*No\s*$/,
  publicTab: /^\s*public\b/i,
  infoTab: /^\s*info\s*$/i,
  rootBreadcrumb: /^\s*Public ECU Profiles\s*$/,
  deleteOption: 'Delete',
  deleteModalTitle: /^\s*Delete 1 item\s*$/i,
  stepTitles: {
    review: '1. Review applicable vehicles',
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
    createAs: '6. Create as',
  },
  /** Подписи полей шага 1; на стенде поле года подписано "Years". */
  vehicleFields: {
    make: /^\s*Make\s*$/,
    year: /^\s*Years?\s*$/,
    model: /^\s*Model\s*$/,
    engine: /^\s*Engine\s*$/,
    transmission: /^\s*Transmission\s*$/,
    calId: /^\s*Cal ID\s*$/,
  },
  routes: {
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
  },
  api: {
    publicRoot: '/api/ECUProfile/list/public',
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Папка Cal ID отдаёт по 15 строк; чужие папки прогонов вытесняют профили с первой страницы. */
  listQuery: 'sortBy=name&sortDir=asc&skip=0&take=500&owner=3&source=3',
  scrollStepPx: 2000,
  scrollWaitMs: 5000,
  scrollTimeoutMs: 150000,
  /** Скачивание, проверка файла и удаление на стенде бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '1.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '1.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '2.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '14.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inPublicRoot:
      '14.2 Профиль отображается в корневой папке выбранного Cal ID на вкладке "PUBLIC (N)".',
  },
};

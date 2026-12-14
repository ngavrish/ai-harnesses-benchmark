import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900436-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900436-001: public-профиль из корневой DRAFT-папки создаётся в корне PUBLIC. */
export const ECU_PROFILE_PUBLIC_FROM_DRAFT_ROOT = {
  caseId: CASE_ID,
  title: 'Public-профиль из корневой DRAFT-папки создаётся в корне PUBLIC',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  /** Имя профиля "AA-900436 profile" с меткой прогона. */
  get profileName(): string {
    return createRunName('AA-900436 profile');
  },
  /** Профиль техника A, с вкладки "BINARIES & CONFIGURATIONS" которого скачивается ECM-файл. */
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  ecmFileName: 'F1112C67E.bin',
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  ecmUploadBlock: /^\s*ECM binary file\s*$/i,
  oemNo: /^\s*No\s*$/,
  createProfileOption: 'Create ECU Profile',
  deleteOption: /^\s*Delete\s*$/,
  infoTab: /^\s*info\s*$/i,
  /** Хлебные крошки корня Cal ID на вкладках DRAFT и PUBLIC. */
  breadcrumbs: {
    draft: ['Draft ECU Profiles', CAL_ID],
    public: ['Public ECU Profiles', CAL_ID],
  },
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
    publicRoot: `/wp/ecuProfile/list/public/${CAL_ID}`,
    draftRoot: `/wp/ecuProfile/list/draft/${CAL_ID}`,
    /** Сортировка по имени по убыванию: засеянные "AAT-REAL …" и профили кейсов стоят сразу за папками. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  /** Запросы, которые отправляет само приложение: тест только ждёт их ответов. */
  api: {
    /** Список корня DRAFT Cal ID, который приложение запрашивает при открытии папки. */
    draftRootList: `/api/ECUProfile/list/draft/${CAL_ID}`,
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    createProfile: '/api/ECUProfile',
    deleteItems: '/api/ecuProfileItems/delete',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Перезагрузка списка, передача файлов и удаление на стенде бывают дольше минуты. */
  listTimeoutMs: 90000,
  fileTransferTimeoutMs: 150000,
  deleteTimeoutMs: 240000,
  appLoadTimeoutMs: 120000,
  loadTimeoutMs: 60000,
  testTimeoutMs: 900000,
  /** Догрузка порций таблицы папки прокруткой (стенд отдаёт по 15 строк). */
  maxListPortions: 15,
  rowScrollAttempts: 3,
  rowPortionTimeoutMs: 12000,
  folderOpenAttempts: 2,
  wheelPx: 2000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    reviewStep:
      '2.1 Открывается шаг "1. Review applicable vehicles"; поля "Make", "Year", "Model", "Engine", "Transmission" и "Cal ID" отображаются сразу и недоступны для редактирования.',
    rootValues:
      '2.2 Значения полей соответствуют Cal ID корневой папки, в рамках которой создаётся профиль.',
    nameStep: '3.1 Открывается шаг "2. Enter ecu profile name".',
    infoOpened: '15.1 В текущей вкладке открыта "INFO" созданного профиля.',
    inPublicRoot:
      '15.2 Профиль отображается в корневой папке того же Cal ID на вкладке "PUBLIC (N)".',
  },
};

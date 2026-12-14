import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900417-001';
const CAL_ID = 'F_SUPERDUTY_1112_67LCA';

/** Данные кейса AA-900417-001: выбранный рейт-тег и его описание отображаются в "Choose rate tag". */
export const ECU_PROFILE_RATE_TAG_CHOICE = {
  caseId: CASE_ID,
  /** Описание рейт-тега общее для аккаунта и используется соседними кейсами — тест идёт без параллели. */
  title: 'Выбранный рейт-тег и его описание отображаются в "Choose rate tag" @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  calId: CAL_ID,
  sourceProfileName: 'AAT-REAL ECMTCM 1',
  /** Имя профиля в визарде с меткой прогона; профиль в кейсе не создаётся. */
  get profileName(): string {
    return createRunName('AA-900417 profile');
  },
  caseRate: 'Rate B',
  /** Описание рейт-тега из текста кейса. */
  description: 'AA-900417 description',
  rateLabel: 'Rate',
  ecmFileName: 'F1112C67E.bin',
  ecmCalibrationBlock: /^\s*ECM calibration file\s*$/i,
  ecmUploadBlock: /^\s*ECM binary file\s*$/i,
  oemNo: /^\s*No\s*$/,
  publicTab: /^\s*public\b/i,
  /** Пароль подтверждения скачивания {{TEST_PASSWORD}} читается только из окружения. */
  get testPassword(): string {
    const value = process.env.TEST_PASSWORD;
    if (!value) throw new Error('Не задана переменная окружения TEST_PASSWORD');
    return value;
  },
  stepTitles: {
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    review: '1. Review applicable vehicles',
    details: '5. Add details',
  },
  routes: {
    publicRoot: '/wp/ecuProfile/list/public',
    publicFolder: `/wp/ecuProfile/list/public/${CAL_ID}`,
    /** По имени по убыванию засеянные "AAT-REAL …" стоят сразу за папками, а не в конце списка. */
    folderSort: '?sortBy=name&sortDir=desc',
  },
  api: {
    /** Сохранение описания рейт-тега окном "RATE SETTINGS": PUT /api/ecuProfileRates/{id}. */
    ratePath: /^\/api\/ecuProfileRates\/\d+$/i,
    mapConfigs: `/api/calIds/${CAL_ID}/myEcuMapConfigs`,
    validateEcm: '/api/File/ValidateEcmFile',
    passwordSecret: '/api/web-application/operation/secret/password',
  },
  /** Скачивание файла и ответы стенда бывают дольше минуты. */
  fileTransferTimeoutMs: 150000,
  slowResponseTimeoutMs: 120000,
  loadTimeoutMs: 60000,
  /** Догрузка порций таблицы папки прокруткой колёсиком над последней строкой. */
  rowPortionTimeoutMs: 12000,
  rowScrollAttempts: 3,
  maxListPortions: 15,
  folderOpenAttempts: 2,
  wheelPx: 2000,
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    selectedTag: '2.1 В поле "Choose rate tag" отображается выбранный рейт-тег "Rate B".',
    selectedDescription:
      '2.2 Рядом с выбранным рейт-тегом отображается его описание "AA-900417 description".',
  },
};
